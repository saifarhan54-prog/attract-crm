# Attract CRM — final technical and security audit

**Checkpoint:** `4024f162b667fa515ea6600cba7ef9f5f0316f5b`

**Review type:** read-only implementation and documentation audit. No application code, database, environment file, or existing CRM record was changed. No test suite was rerun; verification claims below identify whether evidence comes from inspected tests, prior checkpoint records, or this review.

## Executive summary

The repository contains implementations and automated service-level coverage for the compulsory CRM areas, authentication and role controls, integrations, analytics, and optional Pulse capabilities. This review did not confirm a Critical or High severity implementation defect in the inspected paths. That is not a penetration-test result: browser/API role isolation, several saved browser mutations, live background recovery, and the original assessment PDF remain unverified.

Two confirmed Medium findings need attention before submission: the documented demo seed is split across separate commands and a UI spend upload, contrary to the repository's own one-command seed requirement; and Module 11-F explicitly left important persistence and role-isolation scenarios unverified. The latter is a verification gap, not evidence that the feature is broken.

The source assessment PDF is intentionally local and was not available for this review. Compliance below is therefore mapped to the requirements transcribed in `docs/PRODUCT_REQUIREMENTS.md` and the project documentation, not independently compared with the source PDF.

## Mandatory assessment compliance matrix

Status meanings: **Implemented / automated evidence** means relevant code and tests were inspected and prior checkpoint results are recorded; it does not mean this audit reran those tests. **Partial / unverified** identifies a missing deliverable or verification gap. **Not assessed** means the source or live evidence was unavailable.

| Requirement in repository traceability | Implementation and evidence reviewed | Status / gap |
|---|---|---|
| M1 — public, manual and CSV lead intake; normalization, duplicate merge/conflict, source and enquiry history | `backend/app/intake.py`, `backend/app/lead_csv.py`; `backend/tests/test_intake.py`; README import instructions | Implemented with automated coverage. Actual persisted browser submission/import/conflict resolution is unverified at 11-F (`docs/PROGRESS.md`, Module 11-F). |
| M2 — fair project-aware assignment and returning-buyer ownership | `backend/app/routing.py`; `backend/tests/test_routing.py` | Service tests cover fairness, return handling, project eligibility, manual and concurrent assignment. Saved returning-buyer browser workflow remains unverified. |
| M3 — durable response deadlines, manager notification, reassignment, restart-safe worker | `backend/app/response.py`, `backend/app/worker.py`; `backend/tests/test_response.py` | Controlled-clock/service tests cover deadlines, races, restart recovery and no-alternative behavior. Browser-closed recovery against an isolated database remains unverified in Module 11-F. |
| M4 — seven stages, mandatory reasons/history, follow-up lifecycle | `backend/app/pipeline.py`, `backend/app/models.py`; `backend/tests/test_pipeline.py` | Automated transition, history, concurrency, task and ownership tests inspected. Saved stage/task browser mutations and reload persistence remain unverified. |
| M5 — capacity-safe visits, reminders, outcomes and unit allocation | `backend/app/visits.py`; `backend/tests/test_visits.py` | Service tests cover capacity races, restart, reminders, cancellation/no-show and unit allocation. Browser booking/reschedule/outcome/unit-booking persistence remains unverified. |
| M6 — expenditure CSV and acquisition-cohort cost metrics | `backend/app/analytics.py`; `backend/tests/test_analytics.py`; `docs/API_SPECIFICATION.md` | Automated fixtures assert import conflicts, attribution, costs, denominators and empty values. Browser import and saved metrics were not rechecked in this audit. |
| M7 — cumulative funnel, current distribution, source/representative breakdown, response average | `backend/app/analytics.py`; `backend/tests/test_analytics.py` | Automated tests assert stage progression/current distribution, conversion denominators, representative/source groups, average and empty cases. |
| M8 — authentication, sessions, role authorization and scoped records | `backend/app/auth.py`; `backend/tests/test_auth.py`; role-specific frontend routes | Code uses hashed session tokens, expiry, CSRF, password PBKDF2, failed-login throttling, route allowlists and owner scoping. Direct API role-isolation probes and all-role saved browser behavior were explicitly left unverified at 11-F. |
| M9 — scoped REST keys and signed asynchronous webhooks | `backend/app/integrations.py`, `backend/app/webhooks.py`; `backend/tests/test_integrations.py`; `docs/API_SPECIFICATION.md` | Automated coverage includes key boundaries/revocation/scopes, shared-service lead creation, retry/recovery and unsafe destinations; API/webhook contracts are documented. This audit did not repeat the controlled live receiver demonstration. |
| Seed requirement — one reproducible command for project, ~500 fictional leads across five sources including repeats, month of spend, and six staff | `docs/PRODUCT_REQUIREMENTS.md` rows 05–06; `README.md` seed instructions; `backend/app/seed.py`; `seed_data/generate.py` | **Partial.** The documented path separately starts/seeds catalogue and team, pipes the lead fixture, and uploads spend through Marketing. See finding F-01. |
| API examples, runnable tests, setup and repository hygiene | `docs/API_SPECIFICATION.md`, `README.md`, `backend/tests/`, `.gitignore`, `.env.example` | Docs, tests, fictional seed files and ignored local secret configuration exist. README-only setup under ten minutes and original PDF criteria were not independently timed/checked. |
| Individual authorship, research participation and exact assessment scope | `docs/PROGRESS.md`, `docs/MARKET_RESEARCH.md`, source assessment PDF | Owner preferences are labeled as guided research rather than competitor testing/interviews. The source PDF was unavailable; exact assessment compliance cannot be certified from this repository audit alone. |

Pulse and AI are optional extensions rather than a substitute for compulsory CRM scope. The inspected implementation includes permission-scoped deterministic services and optional AI safeguards, but no live-model or comprehensive AI security test was performed for this audit.

## Findings

### Medium

#### F-01 — Seed/setup deliverable is not one-command reproducible

**Confirmed requirement gap.** `docs/PRODUCT_REQUIREMENTS.md` requires one command that loads the project, about 500 lead rows from five sources with duplicate rows, one month of spend, and six staff. Current instructions in `README.md` instead run catalogue/backfill, pipe `seed_data/leads.csv` to `app.seed --leads`, then direct the operator to upload `seed_data/spend.csv` through the UI. `backend/app/seed.py` seeds catalogue/team and optionally consumes lead CSV from stdin; it has no combined demo-seed operation for spend. The generator creates reproducible CSV fixtures but does not load them all.

**Impact:** a reviewer cannot reproduce the complete assessment dataset through the single documented seed action. This also makes clean-install demonstrations more error-prone. It does not show that current stored data is corrupt.

**Correction:** add an explicit, idempotent demo-seed command that loads catalogue/team, leads and spend fixtures in a documented order; report inserted/unchanged/conflict counts; avoid deleting or replacing user data; and test it twice against a fresh isolated database, including expected source/staff/lead/spend counts. Keep fixture generation reproducible and all identities fictional.

#### F-02 — Required saved browser and direct authorization checks remain outstanding

**Confirmed verification gap, not a confirmed product defect.** `docs/PROGRESS.md` under Module 11-F explicitly says no isolated browser API/database pair was established. It lists public/manual capture, CSV import, duplicate resolution, returning-buyer assignment persistence, saved stage/task/visit/unit mutations, Pulse recovery/objection writes, notification read-state persistence, direct API role-isolation probes, AI-disabled behavior, and browser-based worker recovery as unverified. The inspected backend tests cover many service paths, but they do not establish browser persistence or endpoint access isolation end to end.

**Impact:** critical cross-layer acceptance requirements lack direct evidence, especially that browser identity and API authorization remain effective through actual requests and that worker actions survive process restart without changing the shared dataset.

**Correction:** perform the isolated Module 12-B checks listed below. Verify via reload and direct API calls with admin, manager, and two representatives; record expected status codes and ownership outcomes. Do not mutate the shared 520-buyer database.

## Potential risks and scope limits

These are not confirmed defects and should not be reported as such:

- `backend/app/worker.py` catches `SQLAlchemyError` around response/visit sweeps and does not catch arbitrary exceptions there. An unexpected non-database exception could prevent a heartbeat update for that interval; the health check should then expose the worker as unhealthy. No such failure was reproduced. Consider fault-injection coverage for unexpected job exceptions and verify scheduler recovery before treating this as a defect.
- Authentication, webhook DNS/IP restrictions, TLS and AI evidence controls were reviewed statically and against unit-test coverage. This audit did not perform penetration testing, DNS rebinding tests against a live target, session-fixation/browser exploit testing, or a live AI adversarial benchmark.
- Migration history and the previous no-drift report are documented, but this audit did not apply migrations to a newly provisioned independent database or compare a restored backup. Production backup/restore readiness is unverified.
- The actual assessment PDF was not available to compare section-by-section. The compliance matrix uses the project's own transcribed traceability requirements.

## Security and business-logic evidence reviewed

| Area | Evidence observed | Remaining boundary |
|---|---|---|
| Passwords and sessions | `backend/app/auth.py`: PBKDF2-HMAC-SHA256 (600,000 iterations), constant-time verifier comparison, opaque random cookie with only a digest stored, eight-hour expiry, active-user check, logout/session checks, CSRF token, login throttling. | Dynamic browser/session-expiry and direct role-isolation paths are not reverified here; unit coverage exists in `test_auth.py`. |
| Authorization | Central route/method allowlists in `auth.py`; lead scoping and 404 owner checks; manager supervision routes separated from general staff routes. API keys use separate scope checks in `integrations.py`. | Direct negative API probes for every role/resource, exports and mutations remain for Module 12-B. |
| Intake and routing | `intake.py` normalizes/validates data, locks identity keys, handles replay and conflicting identities, preserves returning-lead records; `routing.py` locks cursor/pool and filters active eligible reps. | No confirmed defect in reviewed paths; browser persistence gap remains. |
| Timers and pipeline | `response.py` derives deadlines from creation, serializes contact/escalation and stops after contact; pipeline services persist reasoned transitions and task events. | Worker recovery needs isolated end-to-end demonstration; service tests exist. |
| Visits and booking | `visits.py` locks slots/leads, enforces capacity, records outcomes and ties unit allocation to completed visits and project ownership. | Do not infer end-to-end UI integrity solely from service tests; browser unit booking remains unverified. |
| Analytics | `analytics.py` uses unique lead rows, first-source channel, IST cohort boundaries, completed visits and allocated units; undefined rates return null; funnel progression is distinct from current-stage distribution. | Browser data reconciliation and all role-scoped report API probes are outstanding. |
| API keys and webhooks | `integrations.py` stores digests, checks active/revoked status and scopes. `webhooks.py` signs payloads, restricts configured destinations, rejects non-global IPv4, pins the validated address, verifies TLS hostname and does not follow redirects; transactional outbox uses bounded retry/lease recovery. | The code review did not constitute live security testing. Existing test and prior receiver evidence are recorded in project history. |
| AI | `backend/app/ai_gateway.py` has user/role-scoped context, redaction, evidence IDs and validation, injection-resistance instructions, preferences, limits, and deterministic fallback; `backend/tests/test_ai_gateway.py` covers key failure/fallback cases. | AI-disabled workflow and access denial were explicitly unverified in 11-F; no new inference/benchmark was run. |
| Data and secrets | Fictional identities are documented in `docs/PRODUCT_REQUIREMENTS.md`; `.env.example` uses empty placeholders; `.env` and staff credentials are local/ignored per README. Git began clean at the checkpoint. | This review did not inspect secret values or run a repository-wide secret scanner; no secret was intentionally opened or printed. |

## Unverified requirements and missing coverage

The following were not verified during this audit; several were already marked outstanding at the 11-F checkpoint:

1. A fresh disposable database seeded twice from a single documented command, including month-of-spend totals and idempotence.
2. Saved UI mutations and reload persistence for capture/import/conflicts, returning buyer, stage, task, visit, unit allocation, objection/recovery, and notification read state.
3. Direct unauthorized API requests and cross-representative access for buyer details/history, tasks, visits, notifications, analytics, exports, and mutations.
4. AI globally disabled and employee opted out: UI state, direct endpoint rejection, no provider request, and deterministic CRM operation remaining available.
5. Worker restart recovery using isolated short response/reminder thresholds with browser closed; verify exactly-once state effects and restore defaults in the isolated environment.
6. Clean install and migrations on a new database, followed by upgrade/current-schema consistency; backup/restore was not assessed.
7. Setup time under ten minutes and exact source-PDF deliverable compliance.
8. Full dynamic security testing (session lifecycle, CSRF/origin, API-key revocation, webhook destination/DNS behavior, injection and resource limits).

## Safe isolated verification approach for Module 12-B

The existing PostgreSQL test fixture in `backend/tests/test_intake.py` creates a UUID-named schema, installs metadata, seeds its own catalogue, and drops only that schema in fixture teardown. Reuse that pattern for API/service checks where feasible. It does not by itself provide a separately running frontend and independent worker, so it cannot replace the browser-persistence and restart tests.

For browser and worker checks, create a dedicated disposable PostgreSQL database or dedicated Compose project with a uniquely named database/volume, distinct loopback ports (for example API `8002`, UI `5174`), and independent API/worker processes. Seed only fictional isolated records. Before any cleanup, verify the exact project/database/volume names and that they do not refer to `attract-crm`'s primary volume or FinTrack resources. Never run broad `docker compose down -v`, `docker volume prune`, or reset commands. Capture baseline primary counts and verify them unchanged after testing; remove only explicitly named isolated resources. Keep AI globally disabled for deterministic checks and use controlled worker thresholds only in the isolated configuration.

## Prioritized Module 12-B checklist

1. **P0 — Establish isolation:** record primary buyer/history counts; create disposable DB/project/ports; prove its database identity; load synthetic fictional fixtures only.
2. **P0 — Authorization probes:** test each role against allowed and forbidden direct API reads/mutations, history, tasks, visits, notices, analytics and exports; include two reps with different ownership.
3. **P0 — Browser persistence:** execute the missing Module 11-F mutations, reload each page, and verify event/history state and expected validation/errors.
4. **P0 — Background durability:** close browser, trigger reminder/escalation, restart worker mid-pending work, verify persisted single notification/reassignment and no duplicate side effects.
5. **P1 — AI off and privacy:** globally disable AI and opt out one user; assert UI and API refusal, no outbound inference, and continued deterministic Pulse behavior.
6. **P1 — Reproducible seed:** implement and test the one-command fixture requirement from F-01, including repeat execution and spend totals, in a fresh disposable DB.
7. **P1 — Migration/install:** initialize empty isolated DB, upgrade through current revision, inspect Alembic head/drift and run selected/full tests only after fixes.
8. **P2 — Submission readiness:** compare the source assessment PDF directly, time README-only setup, verify endpoint examples against live responses, and record exact remaining limitations.
9. **P2 — Cleanup and integrity:** restore temporary settings, verify primary data counts/checksums unchanged, remove only the verified isolated resources, and retain repeatable smoke scripts in a tracked test location.

## Audit execution record

- Confirmed starting commit: `4024f162b667fa515ea6600cba7ef9f5f0316f5b`; working tree was clean before this audit document was added.
- Reviewed relevant requirements/business rules, progress and API docs; authentication, intake, routing, timer, worker, visits, analytics, integration/webhook and AI implementation paths; targeted test names/assertions; seed command and README instructions.
- Used the recorded Module 11-F result of **128 passed, 2 optional live tests skipped**, frontend production build passed, Alembic no drift. These are prior checkpoint results, not tests rerun for this audit.
- No tests, migrations, browser actions, external webhook calls, AI inference, seed commands, database mutations, or Docker cleanup were performed for this audit.
- No confirmed Critical/High defects were identified in reviewed code paths. This is a bounded static review with noted dynamic verification gaps, not a security certification.
