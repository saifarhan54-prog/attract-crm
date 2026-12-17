# Attract CRM development rules

1. Complete compulsory CRM modules before optional innovations.
2. Never hardcode analytics or fake functionality.
3. Never commit passwords, API keys or other secrets.
4. Use only fictional customer data.
5. Keep business logic centralized and reusable.
6. Write readable, maintainable and modular code.
7. Test each feature before proceeding.
8. Do not introduce unnecessary dependencies.
9. Explain important implementation decisions in simple language.
10. Do not proceed beyond the current task without approval.

## Architecture and assessment constraints

- Study public CRM materials before building. Preserve individual authorship and original design. Check the assessment for scope and follow section 03 in order.
- Keep one modular Python application with FastAPI, Pydantic, SQLAlchemy, Alembic and PostgreSQL. Share business services across UI, CSV, API and worker paths.
- Use React, TypeScript, Vite and Tailwind. Use Lucide and shadcn/ui where useful.
- Run APScheduler in a dedicated process. Persist deadlines and work in PostgreSQL. Make retries safe and test with browsers closed.
- Use environment configuration, Docker Compose and Pytest with real database integration tests. Check frontend behavior where relevant.
- Keep Pulse and stretch work behind completion and testing of all compulsory work. Treat pending defaults in docs as proposals until approved.
- Keep the assessment PDF and .env local. Use the dedicated attract-crm Compose project, API 8001 and UI 5173. Follow the fictional identity register in docs/PRODUCT_REQUIREMENTS.md.

## Development efficiency

These requirements apply to all remaining milestones alongside the engineering and integrity requirements above.

- Quality, functionality, security, usability and data integrity take precedence over token conservation.
- Treat existing documentation and approved specifications as the source of truth. Do not repeatedly reconstruct project context or repeat completed research and planning.
- Inspect only files relevant to the current task and their necessary dependencies.
- Reuse existing components, services, design tokens, utilities, architecture and verification scripts.
- Avoid unnecessary refactoring, architectural changes, dependencies, overengineering and speculative features.
- Make routine engineering decisions independently within the approved scope. Ask questions only for genuine blockers or consequential business decisions.
- Minimize progress narration and unnecessary tool calls. Do not repeat implementation plans.
- Use focused tests during development and full regression suites at designated verification checkpoints.
- Reuse browser sessions and verification infrastructure where practical. Never skip required visual or functional checks.
- Avoid repeated live AI benchmarking unless AI behavior has changed or the milestone requires it.
- Do not repeatedly print large files, logs, API responses or Git diffs; extract only relevant information.
- If interrupted, resume from the existing working tree and checkpoint rather than restarting the milestone.
- Preserve all working functionality and data. Prioritize compulsory assessment requirements before optional enhancements.
- Never remove functionality, weaken validation, skip essential verification, compromise permissions or fabricate results to save usage.
- Keep completion reports concise (at most 10 bullets) and include actual verification results, limitations, commit hash, and explicitly state when tests were skipped or no commit was created.
