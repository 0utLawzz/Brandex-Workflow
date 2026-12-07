import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_PRODUCTION_PROJECT_REF } from './preview-isolation.ts';

// Default Supabase project endpoints for Brandex Law Associates
const DEFAULT_SUPABASE_URL = `https://${DEFAULT_PRODUCTION_PROJECT_REF}.supabase.co`;
const PLACEHOLDER_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inpia2dlcmJkbmptY3RxcW5vcW5kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDEyMzg4MDB9.placeholder';

export function cleanSupabaseEnvValue(value: string | undefined): string {
  if (!value) return '';
  let cleaned = value.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const json = typeof Buffer !== 'undefined'
      ? Buffer.from(padded, 'base64').toString('utf8')
      : atob(padded);
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

export function validateSupabaseServerConfig(
  rawUrl: string,
  url: string,
  key: string,
): string | undefined {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return 'NEXT_PUBLIC_SUPABASE_URL is not a valid URL. Use your Project URL from Supabase Settings -> API (https://<project-ref>.supabase.co).';
  }

  if (parsedUrl.hostname === 'supabase.com' || parsedUrl.hostname === 'app.supabase.com') {
    return 'NEXT_PUBLIC_SUPABASE_URL points to the Supabase Dashboard instead of your API endpoint. Use https://<project-ref>.supabase.co.';
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.hostname !== 'localhost' && parsedUrl.hostname !== '127.0.0.1') {
    return 'NEXT_PUBLIC_SUPABASE_URL must use https:// (https://<project-ref>.supabase.co).';
  }

  if (!key || key === PLACEHOLDER_KEY) return undefined;

  if (/\s/.test(key)) {
    return 'SUPABASE_SERVICE_ROLE_KEY contains spaces or line breaks. Re-paste the single-line key in Vercel without extra whitespace.';
  }
  if (key.startsWith('sb_publishable_')) {
    return 'SUPABASE_SERVICE_ROLE_KEY is set to a Supabase publishable key. Use the secret service_role key from Supabase Settings -> API.';
  }
  if (key.startsWith('sbp_')) {
    return 'SUPABASE_SERVICE_ROLE_KEY is set to a Supabase Personal Access Token (sbp_...). Use the project service_role key from Supabase Settings -> API.';
  }

  const jwtPayload = decodeJwtPayload(key);
  if (jwtPayload) {
    if (jwtPayload.role === 'anon') {
      return 'SUPABASE_SERVICE_ROLE_KEY is set to the public anon key. Replace it with the service_role key from Supabase Settings -> API.';
    }
    const jwtRef = typeof jwtPayload.ref === 'string' ? jwtPayload.ref.trim() : '';
    const urlRef = parsedUrl.hostname.endsWith('.supabase.co')
      ? parsedUrl.hostname.slice(0, -'.supabase.co'.length)
      : '';
    if (jwtRef && urlRef && jwtRef !== urlRef) {
      if (!rawUrl) {
        return 'NEXT_PUBLIC_SUPABASE_URL is missing in Vercel, so the server defaulted to the production URL while SUPABASE_SERVICE_ROLE_KEY belongs to a different Supabase project. Set NEXT_PUBLIC_SUPABASE_URL in Vercel and redeploy.';
      }
      return 'NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY belong to different Supabase projects. Verify both come from the same Supabase project in Vercel and redeploy.';
    }
  }

  return undefined;
}

export function formatSupabaseConnectionError(message: string): string {
  const clean = String(message || '').trim();
  if (/invalid api key/i.test(clean)) {
    return 'Invalid API key — verify NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel belong to the same Supabase project (Project Settings -> API), have no extra quotes or spaces, and redeploy.';
  }
  return clean;
}

export function getSupabaseCredentials(): { url: string; key: string; isConfigured: boolean; configError?: string } {
  // Supabase endpoints and keys must come from deployment configuration.
  // Do not accept browser localStorage overrides: any staff member could
  // redirect the client to an attacker-controlled project or key.
  const rawUrl = cleanSupabaseEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const url = (rawUrl || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  // The privileged key is server-only. Browser components use the protected
  // /api/database routes and never receive either database credential.
  const isServer = typeof window === 'undefined';
  const rawKey = isServer ? cleanSupabaseEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY) : '';
  const key = rawKey || PLACEHOLDER_KEY;
  const configError = isServer ? validateSupabaseServerConfig(rawUrl, url, key) : undefined;

  const isConfigured = Boolean(
    url &&
    !url.includes('placeholder') &&
    key &&
    !key.includes('placeholder') &&
    !configError
  );

  return { url, key, isConfigured, ...(configError ? { configError } : {}) };
}

let cachedClient: SupabaseClient | null = null;
let lastUrl = '';
let lastKey = '';

export function getSupabaseClient(): SupabaseClient {
  const { url, key } = getSupabaseCredentials();

  if (cachedClient && url === lastUrl && key === lastKey) {
    return cachedClient;
  }

  lastUrl = url;
  lastKey = key;

  cachedClient = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });

  return cachedClient;
}

export const supabase = getSupabaseClient();
