import assert from 'node:assert/strict';
import test from 'node:test';
import { hydrateAcknowledgmentProofs, findUploadedProof } from '../lib/doc-studio/acknowledgment-proof.ts';

const makeDoc = (id, record_id, file_url) => ({id, record_id, file_url, file_name:'ack.pdf',file_type:'application/pdf',created_at:''});
const goodUrl='data:application/pdf;base64,'+'A'.repeat(5000);
const docs=[makeDoc(1,5,goodUrl),makeDoc(2,5,'data:application/pdf;base64,OTHER'),makeDoc(3,6,goodUrl)];
const proof={documentId:1,fileName:'ack.pdf',fileType:'application/pdf',fileUrl:'',uploadedAt:'',tmNumberConfirmed:false};

test('reload hydrates exact case and document without truncating the proof',()=>{
  assert.equal(hydrateAcknowledgmentProofs(5,[proof],docs)[0].fileUrl,goodUrl);
  assert.equal(hydrateAcknowledgmentProofs(6,[proof],docs)[0].fileUrl,'');
  assert.equal(hydrateAcknowledgmentProofs(5,[{...proof,documentId:3}],docs)[0].fileUrl,'');
});
test('legacy same-name ambiguity and missing IDs never silently choose a proof',()=>{
  assert.equal(hydrateAcknowledgmentProofs(5,[{...proof,documentId:undefined}],docs)[0].fileUrl,'');
  assert.equal(hydrateAcknowledgmentProofs(5,[{...proof,documentId:99}],docs)[0].fileUrl,'');
  assert.equal(hydrateAcknowledgmentProofs(5,[{...proof,documentId:undefined}],docs.slice(0,1))[0].fileUrl,goodUrl);
});
test('upload readback is exact URL and case, not a matching filename',()=>{
  assert.equal(findUploadedProof(5,goodUrl,docs)?.id,1);
  assert.equal(findUploadedProof(5,'data:application/pdf;base64,unknown',docs),undefined);
  assert.equal(findUploadedProof(6,goodUrl,docs)?.id,3);
});
