# Brandex Workflow — Vercel, Supabase & Google Apps Script Setup Guide

Follow this step-by-step guide to deploy **Brandex Workflow** cleanly on Vercel (Production & Preview) and connect Supabase + Google Apps Script.

---

## 1. Fix `"Invalid API key"` on Vercel

If Vercel shows:
`Supabase records could not be loaded: Invalid API key`

Check these 5 items in **Vercel Dashboard → Project → Settings → Environment Variables**:

1. **`NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must come from the SAME Supabase project.**
   - If you use **Preview** (a test Supabase project) and **Production** (your live Supabase project), make sure **both** `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in that environment belong to the same project.
   - If `NEXT_PUBLIC_SUPABASE_URL` is missing, the app falls back to the default production URL (`pjthtvkzuthxwpvcdqxy.supabase.co`) — which fails with `Invalid API key` if your `SUPABASE_SERVICE_ROLE_KEY` belongs to a different Supabase project.
2. **Use the `service_role` key, NOT `anon` / `sb_publishable_` / database password / `sbp_` token.**
   - In Supabase Dashboard → **Project Settings** → **API Keys** (or **Legacy anon, service_role API keys**), copy the **`service_role`** secret key (or server secret key).
3. **Use the API URL, NOT the dashboard URL.**
   - Correct: `https://YOUR_PROJECT_REF.supabase.co`
   - Wrong: `https://supabase.com/dashboard/project/...`
4. **No quotes or spaces.**
   - Paste raw values into Vercel without surrounding `"..."` or trailing spaces/newlines.
5. **Redeploy after changing any Environment Variable.**
   - Vercel does not apply updated env vars to an already-built deployment until you trigger **Deployments → Redeploy**.

---

## 2. Vercel Environment Variables List

### A. Required for Production (and Preview)

| Variable Name | Scope | Value / Where to Find It |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Production / Preview | Supabase → Project Settings → API → **Project URL** (`https://<ref>.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Production / Preview | Supabase → Project Settings → API → **`service_role` key** (Server-only, never expose publicly) |
| `APP_ACCESS_USER` | Production / Preview | Your staff login username |
| `APP_ACCESS_PASSWORD` | Production / Preview | Your staff login password (also signs session cookies) |
| `VERCEL_AUTH_RATE_LIMIT_ID` | Production / Preview | Exact Rate Limit ID from Vercel Firewall (e.g. `brandex-auth-attempts`) |
| `NEXT_APPS_SCRIPT_URL` | Production | Production Google Apps Script Web App URL (`https://script.google.com/macros/s/.../exec`) |
| `APPS_SCRIPT_RECORDS_TOKEN` | Production / Preview | Secret token you generate — must match `RECORDS_ACCESS_TOKEN` in Apps Script Properties |

> **Important:** Do **NOT** use `NEXT_SUPABASE_ANON_KEY`. That variable name is not used by the application.
> `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_ANON_KEY` are optional (all database queries run server-side through `SUPABASE_SERVICE_ROLE_KEY`).

### B. Required ONLY for Vercel Preview (Isolation Guard)

Preview deployments block database writes and document generation unless these isolation variables point to a **separate non-production** Supabase & Apps Script project:

| Variable Name | Scope | Value |
|---|---|---|
| `PREVIEW_WRITE_PROJECT_REF` | Preview | Test Supabase `<project-ref>` matching Preview's `NEXT_PUBLIC_SUPABASE_URL` |
| `PREVIEW_APPS_SCRIPT_URL` | Preview | Test/QA Apps Script Web App URL (`https://script.google.com/macros/s/.../exec`) |
| `PRODUCTION_APPS_SCRIPT_URL` | Preview | Production Apps Script Web App URL (confirms Preview target differs from Production) |
| `PRODUCTION_PROJECT_REF` | Preview *(Optional)* | Production Supabase `<project-ref>` (defaults to `pjthtvkzuthxwpvcdqxy` if omitted) |

### C. Optional — Only if Using Google Drive Folder Picker

| Variable Name | Scope | Value |
|---|---|---|
| `NEXT_PUBLIC_GOOGLE_PICKER_API_KEY` | Production / Preview | Google Cloud API key restricted to Google Picker API |
| `NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID` | Production / Preview | Web OAuth Client ID (add your `https://*.vercel.app` domain to Authorized JS Origins) |
| `NEXT_PUBLIC_GOOGLE_PROJECT_NUMBER` | Production / Preview | Numeric Google Cloud Project Number |

---

## 3. Configure Vercel Firewall (Fixes `"Authentication is temporarily unavailable."`)

Because `APP_ACCESS_USER` / `APP_ACCESS_PASSWORD` protect all routes on Vercel using distributed rate limiting:

1. Open **Vercel Dashboard → Your Project → Firewall → Configure**.
2. Click **+ New Rule**.
3. Set condition to **`@vercel/firewall` SDK Rate Limit** (or add a Rate Limit ID matching `VERCEL_AUTH_RATE_LIMIT_ID`, e.g. `brandex-auth-attempts`).
4. Set:
   - Window: **10 minutes** (fixed window)
   - Limit: **10 requests** per IP
   - Action: **Too Many Requests (429)**
5. **Save** and **Publish** the Firewall rule.
6. Verify `VERCEL_AUTH_RATE_LIMIT_ID=brandex-auth-attempts` is set in Vercel Environment Variables and **Redeploy**.

---

## 4. Supabase Database Setup

- **For a brand-new / empty Supabase project:**
  1. Open Supabase → **SQL Editor**.
  2. Run `supabase_schema.sql` first, OR run the ordered SQL files in `supabase/migrations/` in filename order.
  3. Wait ~10 seconds (or run `NOTIFY pgrst, 'reload schema';`) so PostgREST refreshes its schema cache.
- **For an existing database with live records:**
  - Never run `supabase_schema.sql` over existing data (it is for clean installs). Apply only additive migrations from `supabase/migrations/` after review and backup (see `DEPLOY-GUIDE.md`).

---

## 5. Google Apps Script Setup (`Code.gs` + `appsscript.json`)

1. Open [script.google.com](https://script.google.com) and open your Brandex Apps Script project.
2. In **Project Settings (gear icon)**:
   - Check **"Show 'appsscript.json' manifest file in editor"**.
   - Scroll to **Script Properties → Add script property**:
     - Property: `RECORDS_ACCESS_TOKEN`
     - Value: *(exact same secret string as `APPS_SCRIPT_RECORDS_TOKEN` in Vercel)*
3. In **Editor (`<>`)**:
   - Paste the latest contents of `Code.gs` into `Code.gs` (verify `MAIN_FOLDER_ID`, `TM1_TEMPLATE_ID`, and `TM48_TEMPLATE_ID` at lines 149–151 match your Drive folder & Google Doc templates).
   - Paste the latest contents of `appsscript.json` into `appsscript.json`.
   - Save (`Ctrl+S`).
4. In the top toolbar dropdown, select **`authorizeScript`** and click **Run** → accept permissions (*Review permissions → Advanced → Allow*).
5. Deploy the updated script:
   - Click **Deploy → Manage deployments → Edit (pencil icon)**.
   - Set **Version: New version**.
   - Confirm **Execute as: Me** and **Who has access: Anyone**.
   - Click **Deploy** and copy the Web App `/exec` URL into `NEXT_APPS_SCRIPT_URL` (Production) or `PREVIEW_APPS_SCRIPT_URL` (Preview) in Vercel.

---

## 6. Final Vercel Deployment Checklist

1. Push your verified changes to GitHub (`main` for Production, or feature branch for Preview).
2. Confirm Vercel Build & Output settings use **Next.js** defaults (`npm run build`, Node `22.x`).
3. Confirm all required Env Vars in Section 2 and the Firewall rule in Section 3 are saved.
4. Trigger **Redeploy** if you added/edited any env var after the build started.
5. Visit `/login`, sign in, and verify **Records** loads cleanly without `Invalid API key` or `Authentication is temporarily unavailable`.
