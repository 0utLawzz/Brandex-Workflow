import { getSupabaseClient } from './supabase';
import { mapRowToRecord, supabaseDB } from './supabase-db';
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
  if (!record.client_id) throw new Error('Assign the exact saved client profile to this case before generating documents.');

  let clientColumns = ['id', 'client_prefix', 'client_code', 'name', 'city', 'folder_reference', 'drive_folder_id'];
  let clients: any[] | null = null;
  let clientError: { message?: string; code?: string } | null = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    let query = client.from('clients').select(clientColumns.join(','));
    query = query.eq('id', record.client_id);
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
  const code = String(record.client_code || '').trim();
  if (!/^\d{1,3}$/.test(code) || code.padStart(3, '0') !== String(profile.client_code || '').trim().padStart(3, '0')) throw new Error('Saved case and client codes conflict. Review the case before generating.');
  const caseNo = String(record.case_no || '').trim();
  if (!/^\d{1,3}$/.test(caseNo)) throw new Error('Saved case number is invalid. Review the case before generating.');
  const variants = (value: string) => [...new Set([value, value.padStart(3, '0'), String(Number(value))])];
  const { data: siblings, error: siblingError } = await client.from('trademark_records').select('id,client_id,client_code,case_no').in('client_code', variants(code)).in('case_no', variants(caseNo)).neq('id', recordId);
  if (siblingError) throw new Error('Could not verify that the case reference is unique.');
  const otherClientIds = [...new Set((siblings || []).map(row => row.client_id).filter(Boolean))];
  if ((siblings || []).some(row => !row.client_id || row.client_id === profile.id)) throw new Error('Another case has this same client/code/case number. Review the case reference before generating.');
  if (otherClientIds.length) {
    const { data: others, error: otherError } = await client.from('clients').select('id,client_prefix').in('id', otherClientIds);
    if (otherError || !others || others.length !== otherClientIds.length || others.some(other => !other.client_prefix || String(other.client_prefix).toUpperCase() === String(profile.client_prefix || '').toUpperCase())) throw new Error('Another identity in this client group has the same case number. Review before generating.');
  }
  // Resolve the existing client group automatically before generation; never guess a root.
  if (!profile.drive_folder_id) {
    const linked = await supabaseDB.ensureClientDriveFolder(Number(profile.id));
    profile.drive_folder_id = linked.drive_folder_id;
  }
  const folderId = record.drive_folder_id || profile.drive_folder_id || '';
  if (!folderId) throw new Error('Client Drive folder is not verified. Open Client Details and link it first.');
  if (folderId && !/^[A-Za-z0-9_-]{10,200}$/.test(folderId)) throw new Error('Saved Drive folder ID is invalid. Verify the folder in Client Details.');
  return { ...recordToMergeApi({ ...mapRowToRecord(record) }), driveFolderId: folderId, clientDriveFolderId: profile.drive_folder_id, clientPrefix: String(profile.client_prefix || '').trim().toUpperCase(), clientName: profile.name || '', clientCity: profile.city || '', clientFolderReference: profile.folder_reference || '', destinationMode: record.drive_folder_id && record.drive_folder_id !== profile.drive_folder_id ? 'case' : 'client' };
}
