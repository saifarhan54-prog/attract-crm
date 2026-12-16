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

Apply these rules to all subsequent development tasks alongside the requirements above.

- Minimize token use and unnecessary tool calls. Read only files relevant to the current task.
- Reuse existing architecture, services, components and documentation.
- Do not repeat completed research, planning or environment checks.
- Make routine implementation decisions independently within the approved scope. Ask questions only for genuine blockers or consequential business decisions.
- Avoid unnecessary dependencies, overengineering and speculative features.
- Run targeted tests during development and the full regression suite at milestone checkpoints.
- Keep intermediate commentary minimal.
- Report completion in at most 10 concise bullets. Include actual test results, limitations and the commit hash. State explicitly when tests were skipped or no commit was created.
- Preserve all working functionality and data. Prioritize compulsory assessment requirements before optional enhancements.
- Never compromise authentication, data integrity or verification to reduce usage. Never fabricate results.
- Never compromise correctness, permissions or data integrity to save usage. Apply the efficiency rules above at every module checkpoint.
