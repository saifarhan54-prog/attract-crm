# Implemented PostgreSQL schema

Revision `001_intake` creates seven tables. See [migration](../backend/migrations/versions/001_intake_buyer_identity_and_intake.py) for exact DDL. Integer serial keys except catalogue text keys. All recorded times use timestamptz.

- projects(id, name), campaigns(name), sources(name) and channels(id, campaign, source, sub_source) use foreign keys and a unique channel triple. Project and channel rows are loaded by app.seed. No tower or unit schema is needed for branding.
- leads(id, name, project_id, channel_id, stage, created, latest) retains first attribution. Contacts use unique (kind, value) and indexed lead_id. Earliest ID per kind is the display contact.
- submissions stores the normalized input JSONB, project, channel, origin, result, UTC receipt, unique request key and matched buyer IDs. Its (lead_id, id) index supports the activity timeline. A conflict has no attached lead and keeps both references plus optional review note and time. Review does not rewrite enquiry data.
- No routing, user, inventory, Pulse or webhook tables yet.

## Routing migration 002_routing

Existing leads gain nullable owner_id referencing users (indexed) and version starting at zero. No M1 tables are replaced. Added tables use integer primary keys except the membership pair.

- users stores name, unique email, role checked against admin/manager/rep, and active flag. No credentials yet.
- routing_policy has one row (ID 1), a checked mode and an edit version. Timer policy is future work.
- pools has nullable project_id referencing projects, unique with nulls treated as equal for a single global pool, and nullable cursor referencing the last selected user.
- members uses (pool_id, rep_id) as a composite primary key and foreign keys. Stable user ID order avoids renumbering when membership changes.
- assignments has foreign keys to lead, previous and new representative and optional actor. Unique (lead_id, version) indexes history. Check constraints require a distinct replacement, method, minimum reason length and actor only for manual changes. The mode and actual timestamptz are captured on each event. Application services append events and update current ownership together. A future webhook outbox can use the assignment ID.

## Response tracking (003)

Nullable leads.alert_due and replace_due are indexed UTC instants. Migration leaves them null on pre-existing buyers. New intake copies offsets from routing_policy.alert_seconds and replace_seconds (defaults 300 and 600, checked positive and ordered). No old row receives invented contact or deadline data.

Leads store alerted_at, escalation (null, reassigned, blocked or resolved), first_contact, response_seconds, contact_channel, contact_note and contact_rep_id (owner at contact). Notices reference the buyer, manager and representative at the event and store reason, elapsed whole seconds, sent and optional seen timestamps. Unique (lead_id, manager_id, kind) prevents duplicate alert and outcome notices. No browser job or in-memory queue is required.

## Pipeline migration 004

- leads.stage_version starts at zero independently of the assignment version. Existing stages and response fields are untouched.
- transitions records previous and next stage, actor user ID, reason and UTC instant. Unique (lead_id, version) provides order and a stable event ID for a future webhook outbox. No synthetic rows for historical buyers.
- tasks links a lead to title, description, due instant, state, version, nullable closed_at and closed_owner_id. Pending rows have no closure time. Indexes cover lead_id and (state, due).
- task_events links task, version, action, owner and due instant at each event time. Unique (task_id, version). Writes lock the buyer before the task. Terminal changes and task cancellation commit together.

## Visit migration 005

- slots stores project, UTC start and end instants, capacity and enabled flag. Lock the project before checking for overlap. Adjacent intervals are valid.
- visits records the slot, buyer, representative at reservation, notes, state, booking instant, reminder deadline and state. Lock the buyer then the target slot before counting occupied places. A partial unique index limits each buyer to one confirmed visit. A unique prior_id links each replacement to its predecessor.
- visit_events records action, reason, time and actor where applicable. Each visit/action pair is unique. The worker locks due reservations and buyers, skips locked rows and commits the notice, reminder state and event together. Existing notices.manager_id stores the recipient ID. Visit notice kinds include the visit ID.
- routing_policy.reminder_seconds defaults to 900. No historical reservations or notifications are generated.
- units stores a project-unique code, tower, configuration, unique nullable lead_id and allocation timestamp. Both allocation fields must be set together. A locked free unit and buyer transition commit together.

## Future schema proposal

This design reference includes later fields. The migration above governs current storage.

Each row is a table. Unless overridden every table has id bigint generated identity PK. i = bigint, s = text, t = timestamptz, d = date, b = boolean, j = jsonb, n = numeric(14,2). ? nullable, > references target PK, U unique, I index. Other columns required. Index all referencing columns unless already leading an index. PK and U create indexes. Restrict deletion of referenced history. Trim and reject blank required text. Enforce enumerated values by checks per business rules. Small fixed roles need no lookup table.

|Table and purpose|Columns|Constraints and access paths|
|---|---|---|
|users, staff|name s, email s, role s, password_hash s, active b|U normalized email, I(role,active), admin/manager/rep|
|sessions, login|user i>users, digest s, expires t|U digest, I expires, reject expired|
|projects, shared inventory|id s PK instead, name s|stable nonempty code|
|units, available stock|project s>projects, code s|U(project,code), T1-0504 pattern|
|campaigns, acquisition|name s|U name|
|sources, spend dimension|code s, name s|U code|
|channels, valid sub-sources|campaign i>campaigns, source i>sources, sub s|U(campaign,source,sub)|
|policies, immutable revisions|mode s, alert_seconds int, replace_seconds int, effective t|U effective, latest applies, round_robin/project and ordered positive seconds|
|pools, routing cursor|project s?>projects, cursor int|U project plus unique constant partial index for one null global pool, cursor >=0|
|members, ordered eligibility|pool i>pools, rep i>users, position int|U(pool,rep), U(pool,position), active rep and positive order|
|leads, current state|name s, project s>projects, owner i?>users, policy i>policies, stage s, created t, first_contact t?, alert_due t, replace_due t, unit i?>units, version int|U unit, I(owner,stage), I created, partial I each deadline where unanswered, unit iff booked and same project, contact >= created|
|contacts, aliases|lead i>leads, kind s, value s, preferred b|U(kind,value), partial U(lead,kind) where preferred, canonical phone/email|
|submissions, intake history|lead i>leads, project s>projects, channel i>channels, origin s, received t, fields j, request_key s|U request_key, I(lead,received,id), validated buyer fields only, earliest fixes attribution|
|assignments, ownership log|lead i>leads, prior i?>users, rep i>users, actor i?>users, reason s, at t|I(lead,at), different reps, null actor for system|
|transitions, stage log|lead i>leads, old s?, next s, reason s, actor i?>users, at t|I(lead,at), allowed edges, null old only on creation|
|events, activity and escalation journal|lead i>leads, kind s, actor i?>users, at t, detail j, dedup s|U dedup, I(lead,at,id), validated immutable snapshot or related record ID|
|tasks, follow-ups|lead i>leads, title s, due t, state s, closed t?|partial I due where open, closed iff done/cancelled|
|slots, calendar|project s>projects, starts t, ends t|U(project,starts), ends > starts, check overlap under project lock|
|visits, reservations|slot i>slots, lead i>leads, state s, reserved t, reminder_due t, outcome_at t?|locked capacity check, partial U lead where confirmed, I reminder_due, valid project/time and outcome|
|notices, in-app inbox|event i>events, recipient i>users, sent t, seen t?|U(event,recipient), I(recipient,seen), seen >= sent|
|spend, daily totals|source i>sources, day d, amount n|U(source,day), I day, amount >=0|
|credentials, API access|label s, digest s, scopes text[], revoked t?|U digest, approved scopes only|
|hooks, destinations|url s, signing_ref s, enabled b|U url, approved HTTPS host, environment reference only|
|deliveries, durable queue|hook i>hooks, event i>events, state s, next_try t?, lease_until t?, attempts j|U(hook,event), I(state,next_try), pending/leased/sent/failed, append-only array of {number,at,status,error} under row lock, unique increasing numbers and sanitized errors|
|objections, P1 only|lead i>leads, category s, note s, actor i>users, at t|I(category,at), approved taxonomy and evidence|

## Incremental migrations

24 planned core tables after folding the bounded attempt history into each delivery. Keep the unique destination/event constraint. Persist attempt start before sending and finish it by number. An expired lease leaves an unknown outcome in history. Reject stale lease completions. Separate attempts later if querying across attempts becomes necessary. Keep aliases, submissions, routing locks and visit constraints independent because they enforce identity, history and capacity.

- M0 only migration tooling and connectivity, no CRM tables.
- M1 projects, acquisition dimensions, leads, contacts, submissions and intake integration records as needed. Add columns and foreign keys only when their target exists.
- M2 minimal staff identities, pools, members and assignments. M3 policies, deadlines and notices. Introduce events at first recorded action.
- M4 transitions and tasks. M5 slots, visits, visit events and units. M6 spend. M7 reuse existing data. M8 finish user authentication fields and sessions.
- Add credentials, hooks and deliveries as their first protected route or event requires. Defer objections to P1.

## Atomic writes

Lock normalized identifiers in sorted order using transaction advisory locks even when no contact row exists. Requery both, lock matched lead, then pool row for rotation. Unique constraints guard races. Retry entire transaction on transient serialization failures with bounded attempts. Save lead, identifiers, submission, assignment, history and outbox together. Use lead version checks after row locks for competing edits. Lock lead then slot or unit and rely on unique indexes for competing bookings. Roll back loser with conflict. Store event keys such as lead/threshold or visit/reminder once. Lock rows and recheck eligibility before committing notices and state. Never hold locks over HTTP.

## Relationships

Representative ownership paths below. Table definitions include secondary actor and project references.

```mermaid
erDiagram
 users ||--o{ sessions : authenticates
 users |o--o{ leads : owns
 projects ||--o{ units : contains
 projects ||--o{ leads : attracts
 units |o--o| leads : booked
 projects |o--o| pools : routes
 pools ||--o{ members : orders
 users ||--o{ members : joins
 policies ||--o{ leads : governs
 leads ||--|{ contacts : identifies
 leads ||--|{ submissions : receives
 campaigns ||--o{ channels : groups
 sources ||--o{ channels : supplies
 channels ||--o{ submissions : attributes
 sources ||--o{ spend : costs
 leads ||--o{ assignments : records
 leads ||--|{ transitions : moves
 leads ||--o{ tasks : requires
 leads ||--o{ visits : schedules
 projects ||--o{ slots : offers
 slots ||--o{ visits : reserves
 leads ||--o{ events : records
 events ||--o{ notices : triggers
 users ||--o{ notices : receives
 events ||--o{ deliveries : publishes
 hooks ||--o{ deliveries : receives
 leads ||--o{ objections : explains
```
Credentials are independent service identities. Use UTC for t, IST business dates for d. Store current lead fields as transactionally maintained summaries of history.

## Migration 006

spend stores one daily INR amount (numeric 14,2, nonnegative) per composite primary key of source and IST day. Source references sources.name. No buyer or history backfill.

## Migration 007

credentials links each seeded staff ID to a salted password verifier, failed login count and optional retry time. login_sessions stores a digest of a random opaque cookie, staff ID and UTC expiry. task_events.actor_id is nullable so prior history remains intact. owner_id continues to identify the responsible representative. No previous activity is reattributed.

## Migration 008

partner_keys stores the digest, issuer, label, scopes and revocation flag. hooks stores unique approved URLs, enabled flags and event selections. outbox stores a unique type/source key, stable numeric ID, UTC occurrence time and JSON data. deliveries has a unique event and hook pair, an indexed due time, state and bounded JSON attempts. A claim commits before HTTP and the result commits separately, conditional on the same attempt number. Existing business rows are untouched. No historical events are generated.
## Module 10-A additive schema

Revisions `c34cafaaaa37` and `a947313e2a06` add Pulse policy, recommendation resolution state, objection records, staff interaction notes and append-only objection/resolution event history. Existing lead, enquiry, owner, response, task, visit and booking records are not rewritten. No historic interaction, objection or resolution is inferred. Pulse timeline reads existing tables and includes only actual staff-entered interactions. An absent policy row uses the documented seven-day default without a backfill.

## Module 10-B/C | Optional AI tables

- `ai_policy` stores the singleton global switch, local provider/model, capability switches, daily request limit, monthly direct-provider expenditure limit and last administrator actor. No row means AI is disabled.
- `ai_preferences` stores each employee's persistent personal opt-in/out.
- `ai_usage` records actor, capability, provider/model, result status, cache status, latency, reported tokens, recorded direct provider cost and timestamp.
- `ai_cache` stores validated structured results by employee, capability and the hash of permission-scoped context plus provider/model. Entries expire after one hour; changed context creates a new key.

The migration is additive. Existing CRM records are not rewritten or backfilled. Generated assistance is not automatically copied into buyer, pipeline, task, visit or objection history.
