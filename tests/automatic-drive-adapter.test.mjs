import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const adapter=await readFile(new URL('../AutoDrive.gs',import.meta.url),'utf8');
const code=await readFile(new URL('../Code.gs',import.meta.url),'utf8');
const it=a=>{let i=0;return {hasNext:()=>i<a.length,next:()=>a[i++]}};
function fixture(){
 let seq=0, held=false, copies=0;
 const folders=new Map(),files=new Map(),roots={};
 function folder(name,parent=null,access='PRIVATE'){
   const id='folder-id-'+String(++seq).padStart(8,'0'),children=[],docs=[];
   const f={name,id,children,docs,access,getId:()=>id,getName:()=>name,getUrl:()=>('https://drive.google.com/drive/folders/'+id),getSharingAccess:()=>f.access,getAccess:()=> 'EDIT',isTrashed:()=>false,
     getFolders:()=>it(children),getFoldersByName:name=>it(children.filter(x=>x.name===name)),getParents:()=>it(parent?[parent]:[]),createFolder:n=>folder(n,f),getFilesByName:n=>it(docs.filter(x=>x.name===n))};
   folders.set(id,f);if(parent)parent.children.push(f);return f;
 }
 for(const p of ['A','N','X'])roots[p]=folder(p);
 function createDoc(name,f){
  const id='document-id-'+ (++seq),doc={id,name,body:'{{APP_NAME}} | {{APP_TRADE}} | {{IMAGE}}',description:'',getId:()=>id,getName:()=>name,getUrl:()=>('https://docs.google.com/document/d/'+id+'/edit'),getDescription:()=>doc.description,setDescription:s=>{doc.description=s}};
  f.docs.push(doc);files.set(id,doc);copies++;return doc;
 }
 const templates={TM1:{getLastUpdated:()=>new Date('2026-01-01'),makeCopy:createDoc},TM48:{getLastUpdated:()=>new Date('2026-01-01'),makeCopy:createDoc}};
 const c=vm.createContext({MAIN_FOLDER_ID:'never-use-fallback',TM1_TEMPLATE_ID:'TM1',TM48_TEMPLATE_ID:'TM48',
  Logger:{log(){}}, Session:{getEffectiveUser:()=>({getEmail:()=> 'qa@example.invalid'})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>roots[k.slice(-1)]?.id})},
  LockService:{getScriptLock:()=>({waitLock(){assert(!held);held=true},releaseLock(){assert(held);held=false}})},
  DriveApp:{Access:{PRIVATE:'PRIVATE'},getFolderById:id=>{if(!folders.has(id))throw Error('Unexpected folder');return folders.get(id)},getFileById:id=>templates[id]??files.get(id)},
  DocumentApp:{openById:id=>({getBody:()=>({replaceText:(regex,value)=>{const d=files.get(id);d.body=d.body.replace(new RegExp(regex,'g'),()=>value)}}),saveAndClose(){}})},
  Utilities:{newBlob:value=>({getBytes:()=>Array.from(Buffer.from(value))}),DigestAlgorithm:{SHA_256:'SHA_256'},computeDigest:(_,bytes)=>Array.from(createHash('sha256').update(Buffer.from(bytes)).digest()),formatDate:()=> '23 Dec 2026'},
  processRowAndReturnLinks(){throw Error('Legacy duplicate must not run')},generateWordDocReturn(){throw Error('Legacy duplicate must not run')},ensureClientFolder(){throw Error('Legacy duplicate must not run')}});
 vm.runInContext(adapter,c);return {c,roots,files,folders,folder,copies:()=>copies,held:()=>held};
}
const profile={clientPrefix:'A',clientCode:'002',clientName:'QA CLIENT',clientCity:'ISLAMABAD'};
test('namespaced automatic action creates exact folder and both docs, reuses verified group, preserves sibling',()=>{
 const f=fixture();
 const client=f.c.brandexAutoEnsureClientFolder(profile);
 assert.equal(client.name,'A-002 QA CLIENT - ISLAMABAD');
 const body={...profile,clientDriveFolderId:client.folderId,driveFolderId:client.folderId,destinationMode:'client',selectionMenu:'X',caseNo:'001',folder:'QA MARK',tm:'688070',classNo:'7',appType:'SOLE',appName:'QA ACTUAL APPLICANT',appTrade:'QA TRADING',serialNo:'QA-1',date:'23 Dec 2026'};
 const first=f.c.brandexAutoGenerate({...body});
 assert.equal(first.ok,true);assert.equal(first.tm1Name,'A002-001 QA MARK 688070 C7 - TM-1');assert.equal(first.tm48Name,'A002-001 QA MARK 688070 C7 - TM-48');
 assert.equal(f.copies(),2);
 const caseA=[...f.folders.values()].find(x=>x.getUrl()===first.folderUrl);
 assert.equal(caseA.name,'A002-001 QA MARK 688070 C7');
 assert.equal(caseA.children.find(x=>x.name==='Documents').docs[0].body,'QA ACTUAL APPLICANT | QA TRADING | [NO IMAGE PROVIDED]');
 const again=f.c.brandexAutoGenerate({...body,destinationMode:'case',driveFolderId:caseA.id});
 assert.equal(again.folderUrl,first.folderUrl);assert.equal(again.tm1Url,first.tm1Url);assert.equal(again.tm48Url,first.tm48Url);assert.equal(f.copies(),2);
 const stable=f.copies();
 assert.equal(f.c.brandexAutoGenerate({...body,destinationMode:'case',driveFolderId:caseA.id}).tm1Url,again.tm1Url);
 assert.equal(f.copies(),stable);
 const other=f.c.brandexAutoGenerate({...body,caseNo:'002',folder:'BETA',tm:'688071',serialNo:'QA-2'});
 assert.notEqual(other.folderUrl,first.folderUrl);
 const otherId=other.folderUrl.split('/').pop(),before=f.copies();
 assert.throws(()=>f.c.brandexAutoGenerate({...body,destinationMode:'case',driveFolderId:otherId}),/exact case identity/);
 assert.equal(f.copies(),before);
 assert.throws(()=>f.c.brandexAutoGenerate({...body,clientDriveFolderId:f.roots.X.id,driveFolderId:f.roots.X.id}),/conflicts/);
 assert.equal(f.copies(),before);assert.equal(f.held(),false);
});
test('both auto actions stay behind established authorization, and distinct legacy route remains',()=>{
 const handler=code.match(/function doPost\(e\)[\s\S]*?\n\}/)[0];
 const context={isAuthorizedBackendRequest:()=>false,jsonResponse:x=>x,brandexAutoEnsureClientFolder:()=>{throw Error('must not run')},brandexAutoGenerate:()=>{throw Error('must not run')}};
 const run=vm.runInNewContext(handler+'\ndoPost',context);
 for(const action of ['ensureClientFolder','generateFromFormAuto','listOccupiedCaseNumbers'])assert.equal(run({postData:{contents:JSON.stringify({action})}}).ok,false);
 assert.match(handler,/body.action === "generateFromForm"/);
});
test('only an internal test caller can override the root, never a web body',()=>{
 const f=fixture(), isolated=f.folder('Restricted QA');
 const normal=f.c.brandexAutoEnsureClientFolder({...profile,rootId:isolated.id,internalTestRootId:isolated.id});
 assert.equal(f.roots.A.children[0].id,normal.folderId);
 assert.equal(isolated.children.length,0);
 const sandbox=f.c.brandexAutoEnsureClientFolder(profile,isolated.id);
 assert.equal(sandbox.folderId,isolated.children[0].id);
 assert.notEqual(sandbox.folderId,normal.folderId);
});

test('read-only Drive numbering includes historical folder patterns, never creates folders',()=>{
 const f=fixture(), p={...profile,clientCode:'798',clientPrefix:'X'};
 const parent=f.folder('X-798 QA CLIENT',f.roots.X);
 f.folder('X798-001 CLOSED',parent);
 f.folder('798-002 EXISTING C3',parent);
 f.folder('X-798-4 EXISTING',parent);
 f.folder('798-004 SECOND NAME',parent);
 f.folder('799-999 FOREIGN',parent);
 f.folder('798 Ledger',parent);
 const before=f.folders.size;
 const r=f.c.brandexAutoListOccupiedCaseNumbers({...p,savedFolderId:parent.id});
 assert.deepEqual([...r.caseNumbers],['001','002','004']);
 assert.equal(f.folders.size,before);
 const noFolder=f.c.brandexAutoListOccupiedCaseNumbers({...p,clientCode:'999'});
 assert.equal(noFolder.folderId,null);assert.equal(f.folders.size,before);
});
test('valid repeated code 000 and explicitly selected folder identities are not mistaken for duplicate clients',()=>{
 const f=fixture(), p={...profile,clientCode:'000'};
 const one=f.folder('A-000 FIRST IDENTITY',f.roots.A);
 const two=f.folder('A-000 SECOND IDENTITY',f.roots.A);
 f.folder('A000-002 ONE',one);f.folder('000-003 TWO',two);
 assert.throws(()=>f.c.brandexAutoListOccupiedCaseNumbers(p),/Multiple folders match/);
 assert.deepEqual([...f.c.brandexAutoListOccupiedCaseNumbers({...p,savedFolderId:one.id}).caseNumbers],['002']);
 assert.deepEqual([...f.c.brandexAutoListOccupiedCaseNumbers({...p,savedFolderId:two.id}).caseNumbers],['003']);
 assert.throws(()=>f.c.brandexAutoListOccupiedCaseNumbers({...p,savedFolderId:f.roots.X.id}),/conflicts/);
});

test('saved case destination reuses renamed/legacy same-case folders and client-id legacy records while blocking foreign folders',()=>{
 const f=fixture();
 const client=f.c.brandexAutoEnsureClientFolder(profile);
 const clientFolder=f.folders.get(client.folderId);
 const body={...profile,clientDriveFolderId:client.folderId,driveFolderId:client.folderId,destinationMode:'case',selectionMenu:'X',caseNo:'001',folder:'QA MARK',tm:'688070',classNo:'7',appType:'SOLE',appName:'QA ACTUAL APPLICANT',appTrade:'QA TRADING',serialNo:'QA-1',date:'23 Dec 2026'};
 // Legacy record storing the client folder ID as the saved case folder ID resolves cleanly.
 const fromClientId=f.c.brandexAutoGenerate({...body});
 assert.equal(fromClientId.ok,true);
 // Renamed same-case child folder inside the verified client folder is reused without hard-blocking on cosmetic name differences.
 const renamed=f.folder('A002-001 LEGACY RENAMED MARK',clientFolder);
 const reusedRenamed=f.c.brandexAutoGenerate({...body,driveFolderId:renamed.id});
 assert.equal(reusedRenamed.folderUrl,renamed.getUrl());
 // Legacy child folder with no leading conflicting case reference inside the verified client folder is also reused.
 const custom=f.folder('OLD ARCHIVE FOLDER',clientFolder);
 const reusedCustom=f.c.brandexAutoGenerate({...body,driveFolderId:custom.id});
 assert.equal(reusedCustom.folderUrl,custom.getUrl());
 // Folder outside the verified client folder remains blocked.
 const foreignClient=f.folder('A-003 OTHER CLIENT',f.roots.A);
 const foreignCase=f.folder('A002-001 FOREIGN',foreignClient);
 const before=f.copies();
 assert.throws(()=>f.c.brandexAutoGenerate({...body,driveFolderId:foreignCase.id}),/outside the verified client folder/);
 assert.equal(f.copies(),before);
 assert.equal(f.held(),false);
});

