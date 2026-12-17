# Attract Pulse proposals

Optional only after all P0 gates pass. Reuse scoped CRM records and metric definitions. No speculative scoring or invented events. Manager views span teams. Reps see only their own authorized records.

|Priority / view|Evidence and action|Acceptance check|
|---|---|---|
|P1 Guard|Flag unanswered, breached, overdue, stagnant open leads (proposed seven days without activity), missed visits and unresolved explicitly tagged urgent leads. Show rule, timestamp and owner with contact, task or reassignment action. Require recorded priority before enabling urgent filter.|Resolve a task and its flag disappears. If shown, estimated acquisition spend at risk = distinct flagged cohort leads per source times its CPL. Deduplicate flags and suppress missing cost. Never label as lost revenue.|
|P1 Insight|Record budget mismatch, location, financing, possession timeline, configuration, competitor, trust or other with note. Keep original loss reason. Group distinct buyers by project, first source and period. Separate observed counts from interpretation.|Repeated objection in one category counts once per buyer. Show unknowns and sample size.|
|P1 Recover|Use no-show events or unsent reminders near start as evidence. Prioritize overdue recovery tasks then nearest upcoming risk. Create one task per incident, link replacement visit, track attempted, rescheduled and completed outcomes.|Repeat processing creates one task. Show completed recoveries / eligible missed visits with linked evidence and counts.|
|P2 Trace|Order submissions, merges, owner changes, contacts, tasks, transitions, visits and booking outcomes by recorded time and stable event ID. Link to source record.|One buyer returning through a second source has one timeline with both acquisitions. No inferred browsing.|
|P2 Audit|Compare first source and first assigned rep cohorts. Show ever qualified, completed visit and booking counts divided by cohort size, mean response among responders, on-time contacts / leads whose deadline passed, overdue follow-ups and source costs. Show unassigned separately.|Show denominators, time windows and missing data. Label associations only. Delays and low qualification may coexist without proving cause.|

Pending approval: thresholds, explicit priority events, recovery linkage and reporting windows. Use existing events and tasks plus P1 objections. Add dedicated structures only when tested needs justify them.

## Pulse Action Centre | optional workspace

A shared view of existing Pulse features after all eight modules and P0 checks pass. Keep the modular monolith and existing permissions. No new service or compulsory dependency.

- Guard identifies unanswered leads and overdue tasks. Trace provides the underlying timeline and latest action.
- Recover creates one internal task per recorded no-show and offers rescheduling. A past start time alone cannot establish a no-show.
- Insight surfaces recorded objections. Audit lets managers compare qualification, response delays, follow-up completion and booking rates for the same cohort with sample sizes. Investigate associations without assigning blame.

Proposed ordering puts breached response deadlines and overdue tasks first, unresolved no-shows next, then upcoming response and follow-up deadlines. Within each group sort by earliest relevant deadline or outcome time, then stable record ID. Combine overlapping reasons for one buyer. Recheck current ownership and remove resolved reasons before display.

Every suggestion must show the recorded trigger, timestamp or reporting window, rule, evidence link and suggested human action. Suppress unsupported suggestions. Never invent metrics, predict buyer intent or contact customers automatically.

Acceptance example: after Priya Sharma's visit is marked no-show, show the recorded time and a single recovery task. A repeat evaluation creates no duplicate. After confirmed rescheduling, retire that suggestion and retain both events in history.
## Module 10-A implementation notes

The default stage-stall threshold is seven days since the latest recorded transition, or enquiry creation before a transition exists. Administrators can set 1–365 days. Overdue means a pending task whose UTC due instant has passed. A missed visit requires a persisted no-show outcome; a visit time passing is not evidence. One recovery task is allowed per recorded no-show visit, and a later no-show is a distinct case. Booked/lost buyers cannot be reopened.

Estimated acquisition expenditure uses distinct flagged buyers and source-cohort spend per buyer for the same rolling 30 IST dates. Missing spend or a zero cohort denominator is unavailable. This is allocated acquisition expenditure, never lost revenue. Representatives do not receive company-wide spend. Audit thresholds, periods and samples accompany findings. Empty denominators are N/A; observed association is not causation.

Running `python seed_data/generate.py` also writes `pulse_scenarios.csv`, five new fictional enquiry rows only. It includes no fabricated contact, visit, stage, objection or booking history. For a local walkthrough, import it and record actual actions: log an interaction; add and resolve an objection; book a real visit and record no-show after its end; create and complete or cancel a linked follow-up; inspect Audit samples. Repeating recovery creation for the same visit returns 409. Rescheduling uses the existing visit service.

## Optional AI assistance (10-B/C)

The provider-independent server gateway currently implements only local Ollama. It can offer structured, permission-scoped assistance for Trace, Guard, Recover, Insight, Audit and Ask Pulse. AI is off by default; deterministic Pulse remains the baseline. Extraction is a human-reviewed candidate, communication is an editable draft, and model output does not alter records or message buyers.

The runtime and model remain separately installed and are not bundled. Module 10-D used Ollama 0.40.23 with Qwen3:1.7b Q4_K_M on a CPU-only 15.81 GiB host. Genuine backend and browser inference was measured, with both valid results and safe rejections documented in PROGRESS.md. The model retained English budget/configuration and an exact Hindi objection, but a mixed-language Trace failed schema validation; a production-shaped Audit with an inconsistent percentage and a manager Ask with an unsupported evidence ID were also rejected. The optional live suite reports actual responses and is separate from deterministic provider-double tests. Live success on selected cases is not a general accuracy guarantee.


Ask Pulse's citations are restricted to evidence IDs supplied for that permission-scoped request; unsupported or missing citations and contradictory visit counts are rejected. Visit no-show counts, completed counts and eligible-outcome denominators are separate fields. The Action Centre's Open recommendations count is recommendation records across pages; estimated acquisition spend and its distinct flagged-buyer count use the same 30-day IST acquisition cohort as the spend denominator. The spend figure is an allocation estimate, not actual recorded spend on those individual buyers.
