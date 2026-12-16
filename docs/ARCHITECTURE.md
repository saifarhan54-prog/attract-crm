# Architecture

Approved modular monolith. One backend codebase keeps each rule in one place. Two processes use it so closing the browser cannot stop a timer.

    React + TypeScript (Vite, Tailwind, Lucide, selective shadcn/ui)
        -> FastAPI / Pydantic -> domain services -> SQLAlchemy -> PostgreSQL
    Partner servers -> same services via keyed REST
    APScheduler worker -> same services -> PostgreSQL -> outbound HTTP

Docker Compose runs web, API, database and worker. Development uses explicit loopback CORS for the Vite origin. Apply Alembic migrations once before starting API and worker against a healthy database. Supply DB connection, session settings, webhook signing material and fictional seed login secrets through environment variables. Keep secrets out of frontend bundles, logs and source control.

## Local isolation

Use dedicated Compose project attract-crm, its own network and named database volume. Bind web to loopback 5173 and API to 8001 by default to avoid conflicts with FinTrack-Pro on 8000. Keep PostgreSQL on internal port 5432 unless host access is needed. No shared FinTrack resources. Add tables incrementally per [schema](DATABASE_SCHEMA.md). Keep delivery attempts together with each delivery for the bounded retry policy.

## Foundation status

FastAPI exposes /api/health and /api/ready. The worker uses a five-second database heartbeat. Future deadlines belong in PostgreSQL with row locking and unique event keys as described below. The heartbeat itself carries no business state. See [startup](../README.md).

## Planned boundaries

- Intake owns normalization, CSV parsing and identity resolution. A form server or authenticated UI calls the same intake transaction as manual, CSV and partner requests. Never embed partner keys in public forms.
- Routing owns pools and assignment history. Response owns contact and escalation. Pipeline owns transitions and tasks. Visits calls pipeline within its transaction. Reporting uses read-only scoped queries. Access checks roles and ownership before reads and again under lock for writes.
- Integrations translates committed events into delivery attempts. Store the event and pending deliveries in the same transaction as the change. Failure rolls everything back. A slow receiver cannot block intake.
- PostgreSQL stores durable deadlines. A single recurring scheduler tick scans overdue rows on startup and every proposed 10 seconds. Workers claim small batches with row locks and SKIP LOCKED, recheck current state and commit internal effects once. No browser timers. Leased HTTP jobs expire for recovery after crashes. Receivers deduplicate by event ID because network delivery can repeat.
- Track worker heartbeat in logs, oldest overdue item, failed deliveries and unassigned leads. Log IDs and error categories only. Store UTC instants and render Asia/Kolkata by default. Use local calendar boundaries converted to UTC for reports.
- Test through Pytest, API integration against isolated PostgreSQL, controlled clocks, two independent connections and focused browser checks. No extra queue or analytics service needed.

Design access boundaries from day one. Implement login and role enforcement at M8 in assessment order. Keep earlier work isolated to local tests until protected. Pulse will read recorded history after P0.
