# Isolated fictional business simulation

This workspace is optional and uses a separate Compose project, API, UI, PostgreSQL container and persistent volume. It does not connect to or write the assessment database. Every buyer, event and financial record it creates is fictional and exists for product evaluation only; its apparent business performance is not validated real-world evidence.

## Which demo to use

Use the assessment workspace on 5173 for the section 05 recording. The assessment requires fictional data, one project, about 500 CSV leads with duplicates from five sources, a month of spend, six staff and a single seed command. Keep the live import, return assignment, timed escalation, visit and source costs in the recording. A preloaded history cannot demonstrate those operations by itself.

Use 5174 for the richer walkthrough. Staff, brokers and the WhatsApp simulator here share one simulation database. Use separate browser profiles for concurrent staff and broker sessions. Sign in with the local staff or broker credential file in the core folder.

- Start with My Day or Team Operations. The progression chart counts buyers acquired this calendar month who reached each milestone. Current workload covers all assignment dates.
- Open a qualified buyer and read Buyer Journey. Fictional consultations combine the home type, budget and purchase window with a concern and a proposed action. They are seed evidence, never proof that a message was sent. Trace can read those interactions when AI is enabled.
- Projects & Units has three towers with 18 floors and four units per floor. Existing allocations take precedence. Follow a no-show through Pulse Recovery, compare first response in Sales Performance and review source costs in Marketing.
- Ask Pulse offers immediate answers from the authorized audit data even with AI disabled. Suggested questions can be edited before requesting local inference.
- Use /broker for a protected referral. As administrator, open /whatsapp and send START, YES, 150, 1, 2, then choose a displayed slot. Check Calendar before repeating. The Meta test-number requirement remains unverified. Describe this as a local text simulator.

## Start and seed

The normal local `.env` supplies the same locally configured database username and password to both environments; credentials are never stored in this document or the simulation source. Run the existing local setup and staff provisioning once if needed:

```powershell
./scripts/setup.ps1
./scripts/staff.ps1
./scripts/simulation.ps1 start
./scripts/simulation.ps1 seed
```

Open <http://127.0.0.1:5174>. The application header displays **Simulation · Fictional Data**. The assessment UI remains at port 5173. Both display a fictional data indicator. The simulation API is available at port 8002. The worker uses the simulation database and retains the ordinary response timer behavior.

For an existing populated simulation, use start and then the command below instead of seeding again. It adds missing consultation notes to eligible generated buyers, expands inventory, provisions the fictional brokers and supplies calendar availability if needed. Once you add manual records, the strict seed replay check will refuse a mixed dataset. Use start for routine restarts.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/simulation.ps1 enrich
```

The seed is deterministic (seed `20261218`) and creates up to 520 buyers across the 30 most recent IST dates, the five supported acquisition sources, and the existing four-representative team. The default 520-buyer run also sends 100 repeat or duplicate enquiries through the real intake and deduplication service and five conflicting identity submissions through the manual review workflow. These cover source changes, repeated same-source enquiries, later returns, normalized phone and email forms, and distinct buyers with the same display name. Marketing reports show unique buyers under their original source and count each enquiry under the source of that submission. Pulse Trace reads the persisted submission history. The seed additionally records expenditure, stage transitions, response events, reassignments, tasks, visit outcomes and reminders, unique unit allocations, interactions and structured Pulse objections. Counts are queried from persisted records. Re-running the same seed in the populated simulation is a no-op; a different or partial dataset is refused.

Staff identities are the existing fictional team (`rajiv.khanna.staff@example.com`, `nandita.sharma.staff@example.com`, `vikram.malhotra.staff@example.com`, `ishita.sen.staff@example.com`, `aditya.bora.staff@example.com`, `meera.kapoor.staff@example.com`). Passwords remain only in the ignored local `.env.staff`; if it does not exist, the simulation command generates it locally. The seed command applies those credentials only to simulation staff without displaying them and does not provision or alter assessment-environment credentials. The manager and representative roles retain the same scoped permissions as the normal application.

## Replaying a fixed business time

The simulator accepts an optional ISO 8601 timestamp with an explicit UTC offset.
For example, inside a **fresh, migrated simulation environment** with the fictional
catalogue provisioned, the generator command is:

```text
python -m app.simulation --seed 20261218 --buyers 520 --reference-time 2026-12-18T17:30:00+05:30
```

The CLI refuses any database other than the dedicated `attract_simulation`
target. Omitting the flag keeps the normal rolling clock. Equal instants in different
offsets identify the same replay. A different explicit instant requires a
separate empty simulation database. Existing demo records are never repaired
or replaced by a replay. The reference time anchors enquiries and appointment
planning in IST. It does not freeze the live worker, API or application clock.

To verify the reference cases without seeding the running demo, run the
following from the project root with the simulation database already running.
The tests create and remove only temporary PostgreSQL schemas.

```powershell
docker compose -p attract-crm-sim -f compose.simulation.yaml run --rm --no-deps -T -v ./backend:/srv:ro api python -m pytest -p no:cacheprovider tests/test_simulation_clock.py tests/test_simulation.py -q
```

## Stop and reset

```powershell
./scripts/simulation.ps1 status
./scripts/simulation.ps1 stop
```

Stop preserves simulation records. To permanently discard only the isolated simulation records, run:

```powershell
./scripts/simulation.ps1 reset
```

That command is fixed to Compose project `attract-crm-sim` and volume `attract-crm-simulation-data`; it does not address the primary project or its volume. Start again and seed to recreate the dataset.

## Scenario notes and limitations


The 520-buyer default distribution is `stage_counts()` in `backend/app/simulation.py`; it is weighted toward contacted and qualified opportunities so the built-in five-minute response monitoring does not start hundreds of simultaneous timers. Four recent New enquiries enter the real monitoring window; the normal worker raises alerts and reassigns them if they remain unanswered past the configured deadlines. Six historical first-response examples use the ordinary response service to create controlled breaches. The reduced New count deliberately differs from the original approximate stage target of 100 New because generating that many live unanswered timers would create a large burst of escalations. Notices, assignments and Pulse priorities can change as real worker tasks run; dashboard metrics continue to reflect persisted records. Nine stock units cap bookings at six. Daily source spend varies deterministically. IST is used when selecting business dates and slots.

Example Pulse questions:

- Which acquisition sources have the strongest recorded visit and booking progression?
- What patterns appear in missed visits and the recovery actions recorded afterward?
- Which buyer objections recur across the five acquisition sources?
- Where do current response delays and overdue follow-ups need attention?

The simulation uses the same backend and frontend source images as the product, plus one PostgreSQL 17 container and the existing worker. It requires the existing Docker setup and about 520 available fictional contacts. Resource use varies by host; check `docker stats --no-stream` while the stack is running.

The default scenario target is 520 unique buyers and 625 submissions: 520 first enquiries, 100 merged duplicates or returns, and five unresolved identity conflicts. The generated summary reports source attribution, current stages and operational records from persisted data. Conflict submissions retain both matching buyer IDs for review and do not merge either buyer. The marketing report distinguishes unique acquired buyers (original acquisition source) from total enquiries (source of each submission).
