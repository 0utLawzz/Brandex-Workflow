# Brandex Workflow Agent Log

## 2026-12-07

- Verified the repository is available at `G:\Brandex_Hub\Brandex-Workflow`.
- Verified `origin` points to `https://github.com/0utLawzz/Brandex-Workflow.git`.
- Preserved the existing `main` branch and working tree before setup changes.
- Added local Vercel and Supabase CLI dependencies to `package.json` and `package-lock.json`.
- Reconciled the stale lockfile with `npm install`, then verified `npm ci`.
- PASS: `npm test`.
- PASS: `npm run lint`.
- PASS: `npx tsc --noEmit`.
- PASS: `node scripts/sync-merge-contract.mjs --check`.
- PASS: `npm run build`.
- PASS: development server started on port 3000; `/` returned HTTP 200 and redirected to the protected login route.
- GitHub CLI, Vercel CLI, and Supabase CLI require account authentication before hosted operations.
- PASS: created local review branch `setup/ai-tooling-and-clis` and commit `6557883`.
- PARTIAL: GitHub push was blocked because the local Git credential and GitHub CLI session are not authenticated.
- PASS: installed dependencies with `npm ci` after stopping the stale Next.js process that had locked a native module; `npm run build` completed locally.
- PASS: the authorized Production Supabase reconciliation applied the 30 missing workspace migrations in order; postflight confirmed RLS on all 8 public tables, no anon/authenticated table or sequence grants, no Supabase reported issues, and unchanged row counts (494 cases, 9 clients, 149 history rows, 64 document references, 5 series).
- PASS: corrected the Vercel Production `NEXT_PUBLIC_SUPABASE_URL` to the intended Production Supabase project. No secret values were exposed or included in the deployment upload.
- PASS: Vercel Production deployment `dpl_6NkZTcsofDwQpoLd8CFom5txV8Xf` reached Ready at `https://br-workflow.vercel.app`; Production login route returned HTTP 200.
- PASS: local development server is running at `http://localhost:3000`; login route returned HTTP 200. Local Supabase service-role and Apps Script write credentials remain blank in ignored `.env.local`.
- PASS: the Production login page was opened in the chat sidebar. A later sidebar refresh attempt could not reconnect because local browser access was unavailable in this chat.

## 2026-12-17

- Added explicit multi-identity client profile support (`create_client_identity` RPC + `resolveCaseClient` disambiguation) so clients can share normalized codes (e.g., `010`) when identities differ and register same-mark applications across different classes or case numbers.
- Optimized record summary loading (`p_page_size` up to 1000, stripping inline `receipt_image` and `dispatch_document` base64 bytes, lazy serving via `/api/case-proof`). Added migration `supabase/migrations/20261217000000_fast_case_summaries_and_multi_identity.sql` (not executed against live Production).
- Added Drive folder Picker (`mode="select"`) on Create Client, defaulted `filingDate` to today and `year` to `2023`, converted Law Firm / Consultant fields to `CONSULTANT_DATA` dropdowns, split Case Reference into 3 separate columns (`Series`, `Code`, `Case No`), enhanced KPI/chart metrics, added post-generation redirect to `/records?generatedId=...` with visible result card and finalized Convert-to-PDF support, expanded Doc Studio fonts (9 total), and added fixed-column client directory exports.
- PASS: `npm test` (151/151).
- PASS: `npx tsc --noEmit`.
- PASS: `node scripts/sync-merge-contract.mjs --check`.

## 2026-12-19

- Added a local TM-11/TM-57 approval packet generator. No application, hosted service, or case record was changed.
- PASS: `python -m unittest discover -s tests -p test_tm_approval.py` (7 tests), `node scripts/sync-merge-contract.mjs --check`, and local A4 render review for both forms.
- Hosted checks, database writes, IPO filing, and Drive actions were not run.


## 2026-12-19 — GitHub security remediation

- Validated generated Drive and Google Docs result links before rendering them; added regression tests for approved links and invalid destinations. GitHub CodeQL alert #1 still requires a rescan against the changed branch.
- Rebuilt the lockfile with cross-spawn 7.1.1 and without glob. Updated the ESLint toolchain and removed the optional Vercel CLI from application development dependencies; use a separate maintained CLI for manual operations.

## 2026-12-19: Client account and legal applicant selection

- Added separate searchable client and applicant choices. Legal applicant reuse reads only prior cases explicitly linked to the selected client ID, and copies the selected snapshot into the new case; no legacy case backfill, schema migration, or Drive write.
- Local checks: npm test (153/153), npm run lint, TypeScript, and Apps Script merge-contract check. Protected preview and live Drive generation require separate verification.
