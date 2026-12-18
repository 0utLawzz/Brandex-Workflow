import { getSupabaseClient, getSupabaseCredentials } from '@/lib/supabase';
import { decodeInlineAssetDataUrl, safeAssetHref } from '@/lib/asset-url';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return new Response('Cross-site proof request rejected.', { status: 403, headers });
  }

  const params = new URL(request.url).searchParams;
  const id = Number(params.get('recordId'));
  const kind = params.get('kind');
  if (!Number.isSafeInteger(id) || id < 1 || (kind !== 'dispatch' && kind !== 'receipt')) {
    return new Response('Invalid proof request.', { status: 400, headers });
  }
  if (!getSupabaseCredentials().isConfigured) {
    return new Response('Database unavailable.', { status: 503, headers });
  }

  try {
    const client = getSupabaseClient();
    let assetUrl = '';
    let assetName = kind === 'dispatch' ? `dispatch-proof-${id}` : `delivery-receipt-${id}`;

    if (kind === 'receipt') {
      const { data, error } = await client
        .from('trademark_records')
        .select('receipt_image')
        .eq('id', id)
        .maybeSingle();
      if (error || !data?.receipt_image) return new Response('Delivery receipt unavailable.', { status: 404, headers });
      assetUrl = String(data.receipt_image);
    } else {
      const { data: rec, error: recError } = await client
        .from('trademark_records')
        .select('dispatch_document_id')
        .eq('id', id)
        .maybeSingle();
      if (recError || !rec?.dispatch_document_id) return new Response('Dispatch proof unavailable.', { status: 404, headers });
      const { data: doc, error: docError } = await client
        .from('trademark_documents')
        .select('file_name, file_url')
        .eq('id', rec.dispatch_document_id)
        .eq('record_id', id)
        .maybeSingle();
      if (docError || !doc?.file_url) return new Response('Dispatch proof unavailable.', { status: 404, headers });
      assetUrl = String(doc.file_url);
      if (doc.file_name) assetName = String(doc.file_name).replace(/[^A-Za-z0-9._-]/g, '_');
    }

    const inline = decodeInlineAssetDataUrl(assetUrl);
    if (inline) {
      const body = new ArrayBuffer(inline.bytes.length);
      new Uint8Array(body).set(inline.bytes);
      return new Response(body, {
        headers: {
          ...headers,
          'Content-Type': inline.mimeType,
          'Content-Length': String(inline.bytes.length),
          'Content-Disposition': `inline; filename="${assetName}"`,
        },
      });
    }

    const externalHref = safeAssetHref(assetUrl);
    if (externalHref.startsWith('https://')) {
      return Response.redirect(externalHref, 302);
    }

    return new Response('Proof unavailable.', { status: 404, headers });
  } catch {
    return new Response('Proof could not be loaded.', { status: 502, headers });
  }
}
