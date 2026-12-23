import type { DocumentAttachment } from '../standalone-db.ts';

/** Only same-case native Docs that already exist; never synthesize or cross-link an attestation. */
export function originalTm48Documents(caseId: number, documents: DocumentAttachment[]) {
  if (!Number.isSafeInteger(caseId) || caseId < 1) return [];
  return documents.filter(doc => {
    if (doc.record_id !== caseId || doc.file_type !== 'application/vnd.google-apps.document') return false;
    if (!/(?:^|[^a-z0-9])TM[- ]?48(?:$|[^a-z0-9])/i.test(doc.file_name)) return false;
    try {
      const url = new URL(doc.file_url);
      return url.protocol === 'https:' && url.hostname === 'docs.google.com'
        && !url.username && !url.password
        && /^\/document\/d\/[A-Za-z0-9_-]{10,200}(?:\/edit|\/view)?\/?$/.test(url.pathname);
    } catch { return false; }
  }).sort((a, b) => b.id - a.id);
}
