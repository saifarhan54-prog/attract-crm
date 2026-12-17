# Architecture

Approved modular monolith. One backend codebase keeps each rule in one place. Two processes use it so closing the browser cannot stop a timer.

    React + TypeScript (Vite, Tailwind, Lucide, selective shadcn/ui)
        -> FastAPI / Pydantic -> domain services -> SQLAlchemy -> PostgreSQL
    Partner servers -> same services via keyed REST
    APScheduler worker -> same services -> PostgreSQL -> outbound HTTP

Docker Compose runs web, API, database and worker. Development uses explicit loopback CORS for the Vite origin. Apply Alembic migrations once before starting API and worker against a healthy database. Use environment configuration for the database and the local staff provisioning script for demo login credentials. Keep secrets out of frontend bundles, logs and source control.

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

## Staff authentication

The API uses PBKDF2-HMAC-SHA256 with 600,000 iterations and a separate random salt per account. The local provisioning script supplies generated demo credentials over stdin. Only the Git-ignored .env.staff on the host contains the demo passwords. The existing six users keep their IDs. Five failed attempts block that account for five minutes.

Sessions have an absolute eight-hour lifetime. PostgreSQL stores SHA-256 digests of opaque random session tokens. The browser receives a path-scoped HttpOnly SameSite=Strict cookie, Secure under HTTPS. This local prototype runs over loopback HTTP. Use the same hostname for the UI and API. The client keeps a session-bound CSRF token in memory and sends it with changes. Logout deletes the session and expires the cookie.

All internal routers share the staff dependency, which resolves active users and applies route permissions before handlers run. Ownership filters run before counts and pagination. Browser endpoints reject API-key and Authorization headers. Module 9 partner routes use a separate API-key dependency and explicit operation scopes.
## Module 10-A | Pulse and future AI boundary

Pulse is deterministic and reads existing PostgreSQL CRM records. Guard evaluates persisted buyer, response, stage, task and visit state. Trace combines submissions, assignments, first response, staff-recorded interactions, stage reasons, task events, visits and allocations. Recover creates one task per recorded no-show and reuses the visit service. Insight stores manually entered objections and immutable resolution events. Audit presents measured samples, windows and thresholds. No history is inferred, and role filtering applies before data is returned.

Core Pulse remains useful when AI is disabled or unavailable. A later optional centralized, provider-independent backend gateway may route to local Ollama for a no-API-cost demonstration or administrator-configured hosted providers for commercial use. Employees need only a browser. Future administrator controls include global enablement, provider setup and expenditure limits; employees have persistent AI preferences. Permission-scoped records must be retrieved before provider context is assembled. Validate structured outputs against schemas. Invalidate caches when source records change. Require human confirmation before saving generated drafts or extracted information. Fall back to deterministic Pulse when a provider is unavailable. Do not train custom predictive models on fictional data. This planned architecture does not authorize provider calls or credential storage in Module 10-A.

## Module 10-B/C | Optional AI gateway and controls

`app.ai_gateway` is separate from the deterministic Pulse engine. Its provider interface currently has one live adapter: local Ollama. The application starts without the runtime, and AI is off until an administrator enables it. No hosted provider or paid API is configured.

The server checks the signed-in employee's buyer access and retrieves context through existing scoped services before any inference or cache lookup. Context omits direct contact fields, replaces the buyer name and redacts common phone/email/12-digit identifiers in free text. Buyer notes and questions are explicitly untrusted data. Outputs use Pydantic schema validation; per-request Ollama schemas require the citation field and constrain citation IDs to the evidence actually supplied. Backend validation independently rejects missing/unknown citations and checked visit count/rate contradictions. Ask filters metrics to question-relevant measures, and labels visit counts, completed visits and the rate denominator separately. Proposed objection quotations must exactly match a recorded statement. Cache keys bind a one-hour result to employee, capability, provider, endpoint, model, inference options, output schema and a hash of the current permission-scoped context. Endpoint or prompt/schema changes therefore cannot reuse an earlier provider result. Admin and employee switches are checked before cache use and again before returning results.

PostgreSQL records request status, latency and provider-reported tokens. Local Ollama's direct metered API charge is recorded as INR 0; hosting, hardware and electricity are not measured. Administrators may set daily inference request and monthly direct-provider expenditure limits. A future hosted provider would require approved server-side credential handling and verifiable provider cost reporting before usage controls can describe hosted expenditure.

Employees use only the browser; the CRM server calls the provider. A centralized deployment must restrict provider network access and keep model credentials/configuration on the server. The runtime and model are not installed or bundled; the owner separately installed Ollama 0.40.23 and Qwen3:1.7b for the Module 10-D live benchmark. Docker reaches the local host runtime through `host.docker.internal`; keep port 11434 private. The optional real-inference suite is separate from deterministic tests. If the provider is unavailable or output fails evidence/schema checks, deterministic Pulse remains available.

Deployment and cost options: a local/on-premises Ollama host avoids per-token API billing but consumes CPU/GPU memory and electricity; those costs depend on the selected machine, utilization and local tariff and are not measured or estimated here. A centrally hosted private model requires provisioned compute and operations. A future hosted API would typically bill input/output tokens or requests, with expenditure depending on current provider rates, model and usage volume; no rate or spend forecast is asserted because no hosted provider is implemented. Any commercial rollout must calculate and review current vendor charges and infrastructure costs first. In every deployment, employees access the CRM through a browser and the central CRM server enforces permissions and contacts the selected provider.


### Module 10-D | Measured local inference

The verified development host had 15.81 GiB RAM, an Intel Core i7-8565U CPU with 8 logical CPUs, and Intel UHD Graphics 620 integrated graphics. Ollama reported CPU inference and zero VRAM use. With Docker services running, available RAM measured 6.28 GiB before the cold run and reached a 3.95 GiB low during the monitored suite. `llama-server` peak working set was 2,255 MiB; WSL VM peak was about 1,044 MiB. Across the monitored live suite, average model-process CPU was approximately 46.4% of the 8 logical CPUs; utilization varied substantially by prompt and output length. These are observations from this machine and run, not sizing guarantees.

Ollama was 0.40.23; Qwen3:1.7b Q4_K_M was 1.36 GB on disk. A measured cold Trace call took 18.16 seconds including 1.84 seconds model load. Warm live requests varied by capability and output length: Guard 2.48 seconds, Insight 4.66 seconds, Recover 8.20 seconds, Trace 14.97 seconds, and Audit 22.32 seconds in the final controlled run. Ask took 4.50 seconds. A separate UI run reached 22.3 seconds for Audit before it was rejected for a percentage inconsistent with its supplied metric. These sample timings are not service-level guarantees.

The adapter sends `think=false`, temperature 0, a 4,096-token context, at most 512 generated tokens and a five-minute keep-alive. One process-wide bounded inference slot limits simultaneous model allocations; a second request waits at most two seconds before receiving a retryable busy response. The live two-request check observed one completion and one bounded rejection. Cache keys also include provider endpoint, generation settings, prompt and schema. Provider timeouts are not retried, avoiding duplicate generation; deterministic Pulse is unaffected.

The six-capability benchmark used fictional records in an isolated database schema. English Trace resisted an injected instruction and retained the recorded budget/configuration; Guard cited its recorded unanswered status without a probability; Recover created a review-only draft citing the missed visit and inventing no date/price; Hindi Insight copied the exact quote and classified it as Pricing; the isolated Audit briefing reported supplied counts with a metric citation; and Ask reported the isolated 1/1 sample consistently. A mixed Hindi/English Trace response failed its output schema and was rejected. In the browser, Trace, Guard, Insight and Ask reached live inference. Recover correctly reported insufficient data for the selected real profile. Audit output with an inconsistent percentage and a manager Ask with an unknown evidence ID were rejected. Thus live inference is verified, while not every prompt/model result is acceptable.

The local demonstration recorded INR 0 in direct provider fees; electricity and hardware cost were not measured. No employee model installation, hosted provider, customer communication or model download was added by this task. Future real-customer use requires approved data governance, retention and local-provider access controls. Qwen3:4b Q4_K_M is listed by Ollama at 2.6 GB, compared with 1.4 GB for 1.7b; given this CPU-only host and memory observations it appears plausible to test, but would have tighter headroom and likely slower inference. It was not downloaded or benchmarked.
