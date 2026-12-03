# Security Policy

## Scope

This application handles confidential trademark client names, CNICs, addresses, case details, courier receipts, and unfiled logo artwork.

## Reporting a Vulnerability

Please report security issues privately to the repository owner rather than opening a public issue. Include what you found, why it is a security issue, steps to reproduce it, and any suggested fix.

## Implemented Security Controls

- **Server-Side Database Access**: All operational case, client, history, and document-reference reads and writes execute strictly inside server-side Next.js API routes (`/api/database`, `/api/records`, `/api/applications`) using `SUPABASE_SERVICE_ROLE_KEY`. No Supabase write/admin key is exposed to client bundles.
- **Supabase Row Level Security (RLS)**: `supabase_schema.sql` enables RLS on `trademark_records`, `trademark_history`, `trademark_documents`, and `clients` and drops permissive public policies so direct unauthenticated anon API access is blocked.
- **Session & Request Authentication**: `middleware.ts` enforces authentication across protected pages and `/api/*` routes via either an HMAC-SHA256 signed `brandex_auth` session cookie (`HttpOnly; Secure; SameSite=None; Partitioned` on HTTPS for iframe compatibility) or HTTP Basic Auth, failing closed (`503`) in production if `APP_ACCESS_USER` or `APP_ACCESS_PASSWORD` is unset.
- **CSRF / Same-Origin Guard**: Cookie-authenticated `POST` routes (`/api/database`, `/api/applications`) reject missing or cross-site `Origin` headers (with proxy-aware `X-Forwarded-Host` / `X-Forwarded-Proto` comparison) returning `403`.
- **Apps Script Server Proxy**: Document generation credentials (`APPS_SCRIPT_RECORDS_TOKEN`) are attached exclusively server-side in `lib/apps-script-proxy.ts` and verified in `Code.gs` against Script Property `RECORDS_ACCESS_TOKEN`.
- **Attachment & Proof Validation**: Uploaded logos, dispatch proofs, and delivery receipts are validated for safe MIME types/schemes (PNG, JPEG, WEBP, GIF, PDF, or `https://`), payload size limits (10 MB proof uploads, 16 MB JSON body limit), and safe preview rendering in the Proof Viewer modal.
- **No Sensitive Caching**: Authenticated responses return `Cache-Control: private, no-store, max-age=0`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: same-origin`.

## Operational Recommendations

- Serve the application exclusively over HTTPS in production and use a strong `APP_ACCESS_PASSWORD`.
- Periodically rotate `APP_ACCESS_PASSWORD`, `APPS_SCRIPT_RECORDS_TOKEN` (`RECORDS_ACCESS_TOKEN`), and `SUPABASE_SERVICE_ROLE_KEY`.
- If setting up a fresh Supabase project, run the latest `supabase_schema.sql` and confirm no permissive public policies remain under `pg_policies`.
- Review Google Drive folder sharing permissions for generated TM-1 / TM-48 documents.
