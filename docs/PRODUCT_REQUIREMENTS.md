# Product requirements and traceability

Authority: Namaskar AI assessment (local PDF excluded from Git), pp. 1-3. P0 means compulsory. Each row links an observable acceptance criterion to test IDs in [Testing plan](TESTING_PLAN.md). M numbers follow section 03 exactly. The owner approved the blueprint with Milestone 0 refinements. See [approved defaults](BUSINESS_RULES.md) and [research](MARKET_RESEARCH.md). Separate product choices from PDF requirements. Foundation verified. M1 is implemented for the local prototype.

## Core user stories and acceptance matrix

|PDF / module and user goal|Required behavior and acceptance|Planned data / API group / UI|Tests|
|---|---|---|---|
|03 M1 Capture. As admin I want every enquiry recorded once per buyer.|Web form, manual entry and CSV require campaign > source > sub-source. Check both phone and email. Merge duplicates into one lead retaining full history.|channels, contacts, leads, submissions / M1 / intake and import counts|T1,T2,D1|
|03 M2 Routing. As admin I want fair or project-specific distribution.|Admin selects round-robin or project routing. Returns keep earlier rep. Every reassignment has a reason.|projects, pools, assignments / M2 / routing and owner controls|T3,T4,D2|
|03 M3 Timer. As manager I need to rescue unanswered enquiries.|Configurable minutes to contact, alert manager on breach, reassign if still untouched at second limit even with browser closed.|policies, leads, notices, assignments / M3 / SLA queue|T5,T6,D3|
|03 M4 Pipeline. As rep I need to record calls and next steps.|Support new, contacted, qualified, visit booked, visit done, booked and lost. Log each stage change with reason. Create dated follow-ups.|transitions, events, tasks / M4 / board and due list|T7,T8|
|03 M5 Visits. As rep I want to secure and record a visit.|Project slot calendar, confirmation and advance reminder by email or on screen, done or no-show outcome.|slots, visits, notices / M5 / calendar|T9,T10,D4|
|03 M6 Spend. As admin I need to compare acquisition costs.|Upload source,date,amount CSV. Show cost per lead, visit and booking for each source.|spend, channels, leads, visits / M6 / spend table|T11,D5|
|03 M7 Funnel. As manager I need to see distribution and speed.|Counts by stage, source and rep plus average first-response time.|leads, assignments, submissions / M7 / dashboard|T12|
|03 M8 Access. As rep I need my own workload.|Login with admin, manager and rep roles. Reps see only their own leads across all paths.|users, sessions / M8 / login and scoped navigation|T13|

[Business rules](BUSINESS_RULES.md) and the corresponding test rows define validation and exceptions for each module. [API](API_SPECIFICATION.md) and [screens](UI_DESIGN.md) use the same groups.

## Cross-cutting acceptance matrix

|PDF|Acceptance and owner|Tests|
|---|---|---|
|01-02,07|Individual runnable original prototype. Candidate does full work. Copying another candidate disqualifies. Study public CRM websites, demo videos and help pages such as Sell.Do first. Record observations and design independently without copying names, logos, screens or text. Use only invented names, +9190000XXXXX and example.com. Follow M1-M8 before stretch.|G1,T16|
|04 REST and intake|M1/M4/M5 JSON leads, stages and visits protected by key. One common external endpoint for website, portal and ad leads uses identical merging and routing.|T14,T2|
|04 outbound|Integrations POST created, assigned, stage changed, visit booked and lead booked events to configured URL.|T15|
|04 shared IDs|M1/M4 expose project ID, +91XXXXXXXXXX phone and T1-0504 style unit code at booking for future Price & Sell handoff.|T7,T14|
|04 CSV|M1 lead import and export, M6 spend import.|T1,T11,T13|
|05 seed|One command loads one project, roughly 500 lead CSV rows from five sources including duplicates, one month illustrative spend CSV, one admin, one manager and four reps.|T16|
|05,07 live|All five live scenarios work without errors in order. Rep completes main workflow unaided.|D1-D5,G2|
|06,07 handoff|Share GitHub or GitLab code with assessment contact. README alone to running in under ten minutes with one seed command. Request and response examples for every endpoint plus sample webhook. Runnable merge, routing and timer tests. Consistent readable code without secrets. Record 3-5 minutes.|G2,G3,T2-T6|
|Submission p3|Email both links on time and present locally with seeded laptop, live demo, code/API walkthrough and Q&A. See roadmap for exact logistics.|G4|
|03 optional|Broker and WhatsApp only after core. See roadmap for limits.|X1,X2|

Stack is free subject to section 04. Payments, production hosting and security beyond login/roles are unnecessary, while integration keys remain mandatory. Pulse is an owner proposal outside the PDF. The PDF requires individual work and gives no explicit AI permission or ban. The owner separately confirmed Codex permission.

## Owner design preferences and fictional data

The [guided exercise](MARKET_RESEARCH.md) informs the dashboard and buyer profile. The action-first dashboard, unified buyer identity, complete interaction history, proactive opportunity recovery, explainable next-action recommendations and combined marketing and sales intelligence are owner preferences. Pulse Action Centre is optional and must never delay M1-M8 in assessment order.

The Imperial Reserve, Guwahati (TIR-GHY) is a fictional ultra-luxury residential development in Guwahati, Assam. Its tagline is "A residence beyond the ordinary."

- Tower 1 Windsor, Tower 2 Sovereign and Tower 3 Regent. Retain unit codes such as T1-0504.
- 3 BHK ₹1.2–1.6 crore, 4 BHK ₹1.8–2.5 crore, penthouses ₹3.2–4.5 crore.

Use this fictional reference across seed data, UI demos, documentation and explanations. Reuse the same identifiers and scenario whenever these people appear. Extend the roster with realistic fictional Indian identities and property requirements. Avoid generic labels and never use actual customer data. Use +9190000XXXXX and example.com for fictional contacts.

|Buyer|Phone and email|Project and requirement|Enquiry scenario|
|---|---|---|---|
|Priya Sharma|+919000000017, priya.sharma@example.com|TIR-GHY, The Imperial Reserve, Guwahati. Windsor 3 BHK near schools, INR 1.50 crore ceiling.|Website enquiry followed by property portal. Rep Arjun Mehta records a missed visit and arranges a replacement that Priya attends.|
|Rohan Das|+919000000018, rohan.das@example.com|TIR-GHY, The Imperial Reserve, Guwahati. Sovereign 4 BHK with two parking spaces, INR 2.2 crore ceiling.|Manual referral requesting a weekend visit with rep Ananya Baruah.|

These scenarios are illustrative. Derive displayed outcomes and metrics only from actual fixture or application records.
## Module 10-A | Pulse baseline

After compulsory modules, provide deterministic Guard, Trace, Recover, Insight and Audit plus a unified role-aware Action Centre. Recommendations cite recorded evidence and a human action. Reuse first-source cohorts and existing task, visit, ownership, stage and permission services. Do not produce predictive scores, fabricated events, causal claims or automatic customer communication. The optional AI architecture is documented separately and is not required for baseline Pulse.

## Modules 10-B/C | Optional Pulse AI

- Preserve all deterministic Pulse features without AI. AI starts off and has administrator-global, administrator-capability and employee-preference controls.
- Offer grounded Trace summaries, Guard explanations, Recover message drafts, Insight objection candidates, Audit briefings and a read-only Ask Pulse assistant.
- Retrieve permission-scoped records using existing services. Models cannot execute SQL/code, mutate records or contact buyers. Every result must cite retrieved evidence; staff review is required before using drafts or extracted objections.
- The only live provider in this checkpoint is optional local Ollama. Test doubles are never described as live AI or benchmark results.
