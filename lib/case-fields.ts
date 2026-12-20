import { parseStage1MetaJson, sanitizeStage1Meta, type Stage1CaseMeta } from './doc-studio/stage1-model.ts';

const CASE_FIELD_COLUMNS = {
  clientId: 'client_id',
  dispatchDocumentId: 'dispatch_document_id',
  serialNo: 'serial_no',
  category: 'category',
  classDesc: 'class_desc',
  appType: 'app_type',
  expiryDate: 'expiry_date',
  filingDate: 'filing_date',
  conAddr: 'consultant_addr',
} as const;

const NO_IMAGE_NOTES_PREFIX = '__BRANDEX_NO_IMAGE_TEXT_V1__\n';
const CASE_NOTES_SEPARATOR = '\n__BRANDEX_CASE_NOTES_V1__\n';
const STAGE1_META_PREFIX = '\n__BRANDEX_STAGE1_META_V1__\n';

export function decodeCaseNotesAndNoImage(notesValue: unknown, directNoImageValue?: unknown): { notes: string; noImg: string } {
  const storedNotes = String(notesValue || '');
  const directNoImage = String(directNoImageValue || '');
  if (!storedNotes.startsWith(NO_IMAGE_NOTES_PREFIX)) return { notes: storedNotes, noImg: directNoImage };

  const separatorIndex = storedNotes.indexOf(CASE_NOTES_SEPARATOR, NO_IMAGE_NOTES_PREFIX.length);
  if (separatorIndex < 0) return { notes: storedNotes, noImg: directNoImage };
  try {
    const noImg = decodeURIComponent(storedNotes.slice(NO_IMAGE_NOTES_PREFIX.length, separatorIndex));
    const rawRest = storedNotes.slice(separatorIndex + CASE_NOTES_SEPARATOR.length);
    const metaIndex = rawRest.indexOf(STAGE1_META_PREFIX);
    const notes = metaIndex >= 0 ? rawRest.slice(0, metaIndex) : rawRest;
    return { notes, noImg: directNoImage || noImg };
  } catch {
    return { notes: storedNotes, noImg: directNoImage };
  }
}

export function decodeStage1MetaFromNotes(notesValue: unknown): Stage1CaseMeta {
  const storedNotes = String(notesValue || '');
  const metaIndex = storedNotes.indexOf(STAGE1_META_PREFIX);
  if (metaIndex < 0) return {};
  return sanitizeStage1Meta(parseStage1MetaJson(storedNotes.slice(metaIndex + STAGE1_META_PREFIX.length)));
}

export function encodeCaseNotesAndNoImage(
  notes: string | undefined,
  noImg: string,
  stage1Meta?: Stage1CaseMeta
): string {
  const base = `${NO_IMAGE_NOTES_PREFIX}${encodeURIComponent(noImg)}${CASE_NOTES_SEPARATOR}${notes || ''}`;
  if (!stage1Meta) return base;
  const cleaned = sanitizeStage1Meta(stage1Meta);
  if (Object.keys(cleaned).length === 0) return base;
  return `${base}${STAGE1_META_PREFIX}${JSON.stringify(cleaned)}`;
}

type CaseField = keyof typeof CASE_FIELD_COLUMNS;
export type CaseFields = {
  clientId?: number | null;
  dispatchDocumentId?: number | null;
  serialNo?: string | null;
  category?: string | null;
  classDesc?: string | null;
  appType?: string | null;
  expiryDate?: string | null;
  filingDate?: string | null;
  conAddr?: string | null;
};

export function mapCaseFieldsToRow(fields: CaseFields): Record<string, string | number | null> {
  const row: Record<string, string | number | null> = {};
  for (const [field, column] of Object.entries(CASE_FIELD_COLUMNS) as [CaseField, string][]) {
    if (fields[field] !== undefined) row[column] = field === 'filingDate' && fields[field] === '' ? null : fields[field]!;
  }
  return row;
}

export function mapCaseFieldsFromRow(row: Record<string, unknown>): CaseFields {
  const fields: CaseFields = {};
  for (const [field, column] of Object.entries(CASE_FIELD_COLUMNS) as [CaseField, string][]) {
    const value = row[column];
    if (value !== undefined && value !== null) {
      (fields as Record<string, string | number | null>)[field] = field === 'clientId' || field === 'dispatchDocumentId' ? Number(value) : String(value);
    }
  }
  return fields;
}

export const CASE_SELECT_WITH_PROOF = '*,dispatch_document:trademark_documents!fk_case_dispatch_document(id,file_name,file_type,file_url)';
export function mapDispatchProofFromRow(row: Record<string, any>) {
  const proof = row.dispatch_document;
  return {
    dispatchedImage: proof?.file_url || row.dispatched_image || row.dispatch_receipt || row.dispatchedImage || '',
    dispatchedDocName: proof?.file_name || row.dispatched_doc_name || row.dispatchedDocName || '',
    dispatchedDocType: proof?.file_type || row.dispatched_doc_type || row.dispatchedDocType || '',
  };
}
