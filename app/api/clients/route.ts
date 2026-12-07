import { getSupabaseCredentials } from '@/lib/supabase';
import { supabaseDB } from '@/lib/supabase-db';
import { instrumentApiResponse } from '@/lib/api-timing';

export const dynamic = 'force-dynamic';

async function getClientsResponse() {
  const { isConfigured, configError } = getSupabaseCredentials();
  if (configError) {
    return Response.json({ ok: false, error: configError }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  if (!isConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return Response.json({ ok: false, error: 'Supabase server access is not configured.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const result = await supabaseDB.getClients();
    if (result.error) throw new Error(result.error);
    return Response.json({ ok: true, clients: result.clients, source: result.source }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('[API clients] Supabase query failed:', error);
    return Response.json({ ok: false, error: 'Client profiles could not be loaded from Supabase.' }, {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}

export async function GET() {
  const startedAt = performance.now();
  return instrumentApiResponse(await getClientsResponse(), '/api/clients', startedAt);
}
