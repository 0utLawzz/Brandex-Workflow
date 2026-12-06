import { getSupabaseClient } from './supabase';
import { mapRowToRecord } from './supabase-db';
import { recordToMergeApi } from './merge-contract';
import { CASE_SELECT_WITH_PROOF } from './case-fields';
import { extractMissingSchemaColumn, isMissingSchemaRelationship } from './supabase-schema-fallback';

/** Resolve saved destinations server-side; browser folder IDs are never authoritative. */
export async function resolveGenerationDestination(recordId: number) {
  const client = getSupabaseClient();
  let { data: record, error } = await client.from('trademark_records').select(CASE_SELECT_WITH_PROOF).eq('id', recordId).single();
  if (error && isMissingSchemaRelationship(error)) {
    ({ data: record, error } = await client.from('trademark_records').select('*').eq('id', recordId).single());
  }
  if (error || !record) throw new Error('Saved case destination could not be loaded. Verify the destination migration.');

  let clientColumns = ['id', 'client_prefix', 'client_code', 'name', 'city', 'folder_reference', 'drive_folder_id'];
  let clients: any[] | null = null;
  let clientError: { message?: string; code?: string } | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    let query = client.from('clients').select(clientColumns.join(','));
    if (record.client_id) query = query.eq('id', record.client_id);
    else {
      const code = String(record.client_code || '').trim();
      if (!/^\d{1,3}$/.test(code)) throw new Error('Case has no resolvable client identity.');
      query = query.in('client_code', Array.from(new Set([code, code.padStart(3, '0'), String(Number(code))])));
    }
    const result = await query;
    clients = result.data;
    clientError = result.error;
    if (!clientError) break;
    const missing = extractMissingSchemaColumn(clientError, 'clients');
    if (!missing || !clientColumns.includes(missing) || ['id', 'client_code', 'name'].includes(missing)) break;
    clientColumns = clientColumns.filter(column => column !== missing);
  }
  if (clientError || !clients || clients.length !== 1) throw new Error('Select one unambiguous saved client before generation.');
  const profile = clients[0];
  const folderId = record.drive_folder_id || profile.drive_folder_id || '';
  if (folderId && !/^[A-Za-z0-9_-]{10,200}$/.test(folderId)) throw new Error('Saved Drive folder ID is invalid. Choose the folder again.');
  return { ...recordToMergeApi({ ...mapRowToRecord(record) }), driveFolderId: folderId, clientPrefix: profile.client_prefix || '', clientName: profile.name || '', clientCity: profile.city || '', clientFolderReference: profile.folder_reference || '', destinationMode: record.drive_folder_id ? 'case' : profile.drive_folder_id ? 'client' : 'configured-root' };
}
