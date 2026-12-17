# M5 verification

- PostgreSQL regression suite passed all 86 tests, including 11 new cases. One Starlette/AnyIO deprecation warning remains. Coverage includes project isolation, slot validation, races for one place, shared capacity, duplicate active visits, reminders after reconnect, missed windows, replacement, cancellation, lost opportunities, no-show recovery, concurrent unit allocation and safe reseeding. Alembic found no schema drift. TypeScript and the Vite production build passed.
- On 17 December 2026 IST, qualified fictional buyers Aisha Deka and Devansh Nair through the local API. In Edge, configured an 18-second reminder, created a two-place slot and confirmed both reservations. Verified Visit Booked and confirmations. Edge closed at 01:56:28. PostgreSQL showed two reminders due at 01:56:50 and exactly one notice per visit at 01:56:51. Restored 900 seconds for new reservations.
- Reopened Edge, checked notifications, recorded Aisha's completion and verified Visit Done. Allocated Windsor T1-0504 and inspected the Booked timeline. Marked Devansh absent after the slot ended, verified Qualified and rescheduled to 18 December at 11:00 IST. Visit 3 links to no-show 2. Inspected the calendar at 1440 and 390 pixels, including mobile navigation and visit history.
- Before and after the migration and demo, ordered row checksums matched for the original 500 buyers, 525 submissions, 502 assignments, two transitions, one task and three task events. Both previous notices remain. Only the read timestamp of alert 1 changed between checks, verified by comparing the checksum with that timestamp excluded.

# M4 verification

75 tests passed, including the previous 58. PostgreSQL cases cover concurrent moves, protected stages, missing reasons, transactional contact, historical duration preservation, task dates, owner changes, stale updates, cancellation on loss, rescheduling, overdue filters and completion history. Verified Alembic schema and frontend build.

In Edge, searched seven lanes for fictional buyer Rhea Kashyap, recorded phone contact, submitted a whitespace-only reason (422), qualified with confirmed budget and timeline and opened the buyer profile. Created a 19 December 2026 11:00 IST task, moved it to 20 December 14:30 IST and completed it. Reopened from Completed and inspected both stage events and all three task events. Checked both workspaces at 390px. Database checksums matched for the pre-M4 499 buyers including response fields, 524 submissions and 501 assignments.

# M3 verification

Controlled-clock PostgreSQL tests cover early, exact and late contact, concurrent locking, missed deadlines, repeated ticks, policy snapshots, project exhaustion, no retry loops and legacy exclusion. The migration itself was checked against the running prototype by comparing original buyer, submission and assignment checksums.

Live 30/60 second test on 16 December 2026 (UTC). Created Amrita Sarma at 17:53:23.041. Recorded Neel Dutta's successful contact through Edge after 0.579 seconds. Restored defaults, closed the demo browser at 17:53:24.551 and restarted the worker. PostgreSQL showed Amrita's alert at 17:53:54.780 and automatic transfer at 17:54:24.791. Reopened Edge and verified both notices, unread change, link to profile, assignment history, escalation list and overdue filter. Neel had no alerts or transfer.

# Verification record for M2

- Ran 42 tests against PostgreSQL including all 23 earlier tests and 19 routing cases. The isolated tests cover two projects, empty pools, stale edits, rollback, idempotent backfill, duplicate ownership, invalid or conflicting submissions and eight simultaneous buyers over two full cycles. No demonstration tables were reset. One upstream Starlette/AnyIO deprecation warning remains. Alembic check and the frontend production build passed.
- Existing data before and after backfill matched for 486 buyers and 508 enquiries. Submission checksum 7f46168821c4393955e3304a58aaee07 was unchanged. The first pass distributed 122/122/121/121 in seed order. Repeating the pass added zero records.

|Live scenario|Observed result|
|---|---|
|A. Five new buyers after backfill|Aditya, Meera, Vikram, Ishita, Aditya. Rotation started after Ishita.|
|B. Avni Bhat returned via public enquiry with a different source|Aditya remained owner and both cursors stayed unchanged.|
|C. Reassign Avni in Edge|Recorded Nandita Sharma, buyer-requested change, Aditya to Vikram. Two history entries. Another enquiry retained Vikram.|
|D. Send blank reason to API|422 and no change.|
|E. Set project rotation with only Ishita and Meera|Ishita, Meera, Ishita.|
|F. Disable Meera|Next buyer went to Ishita. The review filter flagged Meera's 123 existing buyers during the test.|
|G. Restore global mode and upload two rows in Edge|Arun Pal was new, Aarav Sethi returned. Both belonged to Meera. One new, one merged, zero invalid or conflicting rows.|
|H. Restart Attract database, API, web and worker|Project and global cursors persisted. Suhani Gupta went to Vikram after Meera. All four services healthy.|

Edge also verified the sales team link and owner filter. Leads, team, settings and status pages fit a 390px viewport. Final database totals were 497 buyers, 522 submissions and 498 assignment events (486 backfill, 11 initial, 1 manual). Default policy restored. These are historical results, not static UI counts.

# Verification record for M1

16 December 2026. Run the [README verification commands](../README.md). Each intake test uses its own randomly named PostgreSQL schema. The suite creates and removes only those test schemas.

- 23 tests passed including the five foundation tests. One upstream Starlette/AnyIO warning. Six simultaneous enquiries yielded one buyer and five returns. Database uniqueness, identifier aliases, two-profile conflict, review, rollback, mixed CSV counts, replay, malformed files, hierarchy validation, filtering, formula escaping and public privacy passed.
- Applied 001_intake and ran alembic check. TypeScript and Vite production build passed.
- On empty buyer tables the seed CSV produced 480 new, 20 merged, zero invalid and zero conflicting rows. Confirm five sources. The seed command replay preserved total rows.
- Edge at 1440px. Submit Priya Sharma via default page and property portal link, then enter Rohan Das manually as Private Preview / Referral / Resident network. Upload demo.csv once. Observed 4 new, 1 merged, 0 invalid and 0 conflicts. Search Priya by email, inspect two chronological records with Website first, then Property Portal. SQL confirmed both on buyer 481. Filtered CSV contained only Priya, full CSV had 486 unique IDs. Pagination worked. At 390px width the lead list, enquiry and status pages had no horizontal overflow.
- These counts depend on starting state. Use rehearsal.csv once on the current local instance for another 4/1 split. Future test scenarios below remain plans unless covered above.

# Testing plan

Planned checks only. Use Pytest with isolated migrated PostgreSQL, API clients per role, injected UTC clock, independent racing sessions and a local recording webhook receiver. Assert persisted rows and responses after commits. Run actual worker separately for restart and wall-clock checks. Use focused frontend tests for forms, scope, stale edits and accessibility. Repeat with fresh fixtures. All expected outcomes in a row must hold to pass.

|ID|Input / action|Expected and pass condition|
|---|---|---|
|T1|Web, manual and CSV intake with valid channel, one malformed phone, unknown triple and bad headers. Export and parse CSV.|Valid rows persist with matching fields. Invalid rows have numbers, bad header writes nothing. Export counts and escaped values match scope.|
|T2|Submit +919000000001 and local equivalent concurrently, then same email with changed case and new phone. Try phone of A and email of B. Replay request.|One lead, three distinct valid submissions, aliases and unchanged first source. Conflict 409 changes neither buyer. Replay adds nothing. Force rollback after assignment and verify no partial rows or events.|
|T3|Four active ordered reps, five unique leads, repeat first, then sixth. Race two fresh submissions.|Owners 1,2,3,4,1,1,2. Next two consume positions 3 and 4 once in either commit order.|
|T4|Temporary projects TIR-GHY and an isolated second fixture with disjoint pools. Disable a rep, exhaust pool, try blank reason, two edits at same version and return after manual change.|Only eligible project reps selected. Empty pool visible to manager. Blank rejected. One edit wins and one conflicts. Return retains replacement and history.|
|T5|A=5 B=10. Contact at 4, 5, 6 minutes or never. Advance to 10 and run two workers.|First two on time. Late and unanswered alert once each. Only unanswered changes owner once with reason. No alternative produces exception.|
|T5b|Demo clock at 29, 30, 59 and 60 seconds from creation with worker ticks.|No action, alert, no further action, one reassignment respectively. Verify standard configuration remains 300/600 seconds.|
|T6|Close browsers, halt worker across both deadlines, restart twice. Race contact with replacement. Repeat with browser closed and worker running normally.|Durable alert then one eligible replacement, no duplicate rows. Committed contact blocks later replacement. Normal run within one poll of due time.|
|T7|Walk full pipeline with reasons. Try skipped edge, blank reason, lost, wrong project, invalid unit and two simultaneous bookings of T1-0504.|History matches actor/time/reasons. Invalid writes leave history unchanged. One sale wins, stored unit and project match. Lost closes open work.|
|T8|Create past and future tasks, advance past due, reassign and complete twice.|Reject past. Overdue visible to new owner only among reps. One completion, no overdue residue.|
|T9|Two qualified buyers compete for one slot. Try wrong project, past slot, overlap and second reservation.|Exactly one active reservation, confirmation and related stage. Other requests fail without partial stages.|
|T10|Reserve 30 minutes ahead. Poll twice at minus 15. Cancel another visit. Try early outcome, then done or no-show at end.|One timely reminder per active visit, none after cancellation. Reject premature or repeated outcomes. Done advances, no-show returns to qualified.|
|T11|Upload INR 1200 for source A, four new buyers, duplicate submission via B, two completed visitors, one repeat visit and one sale. Try negative, duplicate date, missing spend and no conversions.|A costs 300/600/1200. No attribution drift or duplicate spend. Reject invalid amount and conflicting total. Undefined ratios show N/A. Check a Dec 31 buyer visiting Jan 2 appears only in the Dec cohort as of Jan 3. Check IST midnight boundary.|
|T12|Three buyers, responses 60s, 180s and none. Change one owner and stage. Filter by source.|Mean 120s with two responders and one unanswered. Each grouping sums to scoped three before filtering and matches filtered records after.|
|T13|Login as each role, disabled user and bad password. Rep requests another buyer by ID, search, history, visit, task, notification, report and export. Sign out.|No unauthorized data or edits. Admin can configure, manager reassigns, rep acts only on own. Invalid and expired sessions fail.|
|T14|Call keyed lead, stage and visit routes with missing, revoked, wrong scope and valid keys. Send same buyer via portal, ad and staff.|401/403 as appropriate. Valid calls use same owner and one history. JSON has shared project ID, canonical phone and valid booked unit without credentials.|
|T15|Configure receiver. Create, assign, advance, reserve and sell. Simulate rollback, 500, timeout, recovery, permanent 400 and exhausted retries.|All five event types POST signed snapshots. No event on rollback. Stable IDs across retries, one logical effect, visible attempt history and terminal failure.|
|T16|Run one seed command on two clean databases and repeat on one. Compare counts and stable fixture IDs.|One project, 500 rows from five sources including 20 repeats, 480 distinct buyers, one month spend, 1 admin, 1 manager, 4 reps. No duplicate records on rerun. Only fictional data.|

## Live rehearsal in section 05 order

Approved solution to seed overlap: keep the full seed loaded. Prepare a supplementary fictional lead CSV with four fresh rows and one repeat from that file, distinct from seed contacts. Use a fresh batch per rehearsal. Also test the full 500-row file on empty lead tables for 480 new and 20 merged.

|ID|Live action|Pass evidence|
|---|---|---|
|D1|Import supplementary CSV|Four new and one merged visible with preserved history.|
|D2|Inspect owners and resubmit first buyer|Four rotating reps and original owner on return.|
|D3|Leave one new lead untouched with 30-second demo alert and 60-second replacement from creation|Manager sees real automatic alert. No refresh-triggered job.|
|D4|Use another qualified buyer, reserve near-term slot with shortened demo reminder interval, wait for reminder then mark done after start|Distinct confirmation, timely reminder and visit done persisted.|
|D5|Open spend report on seeded dates with completed visits in each source|All five source CPL and CPV values reconcile to underlying counts.|

## Release and optional gates

- G1 Review dated public research notes, individual ownership, original design, fictional fixtures, permission clarification and ordered milestone evidence before claiming compliance.
- G2 Time a fresh README-only setup including seed under ten minutes. Observe untrained rep workflow and D1-D5 live without errors. Review code readability, consistency and tracked files/history for secrets.
- G3 Run core suites and compare each route with runnable request/response examples and sample webhook. Verify repository access and playable 3-5 minute demonstration of all five steps.
- G4 Check recipient, subject, both accessible links, deadline and delivery confirmation. Rehearse seeded offline-capable local walkthrough on laptop and explain code and API.
- X1 Optional broker test: two brokers tag same buyer. First valid tag wins for 60 days. Check expiry boundary, booked-only payout and monthly ranking.
- X2 Optional WhatsApp test: text answers on Meta test number collect budget, BHK and timeline and book one available slot. No voice.

## Modules 6 and 7

90 PostgreSQL tests passed including four reporting tests with known totals. Cases cover replay, conflicts, zero and missing spend, rounding, IST midnight, first attribution, repeated visits, property booking, Lost, cancellation, owner scope and zero-second responses. Edge verified CSV import and replay, source and owner filters, empty range and navigation to Aisha Deka's booked unit. TypeScript and Vite production build passed. One existing Starlette/AnyIO deprecation warning.

## Module 8 verification

94 tests passed with one Starlette/AnyIO deprecation warning. Tests cover invalid credentials, logout and replay, expiry, CSRF, disabled sessions, direct requests, export access, current ownership, forged actor input, task dates, visits, notification isolation, analytics, public intake and historical behavior. Regression fixtures use an isolated test session. Authentication tests exercise the login endpoint.

TypeScript and Vite passed. Headless Edge checked the public form, sign-in gate, role navigation, account logout, profile, calendar, performance and administrator settings restrictions. Verified all three layouts at 1440 and 390 pixels and signed in with all six accounts. The four representative totals were 126, 127, 124 and 125. No new customer submissions were necessary in the live database.
## Module 10-A checks

- Isolated PostgreSQL tests use admin, manager and representative sessions; verify Pulse counts and timeline ownership scope.
- Confirm stable Guard keys, evidence timestamps and closed-buyer exclusion. Check resolution updates are audited.
- Verify event order, authenticated actor, IST rendering, interaction recording and elapsed intervals without synthesizing activity.
- Verify one recovery task per no-show, duplicate conflict, pending/completed/cancelled outcomes, closed-lead rejection and existing visit-service reschedule constraints.
- Verify objection category validation, actor attribution, resolution history, total versus unique counts and source/project/stage/representative groups.
- Verify same-period cost arithmetic, missing spend and zero denominators, representative spend privacy, audit windows and insufficient samples.
- Browser walkthrough imports optional fictional `pulse_scenarios.csv`, then records interaction/objection/visit outcome through the UI. Outcomes are created live, never pre-seeded.

## Module 12-B isolated final verification

Use [`tests/browser/README.md`](../tests/browser/README.md) and `compose.verify.yaml`. This project uses database `attract_verify`, volume `attract-crm-12b_verify-data`, API `127.0.0.1:18001`, and UI `127.0.0.1:15173`, with separate image tags. The smoke script checks the Compose configuration, named volume, and API/worker/frontend database or port before running browser mutations.

The single complete seed is `docker compose run --rm api python -m app.seed --demo`. It imports the existing fictional lead, pipeline, capture, and spend CSV fixtures through the established intake and spend services. Stable request keys and database uniqueness make a repeat non-destructive. It rejects unrelated submissions and orphan leads instead of blending assessment fixtures into a live customer database. Baseline seed leads receive a one-hour/two-hour response timer snapshot to avoid generating hundreds of demo escalations; the existing routing policy is restored after import.

The tracked Playwright smoke suite uses the existing local `playwright-core` package and Microsoft Edge; it does not add a dependency. Its completed coverage and results are recorded in `docs/PROGRESS.md`. Mutations are confined to the explicitly named verification database. The smoke suite temporarily uses 30/60-second response thresholds and a 60-second visit reminder, verifies work after browser closure and worker restart, then restores the isolated policy. No reset or broad Docker cleanup command is part of the suite.

## Modules 10-B/C | AI verification

- Check administrator-only settings/status/usage, invalid provider URLs, unavailable models and hosted-provider rejection.
- Verify global, per-capability and employee switches; disabled calls do not invoke a provider. Verify request and recorded-expenditure limits.
- Use clearly identified test doubles to verify Ollama request formatting, bounded retries, timeout, Pydantic output, evidence ID checks, exact quote checks and graceful fallback. These are not live inference benchmarks.
- Verify owner-scoped context, PII redaction in notes/questions, employee-isolated cache, data-version invalidation and authorization before cache lookup.
- Run PostgreSQL regression tests, migration drift check, production build and role-based browser walkthrough. If a local runtime/model is available, evaluate factual accuracy, extraction quality, hallucination, latency and memory separately; do not install it without approval.

### Module 12-B completed results

- `python -m app.seed --demo` on fresh isolated PostgreSQL: 486 buyers, 507 enquiries, five sources, six staff, nine units and 155 spend rows. Replay preserved buyer/enquiry totals and left all 155 spend rows unchanged.
- Browser suite passed persisted capture/import/conflict, returning-buyer, stage/task/visit/unit, Pulse recovery/objection, notification read-state, AI-disabled and direct authorization scenarios.
- With the browser closed, worker restart recovered response escalation and visit reminder; contact suppressed escalation. Temporary timer/reminder settings were restored.
- Backend: 131 passed, 2 skipped; one upstream Starlette/AnyIO deprecation warning. Frontend production build passed (1,765 modules). Alembic: no new upgrade operations.
- Primary counts matched baseline across leads and histories. The exact disposable `attract-crm-12b` project and `attract-crm-12b_verify-data` volume were removed; primary containers remained running.
