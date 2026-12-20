# Brandex Workflow AI Memory

## Repository

- Canonical remote: `https://github.com/0utLawzz/Brandex-Workflow.git`
- Local clone convention: `G:\Brandex_Hub\<repository-name>`
- Product: Brandex Workflow Next.js application
- Operational source of truth: Supabase PostgreSQL
- Document generation: Google Apps Script and Google Drive
- Hosting: Vercel

## Engineering Rules

- Read `AGENTS.md` before changing code.
- Preserve existing client, case, document, and workflow data.
- Never commit secrets or expose service-role or Apps Script credentials.
- Never apply production migrations, merge release work, or deploy production without separate explicit approval.
- Keep Preview and Production Supabase and Apps Script targets isolated.
- Update `ADR 0008` with verifiable evidence for integration and rollout work.
- Keep tests under `tests/`; do not remove relevant tests without explicit approval.
