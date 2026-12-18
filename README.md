# Attract CRM

Attract CRM manages enquiries, sales ownership, follow-ups, visits, unit bookings and marketing spend for **The Imperial Reserve, Guwahati** (TIR-GHY). All records are fictional. Run locally with Docker Desktop and Linux containers. Keep the development ports on loopback.

[Assessment checks](#five-live-checks) | [Request and response examples](backend/app/examples.json) | [API guide](docs/API_SPECIFICATION.md) | [Webhook payloads](docs/API_SPECIFICATION.md#delivery-contract) | [Tests](#verify-or-troubleshoot)

## Start on Windows

Start Docker Desktop, then open PowerShell in the repository root. This single command builds the services, migrates PostgreSQL, loads the assessment seed on an empty installation, prepares staff and broker access, and waits for the web app, API and background worker. The first build needs internet access to download dependencies. No separate Python, Node, Meta or AI installation is required.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup-bonuses.ps1
```

Open [staff login](http://127.0.0.1:5173/login) when the command prints the links. If you changed ports, use the printed links. Check service health with `docker compose ps`. Repeating setup skips the seed if buyers exist. Keep the generated private files with the local installation. Losing `.env` can prevent access to the persisted database.

## Sign in

Open [Attract CRM](http://127.0.0.1:5173/login). Open the private `.env.staff` file in the repository root locally. Each fictional email maps to its own password. Copy one pair and choose **Sign in**. The account menu at the top right signs you out.

|Demo role|Email|Landing page|
|---|---|---|
|Administrator|rajiv.khanna.staff@example.com|Business overview|
|Manager|nandita.sharma.staff@example.com|Team overview|
|Representative|ishita.sen.staff@example.com|My Day|

Setup generates random passwords on the first run, reuses them on later runs and provisions only these six seeded staff. Keep the file private and out of Git. To rotate one password, replace that value with a new random secret of at least 20 characters and rerun setup. Changing a password invalidates that account's sessions. Generating a new file resets all six. No password is bundled with the browser. Use only on a trusted local machine.

## Five live checks

Use a fresh assessment workspace for these checks. Open the admin and manager in separate browser profiles. Keep the worker running. These steps create fictional records.

| Check | Action | Expected evidence |
|---|---|---|
| CSV intake | As admin, save the Demo response timers before importing [rehearsal.csv](seed_data/rehearsal.csv) in Buyers. Restore Standard immediately after import. | Four new buyers, one merge and zero errors on first import. Existing deadlines keep their original values. |
| Routing | Inspect Ira Kapoor, Sahil Baruah, Ritika Roy and Arnav Deka immediately. Open Ira's enquiry history. | Four distinct reps in rotation. Both of Ira's enquiries belong to one buyer. A repeat doesn't advance the rotation. |
| Escalation | Leave Sahil untouched. Check the manager's [notifications](http://127.0.0.1:5173/notifications) after 30 and 60 seconds, allowing a few seconds for polling. | A manager alert and a separate reassignment record. The browser can be closed while the worker runs. |
| Visit | Record contact, qualify a buyer with a reason and reserve a slot starting in a few minutes. Sign in as the assigned rep. | Confirmation and reminder in the rep's inbox. With the default 15-minute lead time a near-term reminder is due immediately. Mark the tour completed after its start. |
| Spend | In Marketing select 1 to 31 December 2026, extending the range to include the import date if needed. | Five sources. Divide recorded spend by distinct acquired buyers, buyers who completed a visit and buyers with an allocated unit respectively. A missing denominator displays as unavailable. |

The assessment seed starts with enquiries. A confirmed reservation alone does not count as a completed visit. For populated history and visit costs across sources, the optional [fictional project simulation](docs/SIMULATION.md) runs separately on port 5174. Use the assessment workspace for fresh CSV counts.

## Optional broker and WhatsApp bonuses

The startup command includes both portals. Both bonuses use the existing core database and its fictional buyer records. No separate bonus database or seed is started. Broker passwords are stored locally in ignored `.env.broker`; the text-only WhatsApp simulator is at [WhatsApp simulator](http://127.0.0.1:5173/whatsapp), and the broker login is at [Broker portal](http://127.0.0.1:5173/broker). Live WhatsApp remains disabled. See [broker instructions](docs/BROKER_PORTAL.md) and [WhatsApp setup](docs/WHATSAPP_DEMO.md).

See [permissions](docs/BUSINESS_RULES.md#module-8-permissions) for access rules. The public enquiry form needs no staff cookie.

## Try lead capture

- [Buyers](http://127.0.0.1:5173/buyers) supports manual capture, search, first-source filters, CSV transfer and conflict review. Select a buyer's name to open their complete enquiry history.
- [Public enquiry](http://127.0.0.1:5173/enquire) uses the Website channel by default. [Property portal link](http://127.0.0.1:5173/enquire?campaign=Imperial+Launch&source=Property+Portal&sub_source=99acres) records another channel for the same project. See [API examples](docs/API_SPECIFICATION.md).
- The single demo seed command creates the catalogue, six fictional staff accounts, nine units, five acquisition sources, the lead fixtures and one month's marketing expenditure. It also routes only unassigned buyers. It accepts an empty database or a database containing only its own stable fixture request keys; it refuses unrelated or orphaned buyer records and never resets data.

```powershell
docker compose run --rm api python -m app.seed --demo
```

The output reports project/source/staff/unit totals, buyer and enquiry counts, each fixture's new/merged outcomes, expenditure rows, and the routing backfill. On a fresh database the 500-row acquisition fixture produces 480 new buyers and 20 merged enquiries; the pipeline and capture fixtures add seven more enquiries, for 486 buyers and 507 enquiry records total. The expenditure fixture contains 155 source/date rows. Repeating the command preserves those totals and reports the existing spend rows as unchanged. Seeded baseline leads snapshot one-hour/two-hour response deadlines to avoid a mass overdue alert; the normal 5/10-minute policy is restored after seeding and applies to new live enquiries. Regenerate CSVs with `python seed_data/generate.py`; keep the v1 files unchanged when reusing their stable keys.

After a fresh demo seed, use Import CSV with [rehearsal.csv](seed_data/rehearsal.csv) for four new buyers and one merged enquiry. The seed already includes [demo.csv](seed_data/demo.csv), so uploading that file again gives five returns. A subsequent manual upload of either file records five returns. Use the downloaded template for imports. The export is a spreadsheet report with extra columns and formula escaping.

## Try routing

Use the startup sequence above when upgrading Module 1. Alembic adds routing to the existing database. The repeatable backfill uses the current configuration and real assignment times. It leaves owned buyers and all enquiry history alone.

1. [Sales team](http://127.0.0.1:5173/team) shows counts and links to the relevant lead lists. Manager review shows unassigned buyers and buyers whose owners are inactive.
2. [Routing settings](http://127.0.0.1:5173/routing) controls team availability, global membership and membership per project. Save changes before submitting a new enquiry. Both rotations remember their last turn. An empty pool intentionally leaves new leads unassigned.
3. Open a profile and select Assign or Reassign. Pick an active eligible rep and explain the change. Check the signed-in manager or administrator on the assignment timeline.
4. Submit the same buyer again. The current owner stays and the cursor does not move. Use a new fictional phone and email to exercise the next rotation turn.

The seed creates Rajiv Khanna (admin), Nandita Sharma (manager) and four reps in order, Vikram Malhotra, Ishita Sen, Aditya Bora and Meera Kapoor. Repeating seed setup preserves edited pools and availability. For the final assessment keep the rehearsal CSV fresh. See [routing rules](docs/BUSINESS_RULES.md).

## Pipeline and follow-ups

[Pipeline](http://127.0.0.1:5173/pipeline) loads eight cards per stage. Search or filter by representative and use stage shortcuts to scroll across the board. Record successful contact with a specific note before qualifying. Change stage always requires a reason. Use the visit and unit actions to advance beyond Qualified.

## Schedule a visit and book a unit

1. Open [Site visits](http://127.0.0.1:5173/visits). Choose a project, then add a future slot in IST. Use the slot menu to pause reservations or change capacity.
2. Choose an available slot and search for a qualified buyer. You can also start from Reserve visit on a pipeline card. Enter a reason and confirm. Check [Notifications](http://127.0.0.1:5173/notifications) for the confirmation.
3. Keep Docker running. The worker sends an in-app reminder even with the browser closed. Reminders accepts seconds for new reservations. Reset to 900 after demonstrations.
4. Open the appointment to reschedule, cancel, record completion from the start or record a no-show after the end. Use History to reschedule a missed visit.
5. After completion, open the buyer profile, select an available unit and give a booking reason. Startup seeds nine fictional units without replacing allocations. Booking closes pending tasks. No payments or external messages are involved.

Open a buyer to add a follow-up with title, description and IST deadline. [Follow-ups](http://127.0.0.1:5173/tasks) groups open tasks by deadline, with separate completed and cancelled views. Pending work follows current ownership. No customer messages are sent.

The optional [pipeline fixture](seed_data/pipeline.csv) is generated with the other CSVs and contains enquiries only. It is already loaded by the assessment seed. Reimporting records returning enquiries. New buyers start live response timers.

## Response monitoring

[Escalations](http://127.0.0.1:5173/escalations) shows overdue buyers. Administrators edit response timers in Settings. Select Standard or Demo and click Save timers **before** creating a new fictional buyer. Both thresholds run from creation. Return to Standard after creating demo leads. Existing timers keep their original settings. [Notifications](http://127.0.0.1:5173/notifications) links each event to its buyer. Use Record contact only after successful contact.

On upgrade run the usual build, migration and startup steps above. No response backfill is needed. The worker scans PostgreSQL every two seconds even when the browser is closed. Keep it running during demos. Older buyers without timers remain outside the escalation queue.

## Connectivity

Open [the status page](http://127.0.0.1:5173/status) and press **Check again** to refresh both results. [Administrator API docs](http://127.0.0.1:5173/reference) include searchable examples for every operation.

|GET endpoint|Successful response|Meaning|
|---|---|---|
|[/api/health](http://127.0.0.1:8001/api/health)|200 `{"status":"ok"}`|API can respond|
|[/api/ready](http://127.0.0.1:8001/api/ready)|200 `{"status":"ready"}`|A real SQL query succeeded|

Neither request takes a body. If PostgreSQL is unavailable readiness returns 503 with `{"detail":"Database unavailable"}`. A browser connection failure leaves the affected result unverified.

## Verify or troubleshoot

```powershell
docker compose exec -T api python -m pytest -q -p no:cacheprovider
docker compose exec -T api alembic check
docker compose exec -T web npm run build
docker compose logs --tail 30 worker api
```

The worker checks PostgreSQL every two seconds without calling the API. Docker checks the freshness of its heartbeat. Follow-up deadlines are tracked in the CRM. PostgreSQL uses the private Compose network on port 5432. If a web or API port is busy, edit WEB_PORT or API_PORT in .env and repeat startup. Use localhost or 127.0.0.1 for the development UI.

Run `docker compose stop` to stop only this project's services and `docker compose up -d --wait` to restart. The attract-crm_data volume persists. Avoid volume deletion and global Docker cleanup.

## Marketing

Open [Marketing](http://127.0.0.1:5173/marketing). The demo seed imports December 2026 expenditure for the five fictional sources. Select 1 to 31 December 2026 to reproduce the complete month. The initial range is month to date in IST. Reimporting the file preserves existing totals.

## Overview

Open [Performance](http://127.0.0.1:5173/performance) and select an inclusive IST acquisition window. Filter by first source or current owner. Select a nonzero stage count and open a buyer to inspect the evidence. Only recorded stage changes and current stage contribute beyond New. Historical contact records can contribute to response time without a Contacted transition.

## Module 9 integrations

Setup adds a random LOCAL_HOOK_SECRET to the ignored .env when missing. Start the isolated receiver explicitly with `docker compose up -d receiver` after building the API. It has no host port.

1. Sign in as Rajiv Khanna. Open [Settings > Integrations](http://127.0.0.1:5173/integrations).
2. Choose only the necessary API scopes. Copy the one-time key to private storage. See the [partner requests](docs/API_SPECIFICATION.md#module-9-integration-contract). Revoke unused keys.
3. Select the Docker receiver, enable at least one event and save. Click **Test webhook**. Look for delivered and HTTP 204 in the history. Confirm the same ID using `docker compose logs --tail 10 receiver`. No new buyer is needed. Disable the subscription before stopping the receiver.
4. The independent worker must remain running. History shows the latest 100 deliveries including per-attempt status. Test payloads contain no buyer information.

Operators can set WEBHOOK_TARGETS in the private .env to a single-quoted JSON object mapping exact HTTPS URLs to separate random signing secrets of at least 32 characters. Recreate the API and worker after changing it. Use a lowercase hostname, standard port 443, public IPv4 and a simple path with no credentials, secrets, query or fragment. The worker validates the address before connecting, verifies TLS for the hostname and never follows redirects. Only the fixed Docker demo destination permits HTTP. Subscribe to lead.booked only for approved recipients of fictional buyer phone numbers. Keep the CRM bound to loopback.

## Attract Pulse

Pulse is deterministic and reads recorded CRM activity. Open [Pulse Action Centre](http://127.0.0.1:5173/pulse). It combines Guard recommendations, Recover follow-ups, Insight objections and Audit measures. Trace appears in buyer profiles and includes enquiry, assignment, first response, manually recorded interactions, stages, tasks, visits and booking. Timeline gaps are elapsed time only.

Run `python seed_data/generate.py` to create `seed_data/pulse_scenarios.csv`, five new fictional enquiry rows only. Import it for a local walk-through, then record real interactions, objections, outcomes and recovery tasks through the browser. It contains no fabricated historical events. Follow `docs/PULSE_INNOVATIONS.md` for the exercise.

Pulse uses the current authenticated workspace, CSRF and role checks. API examples are in `docs/API_SPECIFICATION.md`. Recovery outcomes are linked follow-up tasks and visits. Recovery visit conversion is completed replacement visits linked to recorded no-shows divided by eligible no-show visits. The interface separately counts recovery task completion. Admin can configure the seven-day stall threshold from 1 to 365 days. These rules run independently of the optional AI provider.

## Optional Attract Pulse AI

Pulse works without AI. Optional AI is off by default and supports local Ollama; this repository does not install or bundle the runtime or model. The live demonstration used Ollama 0.40.23 and Qwen3:1.7b Q4_K_M (model ID `8f68893c685c`). Install Ollama separately, pull `qwen3:1.7b`, and configure the administrator controls with a server-reachable Ollama address. With Docker Desktop, the local URL verified here is `http://host.docker.internal:11434`; keep Ollama private and do not expose its port publicly. Enable AI and the required capabilities in Settings > Attract Pulse AI controls. Employees use the browser while inference runs on the CRM host.

Suggestions cite permission-scoped CRM evidence and require staff review. Invalid output is rejected and deterministic Pulse remains available. Recovery drafts are never sent; objection candidates are not saved automatically. The 1.7B model produced useful grounded outputs in several benchmark cases, but mixed-language extraction and some analytics prompts were rejected safely after validation. It is suitable for a reviewed demonstration, not unattended reporting. No hosted AI calls or paid APIs are configured.

Settings report recorded requests, provider-reported tokens and direct provider fees. Local Ollama has no metered API fee in this prototype; hardware, hosting and electricity costs are not measured. See the [AI gateway architecture](docs/ARCHITECTURE.md), [benchmark and limitations](docs/PROGRESS.md#module-10-d--live-attract-pulse-ai-activation-and-benchmark), and [API specification](docs/API_SPECIFICATION.md).
