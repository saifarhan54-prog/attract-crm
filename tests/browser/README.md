# Isolated browser/API smoke suite

`module12b-smoke.cjs` reuses the existing local Playwright Core installation and Microsoft Edge. It performs real browser-origin requests against the application and writes only to the disposable `attract_verify` PostgreSQL database. It checks its project, database, volume, API, worker, and frontend targets before the first UI mutation. It does not install packages, reset any database, or modify the primary CRM or FinTrack.

## Prerequisites

- Docker Desktop with the current `attract-crm` stack and the local `attract-crm-backend:local` image available.
- Repository `.env` and ignored local staff credential file `.env.staff`.
- Node.js, Microsoft Edge, and the existing `tmp/browser/node_modules/playwright-core` installation. An alternate Playwright Core path can be set with `PLAYWRIGHT_CORE_PATH`.

## Prepare the disposable stack

Run these commands from the repository root in PowerShell. The dedicated Compose project is always named `attract-crm-12b`; its only persistent database volume is `attract-crm-12b_verify-data`.

```powershell
$env:API_PORT = '18001'
$env:WEB_PORT = '15173'
$compose = @('compose', '-p', 'attract-crm-12b', '--env-file', '.env', '-f', 'compose.yaml', '-f', 'compose.verify.yaml')
$config = (& docker @compose config --format json | ConvertFrom-Json)
if ($config.services.db.environment.POSTGRES_DB -ne 'attract_verify' -or $config.volumes.'verify-data'.name -ne 'attract-crm-12b_verify-data') { throw 'Isolation check failed' }
docker @compose build api web
docker @compose up -d --wait db
docker @compose run --rm -T api alembic upgrade head
docker @compose run --rm -T api python -m app.seed --demo
Get-Content .env.staff -Raw | docker @compose run --rm -T api python -m app.credentials
docker @compose up -d --wait api worker web
```

The seed command is repeatable and refuses unrelated records. For the browser test, fixture appointments are explicitly backdated inside the isolated database after reservation, so visit-completion and no-show rules can be exercised without waiting a day. Response and reminder thresholds are changed only in this isolated database and restored by the smoke run.

## Run

```powershell
$env:CRM_WEB_URL = 'http://127.0.0.1:15173'
$env:CRM_API_URL = 'http://127.0.0.1:18001/api/v1'
$env:CRM_STAFF_FILE = '.env.staff'
node tests/browser/module12b-smoke.cjs
```

The suite covers fictional public/manual capture, CSV merge/conflict review, returning-buyer assignment and source attribution, reason-validated stages, task rescheduling/completion, visits and unit collision safeguards, Pulse recovery/objection persistence, AI-disabled behavior, direct API authorization, notification read persistence, and browser-closed worker recovery after restart. It prints a result only after each group has passed. It creates no screenshots or repository-local dependencies.

## Final checkpoint commands

After any corrections, run each once against this isolated project:

```powershell
docker @compose run --rm -T api python -m pytest -p no:cacheprovider -q
docker @compose run --rm -T web npm run build
docker @compose run --rm -T api alembic check
node tests/browser/module12b-smoke.cjs
```

Inspect the named resources before cleanup. To remove only this disposable project and its volume after capturing test results:

```powershell
docker @compose down --volumes --remove-orphans
docker volume inspect attract-crm-12b_verify-data
```

The final inspect should report that the volume no longer exists. Never use an unscoped `down -v`, volume prune, or database reset command.

## Performance and Pulse on the fictional simulation

Run `node tests/browser/performance-pulse.cjs` with the simulation running on port 5174, current-month buyers, staff credentials in the core folder and personal AI preferences on for the three test accounts. This check uses Edge and the Playwright installation described above. It signs in separately as a representative, manager and administrator. It checks report totals, buyer navigation, role visibility, Team and responsive layout at 1440, 800 and 390 CSS pixels. It also checks calendar filters and compares buyer profiles when an open conflict exists. It leaves review notes unsaved. It intercepts the AI request in the browser to simulate a timeout and verify draft recovery. It does not benchmark a model or change buyer data.
