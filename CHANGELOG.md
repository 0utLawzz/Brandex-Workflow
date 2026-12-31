# Changelog

All notable changes to **Brandex MailMerge** are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
Versioning follows [Semantic Versioning](https://semver.org/).

---

## [Unreleased]

### Security
- Render application status as escaped React text instead of injecting HTML.
- Require authenticated, non-cacheable app responses and proxy Apps Script access with a server-only token.
- Remove legacy Supabase/Postgres helpers, including an unused SQL modal with permissive example policies.
- Remove unused public sample client/case CSVs containing personal-like records; downloads generate blank header templates in the app.
- Enforce PNG/JPEG-only logo uploads with a 2 MB maximum.

### Fixed
- Correct the browser data reset action so it clearly clears local records, clients, history, and documents.
- Map the Sheet date and image fields from their actual columns in the Apps Script Records feed.
- Make release notes resolve from the matching changelog version instead of reusing a stale release note.
- Remove duplicate `<LegacyAppsScriptGenerator />` render in Settings, duplicate `@BrandexPK` link in Footer, and duplicate Stage 1 sections in `CHANGELOG.md` and ADR 0008 introduced by snapshot merge.
- Strip inline `data:` URLs when encoding `stage1Meta` into `trademark_records.notes` so uploaded acknowledgment proofs are no longer truncated at 2,000 characters; hydrate real proof URLs from `trademark_documents` on case load and preserve live URLs in React state.
- Surface examination reply `documentReferences` link errors in Doc Studio instead of swallowing them, and sync `year` state when updated via `persistStage1Meta`.
- Normalize `clientPrefix` to trimmed uppercase in `resolveGenerationDestination`, classify known non-PII `AutoDrive.gs` / `Code.gs` errors in `describeAppsScriptFailure` instead of hiding them behind `"Apps Script request failed."`, and remove the double period in the Legacy Generator error banner.
- Split the grouped `DRIVE_FOLDER_CONFLICT` diagnostic in `lib/apps-script-response.ts` into 6 specific zero-PII codes (`CLIENT_FOLDER_DUPLICATE`, `CLIENT_FOLDER_ROOT_CONFLICT`, `LEGACY_N_FOLDER_CONFLICT`, `CASE_FOLDER_CONFLICT`, `DUPLICATE_DRIVE_NAME`, `DRIVE_DESTINATION_CONFLICT`) so retrying Cases `#541`/`#543` under client `A-006` pinpoints the exact Drive issue.
- Restored the classic two-column TM-48 draft header proportions and footer attestation slot in `lib/doc-studio/templates.ts` using clearly labeled blank boxes reserved for physical Stamp Vendor and Oath Commissioner stamping on printed originals (no fabricated E-Stamp barcodes/QR codes/certificate metadata and no reusable signed stamp images).
- Aligned TM-48 Doc Studio formatting to the supplied example PDF layout (`lib/doc-studio/templates.ts`): preserved internal case details inside the 71%/29% draft header grid with a solid bottom rule, underlined the main heading, kept small-caps justified body spacing and structured Stage 1 applicant wording, and placed the blank attestation box side-by-side with the right-hand signature block above the Registrar address. Did not store reusable signed stamp images, fake barcodes/QR codes, or sample PII.
- Updated the unattached TM-48 draft layout (`lib/doc-studio/templates.ts`) to match the 2nd-page example structure with blank E-Stamp metadata lines (showing only an optional unverified `serialNo` ref) and clearly labeled `[TEMP IMAGE]` / `[TEMP SIGNATURE]` placeholder boxes for barcode, QR, Oath Commissioner seal, Stamp Vendor stamp, vendor note box, Notary attestation circle, and signature block (no sample PII, fake barcodes/QR codes, or reusable signed stamps).
- Replaced the placeholder TM-1 advocate signature stroke SVG in `lib/doc-studio/templates.ts` with a cropped transparent-background PNG (`/assets/tm1-signatory-signature.png`) scoped strictly to TM-1 and controlled by the existing `showSignatureGraphic` toggle. Declined embedding reusable signed Stamp Vendor, Oath Commissioner, and Notary Public stamps into TM-48.
- Added transparent CEO signature (`/assets/a4-report-ceo-signature.png`), name (**EHTASHAM UD DIN SIDDIQUI**), role (**Advocate (IP Attorney)**), firm (**BRANDEX LAW ASSOCIATES**), and title (**CEO / DIRECTOR**) to the A4 internal report / CMS Workflow Cover sign-off block (`lib/doc-studio/templates.ts`), kept strictly off TM-1 and TM-48.
- Fixed legacy Case `#530` destination mismatches without removing cross-client/cross-case safety checks: treat records where `record.drive_folder_id === profile.drive_folder_id` as `client` mode in `lib/generation-destination.ts` (immediate app fix), and updated `Code.gs` and regenerated `AutoDrive.gs` (`scripts/build-auto-drive-adapter.mjs`) to reuse verified Restricted direct-child case folders even when renamed/legacy names differ cosmetically while still blocking folders outside the client root or carrying a conflicting `(clientCode, caseNo)` reference. Added regression tests in `tests/automatic-drive-adapter.test.mjs`.

### Maintenance
- Ignore and remove tracked Next.js development output and remove duplicate/invalid unused assets.
- Use a committed npm lockfile and `npm ci` in CI and deployment instructions.
- Remove the unused Bun lockfile; `package-lock.json` is the single dependency lock used by the declared runtime and CI.
- Pin patched PostCSS and safe TypeScript ESLint peer dependencies; add `npm audit` to CI.
- Update contributor, deployment, and security documentation for the current Next.js app.

### Added (Stage 1 Generation Only)
- Made **Save & Open Doc Studio** the default Create Case action (`/doc-studio?caseId=<id>&doc=packet`), preserving the case's legal applicant separately from the client profile and reusing saved cases without duplication.
- Moved the existing Google Apps Script/Sheets generator behind **Settings → Legacy Generator** as an explicit fallback reusing saved case IDs, preserving authorization/error handling, and never running silently from the standard Create Case submit path.
- Added pure Stage 1 applicant wording and usage derivation (`lib/doc-studio/stage1-model.ts`): sole proprietor (singular), two partners (`both are partners`), three+ partners (`all are partners`), and company (incorporated legal wording without literal `I/WE` or `PAKISTANI NATIONAL`, plus separate signatory name/capacity). Defaults unconfirmed usage to `PROPOSED TO BE USED` without inventing historical dates.
- Added backward-compatible Stage 1 metadata persistence encoded inside the existing `trademark_records.notes` delimiter block (`__BRANDEX_STAGE1_META_V1__`) so no production schema migration is required.
- Added optional private PNG/JPG applicant/signatory signature upload for the TM-48 signature block only (aspect ratio preserved, preview/remove, scoped per `(caseId, revision)` in `sessionStorage`, separate from TM-1 advocate signature, never auto-reused across cases).
- Reused Doc Studio font/size controls and added typography presets, bounded heading/body/footer offsets, per-case/template persistence, reset to approved layout, reserved custom WOFF2/TTF font upload note, E-Stamp Times New Roman lock, and static + runtime clip/overflow warnings.
- Added the 3-page **Office Packet** (`Cover → TM-1 → TM-48`) in Doc Studio while keeping **Client Review** (`both`) strictly to TM-1 and TM-48.
- Replaced Doc Studio's sandbox area with stage-aware case actions (`Stage1ActionsPanel`): independent Workflow / IPO Filing Stage / Prepared / Proof Upload states, Stage 1 pre-export checks, Examination notice/reply linking (clause automation deferred), and Acknowledgment proof upload via `trademark_documents` with metadata-only label editing and explicit official TM number confirmation gate.
- Added compact Brandex X credit link in footer (`@BrandexPK`).
- Added comprehensive Stage 1 unit tests (`tests/stage1-model.test.mjs`).

## [1.3.0] — 2026-09-17

### Summary

Production UI lock for the Brandex Trademark Application CMS: unified Neo-Brutalism chrome, form defaults tuned for daily filing work, Record View analytics, and deploy/troubleshooting documentation so HTML vs Apps Script changes no longer get mixed up.

**Live pages**

- CMS Home: https://0utlawzz.github.io/Brandex-MailMerge/
- Application form: https://0utlawzz.github.io/Brandex-MailMerge/trademark-application.html
- Record View: https://0utlawzz.github.io/Brandex-MailMerge/records.html

### Added

#### Standard Brandex chrome (all pages)
- Shared **header** (`.bx-nav`): dark `#0C0C0C` sticky bar, maroon/gold **R** logo mark, wordmark **BRANDEX LAW ASSOCIATES** + subtitle *Trademark & IP Registry*
- Shared **nav**: Home · Application · Records (active state = burnt orange fill)
- Shared **footer** (`.bx-footer`): cream band, 3px black top border, teal CMS link
- `THEME.md` — full Neo-Brutalism design reference (colors, type, borders, shadows, golden rules)

#### Record View analytics
- Large KPI boxes: **Total · Pending Filing · Dispatched · Done**
- Bar charts: **by month** (application date), **by consultant**, **filing & status**
- Filters: search, filing status, year
- Pagination: **50 records / page**, Back / Next
- Default sort: **most recent date first**
- Table fits viewport width (no horizontal scrollbar)
- **+ New Application** CTA in page header

#### Form defaults (v1.3)
- **Class** defaults to **3** (Nice class description auto-fills)
- **USING Year / Since** defaults to **2023**
- **Consultant** defaults to **BRANDEX LAW ASSOCIATES**
- **Trademark Number** is **optional** (required asterisk removed)
- Fallback text: image upload → **IMAGE UPLOADED**; otherwise **[Text Here]**

#### CMS Home
- Top quick actions: **＋ Trademark Application** + **Record View**
- Menu labels aligned with new flows
- Version stamp **CMS v1.3**

#### Documentation
- `DEPLOY-GUIDE.md` — two-platform architecture (GitHub Pages vs Apps Script), when to redeploy, why “one fix breaks another”, health checks
- `THEME.md` — locked design tokens for future pages
- `RELEASE_NOTES.md` — full v1.3.0 release write-up
- README restored and aligned with v1.3 live links

### Fixed

- Blank / truncated `trademark-application.html` on GitHub Pages (recovery loader + patches from last known-good form)
- Placeholder / empty stub files removed or replaced with clear restore instructions
- Confusing dual-platform deploy process documented so Sheet edits are never confused with script deploys

### Changed

- Neo-Brutalism tokens applied consistently across Home, Form, and Records
- Record View UX focused on office tracking (filing status + consultants + volume)

### Ops notes

| Change type | Action required |
|-------------|-----------------|
| Sheet cell / row edit | **None** — live immediately |
| HTML / CSS / JS in this repo | `git push` → Pages auto-deploy (~1–2 min) + hard refresh |
| Apps Script logic (`.gs`) | Paste into `Code.gs` → **Manage deployments → Edit existing → New version → Deploy** (never “New deployment”) |

Record View live data needs Apps Script `doGet(?action=getRecords)`. See `Brandex-MailMerge-Full.gs` and `DEPLOY-GUIDE.md`.

---

## [1.2.0] — 2026-09-14

### New Features

- Record View web interface (`records.html`)
- Required field validation on form submit
- `getRecordsForView()` / `getRecords` action for live Sheet data

### Enhancements

- Extended required fields (TM, e-stamp, trading as, year, fallback, consultant)
- Color-coded status rows in Record View

---

## [1.1.0] — 2026-09-14

### Fixed

- Duplicate Issue Date display
- Markdown linting in CHANGELOG / CONTRIBUTING

---

## [1.0.0] — 2026-09-14

### First stable release

- Critical fixes: duplicate Drive folders, hardcoded template IDs, image confidentiality
- FILING PROCESS column + 4-state STATUS system
- Single CONFIG block, community docs (LICENSE, SECURITY, CONTRIBUTING)

---

[1.3.0]: https://github.com/0utLawzz/Brandex-MailMerge/releases/tag/v1.3.0
[1.2.0]: https://github.com/0utLawzz/Brandex-MailMerge/releases/tag/v1.2.0
[1.1.0]: https://github.com/0utLawzz/Brandex-MailMerge/releases/tag/v1.1.0
[1.0.0]: https://github.com/0utLawzz/Brandex-MailMerge/releases/tag/v1.0.0
