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
