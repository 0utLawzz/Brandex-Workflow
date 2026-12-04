import { getSupabaseClient, getSupabaseCredentials } from './supabase';
import { standaloneDB, RecordItem, ClientProfile, HistoryLog, DocumentAttachment } from './standalone-db';
import { decodeCaseNotesAndNoImage, encodeCaseNotesAndNoImage, mapCaseFieldsFromRow, mapCaseFieldsToRow } from './case-fields';
import { normalizeSeriesCode, validateSeriesUpdate, type CaseSeriesUpdateInput } from './case-series';
import { validateWorkflowTransition } from './case-workflow';

export interface CaseSeries {
  id: number;
  series_code: string;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

const SUPABASE_REQUEST_TIMEOUT_MS = 10000;

interface MockDbState {
  nextRecordId: number;
  nextClientId: number;
  nextHistoryId: number;
  nextDocId: number;
  nextSeriesId: number;
  records: RecordItem[];
  clients: ClientProfile[];
  history: HistoryLog[];
  documents: DocumentAttachment[];
  series: CaseSeries[];
}

declare global {
  var __brandexMockDb: MockDbState | undefined;
}

function getMockDb(): MockDbState {
  if (!globalThis.__brandexMockDb) {
    const now = new Date().toISOString();
    globalThis.__brandexMockDb = {
      nextRecordId: 5,
      nextClientId: 4,
      nextHistoryId: 5,
      nextDocId: 1,
      nextSeriesId: 5,
      series: [
        { id: 1, series_code: 'A', is_active: true, sort_order: 1, created_at: now, updated_at: now },
        { id: 2, series_code: 'X', is_active: true, sort_order: 2, created_at: now, updated_at: now },
        { id: 3, series_code: 'N', is_active: true, sort_order: 3, created_at: now, updated_at: now },
        { id: 4, series_code: 'B', is_active: true, sort_order: 4, created_at: now, updated_at: now },
      ],
      clients: [
        {
          id: 1,
          client_code: '646',
          client_prefix: 'A',
          client_name: 'MUHAMMAD USMAN RAZA',
          father_name: 'HAJI ABDUL RAZZAQ',
          trading_as: 'AEROFLEX LOGISTICS PAKISTAN',
          cnic: '35201-1234567-1',
          address: 'PLOT 14, SECTOR I-9, ISLAMABAD',
          city: 'ISLAMABAD',
          consultant_name: 'BRANDEX LAW ASSOCIATES',
          total_cases: 2,
          created_at: now,
        },
        {
          id: 2,
          client_code: '647',
          client_prefix: 'X',
          client_name: 'CHAUDHRY ASLAM PERVAIZ',
          father_name: 'CHAUDHRY BASHIR AHMED',
          trading_as: 'GOLDEN AGRI FOODS',
          cnic: '35102-9988776-5',
          address: 'G.T. ROAD, GUJRANWALA',
          city: 'GUJRANWALA',
          consultant_name: 'BRANDEX LAW ASSOCIATES',
          total_cases: 1,
          created_at: now,
        },
        {
          id: 3,
          client_code: '648',
          client_prefix: 'N',
          client_name: 'HAMZA KHALID',
          father_name: 'KHALID MEHMOOD',
          trading_as: 'ZENITH CLOUD INNOVATIONS',
          cnic: '35202-3344556-7',
          address: 'ARFA SOFTWARE TECHNOLOGY PARK, LAHORE',
          city: 'LAHORE',
          consultant_name: 'BRANDEX LAW ASSOCIATES',
          total_cases: 1,
          created_at: now,
        },
      ],
      records: [
        {
          id: 4,
          clientId: 3,
          date: '18/10/2026',
          issueDate: '18/10/2026',
          folder: 'ZENITH TECH SOFTWARES',
          tm: 'TM-620441',
          classNo: '42',
          appName: 'HAMZA KHALID',
          appTrade: 'ZENITH CLOUD INNOVATIONS',
          conName: 'BRANDEX LAW ASSOCIATES',
          lawFirm: 'BRANDEX LAW ASSOCIATES',
          status: 'IN REVIEW',
          filingProcess: 'IN REVIEW',
          selectionMenu: 'N',
          clientCode: '648',
          caseNo: '001',
          cnic: '35202-3344556-7',
          address: 'ARFA SOFTWARE TECHNOLOGY PARK, LAHORE',
          year: '2026',
          notes: 'Filing completed, waiting for hearing notice.',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 3,
          clientId: 2,
          date: '12/10/2026',
          issueDate: '12/10/2026',
          folder: 'GOLDEN GRAIN MILLS',
          tm: 'TM-614882',
          classNo: '30',
          appName: 'CHAUDHRY ASLAM PERVAIZ',
          appTrade: 'GOLDEN AGRI FOODS',
          conName: 'BRANDEX LAW ASSOCIATES',
          lawFirm: 'BRANDEX LAW ASSOCIATES',
          status: 'APPROVED',
          filingProcess: 'APPROVED',
          selectionMenu: 'X',
          clientCode: '647',
          caseNo: '001',
          cnic: '35102-9988776-5',
          address: 'G.T. ROAD, GUJRANWALA',
          year: '2026',
          notes: 'Trademark advertised in Trademark Journal.',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 2,
          clientId: 1,
          date: '05/10/2026',
          issueDate: '05/10/2026',
          folder: 'NOVACURE PHARMA',
          tm: 'TM-602114',
          classNo: '5',
          appName: 'DR. TARIQ MAHMOOD',
          appTrade: 'NOVACURE HEALTH LABORATORIES',
          conName: 'BRANDEX LAW ASSOCIATES',
          lawFirm: 'BRANDEX LAW ASSOCIATES',
          status: 'DELIVERED',
          filingProcess: 'DELIVERED',
          trackingId: 'LCS-7718290',
          dispatchedDate: 'Mon 09-Nov-2026',
          dispatchedNote: 'Original Registration Certificate dispatched via Leopards.',
          deliveredDate: '12-Nov-26',
          receiverName: 'DR. TARIQ MAHMOOD (DIRECTOR)',
          selectionMenu: 'A',
          clientCode: '646',
          caseNo: '002',
          cnic: '37405-7654321-3',
          address: 'COMMERCIAL PLAZA, BLUE AREA, ISLAMABAD',
          year: '2026',
          notes: 'Delivered with signed acknowledgment copy.',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 1,
          clientId: 1,
          date: '02/10/2026',
          issueDate: '02/10/2026',
          folder: 'AEROFLEX COURIER',
          tm: 'TM-589201',
          classNo: '39',
          appName: 'MUHAMMAD USMAN RAZA',
          appTrade: 'AEROFLEX LOGISTICS PAKISTAN',
          conName: 'BRANDEX LAW ASSOCIATES',
          lawFirm: 'BRANDEX LAW ASSOCIATES',
          status: 'DISPATCHED',
          filingProcess: 'DISPATCHED',
          trackingId: 'TCS-99201488',
          dispatchedDate: 'Tue 10-Nov-2026',
          dispatchedNote: 'Dispatched hardcopy Form TM-1 and TM-48 via TCS Express.',
          selectionMenu: 'A',
          clientCode: '646',
          caseNo: '001',
          cnic: '35201-1234567-1',
          address: 'PLOT 14, SECTOR I-9, ISLAMABAD',
          year: '2026',
          notes: 'Priority examination requested.',
          createdAt: now,
          updatedAt: now,
        },
      ],
      history: [
        { id: 4, record_id: 4, action: 'IN REVIEW', notes: 'Filing completed, waiting for hearing notice.', created_at: now },
        { id: 3, record_id: 3, action: 'APPROVED', notes: 'Trademark advertised in Trademark Journal.', created_at: now },
        { id: 2, record_id: 2, action: 'DELIVERED', notes: 'Delivered with signed acknowledgment copy.', created_at: now },
        { id: 1, record_id: 1, action: 'DISPATCHED', notes: 'Dispatched hardcopy Form TM-1 and TM-48 via TCS Express.', created_at: now },
      ],
      documents: [],
    };
  }
  return globalThis.__brandexMockDb;
}

export function listLocalMockRecords(): RecordItem[] {
  return [...getMockDb().records].sort((a, b) => b.id - a.id);
}

async function requestDatabase<T>(operation: string, payload: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch('/api/database', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ operation, ...payload }),
  });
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

// Helper to map DB row to RecordItem
export function mapRowToRecord(row: any): RecordItem {
  const savedNotes = decodeCaseNotesAndNoImage(row.notes, row.no_img || row.noImg);
  return {
    id: Number(row.id),
    ...mapCaseFieldsFromRow(row),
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
    dispatchedImage: row.dispatched_image || row.dispatch_receipt || row.dispatchedImage || '',
    dispatchedDocName: row.dispatched_doc_name || row.dispatchedDocName || '',
    dispatchedDocType: row.dispatched_doc_type || row.dispatchedDocType || '',
    deliveredDate: row.delivered_date || row.deliveredDate || '',
    receiverName: row.receiver_name || row.receiverName || '',
    receiptImage: row.receipt_image || row.receiptImage || '',
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString()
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
  if (record.date !== undefined) row.issue_date = record.date;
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
  if (record.dispatchedImage !== undefined) row.dispatched_image = record.dispatchedImage;
  if (record.dispatchedDocName !== undefined) row.dispatched_doc_name = record.dispatchedDocName;
  if (record.dispatchedDocType !== undefined) row.dispatched_doc_type = record.dispatchedDocType;
  if (record.deliveredDate !== undefined) row.delivered_date = record.deliveredDate;
  if (record.receiverName !== undefined) row.receiver_name = record.receiverName;
  if (record.receiptImage !== undefined) row.receipt_image = record.receiptImage;
  if (record.notes !== undefined || record.noImg !== undefined) {
    row.notes = record.noImg !== undefined
      ? encodeCaseNotesAndNoImage(record.notes, record.noImg || '')
      : record.notes;
  }
  row.updated_at = new Date().toISOString();

  return row;
}

// Helper to map DB row to ClientProfile
export function mapRowToClient(row: any): ClientProfile {
  return {
    id: Number(row.id),
    client_code: row.client_code || '',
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
  if (client.client_code !== undefined) row.client_code = client.client_code;
  if (client.client_name !== undefined) row.name = client.client_name;
  if (client.father_name !== undefined) row.father_name = client.father_name;
  if (client.trading_as !== undefined) row.company_name = client.trading_as;
  if (client.cnic !== undefined) row.cnic = client.cnic;
  if (client.address !== undefined) row.address = client.address;
  if (client.consultant_name !== undefined) row.consultant_name = client.consultant_name;
  if (client.total_cases !== undefined) row.total_cases = client.total_cases;
  return row;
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
    const { url, isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      return {
        connected: false,
        tableReady: false,
        error: 'Supabase credentials not configured (running in local in-memory mode)',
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
          error: error.message || 'Table schema not found',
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
        error: err.message || 'Connection failed',
        url
      };
    }
  }

  // -------------------------------------------------------------
  // CASE SERIES
  // -------------------------------------------------------------
  public async getSeries(): Promise<CaseSeries[]> {
    if (typeof window !== 'undefined') return requestDatabase<CaseSeries[]>('getSeries');
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      return [...getMockDb().series].sort((a, b) => a.sort_order - b.sort_order || a.series_code.localeCompare(b.series_code));
    }

    const client = getSupabaseClient();
    const { data, error } = await withSupabaseTimeout(
      client.from('case_series').select('*').order('sort_order', { ascending: true }).order('series_code', { ascending: true })
    );
    if (error) throw new Error(`Shared series could not be loaded: ${error.message}`);
    return (data || []).map((row: any) => ({
      id: Number(row.id),
      series_code: String(row.series_code),
      is_active: Boolean(row.is_active),
      sort_order: Number(row.sort_order) || 0,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  }

  public async addSeries(seriesCode: string): Promise<CaseSeries> {
    if (typeof window !== 'undefined') return requestDatabase<CaseSeries>('addSeries', { seriesCode });
    const normalized = normalizeSeriesCode(seriesCode);
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      if (db.series.some(s => s.series_code.toUpperCase() === normalized)) {
        throw new Error(`Series ${normalized} already exists.`);
      }
      const maxOrder = db.series.reduce((m, s) => Math.max(m, s.sort_order), 0);
      const now = new Date().toISOString();
      const created: CaseSeries = {
        id: db.nextSeriesId++,
        series_code: normalized,
        is_active: true,
        sort_order: maxOrder + 1,
        created_at: now,
        updated_at: now,
      };
      db.series.push(created);
      return created;
    }

    const client = getSupabaseClient();
    const { data: existing } = await withSupabaseTimeout(
      client.from('case_series').select('id').eq('series_code', normalized).maybeSingle()
    );
    if (existing) throw new Error(`Series ${normalized} already exists.`);

    const { data: rows } = await withSupabaseTimeout(
      client.from('case_series').select('sort_order').order('sort_order', { ascending: false }).limit(1)
    );
    const nextOrder = (rows?.[0]?.sort_order ?? 0) + 1;

    const { data, error } = await withSupabaseTimeout(
      client.from('case_series').insert([{ series_code: normalized, is_active: true, sort_order: nextOrder }]).select().single()
    );
    if (error || !data) throw new Error(`Series could not be created: ${error?.message || 'No row returned'}`);
    return {
      id: Number(data.id),
      series_code: String(data.series_code),
      is_active: Boolean(data.is_active),
      sort_order: Number(data.sort_order) || 0,
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
  }

  public async updateSeries(id: number, updates: CaseSeriesUpdateInput): Promise<CaseSeries> {
    if (typeof window !== 'undefined') return requestDatabase<CaseSeries>('updateSeries', { id, updates });
    const validated = validateSeriesUpdate(updates);
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const idx = db.series.findIndex(s => s.id === id);
      if (idx < 0) throw new Error('Series was not found.');
      const current = db.series[idx];
      if (validated.series_code && validated.series_code !== current.series_code) {
        if (db.series.some(s => s.id !== id && s.series_code === validated.series_code)) {
          throw new Error(`Series ${validated.series_code} already exists.`);
        }
        if (db.records.some(r => (r.selectionMenu || '').toUpperCase() === current.series_code)) {
          throw new Error(`Series ${current.series_code} is already used by existing cases and cannot be renamed. Add a new series and deactivate this one instead.`);
        }
      }
      const updated: CaseSeries = {
        ...current,
        ...validated,
        updated_at: new Date().toISOString(),
      };
      db.series[idx] = updated;
      return updated;
    }

    const client = getSupabaseClient();
    const { data: current, error: loadError } = await withSupabaseTimeout(
      client.from('case_series').select('*').eq('id', id).maybeSingle()
    );
    if (loadError) throw new Error(`Series lookup failed: ${loadError.message}`);
    if (!current) throw new Error('Series was not found.');

    if (validated.series_code && validated.series_code !== current.series_code) {
      const { data: used } = await withSupabaseTimeout(
        client.from('trademark_records').select('id').ilike('selection_menu', current.series_code).limit(1)
      );
      if (used && used.length > 0) {
        throw new Error(`Series ${current.series_code} is already used by existing cases and cannot be renamed. Add a new series and deactivate this one instead.`);
      }
    }

    const { data, error } = await withSupabaseTimeout(
      client.from('case_series').update({ ...validated, updated_at: new Date().toISOString() }).eq('id', id).select().single()
    );
    if (error || !data) throw new Error(`Series update failed: ${error?.message || 'No row returned'}`);
    return {
      id: Number(data.id),
      series_code: String(data.series_code),
      is_active: Boolean(data.is_active),
      sort_order: Number(data.sort_order) || 0,
      created_at: data.created_at,
      updated_at: data.updated_at,
    };
  }

  // -------------------------------------------------------------
  // RECORDS
  // -------------------------------------------------------------
  public async getRecords(): Promise<{ records: RecordItem[]; source: 'supabase' | 'local'; error?: string }> {
    if (typeof window !== 'undefined') return requestDatabase('getRecords');
    const { isConfigured } = getSupabaseCredentials();

    if (!isConfigured) {
      return { records: listLocalMockRecords(), source: 'local' };
    }

    try {
      const client = getSupabaseClient();
      const { data, error } = await withSupabaseTimeout(client
        .from('trademark_records')
        .select('*')
        .order('id', { ascending: false }));

      if (error) {
        console.error('[SupabaseDB] Supabase records query failed:', error.message);
        return { records: [], source: 'supabase', error: error.message };
      }

      if (Array.isArray(data)) {
        const mapped = data.map(mapRowToRecord);

        return { records: mapped, source: 'supabase' };
      }

      return { records: [], source: 'supabase', error: 'Supabase returned an invalid records response.' };
    } catch (err: any) {
      console.warn('[SupabaseDB] Network or connection error:', err);
      return { records: [], source: 'supabase', error: err.message };
    }
  }

  public async addRecord(record: Omit<RecordItem, 'id'> & { id?: number }): Promise<RecordItem> {
    if (typeof window !== 'undefined') return requestDatabase('addRecord', { record });
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const now = new Date().toISOString();
      const newRecord: RecordItem = {
        ...record,
        id: record.id || db.nextRecordId++,
        createdAt: record.createdAt || now,
        updatedAt: now,
      };
      db.records.unshift(newRecord);
      db.history.unshift({
        id: db.nextHistoryId++,
        record_id: newRecord.id,
        action: 'RECORD_CREATED',
        notes: `Case #${newRecord.caseNo || '001'} created with initial status: ${newRecord.status || 'PENDING'}`,
        created_at: now,
      });
      return newRecord;
    }

    try {
      const client = getSupabaseClient();
      const row = mapRecordToRow(record);
      row.selection_menu = record.selectionMenu ?? '';
      row.client_code = record.clientCode ?? '';
      row.case_no = record.caseNo ?? '';
      if (record.id) row.id = record.id;
      row.created_at = new Date().toISOString();

      let { data, error } = await client
        .from('trademark_records')
        .insert([row])
        .select()
        .single();

      // Existing projects may not yet have applied the additive client relationship migration.
      if (error?.message.includes('client_id') && row.client_id !== undefined) {
        delete row.client_id;
        const retry = await client.from('trademark_records').insert([row]).select().single();
        data = retry.data;
        error = retry.error;
      }

      if (!error && data) {
        const inserted = mapRowToRecord(data);
        try {
          const { error: historyError } = await client.from('trademark_history').insert([{
            record_id: inserted.id,
            status: 'RECORD_CREATED',
            notes: `Case #${inserted.caseNo || '001'} created with initial status: ${inserted.status || 'PENDING'}`,
            created_at: new Date().toISOString(),
          }]);
          if (historyError) console.warn('[SupabaseDB] Initial case history was not saved remotely:', historyError.message);
        } catch (historyError) {
          console.warn('[SupabaseDB] Initial case history request failed:', historyError);
        }
        return inserted;
      } else if (error) {
        console.warn('[SupabaseDB] Record insert failed on remote DB:', error.message);
        throw new Error(`Supabase record save failed: ${error.message}`);
      }
    } catch (err) {
      console.warn('[SupabaseDB] Error sending record to Supabase:', err);
      throw err;
    }
    throw new Error('Supabase record save failed.');
  }

  public async importRecords(records: Array<Omit<RecordItem, 'id'>>): Promise<number> {
    if (typeof window !== 'undefined') return requestDatabase('importRecords', { records });
    if (records.length === 0) return 0;
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const now = new Date().toISOString();
      for (const record of records) {
        db.records.unshift({
          ...record,
          id: db.nextRecordId++,
          createdAt: record.createdAt || now,
          updatedAt: now,
        });
      }
      return records.length;
    }

    const client = getSupabaseClient();
    let importedCount = 0;
    for (let offset = 0; offset < records.length; offset += 100) {
      const batch = records.slice(offset, offset + 100);
      const rows = batch.map(record => {
        const row = mapRecordToRow(record);
        row.selection_menu = record.selectionMenu ?? '';
        row.client_code = record.clientCode ?? '';
        row.case_no = record.caseNo ?? '';
        delete row.id;
        row.created_at = record.createdAt || new Date().toISOString();
        return row;
      });

      let result = await withSupabaseTimeout(client.from('trademark_records').insert(rows).select());
      if (result.error?.message.includes('client_id') && rows.some(row => row.client_id !== undefined)) {
        const compatibleRows = rows.map(row => {
          const compatibleRow = { ...row };
          delete compatibleRow.client_id;
          return compatibleRow;
        });
        result = await withSupabaseTimeout(client.from('trademark_records').insert(compatibleRows).select());
      }
      if (result.error) {
        throw new Error(`CSV import saved ${importedCount} of ${records.length} cases before failing: ${result.error.message}`);
      }
      const inserted = Array.isArray(result.data) ? result.data.map(mapRowToRecord) : [];
      if (inserted.length !== batch.length) {
        throw new Error(`CSV import saved ${importedCount + inserted.length} of ${records.length} cases; Supabase returned an incomplete batch.`);
      }
      importedCount += inserted.length;
    }
    return importedCount;
  }

  public async updateRecord(id: number, updates: Partial<RecordItem>): Promise<RecordItem | null> {
    if (typeof window !== 'undefined') return requestDatabase('updateRecord', { id, updates });
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const idx = db.records.findIndex(r => r.id === id);
      if (idx < 0) throw new Error('Case was not found.');
      const updated: RecordItem = {
        ...db.records[idx],
        ...updates,
        id,
        updatedAt: new Date().toISOString(),
      };
      db.records[idx] = updated;
      if (updates.dispatchedImage) {
        db.documents.unshift({
          id: db.nextDocId++,
          record_id: id,
          file_name: updates.dispatchedDocName || `Dispatch_Receipt_${updates.trackingId || id}`,
          file_type: updates.dispatchedDocType || (updates.dispatchedImage.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg'),
          file_url: updates.dispatchedImage,
          created_at: new Date().toISOString(),
        });
      }
      return updated;
    }

    const client = getSupabaseClient();
    const row = mapRecordToRow(updates);

    let result = await withSupabaseTimeout(client.from('trademark_records').update(row).eq('id', id).select().maybeSingle());
    if (result.error && result.error.message.includes('dispatched_image')) {
      delete row.dispatched_image;
      delete row.dispatched_doc_name;
      delete row.dispatched_doc_type;
      result = await withSupabaseTimeout(client.from('trademark_records').update(row).eq('id', id).select().maybeSingle());
    }
    if (result.error) throw new Error(`Supabase record update failed: ${result.error.message}`);
    if (!result.data) throw new Error('Supabase record update returned no case. It may have been deleted or access denied.');

    const updated = mapRowToRecord(result.data);
    if (updates.dispatchedImage) {
      const { error: documentError } = await withSupabaseTimeout(client.from('trademark_documents').insert([{
        record_id: id,
        file_name: updates.dispatchedDocName || `Dispatch_Receipt_${updates.trackingId || id}`,
        file_type: updates.dispatchedDocType || (updates.dispatchedImage.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg'),
        file_url: updates.dispatchedImage,
        created_at: new Date().toISOString()
      }]));
      if (documentError) throw new Error(`Case was updated, but dispatch proof reference save failed: ${documentError.message}`);
    }
    return updated;
  }

  public async updateRecordWithHistory(id: number, updates: Partial<RecordItem>, auditNote: string): Promise<RecordItem | null> {
    if (typeof window !== 'undefined') return requestDatabase('updateRecordWithHistory', { id, updates, auditNote });
    const updated = await this.updateRecord(id, updates);
    await this.addHistory(id, 'RECORD UPDATED', auditNote || 'Case metadata edited');
    return updated;
  }

  public async deleteRecord(id: number): Promise<boolean> {
    if (typeof window !== 'undefined') return requestDatabase('deleteRecord', { id });
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const before = db.records.length;
      db.records = db.records.filter(r => r.id !== id);
      if (db.records.length === before) throw new Error('Case was not found.');
      return true;
    }

    const client = getSupabaseClient();
    const { data, error } = await withSupabaseTimeout(client.from('trademark_records').delete().eq('id', id).select('id').maybeSingle());
    if (error) throw new Error(`Supabase record delete failed: ${error.message}`);
    if (!data) throw new Error('Supabase record delete returned no case. It may have been deleted or access denied.');
    return true;
  }

  public async bulkUpdateStatus(
    ids: number[],
    newStatus: string,
    auditNote?: string,
    meta?: {
      dispatchedDate?: string;
      dispatchedNote?: string;
      dispatchedImage?: string;
      dispatchedDocName?: string;
      dispatchedDocType?: string;
      deliveredDate?: string;
      receiverName?: string;
      receiptImage?: string;
      trackingId?: string;
    }
  ): Promise<void> {
    if (typeof window !== 'undefined') {
      await requestDatabase('bulkUpdateStatus', { ids, newStatus, auditNote, meta });
      return;
    }
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const idSet = new Set(ids);
      const targets = db.records.filter(r => idSet.has(r.id));
      if (targets.length !== ids.length) throw new Error('One or more selected cases were not found.');
      for (const target of targets) {
        const check = validateWorkflowTransition(target.status, newStatus, {
          dispatchedDate: meta?.dispatchedDate,
          dispatchedNote: meta?.dispatchedNote,
          trackingId: meta?.trackingId || target.trackingId,
          dispatchedImage: meta?.dispatchedImage,
          deliveredDate: meta?.deliveredDate,
          receiverName: meta?.receiverName,
          receiptImage: meta?.receiptImage,
        });
        if (!check.valid) throw new Error(check.error || 'Invalid workflow transition.');
      }
      const now = new Date().toISOString();
      db.records = db.records.map(r => {
        if (!idSet.has(r.id)) return r;
        const updated: RecordItem = {
          ...r,
          status: newStatus,
          filingProcess: newStatus,
          updatedAt: now,
          ...(meta?.dispatchedDate ? { dispatchedDate: meta.dispatchedDate } : {}),
          ...(meta?.dispatchedNote ? { dispatchedNote: meta.dispatchedNote } : {}),
          ...(meta?.dispatchedImage ? { dispatchedImage: meta.dispatchedImage } : {}),
          ...(meta?.dispatchedDocName ? { dispatchedDocName: meta.dispatchedDocName } : {}),
          ...(meta?.dispatchedDocType ? { dispatchedDocType: meta.dispatchedDocType } : {}),
          ...(meta?.deliveredDate ? { deliveredDate: meta.deliveredDate } : {}),
          ...(meta?.receiverName ? { receiverName: meta.receiverName } : {}),
          ...(meta?.receiptImage ? { receiptImage: meta.receiptImage } : {}),
        };
        if (meta?.dispatchedImage) {
          db.documents.unshift({
            id: db.nextDocId++,
            record_id: r.id,
            file_name: meta.dispatchedDocName || `Dispatch_Receipt_${r.id}`,
            file_type: meta.dispatchedDocType || (meta.dispatchedImage.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg'),
            file_url: meta.dispatchedImage,
            created_at: now,
          });
        }
        db.history.unshift({
          id: db.nextHistoryId++,
          record_id: r.id,
          action: newStatus,
          notes: auditNote || `Bulk stage updated to ${newStatus}`,
          created_at: now,
        });
        return updated;
      });
      return;
    }

    const client = getSupabaseClient();
    const updatePayload: Record<string, any> = {
        status: newStatus,
        filing_process: newStatus,
        updated_at: new Date().toISOString(),
        ...(meta?.dispatchedDate ? { dispatched_date: meta.dispatchedDate } : {}),
        ...(meta?.dispatchedNote ? { dispatched_note: meta.dispatchedNote } : {}),
        ...(meta?.dispatchedImage ? { dispatched_image: meta.dispatchedImage } : {}),
        ...(meta?.dispatchedDocName ? { dispatched_doc_name: meta.dispatchedDocName } : {}),
        ...(meta?.dispatchedDocType ? { dispatched_doc_type: meta.dispatchedDocType } : {}),
        ...(meta?.deliveredDate ? { delivered_date: meta.deliveredDate } : {}),
        ...(meta?.receiverName ? { receiver_name: meta.receiverName } : {}),
        ...(meta?.receiptImage ? { receipt_image: meta.receiptImage } : {})
      };

    let { error } = await withSupabaseTimeout(client
        .from('trademark_records')
        .update(updatePayload)
        .in('id', ids));
    if (error && error.message.includes('dispatched_image')) {
      delete updatePayload.dispatched_image;
      delete updatePayload.dispatched_doc_name;
      delete updatePayload.dispatched_doc_type;
      const retry = await withSupabaseTimeout(client
        .from('trademark_records')
        .update(updatePayload)
        .in('id', ids));
      error = retry.error;
    }
    if (error) throw new Error(`Supabase bulk status update failed: ${error.message}`);

    if (meta?.dispatchedImage) {
      const docRows = ids.map(id => ({
          record_id: id,
          file_name: meta.dispatchedDocName || `Dispatch_Receipt_${id}`,
          file_type: meta.dispatchedDocType || (meta.dispatchedImage!.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg'),
          file_url: meta.dispatchedImage,
          created_at: new Date().toISOString()
      }));
      const { error: documentError } = await withSupabaseTimeout(client.from('trademark_documents').insert(docRows));
      if (documentError) throw new Error(`Dispatch proof save failed: ${documentError.message}`);
    }

    const historyRows = ids.map(id => ({
        record_id: id,
        status: newStatus,
        notes: auditNote || `Bulk stage updated to ${newStatus}`,
        created_at: new Date().toISOString()
    }));

    const { error: historyError } = await withSupabaseTimeout(client.from('trademark_history').insert(historyRows));
    if (historyError) throw new Error(`Status updated, but history logging failed: ${historyError.message}`);
  }

  public async bulkAssignClient(ids: number[], clientProfile: ClientProfile): Promise<void> {
    if (typeof window !== 'undefined') {
      await requestDatabase('bulkAssignClient', { ids, clientProfile });
      return;
    }
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const idSet = new Set(ids);
      const now = new Date().toISOString();
      db.records = db.records.map(r => {
        if (!idSet.has(r.id)) return r;
        return {
          ...r,
          clientCode: clientProfile.client_code,
          appName: clientProfile.client_name,
          appTrade: clientProfile.trading_as,
          fatherName: clientProfile.father_name,
          cnic: clientProfile.cnic,
          address: clientProfile.address,
          conName: clientProfile.consultant_name || r.conName,
          lawFirm: clientProfile.consultant_name || r.lawFirm,
          updatedAt: now,
        };
      });
      return;
    }

    const client = getSupabaseClient();
    const { error } = await withSupabaseTimeout(client
        .from('trademark_records')
        .update({
          client_code: clientProfile.client_code,
          applicant_name: clientProfile.client_name,
          trading_as: clientProfile.trading_as,
          father_name: clientProfile.father_name,
          cnic: clientProfile.cnic,
          address: clientProfile.address,
          consultant_name: clientProfile.consultant_name,
          updated_at: new Date().toISOString()
        })
        .in('id', ids));
    if (error) throw new Error(`Supabase client reassignment failed: ${error.message}`);
  }

  // -------------------------------------------------------------
  // CLIENTS
  // -------------------------------------------------------------
  public async getClients(): Promise<{ clients: ClientProfile[]; source: 'supabase' | 'local'; error?: string }> {
    if (typeof window !== 'undefined') return requestDatabase('getClients');
    const { isConfigured } = getSupabaseCredentials();

    if (!isConfigured) {
      return { clients: [...getMockDb().clients].sort((a, b) => b.id - a.id), source: 'local' };
    }

    try {
      const client = getSupabaseClient();
      const { data, error } = await withSupabaseTimeout(client
        .from('clients')
        .select('*')
        .order('id', { ascending: false }));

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

  public async getBackupSnapshot(): Promise<string> {
    if (typeof window !== 'undefined') return requestDatabase('getBackupSnapshot');
    const [recordsResult, clientsResult] = await Promise.all([this.getRecords(), this.getClients()]);
    if (recordsResult.error || clientsResult.error) {
      throw new Error(`Backup stopped because cloud data could not be read: ${recordsResult.error || clientsResult.error}`);
    }
    if (recordsResult.source !== clientsResult.source) {
      throw new Error('Backup stopped because case and client data came from different sources. Reload and retry after the connection is restored.');
    }
    const { isConfigured } = getSupabaseCredentials();
    let history: HistoryLog[] | undefined;
    let documents: DocumentAttachment[] | undefined;
    if (isConfigured) {
      const client = getSupabaseClient();
      const [historyResult, documentsResult] = await Promise.all([
        withSupabaseTimeout(client.from('trademark_history').select('*')),
        withSupabaseTimeout(client.from('trademark_documents').select('*'))
      ]);
      if (historyResult.error || documentsResult.error) {
        throw new Error(`Backup stopped because history or document data could not be read: ${historyResult.error?.message || documentsResult.error?.message}`);
      }
      history = (historyResult.data || []).map((row: any) => ({
        id: Number(row.id), record_id: Number(row.record_id), action: row.status || row.action || 'STAGE_UPDATE', notes: row.notes || '', created_at: row.created_at || ''
      }));
      documents = (documentsResult.data || []).map((row: any) => ({
        id: Number(row.id), record_id: Number(row.record_id), file_name: row.file_name || '', file_type: row.file_type || '', file_url: row.file_url || '', created_at: row.created_at || ''
      }));
    } else {
      const db = getMockDb();
      history = [...db.history];
      documents = [...db.documents];
    }
    return standaloneDB.exportBackupJSON({
      records: recordsResult.records,
      clients: clientsResult.clients,
      ...(history ? { history } : {}),
      ...(documents ? { documents } : {})
    });
  }

  public async addClient(client: Omit<ClientProfile, 'id'> & { id?: number }): Promise<ClientProfile> {
    if (typeof window !== 'undefined') return requestDatabase('addClient', { client });
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const inserted: ClientProfile = {
        ...client,
        id: client.id || db.nextClientId++,
        total_cases: client.total_cases || 0,
        created_at: client.created_at || new Date().toISOString(),
      };
      db.clients.unshift(inserted);
      return inserted;
    }

    const clientSupabase = getSupabaseClient();
    const row = mapClientToRow(client);
    row.created_at = new Date().toISOString();

    const { data, error } = await withSupabaseTimeout(clientSupabase
      .from('clients')
      .insert([row])
      .select()
      .single());
    if (error || !data) throw new Error(`Supabase client save failed: ${error?.message || 'No row returned'}`);
    return mapRowToClient(data);
  }

  public async importClients(clients: Array<Omit<ClientProfile, 'id'>>): Promise<number> {
    if (typeof window !== 'undefined') return requestDatabase('importClients', { clients });
    if (clients.length === 0) return 0;
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const now = new Date().toISOString();
      for (const profile of clients) {
        db.clients.unshift({
          ...profile,
          id: db.nextClientId++,
          total_cases: profile.total_cases || 0,
          created_at: profile.created_at || now,
        });
      }
      return clients.length;
    }

    const client = getSupabaseClient();
    let importedCount = 0;
    for (let offset = 0; offset < clients.length; offset += 100) {
      const batch = clients.slice(offset, offset + 100);
      const rows = batch.map(profile => ({
        ...mapClientToRow(profile),
        created_at: profile.created_at || new Date().toISOString()
      }));
      const { data, error } = await withSupabaseTimeout(client.from('clients').insert(rows).select());
      if (error) {
        throw new Error(`CSV import saved ${importedCount} of ${clients.length} clients before failing: ${error.message}`);
      }
      const inserted = Array.isArray(data) ? data.map(mapRowToClient) : [];
      if (inserted.length !== batch.length) {
        throw new Error(`CSV import saved ${importedCount + inserted.length} of ${clients.length} clients; Supabase returned an incomplete batch.`);
      }
      importedCount += inserted.length;
    }
    return importedCount;
  }

  public async restoreBackupJSON(json: string): Promise<{ count: number; clients: number }> {
    if (typeof window !== 'undefined') return requestDatabase('restoreBackupJSON', { json });
    const parsed = standaloneDB.parseBackupJSON(json);
    if (!parsed.success) throw new Error(parsed.message);

    const records = (parsed.records || []).map(({ id: _id, ...record }) => record);
    const clients = parsed.clients || [];
    if (records.length) await this.importRecords(records);
    if (clients.length) await this.importClients(clients);
    return { count: records.length, clients: clients.length };
  }

  public async updateClient(id: number, updates: Partial<ClientProfile>): Promise<ClientProfile | null> {
    if (typeof window !== 'undefined') return requestDatabase('updateClient', { id, updates });
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const idx = db.clients.findIndex(c => c.id === id);
      if (idx < 0) throw new Error('Client was not found.');
      db.clients[idx] = { ...db.clients[idx], ...updates, id };
      return db.clients[idx];
    }

    const client = getSupabaseClient();
    const row = mapClientToRow(updates);
    row.updated_at = new Date().toISOString();
    const { data, error } = await withSupabaseTimeout(client.from('clients').update(row).eq('id', id).select().maybeSingle());
    if (error) throw new Error(`Supabase client update failed: ${error.message}`);
    if (!data) throw new Error('Supabase client update returned no client. It may have been deleted or access denied.');
    return mapRowToClient(data);
  }

  public async deleteClient(id: number): Promise<boolean> {
    if (typeof window !== 'undefined') return requestDatabase('deleteClient', { id });
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      const before = db.clients.length;
      db.clients = db.clients.filter(c => c.id !== id);
      if (db.clients.length === before) throw new Error('Client was not found.');
      return true;
    }

    const client = getSupabaseClient();
    const { data, error } = await withSupabaseTimeout(client.from('clients').delete().eq('id', id).select('id').maybeSingle());
    if (error) throw new Error(`Supabase client delete failed: ${error.message}`);
    if (!data) throw new Error('Supabase client delete returned no client. It may have been deleted or access denied.');
    return true;
  }

  // -------------------------------------------------------------
  // HISTORY AUDIT LOGS & DOCUMENT REFERENCES
  // -------------------------------------------------------------
  public async getHistory(recordId: number): Promise<HistoryLog[]> {
    if (typeof window !== 'undefined') return requestDatabase('getHistory', { recordId });
    const { isConfigured } = getSupabaseCredentials();

    if (!isConfigured) {
      return getMockDb().history.filter(h => h.record_id === recordId).sort((a, b) => b.id - a.id);
    }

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
    if (!isConfigured) {
      const db = getMockDb();
      const entry: HistoryLog = {
        id: db.nextHistoryId++,
        record_id: recordId,
        action: status,
        notes,
        created_at: new Date().toISOString(),
      };
      db.history.unshift(entry);
      return entry;
    }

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

  public async getDocumentReferences(recordId: number): Promise<DocumentAttachment[]> {
    if (typeof window !== 'undefined') return requestDatabase('getDocumentReferences', { recordId });
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      return getMockDb().documents.filter(d => d.record_id === recordId).sort((a, b) => b.id - a.id);
    }

    const client = getSupabaseClient();
    const { data, error } = await withSupabaseTimeout(
      client.from('trademark_documents').select('*').eq('record_id', recordId).order('id', { ascending: false })
    );
    if (error) throw new Error(`Document references could not be loaded: ${error.message}`);
    return (data || []).map((row: any) => ({
      id: Number(row.id),
      record_id: Number(row.record_id),
      file_name: row.file_name || '',
      file_type: row.file_type || '',
      file_url: row.file_url || '',
      file_size: row.file_size !== undefined && row.file_size !== null ? Number(row.file_size) : undefined,
      created_at: row.created_at || new Date().toISOString(),
    }));
  }

  public async saveDocumentReferences(documents: Array<Omit<DocumentAttachment, 'id' | 'created_at'> & { file_size?: number }>): Promise<number> {
    if (typeof window !== 'undefined') return requestDatabase('saveDocumentReferences', { documents });
    if (documents.length === 0) return 0;
    const { isConfigured } = getSupabaseCredentials();
    if (!isConfigured) {
      const db = getMockDb();
      let savedCount = 0;
      for (const document of documents) {
        if (!Number.isSafeInteger(document.record_id) || document.record_id < 1 || !document.file_url) {
          throw new Error('Every document reference must include a valid case ID and Google Drive URL.');
        }
        if (db.documents.some(d => d.record_id === document.record_id && d.file_url === document.file_url)) continue;
        db.documents.unshift({
          id: db.nextDocId++,
          record_id: document.record_id,
          file_name: document.file_name,
          file_type: document.file_type,
          file_url: document.file_url,
          file_size: document.file_size,
          created_at: new Date().toISOString(),
        });
        savedCount++;
      }
      return savedCount;
    }

    const client = getSupabaseClient();
    const byRecord = new Map<number, typeof documents>();
    for (const document of documents) {
      if (!Number.isSafeInteger(document.record_id) || document.record_id < 1 || !document.file_url) {
        throw new Error('Every document reference must include a valid case ID and Google Drive URL.');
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
