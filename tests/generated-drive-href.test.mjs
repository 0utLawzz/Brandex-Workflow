import test from 'node:test';
import assert from 'node:assert/strict';
import { generatedDriveHref } from '../lib/drive-assets.ts';

test('generation receipt links preserve HTTPS Drive folders and Google Docs links', () => {
  for (const url of [
    'https://drive.google.com/drive/folders/testFolder012',
    'https://docs.google.com/document/d/testDoc012345/edit?usp=sharing',
  ]) assert.equal(generatedDriveHref(url), url);
});

test('generation receipt links reject unexpected origins, protocols and credentials', () => {
  for (const value of [
    undefined, '/local/path', 'http://drive.google.com/', 'data:text/html,',
    'https://drive.google.com.example.org/', 'https://user@drive.google.com/',
    'https://docs.google.com:8100/',
  ]) assert.equal(generatedDriveHref(value), '');
});
