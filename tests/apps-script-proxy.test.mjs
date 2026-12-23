import test from 'node:test';
import assert from 'node:assert/strict';

const { describeAppsScriptFailure, sanitizeAppsScriptDiagnostic } = await import('../lib/apps-script-response.ts');
const { proxyAppsScript } = await import('../lib/apps-script-proxy.ts');

test('reports an Apps Script token rejection without exposing the token', () => {
  assert.deepEqual(describeAppsScriptFailure('Authentication required'), {
    code: 'APPS_SCRIPT_AUTHENTICATION_FAILED',
    error: 'Apps Script rejected the backend token. Make APPS_SCRIPT_RECORDS_TOKEN and the Apps Script RECORDS_ACCESS_TOKEN property identical.',
  });
});

test('keeps the Google Docs permission remediation separate from token errors', () => {
  assert.deepEqual(describeAppsScriptFailure('Exception: permissions are not sufficient to call DocumentApp.openById'), {
    code: 'GOOGLE_DOCS_PERMISSION_REQUIRED',
    error: 'Google Docs authorization is required. Follow the permission setup instructions.',
  });
});

test('classifies a selected Drive folder permission failure without returning upstream details', () => {
  const upstream = 'The generation account needs permission to add files to the selected folder: QA Folder (drive-folder-secret-id)';
  const failure = describeAppsScriptFailure(upstream);
  assert.equal(failure.code, 'GOOGLE_DRIVE_FOLDER_PERMISSION_REQUIRED');
  assert.match(failure.error, /selected Drive folder/);
  assert.equal(JSON.stringify(failure).includes('drive-folder-secret-id'), false);
  assert.equal(JSON.stringify(failure).includes('QA Folder'), false);
});

test('classifies an invalid selected Drive folder without exposing its identifier', () => {
  const failure = describeAppsScriptFailure('Invalid Drive folder ID: private-folder-id');
  assert.equal(failure.code, 'GOOGLE_DRIVE_FOLDER_INVALID');
  assert.match(failure.error, /Select and save the QA folder again/);
  assert.equal(JSON.stringify(failure).includes('private-folder-id'), false);
});

test('classifies known AutoDrive.gs and Code.gs errors without exposing private folder details', () => {
  const cases = [
    ['Unknown action', 'APPS_SCRIPT_ACTION_UNSUPPORTED'],
    ['Client Drive root is not configured', 'CLIENT_DRIVE_ROOT_MISSING'],
    ['Client folder must be Restricted before saving documents', 'CLIENT_FOLDER_NOT_RESTRICTED'],
    ['A verified saved client and case identity is required', 'CLIENT_DRIVE_IDENTITY_INVALID'],
    ['Saved case folder does not match this exact case identity', 'CASE_FOLDER_MISMATCH'],
    ['Multiple folders match this client code; review required', 'CLIENT_FOLDER_DUPLICATE'],
    ['Saved client folder conflicts with the configured root; review required', 'CLIENT_FOLDER_ROOT_CONFLICT'],
    ['Existing N folder is a legacy case folder; review client association first', 'LEGACY_N_FOLDER_CONFLICT'],
    ['Multiple or conflicting folders share this case reference. Review before generating.', 'CASE_FOLDER_CONFLICT'],
    ['Multiple files share the name "Example.pdf". Review the folder before retrying.', 'DUPLICATE_DRIVE_NAME'],
    ['Drive destination conflicts with verified client folder', 'DRIVE_DESTINATION_CONFLICT'],
    ['The saved logo could not be read. Reattach it or explicitly remove it before generation.', 'LOGO_READ_FAILED'],
    ['Missing required case fields: class', 'MISSING_REQUIRED_FIELDS'],
  ];
  for (const [upstream, expectedCode] of cases) {
    const failure = describeAppsScriptFailure(upstream);
    assert.equal(failure.code, expectedCode);
    assert.notEqual(failure.error, 'Apps Script request failed.');
  }
  assert.deepEqual(describeAppsScriptFailure('Unexpected private failure for secret-id-123456'), {
    error: 'Apps Script request failed.',
  });
});

test('Preview diagnostics preserve the error while redacting IDs, case data and personal details', () => {
  const diagnostic = sanitizeAppsScriptDiagnostic(
    'Could not open PREVIEW QA TEST MARK at https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345 for person@example.com 12345-1234567-1 +92 300 1234567',
    ['PREVIEW QA TEST MARK'],
  );
  assert.match(diagnostic, /Could not open \[case data\] at \[url\] for \[email\] \[cnic\] \[phone\]/);
  assert.doesNotMatch(diagnostic, /PREVIEW QA TEST MARK|1AbCdEfGhIjKlMnOpQrStUvWxYz012345|person@example.com|12345-1234567-1|300 1234567/);
});

test('fails closed without the server-side Apps Script token', async () => {
  const previousToken = process.env.APPS_SCRIPT_RECORDS_TOKEN;
  const previousFetch = globalThis.fetch;
  delete process.env.APPS_SCRIPT_RECORDS_TOKEN;
  globalThis.fetch = async () => {
    throw new Error('Fetch must not run without a token');
  };

  try {
    const response = await proxyAppsScript({ action: 'generateFromForm' });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: 'Apps Script access is not configured.',
    });
  } finally {
    if (previousToken === undefined) delete process.env.APPS_SCRIPT_RECORDS_TOKEN;
    else process.env.APPS_SCRIPT_RECORDS_TOKEN = previousToken;
    globalThis.fetch = previousFetch;
  }
});

test('forwards the backend token server-side and preserves the Apps Script response', async () => {
  const previousToken = process.env.APPS_SCRIPT_RECORDS_TOKEN;
  const previousFetch = globalThis.fetch;
  const testToken = 'test-only-backend-token';
  let requestDetails;
  process.env.APPS_SCRIPT_RECORDS_TOKEN = testToken;
  globalThis.fetch = async (url, options) => {
    requestDetails = { url, options };
    return new Response(JSON.stringify({ ok: true, serialNo: 'TM/123', row: 7 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const response = await proxyAppsScript({ action: 'generateFromForm', folder: 'TEST' });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, serialNo: 'TM/123', row: 7 });
    assert.equal(requestDetails.options.method, 'POST');
    assert.equal(requestDetails.options.cache, 'no-store');
    assert.deepEqual(JSON.parse(requestDetails.options.body), {
      action: 'generateFromForm',
      folder: 'TEST',
      accessToken: testToken,
    });
    assert.equal(requestDetails.options.body.includes(testToken), true);
  } finally {
    if (previousToken === undefined) delete process.env.APPS_SCRIPT_RECORDS_TOKEN;
    else process.env.APPS_SCRIPT_RECORDS_TOKEN = previousToken;
    globalThis.fetch = previousFetch;
  }
});

test('returns an actionable error when Apps Script rejects the backend token', async () => {
  const previousToken = process.env.APPS_SCRIPT_RECORDS_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.APPS_SCRIPT_RECORDS_TOKEN = 'test-only-backend-token';
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: 'Authentication required' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

  try {
    const response = await proxyAppsScript({ action: 'generateFromForm' });
    const body = await response.json();
    assert.equal(response.status, 502);
    assert.equal(body.code, 'APPS_SCRIPT_AUTHENTICATION_FAILED');
    assert.equal(body.error, 'Apps Script rejected the backend token. Make APPS_SCRIPT_RECORDS_TOKEN and the Apps Script RECORDS_ACCESS_TOKEN property identical.');
    assert.equal(JSON.stringify(body).includes('test-only-backend-token'), false);
    assert.equal('diagnostic' in body, false);
  } finally {
    if (previousToken === undefined) delete process.env.APPS_SCRIPT_RECORDS_TOKEN;
    else process.env.APPS_SCRIPT_RECORDS_TOKEN = previousToken;
    globalThis.fetch = previousFetch;
  }
});

test('server execution URL takes precedence over public legacy configuration for isolated testing', async()=>{
  const previousFetch=globalThis.fetch;
  const previousEndpoint=process.env.NEXT_APPS_SCRIPT_URL;
  const previousToken=process.env.APPS_SCRIPT_RECORDS_TOKEN;
  process.env.NEXT_APPS_SCRIPT_URL='https://script.google.com/macros/s/test-only-isolated/exec';
  process.env.APPS_SCRIPT_RECORDS_TOKEN='test-only-token';
  globalThis.fetch=async url=>{
    assert.equal(url,process.env.NEXT_APPS_SCRIPT_URL);
    return Response.json({ok:true});
  };
  try {assert.equal((await proxyAppsScript({action:'validateDriveFolder'})).status,200);}
  finally {
    globalThis.fetch=previousFetch;
    if(previousEndpoint===undefined)delete process.env.NEXT_APPS_SCRIPT_URL;else process.env.NEXT_APPS_SCRIPT_URL=previousEndpoint;
    if(previousToken===undefined)delete process.env.APPS_SCRIPT_RECORDS_TOKEN;else process.env.APPS_SCRIPT_RECORDS_TOKEN=previousToken;
  }
});


test('Preview uses its explicitly approved Apps Script endpoint', async () => {
  const previousFetch = globalThis.fetch;
  const keys = ['VERCEL_ENV','PREVIEW_APPS_SCRIPT_URL','PRODUCTION_APPS_SCRIPT_URL','PREVIEW_WRITE_PROJECT_REF','NEXT_PUBLIC_SUPABASE_URL','NEXT_APPS_SCRIPT_URL','APPS_SCRIPT_RECORDS_TOKEN'];
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  const approvedPreview = 'https://script.google.com/macros/s/test-only-preview/exec';
  process.env.VERCEL_ENV = 'preview';
  process.env.PREVIEW_APPS_SCRIPT_URL = approvedPreview;
  process.env.PRODUCTION_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test-only-production/exec';
  process.env.PREVIEW_WRITE_PROJECT_REF = 'clviaughxebohniopzyg';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://clviaughxebohniopzyg.supabase.co';
  process.env.NEXT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/stale-preview/exec';
  process.env.APPS_SCRIPT_RECORDS_TOKEN = 'test-only-token';
  globalThis.fetch = async url => {
    assert.equal(url, approvedPreview);
    return Response.json({ ok: true });
  };
  try {
    assert.equal((await proxyAppsScript({ action: 'validateDriveFolder' })).status, 200);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('Preview returns only a sanitized Apps Script diagnostic on generation failure', async () => {
  const previousFetch = globalThis.fetch;
  const keys = ['VERCEL_ENV','PREVIEW_APPS_SCRIPT_URL','PRODUCTION_APPS_SCRIPT_URL','PREVIEW_WRITE_PROJECT_REF','NEXT_PUBLIC_SUPABASE_URL','NEXT_APPS_SCRIPT_URL','APPS_SCRIPT_RECORDS_TOKEN'];
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  process.env.VERCEL_ENV = 'preview';
  process.env.PREVIEW_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test-only-preview/exec';
  process.env.PRODUCTION_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test-only-production/exec';
  process.env.PREVIEW_WRITE_PROJECT_REF = 'clviaughxebohniopzyg';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://clviaughxebohniopzyg.supabase.co';
  process.env.APPS_SCRIPT_RECORDS_TOKEN = 'test-only-token';
  globalThis.fetch = async () => Response.json({
    ok: false,
    error: 'Drive could not open PREVIEW QA TEST MARK (1AbCdEfGhIjKlMnOpQrStUvWxYz012345) for person@example.com',
  });
  try {
    const response = await proxyAppsScript({ action: 'generateFromForm', folder: 'PREVIEW QA TEST MARK' });
    const body = await response.json();
    assert.equal(response.status, 502);
    assert.equal(body.error, 'Apps Script request failed.');
    assert.match(body.diagnostic, /Drive could not open \[case data\] \(\[id\]\) for \[email\]/);
    assert.doesNotMatch(JSON.stringify(body), /PREVIEW QA TEST MARK|1AbCdEfGhIjKlMnOpQrStUvWxYz012345|person@example.com/);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
