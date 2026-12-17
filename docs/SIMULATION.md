# Isolated fictional business simulation

This workspace is optional and uses a separate Compose project, API, UI, PostgreSQL container and persistent volume. It does not connect to or write the assessment database. Every buyer, event and financial record it creates is fictional and exists for product evaluation only; its apparent business performance is not validated real-world evidence.

## Start and seed

The normal local `.env` supplies the same locally configured database username and password to both environments; credentials are never stored in this document or the simulation source. Run the existing local setup and staff provisioning once if needed:

```powershell
./scripts/setup.ps1
./scripts/staff.ps1
./scripts/simulation.ps1 start
./scripts/simulation.ps1 seed
```

Open <http://127.0.0.1:5174>. The application header displays **Simulation · Fictional Data**. The assessment UI remains at port 5173 and does not show this indicator. The simulation API is available at port 8002. The worker uses the simulation database and retains the ordinary response timer behavior.

The seed is deterministic (seed `20261218`) and creates up to 520 buyers across the 30 most recent IST dates, the five supported acquisition sources, and the existing four-representative team. It records returning submissions, acquisition expenditure, stage transitions, response events, reassignments, tasks, visit outcomes and reminders, unique unit allocations, interactions and structured Pulse objections. It reports counts queried from persisted records. Re-running the same seed in the populated simulation is a no-op; a different or partial dataset is refused.

Staff identities are the existing fictional team (`rajiv.khanna.staff@example.com`, `nandita.sharma.staff@example.com`, `vikram.malhotra.staff@example.com`, `ishita.sen.staff@example.com`, `aditya.bora.staff@example.com`, `meera.kapoor.staff@example.com`). Passwords remain only in the ignored local `.env.staff`; if it does not exist, the simulation command generates it locally. The seed command applies those credentials only to simulation staff without displaying them and does not provision or alter assessment-environment credentials. The manager and representative roles retain the same scoped permissions as the normal application.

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

The generated dataset covers 19 November through 18 December 2026 IST. Its persisted record summary after initialization was 520 buyers, 624 submissions (104 returning), 544 assignments including 24 manager reassignments, 516 first responses, 209 visit records (75 confirmed, 96 completed, 16 no-shows, 22 cancelled), 96 follow-up tasks (16 overdue at generation), 6 unique unit allocations, 150 source-day expenditure records totaling ₹1,835,005, 90 structured objections and 280 interactions. The source distribution was Google Ads 130, Meta Ads 130, Property Portal 127, Referral 66 and Website 67. Current stages were New 4, Contacted 155, Qualified 140, Visit Booked 75, Visit Done 90, Booked 6 and Lost 50.

The 520-buyer default distribution is `stage_counts()` in `backend/app/simulation.py`; it is weighted toward contacted and qualified opportunities so the built-in five-minute response monitoring does not start hundreds of simultaneous timers. Four recent New enquiries enter the real monitoring window; the normal worker raises alerts and reassigns them if they remain unanswered past the configured deadlines. Six historical first-response examples use the ordinary response service to create controlled breaches. The reduced New count deliberately differs from the original approximate stage target of 100 New because generating that many live unanswered timers would create a large burst of escalations. Counts such as notices, assignments and Pulse priorities can change as real worker tasks run; dashboard metrics continue to reflect persisted records. Nine stock units cap bookings at six. Daily source spend varies deterministically. IST is used when selecting business dates and slots.

Example Pulse questions:

- Which acquisition sources have the strongest recorded visit and booking progression?
- What patterns appear in missed visits and the recovery actions recorded afterward?
- Which buyer objections recur across the five acquisition sources?
- Where do current response delays and overdue follow-ups need attention?

The simulation uses the same backend and frontend source images as the product, plus one PostgreSQL 17 container and the existing worker. It requires the existing Docker setup and about 520 available fictional contacts. Resource use varies by host; check `docker stats --no-stream` while the stack is running.
