import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const code=await readFile(new URL('../Code.gs',import.meta.url),'utf8');
function fixture(){
 const folders=new Map(), roots={}, created=[], validate=[], lock={held:false,waitLock(){assert(!this.held);this.held=true},releaseLock(){assert(this.held);this.held=false}};
 const make=(id,name,access='PRIVATE')=>({getId:()=>id,getName:()=>name,getSharingAccess:()=>access});
 for(const prefix of ['A','N','X']){const id=`root-${prefix}-12345678`, children=[]; const root={...make(id,`Root ${prefix}`),children,getFolders(){let i=0;return {hasNext:()=>i<children.length,next:()=>children[i++]}},createFolder(name){const f=make(`folder-${created.length+1}-12345`,name);children.push(f);folders.set(f.getId(),f);created.push({prefix,name,id:f.getId()});return f}};roots[prefix]=root;folders.set(id,root)}
 const c=vm.createContext({PropertiesService:{getScriptProperties:()=>({getProperty:k=>roots[k.slice(-1)]?.getId()})},LockService:{getScriptLock:()=>lock},DriveApp:{Access:{PRIVATE:'PRIVATE'},getFolderById:id=>folders.get(id)}});
 vm.runInContext(code,c);c.validateDriveFolder=id=>{validate.push(id);if(!folders.has(id))throw Error('missing');return {ok:true,folderId:id}};
 function add(p,id,name,access='PRIVATE'){const f=make(id,name,access);roots[p].children.push(f);folders.set(id,f);return f}
 return {c,add,created,validate,lock,roots};
}
const input={clientPrefix:'A',clientCode:'002',clientName:'Test Consultant',clientCity:'Rawalpindi'};
test('existing exact A code reused for multiple identities, new X and N groups routed independently',()=>{
 const f=fixture();f.add('A','existing-A002-12345','A002 MR FURQAN - RAWALPINDI');
 const one=f.c.ensureClientFolder(input);assert.equal(one.folderId,'existing-A002-12345');assert.equal(one.created,false);
 const two=f.c.ensureClientFolder({...input,clientName:'A DIFFERENT PERSON'});assert.equal(two.folderId,one.folderId);assert.equal(f.created.length,0);
 const x=f.c.ensureClientFolder({...input,clientPrefix:'X'});assert.equal(x.name,'X-002 TEST CONSULTANT - RAWALPINDI');assert.equal(f.created[0].prefix,'X');
 const n=f.c.ensureClientFolder({...input,clientPrefix:'N'});assert.equal(n.name,'N-002 TEST CONSULTANT - RAWALPINDI');assert.equal(f.created[1].prefix,'N');
 assert.equal(f.c.ensureClientFolder({...input,clientPrefix:'X'}).folderId,x.folderId);assert.equal(f.created.length,2);assert.equal(f.lock.held,false);
});
test('lookup-only does not create, ambiguous, public, unknown or legacy N case never auto-link',()=>{
 const f=fixture();assert.equal(f.c.ensureClientFolder({...input,lookupOnly:true}).folderId,null);assert.equal(f.created.length,0);
 f.add('X','duplicate1-123456789','X-002 FIRST');f.add('X','duplicate2-123456789','X-002 SECOND');assert.throws(()=>f.c.ensureClientFolder({...input,clientPrefix:'X'}),/Multiple folders/);
 f.add('A','public-123456789','A-002 PUBLIC','ANYONE_WITH_LINK');assert.throws(()=>f.c.ensureClientFolder(input),/Restricted/);
 f.add('N','legacy-n-123456789','N-002 TEST MARK 123456 C3');assert.throws(()=>f.c.ensureClientFolder({...input,clientPrefix:'N'}),/legacy case folder/);
 assert.throws(()=>f.c.ensureClientFolder({...input,clientPrefix:'B'}),/Invalid client prefix/);
 assert.throws(()=>f.c.ensureClientFolder({...input,clientCode:'1234'}),/Invalid client prefix/);
 assert.equal(f.created.length,0);assert.equal(f.lock.held,false);
});
test('saved mismatched destination cannot be redirected or replaced automatically',()=>{
 const f=fixture();f.add('A','existing-code-123456','A-002 CLIENT');
 assert.throws(()=>f.c.ensureClientFolder({...input,savedFolderId:'another-folder-123456'}),/conflicts/);assert.equal(f.created.length,0);
});
test('new handler retains authenticated doPost guard',()=>{
 const handler=code.match(/function doPost\(e\)[\s\S]*?\n\}/)[0];
 const c={isAuthorizedBackendRequest:()=>false,jsonResponse:x=>x,ensureClientFolder:()=>{throw Error('unexpected')}};
 const run=vm.runInNewContext(handler+'\ndoPost',c);assert.equal(run({postData:{contents:'{"action":"ensureClientFolder"}'}}).ok,false);
});
test('Drive validation uses already authorized effective account; viewer, trashed and unknown permissions fail closed',()=>{
 const id='folder-verified-1234567';let role='EDIT',trashed=false,email='test@example.invalid',actualId=id;
 const c=vm.createContext({Session:{getEffectiveUser:()=>({getEmail:()=>email})},DriveApp:{getFolderById:()=>({getId:()=>actualId,getName:()=> 'VERIFIED CLIENT',isTrashed:()=>trashed,getAccess:x=>{assert.equal(x,email);return role}})},UrlFetchApp:{fetch:()=>{throw Error('External request must not run')}}});
 vm.runInContext(code,c);
 assert.equal(c.validateDriveFolder(id).folderId,id); role='OWNER'; assert.equal(c.validateDriveFolder(id).ok,true);
 for(const invalid of ['VIEW','COMMENT','NONE','unknown']){role=invalid;assert.throws(()=>c.validateDriveFolder(id),/needs permission/)}
 role='EDIT';trashed=true;assert.throws(()=>c.validateDriveFolder(id),/needs permission/);trashed=false;
 email='';assert.throws(()=>c.validateDriveFolder(id),/needs permission/);email='test@example.invalid';
 actualId='another-id';assert.throws(()=>c.validateDriveFolder(id),/needs permission/);assert.throws(()=>c.validateDriveFolder('bad'),/Invalid Drive folder ID/);
});
