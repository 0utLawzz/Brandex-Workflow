type FolderResponse = { ok: boolean; folderId?: string };

/** Validate all distinct folder destinations before importing any client rows. */
export async function validateClientCsvFolders(
  clients: Array<{ drive_folder_id?: string }>,
  validate: (folderId: string) => Promise<FolderResponse>,
): Promise<void> {
  const folders = new Set<string>();
  for (const client of clients) {
    const folderId = client.drive_folder_id;
    if (folderId === undefined || folderId === '') continue;
    if (typeof folderId !== 'string' || !/^[A-Za-z0-9_-]{10,200}$/.test(folderId)) {
      throw new Error('Client CSV contains an invalid Drive folder ID. No clients were imported.');
    }
    folders.add(folderId);
  }
  const folderIds = [...folders];
  for (let i = 0; i < folderIds.length; i += 4) {
    await Promise.all(folderIds.slice(i, i + 4).map(async folderId => {
      const result = await validate(folderId);
      if (!result.ok || result.folderId !== folderId) {
        throw new Error('A client CSV folder is inaccessible or unwritable by the document generation account. No clients were imported.');
      }
    }));
  }
}
