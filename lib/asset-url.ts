import { driveFileId } from './drive-assets.ts';

export const DEFERRED_CASE_IMAGE = 'case-image:deferred';

export function decodeInlineAssetDataUrl(
  value: unknown,
  maxBytes = 10 * 1024 * 1024,
): { mimeType: string; bytes: Uint8Array } | null {
  if (typeof value !== 'string') return null;
  const match = /^data:(image\/(?:png|jpeg|gif|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length > Math.ceil((maxBytes * 4) / 3) + 16) return null;
  try {
    const bytes = Uint8Array.from(atob(match[2]), character => character.charCodeAt(0));
    return bytes.length <= maxBytes ? { mimeType: match[1], bytes } : null;
  } catch { return null; }
}

export function decodeInlineRasterImage(value: unknown): { mimeType: string; bytes: Uint8Array } | null {
  if (typeof value !== 'string') return null;
  const match = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length > 1400000) return null;
  try {
    const bytes = Uint8Array.from(atob(match[2]), character => character.charCodeAt(0));
    return bytes.length <= 1024 * 1024 ? { mimeType: match[1], bytes } : null;
  } catch { return null; }
}

export function safeAssetHref(value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  if (/^\/api\/case-(?:image|proof)\?recordId=[1-9]\d*(?:&kind=(?:dispatch|receipt))?$/.test(value)) return value;
  const fileId = driveFileId(value);
  if (fileId) return `https://drive.google.com/file/d/${fileId}/view`;
  if (/^data:(image\/(?:png|jpeg|gif|webp)|application\/pdf);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

export function caseLogoSource(recordId: number, value: unknown): string {
  if (typeof value !== 'string') return '';
  if (value === DEFERRED_CASE_IMAGE && Number.isSafeInteger(recordId) && recordId > 0) return `/api/case-image?recordId=${recordId}`;
  if (driveFileId(value) && Number.isSafeInteger(recordId) && recordId > 0) return `/api/case-image?recordId=${recordId}`;
  if (value.startsWith('data:') && !/^data:image\/(?:png|jpeg|gif|webp);base64,/.test(value)) return '';
  return safeAssetHref(value);
}

export function caseProofSource(recordId: number, kind: 'dispatch' | 'receipt', value: unknown): string {
  if (typeof value !== 'string' || !value) return '';
  if (value.startsWith('data:') && Number.isSafeInteger(recordId) && recordId > 0) {
    return `/api/case-proof?recordId=${recordId}&kind=${kind}`;
  }
  return safeAssetHref(value);
}
