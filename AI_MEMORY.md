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

## Automatic Drive folders

- A/N/X client groups use approved restricted root configuration in Apps Script properties; exact prefix/code, existing saved folder ID, and legal applicant identity remain separate. Create Client automatically resolves the folder; Client Details can verify/link and open it.
- Automatic generation uses the distinct authenticated `generateFromFormAuto` action and namespaced `AutoDrive.gs` so legacy duplicate Apps Script functions do not override the new path. Never disable the legacy script blindly.
- Actual private synthetic test and authorized hosted version 89 passed; the Vercel release and signed-in app check are separate acceptance steps. Root IDs and credentials are not committed.

## TM-48 issued E-Stamp header

- Doc Studio accepts the original case-specific issued E-Stamp header as a private session-only PNG/JPG after staff confirms exact case and reference. It must contain its own original QR and stamps; no reusable official seals or generated E-Stamp IDs. Missing/mismatched header renders a labeled draft slot. Actual image remains unchanged; no database or Drive write.
- Identity/revision changes detach the header. TM-1 output is unaffected; while a header is attached, inline preview edits are disabled to prevent mismatch; use form fields instead.

- 2026-12-30: Doc Studio now supports three case-scoped original image slots in addition to the original full header. No unverified stamp ID or metadata appears in printable drafts; bottom attestation stays blank. Legacy Apps Script TM-48 template must be separately remediated before use. Local build/tests passed; hosted rollout pending.
