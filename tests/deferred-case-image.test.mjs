import test from 'node:test';
import assert from 'node:assert/strict';
import { caseLogoSource, decodeInlineRasterImage, DEFERRED_CASE_IMAGE } from '../lib/asset-url.ts';

test('inline raster previews are bounded and deferred to the case image route', () => {
  assert.deepEqual(decodeInlineRasterImage('data:image/png;base64,QUJD'), {
    mimeType: 'image/png',
    bytes: new Uint8Array([65, 66, 67]),
  });
  assert.equal(decodeInlineRasterImage('data:image/png;base64,A'), null);
  assert.equal(decodeInlineRasterImage('data:image/svg+xml;base64,QUJD'), null);
  assert.equal(caseLogoSource(31, DEFERRED_CASE_IMAGE), '/api/case-image?recordId=31');
  assert.equal(caseLogoSource(0, DEFERRED_CASE_IMAGE), '');
});
