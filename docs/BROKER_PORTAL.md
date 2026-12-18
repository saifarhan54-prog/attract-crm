# X1: Broker portal in the core CRM simulation

The broker portal shares the core CRM's project, fictional buyers and PostgreSQL database (`attract` on the `attract-crm_data` volume). It is served from the same web and API containers as the staff CRM and WhatsApp simulator.

## Start and sign in

From the project root, run the combined core setup:

```powershell
./scripts/setup-bonuses.ps1
```

Open <http://127.0.0.1:5173/broker>. Broker accounts are `ishaan.deka.broker@example.com` and `meera.borah.broker@example.com`; their local passwords are in ignored file `.env.broker`. The core CRM is at <http://127.0.0.1:5173/> and staff credentials are in ignored file `.env.staff`. Neither file is tracked or printed by setup.

## What to demonstrate

1. Broker A tags a fictional core-simulation buyer. Staff sees that same buyer in the CRM, and the broker sees the 60-day protection expiry.
2. Broker B tries the same buyer. The duplicate claim is rejected without extending the first referral or exposing another broker's details.
3. A staff member schedules and completes the visit, then allocates an available unit to book the sale. Broker A's scorecard credits the sale if it occurs inside the referral window; a visit alone earns no commission.
4. Fully booked and lost leads cannot be tagged. Expired referrals do not earn commission.

The leaderboard counts credited unit sales for the current month in Asia/Kolkata. Commission is a fictional flat INR amount (default ₹25,000, configurable with `BROKER_COMMISSION_INR`) and is snapshotted on each eligible referral. No payments are calculated from property prices or sent.

The broker tests cover duplicate claims, concurrent claims, expiry, authorization scope and commission on actual sales. Run them with the backend test setup described in the README; do not run browser mutation scenarios against a dataset you need to preserve.
