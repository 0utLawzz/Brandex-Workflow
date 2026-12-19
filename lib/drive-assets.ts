export function driveFileId(value: string): string | null {
  if (/^[A-Za-z0-9_-]{10,200}$/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !['drive.google.com', 'docs.google.com'].includes(url.hostname)) return null;
    const id = url.pathname.match(/\/d\/([A-Za-z0-9_-]+)/)?.[1] || url.searchParams.get('id');
    return id && /^[A-Za-z0-9_-]{10,200}$/.test(id) ? id : null;
  } catch { return null; }
}

/** Only published Google Drive or Docs HTTPS links belong on the generation result card. */
export function generatedDriveHref(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' || url.username || url.password || url.port
      || !['drive.google.com', 'docs.google.com'].includes(url.hostname)
    ) return '';
    return url.href;
  } catch {
    return '';
  }
}
