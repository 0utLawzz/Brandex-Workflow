import test from 'node:test';
import assert from 'node:assert/strict';
import { validateClientCsvFolders } from '../lib/client-csv-folders.ts';

test('validates distinct CSV folders before import and rejects inaccessible destinations', async () => {
  const calls = [];
  const valid = async folderId => { calls.push(folderId); return { ok: true, folderId }; };
  await validateClientCsvFolders([
    { drive_folder_id: 'SYNTHETIC_FOLDER_123' },
    { drive_folder_id: 'SYNTHETIC_FOLDER_123' },
    {},
  ], valid);
  assert.deepEqual(calls, ['SYNTHETIC_FOLDER_123']);
  await assert.rejects(() => validateClientCsvFolders([{ drive_folder_id: 'bad id' }], valid), /invalid Drive folder/);
  await assert.rejects(() => validateClientCsvFolders([{ drive_folder_id: 'SYNTHETIC_FOLDER_123' }], async () => ({ ok: false })), /inaccessible or unwritable/);
  await assert.rejects(() => validateClientCsvFolders([{ drive_folder_id: 'SYNTHETIC_FOLDER_123' }], async () => ({ ok: true, folderId: 'OTHER_FOLDER_12345' })), /inaccessible or unwritable/);
});
