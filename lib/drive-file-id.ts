const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;

/** Accept only a canonical Drive folder link returned by the trusted Apps Script. */
export function driveFolderId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hostname !== 'drive.google.com') return null;
    const id = url.pathname.match(/^\/drive\/folders\/([A-Za-z0-9_-]{10,200})\/?$/)?.[1];
    return id && DRIVE_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}
