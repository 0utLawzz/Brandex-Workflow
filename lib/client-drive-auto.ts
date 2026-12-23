import type { ClientProfile } from './standalone-db';

type FolderReply = { ok?: boolean; folderId?: string | null; name?: string; created?: boolean; error?: string };
export function buildAutomaticClientFolderRequest(client: Partial<ClientProfile>, existingProfiles: Partial<ClientProfile>[]) {
  const prefix = String(client.client_prefix || '').trim().toUpperCase();
  const code = String(client.client_code || '').trim();
  const name = String(client.client_name || '').trim();
  if (!/^[ANX]$/.test(prefix) || !/^\d{1,3}$/.test(code) || !name) throw new Error('Choose A, N or X, a three-digit client code and client name.');
  const normalized = code.padStart(3, '0');
  const sameCode = existingProfiles.filter(p => String(p.client_code || '').trim().padStart(3, '0') === normalized);
  const sameGroup = sameCode.filter(p => String(p.client_prefix || '').trim().toUpperCase() === prefix);
  const linked = [...new Set(sameGroup.map(p => p.drive_folder_id).filter(Boolean))];
  if (linked.length > 1) throw new Error('This client group has conflicting saved Drive folders. Review them first.');
  if (linked[0] && !/^[A-Za-z0-9_-]{10,200}$/.test(linked[0])) throw new Error('Saved client folder is invalid. Review it first.');
  if (client.drive_folder_id && client.drive_folder_id !== linked[0]) throw new Error('A folder cannot be supplied manually to automatic client creation.');
  return { action: 'ensureClientFolder', clientPrefix: prefix, clientCode: normalized, clientName: name, clientCity: String(client.city || '').trim(), ...(linked[0] ? {savedFolderId: linked[0]} : {}) };
}
export function requireAutomaticFolderReply(response: FolderReply | null, expectedSavedId?: string): string {
  const id = response?.folderId;
  if (response?.ok !== true || typeof id !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(id)) throw new Error('Automatic Drive folder could not be verified. No client was saved.');
  if (expectedSavedId && id !== expectedSavedId) throw new Error('Saved client folder does not match the automatic destination. No client was saved.');
  return id;
}
