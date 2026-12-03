import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const recordsApi = await readFile(new URL('../app/api/records/route.ts', import.meta.url), 'utf8');
const clientsApi = await readFile(new URL('../app/api/clients/route.ts', import.meta.url), 'utf8');
const clientsPage = await readFile(new URL('../app/clients/page.tsx', import.meta.url), 'utf8');
const recordsPage = await readFile(new URL('../app/records/page.tsx', import.meta.url), 'utf8');
const databaseApi = await readFile(new URL('../app/api/database/route.ts', import.meta.url), 'utf8');
const database = await readFile(new URL('../lib/supabase-db.ts', import.meta.url), 'utf8');
const caseCsvTools = await readFile(new URL('../app/components/CaseCsvTools.tsx', import.meta.url), 'utf8');

test('Records API reads cases from Supabase only and reports read failures', () => {
  assert.match(recordsApi, /supabaseDB\.getRecords\(\)/);
  assert.match(recordsApi, /source:\s*'supabase'/);
  assert.match(recordsApi, /status:\s*502/);
  assert.doesNotMatch(recordsApi, /proxyAppsScript|mergeRecordSources|NEXT_PUBLIC_SHEET_URL/);
});

test('Records list reads logo-free summaries and defers visible logos to authenticated image requests', () => {
  assert.match(recordsPage, /getRecords\(\{ includeImageData: false \}\)/);
  assert.match(databaseApi, /includeImageData: body\.includeImageData !== false/);
  assert.match(database, /readCaseSummaryRows\(client\)/);
  assert.match(database, /client\.rpc\('get_case_record_summaries'/);
  assert.match(database, /record\.has_logo \? DEFERRED_CASE_IMAGE/);
});

test('Case CSV export avoids fetching omitted inline logo payloads', () => {
  assert.match(caseCsvTools, /supabaseDB\.getRecords\(\{ includeImageData: false \}\)/);
  assert.doesNotMatch(caseCsvTools, /includeImageData: true/);
});

test('Clients directory uses a bounded no-cache Supabase read and shows failures', () => {
  assert.match(clientsApi, /supabaseDB\.getClients\(\)/);
  assert.match(clientsApi, /result\.error/);
  assert.match(clientsApi, /Cache-Control':\s*'no-store'/);
  assert.match(clientsPage, /fetch\('\/api\/clients'/);
  assert.match(clientsPage, /setTimeout\(\(\) => controller\.abort\(\), 15000\)/);
  assert.match(clientsPage, /Client profiles took too long to load/);
  assert.match(clientsPage, /setLoading\(false\)/);
});
