# Attract CRM

Milestone 0 provides a local connectivity screen, FastAPI, PostgreSQL, Alembic and an independent APScheduler worker. Business modules and the future seed command are pending.

## Start on Windows

Start Docker Desktop with Linux containers. From PowerShell in this directory run these commands in order. Wait for each to finish successfully. The first build downloads images and packages.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/setup.ps1
docker compose build api web
docker compose run --rm api alembic upgrade head
docker compose up -d --wait
docker compose ps
```

Setup creates a local .env with a random database password only if absent. Keep it private and retain it alongside the existing database volume. The worker shares the API image, so build api before starting the worker. Rebuild and repeat migrations and startup after code changes. Dependencies install inside Docker from requirements.txt and package-lock.json.

Open [the status page](http://127.0.0.1:5173) and press **Check again** to refresh both results. [Interactive API docs](http://127.0.0.1:8001/docs) describe the two checks.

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

The worker checks PostgreSQL every five seconds without calling the API. Docker checks the freshness of its heartbeat. No customer tasks are scheduled. PostgreSQL uses the private Compose network on port 5432. If a web or API port is busy, edit WEB_PORT or API_PORT in .env and repeat startup. Use localhost or 127.0.0.1 for the development UI.

Run `docker compose stop` to stop only this project's services and `docker compose up -d --wait` to restart. The attract-crm_data volume persists. Avoid volume deletion and global Docker cleanup.
