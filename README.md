# Brandex Workflow — Legal CMS & Trademark Management System

[![Next.js](https://img.shields.io/badge/Next.js-15.2-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue?style=for-the-badge&logo=typescript)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Cloud%20Database-3ECF8E?style=for-the-badge&logo=supabase)](https://supabase.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38B2AC?style=for-the-badge&logo=tailwind-css)](https://tailwindcss.com/)

A Legal Practice CMS designed for **Brandex Law Associates** to manage trademark registrations, case records, courier dispatch proofs, client ledgers, and automated IPO Form TM-1 / TM-48 document generation.

---

## Key Features

### 1. Supabase-Canonical Cloud Persistence
- **Single Source of Truth:** All operational records (`trademark_records`, `trademark_history`, `trademark_documents`, `clients`) are stored in **Supabase PostgreSQL** and accessed strictly through authenticated server-side Next.js API routes (`/api/database`, `/api/records`) using `SUPABASE_SERVICE_ROLE_KEY`.
- **Google Drive Document Output:** Google Apps Script (`Code.gs`) is used exclusively for generating and storing TM-1 / TM-48 Word/Docs files and attachments in Google Drive.

### 2. Dispatch Tracking & Proof of Sending
- **Courier Booking & Airway Bill Uploads:** Attach dispatch booking receipts, consignment notes (TCS, Leopards Courier, Pakistan Post, DHL), and airway bills as **images (PNG, JPEG, WEBP, GIF)** or **PDF documents** (up to 10 MB).
- **Proof Viewer Modal:** Safe inspector for reviewing validated image receipts and embedded PDFs with one-click **Download File** support.
- **Workflow Pipeline:**
  `PENDING / IN REVIEW` -> `APPROVED / REJECTED` -> `DISPATCHED (with Proof)` -> `DELIVERED`

### 3. CSV Import & Export (PapaParse)
- **Zero-Crash CSV Engine:** Powered by `PapaParse` to safely parse quoted commas, empty columns, multiline notes, and BOM headers.
- **Fuzzy Header Matching:** Maps common column variants (`Mark Name` / `Folder` / `Case Name`, `Applicant`, `TM No`, `Class`, `Tracking ID`, plus `Client Code`, `Series`, `Case No`).
- **Sample Demo Templates:** Ready-to-use templates in `public/sample_brandex_records.csv` and `public/sample_brandex_clients.csv`.

### 4. Client Profiles & Ledger Directory
- Manage client codes, applicant names, father names, trading entities, CNICs, addresses, and assigned law consultants (`/clients`).
- Selecting a saved client on the Trademark Application form auto-fills applicant details and assigns the matching law consultant.

### 5. Document MailMerge & Generation
- Authenticated server proxy (`/api/applications` & bulk action in `/api/database`) sends validated case payloads to Google Apps Script (`Code.gs`) to create/reuse Form TM-1 and TM-48 Google Docs in Google Drive and record their links in Supabase.

### 6. Authentication & Security
- In-app login portal (`/login`) issuing HMAC-SHA256 signed `HttpOnly; Secure; SameSite=None; Partitioned` cookies (`brandex_auth`) compatible with iframe previews and HTTPS deployments, plus HTTP Basic Auth fallback for API clients.
- All database, auth, and Apps Script secrets remain strictly server-side (`process.env`).
- Same-origin verification protects cookie-authenticated mutation routes (`POST /api/database`, `POST /api/applications`).

---

## Project Structure

```
├── app/
│   ├── api/
│   │   ├── applications/route.ts       # Validated TM-1/TM-48 Apps Script proxy
│   │   ├── auth/                       # In-app HMAC cookie login & logout API
│   │   ├── database/route.ts           # Server-only Supabase CRUD & bulk actions
│   │   └── records/route.ts            # Server-only records read endpoint
│   ├── clients/page.tsx                # Client Ledger & Directory
│   ├── components/
│   │   ├── Navbar.tsx                  # Header Navigation
│   │   ├── Footer.tsx                  # Neobrutalist Footer
│   │   └── DataBackupModal.tsx         # Full JSON backup & restore modal
│   ├── login/page.tsx                  # Staff Login Portal
│   ├── records/page.tsx                # Case Records, Workflow & Proof Viewer
│   ├── trademark-application/page.tsx  # TM Application & Document Generator
│   ├── layout.tsx                      # Metadata, OpenGraph & Favicon config
│   └── globals.css                     # Tailwind CSS v4 Neobrutalist styling
├── lib/
│   ├── apps-script-proxy.ts            # Server-only Apps Script fetch proxy
│   ├── apps-script-response.ts         # Apps Script error classification
│   ├── auth-session.ts                 # WebCrypto HMAC session signing/verify
│   ├── case-fields.ts                  # Canonical case field & note mappers
│   ├── data.ts                         # Nice classes, consultants & constants
│   ├── generation-retry.ts             # Safe existing-case retry helpers
│   ├── standalone-db.ts                # Types, CSV engine & JSON backup helpers
│   ├── supabase-db.ts                  # Supabase CRUD client/server bridge
│   └── supabase.ts                     # Server-only Supabase admin client
├── public/
│   ├── assets/                         # Brandex logos, favicons & social image
│   ├── sample_brandex_records.csv      # Sample case CSV
│   ├── sample_brandex_clients.csv      # Sample client CSV
│   ├── site.webmanifest                # Web App Manifest
│   └── favicon.ico                     # Site favicon
├── tests/                              # Node.js built-in test runner suite
├── Code.gs                             # Google Apps Script Drive MailMerge
├── supabase_schema.sql                 # Supabase schema (RLS enabled, no public policies)
└── package.json                        # Next.js 15, React 19, PapaParse, Supabase
```

---

## Getting Started Locally

### Prerequisites
- Node.js `20.x` or `22.x`
- npm

### 1. Installation
```bash
git clone https://github.com/0utLawzz/Brandex-Workflow.git
cd Brandex-Workflow
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

Fill in your configuration:
```env
# Access Authentication (Required in Production)
APP_ACCESS_USER=admin
APP_ACCESS_PASSWORD=your-secure-password

# Google Apps Script (Document Generation)
APPS_SCRIPT_RECORDS_TOKEN=your-token
NEXT_PUBLIC_APPS_SCRIPT_URL=https://script.google.com/macros/s/.../exec

# Supabase Cloud (Server-Only Database Access)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

### 3. Run Development Server & Checks
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

Run verification checks:
```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

---

## Troubleshooting

- **Login loops in embedded previews or custom domains:** Ensure `APP_ACCESS_USER` and `APP_ACCESS_PASSWORD` are set, and access the app over `https://` in production so `HttpOnly; Secure; SameSite=None; Partitioned` session cookies are accepted inside iframes.
- **"Supabase server access is not configured" (`503`):** Verify both `NEXT_PUBLIC_SUPABASE_URL` and server-only `SUPABASE_SERVICE_ROLE_KEY` are set in `.env.local` or Vercel Environment Variables (do not expose `SUPABASE_SERVICE_ROLE_KEY` with a `NEXT_PUBLIC_` prefix).
- **Document generation returns authentication/permission error:** Confirm `APPS_SCRIPT_RECORDS_TOKEN` in Vercel/Node matches Apps Script Script Property `RECORDS_ACCESS_TOKEN`, and that the deployed Apps Script version has Google Docs/Drive scopes authorized.
- **Upload rejected (`413` or file type error):** Dispatch proofs and delivery receipts support PNG, JPEG, WEBP, GIF, and PDF files up to 10 MB per file.

---

## Deploy to Vercel

1. Push your repository to **GitHub**.
2. Go to [Vercel Dashboard](https://vercel.com/dashboard) and click **Add New > Project**, importing `Brandex-Workflow`.
3. Under **Environment Variables**, set:
   - `APP_ACCESS_USER`
   - `APP_ACCESS_PASSWORD`
   - `APPS_SCRIPT_RECORDS_TOKEN`
   - `NEXT_PUBLIC_APPS_SCRIPT_URL`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. Click **Deploy**.

---

## License

Copyright © 2026 Brandex Law Associates. See [`LICENSE`](./LICENSE) for details.
