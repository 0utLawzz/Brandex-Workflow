import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
const code=await readFile(new URL('../Code.gs',import.meta.url),'utf8');

function fixture() {
  const files=[]; let opened=0; let stamp='2026-11-24T00:00:00Z'; let failSave=false;
  // A real Apps Script Blob.setName returns that same Blob.
  const makeBlob=(data,mime='text/plain',name='')=>{
    const result={getBytes:()=>Array.from(Buffer.from(data)),getContentType:()=>mime,getName:()=>name,setName:value=>{name=value;return result;}};
    return result;
  };
  const makeFile=(name,mime,bytes=Buffer.alloc(0),body='')=>{
    const file={id:`file-${files.length+1}`,name,mime,bytes:Buffer.from(bytes),body,description:'',getId(){return this.id;},getName(){return this.name;},getUrl(){return `https://drive.google.com/file/d/${this.id}/view`;},getMimeType(){return this.mime;},getSize(){return this.bytes.length;},getBlob(){return makeBlob(this.bytes,this.mime,this.name);},getDescription(){return this.description;},setDescription(value){this.description=value;}};
    files.push(file); return file;
  };
  const iterator=items=>{let index=0;return {hasNext:()=>index<items.length,next:()=>items[index++]};};
  const folder={getFilesByName:name=>iterator(files.filter(file=>file.name===name)),createFile:input=>makeFile(input.getName(),input.getContentType(),input.getBytes())};
  const template={getLastUpdated:()=>new Date(stamp),makeCopy:name=>makeFile(name,'application/vnd.google-apps.document',[], '{{APP_NAME}}|{{IMAGE}}')};
  const context=vm.createContext({
    DriveApp:{getFileById:id=>id==='template'?template:files.find(file=>file.id===id)},
    DocumentApp:{openById:id=>{opened++;const file=files.find(file=>file.id===id);return {getBody:()=>({replaceText:(pattern,replacement)=>{file.body=file.body.replace(new RegExp(pattern,'g'),()=>replacement);}}),saveAndClose:()=>{if(failSave){failSave=false;throw new Error('temporary save failure');}}};}},
    Utilities:{newBlob:makeBlob,base64Decode:value=>Array.from(Buffer.from(value,'base64')),DigestAlgorithm:{SHA_256:'SHA_256'},computeDigest:(_algorithm,bytes)=>Array.from(createHash('sha256').update(Buffer.from(bytes)).digest())}
  });
  vm.runInContext(code,context);
  return {context,files,folder,makeFile,makeBlob,opened:()=>opened,setStamp:value=>{stamp=value;},failNextSave:()=>{failSave=true;}};
}
test('unchanged completed output is reused; changed fields/template create fresh versions without overwriting prior documents',()=>{
  const f=fixture();
  const generate=data=>f.context.generateWordDocReturn('template',f.folder,'Case - TM-1',data,null,'{{IMAGE}}','No logo','TM1');
  const first=generate({'{{APP_NAME}}':'ORIGINAL','{{UPDATED_AT}}':'first'});
  assert.equal(first.body,'ORIGINAL|No logo'); assert.equal(f.opened(),1);
  assert.equal(generate({'{{UPDATED_AT}}':'bookkeeping only','{{APP_NAME}}':'ORIGINAL'}).id,first.id);
  assert.equal(f.opened(),1);
  const edited=generate({'{{APP_NAME}}':'EDITED','{{UPDATED_AT}}':'changed'});
  assert.notEqual(edited.id,first.id); assert.equal(edited.name,'Case - TM-1 (2)');
  assert.equal(edited.body,'EDITED|No logo'); assert.equal(first.body,'ORIGINAL|No logo');
  f.setStamp('2026-11-25T00:00:00Z');
  assert.notEqual(generate({'{{APP_NAME}}':'EDITED','{{UPDATED_AT}}':'changed'}).id,edited.id);
  assert.equal(f.files.length,3);
});
test('legacy/failed documents are preserved and ambiguous duplicate names stop before changing files',()=>{
  const f=fixture();
  const legacy=f.makeFile('Legacy - TM-1','application/vnd.google-apps.document',[],'MANUAL CONTENT');
  const created=f.context.generateWordDocReturn('template',f.folder,'Legacy - TM-1',{'{{APP_NAME}}':'NEW'},null,'{{IMAGE}}','','TM1');
  assert.equal(created.name,'Legacy - TM-1 (2)'); assert.equal(legacy.body,'MANUAL CONTENT');
  f.failNextSave();
  assert.throws(()=>f.context.generateWordDocReturn('template',f.folder,'Failed',{'{{APP_NAME}}':'RETRY'},null,'{{IMAGE}}','','TM1'),/temporary save/);
  const retried=f.context.generateWordDocReturn('template',f.folder,'Failed',{'{{APP_NAME}}':'RETRY'},null,'{{IMAGE}}','','TM1');
  assert.equal(retried.name,'Failed (2)'); assert.equal(retried.body,'RETRY|[NO IMAGE PROVIDED]');
  f.makeFile('Ambiguous','application/vnd.google-apps.document'); f.makeFile('Ambiguous','application/vnd.google-apps.document');
  const count=f.files.length;
  assert.throws(()=>f.context.generateWordDocReturn('template',f.folder,'Ambiguous',{},null,'{{IMAGE}}','','TM1'),/Multiple files/);
  assert.equal(f.files.length,count);
});
test('logo/attachment retries compare actual bytes and MIME; replacement retains the original file and name',()=>{
  const f=fixture();
  const first=f.context.saveVersionedBlob(f.folder,'Original Logo.png',f.makeBlob('one','image/png'));
  assert.equal(f.context.saveVersionedBlob(f.folder,'Original Logo.png',f.makeBlob('one','image/png')).id,first.id);
  const changed=f.context.saveVersionedBlob(f.folder,'Original Logo.png',f.makeBlob('two','image/png'));
  assert.equal(changed.name,'Original Logo (2).png'); assert.equal(first.bytes.toString(),'one');
  assert.notEqual(f.context.saveVersionedBlob(f.folder,'Original Logo.png',f.makeBlob('one','image/jpeg')).id,first.id);
  first.bytes=Buffer.from('manually edited');
  assert.notEqual(f.context.saveVersionedBlob(f.folder,'Original Logo.png',f.makeBlob('one','image/png')).id,first.id);
  assert.equal(first.bytes.toString(),'manually edited');
});
test('Excel attachments retain original bytes and are versioned on changed retry',()=>{
  const f=fixture();
  const xlsx='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const xls='application/vnd.ms-excel';
  const attachment=(name,mime,content)=>({name,mimeType:mime,dataUrl:`data:${mime};base64,${Buffer.from(content).toString('base64')}`});
  const form={clientCode:'646',selectionMenu:'A',caseNo:'001'};
  const first=f.context.saveAdditionalFiles(f.folder,[attachment('Classes.xlsx',xlsx,'PK\u0003\u0004data'),attachment('Legacy.xls',xls,'\u00d0\u00cfdata')],form);
  assert.equal(first.length,2); assert.equal(first[0].mimeType,xlsx); assert.equal(first[1].mimeType,xls);
  assert.equal(f.files[0].bytes.toString(),'PK\u0003\u0004data');
  assert.equal(f.context.saveAdditionalFiles(f.folder,[attachment('Classes.xlsx',xlsx,'PK\u0003\u0004data')],form)[0].fileId,first[0].fileId);
  const changed=f.context.saveAdditionalFiles(f.folder,[attachment('Classes.xlsx',xlsx,'PK\u0003\u0004changed')],form);
  assert.notEqual(changed[0].fileId,first[0].fileId); assert.equal(f.files[0].bytes.toString(),'PK\u0003\u0004data');
  assert.throws(()=>f.context.saveAdditionalFiles(f.folder,[attachment('malware.js','text/javascript','x')],form),/unsupported type/);
});
test('case Picker destination is used directly while a client destination gets a case subfolder',()=>{
  const f=fixture();
  const caseFolder={id:'selected-case'};
  const created={id:'created-case'};
  const clientFolder={getFoldersByName:()=>({hasNext:()=>false}),createFolder:name=>{assert.equal(name,'X-646-001');return created;}};
  assert.equal(f.context.resolveCaseOutputFolder(caseFolder,clientFolder,'X-646-001','A646-001 CASE','case'),caseFolder);
  assert.equal(f.context.resolveCaseOutputFolder(caseFolder,clientFolder,'X-646-001','A646-001 CASE','client'),created);
});
test('Drive uses client prefix identity while preserving legacy folders and visible series identity',()=>{
  const f=fixture();
  const form={clientPrefix:'x',clientCode:'646',selectionMenu:'A',caseNo:'011',folder:'SOAP',classNo:'35'};
  assert.equal(f.context.driveCaseIdentity(form),'X-646-011');
  assert.equal(f.context.driveDocumentName(form,'TM-1'),'X646-011 SOAP C35 - TM-1');
  const legacy={name:'A646-011 SOAP TM-1 C35'};
  const parent={getFoldersByName:name=>{const match=name===legacy.name;let used=false;return {hasNext:()=>match&&!used,next:()=>{used=true;return legacy;}};},createFolder:name=>({name})};
  assert.equal(f.context.findOrCreateCaseFolder(parent,'X-646-011',legacy.name),legacy);
  assert.equal(f.context.driveCaseIdentity({...form,selectionMenu:'B'}),'X-646-011');
  assert.throws(()=>f.context.findOrCreateCaseFolder({getFoldersByName:name=>{let used=false;const found=name==='X-646-011'||name===legacy.name;return {hasNext:()=>found&&!used,next:()=>{used=true;return {name};}};},createFolder:()=>{throw Error('should not create');}},'X-646-011',legacy.name),/Multiple current or legacy/);
});
test('A/X/N folder names match the agreed pattern and legacy folders are not duplicated',()=>{
  const f=fixture();
  const form={clientPrefix:'N',clientCode:'933',caseNo:'1',selectionMenu:'A',folder:'SAHAR',tm:'824719',classNo:'3'};
  assert.equal(f.context.driveCaseFolderName(form),'N933-001 SAHAR 824719 C3');
  assert.equal(f.context.driveDocumentName(form,'TM-48'),'N933-001 SAHAR 824719 C3 - TM-48');
  f.context.DriveApp.Access={PRIVATE:'private'};
  const child=name=>({getName:()=>name,getSharingAccess:()=> 'private'});
  const parent=names=>({getFolders:()=>{const children=names.map(child);let i=0;return {hasNext:()=>i<children.length,next:()=>children[i++]};},createFolder:child});
  assert.equal(f.context.findOrCreateNamedCaseFolder(parent(['N933-001 SAHAR 824719 C3']),form).getName(),'N933-001 SAHAR 824719 C3');
  assert.equal(f.context.findOrCreateNamedCaseFolder(parent(['A933-001 SAHAR C3']),form).getName(),'A933-001 SAHAR C3');
  assert.equal(f.context.findOrCreateNamedCaseFolder(parent([]),form).getName(),'N933-001 SAHAR 824719 C3');
  assert.throws(()=>f.context.findOrCreateNamedCaseFolder(parent(['N933-001 OTHER 824719 C3']),form),/conflicting folders/);
  assert.throws(()=>f.context.findOrCreateNamedCaseFolder(parent(['N933-001 SAHAR 824719 C3','N-933-001']),form),/Multiple/);
  assert.throws(()=>f.context.findOrCreateNamedCaseFolder(parent(['N933-001 SAHAR 999999 C3']),form),/conflicting folders/);
});
test('dispatch proof is stored in its case Dispatch folder and changed bytes create a version',()=>{
  const f=fixture(); const names=[];
  const makeFolder=name=>{
    const children=[];
    return { name,getUrl:()=>`https://drive.google.com/drive/folders/${name}`,getFoldersByName:target=>{
      const matches=children.filter(child=>child.name===target);let index=0;return {hasNext:()=>index<matches.length,next:()=>matches[index++]};
    },createFolder:target=>{names.push(target);const child=makeFolder(target);children.push(child);return child;},
    getFilesByName:target=>{const matches=f.files.filter(file=>file.name===target);let index=0;return {hasNext:()=>index<matches.length,next:()=>matches[index++]};},
    createFile:blob=>f.makeFile(blob.getName(),blob.getContentType(),blob.getBytes())};
  };
  const root=makeFolder('root');
  f.context.DriveApp.getFolderById=()=>root;
  f.context.LockService={getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})};
  const input=content=>({clientCode:'646',selectionMenu:'A',caseNo:'001',folder:'EXAMPLE',name:'Proof.pdf',mimeType:'application/pdf',dataUrl:`data:application/pdf;base64,${Buffer.from(content).toString('base64')}`});
  const first=f.context.saveDispatchProof(input('%PDF-1'));
  assert.equal(first.mimeType,'application/pdf'); assert.ok(names.includes('Dispatch'));
  assert.equal(f.context.saveDispatchProof(input('%PDF-1')).fileId,first.fileId);
  const changed=f.context.saveDispatchProof(input('%PDF-2'));
  assert.notEqual(changed.fileId,first.fileId); assert.equal(changed.name,'Proof (2).pdf');
  assert.equal(f.files[0].bytes.toString(),'%PDF-1');
});
test('merge tags are replaced in body, header, footer, and footnotes including whitespace-padded tags',()=>{
  const f=fixture();
  const makeSection=initial=>{
    const section={text:initial,replaceText(pattern,replacement){section.text=section.text.replace(new RegExp(pattern,'g'),()=>replacement);}};
    return section;
  };
  const body=makeSection('Mark: {{FOLDER}}');
  const header=makeSection('Header: {{ SERIES }}');
  const footer=makeSection('{{SERIES}}-{{CLIENT_CODE}}-{{CASE_NO}}');
  const footnote=makeSection('Note: {{CLIENT_CODE}}');
  const doc={getBody:()=>body,getHeader:()=>header,getFooter:()=>footer,getFootnotes:()=>[{getFootnoteContents:()=>footnote}]};
  f.context.replaceMergeTagsInDocument(doc,body,{'{{FOLDER}}':'AL KHAIR','{{SERIES}}':'A','{{CLIENT_CODE}}':'559','{{CASE_NO}}':'007'});
  assert.equal(body.text,'Mark: AL KHAIR');
  assert.equal(header.text,'Header: A');
  assert.equal(footer.text,'A-559-007');
  assert.equal(footnote.text,'Note: 559');
});
