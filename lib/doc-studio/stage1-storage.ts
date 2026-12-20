import type { TmRenderOptions } from './types.ts';
import { clampTypographyOffsets, TYPOGRAPHY_PRESETS, type TypographyPresetId } from './stage1-model.ts';

const TYPOGRAPHY_PREFIX = 'brandex_doc_studio_typo_v1:';
const SIGNATURE_PREFIX = 'brandex_doc_studio_sig_v1:';

export interface StoredApplicantSignature {
  caseId: number;
  revision: number;
  dataUrl: string;
  fileName: string;
  savedAt: string;
}

export function buildTypographyStorageKey(caseId?: number | null, revision = 1, docScope = 'default'): string {
  if (typeof caseId === 'number' && Number.isSafeInteger(caseId) && caseId > 0) {
    return `${TYPOGRAPHY_PREFIX}case:${caseId}:rev:${Math.max(1, revision)}`;
  }
  return `${TYPOGRAPHY_PREFIX}template:${docScope}`;
}

export function buildSignatureStorageKey(caseId: number, revision = 1): string {
  return `${SIGNATURE_PREFIX}case:${caseId}:rev:${Math.max(1, revision)}`;
}

export type SavedTypographySubset = Pick<
  TmRenderOptions,
  'fontFamily' | 'baseFontPt' | 'typographyPreset' | 'headingPtOffset' | 'bodyPtOffset' | 'footerPtOffset' | 'paperSize'
>;

export function loadSavedTypography(
  caseId?: number | null,
  revision = 1,
  docScope = 'default'
): Partial<SavedTypographySubset> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(buildTypographyStorageKey(caseId, revision, docScope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedTypographySubset>;
    if (!parsed || typeof parsed !== 'object') return null;
    const preset: TypographyPresetId =
      parsed.typographyPreset && parsed.typographyPreset in TYPOGRAPHY_PRESETS
        ? parsed.typographyPreset
        : 'approved';
    const clamped = clampTypographyOffsets({
      baseFontPt: parsed.baseFontPt,
      headingPtOffset: parsed.headingPtOffset,
      bodyPtOffset: parsed.bodyPtOffset,
      footerPtOffset: parsed.footerPtOffset,
    });
    return {
      ...clamped,
      typographyPreset: preset,
      ...(parsed.fontFamily ? { fontFamily: parsed.fontFamily } : {}),
      ...(parsed.paperSize === 'A4' || parsed.paperSize === 'Legal' || parsed.paperSize === 'IndianLegal' || parsed.paperSize === 'Letter'
        ? { paperSize: parsed.paperSize }
        : {}),
    };
  } catch {
    return null;
  }
}

export function saveTypography(
  options: SavedTypographySubset,
  caseId?: number | null,
  revision = 1,
  docScope = 'default'
): void {
  if (typeof window === 'undefined') return;
  try {
    const clamped = clampTypographyOffsets(options);
    const payload: SavedTypographySubset = {
      fontFamily: options.fontFamily,
      paperSize: options.paperSize,
      typographyPreset: options.typographyPreset,
      ...clamped,
    };
    window.localStorage.setItem(buildTypographyStorageKey(caseId, revision, docScope), JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearSavedTypography(caseId?: number | null, revision = 1, docScope = 'default'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildTypographyStorageKey(caseId, revision, docScope));
  } catch {
    // Ignore
  }
}

/**
 * Signatures are stored strictly in sessionStorage keyed by (caseId, revision)
 * so they remain private to the active authorized case session and are NEVER
 * reused automatically on another case.
 */
export function loadCaseSignature(caseId?: number | null, revision = 1): StoredApplicantSignature | null {
  if (typeof window === 'undefined' || !caseId || !Number.isSafeInteger(caseId) || caseId < 1) return null;
  try {
    const raw = window.sessionStorage.getItem(buildSignatureStorageKey(caseId, revision));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredApplicantSignature;
    if (
      !parsed ||
      parsed.caseId !== caseId ||
      parsed.revision !== Math.max(1, revision) ||
      typeof parsed.dataUrl !== 'string' ||
      !/^data:image\/(?:png|jpeg);base64,/.test(parsed.dataUrl)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCaseSignature(caseId: number, revision: number, dataUrl: string, fileName: string): boolean {
  if (typeof window === 'undefined' || !Number.isSafeInteger(caseId) || caseId < 1) return false;
  if (!/^data:image\/(?:png|jpeg);base64,/.test(dataUrl)) return false;
  try {
    const entry: StoredApplicantSignature = {
      caseId,
      revision: Math.max(1, revision),
      dataUrl,
      fileName: fileName.slice(0, 120),
      savedAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(buildSignatureStorageKey(caseId, revision), JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

export function removeCaseSignature(caseId?: number | null, revision = 1): void {
  if (typeof window === 'undefined' || !caseId || !Number.isSafeInteger(caseId) || caseId < 1) return;
  try {
    window.sessionStorage.removeItem(buildSignatureStorageKey(caseId, revision));
  } catch {
    // Ignore
  }
}
