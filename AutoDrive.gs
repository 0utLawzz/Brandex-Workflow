// Generated automatic folder adapter. The legacy generation functions remain unchanged.

function brandexAutoValidateDriveFolder(folderId) {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(String(folderId || ''))) throw new Error('Invalid Drive folder ID');
  // Use the already-authorized Drive service. A live probe showed the deployed
  // identity has EDIT access on all three roots, but UrlFetchApp lacks its grant.
  // Never infer write access from mere visibility or an unknown group role.
  var failure = 'The generation account needs permission to add files to the selected folder';
  try {
    var folder = DriveApp.getFolderById(folderId);
    var email = Session.getEffectiveUser().getEmail();
    if (!email || folder.getId() !== folderId || folder.isTrashed()) throw new Error(failure);
    var permission = String(folder.getAccess(email));
    if (permission !== 'EDIT' && permission !== 'OWNER') throw new Error(failure);
    return { ok:true, folderId:folder.getId(), name:folder.getName(), url:'https://drive.google.com/drive/folders/' + folder.getId() };
  } catch (err) { throw new Error(failure); }
}

function brandexAutoEnsureClientFolder(body, internalTestRootId) {
  var prefix = String(body.clientPrefix || '').trim().toUpperCase();
  var code = String(body.clientCode || '').trim();
  if (!/^[ANX]$/.test(prefix) || !/^\d{1,3}$/.test(code)) throw new Error('Invalid client prefix or code');
  code = code.padStart(3, '0');
  function clean(value) {
    return String(value || '').trim().toUpperCase().replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ');
  }
  var name = clean(body.clientName), city = clean(body.clientCity);
  if (!name || name.length > 160 || city.length > 80) throw new Error('Invalid client folder name');
  var rootId = internalTestRootId || PropertiesService.getScriptProperties().getProperty('CLIENT_DRIVE_ROOT_' + prefix);
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(String(rootId || ''))) throw new Error('Client Drive root is not configured');
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    brandexAutoValidateDriveFolder(rootId);
    var root = DriveApp.getFolderById(rootId);
    brandexAutoAssertPrivateClientDriveFolder(root);
    var iterator = root.getFolders(), matches = [];
    // Accept the established legacy unhyphenated code and canonical hyphenated form.
    var codePattern = new RegExp('^' + prefix + '-?' + code + '(?:\\s|$)', 'i');
    while (iterator.hasNext()) {
      var candidate = iterator.next();
      if (codePattern.test(candidate.getName())) matches.push(candidate);
    }
    // Multiple valid identities can share a code. Use an explicit saved folder
    // only if it belongs to this root and matches the code; never guess.
    if (matches.length > 1 && !body.savedFolderId) throw new Error('Multiple folders match this client code; choose the saved client folder first');
    var existing = body.savedFolderId
      ? matches.filter(function(f) { return f.getId() === body.savedFolderId; })[0] || null
      : matches.length === 1 ? matches[0] : null;
    if (existing && prefix === 'N' && /\b\d{6}(?:\s+C\d{1,2})?\s*$/i.test(existing.getName())) {
      throw new Error('Existing N folder is a legacy case folder; review client association first');
    }
    if (body.savedFolderId && (!existing || existing.getId() !== body.savedFolderId)) throw new Error('Saved client folder conflicts with the configured root; review required');
    if (existing) {
      brandexAutoValidateDriveFolder(existing.getId());
      brandexAutoAssertPrivateClientDriveFolder(existing);
      return {ok:true,folderId:existing.getId(),name:existing.getName(),created:false};
    }
    if (body.lookupOnly === true) return {ok:true,folderId:null,created:false};
    var folderName = prefix + '-' + code + ' ' + name + (city ? ' - ' + city : '');
    var created = root.createFolder(folderName);
    brandexAutoAssertPrivateClientDriveFolder(created);
    return {ok:true,folderId:created.getId(),name:created.getName(),created:true};
  } finally { lock.releaseLock(); }
}

function brandexAutoAssertPrivateClientDriveFolder(folder) {
  var level = folder.getSharingAccess();
  if (level !== DriveApp.Access.PRIVATE) throw new Error('Client folder must be Restricted before saving documents');
}

function brandexAutoGenerateUniqueSerial() {
  var prefix = "PB-ISB-";
  function makeRandom18() {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    var result = "";
    for (var i = 0; i < 18; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  return prefix + makeRandom18();
}

function brandexAutoGetOrCreateClientFolder(parentFolder, rawFolderName) {
  var folderName = (rawFolderName || "UNTITLED").toString()
    .replace(/[\\/:*?"<>|]/g, "_").trim();

  var existing = parentFolder.getFoldersByName(folderName);
  if (existing.hasNext()) {
    var folder = existing.next();
    if (existing.hasNext()) throw new Error('Multiple folders share the name "' + folderName + '". Select an unambiguous destination.');
    brandexAutoAssertPrivateClientDriveFolder(folder);
    return folder;
  }
  var created = parentFolder.createFolder(folderName);
  brandexAutoAssertPrivateClientDriveFolder(created);
  return created;
}

function brandexAutoDriveCaseIdentity(formData) {
  var prefix = String(formData.clientPrefix || 'A').toUpperCase().replace(/[^A-Z0-9]/g, '').substring(0, 8) || 'A';
  var clientCode = String(formData.clientCode || '').replace(/\D/g, '').padStart(3, '0');
  var caseNo = String(formData.caseNo || '').replace(/\D/g, '').padStart(3, '0');
  return prefix + '-' + clientCode + '-' + caseNo;
}

function brandexAutoDriveDocumentName(formData, documentType) {
  return brandexAutoDriveCaseFolderName(formData) + ' - ' + documentType;
}

function brandexAutoDriveCaseFolderName(formData) {
  var identity = brandexAutoDriveCaseIdentity(formData).replace('-', '');
  var mark = String(formData.folder || 'UNTITLED CASE').toUpperCase().replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim();
  var tm = String(formData.tm || '').trim();
  if (!/^\d{6}$/.test(tm)) tm = '';
  var classNo = String(formData.classNo || '').trim();
  if (!/^\d{1,2}$/.test(classNo)) classNo = '';
  return identity + ' ' + mark + (tm ? ' ' + tm : '') + (classNo ? ' C' + classNo : '');
}

function brandexAutoFindOrCreateNamedCaseFolder(parent, formData, lookupOnly) {
  var canonical = brandexAutoDriveCaseFolderName(formData);
  var identity = brandexAutoDriveCaseIdentity(formData);
  var stem = identity.replace('-', '');
  var series = String(formData.selectionMenu || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  var legacyStem = series ? series + stem.slice(stem.indexOf('-') - 3) : stem;
  var suffix = canonical.slice(stem.length);
  var exactNames = [canonical, identity, identity + suffix, legacyStem + suffix];
  // When a TM number was assigned later, a previously named folder without
  // that number is a valid candidate only if the other identity fields agree.
  if (/^\d{6}$/.test(String(formData.tm || '').trim())) {
    var noTm = brandexAutoDriveCaseFolderName(Object.assign({}, formData, {tm:''})).slice(stem.length);
    exactNames.push(stem + noTm, identity + noTm, legacyStem + noTm);
  }
  var accepted = {}, stems = [stem, identity, legacyStem];
  exactNames.forEach(function(n) { accepted[n.toUpperCase()] = true; });
  var matches = [], conflicting = [];
  var it = parent.getFolders();
  while (it.hasNext()) {
    var f = it.next(), n = String(f.getName()).toUpperCase().replace(/\s+/g, ' ').trim();
    if (accepted[n]) matches.push(f);
    else if (stems.some(function(s) { return n === s || n.indexOf(s + ' ') === 0; })) conflicting.push(f);
  }
  if (matches.length > 1 || conflicting.length) throw new Error('Multiple or conflicting folders share this case reference. Review before generating.');
  if (lookupOnly && matches.length === 0) return null;
  var folder = matches.length === 1 ? matches[0] : parent.createFolder(canonical);
  brandexAutoAssertPrivateClientDriveFolder(folder);
  return folder;
}

function brandexAutoSaveAdditionalFiles(caseFolder, files, formData) {
  if (!files) return [];
  if (!Array.isArray(files) || files.length > 10) throw new Error("Attach no more than 10 files");

  // BEGIN GENERATED ATTACHMENT TYPES
  var allowedTypes = {"application/pdf":true,"image/jpeg":true,"image/png":true,"application/vnd.ms-excel":true,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":true};
  // END GENERATED ATTACHMENT TYPES
  var totalBytes = 0;
  var saved = [];
  var caseKey = brandexAutoDriveCaseIdentity(formData);

  files.forEach(function(item) {
    if (!item || !allowedTypes[item.mimeType] || typeof item.name !== "string" || typeof item.dataUrl !== "string") {
      throw new Error("An attachment has an unsupported type or invalid content");
    }
    var match = item.dataUrl.match(/^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/);
    if (!match || match[1] !== item.mimeType) throw new Error("An attachment could not be decoded");

    var bytes = Utilities.base64Decode(match[2]);
    if (bytes.length > 4 * 1024 * 1024) throw new Error("Each attachment must be 4 MB or smaller");
    totalBytes += bytes.length;
    if (totalBytes > 8 * 1024 * 1024) throw new Error("Combined attachments must be 8 MB or smaller");

    var safeOriginalName = item.name.replace(/[\\/:*?"<>|]/g, "_").trim() || "attachment";
    var storedName = caseKey + "_" + safeOriginalName;
    var file = brandexAutoSaveVersionedBlob(caseFolder, storedName, Utilities.newBlob(bytes, item.mimeType, storedName));
    saved.push({ name: item.name, mimeType: item.mimeType, size: bytes.length, fileId: file.getId(), url: file.getUrl() });
  });

  return saved;
}

function brandexAutoProcessFormSubmission(data) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var serial = data.serialNo || brandexAutoGenerateUniqueSerial(null);
    var input = Object.assign({}, data, { serialNo: serial });
    var processResult = brandexAutoProcessRowAndReturnLinks(
      MAIN_FOLDER_ID, TM1_TEMPLATE_ID, TM48_TEMPLATE_ID, input
    );

    return {
      serialNo: serial,
      imageId: processResult.imageId || '',
      folderUrl: processResult.folderUrl,
      tm1Url: processResult.tm1Url,
      tm48Url: processResult.tm48Url,
      tm1Name: processResult.tm1Name || '',
      tm48Name: processResult.tm48Name || '',
      attachments: processResult.attachments || [],
      imageWarning: processResult.imageWarning
    };
  } catch (procErr) {
    throw procErr;
  } finally {
    lock.releaseLock();
  }
}

function brandexAutoProcessRowAndReturnLinks(mainFolderId, tm1TemplateId, tm48TemplateId, formData) {
  var rowData = formData;
  if (!rowData.goodsServices) {
    var classNumber = rowData.classNo ? parseInt(String(rowData.classNo).replace(/\D/g, ""), 10) : 0;
    rowData.goodsServices = classNumber >= 1 && classNumber <= 34 ? "GOODS" : "SERVICES";
  }
  if (rowData.date === undefined || !rowData.date) rowData.date = Utilities.formatDate(new Date(), "Asia/Karachi", "EEEE, dd MMMM yyyy");
  brandexAutoValidateRequiredData(rowData);

  if (!rowData.serialNo || rowData.serialNo.toString().trim() === "") {
    rowData.serialNo = brandexAutoGenerateUniqueSerial();
  }
  if (!rowData.date) {
    rowData.date = Utilities.formatDate(new Date(), "Asia/Karachi", "EEEE, dd MMMM yyyy");
  }

  var resolved = brandexAutoResolveCaseFolder(mainFolderId, formData);
  var selectedDestination = resolved.selectedDestination;
  var newFolder = resolved.folder;
  rowData.driveFolderId = newFolder.getId();

  var logoFolder = selectedDestination ? brandexAutoGetOrCreateClientFolder(newFolder, 'Logo') : newFolder;
  var documentsFolder = selectedDestination ? brandexAutoGetOrCreateClientFolder(newFolder, 'Documents') : newFolder;
  if (selectedDestination) brandexAutoGetOrCreateClientFolder(newFolder, 'Dispatch');
  var imageId = "";
  var tmImageBlob = null;
  var imageWarning = "";

  if (formData && formData.imageBase64) {
    try {
      var base64 = formData.imageBase64.split(",")[1];
      var bytes  = Utilities.base64Decode(base64);
      var ext = "jpg";
      if (formData.imageMime) {
        if (formData.imageMime.indexOf("png") !== -1) ext = "png";
        else if (formData.imageMime.indexOf("gif") !== -1) ext = "gif";
        else if (formData.imageMime.indexOf("webp") !== -1) ext = "webp";
      }
      var safeName = (rowData.folder || "trademark").toString().replace(/[\\/:*?"<>|]/g, "_").trim();
      var imageFileName = String(formData.imageName || safeName + '_logo.' + ext).replace(/[\\/:*?"<>|]/g, '_').trim();

      var blob = Utilities.newBlob(bytes, formData.imageMime || "image/jpeg", imageFileName);
      var file = brandexAutoSaveVersionedBlob(logoFolder, imageFileName, blob);
      imageId = file.getId();
      tmImageBlob = blob;

      Logger.log("Image saved in folder: " + newFolder.getName() + " | File: " + imageFileName);
    } catch (imgErr) {
      throw new Error('Logo could not be saved. Original files were preserved. ' + imgErr);
    }
  } else if (rowData.img) {
    imageId = brandexAutoNormalizedDriveFileId(rowData.img);
    tmImageBlob = brandexAutoGetImageFromDriveId(imageId);
    if (!tmImageBlob) throw new Error('The saved logo could not be read. Reattach it or explicitly remove it before generation.');
  }

  if (imageId) rowData.img = 'https://drive.google.com/file/d/' + imageId + '/view';

  var mergeData = brandexAutoBuildCanonicalMergeData(rowData);

  var tm1Doc = null, tm48Doc = null;
  if (tm1TemplateId) {
    tm1Doc = brandexAutoGenerateWordDocReturn(tm1TemplateId, documentsFolder, brandexAutoDriveDocumentName(rowData, 'TM-1'),
      mergeData, tmImageBlob, "{{IMAGE}}", rowData.noImg, "TM1_TEMPLATE_ID");
  }
  if (tm48TemplateId) {
    tm48Doc = brandexAutoGenerateWordDocReturn(tm48TemplateId, documentsFolder, brandexAutoDriveDocumentName(rowData, 'TM-48'),
      mergeData, tmImageBlob, "{{IMAGE}}", rowData.noImg, "TM48_TEMPLATE_ID");
  }

  var attachments = brandexAutoSaveAdditionalFiles(documentsFolder, formData && formData.additionalFiles, formData || {});

  return {
    folderUrl: newFolder.getUrl(),
    tm1Url: tm1Doc ? tm1Doc.getUrl() : null,
    tm48Url: tm48Doc ? tm48Doc.getUrl() : null,
    tm1Name: tm1Doc ? tm1Doc.getName() : '',
    tm48Name: tm48Doc ? tm48Doc.getName() : '',
    attachments: attachments,
    imageId: imageId || rowData.img || '',
    imageWarning: imageWarning
  };
}

function brandexAutoSha256Bytes(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(function(b) {
    return ('0' + ((b + 256) % 256).toString(16)).slice(-2);
  }).join('');
}

function brandexAutoSingleNamedFile(folder, name) {
  var matches = folder.getFilesByName(name);
  if (!matches.hasNext()) return null;
  var file = matches.next();
  if (matches.hasNext()) throw new Error('Multiple files share the name "' + name + '". Review the folder before retrying.');
  return file;
}

function brandexAutoVersionedFileName(name, version) {
  if (version === 1) return name;
  var dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) + ' (' + version + ')' + name.slice(dot) : name + ' (' + version + ')';
}

function brandexAutoSaveVersionedBlob(folder, name, blob) {
  var hash = brandexAutoSha256Bytes(blob.getBytes());
  for (var version = 1; version <= 1000; version++) {
    var candidate = brandexAutoVersionedFileName(name, version);
    var file = brandexAutoSingleNamedFile(folder, candidate);
    if (file) {
      if (file.getMimeType() === blob.getContentType() && file.getSize() <= 8 * 1024 * 1024 && brandexAutoSha256Bytes(file.getBlob().getBytes()) === hash) return file;
    } else return folder.createFile(blob.setName(candidate));
  }
  throw new Error('Too many file versions. Review the case folder.');
}

function brandexAutoGenerateWordDocReturn(templateId, folder, docName, mergeData, imageBlob, imagePlaceholder, fallbackText, templateLabel) {
  var template = DriveApp.getFileById(templateId);
  var fields = {};
  // Saving generated references changes bookkeeping time without changing application content.
  Object.keys(mergeData).sort().forEach(function(key) { if (key !== '{{UPDATED_AT}}') fields[key] = mergeData[key]; });
  var signature = brandexAutoSha256Bytes(Utilities.newBlob(JSON.stringify({
    generatorVersion: 2,
    template: templateId, templateUpdatedAt: template.getLastUpdated().toISOString(),
    fields: fields, image: imageBlob ? brandexAutoSha256Bytes(imageBlob.getBytes()) : '',
    placeholder: imagePlaceholder, fallback: fallbackText || ''
  }), 'application/json').getBytes());
  var marker = 'BRANDEX_GENERATED_V1:' + signature;
  var doc = null;
  for (var version = 1; version <= 1000; version++) {
    var candidate = brandexAutoVersionedFileName(docName, version);
    var existing = brandexAutoSingleNamedFile(folder, candidate);
    if (existing) {
      if (existing.getDescription() === marker) return existing;
    } else { doc = template.makeCopy(candidate, folder); break; }
  }
  if (!doc) throw new Error('Too many document versions. Review the case folder.');
  var document = DocumentApp.openById(doc.getId());
  var body = document.getBody();
  brandexAutoReplaceMergeTagsInDocument(document, body, mergeData);
  if (imageBlob) {
    if (!brandexAutoReplaceTextWithImage(body, imagePlaceholder, imageBlob)) body.replaceText(brandexAutoEscapeRegex(imagePlaceholder), fallbackText || '[IMAGE FAILED]');
  } else body.replaceText(brandexAutoEscapeRegex(imagePlaceholder), fallbackText || '[NO IMAGE PROVIDED]');
  document.saveAndClose();
  doc.setDescription(marker);
  return doc;
}

function brandexAutoReplaceMergeTagsInDocument(document, body, mergeData) {
  var containers = [body];
  if (typeof document.getHeader === 'function') {
    var header = document.getHeader();
    if (header) containers.push(header);
  }
  if (typeof document.getFooter === 'function') {
    var footer = document.getFooter();
    if (footer) containers.push(footer);
  }
  if (typeof document.getFootnotes === 'function') {
    var footnotes = document.getFootnotes() || [];
    for (var i = 0; i < footnotes.length; i++) {
      var fnContents = footnotes[i] && typeof footnotes[i].getFootnoteContents === 'function' ? footnotes[i].getFootnoteContents() : null;
      if (fnContents) containers.push(fnContents);
    }
  }
  for (var c = 0; c < containers.length; c++) {
    var container = containers[c];
    for (var key in mergeData) {
      if (!Object.prototype.hasOwnProperty.call(mergeData, key)) continue;
      var value = (mergeData[key] === undefined || mergeData[key] === null ? '' : mergeData[key]).toString();
      container.replaceText(brandexAutoMergeTagPattern(key), value);
    }
  }
}

function brandexAutoMergeTagPattern(tag) {
  var match = String(tag || '').match(/^\{\{(.+)\}\}$/);
  if (!match) return brandexAutoEscapeRegex(String(tag || ''));
  return '\\{\\{\\s*' + brandexAutoEscapeRegex(match[1].trim()) + '\\s*\\}\\}';
}

function brandexAutoValidateRequiredData(rowData) {
  var missing = [];
  if (!rowData.folder)  missing.push("mark/folder");
  if (!rowData.classNo) missing.push("class");
  if (!rowData.appType) missing.push("application type");
  if (!rowData.appName) missing.push("applicant");

  if (missing.length > 0) {
    throw new Error("Missing required case fields: " + missing.join(", "));
  }
}

function brandexAutoNormalizedDriveFileId(value) {
  var text = String(value || '').trim();
  if (/^[A-Za-z0-9_-]{10,200}$/.test(text)) return text;
  if (!/^https:\/\/(drive|docs)\.google\.com\//.test(text)) return '';
  var match = text.match(/\/d\/([A-Za-z0-9_-]{10,200})(?:[/?#]|$)/) || text.match(/[?&]id=([A-Za-z0-9_-]{10,200})(?:[&#]|$)/);
  return match ? match[1] : '';
}

function brandexAutoGetImageFromDriveId(imageId) {
  try {
    if (!imageId || imageId.toString().trim() === "") return null;
    var cleanId = brandexAutoNormalizedDriveFileId(imageId);
    if (!cleanId) return null;
    var file = DriveApp.getFileById(cleanId);
    var mimeType = file.getMimeType();
    if (!mimeType.startsWith("image/")) return null;
    return file.getBlob();
  } catch (error) {
    Logger.log("getImageFromDriveId error: " + error.toString());
    return null;
  }
}

function brandexAutoReplaceTextWithImage(body, placeholder, imageBlob) {
  try {
    var searchResult = body.findText(brandexAutoEscapeRegex(placeholder));
    if (!searchResult) return false;

    var textElement = searchResult.getElement();
    var parent      = textElement.getParent();
    var childIndex  = parent.getChildIndex(textElement);

    parent.removeChild(textElement);
    var image = parent.insertInlineImage(childIndex, imageBlob);
    var width = image.getWidth(), height = image.getHeight();
    if (!(width > 0 && height > 0)) throw new Error('Logo dimensions are invalid');
    var scale = Math.min(1, 200 / width, 200 / height);
    image.setWidth(Math.max(1, Math.round(width * scale)));
    image.setHeight(Math.max(1, Math.round(height * scale)));
    return true;
  } catch (error) {
    Logger.log("replaceTextWithImage error: " + error.toString());
    throw new Error('Logo could not be inserted into the generated document. ' + error);
  }
}

function brandexAutoEscapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

var brandexAutoCASE_MERGE_FIELDS = [{"tag":"SERIAL","api":"serialNo","record":"serialNo","storage":"serial_no"},{"tag":"TM","api":"tm","record":"tm","storage":"trademark_no"},{"tag":"CLASS","api":"classNo","record":"classNo","storage":"class_no"},{"tag":"CLASS_DESC","api":"classDesc","record":"classDesc","storage":"class_desc"},{"tag":"APP_TYPE","api":"appType","record":"appType","storage":"app_type"},{"tag":"APP_NAME","api":"appName","record":"appName","storage":"applicant_name"},{"tag":"APP_SO","api":"appSo","record":"fatherName","storage":"father_name"},{"tag":"APP_CNIC","api":"appCnic","record":"cnic","storage":"cnic"},{"tag":"ISSUE_DATE","api":"issueDate","record":"issueDate","storage":"issue_date"},{"tag":"EXPIRY_DATE","api":"expiryDate","record":"expiryDate","storage":"expiry_date"},{"tag":"FILING_DATE","api":"filingDate","record":"filingDate","storage":"filing_date; actual application filing date"},{"tag":"APP_TRADE","api":"appTrade","record":"appTrade","storage":"trading_as"},{"tag":"APP_ADD","api":"appAdd","record":"address","storage":"address"},{"tag":"YEAR","api":"year","record":"year","storage":"usage_year"},{"tag":"CON_NAME","api":"conName","record":"conName","storage":"consultant_name"},{"tag":"CON_ADD","api":"conAdd","record":"conAddr","storage":"consultant_addr"},{"tag":"GOODS_SERVICES","api":"goodsServices","record":"goodsServices","storage":"derived from numeric class"},{"tag":"DATE","api":"date","record":"generationDate","storage":"generation timestamp; not application issue_date"},{"tag":"FOLDER","api":"folder","record":"folder","storage":"mark_name"},{"tag":"CLIENT_ID","api":"clientId","record":"clientId","storage":"client_id"},{"tag":"CLIENT_CODE","api":"clientCode","record":"clientCode","storage":"client_code"},{"tag":"CASE_NO","api":"caseNo","record":"caseNo","storage":"case_no"},{"tag":"SERIES","api":"selectionMenu","record":"selectionMenu","storage":"selection_menu"},{"tag":"CATEGORY","api":"category","record":"category","storage":"category"},{"tag":"STATUS","api":"status","record":"status","storage":"status"},{"tag":"LEGAL_STAGE","api":"filingProcess","record":"filingProcess","storage":"filing_process"},{"tag":"TRACKING_ID","api":"trackingId","record":"trackingId","storage":"tracking_id"},{"tag":"NOTES","api":"notes","record":"notes","storage":"notes (decoded)"},{"tag":"NO_IMAGE_TEXT","api":"noImg","record":"noImg","storage":"notes (encoded companion)"},{"tag":"DISPATCH_DATE","api":"dispatchedDate","record":"dispatchedDate","storage":"dispatched_date"},{"tag":"DISPATCH_NOTE","api":"dispatchedNote","record":"dispatchedNote","storage":"dispatched_note"},{"tag":"DELIVERY_DATE","api":"deliveredDate","record":"deliveredDate","storage":"delivered_date"},{"tag":"RECEIVER","api":"receiverName","record":"receiverName","storage":"receiver_name"},{"tag":"CLIENT_PREFIX","api":"clientPrefix","record":"clientPrefix","storage":"clients.client_prefix"},{"tag":"CLIENT_NAME","api":"clientName","record":"clientName","storage":"clients.name"},{"tag":"CLIENT_CITY","api":"clientCity","record":"clientCity","storage":"clients.city"},{"tag":"CLIENT_FOLDER_REFERENCE","api":"clientFolderReference","record":"clientFolderReference","storage":"clients.folder_reference"},{"tag":"DRIVE_FOLDER_ID","api":"driveFolderId","record":"driveFolderId","storage":"drive_folder_id"},{"tag":"RECORD_ID","api":"recordId","record":"id","storage":"id"},{"tag":"LOGO_URL","api":"img","record":"img","storage":"logo_url; IMAGE is the binary placeholder"},{"tag":"DISPATCH_PROOF_URL","api":"dispatchedImage","record":"dispatchedImage","storage":"trademark_documents.file_url"},{"tag":"DISPATCH_DOCUMENT_ID","api":"dispatchDocumentId","record":"dispatchDocumentId","storage":"dispatch_document_id"},{"tag":"DISPATCH_PROOF_NAME","api":"dispatchedDocName","record":"dispatchedDocName","storage":"trademark_documents.file_name"},{"tag":"DISPATCH_PROOF_TYPE","api":"dispatchedDocType","record":"dispatchedDocType","storage":"trademark_documents.file_type"},{"tag":"RECEIPT_URL","api":"receiptImage","record":"receiptImage","storage":"receipt_image"},{"tag":"CREATED_AT","api":"createdAt","record":"createdAt","storage":"created_at"},{"tag":"UPDATED_AT","api":"updatedAt","record":"updatedAt","storage":"updated_at"}];

function brandexAutoBuildCanonicalMergeData(row) {
  var result = {};
  brandexAutoCASE_MERGE_FIELDS.forEach(function(field) {
    var value = row[field.api];
    if (value === undefined) value = row[field.record];
    result['{{' + field.tag + '}}'] = value === undefined || value === null ? '' : String(value);
  });
  return result;
}

/** Read the actual direct case folders. No files/folders are created or modified. */
function brandexAutoListOccupiedCaseNumbers(body, internalTestRootId) {
  var code = String(body.clientCode || '').trim();
  if (!/^\d{1,3}$/.test(code)) throw new Error('Invalid client code');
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
    var m = /^\s*(?:[A-Z]+\s*-?\s*)?(\d{1,3})\s*-\s*(\d{1,3})(?=$|[\s[._-])/i.exec(f.getName());
    if (!m || m[1].padStart(3,'0') !== code || Number(m[2]) < 1) continue;
    seen[m[2].padStart(3,'0')] = true;
  }
  return {ok:true, folderId:parent.getId(), caseNumbers:Object.keys(seen).sort()};
}

/** Verify the persisted client root before acquiring the generation lock. */
function brandexAutoGenerate(body, internalTestRootId) {
  if (!body.clientDriveFolderId || !body.driveFolderId || !/^[ANX]$/.test(String(body.clientPrefix || '')) ||
      !/^\d{1,3}$/.test(String(body.clientCode || '')) || !/^\d{1,3}$/.test(String(body.caseNo || '')) ||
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
    var refMatch = /^\s*(?:[A-Z]+\s*-?\s*)?(\d{1,3})\s*-\s*(\d{1,3})(?=$|[\s[._-])/i.exec(String(saved.getName() || ''));
    if (refMatch) {
      var expectedCode = String(body.clientCode || '').replace(/\D/g, '').padStart(3, '0');
      var expectedCase = String(body.caseNo || '').replace(/\D/g, '').padStart(3, '0');
      if (refMatch[1].padStart(3, '0') !== expectedCode || refMatch[2].padStart(3, '0') !== expectedCase) {
        throw new Error('Saved case folder does not match this exact case identity');
      }
    }
    return {folder:saved, selectedDestination:true};
  }
  if (body.driveFolderId !== parent.getId()) throw new Error('Drive destination conflicts with verified client folder');
  return {folder:brandexAutoFindOrCreateNamedCaseFolder(parent,body),selectedDestination:true};
}
