# Attract CRM — final technical and security audit

## Assessment verification on 18 December 2026

The current handoff was checked against sections 03 to 07 of the local assessment. The original audit below describes an earlier checkpoint. Its PDF availability and open items reflect that date.

| Review area | Evidence from the isolated installation |
|---|---|
| Setup | The [README command](../README.md#start-on-windows) ran in 79 seconds with cached dependencies on a fresh volume, alternate loopback ports and a separate image tag. Cold download time depends on connectivity. The seed loaded 486 buyers, 507 enquiries and 155 spend records. |
| Capture and routing | The [rehearsal batch](../seed_data/rehearsal.csv) returned four new and one merged. Four different owners were assigned and the first buyer retained both enquiries. [Routing tests](../backend/tests/test_routing.py) also cover returning ownership. |
| Background work | The real worker produced both a manager alert and a reassignment for an untouched buyer. Another buyer progressed through recorded contact, qualification, reservation, reminder, completion and allocation of T1-0504. |
| Spend | The report returned all five sources. After one completed tour and allocation, Website showed INR 25,905 per visited buyer and per booked buyer. The other sources had no completed visits in this fresh workspace. Those rates were null. |
| Connectivity | The isolated local receiver accepted all five business event types. [Partner tests](../backend/tests/test_integrations.py) exercise the scoped key, replay and revocation behavior. [Reference checks](../backend/tests/test_reference.py) compare the example catalogue with the registered operations. |
| Usability | The administrator signed in and searched the API reference in Edge. The expanded partner request fit 390 and 1280 pixel viewports. The business workflow above was checked via HTTP with PostgreSQL and the worker. |

No live Meta delivery, remote repository sharing or video recording is claimed. The [WhatsApp simulator](WHATSAPP_DEMO.md) exercises booking locally. The Meta callback and outbound replies use fake transport in tests. Optional live Ollama benchmarks are separate from the default suite.

## Historical audit

**Checkpoint audited:** `4024f162b667fa515ea6600cba7ef9f5f0316f5b`; Module 12-B verification at `2b5a598` worktree plus documented changes.

**Review type:** implementation/security audit followed by isolated Module 12-B verification. Primary CRM data was inspected read-only; all browser mutations used the disposable verification database.

## Executive summary

The repository contains implementations and automated service-level coverage for the compulsory CRM areas, authentication and role controls, integrations, analytics, and optional Pulse capabilities. Module 12-B completed the previously outstanding isolated browser mutations, role probes and background recovery checks. No Critical or High severity implementation defect was reproduced. This is not a penetration-test result; the original assessment PDF remains unverified.

The two Medium findings identified below were addressed in Module 12-B: a safe one-command seed was added and exercised twice, and isolated saved-browser and role-isolation checks were completed. No Critical or High issue was reproduced during these checks. This verification is not a penetration test.

The source assessment PDF is intentionally local and was not available for this review. Compliance below is therefore mapped to the requirements transcribed in `docs/PRODUCT_REQUIREMENTS.md` and the project documentation, not independently compared with the source PDF.

## Mandatory assessment compliance matrix

Status meanings: **Implemented / automated evidence** means relevant code and tests were inspected and prior checkpoint results are recorded; it does not mean this audit reran those tests. **Partial / unverified** identifies a missing deliverable or verification gap. **Not assessed** means the source or live evidence was unavailable.

| Requirement in repository traceability | Implementation and evidence reviewed | Status / gap |
|---|---|---|
| M1 — public, manual and CSV lead intake; normalization, duplicate merge/conflict, source and enquiry history | `backend/app/intake.py`, `backend/app/lead_csv.py`; `backend/tests/test_intake.py`; `tests/browser/module12b-smoke.cjs` | Implemented; public/manual capture, CSV merge/conflict review and returning-buyer attribution persisted in the isolated browser suite. |
| M2 — fair project-aware assignment and returning-buyer ownership | `backend/app/routing.py`; `backend/tests/test_routing.py` | Service tests and the saved isolated returning-buyer owner/source/history workflow passed. |
| M3 — durable response deadlines, manager notification, reassignment, restart-safe worker | `backend/app/response.py`, `backend/app/worker.py`; `backend/tests/test_response.py` | Service tests and browser-closed isolated worker restart verified manager alert, reassignment, contact suppression and visit reminder. |
| M4 — seven stages, mandatory reasons/history, follow-up lifecycle | `backend/app/pipeline.py`, `backend/app/models.py`; service tests and browser smoke suite | Saved reason-validated stages and task create/reschedule/complete workflows persisted after reload. |
| M5 — capacity-safe visits, reminders, outcomes and unit allocation | `backend/app/visits.py`; `backend/tests/test_visits.py` | Service tests and isolated browser booking/reschedule/outcomes/reminder and duplicate-unit rejection passed. |
| M6 — expenditure CSV and acquisition-cohort cost metrics | `backend/app/analytics.py`; `backend/tests/test_analytics.py`; `docs/API_SPECIFICATION.md` | Automated fixtures assert import conflicts, attribution, costs, denominators and empty values. Browser import and saved metrics were not rechecked in this audit. |
| M7 — cumulative funnel, current distribution, source/representative breakdown, response average | `backend/app/analytics.py`; `backend/tests/test_analytics.py` | Automated tests assert stage progression/current distribution, conversion denominators, representative/source groups, average and empty cases. |
| M8 — authentication, sessions, role authorization and scoped records | `backend/app/auth.py`; `backend/tests/test_auth.py`; role-specific frontend routes | Code uses hashed session tokens, expiry, CSRF, password PBKDF2, failed-login throttling, route allowlists and owner scoping. The isolated browser suite verified anonymous denial and representative cross-owner read, mutation, export and capture outcomes; it was not exhaustive. |
| M9 — scoped REST keys and signed asynchronous webhooks | `backend/app/integrations.py`, `backend/app/webhooks.py`; `backend/tests/test_integrations.py`; `docs/API_SPECIFICATION.md` | Automated coverage includes key boundaries/revocation/scopes, shared-service lead creation, retry/recovery and unsafe destinations; API/webhook contracts are documented. This audit did not repeat the controlled live receiver demonstration. |
| Seed requirement — one reproducible command for project, ~500 fictional leads across five sources including repeats, month of spend, and six staff | README, seed service/tests and fictional fixtures | **Verified in isolation:** 486 buyers, 507 enquiries, five sources, six staff, nine units, 155 spend rows; replay retained counts and spend rows. |
| API examples, runnable tests, setup and repository hygiene | `docs/API_SPECIFICATION.md`, `README.md`, `backend/tests/`, `.gitignore`, `.env.example` | Docs, tests, fictional seed files and ignored local secret configuration exist. README-only setup under ten minutes and original PDF criteria were not independently timed/checked. |
| Individual authorship, research participation and exact assessment scope | `docs/PROGRESS.md`, `docs/MARKET_RESEARCH.md`, source assessment PDF | Owner preferences are labeled as guided research rather than competitor testing/interviews. The source PDF was unavailable; exact assessment compliance cannot be certified from this repository audit alone. |

Pulse and AI are optional extensions rather than a substitute for compulsory CRM scope. The inspected implementation includes permission-scoped deterministic services and optional AI safeguards, but no live-model or comprehensive AI security test was performed for this audit.

## Findings

### Medium

#### F-01 — Seed/setup deliverable is not one-command reproducible — resolved

**Resolved.** `python -m app.seed --demo` loads catalogue, staff, units, existing lead/pipeline/demo CSVs and spend through existing services. It refuses unrelated submissions/orphan leads, uses stable keys and preserves timer policy. Fresh isolated PostgreSQL seed and replay produced 486 buyers, 507 enquiries and 155 unchanged spend rows on replay.

#### F-02 — Required saved browser and direct authorization checks — resolved

**Resolved verification gap.** Tracked `tests/browser/module12b-smoke.cjs` used a separate database, volume, ports and API/worker. It verified saved capture/import/conflicts, returning ownership, stages/tasks/visits/units, Pulse recovery/objection, notification read persistence, AI-off deterministic use, and worker restart recovery. Direct probes verified anonymous denial (401), representative cross-owner reads/task mutation (404), and representative export/manual capture denial (403). This is not exhaustive penetration testing.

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
| Authorization | Central route/method allowlists in `auth.py`; lead scoping and 404 owner checks; manager supervision routes separated from general staff routes. | Browser suite verified anonymous denial (401), cross-representative reads/task mutation (404), export and manual-capture denial (403). Not exhaustive penetration testing. |
| Intake and routing | `intake.py` normalizes/validates data, locks identity keys, handles replay and conflicting identities, preserves returning-lead records; `routing.py` locks cursor/pool and filters active eligible reps. | Returning-buyer ownership and enquiry history persisted in the isolated browser suite. |
| Timers and pipeline | `response.py` derives deadlines from creation, serializes contact/escalation and stops after contact; pipeline services persist reasoned transitions and task events. | Worker recovery needs isolated end-to-end demonstration; service tests exist. |
| Visits and booking | `visits.py` locks slots/leads, enforces capacity, records outcomes and ties unit allocation to completed visits and project ownership. | Isolated browser booking, rescheduling, outcomes and duplicate unit rejection were verified. |
| Analytics | `analytics.py` uses unique lead rows, first-source channel, IST cohort boundaries, completed visits and allocated units; undefined rates return null; funnel progression is distinct from current-stage distribution. | Browser data reconciliation and all role-scoped report API probes are outstanding. |
| API keys and webhooks | `integrations.py` stores digests, checks active/revoked status and scopes. `webhooks.py` signs payloads, restricts configured destinations, rejects non-global IPv4, pins the validated address, verifies TLS hostname and does not follow redirects; transactional outbox uses bounded retry/lease recovery. | The code review did not constitute live security testing. Existing test and prior receiver evidence are recorded in project history. |
| AI | `backend/app/ai_gateway.py` has user/role-scoped context, redaction, evidence IDs and validation, injection-resistance instructions, preferences, limits, and deterministic fallback; `backend/tests/test_ai_gateway.py` covers key failure/fallback cases. | AI-disabled UI/API behavior and deterministic Pulse were verified; no live inference/benchmark was run. |
| Data and secrets | Fictional identities are documented in `docs/PRODUCT_REQUIREMENTS.md`; `.env.example` uses empty placeholders; `.env` and staff credentials are local/ignored per README. Git began clean at the checkpoint. | This review did not inspect secret values or run a repository-wide secret scanner; no secret was intentionally opened or printed. |

## Remaining unverified requirements and coverage limits

Module 12-B acceptance checks listed in the original prompt were completed in the isolated environment. The source assessment PDF was unavailable for direct comparison; setup time was not measured; comprehensive penetration testing and a backup/restore drill were not performed. These remain outside the evidence recorded here.

## Safe isolated verification approach for Module 12-B

The existing PostgreSQL test fixture in `backend/tests/test_intake.py` creates a UUID-named schema, installs metadata, seeds its own catalogue, and drops only that schema in fixture teardown. Reuse that pattern for API/service checks where feasible. It does not by itself provide a separately running frontend and independent worker, so it cannot replace the browser-persistence and restart tests.

For browser and worker checks, create a dedicated disposable PostgreSQL database or dedicated Compose project with a uniquely named database/volume, distinct loopback ports (for example API `8002`, UI `5174`), and independent API/worker processes. Seed only fictional isolated records. Before any cleanup, verify the exact project/database/volume names and that they do not refer to `attract-crm`'s primary volume or FinTrack resources. Never run broad `docker compose down -v`, `docker volume prune`, or reset commands. Capture baseline primary counts and verify them unchanged after testing; remove only explicitly named isolated resources. Keep AI globally disabled for deterministic checks and use controlled worker thresholds only in the isolated configuration.

## Module 12-B completion

The isolated seed, browser mutation, role-denial, AI-disabled, worker-restart, full regression, production-build, Alembic, primary-data comparison and scoped cleanup checks are complete. Evidence and exact results follow.

## Audit execution record

- Confirmed starting commit: `4024f162b667fa515ea6600cba7ef9f5f0316f5b`; working tree was clean before this audit document was added.
- Reviewed relevant requirements/business rules, progress and API docs; authentication, intake, routing, timer, worker, visits, analytics, integration/webhook and AI implementation paths; targeted test names/assertions; seed command and README instructions.
- Full backend regression: **131 passed, 2 skipped**, one Starlette/AnyIO deprecation warning. Frontend TypeScript/Vite production build passed (1,765 modules); Alembic reported no new upgrade operations.
- Seed command on fresh isolated PostgreSQL produced 486 buyers, 507 enquiries, five sources, six staff, nine units and 155 spend rows; replay retained totals and reported spend unchanged.
- Tracked browser suite verified persisted capture/import/conflicts, returning ownership, stage/task/visit/unit workflows, Pulse recovery/objection, AI-disabled operation, notification read state and direct role-isolation responses. Browser-closed worker restart recovered escalation and visit reminder; contact suppressed escalation; temporary settings restored.
- Primary table counts matched pre-test baseline: 520 leads, 545 submissions, 532 assignments, 35 transitions, 4 tasks, 9 task events, 39 notices, 9 visits, 25 visit events, 7 objections, 7 objection events, 4 interactions, 76 outbox events, 19 deliveries and 1 allocated unit.
- Fixed PostgreSQL `SUM(boolean)` in AI usage aggregation with an integer cast; added a regression test. Isolated verification containers and named volume were removed; primary CRM containers remain running.
- No confirmed Critical/High defects were identified in reviewed code paths. This is a bounded static review with noted dynamic verification gaps, not a security certification.
