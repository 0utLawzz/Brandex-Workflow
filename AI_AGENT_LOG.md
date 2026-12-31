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

## 2026-12-18

- Performed audit, functional bug fixes, repository cleanup, and documentation alignment.
- Fixed: `app/clients/page.tsx` no longer overwrites the max+1 suggested client code after registering an additional multi-identity profile.
- Fixed: `app/records/page.tsx` merges the duplicate `@/lib/asset-url` import, hydrates only asset/proof fields into both original and active editing state (preventing spurious diffs on Save), and validates post-generation receipt links through `safeAssetHref` (`https://` only).
- Fixed: `app/components/TmDocStudio.tsx` triggers `?autoprint=1` strictly on iframe `onLoad` after the selected case loads, keeps the fixed-column client print iframe alive for 60s instead of 1.2s, and defers `URL.revokeObjectURL` by 1s for reliable HTML/Word downloads.
- Cleanup: removed unused `/bun.lock` (`package-lock.json` is the sole lockfile), duplicate root `/favicon.ico` (identical to `/public/favicon.ico`), and 10 unreferenced chat upload/reference files from `/public/assets/aistudio/` (~4.6 MB), keeping the active logo asset.
- Docs: updated stale `AGENT.md` references to `AGENTS.md` in `AI_MEMORY.md`, `README.md`, and `CONTRIBUTING.md`.
- PASS: `npm test` (151/151).
- PASS: `npx tsc --noEmit`.
- PASS: `node scripts/sync-merge-contract.mjs --check`.
- PASS: `npm audit --omit=dev` (0 runtime vulnerabilities; `cross-spawn` overridden to `7.1.1` in `eslint@8` dev tree).

## 2026-12-20 — Stage 1 Generation Only

- Implemented narrow Stage 1 generation pass across Create Case, Settings fallback, and Doc Studio without live data edits, production migrations, or production deployment.
- Note: container workspace has no `.git` directory (`git status` reports not a git repository), so no branch/commit/PR hash was created here.
- Note: `trademark-workflow-handoff.md` was not present in the workspace root.
- Kept legal applicant separate from client profile on Create Case, defaulted submit to **Save & Open Doc Studio** (`/doc-studio?caseId=<id>&doc=packet`), and updated `handleReset` + retry validation for company/partnership/proposed-use cases.
- Moved legacy Apps Script/Sheets generator behind **Settings → Legacy Generator** reusing saved `recordId` and preserving `GOOGLE_DOCS_PERMISSION_REQUIRED` handling.
- Added `lib/doc-studio/stage1-model.ts`, `lib/doc-studio/stage1-storage.ts`, `app/components/LegacyAppsScriptGenerator.tsx`, `app/components/Stage1ActionsPanel.tsx`, and `tests/stage1-model.test.mjs`.
- Updated `lib/case-fields.ts`, `lib/case-edit-payload.ts`, `lib/standalone-db.ts`, `lib/supabase-db.ts`, `lib/doc-studio/types.ts`, `lib/doc-studio/templates.ts`, `app/settings/page.tsx`, `app/trademark-application/page.tsx`, `app/components/TmDocStudio.tsx`, and `app/components/Footer.tsx`.
- Documented backward-compatible Stage 1 fields, old-record handling, no-production-migration status, and deferred items in `audit/0008-consolidated-2026-11-24-audit-and-fixes.md`.
- PASS: `npm test` (157/157, 0 fail).
- PASS: `node scripts/sync-merge-contract.mjs --check` (exit 0).
- PASS: `npx tsc --noEmit` (exit 0).
- PASS: `compile_applet` (Next.js production build succeeded).
- PASS: `lint_applet` (0 errors, 3 non-blocking warnings in `TmDocStudio.tsx`).

## 2026-12-22 — End-to-End Audit & Multi-Identity Client Check

- Verified all page routes, `/api/*` handlers, 20 `requestDatabase` operations, `/assets/*` files, and auth gates (`/login` HTTP 200; protected routes HTTP 307; protected APIs HTTP 401).
- Verified client prefix (`A`, `N`, `X` and custom), 3-digit client code, independent `SERIES-CLIENTCODE-CASENO` case numbering, multi-identity `create_client_identity` + `resolveCaseClient` disambiguation, and Google Drive Folder Picker (`mode="select"`, `validateOnly: true`) on Create Client (`/clients`).
- Fixed 4 snapshot-merge duplicates: duplicate `<LegacyAppsScriptGenerator />` in `app/settings/page.tsx`, duplicate `@BrandexPK` anchor in `app/components/Footer.tsx`, and duplicate Stage 1 sections in `CHANGELOG.md` and `audit/0008-consolidated-2026-11-24-audit-and-fixes.md`.
- Fixed acknowledgment-proof `data:` URL truncation inside `trademark_records.notes` (`lib/doc-studio/stage1-model.ts`, `app/components/TmDocStudio.tsx`, regression test in `tests/stage1-model.test.mjs`), surfaced reply-link save errors, and synced `year` state after `persistStage1Meta`.
- Noted: Create Case submit opens `?doc=packet` (3-page Office Packet), while Records and legacy-error modal fallback links open `?doc=both` (2-page Client Review). Live authenticated Supabase writes, live Drive Picker OAuth popups, and live Apps Script generation require credentials/OAuth session and were not exercised against production.
- PASS: `npm test` (157/157).
- PASS: `node scripts/sync-merge-contract.mjs --check` (exit 0).
- PASS: `npx tsc --noEmit` (exit 0).
- PASS: `compile_applet` (build succeeded).
- PASS: `lint_applet` (0 errors, 3 non-blocking warnings in `TmDocStudio.tsx`).

## 2026-12-23 — Reconcile pushed Workflow snapshot

- Reconciled against the actual GitHub main commit `ee627864`, preserving its Stage 1 Doc Studio, duplicate cleanup, proof sanitization, warning and year changes.
- Restored the previously approved separate client/previous-applicant selection, exact-client lookup, safe generated Drive receipt links, TM-11/TM-57 local approval packet generator and their tests. Client identity is explicit, search covers all profiles, selection clears stale legal data, and a returning case keeps its identity. Previous applicant copy does not reuse unrelated proof, usage, signature or partner details.
- Restored the known compatible package manifest, lockfile and ESLint configuration from `10a9306`. No production dependency audit findings.
- Hardened proof hydration/readback against same-name files and cross-case references; no database migration needed.
- PASS: clean `npm ci`, `npm test` (164/164, including disposable database fixtures), `npx tsc --noEmit`, `npm run lint` (0 errors, 3 existing warnings), `npm run build`, merge-contract check, Apps Script syntax, `npm audit --omit=dev` (0 vulnerabilities), local TM approval PDF tests (7/7).
- PASS: `node tests/workflow-app-smoke.mjs` against the built app and isolated synthetic HTTP fixture: login, closed unauthenticated routes, scoped applicant list and detail, cross-client case rejection, another identity's exact results.
- PENDING: GitHub CI's native PostgreSQL 17 job, signed-in browser with actual authorized test database, live Drive OAuth and hosted acceptance. No production record, migration, Drive or IPO writes.

## 2026-12-23 — Google Picker referrer diagnosis

- Live production `d486ee5`: sign-in, A-010 duplicate-code identity switch, shared next case sequence, A-006 previous applicant autofill and 27 saved client profiles verified without saving live changes.
- Existing Google Cloud browser key restricted to Drive/Picker APIs; saved the exact production origin (and path wildcard) plus Google's documented Picker iframe referrer. The developer key error persisted after propagation; the app's global `same-origin` referrer rule strips cross-origin referrers. Narrow candidate remediation: send scheme/host/port only on the pages that actually instantiate Picker (Clients and Records); preserve existing same-origin rule elsewhere, all authentication, private caching and no-sniff.
- PASS locally: 164/164 tests, lint (three existing warnings), production build, contract check, built-app synthetic HTTP tests of route-specific referrer headers and auth/client isolation. Live Google Picker acceptance still pending.

## 2026-12-23 — Picker callback lifecycle

- After approved referrer fix `b16fed7`, production CI and build passed. Live Picker advanced from Google developer-key rejection to the app's unsupported-response error. The callback previously set its handled flag and closed the dialog before identifying a terminal action.
- Ignore non-terminal or unknown callbacks without clearing the timeout; accept only Google's PICKED, CANCEL, ERROR. Handle exact selected folder only, retain same-case server validation and timeout. No changes to OAuth scopes, credentials, data or permissions.
- PASS local 165/165 tests (new regression for nonterminal callbacks), lint (existing warnings only), contract check. Hosted folder selection remains the final acceptance test.

## 2026-12-23 — Automatic Drive folders

- User approved automatic A/N/X client folder resolution and generation into the exact saved case; no required client Picker, no manual folder IDs. Separate automatic Apps Script module preserves legacy behavior.
- PASS: 176/176 local tests, TypeScript, lint (0 errors, 3 existing warnings), build, merge contract, script syntax. Actual private synthetic Drive folder and TM-1/TM-48 generation/reuse and wrong-sibling rejection passed. Three restricted roots verified, client lookup and auth guards exercised.
- PASS: authorized Apps Script version 89 deployed to unchanged endpoint; live unauthorized request rejected. No real client/case records changed.
- PENDING: release PR CI, Vercel production and signed-in UI.

## 2026-12-23 — Case-specific issued E-Stamp header

- Added authenticated Doc Studio original-header upload, PNG/JPG type/size/dimensions checks, saved-case/reference identity and revision scope, and draft fallback. No generated official stamp, barcode or QR on TM-48; original supplied raster is preserved. Existing applicant signature upload remains separate. No DB, Drive, Apps Script or operational record writes.
- PASS: 177/177 local tests including scope mismatch, invalid image URL, TM-1 isolation, and HTML/Word output; TypeScript, lint (0 errors, 3 pre-existing warnings), merge-contract check. Production release/build and authenticated browser acceptance tracked separately.

## 2026-12-23 — Legacy Apps Script failure diagnostics & prefix normalization

- Diagnosed `Step: Legacy Apps Script generation failed — Apps Script request failed.. The existing case (#541) remains unchanged.`: `POST /api/applications` passed validation and `resolveGenerationDestination`, then routed through `generateFromFormAuto` (`AutoDrive.gs`), where known non-PII operational errors fell through `describeAppsScriptFailure` to the generic fallback message.
- Fixed `lib/generation-destination.ts` to normalize `clientPrefix` (`trim().toUpperCase()`) before `AutoDrive.gs`'s strict `/^[ANX]$/` check.
- Extended `lib/apps-script-response.ts` to classify known static `AutoDrive.gs` / `Code.gs` errors (`APPS_SCRIPT_ACTION_UNSUPPORTED`, `CLIENT_DRIVE_ROOT_MISSING`, `CLIENT_FOLDER_NOT_RESTRICTED`, `CLIENT_DRIVE_IDENTITY_INVALID`, `CASE_FOLDER_MISMATCH`, `DRIVE_FOLDER_CONFLICT`, `MISSING_REQUIRED_FIELDS`, `LOGO_READ_FAILED`, `VERSION_LIMIT_REACHED`, `ATTACHMENT_INVALID`, `APPS_SCRIPT_BUSY`) while preserving the generic redacted fallback for unrecognized upstream errors.
- Fixed the double trailing period in `app/components/LegacyAppsScriptGenerator.tsx` and added regression tests in `tests/apps-script-proxy.test.mjs`.
- Note: Live retry on Case #541 requires your authenticated session and live Apps Script / Drive access; retrying now will show the exact operational blocker if Drive folder naming, sharing, logo access, or prefix configuration caused the failure.
- PASS: `npm test` (178/178), `node scripts/sync-merge-contract.mjs --check`, `npx tsc --noEmit`.

## 2026-12-23 — Split Drive conflict diagnostics & TM-48 classic draft layout

- Reviewed retry screenshots for Cases `#541` (`A-006-035`) and `#543` (`A-006-036`) under client `A-006` (`ELSA — MUHAMMAD HASHIM`); both hit the previously grouped Drive folder conflict error.
- Split `DRIVE_FOLDER_CONFLICT` in `lib/apps-script-response.ts` into 6 specific zero-PII diagnostic codes (`CLIENT_FOLDER_DUPLICATE`, `CLIENT_FOLDER_ROOT_CONFLICT`, `LEGACY_N_FOLDER_CONFLICT`, `CASE_FOLDER_CONFLICT`, `DUPLICATE_DRIVE_NAME`, `DRIVE_DESTINATION_CONFLICT`) and updated `tests/apps-script-proxy.test.mjs`.
- Updated the unattached TM-48 draft layout in `lib/doc-studio/templates.ts` to match classic two-column header proportions and footer attestation spacing with clearly labeled blank boxes reserved for physical Stamp Vendor and Oath Commissioner stamping on printed originals. Kept the case-specific uploaded E-Stamp header scan path unchanged; refused fake barcodes/QR codes, fake E-Stamp certificate metadata, and reusable signed stamp images.
- PASS: `npm test` (178/178), `node scripts/sync-merge-contract.mjs --check` (exit 0), `npx tsc --noEmit` (exit 0), `compile_applet` (build succeeded), `lint_applet` (0 errors, 3 pre-existing warnings in `TmDocStudio.tsx`).
- PENDING: Live retry of Cases `#541` and `#543` in the authenticated session with live Drive access to identify the exact `A-006` Drive conflict.

## 2026-12-23 — TM-48 example layout formatting alignment

- Reviewed the supplied example TM-48 PDF for page layout and typography only (no sample applicant PII, E-Stamp ID, barcode/QR, or signed Oath Commissioner / Stamp Vendor stamp images were stored or embedded).
- Updated `lib/doc-studio/templates.ts` to keep the other session's `INTERNAL CASE DETAILS (NOT AN E-STAMP)` summary inside the 71%/29% draft header grid with a blank right-hand reserved box for physical stamps and a solid bottom rule, underline the main TM-48 heading (keeping `FORM TM-48` spelling configurable via `data.tm48Heading`), tighten justified small-caps body line height, and place the attestation box side-by-side with the right-hand signature block directly above `To, / THE REGISTRAR OF TRADE MARKS`.
- Preserved structured Stage 1 applicant wording (`deriveApplicantWording`) and the case-specific uploaded E-Stamp header scan flow.

## 2026-12-28 — TM-48 blank fields & [TEMP] image/signature placeholders

- Updated the unattached TM-48 draft layout in `lib/doc-studio/templates.ts` to match the supplied 2nd-page reference PDF structure with blank dotted metadata rows (E-Stamp ID, Stamp Type, Amount, Description, Applicant, S/O, Address, Issue Date, Amount in Words, Vendor Information — showing only an optional unverified `serialNo` ref) and `[TEMP IMAGE]` / `[TEMP SIGNATURE]` dashed placeholder boxes for Barcode, QR, Oath Commissioner Seal, Stamp Vendor, Vendor Note Box, bottom-left Attestation/Notary circle, and signature area.
- Excluded all sample applicant/company PII, E-Stamp IDs, barcodes, QR codes, and signed official stamp images. Kept `issuedEStampHeader` upload and private `applicantSignatureDataUrl` upload flows intact (uploading either replaces its placeholder slot).
- Added assertions in `tests/doc-studio-templates.test.mjs`.

## 2026-12-30 — Safe TM-48 Doc Studio draft layout
- Scope: source-only isolated review branch; no live data, template or deployment changed. Three original image slot uploads scoped to applicant/case revision, no generated stamp metadata, blank attestation, larger original trademark artwork.
- PASS: `npm test` 185/185, `npx tsc --noEmit`, `node scripts/sync-merge-contract.mjs --check`, `npm run build`, Chromium Legal/A4/Letter synthetic print checks (2 pages, no overflow). `npm ci` baseline lock mismatch; no-lock local install succeeded. Legacy template issue separate; no production verification claimed.

## 2026-12-30 — TM-1 transparent signature asset & TM-48 stamp refusal

- Processed the supplied blue advocate signature into a cropped, anti-aliased transparent-background PNG at `public/assets/tm1-signatory-signature.png` (420×349 RGBA, 50 KB) without altering the original attachment.
- Replaced `buildSignatorySignatureSvg()` in `lib/doc-studio/templates.ts` with `<img src="/assets/tm1-signatory-signature.png" class="tm1-signatory-img" />` scoped strictly to TM-1 and controlled by `opts.showSignatureGraphic`. Updated the checkbox label in `app/components/TmDocStudio.tsx` and added assertions in `tests/doc-studio-templates.test.mjs`.
- Declined embedding the three attached signed official stamp images (Stamp Vendor, Oath Commissioner, and Notary Public) into TM-48 templates; those images were not saved or added to the codebase.
- PASS: `npm test` (185/185), `node scripts/sync-merge-contract.mjs --check`, `npx tsc --noEmit`.

## 2026-12-30 — A4 report CEO signature & title block

- Processed `ADV_EHTSHAM_8e388492.png` (indexed palette PNG) into a clean, cropped, transparent-background PNG at `public/assets/a4-report-ceo-signature.png` (420×204 RGBA, 40 KB), keeping the original attachment untouched.
- Added the CEO sign-off block (`EHTASHAM UD DIN SIDDIQUI` / `Advocate (IP Attorney)` / `BRANDEX LAW ASSOCIATES` / `CEO / DIRECTOR`) with the transparent signature image to `buildWorkflowCoverPageHtml` (A4 CMS Workflow Cover / Stage 1 Case Initiation Record, Page 1 of the Office Packet) in `lib/doc-studio/templates.ts`, keeping it strictly off TM-1 and TM-48.
- Added assertions in `tests/stage1-model.test.mjs`.

## 2026-12-31 — Relax same-case saved Drive folder name matching (Case #530)

- Updated `lib/generation-destination.ts` so legacy records whose `drive_folder_id` equals the client's `drive_folder_id` send `destinationMode: 'client'` instead of triggering a false `CASE_FOLDER_MISMATCH` (takes effect on app deploy with no script redeploy needed).
- Updated `scripts/build-auto-drive-adapter.mjs` and `Code.gs`, then regenerated `AutoDrive.gs`, so `destinationMode === 'case'` reuses a verified, writable, Restricted direct-child folder of the client root even when its name differs cosmetically from the canonical format, while still blocking folders outside the verified client root, sibling/conflicting `(clientCode, caseNo)` folders, trashed/unwritable folders, and non-Restricted folders.
- Added regression tests in `tests/automatic-drive-adapter.test.mjs` covering client-ID legacy records, renamed/custom same-case child folders, and foreign-client folder rejection.
- PASS: `npm test` (186/186), `node scripts/sync-merge-contract.mjs --check` (exit 0), `npx tsc --noEmit` (exit 0), `compile_applet` (build succeeded), `lint_applet` (0 errors, 3 pre-existing warnings in `TmDocStudio.tsx`).
- PENDING: Apps Script redeployment of updated `Code.gs` + regenerated `AutoDrive.gs` is required for live Drive-side behavior on Case `#530`.
