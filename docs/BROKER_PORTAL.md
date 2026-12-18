# X1: Broker portal

The broker demo uses a dedicated loopback-only Compose project and database. It does not migrate, start, stop, or reseed the main or review CRM.

## Run the optional demo

From the broker worktree, with Docker Desktop already running:

```powershell
.\scripts\setup-broker-demo.ps1
```

Open [the broker portal](http://127.0.0.1:15177/broker) on the same computer. Read the generated passwords from the worktree's ignored `.env.broker`; never share that file or paste the credentials into chat. No credentials are pre-set or tracked. Broker accounts: `ishaan.deka.broker@example.com` and `meera.borah.broker@example.com`. For the optional staff demonstration, an independent set of fictional staff credentials is generated in the worktree's ignored `.env.staff` (administrator: `rajiv.khanna.staff@example.com`). To stop only this demo without removing its data, run `docker compose -f compose.broker.yaml -p attract-crm-broker-demo stop`.

## What to demonstrate

1. Broker A creates a referral with a fictional buyer. Staff sees it as a normal lead and can run the CRM pipeline. The broker sees a protection expiry time.
2. Broker B enters the same phone (any accepted format). The duplicate is rejected without extending the original protection, revealing another broker or writing another intake event. At the exact expiry time a new valid claim can start.
3. Schedule and complete the visit; there is still no commission. Allocate an available unit in the staff pipeline to book the sale. Refresh Broker A's scorecard: the credited sale, unit and fictional commission appear. Broker B only sees their own referral details and the same aggregate monthly leaderboard.
4. Fully booked and lost leads cannot be tagged. If a protection window ends without a sale, it does not earn commission; no claim can be added after the sale.

The leaderboard ranks credited unit sales in the current calendar month in Asia/Kolkata, with equal booking counts tied. Commission is a configurable fictional flat INR amount (default ₹25,000, set `BROKER_COMMISSION_INR` before new referrals if desired). It is snapshotted on each eligible referral and displayed only when an actual unit sale occurs inside that referral's 60-day window. No payments are calculated from property prices or sent. Existing CRM visit reminders are out of scope for this separate broker demo; this Compose file runs database, API, and web only.

Verification: the broker test suite exercises active duplicate rollback, simultaneous claims, the exact expiry boundary, scoped sessions, and commission on the existing verified booking path. Run from the same dedicated stack:

```powershell
docker compose -f compose.broker.yaml -p attract-crm-broker-demo run --rm -T api python -m pytest -p no:cacheprovider -q tests/test_broker.py
```
