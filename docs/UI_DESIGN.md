# UI design proposal

Use original layouts with Linear, Attio and Stripe as general references for legibility and restraint. White panels on soft neutral canvas, deep ink text, indigo primary action, 8px spacing grid, 16px body and clear heading levels. Use Tailwind tokens, selective shadcn/ui controls and labeled Lucide icons. Target 4.5:1 body contrast, visible focus, keyboard dialogs with focus return, accessible tables, status text alongside color, reduced motion and short transitions.

Desktop navigation at left with role-filtered sections, page title and one primary action. Mobile drawer, stacked detail panels, list alternative to board and calendar. Retain filters when returning. Use server results for every number. Show loading, empty, permission, stale and retry states. Hide unfinished actions. Announce import and conflict results accessibly.

|Screen|Workflow and observable result|
|---|---|
|M8 Login|Email and password, generic failure, redirect by role and sign out.|
|M7 Home|Rep sees own new calls, deadlines and tasks. Manager sees breaches, funnel and reassignment queue. Admin sees import results and routing exceptions. Link totals to filtered records.|
|M1 Leads|Search, filter, manual entry and scoped export. Cascading channel selectors. Admin CSV upload shows new, merged and rejected rows. Public web form confirms receipt privately.|
|M2-M4 Detail|Owner and SLA above timeline. Log contact, inspect submission history, reassign with reason, add dated task. Refresh on version conflict.|
|M4 Pipeline|Seven columns with accessible move menu, required reason and project unit picker for booked. Rejected move leaves previous state.|
|M4 Tasks|Overdue, today and upcoming in IST. Open lead and complete task.|
|M5 Calendar|Pick project and available slot, confirm, display inbox reminder and record outcome. Refresh alternatives on conflict.|
|M6 Spend|Admin uploads daily totals. Show row errors, coverage, spend and denominator counts beside costs.|
|M7 Reports|Date and source filters, stage/source/rep counts and response averages with equivalent tables. Explain missing values.|
|Administration|Admin manages staff access, project inventory, slots, ordered rep pools and timer limits.|
|Integrations|Admin sees key scopes and revocation, hook configuration, delivery status and retries without secrets.|
|Pulse later|Optional Pulse Action Centre with role-scoped evidence, sample sizes and suggested actions. No navigation until functional.|

Usability check: observe an unaided rep find the next lead, log contact, qualify, reserve and record a visit. Record confusion and retest changes.

## Owner preference for the dashboard

Lead with buyers needing attention. Keep the full assigned list one click away. Each row shows buyer, project, latest recorded interaction, due time in IST and the reason for the next step. Open the unified profile without losing list position. Show each enquiry source and distinguish a scheduled visit from recorded attendance.

In the optional Pulse Action Centre, a recorded no-show links to the recovery task and available slots. The rep confirms a new slot. No automatic customer messages. Managers can inspect campaign conversion alongside response and follow-up evidence. Hide the workspace until implemented and tested.
