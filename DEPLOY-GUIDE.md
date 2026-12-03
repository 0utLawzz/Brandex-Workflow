# BRANDEX WORKFLOW — Vercel & Production Deployment Guide

## 1. Architecture Overview

Brandex Workflow is a Legal Practice CMS for Brandex Law Associates built on Next.js 15 (App Router).

### Persistence & Document Generation Tiers
1. **Primary Cloud Database (Supabase PostgreSQL via Server API):**
   - Tables: `trademark_records`, `trademark_history`, `trademark_documents`, `clients`.
   - All reads and mutations pass through authenticated Next.js routes (`/api/database`, `/api/records`) using `SUPABASE_SERVICE_ROLE_KEY` strictly on the server.
2. **CSV & JSON Portable Backups:**
   - Implemented via `lib/standalone-db.ts` (`PapaParse` CSV import/export and JSON backup/restore).
3. **Document MailMerge Backend (Drive Only):**
   - Google Apps Script (`Code.gs`) generates official Form TM-1 and TM-48 Google Docs and stores uploaded assets directly in Google Drive.

---

## 2. Deploying to Vercel (Step-by-Step)

### Option A: Deploy via GitHub Integration (Recommended)

1. **Commit and Push Code to GitHub:**
   ```bash
   git add .
   git commit -m "chore: production readiness audit and cleanup"
   git push origin main
   ```

2. **Import into Vercel:**
   - Go to [vercel.com](https://vercel.com) and log in.
   - Click **Add New...** -> **Project**.
   - Select your GitHub repository (`0utLawzz/Brandex-Workflow`).

3. **Configure Project Settings in Vercel:**
   - **Framework Preset:** `Next.js` (Automatically detected).
   - **Root Directory:** `./`
   - **Build Command:** `npm run build`
   - **Output Directory:** `.next`
   - **Node.js Version:** `20.x` or `22.x`

4. **Add Environment Variables:**
   Under **Project Settings -> Environment Variables**, add the following key-value pairs (keep secrets server-only):

   | Key | Scope | Description | Example |
   | --- | --- | --- | --- |
   | `APP_ACCESS_USER` | Server only | Staff login username | `admin` |
   | `APP_ACCESS_PASSWORD` | Server only | Staff login password | `YourStrongPassword` |
   | `NEXT_PUBLIC_SUPABASE_URL` | Public URL | Your Supabase project URL | `https://your-project.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | Server only | Supabase Service Role key (never `NEXT_PUBLIC_`) | `eyJhbGciOi...` |
   | `APPS_SCRIPT_RECORDS_TOKEN` | Server only | Secret token matching Script Property `RECORDS_ACCESS_TOKEN` | `your-secret-token` |
   | `NEXT_PUBLIC_APPS_SCRIPT_URL` | Web App URL | Google Apps Script Web App `/exec` URL | `https://script.google.com/macros/s/.../exec` |

5. **Deploy:**
   - Click **Deploy**. Vercel will install dependencies, build the Next.js production bundle, and publish the app over HTTPS.

---

### Option B: Deploy via Vercel CLI

1. Install Vercel CLI globally:
   ```bash
   npm i -g vercel
   ```
2. Log in and link/deploy from project directory:
   ```bash
   vercel
   ```
3. Deploy to production:
   ```bash
   vercel --prod
   ```

---

## 3. Database Schema Setup in Supabase

1. Open your [Supabase Dashboard](https://supabase.com/dashboard).
2. Select your project -> Navigate to **SQL Editor**.
3. Open `supabase_schema.sql` from this repository, copy its contents, paste them into the SQL Editor, and click **Run**.
4. The script configures:
   - `trademark_records` (including `dispatched_image`, `dispatched_doc_name`, `dispatched_doc_type`, `receipt_image`)
   - `trademark_history` (audit logs of stage transitions)
   - `trademark_documents` (Drive URLs, file attachments, receipts)
   - `clients` (client ledger profiles)
   - Row Level Security (RLS) **enabled on all 4 tables with permissive public policies dropped**, ensuring direct unauthenticated anon/public Supabase API access is blocked while `/api/database` and `/api/records` operate securely via `SUPABASE_SERVICE_ROLE_KEY`.

---

## 4. Google Apps Script Configuration (`Code.gs`)

1. Open your bound Google Apps Script project (`script.google.com`).
2. Ensure `Code.gs` and `appsscript.json` match the latest files in this repository.
3. Under **Project Settings** -> **Script Properties**, add:
   - Property: `RECORDS_ACCESS_TOKEN`
   - Value: The exact same secret value as your `APPS_SCRIPT_RECORDS_TOKEN`.
4. Run `authorizeScript()` once in the Apps Script editor if Google Drive/Docs permissions have not yet been granted.
5. Click **Deploy** -> **Manage deployments** -> Edit active Web App deployment -> **New version**:
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Verify the Web App `/exec` URL matches `NEXT_PUBLIC_APPS_SCRIPT_URL`.

---

## 5. Troubleshooting

- **`401 Authentication required` on API routes:** Confirm the user signed in at `/login` (which issues an HMAC-signed `brandex_auth` cookie) or sent valid HTTP Basic Auth credentials.
- **`503 Application access is not configured`:** Production requires both `APP_ACCESS_USER` and `APP_ACCESS_PASSWORD` to be defined.
- **`503 Supabase server access is not configured`:** Add `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in Vercel Environment Variables and redeploy.
- **Proof/receipt upload fails:** Files must be PNG, JPEG, WEBP, GIF, or PDF and at most 10 MB.

---

## 6. Security Checklist

- [x] All database reads/writes execute strictly on the server via `SUPABASE_SERVICE_ROLE_KEY`.
- [x] Supabase RLS is enabled on all 4 tables with no permissive public policies.
- [x] Passwords and API tokens are kept in server-only `process.env` variables.
- [x] Protected pages and API routes require authentication via `middleware.ts`.
- [x] Same-origin verification protects cookie-authenticated mutation routes (`POST /api/database`, `POST /api/applications`).
- [x] Uploaded proof receipts and delivery photos are validated by MIME type, URL scheme, and 10 MB size limits.
