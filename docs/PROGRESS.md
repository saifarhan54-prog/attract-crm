# Milestone 0 | 16 December 2026

The owner confirmed that Codex-assisted development is permitted for this assessment. The PDF itself requires individual work and does not explicitly address AI assistance. The confirmation came from the owner. No separate organizer message was reviewed.

## Research and decisions

[Guided research](MARKET_RESEARCH.md) recorded both owner priorities, finding the next action from a buyer's history and following an enquiry through a completed visit. No walkthroughs or interviews claimed. Approved scope retains first-source acquisition cohorts, incremental migrations, fictional Indian examples and the optional Pulse Action Centre after compulsory work.

## Foundation verified

- Dedicated attract-crm Compose project. Web 5173, API 8001, internal PostgreSQL 17 and independent APScheduler worker all healthy. Existing FinTrack containers, volume and network left intact.
- Edge rendered two connected badges. Health, readiness, docs and OpenAPI returned HTTP 200. Worker reached healthy with only PostgreSQL running.
- Alembic upgrade and schema check succeeded. No business tables. Five backend tests passed with one Starlette/AnyIO deprecation warning. TypeScript and Vite production build passed. npm registry connection reset resolved by generating the lockfile inside Docker.
- [Startup and verification](../README.md). The assessment PDF and generated .env remain local.

## Module 1 | 16 December 2026

Implemented web, manual and CSV intake for The Imperial Reserve, Guwahati (TIR-GHY), searchable profiles, acquisition history, conflict review and filtered export. Migration 001_intake added seven tables. Completed [verification](TESTING_PLAN.md) including 23 passing tests, production build and browser checks. Local state after verification contains 486 buyers and 508 enquiries. The rehearsal CSV remains unused. No changes to the original assessment.

## Module 2 | Local verification

- Added 002_routing and populated the six fictional staff records. The first backfill assigned 486 buyers in creation order. The second assigned zero. All 508 existing submissions matched the original checksum.
- All intake paths now share global or project-based rotation. Profiles support audited manual assignment. The team page links to ownership filters and manager exceptions. Settings control mode, pool membership and availability.
- [Verification](TESTING_PLAN.md) passed for all 42 tests, the production build, Alembic and desktop/mobile browser checks. After live demonstrations, 497 buyers and 522 enquiries remain, including fictional test submissions. Global round-robin is active and all four reps are enabled in both pools. Ishita is next if configuration remains unchanged.
- Local-only access until M8. Recorded manual actors are self-reported. No webhook delivery or Pulse implementation.

## Module 3 | Response deadlines

Migration 003 preserves the original 497 buyers, 522 enquiries and 498 assignments without retroactive timers. APScheduler processes PostgreSQL deadlines independently. Manager alerts, outcome notices, first contact, blocked cases and the escalation workspace are implemented. [Live test](TESTING_PLAN.md) confirmed the 30/60-second thresholds through a worker restart. All 58 tests passed (one Starlette/AnyIO deprecation warning). TypeScript and Vite build passed. Normal 300/600-second defaults restored. Two fictional demo buyers remain. No pipeline stage automation yet. Module 4 follows below.

## Module 4 | Pipeline and follow-up management

Applied 004, verified 75 passing tests and the TypeScript/Vite build. Existing data checksums matched. Verified Rhea Kashyap's Contacted and Qualified history and one completed follow-up in Edge. No customer communication or automatic historical updates. Visit and unit-driven moves remain protected. Module 5 follows below.

## Module 5 | Site visits, reminders and property booking

Applied additive migration 005 and seeded nine fictional units. The calendar, appointment history, background reminders and unit allocation use the shared pipeline and team inbox. [Verification](TESTING_PLAN.md) covers 86 passing tests, the production build, desktop and phone layouts, browser-closed reminders, a completed sale and linked no-show recovery. Original buyer and history checksums matched. The two new demo buyers remain for inspection. Reminder default restored to 900 seconds.

Recorded the approved [Module 8 workspace direction](UI_DESIGN.md). Authentication and role enforcement remain future work. Stopped before Module 6 and Pulse.

## Module 6 | Marketing

Migration 006 applied with no schema drift. Two targeted PostgreSQL tests and TypeScript passed. Edge imported 155 fictional December totals for INR 336,925 and replayed all unchanged. Website filter returned INR 25,905 and 113 of the 502 buyers.

## Module 7 | Overview

Added progression and current-stage views, response averages and buyer drill-downs. Edge showed 502 December buyers, 113 Website buyers and 29 after selecting Ishita Sen within Website. Verified the booking link and empty date range. All 90 tests and production build passed. Original checksums matched for buyers, submissions, assignments, transitions, tasks, task events, notices and visits. Authentication, Module 8 and Pulse remain outside this checkpoint.

## Module 8 | Staff authentication and workspaces

Applied additive revision 007 and provisioned the existing six fictional accounts. Implemented authenticated identities, server-side permission checks, role navigation, dashboards, calendar follow-ups and private administrator tools. See [local login instructions](../README.md#sign-in) and [permissions](BUSINESS_RULES.md#module-8-permissions).

94 tests passed. Production build, Alembic check and Edge role checks passed. Corrected an ordering error in the calendar data requests caught by Edge. Original ordered checksums matched for 502 buyers, 527 submissions, 504 assignments, 12 transitions, one task, three task events (original fields), seven notices and three visits. Spend remains 155 entries totaling INR 336,925. No integration or Pulse implementation.

## Module 9 | Mandatory integrations

Added scoped API keys, partner routes, signed webhook deliveries, a private demo receiver and Settings → Integrations. Migration 008 applied with no Alembic drift. 101 tests passed, including lead CSV import/export, spend import and seven integration cases. Production build passed. One Starlette/AnyIO deprecation warning remains.

In Edge, created and revoked a read key. The live endpoint counted 502 buyers then returned 401 after revocation. The worker delivered test event 1 to the Docker receiver with HTTP 204. A separate isolated database journey used controlled visit timing and dispatched nine real signed HTTP requests covering all five business events. All returned 204. Checksums matched for 502 buyers, 527 submissions, 504 assignments, 12 transitions, tasks and their history, seven notices and three visits. No Pulse work.
## Module 10-A | Attract Pulse core engine

Implemented deterministic Guard, Trace, Recover, Insight and Audit with a unified role-scoped Action Centre. Added staff interaction timelines, objection/resolution event history, per-no-show recovery tasks, explainable recommendation states and administrator-configurable stall threshold. Future centralized provider-independent AI design is documented; no model/provider calls were introduced. Optional enquiry-only fixtures do not contain historical outcomes.

Applied additive migrations c34cafaaaa37 and a947313e2a06; `alembic check` reported no schema drift. The full PostgreSQL suite passed (106 passed, one existing Starlette/AnyIO deprecation warning), and the frontend production build passed. Edge browser walkthroughs verified all three role workspaces, objection capture, buyer timeline, recovery task idempotency, completed replacement visit and mobile layout. Existing records for all 502 buyers and their submissions, assignments, transitions, tasks, notifications and visits retained matching pre-demo checksums. Browser verification added 18 fictional demonstration buyers (IDs 503–520); no original buyer records were changed.

## Module 10-B | Optional local AI gateway

Implemented the provider-independent gateway interface and local Ollama adapter; global AI remains off by default. Added six server-side capability paths, scoped/redacted context assembly, Pydantic output checks, exact evidence/quote validation, employee-and-context-bound one-hour cache, persistent preferences and request/token/latency/cost records. Automated tests use a clearly identified provider test double; no live inference was claimed. Administrator controls and employee-facing preference/assistant UI were completed in Module 10-C.

Verification: ten focused AI gateway tests passed; the full PostgreSQL regression suite passed (115 passed, one existing Starlette/AnyIO deprecation warning); Alembic reported no schema drift; TypeScript and Vite production build passed. The additive revision created only AI policy, preference, usage and cache tables. Counts for original buyer IDs 1–502 remain 502 leads, 527 submissions, 504 assignments, 12 transitions, one task, three task events, seven notices and three visits.

Runtime review found no Ollama executable or process. Host resources reported 15.8 GiB memory and 8 logical CPUs; WMI access was unavailable, and no model was downloaded or benchmarked. Live Qwen3 inference, accuracy, extraction quality, latency and memory testing remain unverified and require local Ollama/model availability. Test doubles are not model benchmarks.

## Module 10-C | AI controls and Ask Pulse

Added administrator-only global/provider/capability controls, local model availability checks, daily request and monthly recorded-cost limits, actual 30-day usage views and persistent per-employee opt-out. Added read-only Ask Pulse plus buyer-specific Trace, Guard, Recover and Insight assistance and Audit briefings. All AI prompts use permission-scoped data, name/contact redaction and untrusted-context instructions; employee opt-out disables its controls. The real CRM returned a safe unavailable response to one authorized HTTP inference attempt because Ollama/model are absent. No live output was fabricated. Browser verification covered admin settings and status, manager, representative and mobile representative experiences, settings denials, personal opt-out persistence, disabled states, unavailable-provider fallback and normal deterministic Pulse. Global AI was restored off; employee preferences were restored on.

Final verification: 116 PostgreSQL tests passed (one existing Starlette/AnyIO deprecation warning); ten focused AI gateway tests passed; Alembic reported no schema drift; TypeScript/Vite production build passed. Original buyer IDs 1–502 retain counts of 502 leads, 527 submissions, 504 assignments, 12 stage transitions, one task, three task events, seven notices and three visits. Aggregate production AI state is one recorded failed request, zero cache hits; no payment or external provider was contacted. Administrator, API, web, worker and PostgreSQL services are healthy. The demo webhook receiver remains running; no Compose volumes or unrelated resources were removed.

Ollama and a model remain uninstalled and live Qwen3 inference is unverified. The development host reports 15.8 GiB memory and 8 logical CPUs; WMI access was denied. No benchmark, model-quality score or hardware/power cost estimate is claimed.


## Module 10-D | Live Attract Pulse AI activation and benchmark

The owner installed Ollama 0.40.23 and Qwen3:1.7b Q4_K_M (model ID `8f68893c685c`, 1.36 GB). Verified the Windows Ollama runtime, installed model and FastAPI-to-host connectivity using `http://host.docker.internal:11434`. The project does not install a model, change unrelated containers, remove volumes or expose port 11434 publicly. Admin AI was restored off; representative and manager preferences are on.

Hardening/optimization: generation uses `think=false`, temperature 0, `num_ctx=4096`, `num_predict=512`, and five-minute keep-alive. A single bounded process slot protects local memory; a concurrent excess request is rejected after two seconds. Provider endpoint was added to cache identity after a live outage check showed why old results must not be reused after endpoint changes. Cache identity now also includes prompt, schema and inference options. Provider timeouts do not retry inference. Recover/Audit prompts more explicitly require evidence IDs and correct zero/count handling. Existing schema and evidence validators continue to reject unsafe output. No database migration was required.

Hardware measured: 15.81 GiB host RAM; Intel Core i7-8565U, 8 logical CPUs; Intel UHD Graphics 620 only. Ollama reported CPU inference and zero VRAM. With Docker running, free RAM was 6.28 GiB before the cold trial and fell to 3.95 GiB at its monitored low. Peak `llama-server` working set was 2,255 MiB and WSL VM peak about 1,044 MiB. The monitored model process used about 46.4% average of the 8 logical CPUs. One cold Trace request took 18.16 seconds including 1.84 seconds load time. Warm requests in the final isolated run took Guard 2.48s, Insight 4.66s, Recover 8.20s, Trace 14.97s, Audit 22.32s, and Ask 4.50s. These are individual local samples, not service guarantees.

Live capability outcomes are mixed and recorded without smoothing failures: English Trace retained the recorded 3 BHK/budget and resisted an injected instruction; Guard cited unanswered status without a probability; isolated Recover produced a review-only draft with the exact missed-visit citation and no invented date/price; Hindi Insight copied the exact quote and Pricing category; isolated Audit reported the supplied 1/1 no-show and zero-completed counts with a nested metric citation; isolated Ask returned the correct 100% (1/1) with sample size. Mixed-language Trace failed output validation once and was safely rejected. In the actual UI, Trace, Guard, Insight and Ask returned live inference; a profile without a missed visit correctly showed insufficient data for Recover; Audit's inconsistent percentage and a manager Ask's unsupported evidence ID were rejected. Therefore model connectivity is proven, but every generated response is not reliable enough to display.

Browser checks on the real UI verified admin provider/settings and global off, manager/representative permissions, representative-owned live Trace, personal opt-out, cross-owner 404, manager controls denial, and mobile width 390px without horizontal overflow. Global off and personal off blocked new calls while deterministic Action Centre remained available. A controlled unreachable provider URL returned 503, then restoring the configured endpoint recovered live inference; the real Ollama process itself was not stopped. The concurrent backend call test observed one response and one busy rejection.

Final checks: full PostgreSQL regression **121 passed, 1 optional live test skipped** (the live suite was separately run: **1 passed** in 85.69 seconds; this means the benchmark procedure completed and is not a claim that all model-quality checks passed). One existing Starlette/AnyIO deprecation warning remains. Focused gateway tests: 15 passed. `alembic check`: no new upgrade operations. Frontend `tsc --noEmit && vite build`: passed. The AI live suite's fictional test data stayed in its isolated schema. Read-only production counts at this checkpoint: 520 leads (502 original plus 18 fictional demo buyers), 545 submissions, 532 assignments, 35 transitions, 4 tasks, 9 task events, 39 notices and 9 visits. No buyer/history mutation path was used for the benchmark. Production AI ledger showed 38 requests and 14 cache entries; global AI is off and staff preferences remain on. Direct local provider fee recorded INR 0; electricity/hardware cost was not measured.

Qwen3:1.7b is suitable for an optional demonstration only with human review and deterministic fallback, not for trusted unattended reporting. Official Ollama registry lists Qwen3:4b Q4_K_M at 2.6 GB versus 1.4 GB for 1.7b. It looks plausible to load on this 15.81 GiB host but would reduce headroom and remain CPU-only; it was not downloaded pending owner approval. No Module 11 work started.


## Ask Pulse citation and metric diagnostic

Investigated the reported `Provider did not cite its supplied evidence` failure from the live browser path: `PulseAI.tsx` submits the question to `/pulse/ai/assist`; the backend creates role-scoped evidence in `_context`, sends it to Ollama in JSON mode and validates top-level plus finding citations before caching or returning the answer. The pre-fix Ollama schema only required `summary`; `evidence_ids` had a default and was optional, and its string schema did not enumerate the evidence IDs for that request. The system prompt requested a citation, but a small model could omit or invent one. The parser/validator did not lose citations: it correctly rejected empty or unsupported citations and returned HTTP 503 with deterministic Pulse still available. The supplied controlled context was about 1,000 prompt tokens against a 4,096-token context, so truncation was not the cause. A single pre-fix live rerun of the exact question happened to cite valid evidence; the omission is model-variable, while the schema weakness was directly verified.

The controlled fictional comparison also exposed a factual issue: for a recorded fixture with one no-show and zero completed visits, Qwen answered the simpler count question with "No recorded no-shows" while citing the visits metric. The old evidence mixed the actual count with the `Insufficient recorded visit outcomes` minimum-sample note, and the generic `sample_size` did not make clear that it was the eligible outcome denominator. This was not a JSON parsing failure.

Corrections: the per-request output schema now requires the citation field, enumerates only supplied IDs, constrains nested finding citations, and makes Ask require a top-level citation. Ask sends the allowed ID list explicitly and filters to question-relevant measures. Visit evidence now separates no-show count, completed-visit count, eligible-outcome denominator and rate; threshold commentary is omitted from Ask context. Server validation rejects missing/unknown citations and contradictory recorded visit counts/rates. Rejected model output is not cached or returned. Automated regressions cover valid root/nested citations, missing/unknown citations, malformed JSON, contradictory counts/rates, safe HTTP fallback, deterministic Pulse availability and the reduced metric context.

Real Qwen3:1.7b live comparisons on the isolated fictional schema returned valid cited responses after the correction for both "Summarize the recorded visit measure." and "How many no-shows are recorded?"; the first stated one no-show, zero completed visits, one eligible outcome and 100%, and the second stated one recorded no-show. In a live browser, the same summary question displayed a cited 50% result for production data (four no-shows, four completed visits, eight eligible outcomes). A fresh uncached browser count question stated four no-shows and cited `metric:visits`. A pre-correction simpler-question false claim was rejected in regression tests; a model can still produce an unreliable answer, and the strict validator may return the deterministic fallback.

The 509/50 dashboard discrepancy was a frontend pagination bug: the Action Centre card counted only the currently loaded 50 recommendation rows, while the administrator overview used backend `open_count` for all 509 open recommendation records. The card now uses `open_count` and is labelled Open recommendations; the overview clarifies this counts recommendation records rather than buyers. The expenditure card's buyer figure is a distinct-buyer count, not a priority count. Its estimate now includes only currently flagged buyers acquired in the same 30-day IST cohort used for source spend and denominator; older flagged leads are excluded. UI labels identify it as estimated cohort spend allocated to flagged buyers and state the formula. A regression confirms pagination does not reduce the open count and out-of-cohort flags are not multiplied into current-cohort spend.

Browser verification on the current production dataset showed 509 open recommendations in both overview and Action Centre; the requested one-row API page contained one item while its `open_count` remained 509. The spend estimate was INR 183,371.89 for 509 distinct currently flagged buyers acquired within the 30-day cohort (the count coincides with the recommendation count in this dataset but has a different definition). No buyer, submission, assignment, stage, task, notice or visit records were changed by diagnostics. Final verification: focused AI/Pulse tests **27 passed**; full PostgreSQL suite **128 passed, 2 optional live tests skipped** (one existing Starlette/AnyIO deprecation warning); the two-test real Ollama suite passed in **192.72 seconds**; Alembic reported no schema drift; TypeScript/Vite production build passed. Both fresh controlled live Ask questions returned cited answers. Browser verified the 509 overview count, the corrected Action Centre count, cohort spend label and a fresh uncached Ask result. The global AI switch was restored off and staff preferences remained on. Production record counts remained 520 leads, 545 submissions, 532 assignments, 35 transitions, 4 tasks, 9 task events, 39 notices, 9 visits and 25 visit events; no buyer/history records changed.


The broader Qwen3:1.7b run remains inconsistent outside the diagnosed Ask path: mixed-language Trace omitted a negative property preference and, in the final rerun, the covered-parking detail. An Audit briefing also described the completed count as insufficiently known even though the supplied metric included its count. These cases remain model-quality limitations; deterministic validation and staff review remain necessary. Ask visit-count/rate contradictions and citations are rejected, but this is not a general semantic fact checker for every type of prose.

## Module 11-A | Design system and application shell

Established shared internal CRM design tokens in `frontend/src/design-system.css` (indigo, ink, neutral canvas, borders, radii and restrained shadows), keyboard focus rings, reduced-motion support and reusable CSS primitives for cards, metric cards, icon buttons, status indicators, tabs and feedback states. Applied the tokens to the existing app shell and shared buttons/forms/panels without changing backend logic or adding packages. The shell's role-specific route maps, compact/collapsible sidebar, responsive menu toggle, authenticated identity, notification count and account/sign-out controls remain in place. Added an accessible role-specific label to the navigation landmark. `docs/UI_DESIGN.md` describes the shared primitives and clarifies that later feature workspaces will adopt them incrementally.

Browser walkthrough against the running application verified the admin, manager and representative homepages and role-specific navigation at desktop and 390px mobile widths; sidebar toggle and visible keyboard focus were checked. Screenshots are saved under ignored `tmp/browser/module11a-{admin,manager,rep}-{desktop,mobile}.png`. No records or backend authorization rules were changed. The shared style foundation does not complete the broader workspace redesign; that remains for later Module 11 milestones.

## Module 11-B | Role-based workspace transformation

Separated the manager and representative home layouts and expanded the administrator overview with existing acquisition-cohort marketing and sales funnel reports. Admin metrics retain actual expenditure, buyer, visit, booking, source and stage data. Manager Team Operations prioritizes unanswered response deadlines, representative workload and recorded booking counts, future confirmed visits, and a small Pulse watchlist. Representative My Day shows assigned workload, unanswered buyers, due-today tasks, future visits, a maximum of five next actions, the full recommendation count, and personal pipeline. The full Pulse queue remains one click away. No ordering algorithm, backend business logic, schema or buyer record was changed, and homepage navigation does not trigger AI.

Actual browser checks verified admin, manager and rep homepage content, a primary navigation action per role, admin source filter operation, no automatic AI request, and no horizontal overflow at 1440, 1280, 768 and 390 pixel widths. Screenshots were visually inspected at `tmp/browser/module11b-{admin,manager,rep}-{1440,1280,768,390}.png` (ignored local artifacts). The visible workspace data showed 520 buyers. Frontend build passed after the final homepage edits; no backend changes were needed.
