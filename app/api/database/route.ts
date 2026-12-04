import { getSupabaseClient, getSupabaseCredentials } from '@/lib/supabase';
import { listLocalMockRecords, mapRowToRecord, supabaseDB } from '@/lib/supabase-db';
import { proxyAppsScript } from '@/lib/apps-script-proxy';
import { standaloneDB } from '@/lib/standalone-db';

export const dynamic = 'force-dynamic';

function hasSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const host = forwardedHost || request.headers.get('host');
    const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const proto = forwardedProto || new URL(request.url).protocol.replace(':', '');
    const originUrl = new URL(origin);
    return Boolean(
      host &&
      originUrl.host === host &&
      (originUrl.protocol === `${proto}:` || originUrl.protocol === 'https:')
    );
  } catch {
    return false;
  }
}

const ALLOWED_WORKFLOW_STATUSES = new Set([
  'PENDING',
  'IN REVIEW',
  'APPROVED',
  'REJECTED',
  'DISPATCHED',
  'DELIVERED',
]);

function isValidSafeProofOrMediaUrl(value: unknown, allowDriveId = false): boolean {
  if (value === undefined || value === null || value === '') return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) return true;
  if (/^data:application\/pdf;base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) return true;
  if (allowDriveId && /^[-A-Za-z0-9_]{10,128}$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function invalidPayload(message: string, status = 400) {
  return Response.json({ ok: false, error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!hasSameOrigin(request)) return invalidPayload('Cross-site requests are not allowed.', 403);

  const { isConfigured } = getSupabaseCredentials();

  let body: Record<string, any>;
  try {
    const length = Number(request.headers.get('content-length') || 0);
    if (length > 16 * 1024 * 1024) return invalidPayload('Database request is too large.', 413);
    const value: unknown = await request.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidPayload('Invalid database request.');
    body = value as Record<string, any>;
  } catch {
    return invalidPayload('Invalid database request.');
  }

  try {
    let result: unknown;
    switch (body.operation) {
      case 'checkConnection':
        result = await supabaseDB.checkConnection();
        break;
      case 'getRecords':
        result = await supabaseDB.getRecords();
        break;
      case 'bulkGenerateDocuments': {
        if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 50 || !body.ids.every((id: unknown) => Number.isSafeInteger(Number(id)) && Number(id) > 0)) return invalidPayload('Select 1 to 50 valid Supabase cases.');
        const recordsById = new Map<number, ReturnType<typeof mapRowToRecord>>();
        if (isConfigured && process.env.SUPABASE_SERVICE_ROLE_KEY) {
          const client = getSupabaseClient();
          const { data, error } = await client.from('trademark_records').select('*').in('id', body.ids.map(Number));
          if (error) throw new Error(`Selected Supabase cases could not be loaded: ${error.message}`);
          for (const row of data || []) {
            recordsById.set(Number(row.id), mapRowToRecord(row));
          }
        } else {
          for (const rec of listLocalMockRecords()) {
            recordsById.set(Number(rec.id), rec);
          }
        }
        const results = [];
        for (const rawId of body.ids) {
          const id = Number(rawId);
          const record = recordsById.get(id);
          if (!record) { results.push({ id, ok: false, error: 'Case was not found in Supabase.' }); continue; }
          const missing = [!record.folder && 'mark/folder', !record.classNo && 'class', !record.appType && 'application type', !record.appName && 'applicant', !record.appTrade && 'trading name', !record.year && 'year', !record.address && 'applicant address', !record.fatherName && 'father name', !record.cnic && 'CNIC', !record.date && 'issue date', !/^\d{1,3}$/.test(record.clientCode || '') && 'client code', !/^[A-Z][A-Z0-9]{0,7}$/.test((record.selectionMenu || '').toUpperCase()) && 'case series', !/^\d{1,3}$/.test(record.caseNo || '') && 'case number'].filter(Boolean);
          if (missing.length) { results.push({ id, ok: false, error: `Missing required Supabase fields: ${missing.join(', ')}.` }); continue; }
          const response = await proxyAppsScript({ action: 'generateFromForm', category: record.category, selectionMenu: record.selectionMenu, clientCode: record.clientCode, caseNo: record.caseNo, serialNo: record.serialNo || '',
              folder: record.folder, tm: record.tm, classNo: record.classNo, classDesc: record.classDesc, appType: record.appType, appName: record.appName,
              appSo: record.fatherName, appCnic: record.cnic, issueDate: record.issueDate || record.date, expiryDate: record.expiryDate,
              appTrade: record.appTrade, appAdd: record.address, year: record.year, conName: record.conName, conAdd: record.conAddr, noImg: record.noImg || '[NO IMAGE PROVIDED]',
              ...(record.img?.startsWith('data:image/')
                ? { imageBase64: record.img, imageMime: record.img.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' }
                : { img: record.img || '' }) });
          const generated = await response.json().catch(() => null);
          if (!response.ok || generated?.ok !== true) { results.push({ id, ok: false, error: generated?.error || `Document generation failed (${response.status}).` }); continue; }
          const updates: Record<string, unknown> = { serialNo: generated.serialNo };
          try {
            await supabaseDB.updateRecord(id, updates as any);
            const documentReferences = [
              ...(generated.tm1Url ? [{ name: `${record.folder} - TM-1`, type: 'application/vnd.google-apps.document', url: generated.tm1Url }] : []),
              ...(generated.tm48Url ? [{ name: `${record.folder} - TM-48`, type: 'application/vnd.google-apps.document', url: generated.tm48Url }] : []),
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
      case 'getClients':
        result = await supabaseDB.getClients();
        break;
      case 'addRecord':
        if (!body.record || typeof body.record !== 'object' || Array.isArray(body.record)) return invalidPayload('A case record is required.');
        if (!isValidSafeProofOrMediaUrl(body.record.img, true) ||
            !isValidSafeProofOrMediaUrl(body.record.dispatchedImage) ||
            !isValidSafeProofOrMediaUrl(body.record.receiptImage)) {
          return invalidPayload('Case attachments must use PNG, JPEG, WEBP, GIF, PDF, or HTTPS URLs.');
        }
        result = await supabaseDB.addRecord(body.record);
        break;
      case 'importRecords':
        if (!Array.isArray(body.records) || body.records.length > 5000 || body.records.some((r: unknown) => !r || typeof r !== 'object' || Array.isArray(r))) {
          return invalidPayload('Provide a valid list of up to 5,000 case records.');
        }
        result = await supabaseDB.importRecords(body.records);
        break;
      case 'updateRecord':
        if (!Number.isSafeInteger(Number(body.id)) || Number(body.id) < 1 || !body.updates || typeof body.updates !== 'object' || Array.isArray(body.updates)) {
          return invalidPayload('A valid case ID and updates are required.');
        }
        if (!isValidSafeProofOrMediaUrl(body.updates.img, true) ||
            !isValidSafeProofOrMediaUrl(body.updates.dispatchedImage) ||
            !isValidSafeProofOrMediaUrl(body.updates.receiptImage)) {
          return invalidPayload('Uploaded receipts and logos must be PNG, JPEG, WEBP, GIF, PDF, or HTTPS URLs.');
        }
        result = await supabaseDB.updateRecord(Number(body.id), body.updates);
        break;
      case 'updateRecordWithHistory':
        if (!Number.isSafeInteger(Number(body.id)) || !body.updates || typeof body.updates !== 'object' || typeof body.auditNote !== 'string') return invalidPayload('A valid case ID, updates, and audit note are required.');
        result = await supabaseDB.updateRecordWithHistory(Number(body.id), body.updates, body.auditNote);
        break;
      case 'deleteRecord':
        if (!Number.isSafeInteger(Number(body.id)) || Number(body.id) < 1) return invalidPayload('A valid case ID is required.');
        result = await supabaseDB.deleteRecord(Number(body.id));
        break;
      case 'bulkUpdateStatus': {
        if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 100 ||
            !body.ids.every((id: unknown) => Number.isSafeInteger(Number(id)) && Number(id) > 0) ||
            typeof body.newStatus !== 'string') {
          return invalidPayload('Select 1 to 100 valid cases and a workflow status.');
        }
        const normalizedStatus = body.newStatus.trim().toUpperCase();
        if (!ALLOWED_WORKFLOW_STATUSES.has(normalizedStatus)) {
          return invalidPayload('Invalid workflow status.');
        }
        if (body.meta !== undefined && (typeof body.meta !== 'object' || body.meta === null || Array.isArray(body.meta))) {
          return invalidPayload('Invalid status metadata.');
        }
        if (body.meta && (!isValidSafeProofOrMediaUrl(body.meta.dispatchedImage) || !isValidSafeProofOrMediaUrl(body.meta.receiptImage))) {
          return invalidPayload('Proof attachments must be PNG, JPEG, WEBP, GIF, PDF, or HTTPS URLs.');
        }
        result = await supabaseDB.bulkUpdateStatus(body.ids.map(Number), normalizedStatus, body.auditNote, body.meta);
        break;
      }
      case 'bulkAssignClient':
        if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 100 ||
            !body.ids.every((id: unknown) => Number.isSafeInteger(Number(id)) && Number(id) > 0) ||
            !body.clientProfile || typeof body.clientProfile !== 'object' || Array.isArray(body.clientProfile)) {
          return invalidPayload('Select 1 to 100 valid cases and a valid client.');
        }
        result = await supabaseDB.bulkAssignClient(body.ids.map(Number), body.clientProfile);
        break;
      case 'addClient':
        if (!body.client || typeof body.client !== 'object' || Array.isArray(body.client)) return invalidPayload('A client profile is required.');
        result = await supabaseDB.addClient(body.client);
        break;
      case 'importClients':
        if (!Array.isArray(body.clients) || body.clients.length > 5000 || body.clients.some((c: unknown) => !c || typeof c !== 'object' || Array.isArray(c))) {
          return invalidPayload('Provide a valid list of up to 5,000 client profiles.');
        }
        result = await supabaseDB.importClients(body.clients);
        break;
      case 'updateClient':
        if (!Number.isSafeInteger(Number(body.id)) || Number(body.id) < 1 || !body.updates || typeof body.updates !== 'object' || Array.isArray(body.updates)) {
          return invalidPayload('A valid client ID and updates are required.');
        }
        result = await supabaseDB.updateClient(Number(body.id), body.updates);
        break;
      case 'deleteClient':
        if (!Number.isSafeInteger(Number(body.id)) || Number(body.id) < 1) return invalidPayload('A valid client ID is required.');
        result = await supabaseDB.deleteClient(Number(body.id));
        break;
      case 'getDocumentReferences':
        if (!Number.isSafeInteger(Number(body.recordId))) return invalidPayload('A valid case ID is required.');
        result = await supabaseDB.getDocumentReferences(Number(body.recordId));
        break;
      case 'getHistory':
        if (!Number.isSafeInteger(Number(body.recordId)) || Number(body.recordId) < 1) return invalidPayload('A valid case ID is required.');
        result = await supabaseDB.getHistory(Number(body.recordId));
        break;
      case 'addHistory':
        if (!Number.isSafeInteger(Number(body.recordId)) || Number(body.recordId) < 1 || typeof body.status !== 'string' || typeof body.notes !== 'string') {
          return invalidPayload('A valid history entry is required.');
        }
        result = await supabaseDB.addHistory(Number(body.recordId), body.status, body.notes);
        break;
      case 'saveDocumentReferences':
        if (!Array.isArray(body.documents) || !body.documents.every((document: any) => document && typeof document === 'object' && !Array.isArray(document) && Number.isSafeInteger(Number(document.record_id)) && Number(document.record_id) >= 1)) {
          return invalidPayload('Valid document references are required.');
        }
        result = await supabaseDB.saveDocumentReferences(body.documents);
        break;
      case 'getBackupSnapshot':
        result = await supabaseDB.getBackupSnapshot();
        break;
      case 'restoreBackupJSON':
        if (typeof body.json !== 'string' || body.json.length > 10 * 1024 * 1024) return invalidPayload('A valid backup file is required.', 413);
        result = await supabaseDB.restoreBackupJSON(body.json);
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
