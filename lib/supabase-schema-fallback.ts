export type SupabaseErrorLike = unknown;

export function getSupabaseErrorInfo(error: SupabaseErrorLike): { message: string; code: string } {
  if (!error) return { message: '', code: '' };
  if (typeof error === 'string') return { message: error, code: '' };
  if (error instanceof Error) {
    const anyErr = error as Error & { code?: unknown };
    return { message: error.message || String(error), code: typeof anyErr.code === 'string' ? anyErr.code : '' };
  }
  if (typeof error === 'object') {
    const obj = error as { message?: unknown; code?: unknown };
    return {
      message: typeof obj.message === 'string' ? obj.message : String(obj.message || ''),
      code: typeof obj.code === 'string' ? obj.code : '',
    };
  }
  return { message: String(error), code: '' };
}

export function isMissingSchemaFunction(error: SupabaseErrorLike, functionName?: string): boolean {
  const { message, code } = getSupabaseErrorInfo(error);
  const matchesGeneric =
    code === 'PGRST202' ||
    code === '42883' ||
    /Could not find the function\b.*in the schema cache/i.test(message) ||
    /function\s+(?:public\.)?[a-zA-Z0-9_]+\([^)]*\)\s+does not exist/i.test(message);
  if (!matchesGeneric) return false;
  if (!functionName) return true;
  if (message.includes(functionName)) return true;
  return !/Could not find the function\s+public\.[a-zA-Z0-9_]+/i.test(message);
}

export function isMissingSchemaRelationship(error: SupabaseErrorLike): boolean {
  const { message, code } = getSupabaseErrorInfo(error);
  return (
    code === 'PGRST200' ||
    /Could not find a relationship between/i.test(message) ||
    /fk_case_dispatch_document/i.test(message)
  );
}

export function isMissingSchemaTable(error: SupabaseErrorLike, tableName?: string): boolean {
  const { message, code } = getSupabaseErrorInfo(error);
  const matchesGeneric =
    code === 'PGRST205' ||
    code === '42P01' ||
    /Could not find the table\b.*in the schema cache/i.test(message) ||
    /relation\s+"?(?:public\.)?[a-zA-Z0-9_]+"?\s+does not exist/i.test(message);
  if (!matchesGeneric) return false;
  if (!tableName) return true;
  const escaped = tableName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:public\\.)?['"]?${escaped}['"]?`, 'i').test(message);
}

export function extractMissingSchemaColumn(error: SupabaseErrorLike, tableName?: string): string | null {
  const { message } = getSupabaseErrorInfo(error);
  const pgrst = /Could not find the '([a-zA-Z0-9_]+)' column of '([a-zA-Z0-9_]+)' in the schema cache/i.exec(message);
  if (pgrst) {
    if (tableName && pgrst[2].toLowerCase() !== tableName.toLowerCase()) return null;
    return pgrst[1];
  }
  const pgRelation = /column\s+"?([a-zA-Z0-9_]+)"?\s+of relation\s+"?(?:public\.)?([a-zA-Z0-9_]+)"?\s+does not exist/i.exec(message);
  if (pgRelation) {
    if (tableName && pgRelation[2].toLowerCase() !== tableName.toLowerCase()) return null;
    return pgRelation[1];
  }
  const pgPlain = /column\s+(?:[a-zA-Z0-9_]+\.)?"?([a-zA-Z0-9_]+)"?\s+does not exist/i.exec(message);
  if (pgPlain) return pgPlain[1];
  return null;
}

export async function runWithMissingColumnFallback<T>(
  initialRow: Record<string, unknown>,
  run: (row: Record<string, unknown>) => PromiseLike<{ data: T | null; error: SupabaseErrorLike }>,
  tableName?: string,
  maxRetries = 12
): Promise<{ data: T | null; error: SupabaseErrorLike; strippedColumns: string[]; exhaustedEmpty?: boolean }> {
  const candidate = { ...initialRow };
  const strippedColumns: string[] = [];

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const result = await run(candidate);
    if (!result.error) {
      return { data: result.data, error: null, strippedColumns };
    }
    const missingColumn = extractMissingSchemaColumn(result.error, tableName);
    if (!missingColumn || !Object.prototype.hasOwnProperty.call(candidate, missingColumn)) {
      return { data: result.data, error: result.error, strippedColumns };
    }
    delete candidate[missingColumn];
    strippedColumns.push(missingColumn);
    if (Object.keys(candidate).length === 0) {
      return { data: null, error: null, strippedColumns, exhaustedEmpty: true };
    }
  }

  return await run(candidate).then(result => ({
    data: result.data,
    error: result.error,
    strippedColumns,
  }));
}

export async function saveCaseDriveFolderWithFallback(
  client: any,
  recordId: number,
  folderId: string
): Promise<{ error: { message: string } | null }> {
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(folderId)) {
    return { error: { message: 'A valid Drive folder ID is required' } };
  }

  const { error: rpcError } = await client.rpc('save_case_drive_folder', {
    p_id: recordId,
    p_drive_folder_id: folderId,
  });
  if (!rpcError) return { error: null };
  if (!isMissingSchemaFunction(rpcError, 'save_case_drive_folder')) {
    return { error: { message: getSupabaseErrorInfo(rpcError).message || 'Folder save failed' } };
  }

  const { data: existing, error: readError } = await client
    .from('trademark_records')
    .select('id')
    .eq('id', recordId)
    .maybeSingle();
  if (readError) return { error: { message: getSupabaseErrorInfo(readError).message } };
  if (!existing) return { error: { message: 'Case was not found' } };

  const generatedUpdate = await runWithMissingColumnFallback(
    { generated_drive_folder_id: folderId, updated_at: new Date().toISOString() },
    row => client.from('trademark_records').update(row).eq('id', recordId).select('id').maybeSingle(),
    'trademark_records'
  );

  if (!generatedUpdate.error && !generatedUpdate.strippedColumns.includes('generated_drive_folder_id')) {
    try {
      await client.from('trademark_history').insert([{
        record_id: recordId,
        status: 'RECORD UPDATED',
        notes: 'Generated Drive case folder saved',
        created_at: new Date().toISOString(),
      }]);
    } catch {
      // History logging in legacy fallback is best-effort.
    }
    return { error: null };
  }

  if (generatedUpdate.error) {
    return { error: { message: getSupabaseErrorInfo(generatedUpdate.error).message } };
  }

  // Older pre-generated_drive_folder_id schema: preserve Picker overrides in drive_folder_id if present.
  const { data: folderRow, error: folderReadError } = await client
    .from('trademark_records')
    .select('id, drive_folder_id')
    .eq('id', recordId)
    .maybeSingle();
  if (folderReadError) {
    if (extractMissingSchemaColumn(folderReadError, 'trademark_records') === 'drive_folder_id') {
      return { error: null };
    }
    return { error: { message: getSupabaseErrorInfo(folderReadError).message } };
  }
  if (folderRow && !folderRow.drive_folder_id) {
    const legacyUpdate = await runWithMissingColumnFallback(
      { drive_folder_id: folderId, updated_at: new Date().toISOString() },
      row => client.from('trademark_records').update(row).eq('id', recordId).select('id').maybeSingle(),
      'trademark_records'
    );
    if (legacyUpdate.error) {
      return { error: { message: getSupabaseErrorInfo(legacyUpdate.error).message } };
    }
  }
  return { error: null };
}
