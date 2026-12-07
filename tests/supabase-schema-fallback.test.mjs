import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractMissingSchemaColumn,
  isMissingSchemaFunction,
  isMissingSchemaRelationship,
  isMissingSchemaTable,
  runWithMissingColumnFallback,
  saveCaseDriveFolderWithFallback,
} from '../lib/supabase-schema-fallback.ts';
import { requestWithTransfer } from '../lib/api-request-client.ts';
import { DIRECT_INLINE_RESPONSE_BYTES, INLINE_RESPONSE_BYTES, validateApiOutcome } from '../lib/api-request-transfer.ts';

test('schema-cache detectors identify PostgREST and Postgres missing objects accurately', () => {
  assert.equal(isMissingSchemaFunction({ message: 'Could not find the function public.get_case_record_summaries(p_before_id, p_page_size) in the schema cache' }, 'get_case_record_summaries'), true);
  assert.equal(isMissingSchemaFunction({ message: 'Could not find the function public.start_application_request(p_id) in the schema cache' }, 'get_case_record_summaries'), false);
  assert.equal(isMissingSchemaFunction({ code: 'PGRST202', message: 'Not found' }), true);
  assert.equal(isMissingSchemaRelationship({ message: "Could not find a relationship between 'trademark_records' and 'trademark_documents' in the schema cache" }), true);
  assert.equal(isMissingSchemaRelationship({ message: 'violates fk_case_dispatch_document constraint' }), true);
  assert.equal(isMissingSchemaTable({ message: "Could not find the table 'public.workspace_settings' in the schema cache" }, 'workspace_settings'), true);
  assert.equal(isMissingSchemaTable({ message: "Could not find the table 'public.workspace_settings' in the schema cache" }, 'case_series'), false);
  assert.equal(extractMissingSchemaColumn({ message: "Could not find the 'filing_date' column of 'trademark_records' in the schema cache" }, 'trademark_records'), 'filing_date');
  assert.equal(extractMissingSchemaColumn({ message: "Could not find the 'email' column of 'clients' in the schema cache" }, 'trademark_records'), null);
});

test('runWithMissingColumnFallback strips un-migrated columns and preserves remaining payload', async () => {
  const attempts = [];
  const result = await runWithMissingColumnFallback(
    { name: 'ALI', email: 'ali@example.com', drive_folder_id: 'folder123456789' },
    async row => {
      attempts.push({ ...row });
      if ('email' in row) return { data: null, error: { message: "Could not find the 'email' column of 'clients' in the schema cache" } };
      if ('drive_folder_id' in row) return { data: null, error: { message: "Could not find the 'drive_folder_id' column of 'clients' in the schema cache" } };
      return { data: { id: 1, ...row }, error: null };
    },
    'clients'
  );
  assert.equal(result.error, null);
  assert.deepEqual(result.strippedColumns, ['email', 'drive_folder_id']);
  assert.deepEqual(result.data, { id: 1, name: 'ALI' });
  assert.equal(attempts.length, 3);
});

test('saveCaseDriveFolderWithFallback falls back gracefully when RPC and folder columns are absent', async () => {
  const calls = [];
  const fakeClient = {
    rpc: async (name) => {
      calls.push(['rpc', name]);
      return { error: { message: 'Could not find the function public.save_case_drive_folder(p_id, p_drive_folder_id) in the schema cache' } };
    },
    from: (table) => ({
      select: (cols) => ({
        eq: (_col, _val) => ({
          maybeSingle: async () => {
            calls.push(['select', table, cols]);
            if (cols.includes('drive_folder_id')) {
              return { data: null, error: { message: "Could not find the 'drive_folder_id' column of 'trademark_records' in the schema cache" } };
            }
            return { data: { id: 12 }, error: null };
          },
        }),
      }),
      update: (patch) => ({
        eq: () => ({
          select: () => ({
            maybeSingle: async () => {
              calls.push(['update', table, Object.keys(patch)]);
              if ('generated_drive_folder_id' in patch) {
                return { data: null, error: { message: "Could not find the 'generated_drive_folder_id' column of 'trademark_records' in the schema cache" } };
              }
              return { data: { id: 12 }, error: null };
            },
          }),
        }),
      }),
    }),
  };

  const result = await saveCaseDriveFolderWithFallback(fakeClient, 12, '1AbCdEfGhIjKlMnOpQrStUvWx');
  assert.deepEqual(result, { error: null });
  assert.ok(calls.some(entry => entry[0] === 'rpc' && entry[1] === 'save_case_drive_folder'));
});

test('requestWithTransfer falls back to direct route up to 4 MB when transfer schema is unavailable', async () => {
  const previous = globalThis.fetch;
  const seenUrls = [];
  globalThis.fetch = async (url, options) => {
    seenUrls.push(String(url));
    if (url === '/api/request-transfer') {
      assert.equal(JSON.parse(options.body).operation, 'start');
      return Response.json({ ok: false, code: 'TRANSFER_SCHEMA_UNAVAILABLE', error: 'Not installed' }, { status: 409 });
    }
    assert.equal(url, '/api/database');
    return Response.json({ ok: true, result: { id: 99 } }, { status: 200 });
  };
  try {
    const response = await requestWithTransfer('/api/database', { operation: 'addRecord', record: { notes: 'x'.repeat(300000) } });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).result.id, 99);
    assert.deepEqual(seenUrls, ['/api/request-transfer', '/api/database']);
  } finally {
    globalThis.fetch = previous;
  }
});

test('validateApiOutcome allows directFallback payloads up to 4 MB while keeping strict 512 KB limit otherwise', () => {
  const over512Kb = 'x'.repeat(INLINE_RESPONSE_BYTES + 1024);
  assert.throws(() => validateApiOutcome({ status: 200, text: over512Kb }), /not captured/);
  assert.equal(validateApiOutcome({ status: 200, text: over512Kb, directFallback: true }).status, 200);
  const over4Mb = 'x'.repeat(DIRECT_INLINE_RESPONSE_BYTES + 1024);
  assert.throws(() => validateApiOutcome({ status: 200, text: over4Mb, directFallback: true }), /not captured/);
});

test('Supabase credential sanitizer strips quotes/whitespace and detects wrong key types or project mismatches', async () => {
  const {
    cleanSupabaseEnvValue,
    formatSupabaseConnectionError,
    validateSupabaseServerConfig,
  } = await import('../lib/supabase.ts');

  const makeJwt = (payload) => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${header}.${body}.signature`;
  };

  assert.equal(cleanSupabaseEnvValue('  "https://projabc.supabase.co" \n'), 'https://projabc.supabase.co');
  assert.equal(cleanSupabaseEnvValue(" 'secret-token' "), 'secret-token');

  const validServiceKey = makeJwt({ iss: 'supabase', ref: 'projabc', role: 'service_role' });
  assert.equal(validateSupabaseServerConfig('https://projabc.supabase.co', 'https://projabc.supabase.co', validServiceKey), undefined);

  const anonKey = makeJwt({ iss: 'supabase', ref: 'projabc', role: 'anon' });
  assert.match(validateSupabaseServerConfig('https://projabc.supabase.co', 'https://projabc.supabase.co', anonKey), /anon key/i);

  const otherProjectKey = makeJwt({ iss: 'supabase', ref: 'otherproj', role: 'service_role' });
  assert.match(validateSupabaseServerConfig('https://projabc.supabase.co', 'https://projabc.supabase.co', otherProjectKey), /different Supabase projects/i);
  assert.match(validateSupabaseServerConfig('', 'https://pjthtvkzuthxwpvcdqxy.supabase.co', otherProjectKey), /NEXT_PUBLIC_SUPABASE_URL is missing/i);

  assert.match(validateSupabaseServerConfig('https://projabc.supabase.co', 'https://projabc.supabase.co', 'sb_publishable_123'), /publishable key/i);
  assert.match(validateSupabaseServerConfig('https://projabc.supabase.co', 'https://projabc.supabase.co', 'sbp_12345'), /Personal Access Token/i);
  assert.match(formatSupabaseConnectionError('Invalid API key'), /same Supabase project/i);
});

