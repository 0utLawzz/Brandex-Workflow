import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const form = await readFile(new URL('../app/trademark-application/page.tsx', import.meta.url), 'utf8');
const database = await readFile(new URL('../lib/supabase-db.ts', import.meta.url), 'utf8');
const databaseApi = await readFile(new URL('../app/api/database/route.ts', import.meta.url), 'utf8');

test('Create Case numbering reads only identity fields instead of full case payloads', () => {
  assert.match(form, /supabaseDB\.getCaseNumberRecords\(\)/);
  assert.match(database, /readTable\(getSupabaseClient\(\), 'trademark_records', 'id,selection_menu,client_code,case_no'\)/);
  assert.match(databaseApi, /'getCaseNumberRecords'/);
  assert.match(databaseApi, /case 'getCaseNumberRecords':[\s\S]*?supabaseDB\.getCaseNumberRecords\(\)/);
});
