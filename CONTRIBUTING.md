# Contributing to Brandex Workflow

Brandex Workflow is a Next.js 15 (App Router) CMS backed by Supabase PostgreSQL for operational data and Google Apps Script (`Code.gs`) solely for Google Drive TM-1 / TM-48 document generation.

## Data and Deployment Boundaries

- **Supabase is the canonical database:** Client profiles, trademark cases, workflow history, and document references live in Supabase and are accessed through authenticated server-only routes (`/api/database`, `/api/records`) using `SUPABASE_SERVICE_ROLE_KEY`.
- **Google Drive is document-output only:** `Code.gs` receives validated case payloads via `/api/applications` or `/api/database` (`bulkGenerateDocuments`) to generate TM-1 / TM-48 docs in Google Drive and returns Drive URLs to save in Supabase.
- **Independent deployment paths:** `Code.gs` is deployed separately in Google Apps Script. A Git push updates Next.js on Vercel only.

## Local Setup

Use Node.js 20 or 22 and npm:

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` when connecting local integrations. Never commit `.env` or `.env.local`, and never add a `NEXT_PUBLIC_` prefix to `SUPABASE_SERVICE_ROLE_KEY`, `APPS_SCRIPT_RECORDS_TOKEN`, or `APP_ACCESS_PASSWORD`.

## Making Changes

- Pages and API routes live under `app/`; shared mappers, CSV utilities, and server proxies live under `lib/`.
- Automated tests live under `tests/` and run with Node's built-in test runner (`npm test`).
- When modifying `Code.gs` or `appsscript.json`, deploy a new Web App version in Apps Script and verify `RECORDS_ACCESS_TOKEN` matches `APPS_SCRIPT_RECORDS_TOKEN`.
- Keep `STATUS_AND_COLUMNS.md` and `supabase_schema.sql` aligned with any schema or status changes.

## Checks

Run these before requesting review (these match `.github/workflows/ci.yml`):

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
node --check < Code.gs
```

## Security Reports

Report suspected vulnerabilities privately to the repository owner. Do not include production credentials, client records, CNICs, or private documents in issues or pull requests.
