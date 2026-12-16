# Business rules

Required outcomes are in [the matrix](PRODUCT_REQUIREMENTS.md). Owner-approved defaults follow. The PDF takes priority. Times use UTC storage, IST display and elapsed minutes around the clock.

## M1 Identity

Trim phone, remove spaces, parentheses and hyphens, accept ten digits with optional 91 or +91 prefix and store +91 plus ten digits. Require a ten-digit mobile number starting with 6-9 after prefix removal. Reject other forms. Require phone, name, project and a valid acquisition chain. Email optional, trim and lowercase for matching, validate syntax, preserve dots and plus tags. Reject malformed nonempty fields before writing.

Match either identifier globally so a returning buyer keeps one history. No matches creates a lead. One matched lead appends a submission and any unused alias, preserving original name, owner, project, first source, stage and deadline. Record later project interest in submissions. Two different matches cause a conflict with no automatic merge or overwrite. Queue the submission separately with both references for local review. Review requires a note and leaves the profiles intact. Return a row issue for correction and resubmission. Additional unambiguous identifiers are supplied by input and are not verified. Keep earliest contacts for display. Latest enquiry details appear in the summary and previous values remain in the timeline.

CSV limit is 2 MiB and 1,000 records. Check UTF-8, quoting, headers and limits before writes. Invalid rows are skipped individually. Lock the normalized identifiers and request key in deterministic order, check for replay and then lock a matching buyer. Commit one enquiry at a time. Manual keys are optional UUIDs, CSV keys combine batch UUID and row number, public submissions always represent separate enquiries. Keep every accepted payload, channel and timestamp. Replaying the same request key returns the previous result. A genuine new enquiry uses a new key.

## M2 Ownership


Admin selects global round-robin or per-project rotation. Order eligible active representatives by ascending user ID. Take the next position after cursor, wrapping once. Advance only for successful new assignments or automatic replacements. A return uses current owner including a manual replacement without consuming a turn. Inactive owner or empty pool creates a manager exception, retain history and require reasoned resolution. Leave new leads unassigned if necessary so intake survives. Manager/admin may change to a different active rep with a trimmed nonempty reason. Record from/to, actor, time and reason including system actions. Never silently reset timers.

### Implemented routing details

- Global mode uses only active global members. Project mode uses only active members of the lead's project. There is no fallback across pools. Each pool remembers the last selected ID even across mode changes and restarts. Choose the next greater eligible ID or wrap to the lowest.
- A new buyer and its assignment commit together. Lock the policy for shared reading and the chosen pool exclusively before reading the cursor. Configuration saves lock the policy exclusively. Concurrent requests take turns in lock acquisition order. Failed transactions roll back the cursor too.
- New buyers with no candidate remain unassigned. A return always appends history only, even after reassignment, a new source or a mode change. No automatic transfer occurs. Manager review is computed from missing ownership or inactive owners. Recover unassigned buyers explicitly in the profile or via the idempotent backfill command. Backfill processes unassigned leads by creation timestamp then ID and consumes one turn per successful allocation.
- Manual transfers require an active eligible target, current ownership version, active manager or admin as recorded actor, and a specific reason of 5-500 characters. An empty reason or 'Other' alone is rejected. The current rep cannot replace themselves. Manual assignment never advances a cursor.
- Invalid and conflicting submissions consume no turns. Automatic replacement is an internal service option only. It excludes the current rep and preserves ownership if no alternative exists. No timers or deliveries run in this module.

## M3 Response

Snapshot policy at creation. A=5 and B=10 minutes from creation (300/600 seconds). Demo only uses 30/60 seconds from creation. Store positive ordered seconds and display the active configuration. First logged rep contact with channel and note counts once. Assignment, page views, stage edits and unsuccessful attempts do not qualify. Contact at A is on time. At each deadline lock the lead and use committed server times. Alert each active manager once if no contact by A, including late first contacts discovered after downtime. At B rotate once excluding current owner if still unanswered and open. Log reason and preserve original clock. If no alternative, notify manager and retain owner. When both limits pass process alert first. Contact and worker use the same lock. A committed contact before the worker decision prevents reassignment. Close pending actions on booked/lost. Keep historical breaches.

Implementation detail for M3. Unanswered and overdue filters cover timed buyers only. Legacy rows remain identifiable even after a genuine first contact is recorded. Contacts are server-timed and immutable. Successful new contact advances the stage atomically under M4. A late contact preserves a missed alert but cancels pending replacement. The row lock determines ordering in a race. If the worker already committed reassignment, subsequent contact preserves that history.

Every two seconds the worker claims up to 100 due rows with SKIP LOCKED, committing separately per buyer. On restart the same query finds missed deadlines. Notices, assignment history, cursor and terminal escalation outcome commit together. An unsuccessful replacement is blocked once. A manager can resolve it by assigning an eligible rep manually. No further automatic turns occur. Neither a duplicate nor a manual ownership change extends the original clock.

## M4 Pipeline

Start new. Normal path new -> contacted -> qualified -> visit booked -> visit done -> booked. First contact from new requires a reason and advances it. Require contact before qualification. Booking a slot and completing a visit drive the respective visit stages. Only documented backward exceptions are no-show or cancellation returning visit booked to qualified and an explicit repeat reservation from visit done to visit booked. Require a reason and log each. Allow lost from any open stage, cancelling pending visit and reminder. Booked and lost are terminal. No automatic reopening on return. Reject skipping, stale edits and blank reasons. Store actor, old/new stage, server time and reason even for automated transitions. Property booking requires a free unit of the lead project matching T[positive tower]-[two floor digits][two unit digits], e.g. T1-0504. Persist unit with transition. Distinguish visit reservation from sale.

Tasks require open lead, description and future due instant. Follow current owner. Open tasks overdue when now > due. Record completion once and cancel open tasks on terminal state.

### Current enforcement

New is the initial state, shown using the existing creation time. A successful Record Contact stores the first response and transition together. Its note doubles as the stage reason unless a separate reason is provided. Duplicate contact requests preserve the original contact. A pre-M4 buyer with existing first-contact evidence can move from New to Contacted explicitly with a current reason. No historical transition is inferred. Contacted may advance to Qualified or Lost. Any open stage may move to Lost. Other manual changes, including Visit Booked, Visit Done and Booked, are rejected. Use the dedicated reservation, outcome and allocation actions for those stages.

Assigned buyers only. Stage actions are attributed to the authenticated staff member. They require a specific 5-500 character reason, a row lock and matching stage version. Lost cancels pending tasks and excludes the lead from open escalation lists.

Tasks require a title, description and future timezone-aware due instant. Pending tasks derive the representative from the lead. Completed and cancelled tasks retain the closing owner and time. Each change increments a task version and records a history event. Today means remaining deadlines before next midnight in Asia/Kolkata. Earlier pending deadlines appear only under Overdue. Upcoming starts at next midnight.

## M5 Visits

Each slot defaults to one place. Configured capacity ranges from 1 to 100. Pausing a slot preserves existing reservations. Cancellation frees a place. Allow one confirmed visit per buyer. A replacement keeps the old record, cancels any pending reminder and links to its predecessor. Replacing a confirmed visit keeps Visit Booked without a duplicate transition. A new booking after a no-show or cancellation advances from Qualified. Reject past, overlapping inventory, wrong project, full slot or ineligible stage. Confirm immediately on screen for owner. Persist an in-app reminder due a configurable 15 minutes before start. For shorter notice send immediately before visit. Resolve the current owner at delivery. Representatives only see notices addressed to them for buyers they still own. Reminder settings apply at reservation time, including rescheduling. On cancellation suppress pending work. Mark done at or after start or no-show after end once. If worker recovers after start record missed reminder, never claim timely delivery.

## M6-M7 Reporting

First accepted submission fixes attribution. Group by source ID across sub-sources. Use unique source codes for CSV. Require valid IST date and nonnegative decimal INR with up to two places. One daily total per source. Reject duplicate source/date unless exact replay. No implicit addition.

For a selected IST interval [start,next day after end), sum spend on those dates and select distinct leads created then. For each source divide spend by cohort leads, distinct cohort leads with a completed visit, and distinct cohort leads with a property booking respectively, as of report time. Repeat visits count once. Include spend-only and lead-only sources. Show N/A with an explanation for missing spend or any zero denominator, including averages. Explicit zero spend is valid. Flag partial coverage. Round final currency to paise. Both calendar dates are inclusive in Asia/Kolkata. Convert local midnight boundaries to UTC. Later submissions never change source or cohort. Later outcomes count up to the displayed report generation timestamp, so past cohorts can mature. Use that same cutoff for stage, owner and response calculations. Example: a December 31 lead visiting January 2 contributes to December CPV when viewed January 3, never to January acquisitions.

Use same cohort for current stage, first source and current rep including unassigned. Count one row per lead. Average first contact minus creation in seconds over responded leads only. Show denominator and unanswered count. Preaggregate before joining to avoid multiplying money by visits.

## M8 and integration

Admin manages users, routing, projects, spend, imports and integrations. Manager monitors all leads, reports and reassignments. Rep operates owned leads only. Admin and manager may view and update all leads, book visits and view company reports. Reps can update and book only their own leads and see only personal metrics. Recheck scope for lists, details, exports, notices and aggregates. Invalidate sessions for disabled accounts. Partner keys are scoped separately. See API for event triggers and retry policy.

## Funnel calculations

Count each acquired buyer once at New and once per distinct recorded stage reached, including the current stage. Do not infer transitions from legacy response times. Repeat visits and reversals preserve prior progression. Contacted through Booked divide unique buyers reaching the stage by unique buyers reaching the preceding stage. Lost is a separate exit divided by the full group. Current distribution, progression bar lengths and overall booking rate divide by group size. Use current owner and original source. Average recorded first-response seconds including zero, excluding missing responses.

## Module 8 permissions

|Capability|Administrator|Manager|Representative|
|---|---|---|---|
|Buyer details, submissions, assignment and stage history|All|Team|Currently assigned|
|Contacts, tasks, stages, reservations, attendance and unit booking|All|Team|Currently assigned|
|Manual intake, review, reassignment and buyer export|Yes|Yes|No|
|CSV imports, routing, availability, timers, slots and reminders|Yes|No|No|
|Funnel and performance|All|Team|Own cohort|
|Marketing spend|Read and import|Read|No|
|Notifications|Team|Team|Recipient and current owner|
|Technical workspace and API reference|Yes|No|No|

Slot availability and unit status are shared for scheduling. Other buyers' allocation IDs and timestamps are hidden from representatives. Read status belongs to the existing notice and is shared across authorized viewers. Ownership changes take effect on subsequent requests. Changes lock the buyer and check current ownership before updating. Contact, task, stage, manual assignment and visit actors come from the staff session. Scheduled actions keep system attribution. Disabling a representative in routing also revokes login sessions. The public form accepts enquiries without exposing matched buyer details.
## Module 10-A Pulse rules

Pulse Guard uses stable issue keys and deterministic checks on current open records. The default stall threshold is seven days after the latest recorded transition or enquiry creation; administrators may configure 1–365 days. Overdue means a pending task whose UTC due instant passed. Missed visit requires a stored no-show outcome. A no-show recommendation ends when a recovery task is created for that visit. Duplicate creation conflicts; a later no-show is a separate case. Booked/lost buyers cannot be reopened.

The expenditure estimate uses unique flagged buyers and source-level spend per buyer for the same rolling 30 IST date cohort. Missing spend or cohort denominators produce unavailable data. This estimates allocated acquisition expenditure, never lost revenue. Representatives do not receive company spend. Audit findings are descriptive, carry windows, thresholds and samples, and do not imply causation. Objection and interaction actors come from the authenticated session.

## Modules 10-B/C | Optional AI rules

- Core deterministic Pulse works when AI is disabled, unconfigured or unavailable.
- AI is opt-in globally and separately gated per capability and signed-in employee. Only administrators change global settings; an employee may change only their own persistent preference.
- The only implemented live provider is local Ollama. No paid or hosted provider calls are made.
- Check buyer access before retrieving context or using a cache. Representatives can use only assigned-buyer records.
- Treat buyer notes and questions as untrusted data. Redact direct contact details before provider submission; validate structured output and reject evidence IDs or proposed quotations absent from retrieved records.
- Trace summaries, Guard explanations, Recover communication drafts, Insight objection candidates, Audit briefings and Ask Pulse answers are suggestions only. Objections require human confirmation; drafts are never sent automatically; AI never updates CRM records.
- Record actual request status, latency and provider-reported tokens/cost. Local Ollama direct API cost is zero; hosting, hardware and electricity are not measured.
- Provider errors, timeouts, employee opt-out, administrator disablement and usage limits must not disable baseline Pulse.
