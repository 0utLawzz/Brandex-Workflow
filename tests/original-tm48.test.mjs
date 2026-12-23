import test from 'node:test';
import assert from 'node:assert/strict';
import { originalTm48Documents } from '../lib/doc-studio/original-tm48.ts';
const doc = (id, record_id=123, file_name='X123-001 Example C1 - TM-48', file_url='https://docs.google.com/document/d/ExampleDocumentID/edit', file_type='application/vnd.google-apps.document') => ({id,record_id,file_name,file_url,file_type,created_at:'2026-12-23'});
test('original TM48 recovery only links existing same-case native Google Docs', () => {
 const rows = [doc(1),doc(2,124),doc(3,123,'TM-1'),doc(4,123,'TM-48','https://evil.example/document/d/ExampleDocumentID/edit'),doc(5,123,'TM-48','https://docs.google.com/document/d/ExampleDocumentID/edit','application/pdf'),doc(6,123,'TM-48 (2)'),doc(7,123,'TM-480'),doc(8,123,'TM-48','https://fake@docs.google.com/document/d/ExampleDocumentID/edit')];
 assert.deepEqual(originalTm48Documents(123,rows).map(x=>x.id),[6,1]);
 assert.deepEqual(originalTm48Documents(124,rows).map(x=>x.id),[2]);
 assert.deepEqual(originalTm48Documents(0,rows),[]);
});
