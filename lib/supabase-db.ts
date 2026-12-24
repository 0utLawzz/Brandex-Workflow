import type { ApplicantChoice, ApplicantSnapshot } from './client-applicants';
import { formatSupabaseConnectionError, getSupabaseClient, getSupabaseCredentials } from './supabase';
import { standaloneDB, RecordItem, ClientProfile, HistoryLog, DocumentAttachment } from './standalone-db';
import { CASE_SELECT_WITH_PROOF, mapDispatchProofFromRow, decodeCaseNotesAndNoImage, decodeStage1MetaFromNotes, encodeCaseNotesAndNoImage, mapCaseFieldsFromRow, mapCaseFieldsToRow } from './case-fields';
import { normalizeCaseSeries, mergeCaseNumberInventory } from './case-reference';
import { normalizeSeriesCode, validateSeriesUpdate } from './case-series';
import { validateWorkflowTransition } from './case-workflow';
import { readAllRows } from './read-all-rows';
import { proxyAppsScript } from './apps-script-proxy';
import { validateClientContact } from './client-contact';
import { DEFERRED_CASE_IMAGE, safeAssetHref } from './asset-url';
import { requestWithTransfer } from './api-request-client';
import { issueDateForSave } from './issue-date';
import { assertProofReference } from './proof-policy';
import { validateClientCsvFolders } from './client-csv-folders';
import { buildAutomaticClientFolderRequest, requireAutomaticFolderReply } from './client-drive-auto';
import {
  getSupabaseErrorInfo,
  isMissingSchemaFunction,
  isMissingSchemaRelationship,
  isMissingSchemaTable,
  runWithMissingColumnFallback,
} from './supabase-schema-fallback';

const SUPABASE_REQUEST_TIMEOUT_MS = 10000;
const DEFAULT_CASE_SERIES = ['A', 'X', 'N', 'B'] as const;

async function selectCaseWithProofFallback(client: ReturnType<typeof getSupabaseClient>, id: number) {
  let result = await withSupabaseTimeout(
    client.from('trademark_records').select(CASE_SELECT_WITH_PROOF).eq('id', id).maybeSingle()
  );
  if (result.error && isMissingSchemaRelationship(result.error)) {
    result = await withSupabaseTimeout(
      client.from('trademark_records').select('*').eq('id', id).maybeSingle()
    );
  }
  return result;
}

function workflowTimestampField(status: string): string | null {
  switch (String(status || '').trim().toUpperCase()) {
    case 'IN REVIEW': return 'in_review_at';
    case 'APPROVED': return 'approved_at';
    case 'REJECTED': return 'rejected_at';
    case 'DISPATCHED': return 'dispatched_at';
    case 'DELIVERED': return 'delivered_at';
    default: return null;
  }
}

async function readTable(client: ReturnType<typeof getSupabaseClient>, table: string, columns = '*'): Promise<{ data: any[]; error: { message: string } | null }> {
  const data = await readAllRows<any>(before => {
    let query = client.from(table).select(columns, { count: 'exact' }).order('id', { ascending: false }).limit(1000);
    if (before !== null) query = query.lt('id', before);
    return withSupabaseTimeout(query);
  });
  return { data, error: null };
}

function scrubCaseSummaryRow(record: Record<string, any>) {
  const id = Number(record.id);
  const row: Record<string, any> = {
    ...record,
    logo_url: record.has_logo ? DEFERRED_CASE_IMAGE : (typeof record.logo_url === 'string' && record.logo_url.trim() ? DEFERRED_CASE_IMAGE : ''),
  };
  delete row.has_logo;

  const hasInlineReceipt =
    record.has_receipt_image === true ||
    (typeof record.receipt_image === 'string' && record.receipt_image.startsWith('data:'));
  if (hasInlineReceipt && Number.isSafeInteger(id) && id > 0) {
    row.receipt_image = `/api/case-proof?recordId=${id}&kind=receipt`;
  }
  delete row.has_receipt_image;

  if (row.dispatch_document && typeof row.dispatch_document === 'object') {
    const doc = { ...row.dispatch_document };
    if (typeof doc.file_url === 'string' && doc.file_url.startsWith('data:') && Number.isSafeInteger(id) && id > 0) {
      if (!doc.file_type && doc.file_url.startsWith('data:application/pdf')) {
        doc.file_type = 'application/pdf';
      }
      doc.file_url = `/api/case-proof?recordId=${id}&kind=dispatch`;
    }
    row.dispatch_document = doc;
  }

  return row;
}

async function readCaseSummaryRows(client: ReturnType<typeof getSupabaseClient>): Promise<any[]> {
  try {
    return await readAllRows<any>(before => withSupabaseTimeout(
      client.rpc('get_case_record_summaries', { p_before_id: before, p_page_size: 1000 }).then(({ data, error }) => {
        if (error) return { data: null, count: null, error };
        if (!Array.isArray(data)) return { data: null, count: null, error: { message: 'Case summary response was invalid.' } };
        const count = Number(data[0]?.total_count ?? 0);
        const rows = data.flatMap((item: any) => {
          const record = item?.case_row;
          if (!record || typeof record !== 'object' || Array.isArray(record)) return [];
          return [scrubCaseSummaryRow(record)];
        });
        return { data: rows, count, error: null };
      })
    ));
  } catch (error) {
    if (!isMissingSchemaFunction(error, 'get_case_record_summaries')) throw error;
    let fallbackRows: any[];
    try {
      fallbackRows = (await readTable(client, 'trademark_records', CASE_SELECT_WITH_PROOF)).data;
    } catch (selectError) {
      if (!isMissingSchemaRelationship(selectError)) throw selectError;
      fallbackRows = (await readTable(client, 'trademark_records', '*')).data;
    }
    return fallbackRows.map((record: any) => scrubCaseSummaryRow(record));
  }
}

async function requestDatabase<T>(operation: string, payload: Record<string, unknown> = {}): Promise<T> {
  const response = await requestWithTransfer('/api/database', { operation, ...payload });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) {
    throw new Error(result?.error || `Supabase request failed (${response.status}).`);
  }
  return result.result as T;
}

async function withSupabaseTimeout<T>(operation: PromiseLike<T>): Promise<T> {
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(operation),
      new Promise<T>((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error('Supabase request timed out')), SUPABASE_REQUEST_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

async function assertUniqueCaseReference(
  client: any,
  identity: { clientCode?: string; selectionMenu?: string; caseNo?: string },
  ignoreId?: number
): Promise<void> {
  const code = String(identity.clientCode || '').replace(/\D/g, '').padStart(3, '0');
  const caseNo = String(identity.caseNo || '').replace(/\D/g, '').padStart(3, '0');
  if (!code || code === '000' || !caseNo || caseNo === '000' || !identity.selectionMenu) return;
  const series = normalizeCaseSeries(identity.selectionMenu);
  const codeVariants = Array.from(new Set([code, String(Number(code))]));
  const caseVariants = Array.from(new Set([caseNo, String(Number(caseNo))]));
  const { data, error } = await withSupabaseTimeout<any>(
    client.from('trademark_records')
      .select('id, client_code, selection_menu, case_no')
      .in('client_code', codeVariants)
      .ilike('selection_menu', series)
      .in('case_no', caseVariants)
  );
  if (error) throw new Error(`Could not verify case reference uniqueness: ${error.message}`);
  const duplicate = (data || []).find((row: any) =>
    Number(row.id) !== Number(ignoreId || 0) &&
    String(row.client_code || '').replace(/\D/g, '').padStart(3, '0') === code &&
    String(row.selection_menu || '').toUpperCase() === series &&
    String(row.case_no || '').replace(/\D/g, '').padStart(3, '0') === caseNo
  );
  if (duplicate) {
    throw new Error(`Case reference ${series}-${code}-${caseNo} already exists for this client and series. Choose the next available number.`);
  }
}

// Helper to map DB row to RecordItem
export function mapRowToRecord(row: any): RecordItem {
  const savedNotes = decodeCaseNotesAndNoImage(row.notes, row.no_img || row.noImg);
  return {
    id: Number(row.id),
    ...mapCaseFieldsFromRow(row),
    generatedDriveFolderId: row.generated_drive_folder_id || undefined,
    date: row.issue_date || row.date || '',
    issueDate: row.issue_date || row.issueDate || '',
    folder: row.mark_name || row.folder || '',
    tm: row.trademark_no || row.tm || '',
    classNo: row.class_no || row.classNo || '',
    appName: row.applicant_name || row.appName || '',
    appTrade: row.trading_as || row.appTrade || '',
    year: row.usage_year || row.year || '',
    conName: row.consultant_name || row.conName || 'BRANDEX LAW ASSOCIATES',
    lawFirm: row.consultant_name || row.lawFirm || 'BRANDEX LAW ASSOCIATES',
    img: row.logo_url || row.img || '',
    noImg: savedNotes.noImg,
    status: row.status || 'PENDING',
    filingProcess: row.filing_process || row.filingProcess || 'PENDING',
    trackingId: row.tracking_id || row.trackingId || '',
    selectionMenu: row.selection_menu || row.selectionMenu || '',
    clientCode: row.client_code || row.clientCode || '',
    caseNo: row.case_no || row.caseNo || '',
    address: row.address || '',
    cnic: row.cnic || '',
    fatherName: row.father_name || row.fatherName || '',
    notes: savedNotes.notes,
    dispatchedDate: row.dispatched_date || row.dispatchedDate || '',
    dispatchedNote: row.dispatched_note || row.dispatchedNote || '',
    ...mapDispatchProofFromRow(row),
    deliveredDate: row.delivered_date || row.deliveredDate || '',
    receiverName: row.receiver_name || row.receiverName || '',
    receiptImage: row.receipt_image || row.receiptImage || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || row.created_at || '',
    ...(Object.keys(decodeStage1MetaFromNotes(row.notes)).length > 0
      ? { stage1Meta: decodeStage1MetaFromNotes(row.notes) }
      : {}),
  };
}

// Helper to map RecordItem to DB row payload
export function mapRecordToRow(record: Partial<RecordItem>): Record<string, any> {
  const row: Record<string, any> = {};
  Object.assign(row, mapCaseFieldsToRow(record));

  if (record.folder !== undefined) row.mark_name = record.folder;
  if (record.tm !== undefined) row.trademark_no = record.tm;
  if (record.classNo !== undefined) row.class_no = record.classNo;
  if (record.appName !== undefined) row.applicant_name = record.appName;
  if (record.appTrade !== undefined) row.trading_as = record.appTrade;
  if (record.fatherName !== undefined) row.father_name = record.fatherName;
  if (record.cnic !== undefined) row.cnic = record.cnic;
  if (record.address !== undefined) row.address = record.address;
  const savedIssueDate = issueDateForSave(record.date, record.issueDate);
  if (savedIssueDate !== undefined) row.issue_date = savedIssueDate;
  if (record.year !== undefined) row.usage_year = record.year;
  if (record.conName !== undefined) row.consultant_name = record.conName;
  if (record.lawFirm !== undefined && !row.consultant_name) row.consultant_name = record.lawFirm;
  if (record.status !== undefined) row.status = record.status;
  if (record.filingProcess !== undefined) row.filing_process = record.filingProcess;
  if (record.trackingId !== undefined) row.tracking_id = record.trackingId;
  if (record.selectionMenu !== undefined) row.selection_menu = record.selectionMenu;
  if (record.clientCode !== undefined) row.client_code = record.clientCode;
  if (record.caseNo !== undefined) row.case_no = record.caseNo;
  if (record.img !== undefined) row.logo_url = record.img;
  if (record.dispatchedDate !== undefined) row.dispatched_date = record.dispatchedDate;
  if (record.dispatchedNote !== undefined) row.dispatched_note = record.dispatchedNote;
  // Dispatch proof is stored as a row in trademark_documents. These columns are
  // absent from the live production schema and must never be sent to trademark_records.
  if (record.deliveredDate !== undefined) row.delivered_date = record.deliveredDate;
  if (record.receiverName !== undefined) row.receiver_name = record.receiverName;
  if (record.receiptImage !== undefined) row.receipt_image = record.receiptImage;
  if (record.notes !== undefined || record.noImg !== undefined || record.stage1Meta !== undefined) {
    row.notes = (record.noImg !== undefined || record.stage1Meta !== undefined)
      ? encodeCaseNotesAndNoImage(record.notes, record.noImg || '', record.stage1Meta)
      : record.notes;
  }
  row.updated_at = new Date().toISOString();

  return row;
}

// Helper to map DB row to ClientProfile
export function mapRowToClient(row: any): ClientProfile {
  return {
    drive_folder_id: row.drive_folder_id || '',
    phone: row.phone || '',
    email: row.email || '',
    id: Number(row.id),
    client_code: row.client_code || '',
    client_prefix: row.client_prefix || '',
    city: row.city || '',
    folder_reference: row.folder_reference || '',
    client_name: row.name || row.client_name || '',
    father_name: row.father_name || '',
    trading_as: row.company_name || row.trading_as || '',
    cnic: row.cnic || '',
    address: row.address || '',
    consultant_name: row.consultant_name || 'BRANDEX LAW ASSOCIATES',
    total_cases: Number(row.total_cases) || 0,
    created_at: row.created_at || new Date().toISOString()
  };
}

export function mapClientToRow(client: Partial<ClientProfile>): Record<string, any> {
  const row: Record<string, any> = {};
  Object.assign(row, validateClientContact(client));
  if (client.client_code !== undefined) row.client_code = client.client_code;
  if (client.client_prefix !== undefined) row.client_prefix = client.client_prefix;
  if (client.city !== undefined) row.city = client.city;
  if (client.folder_reference !== undefined) row.folder_reference = client.folder_reference;
  if (client.client_name !== undefined) row.name = client.client_name;
  if (client.father_name !== undefined) row.father_name = client.father_name;
  if (client.trading_as !== undefined) row.company_name = client.trading_as;
  if (client.cnic !== undefined) row.cnic = client.cnic;
  if (client.address !== undefined) row.address = client.address;
  if (client.consultant_name !== undefined) row.consultant_name = client.consultant_name;
  if (client.total_cases !== undefined) row.total_cases = client.total_cases;
  if (client.drive_folder_id !== undefined) row.drive_folder_id = client.drive_folder_id;
  return row;
}

export interface CaseSeries {
  id: number;
  series_code: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SupabaseStatus {
  connected: boolean;
  tableReady: boolean;
  error?: string;
  url: string;
}

class SupabaseDBService {
  public async bulkGenerateDocuments(ids: number[]): Promise<Array<{ id: number; ok: boolean; error?: string }>> {
    if (typeof window !== 'undefined') return requestDatabase('bulkGenerateDocuments', { ids });
    throw new Error('Bulk document generation must be started from the authenticated Records page.');
  }

  // Check if Supabase connection & schema are operational
  public async checkConnection(): Promise<SupabaseStatus> {
    if (typeof window !== 'undefined') return requestDatabase<SupabaseStatus>('checkConnection');
    const { url, isConfigured, configError } = getSupabaseCredentials();
    if (!isConfigured || configError) {
      return {
        connected: false,
        tableReady: false,
        error: configError || 'Supabase credentials not configured',
        url
      };
    }

    try {
      const client = getSupabaseClient();
      const { error } = await withSupabaseTimeout(client
        .from('trademark_records')
        .select('id')
        .limit(1));

      if (error) {
        return {
          connected: true,
          tableReady: false,
          error: formatSupabaseConnectionError(error.message || 'Table schema not found'),
          url
        };
      }

      return {
        connected: true,
        tableReady: true,
        url
      };
    } catch (err: any) {
      return {
        connected: false,
        tableReady: false,
        error: formatSupabaseConnectionError(err.message || 'Connection failed'),
        url
      };
    }
  }

  // -------------------------------------------------------------
  // RECORDS
  // -------------------------------------------------------------
  public async getRecords(options: { includeImageData?: boolean } = {}): Promise<{ records: RecordItem[]; source: 'supabase' | 'local'; error?: string }> {
    if (typeof window !== 'undefined') return requestDatabase('getRecords', options.includeImageData === false ? { includeImageData: false } : {});
    const { isConfigured, configError } = getSupabaseCredentials();

    if (!isConfigured || configError) {
      return { records: [], source: 'supabase', error: configError || 'Supabase server credentials are not configured.' };
    }

    try {
      const client = getSupabaseClient();
      let data: any[];
      if (options.includeImageData === false) {
        data = await readCaseSummaryRows(client);
      } else {
        try {
          data = (await readTable(client, 'trademark_records', CASE_SELECT_WITH_PROOF)).data;
        } catch (selectError) {
          if (!isMissingSchemaRelationship(selectError)) throw selectError;
          data = (await readTable(client, 'trademark_records', '*')).data;
        }
      }

      if (Array.isArray(data)) {
        const mapped = data.map(mapRowToRecord);
        return { records: mapped, source: 'supabase' };
      }

      return { records: [], source: 'supabase', error: 'Supabase returned an invalid records response.' };
    } catch (err: any) {
      console.warn('[SupabaseDB] Network or connection error:', err);
      return { records: [], source: 'supabase', error: formatSupabaseConnectionError(err.message) };
    }
  }

  public async getRecord(id: number): Promise<RecordItem | null> {
    if (typeof window !== 'undefined') return requestDatabase('getRecord', { id });
    const { data, error } = await selectCaseWithProofFallback(getSupabaseClient(), id);
    if (error) throw new Error(`Could not load the saved case: ${error.message}`);
    return data ? mapRowToRecord(data) : null;
  }

  public async getCaseNumberRecords(): Promise<{ records: Array<{ clientCode: string; selectionMenu: string; caseNo: string }>; error?: string }> {
    if (typeof window !== 'undefined') return requestDatabase('getCaseNumberRecords');
    const { isConfigured, configError } = getSupabaseCredentials();
    if (!isConfigured || configError) return { records: [], error: configError || 'Supabase server credentials are not configured.' };

    try {
      const { data } = await readTable(getSupabaseClient(), 'trademark_records', 'id,selection_menu,client_code,case_no');
      return {
        records: data.map(row => ({
          clientCode: String(row.client_code || ''),
          selectionMenu: String(row.selection_menu || ''),
          caseNo: String(row.case_no || ''),
        })),
      };
    } catch (error) {
      return { records: [], error: formatSupabaseConnectionError(error instanceof Error ? error.message : 'Case numbering records could not be loaded.') };
    }
  }

  public async getCaseNumberAvailability(clientId: number, series: string): Promise<{ occupied: string[]; nextCaseNo: string; clientCode: string }> {
    if (typeof window !== 'undefined') return requestDatabase('getCaseNumberAvailability', { clientId, series });
    if (!Number.isSafeInteger(clientId) || clientId < 1) throw new Error('Select the exact saved client first.');
    const selection = normalizeCaseSeries(series);
    const db = getSupabaseClient();
    const { data: profile, error } = await withSupabaseTimeout(db.from('clients').select('id,client_prefix,client_code,name,city,drive_folder_id').eq('id', clientId).single());
    if (error || !profile) throw new Error('Saved client identity could not be verified.');
    const prefix = String(profile.client_prefix || '').trim().toUpperCase();
    const rawCode = String(profile.client_code || '').trim();
    if (!/^[ANX]$/.test(prefix) || !/^\d{1,3}$/.test(rawCode)) throw new Error('Select a valid A, N or X client identity.');
    const code = rawCode.padStart(3, '0');
    // Multiple legal applicant identities are allowed. Use one shared case
    // sequence for the physical client group and retain the old series guard.
    const { data: profiles } = await readTable(db, 'clients', 'id,client_prefix,client_code');
    const groupIds = new Set(profiles.filter(row => String(row.client_prefix || '').toUpperCase() === prefix
      && /^\d{1,3}$/.test(String(row.client_code || '').trim())
      && String(row.client_code || '').trim().padStart(3, '0') === code).map(row => Number(row.id)));
    const { data: records } = await readTable(db, 'trademark_records', 'id,client_id,selection_menu,client_code,case_no');
    const databaseNumbers = records.filter(row => /^\d{1,3}$/.test(String(row.client_code || '').trim())
      && String(row.client_code || '').trim().padStart(3, '0') === code
      && (groupIds.has(Number(row.client_id)) || String(row.selection_menu || '').toUpperCase() === selection))
      .map(row => String(row.case_no || ''));
    const response = await proxyAppsScript({ action: 'listOccupiedCaseNumbers', clientPrefix: prefix, clientCode: code,
      clientName: String(profile.name || ''), clientCity: String(profile.city || ''), savedFolderId: profile.drive_folder_id || '' });
    const drive = await response.json().catch(() => null);
    if (!response.ok || drive?.ok !== true || !Array.isArray(drive.caseNumbers)
      || drive.caseNumbers.some((n: unknown) => typeof n !== 'string' || !/^\d{3}$/.test(n))
      || (profile.drive_folder_id && drive.folderId !== profile.drive_folder_id)) {
      throw new Error('Drive case-number check could not finish. Verify the Apps Script deployment and client folder; no new number was guessed.');
    }
    return { ...mergeCaseNumberInventory(databaseNumbers, drive.caseNumbers), clientCode: code };
  }

  public async addRecord(record: Omit<RecordItem, 'id'> & { id?: number }): Promise<RecordItem> {
    if (typeof window !== 'undefined') return requestDatabase('addRecord', { record });
    const { isConfigured } = getSupabaseCredentials();
    if (isConfigured) {
      try {
        const client = getSupabaseClient();
        const row = mapRecordToRow(record);
        row.selection_menu = normalizeCaseSeries(record.selectionMenu || 'A');
        row.client_code = String(record.clientCode || '').replace(/\D/g, '').padStart(3, '0');
        row.case_no = String(record.caseNo || '').replace(/\D/g, '').padStart(3, '0');
        await assertUniqueCaseReference(client, { clientCode: row.client_code, selectionMenu: row.selection_menu, caseNo: row.case_no });
        if (record.clientId) {
          if (!/^\d{3}$/.test(row.case_no) || Number(row.case_no) < 1) throw new Error('Choose a case number between 001 and 999. Client code 000 is valid.');
          const inventory = await this.getCaseNumberAvailability(Number(record.clientId), row.selection_menu);
          if (inventory.clientCode !== row.client_code) throw new Error('Selected client code changed; reload the saved client.');
          if (inventory.occupied.includes(row.case_no)) throw new Error(`Case number ${row.case_no} is already occupied in Drive or the database. Next available: ${inventory.nextCaseNo}.`);
        }
        if (record.id) row.id = record.id;
        row.created_at = new Date().toISOString();

        const { data, error } = await withSupabaseTimeout(client.rpc('create_case_record', { p_row: row }));
        if (!error && data) return mapRowToRecord(data);
        if (error && !isMissingSchemaFunction(error, 'create_case_record')) {
          if (error.code === '23505' || /duplicate case reference|uq_trademark_records_client_series_case|duplicate key/i.test(error.message || '')) {
            throw new Error(`Case reference ${row.selection_menu}-${row.client_code}-${row.case_no} already exists for this client and series. Choose the next available number.`);
          }
          throw new Error(`Atomic case creation failed: ${error.message}`);
        }
        if (!error && !data) {
          throw new Error('Atomic case creation failed: No saved case returned');
        }

        // Fallback when create_case_record RPC is not yet in the database schema cache.
        const fallbackRow: Record<string, unknown> = { ...row };
        delete fallbackRow.id;
        fallbackRow.status = 'IN REVIEW';
        fallbackRow.in_review_at = row.created_at;
        if (!fallbackRow.client_id && row.client_code) {
          const codeVariants = Array.from(new Set([row.client_code, String(Number(row.client_code))]));
          const { data: matchedClients } = await withSupabaseTimeout<any>(
            client.from('clients').select('id, client_code').in('client_code', codeVariants)
          );
          const exactMatches = (matchedClients || []).filter((c: any) =>
            String(c.client_code || '').replace(/\D/g, '').padStart(3, '0') === row.client_code
          );
          if (exactMatches.length > 1) {
            throw new Error(`Client code ${row.client_code} matches multiple client profiles. Resolve duplicates before creating cases.`);
          }
          if (exactMatches.length === 1) fallbackRow.client_id = exactMatches[0].id;
        }
        const inserted = await runWithMissingColumnFallback(
          fallbackRow,
          candidate => withSupabaseTimeout(client.from('trademark_records').insert([candidate]).select().single()),
          'trademark_records'
        );
        if (inserted.error || !inserted.data) {
          const errorInfo = getSupabaseErrorInfo(inserted.error);
          if (errorInfo.code === '23505' || /duplicate case reference|uq_trademark_records_client_series_case|duplicate key/i.test(errorInfo.message || '')) {
            throw new Error(`Case reference ${row.selection_menu}-${row.client_code}-${row.case_no} already exists for this client and series. Choose the next available number.`);
          }
          throw new Error(`Supabase case save failed: ${errorInfo.message || 'No saved case returned'}`);
        }
        try {
          await withSupabaseTimeout(client.from('trademark_history').insert([{
            record_id: Number((inserted.data as any).id),
            status: 'RECORD_CREATED',
            notes: 'Case created in IN REVIEW',
            created_at: new Date().toISOString(),
          }]));
        } catch {
          // Legacy fallback history entry is best-effort.
        }
        return mapRowToRecord(inserted.data);
      } catch (err) {
        console.warn('[SupabaseDB] Error sending record to Supabase:', err);
        throw err;
      }
    }
    throw new Error('Supabase server credentials are not configured. Case was not saved.');
  }

  public async importRecords(records: Array<Omit<RecordItem, 'id'>>): Promise<number> {
    if (typeof window !== 'undefined') return requestDatabase('importRecords', { records });
    if (records.length === 0) return 0;
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured. Import was not saved.');

    if (records.length > 5000) throw new Error('Import no more than 5000 cases at once.');
    const rows = records.map(record => {
        const row = mapRecordToRow(record);
        row.selection_menu = record.selectionMenu ?? '';
        row.client_code = record.clientCode ?? '';
        row.case_no = record.caseNo ?? '';
        delete row.id;
        if (record.createdAt) row.created_at = record.createdAt;
        if (record.updatedAt) row.updated_at = record.updatedAt;
        return { row, proof: { url: record.dispatchedImage || '', name: record.dispatchedDocName || '', type: record.dispatchedDocType || '' } };
    });
    const client = getSupabaseClient();
    const result = await withSupabaseTimeout(client.rpc('import_case_csv', { p_rows: rows }));
    if (!result.error) {
      if (result.data !== records.length) throw new Error('Import confirmation is incomplete. Reload cases before retrying.');
      return result.data;
    }
    if (!isMissingSchemaFunction(result.error, 'import_case_csv')) {
      throw new Error(`Atomic CSV import failed: ${result.error.message}`);
    }

    let importedCount = 0;
    for (const item of rows) {
      const inserted = await runWithMissingColumnFallback(
        item.row,
        candidate => withSupabaseTimeout(client.from('trademark_records').insert([candidate]).select('id').single()),
        'trademark_records'
      );
      if (inserted.error || !inserted.data) {
        throw new Error(`CSV import failed after ${importedCount} cases: ${getSupabaseErrorInfo(inserted.error).message || 'Insert failed'}`);
      }
      const insertedId = Number((inserted.data as any).id);
      if (item.proof.url) {
        const { data: doc } = await withSupabaseTimeout(client.from('trademark_documents').insert([{
          record_id: insertedId,
          file_name: item.proof.name || 'Dispatch proof',
          file_type: item.proof.type || '',
          file_url: item.proof.url,
        }]).select('id').maybeSingle());
        if (doc?.id) {
          await runWithMissingColumnFallback(
            { dispatch_document_id: doc.id },
            candidate => withSupabaseTimeout(client.from('trademark_records').update(candidate).eq('id', insertedId).select('id').maybeSingle()),
            'trademark_records'
          );
        }
      }
      await withSupabaseTimeout(client.from('trademark_history').insert([{
        record_id: insertedId,
        status: 'RECORD_IMPORTED',
        notes: 'Imported via CSV',
        created_at: new Date().toISOString(),
      }]));
      importedCount += 1;
    }
    return importedCount;
  }

  private async applyWorkflowTransitionFallback(
    client: ReturnType<typeof getSupabaseClient>,
    id: number,
    newStatus: string,
    auditNote: string,
    meta: {
      dispatchedDate?: string;
      dispatchedNote?: string;
      trackingId?: string;
      dispatchedImage?: string;
      dispatchedDocName?: string;
      dispatchedDocType?: string;
      deliveredDate?: string;
      receiverName?: string;
      receiptImage?: string;
    } = {}
  ): Promise<void> {
    const { data: currentStatusRow, error: statusReadError } = await withSupabaseTimeout(
      client.from('trademark_records').select('status').eq('id', id).maybeSingle()
    );
    if (statusReadError) throw new Error(`Could not verify the current workflow status: ${statusReadError.message}`);
    if (!currentStatusRow) throw new Error('Case was not found while validating its workflow transition.');
    if (String(currentStatusRow.status || 'PENDING').trim().toUpperCase() === String(newStatus).trim().toUpperCase()) {
      return;
    }
    const transition = validateWorkflowTransition(currentStatusRow.status, newStatus, meta);
    if (!transition.valid) throw new Error(transition.error || 'This workflow transition is not allowed.');

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = { status: newStatus, updated_at: now };
    const tsField = workflowTimestampField(newStatus);
    if (tsField) patch[tsField] = now;
    if (meta.dispatchedDate !== undefined) patch.dispatched_date = meta.dispatchedDate;
    if (meta.dispatchedNote !== undefined) patch.dispatched_note = meta.dispatchedNote;
    if (meta.trackingId !== undefined) patch.tracking_id = meta.trackingId;
    if (meta.deliveredDate !== undefined) patch.delivered_date = meta.deliveredDate;
    if (meta.receiverName !== undefined) patch.receiver_name = meta.receiverName;
    if (meta.receiptImage !== undefined) patch.receipt_image = meta.receiptImage;

    if (meta.dispatchedImage) {
      const { data: proofDoc, error: proofError } = await withSupabaseTimeout(
        client.from('trademark_documents').insert([{
          record_id: id,
          file_name: meta.dispatchedDocName || 'Dispatch proof',
          file_type: meta.dispatchedDocType || '',
          file_url: meta.dispatchedImage,
        }]).select('id').single()
      );
      if (proofError) throw new Error(`Dispatch proof could not be saved: ${proofError.message}`);
      if (proofDoc?.id) patch.dispatch_document_id = proofDoc.id;
    } else if (meta.dispatchedImage === '') {
      patch.dispatch_document_id = null;
    }

    const updated = await runWithMissingColumnFallback(
      patch,
      candidate => withSupabaseTimeout(client.from('trademark_records').update(candidate).eq('id', id).select('id').maybeSingle()),
      'trademark_records'
    );
    if (updated.error) {
      throw new Error(`Workflow transition failed: ${getSupabaseErrorInfo(updated.error).message}`);
    }
    const { error: historyError } = await withSupabaseTimeout(client.from('trademark_history').insert([{
      record_id: id,
      status: newStatus,
      notes: auditNote,
      created_at: now,
    }]));
    if (historyError) throw new Error(`Workflow history could not be recorded: ${historyError.message}`);
  }

  public async updateRecord(id: number, updates: Partial<RecordItem>): Promise<RecordItem | null> {
    if (typeof window !== 'undefined') return requestDatabase('updateRecord', { id, updates });
    if (updates.status === undefined) return this.updateRecordWithHistory(id, updates, 'Case metadata updated');
    const allowed = new Set(['status','notes','dispatchedDate','dispatchedNote','trackingId','dispatchedImage','dispatchedDocName','dispatchedDocType','deliveredDate','receiverName','receiptImage']);
    if (Object.keys(updates).some(key => !allowed.has(key))) throw new Error('Save case metadata separately from a workflow transition.');
    if (updates.dispatchedImage) assertProofReference(updates.dispatchedImage);
    if (updates.receiptImage) assertProofReference(updates.receiptImage, true);
    const { isConfigured } = getSupabaseCredentials();
    if (isConfigured) {
      const client = getSupabaseClient();
      if (updates.status !== undefined) {
        const { data: currentStatusRow, error: statusReadError } = await withSupabaseTimeout(
          client.from('trademark_records').select('status').eq('id', id).maybeSingle()
        );
        if (statusReadError) throw new Error(`Could not verify the current workflow status: ${statusReadError.message}`);
        if (!currentStatusRow) throw new Error('Case was not found while validating its workflow transition.');
        const transition = validateWorkflowTransition(currentStatusRow.status, updates.status, updates);
        if (!transition.valid) throw new Error(transition.error || 'This workflow transition is not allowed.');

        const auditNote = updates.notes || `Case marked as ${updates.status}`;
        const meta = {
          dispatchedDate: updates.dispatchedDate,
          dispatchedNote: updates.dispatchedNote,
          trackingId: updates.trackingId,
          dispatchedImage: updates.dispatchedImage,
          dispatchedDocName: updates.dispatchedDocName,
          dispatchedDocType: updates.dispatchedDocType,
          deliveredDate: updates.deliveredDate,
          receiverName: updates.receiverName,
          receiptImage: updates.receiptImage,
        };
        const { error: transitionError } = await withSupabaseTimeout(client.rpc('apply_case_workflow_transition', {
          p_ids: [id],
          p_new_status: updates.status,
          p_audit_note: auditNote,
          p_meta: meta,
        }));
        if (transitionError) {
          if (!isMissingSchemaFunction(transitionError, 'apply_case_workflow_transition')) {
            throw new Error(`Atomic workflow transition failed: ${transitionError.message}`);
          }
          await this.applyWorkflowTransitionFallback(client, id, updates.status, auditNote, meta);
        }
        const { data: transitioned, error: transitionedError } = await selectCaseWithProofFallback(client, id);
        if (transitionedError) throw new Error(`Workflow transition succeeded but case reload failed: ${transitionedError.message}`);
        return transitioned ? mapRowToRecord(transitioned) : null;
      }

    }

    throw new Error('Supabase server credentials are not configured. Case was not updated.');
  }

  public async deleteRecord(id: number): Promise<boolean> {
    if (typeof window !== 'undefined') return requestDatabase('deleteRecord', { id });
    const { isConfigured } = getSupabaseCredentials();
    if (isConfigured) {
      const client = getSupabaseClient();
      const { data, error } = await withSupabaseTimeout(client.from('trademark_records').delete().eq('id', id).select('id').maybeSingle());
      if (error) throw new Error(`Supabase record delete failed: ${error.message}`);
      if (!data) throw new Error('Supabase record delete returned no case. It may have been deleted or access denied.');
      return true;
    }

    throw new Error('Supabase server credentials are not configured. Case was not deleted.');
  }

  public async updateRecordWithHistory(id: number, updates: Partial<RecordItem>, auditNote: string): Promise<RecordItem | null> {
    if (typeof window !== 'undefined') return requestDatabase('updateRecordWithHistory', { id, updates, auditNote });
    if (updates.dispatchedImage) assertProofReference(updates.dispatchedImage);
    if (updates.receiptImage) assertProofReference(updates.receiptImage, true);
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured. Case was not updated.');
    if (updates.status !== undefined) throw new Error('Workflow status changes must use the guarded transition operation.');

    const client = getSupabaseClient();
    const payload: Record<string, unknown> = mapRecordToRow(updates);
    delete payload.updated_at;
    if (updates.selectionMenu !== undefined || updates.clientCode !== undefined || updates.caseNo !== undefined) {
      const { data: current, error: currentError } = await withSupabaseTimeout(
        client.from('trademark_records').select('id, client_code, selection_menu, case_no').eq('id', id).maybeSingle()
      );
      if (currentError) throw new Error(`Could not read current case identity: ${currentError.message}`);
      if (!current) throw new Error('Case was not found while validating its reference.');
      const identity = {
        clientCode: String(updates.clientCode ?? current.client_code ?? ''),
        selectionMenu: String(updates.selectionMenu ?? current.selection_menu ?? 'A'),
        caseNo: String(updates.caseNo ?? current.case_no ?? ''),
      };
      await assertUniqueCaseReference(client, identity, id);
      if (updates.clientCode !== undefined) payload.client_code = identity.clientCode.replace(/\D/g, '').padStart(3, '0');
      if (updates.selectionMenu !== undefined) payload.selection_menu = normalizeCaseSeries(identity.selectionMenu);
      if (updates.caseNo !== undefined) payload.case_no = identity.caseNo.replace(/\D/g, '').padStart(3, '0');
    }
    if (updates.dispatchedImage !== undefined) payload.dispatchedImage = updates.dispatchedImage;
    if (updates.dispatchedDocName !== undefined) payload.dispatchedDocName = updates.dispatchedDocName;
    if (updates.dispatchedDocType !== undefined) payload.dispatchedDocType = updates.dispatchedDocType;

    const { error } = await withSupabaseTimeout(client.rpc('apply_case_metadata_update', {
      p_id: id,
      p_updates: payload,
      p_audit_note: auditNote,
    }));
    if (error) {
      if (!isMissingSchemaFunction(error, 'apply_case_metadata_update')) {
        throw new Error(`Atomic case edit failed: ${error.message}`);
      }
      const tablePatch: Record<string, unknown> = { ...payload };
      delete tablePatch.dispatchedImage;
      delete tablePatch.dispatchedDocName;
      delete tablePatch.dispatchedDocType;
      tablePatch.updated_at = new Date().toISOString();

      if (updates.dispatchedImage) {
        const { data: proofDoc, error: proofError } = await withSupabaseTimeout(
          client.from('trademark_documents').insert([{
            record_id: id,
            file_name: updates.dispatchedDocName || 'Dispatch proof',
            file_type: updates.dispatchedDocType || '',
            file_url: updates.dispatchedImage,
          }]).select('id').single()
        );
        if (proofError) throw new Error(`Dispatch proof could not be saved: ${proofError.message}`);
        if (proofDoc?.id) tablePatch.dispatch_document_id = proofDoc.id;
      } else if (updates.dispatchedImage === '') {
        tablePatch.dispatch_document_id = null;
      }

      const updated = await runWithMissingColumnFallback(
        tablePatch,
        candidate => withSupabaseTimeout(client.from('trademark_records').update(candidate).eq('id', id).select('id').maybeSingle()),
        'trademark_records'
      );
      if (updated.error) {
        throw new Error(`Case metadata update failed: ${getSupabaseErrorInfo(updated.error).message}`);
      }
      const { data: currentForHistory } = await selectCaseWithProofFallback(client, id);
      await withSupabaseTimeout(client.from('trademark_history').insert([{
        record_id: id,
        status: currentForHistory?.status || 'PENDING',
        notes: auditNote,
        created_at: new Date().toISOString(),
      }]));
    }
    const { data, error: readError } = await selectCaseWithProofFallback(client, id);
    if (readError) throw new Error(`Case was updated but reload failed: ${readError.message}`);
    return data ? mapRowToRecord(data) : null;
  }

  public async bulkUpdateStatus(
    ids: number[],
    newStatus: string,
    auditNote?: string,
    meta?: {
      dispatchedDate?: string;
      dispatchedNote?: string;
      trackingId?: string;
      dispatchedImage?: string;
      dispatchedDocName?: string;
      dispatchedDocType?: string;
      deliveredDate?: string;
      receiverName?: string;
      receiptImage?: string;
      proofByCase?: Record<string, { dispatchedImage: string; dispatchedDocName: string; dispatchedDocType: string }>;
    }
  ): Promise<void> {
    if (typeof window !== 'undefined') {
      await requestDatabase('bulkUpdateStatus', { ids, newStatus, auditNote, meta });
      return;
    }
    if (meta?.dispatchedImage) assertProofReference(meta.dispatchedImage);
    if (meta?.receiptImage) assertProofReference(meta.receiptImage, true);
    const { isConfigured } = getSupabaseCredentials();
    if (isConfigured) {
      const client = getSupabaseClient();
      const { error } = await withSupabaseTimeout(meta?.proofByCase
        ? client.rpc('apply_case_dispatch_with_proofs', { p_ids: ids, p_audit_note: auditNote || 'Cases dispatched with individual Drive proofs', p_meta: meta })
        : client.rpc('apply_case_workflow_transition', { p_ids: ids, p_new_status: newStatus, p_audit_note: auditNote || `Bulk stage updated to ${newStatus}`, p_meta: meta || {} }));
      if (error) {
        if (!isMissingSchemaFunction(error)) {
          throw new Error(`Atomic bulk workflow transition failed: ${error.message}`);
        }
        const resolvedNote = auditNote || (meta?.proofByCase ? 'Cases dispatched with individual Drive proofs' : `Bulk stage updated to ${newStatus}`);
        for (const id of ids) {
          const perCaseProof = meta?.proofByCase?.[String(id)];
          await this.applyWorkflowTransitionFallback(client, id, newStatus, resolvedNote, {
            ...meta,
            ...(perCaseProof || {}),
          });
        }
      }
    }

    if (!getSupabaseCredentials().isConfigured) throw new Error('Supabase server credentials are not configured. Bulk status update was not saved.');
  }

  public async bulkAssignClient(ids: number[], clientProfile: ClientProfile): Promise<void> {
    if (typeof window !== 'undefined') {
      await requestDatabase('bulkAssignClient', { ids, clientProfile });
      return;
    }
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured. Bulk client assignment was not saved.');
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500 || ids.some(id => !Number.isSafeInteger(id) || id < 1) || new Set(ids).size !== ids.length || !Number.isSafeInteger(clientProfile?.id) || clientProfile.id < 1) {
      throw new Error('Choose valid cases and one saved client profile.');
    }
    const client = getSupabaseClient();
    const { data: changed, error } = await withSupabaseTimeout(client.rpc('assign_cases_to_client', { p_ids: ids, p_client_id: clientProfile.id }));
    if (!error) {
      if (changed !== ids.length) throw new Error('Client reassignment count is uncertain. Reload cases before retrying.');
      return;
    }
    if (!isMissingSchemaFunction(error, 'assign_cases_to_client')) {
      throw new Error(`Atomic client reassignment failed: ${error.message}`);
    }

    const { data: targetClient, error: clientError } = await withSupabaseTimeout(
      client.from('clients').select('id, client_code, name, company_name').eq('id', clientProfile.id).maybeSingle()
    );
    if (clientError || !targetClient) {
      throw new Error(clientError?.message || 'Selected client profile was not found.');
    }
    const { data: existingCases, error: casesReadError } = await withSupabaseTimeout(
      client.from('trademark_records').select('id, status').in('id', ids)
    );
    if (casesReadError) throw new Error(`Could not load selected cases: ${casesReadError.message}`);
    if (!existingCases || existingCases.length !== ids.length) {
      throw new Error('One or more selected cases no longer exists.');
    }

    const updated = await runWithMissingColumnFallback(
      {
        client_id: targetClient.id,
        client_code: targetClient.client_code || '',
        applicant_name: targetClient.name || '',
        trading_as: targetClient.company_name || '',
        updated_at: new Date().toISOString(),
      },
      candidate => withSupabaseTimeout(client.from('trademark_records').update(candidate).in('id', ids).select('id')),
      'trademark_records'
    );
    if (updated.error) throw new Error(`Client reassignment failed: ${getSupabaseErrorInfo(updated.error).message}`);
    const now = new Date().toISOString();
    await withSupabaseTimeout(client.from('trademark_history').insert(existingCases.map((row: any) => ({
      record_id: Number(row.id),
      status: row.status || 'PENDING',
      notes: `Assigned to client ${targetClient.client_code || ''} - ${targetClient.name || ''}`.trim(),
      created_at: now,
    }))));
  }

  // -------------------------------------------------------------
  // SHARED CASE SERIES
  // -------------------------------------------------------------
  public async getSeries(): Promise<CaseSeries[]> {
    if (typeof window !== 'undefined') return requestDatabase<CaseSeries[]>('getSeries');
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured. Shared series could not be loaded.');

    const client = getSupabaseClient();
    const { data, error } = await withSupabaseTimeout(
      client.from('case_series').select('*').order('sort_order', { ascending: true }).order('series_code', { ascending: true })
    );
    if (error) {
      if (isMissingSchemaTable(error, 'case_series')) {
        return DEFAULT_CASE_SERIES.map((seriesCode, index) => ({
          id: index + 1,
          series_code: seriesCode,
          is_active: true,
          sort_order: index + 1,
          created_at: '',
          updated_at: '',
        }));
      }
      throw new Error(`Shared case series could not be loaded: ${error.message}`);
    }
    if (!Array.isArray(data)) throw new Error('Supabase returned an invalid case-series response.');
    return data.map((row: any) => ({
      id: Number(row.id),
      series_code: String(row.series_code || ''),
      is_active: row.is_active === true,
      sort_order: Number(row.sort_order) || 0,
      created_at: String(row.created_at || ''),
      updated_at: String(row.updated_at || '')
    }));
  }

  public async addSeries(value: string): Promise<CaseSeries> {
    if (typeof window !== 'undefined') return requestDatabase<CaseSeries>('addSeries', { seriesCode: value });
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured. Series was not saved.');

    const seriesCode = normalizeSeriesCode(value);
    const client = getSupabaseClient();
    const { data: latest, error: orderError } = await withSupabaseTimeout(
      client.from('case_series').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle()
    );
    if (orderError) {
      if (isMissingSchemaTable(orderError, 'case_series')) {
        throw new Error('The shared case_series table is not installed in Supabase yet. Apply the case_series migration before adding custom series.');
      }
      throw new Error(`Series order could not be read: ${orderError.message}`);
    }
    const nextOrder = (Number(latest?.sort_order) || 0) + 1;
    const { data, error } = await withSupabaseTimeout(
      client.from('case_series').insert([{ series_code: seriesCode, is_active: true, sort_order: nextOrder }]).select('*').single()
    );
    if (error) {
      if (error.code === '23505') throw new Error(`Series ${seriesCode} already exists.`);
      throw new Error(`Series could not be created: ${error.message}`);
    }
    if (!data) throw new Error('Supabase did not return the created series.');
    return {
      id: Number(data.id), series_code: String(data.series_code), is_active: data.is_active === true,
      sort_order: Number(data.sort_order) || 0, created_at: String(data.created_at || ''), updated_at: String(data.updated_at || '')
    };
  }

  public async updateSeries(id: number, value: unknown): Promise<CaseSeries> {
    if (typeof window !== 'undefined') return requestDatabase<CaseSeries>('updateSeries', { id, updates: value as Record<string, unknown> });
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('A valid series ID is required.');
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured. Series was not updated.');

    const updates = validateSeriesUpdate(value);
    const client = getSupabaseClient();
    const { data: current, error: currentError } = await withSupabaseTimeout(
      client.from('case_series').select('id, series_code').eq('id', id).maybeSingle()
    );
    if (currentError) {
      if (isMissingSchemaTable(currentError, 'case_series')) {
        throw new Error('The shared case_series table is not installed in Supabase yet. Apply the case_series migration before editing series.');
      }
      throw new Error(`Series could not be loaded: ${currentError.message}`);
    }
    if (!current) throw new Error('Series was not found. Reload Settings and try again.');

    if (updates.series_code && updates.series_code !== String(current.series_code).toUpperCase()) {
      const { count, error: usageError } = await withSupabaseTimeout(
        client.from('trademark_records').select('id', { count: 'exact', head: true }).ilike('selection_menu', String(current.series_code))
      );
      if (usageError) throw new Error(`Existing case usage could not be checked: ${usageError.message}`);
      if ((count || 0) > 0) {
        throw new Error('This series is already used by existing cases. Create a new series and deactivate this one instead; historical references will not be renamed.');
      }
    }

    const patch = { ...updates, updated_at: new Date().toISOString() };
    const { data, error } = await withSupabaseTimeout(
      client.from('case_series').update(patch).eq('id', id).select('*').single()
    );
    if (error) {
      if (error.code === '23505') throw new Error('A series with this code already exists.');
      throw new Error(`Series could not be updated: ${error.message}`);
    }
    return {
      id: Number(data.id), series_code: String(data.series_code), is_active: data.is_active === true,
      sort_order: Number(data.sort_order) || 0, created_at: String(data.created_at || ''), updated_at: String(data.updated_at || '')
    };
  }

  // -------------------------------------------------------------
  // CLIENTS
  // -------------------------------------------------------------
  public async getClientApplicants(clientId: number) {
    return requestDatabase<ApplicantChoice[]>('getClientApplicants', { clientId });
  }

  public async getClientApplicant(clientId: number, recordId: number) {
    return requestDatabase<ApplicantSnapshot>('getClientApplicant', { clientId, recordId });
  }

  public async getClients(): Promise<{ clients: ClientProfile[]; source: 'supabase' | 'local'; error?: string }> {
    if (typeof window !== 'undefined') return requestDatabase('getClients');
    const { isConfigured } = getSupabaseCredentials();

    if (!isConfigured) {
      return { clients: [], source: 'supabase', error: 'Supabase server credentials are not configured.' };
    }

    try {
      const client = getSupabaseClient();
      const { data, error } = await readTable(client, 'clients');

      if (error) {
        return { clients: [], source: 'supabase', error: error.message };
      }

      if (Array.isArray(data)) {
        const mapped = data.map(mapRowToClient);
        return { clients: mapped, source: 'supabase' };
      }

      return { clients: [], source: 'supabase', error: 'Supabase returned an invalid clients response.' };
    } catch (err: any) {
      return { clients: [], source: 'supabase', error: err.message };
    }
  }

  public async addClient(client: Omit<ClientProfile, 'id'> & { id?: number }): Promise<ClientProfile> {
    if (typeof window !== 'undefined') return requestDatabase('addClient', { client });
    const { isConfigured } = getSupabaseCredentials();
    if (isConfigured) {
      const clientSupabase = getSupabaseClient();
      const row = mapClientToRow(client);
      row.created_at = new Date().toISOString();
      if (client.autoDriveFolder === true) {
        const code = String(client.client_code || '').trim();
        if (!/^\d{1,3}$/.test(code)) throw new Error('Client code requires 1 to 3 digits.');
        const normalized = code.padStart(3, '0');
        const { data: sameCode, error: readError } = await withSupabaseTimeout(clientSupabase.from('clients').select('id,client_prefix,client_code,name,city,drive_folder_id').in('client_code', Array.from(new Set([code, normalized, String(Number(code))]))));
        if (readError || !sameCode) throw new Error('Existing client folders could not be checked. No client was saved.');
        if (sameCode.length && !client.allowMultiIdentity) throw new Error('Client code already exists. Confirm an additional identity before creating a folder.');
        const request = buildAutomaticClientFolderRequest(client, sameCode.map(mapRowToClient));
        const response = await proxyAppsScript(request);
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error('Automatic Drive folder could not be verified. No client was saved.');
        row.drive_folder_id = requireAutomaticFolderReply(result, request.savedFolderId);
      }

      if (client.allowMultiIdentity) {
        const { data: rpcData, error: rpcError } = await withSupabaseTimeout(
          clientSupabase.rpc('create_client_identity', { p_row: row })
        );
        if (!rpcError && rpcData) {
          const saved = mapRowToClient(rpcData);
          if (client.autoDriveFolder && saved.drive_folder_id !== row.drive_folder_id) throw new Error('Client folder save confirmation is incomplete. Reload before retrying.');
          return saved;
        }
        if (rpcError && !isMissingSchemaFunction(rpcError, 'create_client_identity')) {
          throw new Error(`Supabase multi-identity client save failed: ${getSupabaseErrorInfo(rpcError).message}`);
        }
      }

      const { data, error } = client.autoDriveFolder ? await withSupabaseTimeout(clientSupabase.from('clients').insert([row]).select().single()) : await runWithMissingColumnFallback(
        row,
        candidate => withSupabaseTimeout(clientSupabase.from('clients').insert([candidate]).select().single()),
        'clients'
      );
      if (error || !data) throw new Error(`Supabase client save failed: ${getSupabaseErrorInfo(error).message || 'No row returned'}`);
      const inserted = mapRowToClient(data);
      if (client.autoDriveFolder && inserted.drive_folder_id !== row.drive_folder_id) throw new Error('Client folder save confirmation is incomplete. Reload before retrying.');
      return inserted;
    }

    throw new Error('Supabase server credentials are not configured. Client was not saved.');
  }

  public async importClients(clients: Array<Omit<ClientProfile, 'id'>>): Promise<number> {
    if (typeof window !== 'undefined') return requestDatabase('importClients', { clients });
    if (clients.length === 0) return 0;
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured. Import was not saved.');

    if (clients.length > 5000) throw new Error('Import no more than 5000 clients at once.');
    await validateClientCsvFolders(clients, async folderId => {
      const response = await proxyAppsScript({ action: 'validateDriveFolder', folderId });
      const validation = await response.json().catch(() => null);
      return { ok: response.ok && validation?.ok === true, folderId: validation?.folderId };
    });
    const rows = clients.map(profile => ({
      ...mapClientToRow(profile),
      ...(profile.drive_folder_id ? { drive_folder_id: profile.drive_folder_id } : {}),
      ...(profile.created_at ? { created_at: profile.created_at } : {}),
    }));
    const clientSupabase = getSupabaseClient();
    const { data, error } = await withSupabaseTimeout(clientSupabase.rpc('import_client_csv', { p_rows: rows }));
    if (!error) {
      if (data !== clients.length) throw new Error('Client import confirmation is incomplete. Reload before retrying.');
      return data;
    }
    if (!isMissingSchemaFunction(error, 'import_client_csv')) {
      if (error.code === '23505' && error.message.includes('clients_unique_normalized_code')) {
        throw new Error('A client code in this CSV already exists. No clients were imported.');
      }
      throw new Error(`Atomic client import failed: ${error.message}`);
    }

    let importedCount = 0;
    for (const row of rows) {
      const inserted = await runWithMissingColumnFallback(
        row,
        candidate => withSupabaseTimeout(clientSupabase.from('clients').insert([candidate]).select('id').single()),
        'clients'
      );
      if (inserted.error) {
        const info = getSupabaseErrorInfo(inserted.error);
        if (info.code === '23505') {
          throw new Error(`A client code in this CSV already exists after ${importedCount} imports.`);
        }
        throw new Error(`Client import failed after ${importedCount} imports: ${info.message}`);
      }
      importedCount += 1;
    }
    return importedCount;
  }

  public async ensureClientDriveFolder(id: number): Promise<ClientProfile> {
    if (typeof window !== 'undefined') return requestDatabase('ensureClientDriveFolder', { id });
    const db = getSupabaseClient();
    const { data: profile, error: profileError } = await withSupabaseTimeout(db.from('clients').select('*').eq('id', id).single());
    if (profileError || !profile) throw new Error('Saved client could not be loaded.');
    const saved = mapRowToClient(profile);
    const rawCode = String(saved.client_code || '').trim();
    if (!/^\d{1,3}$/.test(rawCode)) throw new Error('Client code requires review.');
    const { data: grouped, error: groupError } = await withSupabaseTimeout(db.from('clients').select('*').in('client_code', Array.from(new Set([rawCode, rawCode.padStart(3, '0'), String(Number(rawCode))]))));
    if (groupError || !grouped) throw new Error('Existing client folders could not be checked.');
    const request = buildAutomaticClientFolderRequest(saved, grouped.map(mapRowToClient));
    const response = await proxyAppsScript(request);
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error('Automatic Drive folder could not be verified. Client remains unchanged.');
    const folderId = requireAutomaticFolderReply(data, request.savedFolderId);
    if (saved.drive_folder_id === folderId) return saved;
    const query = db.from('clients').update({ drive_folder_id: folderId, updated_at: new Date().toISOString() }).eq('id', id);
    const updated = await (profile.drive_folder_id === '' ? query.eq('drive_folder_id', '') : query.is('drive_folder_id', null)).select('*').maybeSingle();
    if (updated.error || !updated.data || updated.data.drive_folder_id !== folderId) throw new Error('Folder association was not saved. Reload the client before retrying.');
    return mapRowToClient(updated.data);
  }

  public async updateClient(id: number, updates: Partial<ClientProfile>): Promise<ClientProfile | null> {
    if (typeof window !== 'undefined') return requestDatabase('updateClient', { id, updates });
    const { isConfigured } = getSupabaseCredentials();
    if (isConfigured) {
      const client = getSupabaseClient();
      const row = mapClientToRow(updates);
      row.updated_at = new Date().toISOString();
      const { data, error } = await runWithMissingColumnFallback(
        row,
        candidate => withSupabaseTimeout(client.from('clients').update(candidate).eq('id', id).select().maybeSingle()),
        'clients'
      );
      if (error) throw new Error(`Supabase client update failed: ${getSupabaseErrorInfo(error).message}`);
      if (!data) throw new Error('Supabase client update returned no client. It may have been deleted or access denied.');
      const updated = mapRowToClient(data);
      return updated;
    }

    throw new Error('Supabase server credentials are not configured. Client was not updated.');
  }

  public async deleteClient(id: number): Promise<boolean> {
    if (typeof window !== 'undefined') return requestDatabase('deleteClient', { id });
    const { isConfigured } = getSupabaseCredentials();
    if (isConfigured) {
      const client = getSupabaseClient();
      const { data, error } = await withSupabaseTimeout(client.from('clients').delete().eq('id', id).select('id').maybeSingle());
      if (error) throw new Error(`Supabase client delete failed: ${error.message}`);
      if (!data) throw new Error('Supabase client delete returned no client. It may have been deleted or access denied.');
      return true;
    }

    throw new Error('Supabase server credentials are not configured. Client was not deleted.');
  }

  // -------------------------------------------------------------
  // HISTORY AUDIT LOGS
  // -------------------------------------------------------------
  public async getHistory(recordId: number): Promise<HistoryLog[]> {
    if (typeof window !== 'undefined') return requestDatabase('getHistory', { recordId });
    const { isConfigured } = getSupabaseCredentials();

    if (!isConfigured) throw new Error('Supabase server credentials are not configured.');

    try {
      const client = getSupabaseClient();
      const { data, error } = await client
        .from('trademark_history')
        .select('*')
        .eq('record_id', recordId)
        .order('id', { ascending: false });

      if (!error && Array.isArray(data)) {
        return data.map((d: any) => ({
          id: Number(d.id),
          record_id: Number(d.record_id),
          action: d.status || d.action || 'STAGE_UPDATE',
          notes: d.notes || '',
          created_at: d.created_at || new Date().toISOString()
        }));
      }
      throw new Error(`Supabase history query failed: ${error?.message || 'Invalid response'}`);
    } catch (error) {
      throw error instanceof Error ? error : new Error('Supabase history query failed.');
    }
  }

  public async addHistory(recordId: number, status: string, notes: string): Promise<HistoryLog> {
    if (typeof window !== 'undefined') return requestDatabase('addHistory', { recordId, status, notes });
    const { isConfigured } = getSupabaseCredentials();
    if (isConfigured) {
      const client = getSupabaseClient();
      const { data, error } = await withSupabaseTimeout(client.from('trademark_history').insert([{
        record_id: recordId,
        status,
        notes,
        created_at: new Date().toISOString()
      }]).select().single());
      if (error) throw new Error(`Supabase history save failed: ${error.message}`);
      if (!data) throw new Error('Supabase history save returned no row.');
      return {
        id: Number(data.id),
        record_id: Number(data.record_id),
        action: data.status || status,
        notes: data.notes || notes,
        created_at: data.created_at || new Date().toISOString(),
      };
    }

    if (!isConfigured) throw new Error('Supabase server credentials are not configured. History was not saved.');
    throw new Error('Supabase history could not be saved.');
  }

  public async getDocumentReferences(recordId: number): Promise<DocumentAttachment[]> {
    if (typeof window !== 'undefined') return requestDatabase('getDocumentReferences', { recordId });
    if (!Number.isSafeInteger(recordId) || recordId < 1) throw new Error('A valid case ID is required.');
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured.');
    const client = getSupabaseClient();
    const { data, error } = await withSupabaseTimeout(
      client.from('trademark_documents').select('*').eq('record_id', recordId).order('id', { ascending: false })
    );
    if (error) throw new Error(`Case attachments could not be loaded: ${error.message}`);
    return (data || []).map((row: any) => ({
      id: Number(row.id),
      record_id: Number(row.record_id),
      file_name: String(row.file_name || 'Attachment'),
      file_type: String(row.file_type || ''),
      file_url: String(row.file_url || ''),
      file_size: row.file_size == null ? undefined : Number(row.file_size),
      created_at: String(row.created_at || ''),
    }));
  }

  public async saveDocumentReferences(documents: Array<Omit<DocumentAttachment, 'id' | 'created_at'> & { file_size?: number }>): Promise<number> {
    if (typeof window !== 'undefined') return requestDatabase('saveDocumentReferences', { documents });
    if (documents.length === 0) return 0;
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) throw new Error('Supabase server credentials are not configured. Document references were not saved.');

    const client = getSupabaseClient();
    const byRecord = new Map<number, typeof documents>();
    for (const document of documents) {
      if (!Number.isSafeInteger(document.record_id) || document.record_id < 1 || !safeAssetHref(document.file_url) || !document.file_name || document.file_name.length > 240) {
        throw new Error('Every document reference requires a valid case ID, file name and safe HTTPS or supported embedded file URL.');
      }
      byRecord.set(document.record_id, [...(byRecord.get(document.record_id) || []), document]);
    }

    let savedCount = 0;
    for (const [recordId, recordDocuments] of byRecord) {
      const { data: existing, error: readError } = await withSupabaseTimeout(
        client.from('trademark_documents').select('file_url').eq('record_id', recordId)
      );
      if (readError) throw new Error(`Existing document references could not be checked: ${readError.message}`);

      const knownUrls = new Set((existing || []).map(row => String(row.file_url || '')).filter(Boolean));
      const uniqueNew = new Map<string, typeof recordDocuments[number]>();
      for (const document of recordDocuments) {
        if (!knownUrls.has(document.file_url)) uniqueNew.set(document.file_url, document);
      }
      if (uniqueNew.size === 0) continue;

      const rows = Array.from(uniqueNew.values()).map(document => ({
        record_id: document.record_id,
        file_name: document.file_name,
        file_size: document.file_size,
        file_type: document.file_type,
        file_url: document.file_url,
      }));
      const { data, error } = await withSupabaseTimeout(
        client.from('trademark_documents').insert(rows).select()
      );
      if (error) throw new Error(`Document reference save failed: ${error.message}`);
      if (!Array.isArray(data) || data.length !== rows.length) {
        throw new Error('Supabase returned an incomplete document-reference save.');
      }
      savedCount += data.length;
    }
    return savedCount;
  }

}

export const supabaseDB = new SupabaseDBService();
