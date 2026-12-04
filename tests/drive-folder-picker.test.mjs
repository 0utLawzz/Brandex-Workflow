import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const picker = await readFile(new URL('../app/components/DriveFolderPicker.tsx', import.meta.url), 'utf8');

test('Google Drive Picker stages time out and always leave a retry path', () => {
  assert.match(picker, /Google Drive libraries took too long to load/);
  assert.match(picker, /Google Picker did not finish loading/);
  assert.match(picker, /Google Drive authorization did not finish/);
  assert.match(picker, /ask a developer to add this account as a test user/);
  assert.match(picker, /Check OAuth test-user and authorized-origin settings/);
  assert.match(picker, /new AbortController\(\)/);
  assert.match(picker, /Saving the Drive folder timed out/);
  assert.match(picker, /Google Picker did not finish\. Retry or check/);
  assert.match(picker, /setBusy\(false\)/);
});

test('Google Picker API timeout handler has its required timeout value', () => {
  assert.match(picker, /gapi\.load\('picker',\s*\{[^}]*timeout:\s*15000[^}]*ontimeout:/s);
});

test('Google Picker accepts normalized folder actions and rejects empty selections', () => {
  assert.match(picker, /result\?\.action === 'string' \? result\.action\.toLowerCase\(\)/);
  assert.match(picker, /action === 'error'/);
  assert.match(picker, /Google Picker encountered a Drive error/);
  assert.match(picker, /picker\.setVisible\(false\)/);
  assert.match(picker, /Google Picker selected no folder/);
});

test('Google OAuth starts from the click after Picker libraries preload', () => {
  assert.match(picker, /Promise\.all\(pickerScriptUrls\.map\(loadScript\)\)/);
  assert.match(picker, /gapi\.load\('picker'/);
  const chooseBody = picker.slice(picker.indexOf('const choose = () =>'), picker.indexOf('const retryPickerLoad ='));
  assert.match(chooseBody, /tokenClient\.requestAccessToken\(\{ prompt: '' \}\)/);
  assert.doesNotMatch(chooseBody, /\bawait\b/);
});
