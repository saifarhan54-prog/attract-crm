# UI design proposal

## Module 5 calendar

Day and Week display project slots in IST. Today returns to the current date. Selecting a day opens its daily schedule. Use the dashed availability control to reserve a place and open an appointment to manage it. Pair Lucide icons and text with blue confirmation, green completion, amber reminder or outcome priority, red no-show and neutral cancellation. Stack days on phones. The appointment list provides a second path to open visits and history.

## Approved Module 8 workspaces

After authentication, route each user directly to the workspace for their role. The backend must enforce role and ownership permissions on every request, including direct links, searches, counts and exports. Limit navigation to permitted actions.

|Role|Landing page|Other sections|
|---|---|---|
|Administrator|Business overview|Buyers, Sales performance, Marketing, Projects and units, Team, Settings|
|Manager|Overview|Needs attention, Buyers, Pipeline, Calendar, Team performance|
|Sales representative|My Day|My Buyers, My Pipeline, Follow-ups, My Calendar|

My Calendar combines permitted site visits and follow-up tasks. System health and API documentation are under administrator settings. The shared shell uses the signed-in role for navigation and the home view. The top bar includes notifications and an account menu. On narrow screens the sidebar opens as a drawer.

## General guidance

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
## Pulse Action Centre (Module 10-A)

Expose one shared Action Centre from each role workspace. Admin and manager views include authorized business/team evidence; representatives see assigned-buyer intelligence only. Guard recommendations show capability, priority, rule, evidence, owner, source and an action. Trace is an event-kind filter in buyer profiles with IST timestamps, authenticated actors and elapsed time between recorded events. Recover links a recorded no-show to one task and the existing visit rescheduling workflow. Insight supports staff-authored objections and resolution history, separating record counts from unique buyers. Audit shows actual sample counts, windows, thresholds and N/A for missing data. The overview homepage includes a small role-scoped Pulse summary. No AI badges or inactive controls.
# Internal CRM design foundation

The internal workspace uses a restrained indigo (`#635BFF`), ink (`#172033`), white and cool neutral palette. Shared tokens and base interaction styles live in `frontend/src/design-system.css`; existing feature styles remain local to their feature. This keeps the foundation reusable without adding component dependencies or unused React abstractions.

Use `.panel`/`.card` for neutral surfaces, `.metric-card` for compact numeric summaries, `.primary` and `.secondary` for actions, `.icon-button` for icon-only actions, `.status-indicator[data-status]` for textual status pills, `.tabs` for horizontally scrollable tabs, and `.empty-state`, `.error-state`, `.loading-state` for consistent feedback. Controls retain native semantics and keyboard behavior. All interactive controls receive a visible focus ring; motion is reduced when the user requests reduced motion.

## Role-based homepage direction

- Administrator overview combines the existing marketing cohort report and sales funnel report. Spend, buyer, visit, booking, source, stage and representative values come from existing authenticated report APIs. Funnel displays both cumulative stage progression and current stage distribution.
- Manager overview prioritizes response deadlines, intervention queue, representative workload and recorded booking counts, upcoming confirmed visits, and a short Pulse watchlist. Links use existing buyer, escalation, performance, calendar and Pulse routes.
- Representative My Day is personal: assigned workload, unanswered buyers, follow-ups due today, upcoming visits, a short next-action list, schedule and personal pipeline. Pulse count is the backend open recommendation total; the displayed list is capped while the full queue remains one click away.

The role pages use separate layouts rather than one dashboard with renamed labels. They reuse existing services and do not invoke AI on navigation. Date display uses IST. Confirmed visits are labelled upcoming only while their end time is in the future. Empty queues and schedules explain when no records need attention.

The shared shell continues to derive navigation from the authenticated role's existing route map. The desktop sidebar can collapse to icons; on narrow screens it begins collapsed and the existing toggle opens an overlaid, scrollable navigation panel. Notification counts continue to come from the authenticated inbox service, and the account menu shows the authenticated name, role and sign-out action. Technical routes remain accessible only where the existing role map permits them.

This milestone establishes shared visual tokens and interaction primitives. Feature workspaces adopt these styles incrementally in later approved milestones; the classes above are guidance for existing or new feature markup and do not imply that every screen has already been rebuilt around them.

## Pulse intelligence workspace (Module 11-C)

Pulse uses five plain-language workspaces: Priorities/Guard, Recovery/Recover, Buyer Insights/Insight, Business Insights/Audit and Ask Pulse. The deterministic recommendation order and backend role scope remain authoritative. Priority and capability filters apply to the loaded page and are labelled accordingly; search and pagination remain server-backed. Recovery and objection views use recorded outcomes; objections can be filtered by actual state and category. Ask Pulse is on-demand, read-only and displays independent questions, with role-relevant prompts, multiline entry, evidence references, copy and retry. Its history is held in the authenticated page session and does not imply conversational memory.

The personal AI switch expresses employee preference and does not claim provider availability. Provider availability is checked in administrator settings and inference may still be blocked by administrator policy. Busy, unavailable and unverifiable answers receive employee-facing messages. Detailed provider diagnostics remain in administrator settings. The existing evidence validator is unchanged.

## Module 11-D | Core CRM workflows

The buyer workspace keeps search visible and groups project, campaign, source, owner, response and stage filters under a compact disclosure. Pagination and filters remain server-backed and role-scoped. Name, acquisition source and latest-enquiry sorting are explicitly scoped to the visible page; the selector says “Sort this page” so it does not imply a global ordering. List rows surface supplied contact details, project preference, first source, representative, stage, response status, repeat count and latest recorded enquiry. Admin import/export, manual capture and conflict review continue to use their existing endpoints.

The unified profile begins with identity, current stage, recorded source, contact verification context, property preference, owner and first-response details. Enquiry submissions, stage history, visits, task history and Buyer Journey remain sourced from their existing records. Optional Pulse assistance stays explicit and on demand. Missing values are shown as not supplied or not recorded; the layout does not generate buyer history or preferences.

The pipeline retains its seven existing server-paginated lanes and transition form. Lane surfaces use neutral gray for New, blue for Contacted, purple for Qualified, amber for Visit Booked, cyan for Visit Done, green for Booked and red for Lost. Stage names remain visible beside color. Tasks retain their actual Today, Upcoming, Overdue, Completed and Cancelled counts and existing versioned completion/rescheduling actions. The calendar keeps the existing IST day/week schedule, confirmed/completed/no-show/cancelled statuses, amber follow-up priorities and availability controls; mobile uses a stacked agenda. No scheduling or business rule was moved into the frontend.

Module 11-D browser screenshots are local, ignored artifacts in `tmp/browser/`: `module11d-buyers-desktop.png`, `module11d-profile-desktop.png`, `module11d-pipeline-desktop.png`, `module11d-visits-desktop.png`, `module11d-tasks-desktop.png`, the corresponding pipeline/visits/tasks `-390.png` images, and per-role buyer-list `module11d-{admin,manager,rep}-buyers-390.png`. The browser walkthrough checks actual lists, filters, counts, history, required stage reason, task form validation, calendar date controls and visit detail actions. It avoids committing mutations to the existing demonstration database; screenshots are not test fixtures.

## Module 11-E | Supporting screens

Apply the same indigo, ink and neutral tokens to reports, settings, inventory, team, integration and notification pages. Keep role authorization and existing forms intact. Public enquiry remains a separate ivory, emerald and champagne presentation for The Imperial Reserve. Key configuration remains visible; place advanced detail behind native disclosures only when useful.

## Module 11-F | Verification checkpoint

Reusable local browser scripts live under ignored `tmp/browser/`; invoke them from the repository root so Node can resolve `tmp/browser/node_modules/playwright-core`. `module11d-verify.cjs` covers the prior read-only core-workflow smoke checks. `module11f-supporting.cjs` captures the supporting routes at 1440px and 390px and checks horizontal overflow. Screenshots are local-only artifacts. Primary-database mutation checks remain outstanding until an isolated browser database and matching API instance are available.
