import { buildApplicantChoices } from '@/lib/client-applicants';
import { readAllRows } from '@/lib/read-all-rows';
import { hasSameOrigin } from '@/lib/request-origin';
import { getSupabaseClient, getSupabaseCredentials } from '@/lib/supabase';
import { mapRowToRecord, supabaseDB } from '@/lib/supabase-db';
import { proxyAppsScript } from '@/lib/apps-script-proxy';
import { resolveGenerationDestination } from '@/lib/generation-destination';
import { readBoundedJson, RequestPayloadError } from '@/lib/request-json';
import { previewWriteError } from '@/lib/preview-isolation';
import { READ_ONLY_DATABASE_OPERATIONS } from '@/lib/api-request-transfer';
import { uploadDispatchProof } from '@/lib/dispatch-upload';
import { instrumentApiResponse } from '@/lib/api-timing';
import { driveFolderId } from '@/lib/drive-file-id';
import { saveCaseDriveFolderWithFallback } from '@/lib/supabase-schema-fallback';

export const dynamic = 'force-dynamic';

function invalidPayload(message: string, status = 400) {
  return Response.json({ ok: false, error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function assertDispatchableCases(ids: number[]) {
  if (ids.length < 1 || ids.length > 10 || new Set(ids).size !== ids.length || ids.some(id => !Number.isSafeInteger(id) || id < 1)) {
    throw new Error('Choose 1 to 10 distinct valid cases for dispatch.');
  }
  const { data, error } = await getSupabaseClient().from('trademark_records').select('id,status').in('id', ids);
  if (error) throw new Error(`Could not validate the selected cases: ${error.message}`);
  if ((data || []).length !== ids.length || (data || []).some(row => String(row.status || '').trim().toUpperCase() !== 'APPROVED')) {
    throw new Error('Every selected case must be APPROVED before its proof can be saved.');
  }
}

async function handlePost(request: Request) {
  if (!hasSameOrigin(request)) return invalidPayload('Cross-site requests are not allowed.', 403);

  const { isConfigured, configError } = getSupabaseCredentials();
  if (configError) {
    return invalidPayload(configError, 503);
  }
  if (!isConfigured || !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return invalidPayload('Supabase server access is not configured. Add the server-only Supabase service key in Vercel.', 503);
  }

  let body: Record<string, any>;
  try {
    const value = await readBoundedJson(request, 12 * 1024 * 1024);
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidPayload('Invalid database request.');
    body = value as Record<string, any>;
  } catch (error) {
    return invalidPayload(error instanceof Error ? error.message : 'Invalid database request.', error instanceof RequestPayloadError ? error.status : 400);
  }

  try {
    let result: unknown;
    const isolationError = READ_ONLY_DATABASE_OPERATIONS.has(body.operation) ? null : previewWriteError(process.env, getSupabaseCredentials().url);
    if (isolationError) return invalidPayload(isolationError, 503);
    switch (body.operation) {
      case 'checkConnection':
        result = await supabaseDB.checkConnection();
        break;
      case 'getRecords':
        result = await supabaseDB.getRecords({ includeImageData: body.includeImageData !== false });
        break;
      case 'getRecord':
        if (!Number.isSafeInteger(body.id) || body.id < 1) return invalidPayload('A valid case ID is required.');
        result = await supabaseDB.getRecord(body.id);
        break;
      case 'getCaseNumberRecords':
        result = await supabaseDB.getCaseNumberRecords();
        break;
      case 'getCaseNumberAvailability':
        if (!Number.isSafeInteger(body.clientId) || body.clientId < 1 || typeof body.series !== 'string') return invalidPayload('Select a valid saved client and series.');
        result = await supabaseDB.getCaseNumberAvailability(body.clientId, body.series);
        break;
      case 'bulkGenerateDocuments': {
        if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 50 || !body.ids.every((id: unknown) => Number.isSafeInteger(Number(id)) && Number(id) > 0)) return invalidPayload('Select 1 to 50 valid Supabase cases.');
        const client = getSupabaseClient();
        const { data, error } = await client.from('trademark_records').select('*').in('id', body.ids.map(Number));
        if (error) throw new Error(`Selected Supabase cases could not be loaded: ${error.message}`);
        const rows = new Map((data || []).map(row => [Number(row.id), row]));
        const results = [];
        for (const rawId of body.ids) {
          const id = Number(rawId);
          const row = rows.get(id);
          if (!row) { results.push({ id, ok: false, error: 'Case was not found in Supabase.' }); continue; }
          const record = mapRowToRecord(row);
          const missing = [!record.folder && 'mark/folder', !record.classNo && 'class', !record.appType && 'application type', !record.appName && 'applicant', !record.appTrade && 'trading name', !record.year && 'year', !record.address && 'applicant address', !record.fatherName && 'father name', !record.cnic && 'CNIC', !record.date && 'issue date', !/^\d{1,3}$/.test(record.clientCode || '') && 'client code', !/^[A-Z][A-Z0-9]{0,7}$/.test((record.selectionMenu || '').toUpperCase()) && 'case series', !/^\d{1,3}$/.test(record.caseNo || '') && 'case number'].filter(Boolean);
          if (missing.length) { results.push({ id, ok: false, error: `Missing required Supabase fields: ${missing.join(', ')}.` }); continue; }
          let destination;
          try { destination = await resolveGenerationDestination(id); }
          catch (error) { results.push({ id, ok: false, error: error instanceof Error ? error.message : 'Destination unavailable.' }); continue; }
          const paddedClientCode = String(record.clientCode || '000').replace(/\D/g, '').padStart(3, '0');
          const paddedCaseNo = String(record.caseNo || '001').replace(/\D/g, '').padStart(3, '0');
          const response = await proxyAppsScript({ ...destination, action: 'generateFromFormAuto', category: record.category, selectionMenu: record.selectionMenu, clientCode: paddedClientCode, caseNo: paddedCaseNo, serialNo: record.serialNo || '',
              folder: record.folder, tm: record.tm, classNo: record.classNo, classDesc: record.classDesc, appType: record.appType, appName: record.appName,
              appSo: record.fatherName, appCnic: record.cnic, issueDate: record.issueDate || record.date, expiryDate: record.expiryDate,
              appTrade: record.appTrade, appAdd: record.address, year: record.year, conName: record.conName, conAdd: record.conAddr, noImg: record.noImg || '[NO IMAGE PROVIDED]',
              ...(record.img?.startsWith('data:image/')
                ? { imageBase64: record.img, imageMime: record.img.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' }
                : { img: record.img || '' }) });
          const generated = await response.json().catch(() => null);
          if (!response.ok || generated?.ok !== true) { results.push({ id, ok: false, error: generated?.error || `Document generation failed (${response.status}).` }); continue; }
          const updates: Record<string, unknown> = { serialNo: generated.serialNo };
          if (typeof generated.imageId === 'string' && generated.imageId) updates.img = generated.imageId;
          const generatedFolderId = driveFolderId(generated.folderUrl);
          if (!generatedFolderId) { results.push({ id, ok: false, error: 'Google Apps Script did not return a valid case folder link.' }); continue; }
          const { error: folderError } = await saveCaseDriveFolderWithFallback(client, id, generatedFolderId);
          if (folderError) { results.push({ id, ok: false, error: `Case folder could not be saved: ${folderError.message}` }); continue; }
          try {
            await supabaseDB.updateRecord(id, updates as any);
            const fallbackClass = String(record.classNo || '').replace(/\D/g, '');
            const fallbackBase = `${paddedClientCode}-${paddedCaseNo} ${String(record.folder || 'UNTITLED CASE').toUpperCase()}${fallbackClass ? ` C${fallbackClass}` : ''}`;
            const documentReferences = [
              ...(generated.tm1Url ? [{ name: generated.tm1Name || `${fallbackBase} - TM-1`, type: 'application/vnd.google-apps.document', url: generated.tm1Url }] : []),
              ...(generated.tm48Url ? [{ name: generated.tm48Name || `${fallbackBase} - TM-48`, type: 'application/vnd.google-apps.document', url: generated.tm48Url }] : []),
            ].map(document => ({ record_id: id, file_name: document.name, file_type: document.type, file_url: document.url }));
            documentReferences.push(...(generated.attachments || []).map((attachment: any) => ({ record_id: id, file_name: attachment.name, file_size: attachment.size, file_type: attachment.mimeType, file_url: attachment.url })));
            await supabaseDB.saveDocumentReferences(documentReferences);
            results.push({ id, ok: true, folderUrl: generated.folderUrl, tm1Url: generated.tm1Url, tm48Url: generated.tm48Url });
          } catch (saveError) {
            results.push({ id, ok: false, error: `Google documents were generated, but Supabase update failed: ${saveError instanceof Error ? saveError.message : 'unknown error'}` });
          }
        }
        result = { results };
        break;
      }
      case 'getSeries':
        result = await supabaseDB.getSeries();
        break;
      case 'addSeries':
        if (typeof body.seriesCode !== 'string') return invalidPayload('A valid series code is required.');
        result = await supabaseDB.addSeries(body.seriesCode);
        break;
      case 'updateSeries':
        if (!Number.isSafeInteger(Number(body.id)) || !body.updates || typeof body.updates !== 'object' || Array.isArray(body.updates)) return invalidPayload('A valid series ID and updates are required.');
        result = await supabaseDB.updateSeries(Number(body.id), body.updates);
        break;
      case 'getClientApplicants':
      case 'getClientApplicant': {
        const { clientId, recordId } = body;
        if (!Number.isSafeInteger(clientId) || clientId < 1) return invalidPayload('Choose a valid saved client.');
        const client = getSupabaseClient();
        const columns = 'id,applicant_name,app_type,father_name,cnic,trading_as,address,selection_menu,client_code,case_no' as const;
        if (body.operation === 'getClientApplicant') {
          if (!Number.isSafeInteger(recordId) || recordId < 1) return invalidPayload('Choose a valid applicant source case.');
          const { data, error } = await client.from('trademark_records').select(columns).eq('client_id', clientId).eq('id', recordId).maybeSingle();
          if (error) throw new Error('Could not load this applicant.');
          if (!data?.applicant_name?.trim()) return invalidPayload('Applicant is no longer available for the selected client.', 404);
          result = data;
          break;
        }
        const rows = await readAllRows(before => {
          let query = client.from('trademark_records').select(columns, { count: 'exact' }).eq('client_id', clientId).order('id', { ascending: false }).limit(200);
          if (before !== null) query = query.lt('id', before);
          return query;
        });
        result = buildApplicantChoices(rows);
        break;
      }
      case 'getClients':
        result = await supabaseDB.getClients();
        break;
      case 'addRecord':
        if (!body.record || typeof body.record !== 'object') return invalidPayload('A case record is required.');
        result = await supabaseDB.addRecord(body.record);
        break;
      case 'importRecords':
        if (!Array.isArray(body.records)) return invalidPayload('A case list is required.');
        result = await supabaseDB.importRecords(body.records);
        break;
      case 'updateRecord':
        if (!Number.isSafeInteger(Number(body.id)) || !body.updates || typeof body.updates !== 'object') return invalidPayload('A valid case ID and updates are required.');
        if (body.updates.status === 'DISPATCHED' && typeof body.updates.dispatchedImage === 'string' && body.updates.dispatchedImage.startsWith('data:')) {
          await assertDispatchableCases([Number(body.id)]);
          body.updates = { ...body.updates, ...await uploadDispatchProof(Number(body.id), body.updates, resolveGenerationDestination, proxyAppsScript) };
        }
        result = await supabaseDB.updateRecord(Number(body.id), body.updates);
        break;
      case 'updateRecordWithHistory':
        if (!Number.isSafeInteger(Number(body.id)) || !body.updates || typeof body.updates !== 'object' || typeof body.auditNote !== 'string') return invalidPayload('A valid case ID, updates, and audit note are required.');
        if (typeof body.updates.dispatchedImage === 'string' && body.updates.dispatchedImage.startsWith('data:')) {
          body.updates = { ...body.updates, ...await uploadDispatchProof(Number(body.id), body.updates, resolveGenerationDestination, proxyAppsScript) };
        }
        result = await supabaseDB.updateRecordWithHistory(Number(body.id), body.updates, body.auditNote);
        break;
      case 'deleteRecord':
        if (!Number.isSafeInteger(Number(body.id))) return invalidPayload('A valid case ID is required.');
        result = await supabaseDB.deleteRecord(Number(body.id));
        break;
      case 'bulkUpdateStatus':
        if (!Array.isArray(body.ids) || !body.ids.every((id: unknown) => Number.isSafeInteger(Number(id)) && Number(id) > 0) || typeof body.newStatus !== 'string') return invalidPayload('A valid case selection and workflow status are required.');
        if (body.newStatus === 'DISPATCHED' && typeof body.meta?.dispatchedImage === 'string' && body.meta.dispatchedImage.startsWith('data:')) {
          const ids = body.ids.map(Number);
          await assertDispatchableCases(ids);
          const proofByCase: Record<string, { dispatchedImage: string; dispatchedDocName: string; dispatchedDocType: string }> = {};
          for (const id of ids) proofByCase[String(id)] = await uploadDispatchProof(id, body.meta, resolveGenerationDestination, proxyAppsScript);
          result = await supabaseDB.bulkUpdateStatus(ids, body.newStatus, body.auditNote, { ...body.meta, ...proofByCase[String(ids[0])], proofByCase });
        } else result = await supabaseDB.bulkUpdateStatus(body.ids.map(Number), body.newStatus, body.auditNote, body.meta);
        break;
      case 'bulkAssignClient':
        if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 500 || !body.ids.every((id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0) || !body.clientProfile || typeof body.clientProfile !== 'object' || !Number.isSafeInteger(body.clientProfile.id) || body.clientProfile.id < 1) return invalidPayload('A valid case selection and saved client are required.');
        result = await supabaseDB.bulkAssignClient(body.ids, body.clientProfile);
        break;
      case 'addClient':
        if (!body.client || typeof body.client !== 'object') return invalidPayload('A client profile is required.');
        result = await supabaseDB.addClient(body.client);
        break;
      case 'importClients':
        if (!Array.isArray(body.clients)) return invalidPayload('A client list is required.');
        result = await supabaseDB.importClients(body.clients);
        break;
      case 'ensureClientDriveFolder':
        if (!Number.isSafeInteger(body.id) || body.id < 1) return invalidPayload('A saved client ID is required.');
        result = await supabaseDB.ensureClientDriveFolder(body.id);
        break;
      case 'updateClient':
        if (!Number.isSafeInteger(Number(body.id)) || !body.updates || typeof body.updates !== 'object') return invalidPayload('A valid client ID and updates are required.');
        result = await supabaseDB.updateClient(Number(body.id), body.updates);
        break;
      case 'deleteClient':
        if (!Number.isSafeInteger(Number(body.id))) return invalidPayload('A valid client ID is required.');
        result = await supabaseDB.deleteClient(Number(body.id));
        break;
      case 'getDocumentReferences':
        if (!Number.isSafeInteger(Number(body.recordId))) return invalidPayload('A valid case ID is required.');
        result = await supabaseDB.getDocumentReferences(Number(body.recordId));
        break;
      case 'getHistory':
        if (!Number.isSafeInteger(Number(body.recordId))) return invalidPayload('A valid case ID is required.');
        result = await supabaseDB.getHistory(Number(body.recordId));
        break;
      case 'addHistory':
        if (!Number.isSafeInteger(Number(body.recordId)) || typeof body.status !== 'string' || typeof body.notes !== 'string') return invalidPayload('A valid history entry is required.');
        result = await supabaseDB.addHistory(Number(body.recordId), body.status, body.notes);
        break;
      case 'saveDocumentReferences':
        if (!Array.isArray(body.documents) || !body.documents.every((document: any) => document && typeof document === 'object' && Number.isSafeInteger(Number(document.record_id)))) return invalidPayload('Valid document references are required.');
        result = await supabaseDB.saveDocumentReferences(body.documents);
        break;
      default:
        return invalidPayload('Unknown database operation.');
    }
    return Response.json({ ok: true, result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Supabase request failed.';
    console.error('[Database API] Operation failed:', body.operation, message);
    return invalidPayload(message, 502);
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  return instrumentApiResponse(await handlePost(request), '/api/database', startedAt);
}
