/** Build the isolated automatic Apps Script entrypoints from the tested modern source.
 * Deploy AutoDrive.gs alongside the existing script; do not replace legacy duplicate functions.
 */
import ts from 'typescript';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
const ast=ts.createSourceFile('Code.gs',source,ts.ScriptTarget.ESNext,true,ts.ScriptKind.JS);
const names=['validateDriveFolder','ensureClientFolder','assertPrivateClientDriveFolder','generateUniqueSerial','getOrCreateClientFolder','driveCaseIdentity','driveDocumentName','driveCaseFolderName','findOrCreateNamedCaseFolder','saveAdditionalFiles','processFormSubmission','processRowAndReturnLinks','sha256Bytes','singleNamedFile','versionedFileName','saveVersionedBlob','generateWordDocReturn','replaceMergeTagsInDocument','mergeTagPattern','validateRequiredData','normalizedDriveFileId','getImageFromDriveId','replaceTextWithImage','escapeRegex','buildCanonicalMergeData','CASE_MERGE_FIELDS'];
const lookup=new Map(names.map(x=>[x,'brandexAuto'+x[0].toUpperCase()+x.slice(1)]));
lookup.set('resolveCaseFolder','brandexAutoResolveCaseFolder');
const got=new Set();
let result='// Generated automatic folder adapter. The legacy generation functions remain unchanged.\n';
for(const node of ast.statements){
 const key=ts.isFunctionDeclaration(node)?node.name?.text:ts.isVariableStatement(node)&&node.declarationList.declarations.length===1?node.declarationList.declarations[0].name.getText(ast):null;
 if(!names.includes(key))continue;
 got.add(key);
 const changes=[];
 function visit(n){if(ts.isIdentifier(n)&&lookup.has(n.text))changes.push({a:n.getStart(ast)-node.getStart(ast),b:n.end-node.getStart(ast),value:lookup.get(n.text)});ts.forEachChild(n,visit);}
 visit(node);
 let text=node.getText(ast);
 for(const c of changes.reverse())text=text.slice(0,c.a)+c.value+text.slice(c.b);
 if(key==='ensureClientFolder'){
   // Only in-process QA may supply a test root; the web dispatch never passes it.
   text=text.replace('brandexAutoEnsureClientFolder(body)', 'brandexAutoEnsureClientFolder(body, internalTestRootId)')
     .replace("var rootId = PropertiesService.getScriptProperties().getProperty('CLIENT_DRIVE_ROOT_' + prefix);", "var rootId = internalTestRootId || PropertiesService.getScriptProperties().getProperty('CLIENT_DRIVE_ROOT_' + prefix);");
 }
 if(key==='processRowAndReturnLinks'){
   // Normalize the merge field before first generation, so retries after the
   // case folder link is saved do not create needless document versions.
   text=text.replace('var newFolder = resolved.folder;', 'var newFolder = resolved.folder;\n  rowData.driveFolderId = newFolder.getId();');
 }
 if(key==='getOrCreateClientFolder'){
   text=text.replace('return folder;', 'brandexAutoAssertPrivateClientDriveFolder(folder);\n    return folder;').replace('return parentFolder.createFolder(folderName);','var created = parentFolder.createFolder(folderName);\n  brandexAutoAssertPrivateClientDriveFolder(created);\n  return created;');
 }
 result+='\n'+text+'\n';
}
for(const n of names) if(!got.has(n))throw Error('Missing modern function '+n);
result+=`
/** Read the actual direct case folders. No files/folders are created or modified. */
function brandexAutoListOccupiedCaseNumbers(body, internalTestRootId) {
  var code = String(body.clientCode || '').trim();
  if (!/^\\d{1,3}$/.test(code)) throw new Error('Invalid client code');
  code = code.padStart(3, '0');
  var checked = brandexAutoEnsureClientFolder({
    clientPrefix:body.clientPrefix, clientCode:code, clientName:body.clientName,
    clientCity:body.clientCity, savedFolderId:body.savedFolderId, lookupOnly:true
  }, internalTestRootId);
  if (!checked.folderId) return {ok:true, folderId:null, caseNumbers:[]};
  var parent = DriveApp.getFolderById(checked.folderId);
  var it = parent.getFolders(), seen = {};
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue;
    // Existing A006-035, A-006-035, 006-035 and A44-033 names.
    var m = /^\\s*(?:[A-Z]+\\s*-?\\s*)?(\\d{1,3})\\s*-\\s*(\\d{1,3})(?=$|[\\s[._-])/i.exec(f.getName());
    if (!m || m[1].padStart(3,'0') !== code || Number(m[2]) < 1) continue;
    seen[m[2].padStart(3,'0')] = true;
  }
  return {ok:true, folderId:parent.getId(), caseNumbers:Object.keys(seen).sort()};
}

/** Verify the persisted client root before acquiring the generation lock. */
function brandexAutoGenerate(body, internalTestRootId) {
  if (!body.clientDriveFolderId || !body.driveFolderId || !/^[ANX]$/.test(String(body.clientPrefix || '')) ||
      !/^\\d{1,3}$/.test(String(body.clientCode || '')) || !/^\\d{1,3}$/.test(String(body.caseNo || '')) ||
      (body.destinationMode !== 'case' && body.destinationMode !== 'client')) throw new Error('A verified saved client and case identity is required');
  var checked = brandexAutoEnsureClientFolder({clientPrefix:body.clientPrefix,clientCode:body.clientCode,
    clientName:body.clientName,clientCity:body.clientCity,savedFolderId:body.clientDriveFolderId,lookupOnly:true}, internalTestRootId);
  if (!checked.folderId || checked.folderId !== body.clientDriveFolderId) throw new Error('Saved client folder could not be verified');
  return Object.assign({ok:true},brandexAutoProcessFormSubmission(body));
}
/** No fallback parent: use only the checked exact saved client and case identity. */
function brandexAutoResolveCaseFolder(unused, body) {
  var parent = DriveApp.getFolderById(body.clientDriveFolderId);
  brandexAutoValidateDriveFolder(parent.getId());
  brandexAutoAssertPrivateClientDriveFolder(parent);
  if (body.destinationMode === 'case') {
    if (body.driveFolderId === parent.getId()) {
      return {folder:brandexAutoFindOrCreateNamedCaseFolder(parent,body),selectedDestination:true};
    }
    var saved = DriveApp.getFolderById(body.driveFolderId);
    brandexAutoValidateDriveFolder(saved.getId());
    brandexAutoAssertPrivateClientDriveFolder(saved);
    var parents = saved.getParents(), matchingParent = false;
    while (parents.hasNext()) if (parents.next().getId() === parent.getId()) matchingParent = true;
    if (!matchingParent) throw new Error('Saved case folder is outside the verified client folder. Review before generating.');
    var refMatch = /^\\s*(?:[A-Z]+\\s*-?\\s*)?(\\d{1,3})\\s*-\\s*(\\d{1,3})(?=$|[\\s[._-])/i.exec(String(saved.getName() || ''));
    if (refMatch) {
      var expectedCode = String(body.clientCode || '').replace(/\\D/g, '').padStart(3, '0');
      var expectedCase = String(body.caseNo || '').replace(/\\D/g, '').padStart(3, '0');
      if (refMatch[1].padStart(3, '0') !== expectedCode || refMatch[2].padStart(3, '0') !== expectedCase) {
        throw new Error('Saved case folder does not match this exact case identity');
      }
    }
    return {folder:saved, selectedDestination:true};
  }
  if (body.driveFolderId !== parent.getId()) throw new Error('Drive destination conflicts with verified client folder');
  return {folder:brandexAutoFindOrCreateNamedCaseFolder(parent,body),selectedDestination:true};
}
`;
fs.writeFileSync(new URL('../AutoDrive.gs',import.meta.url),result);
