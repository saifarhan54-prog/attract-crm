# Attract CRM

Local real estate intake and routing prototype for **The Imperial Reserve, Guwahati** (TIR-GHY). Use only fictional details. Staff sign in with an individual email and password. Keep both ports bound to loopback and never publish or tunnel the development stack.

The [fictional project walkthrough](docs/SIMULATION.md) includes a populated calendar, buyer consultations, 216 units and both bonus workflows on port 5174. Keep the required CSV demo on port 5173.

## Start on Windows

Start Docker Desktop with Linux containers. From PowerShell in this directory run these commands in order. Wait for each to finish successfully. The first build downloads images and packages.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
docker compose build api web
docker compose run --rm api alembic upgrade head
docker compose run --rm api python -m app.seed --demo
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/staff.ps1
docker compose up -d --wait
docker compose ps
```

Setup creates a local .env with a random database password only if absent. Keep it private and retain it alongside the existing database volume. The worker shares the API image, so build api before starting the worker. Rebuild and repeat migrations and startup after code changes. Dependencies install inside Docker from requirements.txt and package-lock.json.

## Sign in

Open [Attract CRM](http://127.0.0.1:5173/login). Open the private `.env.staff` file in the repository root locally. Each fictional email maps to its own password. Copy one pair and choose **Sign in**. The account menu at the top right signs you out.

|Demo role|Email|Landing page|
|---|---|---|
|Administrator|rajiv.khanna.staff@example.com|Business overview|
|Manager|nandita.sharma.staff@example.com|Team overview|
|Representative|ishita.sen.staff@example.com|My Day|

The staff script generates random passwords on the first run, reuses them on later runs and provisions only these six seeded staff. Keep the file private and out of Git. To rotate one password, replace that value with a new random secret of at least 20 characters and rerun the staff script. Changing a password invalidates that account's sessions. Generating a new file resets all six. No password is bundled with the browser. Use only on a trusted local machine.

## Optional broker and WhatsApp bonuses

Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup-bonuses.ps1` from the repository root after the base CRM is set up. Both bonuses use the existing core database and its fictional buyer records. No separate bonus database or seed is started. Broker passwords are stored locally in ignored `.env.broker`; the text-only WhatsApp simulator is at [WhatsApp simulator](http://127.0.0.1:5173/whatsapp), and the broker login is at [Broker portal](http://127.0.0.1:5173/broker). Live WhatsApp remains disabled. See [broker instructions](docs/BROKER_PORTAL.md) and [WhatsApp setup](docs/WHATSAPP_DEMO.md).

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

Upgrade with the startup sequence above, through Alembic revision 008. No stage or task backfill is needed. [Pipeline](http://127.0.0.1:5173/pipeline) loads eight cards per stage. Search or filter by representative and use stage shortcuts to scroll across the board. Record successful contact with a specific note before qualifying. Change stage always requires a reason. Use the visit and unit actions to advance beyond Qualified.

## Schedule a visit and book a unit

1. Open [Site visits](http://127.0.0.1:5173/visits). Choose a project, then add a future slot in IST. Use the slot menu to pause reservations or change capacity.
2. Choose an available slot and search for a qualified buyer. You can also start from Reserve visit on a pipeline card. Enter a reason and confirm. Check [Notifications](http://127.0.0.1:5173/notifications) for the confirmation.
3. Keep Docker running. The worker sends an in-app reminder even with the browser closed. Reminders accepts seconds for new reservations. Reset to 900 after demonstrations.
4. Open the appointment to reschedule, cancel, record completion from the start or record a no-show after the end. Use History to reschedule a missed visit.
5. After completion, open the buyer profile, select an available unit and give a booking reason. Startup seeds nine fictional units without replacing allocations. Booking closes pending tasks. No payments or external messages are involved.

Open a buyer to add a follow-up with title, description and IST deadline. [Follow-ups](http://127.0.0.1:5173/tasks) groups open tasks by deadline, with separate completed and cancelled views. Pending work follows current ownership. No customer messages are sent.

The optional [pipeline fixture](seed_data/pipeline.csv) is generated with the other CSVs and contains enquiries only. Import on a fresh demo to practise stage changes. Rhea Kashyap already exists in the verified workspace. Importing her again records another enquiry. New buyers start live response timers.

## Response monitoring

[Escalations](http://127.0.0.1:5173/escalations) shows overdue buyers. Administrators edit response timers in Settings. Select Standard or Demo and click Save timers **before** creating a new fictional buyer. Both thresholds run from creation. Return to Standard after creating demo leads. Existing timers keep their original settings. [Notifications](http://127.0.0.1:5173/notifications) links each event to its buyer. Use Record contact only after successful contact.

On upgrade run the usual build, migration and startup steps above. No response backfill is needed. The worker scans PostgreSQL every two seconds even when the browser is closed. Keep it running during demos. Older buyers without timers remain outside the escalation queue.

## Connectivity

Open [the status page](http://127.0.0.1:5173/status) and press **Check again** to refresh both results. [Administrator API docs](http://127.0.0.1:5173/reference) describe the two checks.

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

After upgrading to migration 006, open [Marketing](http://127.0.0.1:5173/marketing). The demo seed imports December 2026 expenditure for the five fictional sources. Select 1â€“31 December 2026 to reproduce the complete month. The initial range is month to date in IST. Reimporting the file preserves existing totals.

## Overview

Open [Performance](http://127.0.0.1:5173/performance) and select an inclusive IST acquisition window. Filter by first source or current owner. Select a nonzero stage count and open a buyer to inspect the evidence. Only recorded stage changes and current stage contribute beyond New. Historical contact records can contribute to response time without a Contacted transition.

## Module 9 integrations

Run the normal startup steps including scripts/setup.ps1 and migration 008. Setup adds a random LOCAL_HOOK_SECRET to the ignored .env when missing. Start the isolated receiver explicitly with `docker compose up -d receiver` after building the API. It has no host port.

1. Sign in as Rajiv Khanna. Open [Settings â†’ Integrations](http://127.0.0.1:5173/integrations).
2. Choose only the necessary API scopes. Copy the one-time key to private storage. See the [partner requests](docs/API_SPECIFICATION.md#module-9-integration-contract). Revoke unused keys.
3. Select the Docker receiver, enable at least one event and save. Click **Test webhook**. Look for delivered and HTTP 204 in the history. Confirm the same ID using `docker compose logs --tail 10 receiver`. No new buyer is needed. Disable the subscription before stopping the receiver.
4. The independent worker must remain running. History shows the latest 100 deliveries including per-attempt status. Test payloads contain no buyer information.

Operators can set WEBHOOK_TARGETS in the private .env to a single-quoted JSON object mapping exact HTTPS URLs to separate random signing secrets of at least 32 characters. Recreate the API and worker after changing it. Use a lowercase hostname, standard port 443, public IPv4 and a simple path with no credentials, secrets, query or fragment. The worker validates the address before connecting, verifies TLS for the hostname and never follows redirects. Only the fixed Docker demo destination permits HTTP. Subscribe to lead.booked only for approved recipients of fictional buyer phone numbers. Keep the CRM bound to loopback.
## Module 10-A | Attract Pulse

Pulse is deterministic and reads recorded CRM activity. Open [Pulse Action Centre](http://127.0.0.1:5173/pulse). It combines Guard recommendations, Recover follow-ups, Insight objections and Audit measures. Trace appears in buyer profiles and includes enquiry, assignment, first response, manually recorded interactions, stages, tasks, visits and booking. Timeline gaps are elapsed time only.

Run `python seed_data/generate.py` to create `seed_data/pulse_scenarios.csv`, five new fictional enquiry rows only. Import it for a local walk-through, then record real interactions, objections, outcomes and recovery tasks through the browser. It contains no fabricated historical events. Follow `docs/PULSE_INNOVATIONS.md` for the exercise.

Pulse uses the current authenticated workspace, CSRF and role checks. API examples are in `docs/API_SPECIFICATION.md`. Recovery outcomes are linked follow-up tasks and visits. Recovery visit conversion is completed replacement visits linked to recorded no-shows divided by eligible no-show visits. The interface separately counts recovery task completion. Two additive migrations after 008 preserve existing records. Run `docker compose run --rm api alembic upgrade head`, rebuild the API/worker, then start services using the regular instructions. Admin can configure the seven-day stall threshold from 1 to 365 days. No generative AI, external provider, customer messaging or predictive score is used.

## Optional Attract Pulse AI

Pulse works without AI. Optional AI is off by default and supports local Ollama; this repository does not install or bundle the runtime or model. The live demonstration used Ollama 0.40.23 and Qwen3:1.7b Q4_K_M (model ID `8f68893c685c`). Install Ollama separately, pull `qwen3:1.7b`, and configure the administrator controls with a server-reachable Ollama address. With Docker Desktop, the local URL verified here is `http://host.docker.internal:11434`; keep Ollama private and do not expose its port publicly. Enable AI and the required capabilities in Settings > Attract Pulse AI controls. Employees use the browser while inference runs on the CRM host.

Suggestions cite permission-scoped CRM evidence and require staff review. Invalid output is rejected and deterministic Pulse remains available. Recovery drafts are never sent; objection candidates are not saved automatically. The 1.7B model produced useful grounded outputs in several benchmark cases, but mixed-language extraction and some analytics prompts were rejected safely after validation. It is suitable for a reviewed demonstration, not unattended reporting. No hosted AI calls or paid APIs are configured.

Settings report recorded requests, provider-reported tokens and direct provider fees. Local Ollama has no metered API fee in this prototype; hardware, hosting and electricity costs are not measured. See the [AI gateway architecture](docs/ARCHITECTURE.md), [benchmark and limitations](docs/PROGRESS.md#module-10-d--live-attract-pulse-ai-activation-and-benchmark), and [API specification](docs/API_SPECIFICATION.md).


### Optional broker portal (X1)

The [broker portal](docs/BROKER_PORTAL.md) and [WhatsApp booking simulator](docs/WHATSAPP_DEMO.md) run inside the core CRM and share its fictional data.
