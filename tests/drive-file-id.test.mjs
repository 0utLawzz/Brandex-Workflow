import test from 'node:test';
import assert from 'node:assert/strict';
import { driveFolderId } from '../lib/drive-file-id.ts';

test('accepts canonical Drive folder links and rejects file links or untrusted hosts', () => {
  const id = '1234567890ABCDEFGHIJKLMNO';
  assert.equal(driveFolderId(`https://drive.google.com/drive/folders/${id}`), id);
  assert.equal(driveFolderId(`https://drive.google.com/drive/folders/${id}?usp=drive_link`), id);
  assert.equal(driveFolderId(`https://docs.google.com/document/d/${id}/edit`), null);
  assert.equal(driveFolderId(`https://drive.google.com/file/d/${id}/view`), null);
  assert.equal(driveFolderId(`https://drive.google.com.evil.test/drive/folders/${id}`), null);
  assert.equal(driveFolderId(`http://drive.google.com/drive/folders/${id}`), null);
});
