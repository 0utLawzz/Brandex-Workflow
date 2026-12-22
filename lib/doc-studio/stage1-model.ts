export type ApplicantCategory = 'sole_proprietor' | 'partnership' | 'company';

export interface PartnerEntry {
  name: string;
  fatherName?: string;
  cnic?: string;
}

export type UsageMode = 'proposed' | 'used_since' | 'unconfirmed';

export interface ExaminationNotice {
  noticeRef?: string;
  noticeDate?: string;
  dueDate?: string;
  summary?: string;
  sourceUrl?: string;
}

export interface ExaminationReply {
  replyRef?: string;
  preparedAt?: string;
  status?: 'draft' | 'prepared';
  summary?: string;
  documentUrl?: string;
  documentId?: number;
}

export interface AcknowledgmentProofRecord {
  documentId?: number;
  fileName: string;
  fileType: string;
  fileUrl: string;
  label?: string;
  metadataNote?: string;
  uploadedAt: string;
  tmNumberProposed?: string;
  tmNumberConfirmed?: boolean;
  confirmedAt?: string;
  storageMode?: 'drive' | 'case_document_storage';
  blockerNote?: string;
}

export interface Stage1CaseMeta {
  usageMode?: UsageMode;
  usedSinceDate?: string;
  partners?: PartnerEntry[];
  companySignatoryName?: string;
  companySignatoryCapacity?: string;
  examinationNotice?: ExaminationNotice;
  examinationReply?: ExaminationReply;
  acknowledgmentProofs?: AcknowledgmentProofRecord[];
  packetPreparedAt?: string;
  revision?: number;
}

export interface DerivedApplicantWording {
  category: ApplicantCategory;
  entityLabel: string;
  cleanPartners: PartnerEntry[];
  tm1ProprietorClause: string;
  tm1NationalitySegment: string;
  tm1SignatoryLine: string;
  tm48OpeningClause: string;
  tm48AgentClause: string;
  tm48RatifyClause: string;
  tm48Tm50Clause: string;
  tm48SignatureCaption: string;
  tm48SignatureName: string;
  tm48SignatureSub: string;
  tm48SignatoryDetail: string;
  usesPlural: boolean;
  warnings: string[];
}

export function classifyApplicantType(rawAppType?: string | null): ApplicantCategory {
  const upper = String(rawAppType || '').trim().toUpperCase();
  if (
    upper.includes('COMPANY') ||
    upper.includes('PVT') ||
    upper.includes('LTD') ||
    upper.includes('LIMITED') ||
    upper.includes('CORPORATION') ||
    upper.includes('SMC') ||
    upper.includes('LLP') ||
    upper.includes('INCORPORATED')
  ) {
    return 'company';
  }
  if (upper.includes('PARTNER') || upper.includes('FIRM') || upper.includes('AOP')) {
    return 'partnership';
  }
  return 'sole_proprietor';
}

function joinNaturalList(items: string[]): string {
  const clean = items.map(s => s.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} AND ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} AND ${clean[clean.length - 1]}`;
}

export function normalizePartners(partners?: PartnerEntry[] | null): PartnerEntry[] {
  if (!Array.isArray(partners)) return [];
  return partners
    .map(p => ({
      name: String(p?.name || '').trim().toUpperCase(),
      fatherName: p?.fatherName ? String(p.fatherName).trim().toUpperCase() : '',
      cnic: p?.cnic ? String(p.cnic).trim() : '',
    }))
    .filter(p => p.name.length > 0);
}

/**
 * Derives legally coherent singular, two-partner ("both are partners"),
 * multi-partner ("all are partners"), or company wording strictly from
 * structured facts — never emits literal "I/WE" and never tags a company
 * as "PAKISTANI NATIONAL".
 */
export function deriveApplicantWording(input: {
  appType?: string | null;
  appName?: string | null;
  appTrade?: string | null;
  address?: string | null;
  cnic?: string | null;
  fatherName?: string | null;
  sigPrefix?: string | null;
  partners?: PartnerEntry[] | null;
  companySignatoryName?: string | null;
  companySignatoryCapacity?: string | null;
}): DerivedApplicantWording {
  const category = classifyApplicantType(input.appType);
  const appName = String(input.appName || '').trim().toUpperCase();
  const appTrade = String(input.appTrade || '').trim().toUpperCase();
  const address = String(input.address || '').trim().toUpperCase();
  const sigPrefix = String(input.sigPrefix ?? '').trim().toUpperCase();
  const cleanPartners = normalizePartners(input.partners);
  const signatoryName = String(input.companySignatoryName || '').trim().toUpperCase();
  const signatoryCapacity = String(input.companySignatoryCapacity || '').trim().toUpperCase();
  const warnings: string[] = [];

  if (category === 'company') {
    const entityLabel = String(input.appType || 'COMPANY').trim().toUpperCase() || 'COMPANY';
    const companyName = appName || appTrade || 'REGISTERED COMPANY';
    const tm1NationalitySegment = 'A COMPANY INCORPORATED UNDER THE LAWS OF PAKISTAN';
    const tradingPart = appTrade && appTrade !== companyName ? ` TRADING AS ${appTrade}` : '';
    const tm1SignatoryLine = signatoryName
      ? `${signatoryName}${signatoryCapacity ? ` (${signatoryCapacity})` : ''}`
      : '';
    if (!signatoryName) {
      warnings.push('Company applicant is missing a verified authorized signatory name.');
    }
    if (!signatoryCapacity) {
      warnings.push('Company applicant is missing the authorized signatory designation/capacity.');
    }

    return {
      category,
      entityLabel,
      cleanPartners: [],
      tm1ProprietorClause: `IN THE NAME OF ${companyName} (${entityLabel}), ${tm1NationalitySegment}${tradingPart} WHOSE REGISTERED / BUSINESS ADDRESS IS ${address || '—'}.`,
      tm1NationalitySegment,
      tm1SignatoryLine,
      tm48OpeningClause: `${companyName}, ${tm1NationalitySegment}${tradingPart}, WHOSE REGISTERED / BUSINESS ADDRESS IS ${address || '—'}, HEREBY AUTHORIZES`,
      tm48AgentClause: 'TO ACT AS ITS AGENTS FOR THE REGISTRATION OF ITS TRADE MARK AND TO REPRESENT IT',
      tm48RatifyClause: 'HEREBY RATIFIES AND CONFIRMS ALL ACTS DONE BY THE SAID AGENTS OR ANY OF THEM IN RESPECT OF THE SAID MATTERS OR PROCEEDINGS & FURTHER, IT HEREBY REVOKES ALL PREVIOUS AUTHORIZATIONS IN RESPECT OF THE SAID MATTERS OR PROCEEDINGS',
      tm48Tm50Clause: 'THE COMPANY ALSO AUTHORIZES THE SAID AGENTS JOINTLY OR SEVERALLY TO COMPLETE FORM (S) TM-50 REQUESTING THE ENTRY OF AN ADDRESS FOR SERVICE AS PART OF ITS REGISTRATION(S) OBTAINED OR MAINTAINED UNDER THE ABOVE AUTHORIZATION.',
      tm48SignatureCaption: '(SIGNATURE OF AUTHORIZED SIGNATORY / COMPANY STAMP)',
      tm48SignatureName: companyName,
      tm48SignatureSub: `(${entityLabel})`,
      tm48SignatoryDetail: signatoryName
        ? `FOR & ON BEHALF OF ${companyName}: ${signatoryName}${signatoryCapacity ? `, ${signatoryCapacity}` : ''}`
        : `FOR & ON BEHALF OF ${companyName} (SIGNATORY & DESIGNATION TO BE CONFIRMED)`,
      usesPlural: false,
      warnings,
    };
  }

  if (category === 'partnership') {
    const partnerNames = cleanPartners.map(p => p.name);
    const partnerDisplay = joinNaturalList(partnerNames);
    const isTwo = cleanPartners.length === 2;
    const isMulti = cleanPartners.length >= 3;

    let partnerPhrase: string;
    let entityLabel: string;
    if (isTwo) {
      partnerPhrase = `${partnerDisplay}, BOTH ARE PARTNERS`;
      entityLabel = 'PARTNERSHIP (TWO PARTNERS)';
    } else if (isMulti) {
      partnerPhrase = `${partnerDisplay}, ALL ARE PARTNERS`;
      entityLabel = `PARTNERSHIP (${cleanPartners.length} PARTNERS)`;
    } else {
      const fallbackName = appName || partnerDisplay || 'PARTNERS';
      partnerPhrase = cleanPartners.length === 1
        ? `${cleanPartners[0].name}, PARTNER`
        : `${fallbackName}, PARTNERS`;
      entityLabel = String(input.appType || 'PARTNERS').trim().toUpperCase() || 'PARTNERS';
      warnings.push(
        cleanPartners.length === 1
          ? 'Only one partner is listed for this partnership; add at least one more partner so "both are partners" or "all are partners" wording can be generated.'
          : 'Partner list is empty for this partnership; add named partners to derive "both are partners" (2) or "all are partners" (3+) wording.'
      );
    }

    const firmName = appTrade || appName || '—';
    const tradingClause = `TRADING AS ${firmName}`;
    const tm1NationalitySegment = 'PAKISTANI NATIONALS';
    const tm1ProprietorClause = `IN THE NAMES OF ${partnerPhrase}, ${tm1NationalitySegment} ${tradingClause} WHOSE TRADE OR BUSINESS ADDRESS IS ${address || '—'}.`;

    return {
      category,
      entityLabel,
      cleanPartners,
      tm1ProprietorClause,
      tm1NationalitySegment,
      tm1SignatoryLine: partnerDisplay || appName,
      tm48OpeningClause: `WE, ${partnerPhrase}, ${tm1NationalitySegment} ${tradingClause} WHOSE TRADE OR BUSINESS ADDRESS IS ${address || '—'}, HEREBY AUTHORIZE`,
      tm48AgentClause: 'TO ACT AS OUR AGENTS FOR THE REGISTRATION OF OUR TRADE MARK AND TO REPRESENT US',
      tm48RatifyClause: 'WE HEREBY RATIFY AND CONFIRM ALL ACTS DONE BY THE SAID AGENTS OR ANY OF THEM IN RESPECT OF THE SAID MATTERS OR PROCEEDINGS & FURTHER, WE HEREBY REVOKE ALL PREVIOUS AUTHORIZATIONS IN RESPECT OF THE SAID MATTERS OR PROCEEDINGS',
      tm48Tm50Clause: 'WE ALSO AUTHORIZE THE SAID AGENTS JOINTLY OR SEVERALLY TO COMPLETE FORM (S) TM-50 REQUESTING THE ENTRY OF AN ADDRESS FOR SERVICE AS PART OF OUR REGISTRATION(S) OBTAINED OR MAINTAINED UNDER THE ABOVE AUTHORIZATION.',
      tm48SignatureCaption: '(SIGNATURES / THUMB IMPRESSIONS OF PARTNERS)',
      tm48SignatureName: partnerDisplay || appName || 'PARTNERS',
      tm48SignatureSub: isTwo ? '(BOTH ARE PARTNERS)' : isMulti ? '(ALL ARE PARTNERS)' : `(${entityLabel})`,
      tm48SignatoryDetail: isTwo
        ? `BOTH ARE PARTNERS TRADING AS ${firmName}`
        : isMulti
        ? `ALL ARE PARTNERS TRADING AS ${firmName}`
        : `PARTNERS TRADING AS ${firmName}`,
      usesPlural: true,
      warnings,
    };
  }

  // Sole proprietor — strictly singular grammar
  const entityLabel = String(input.appType || 'SOLE PROPRIETOR').trim().toUpperCase() || 'SOLE PROPRIETOR';
  const personName = appName || '—';
  const tm1NationalitySegment = 'PAKISTANI NATIONAL';
  const prefixWithSpace = sigPrefix ? `${sigPrefix} ` : '';
  return {
    category: 'sole_proprietor',
    entityLabel,
    cleanPartners: [],
    tm1ProprietorClause: `IN THE NAME OF ${personName} (${entityLabel}), ${tm1NationalitySegment} TRADING AS ${appTrade || '—'} WHOSE TRADE OR BUSINESS ADDRESS IS ${address || '—'}.`,
    tm1NationalitySegment,
    tm1SignatoryLine: `${prefixWithSpace}${personName}`.trim(),
    tm48OpeningClause: `I, ${personName} (${entityLabel}), ${tm1NationalitySegment} TRADING AS ${appTrade || '—'} WHOSE TRADE OR BUSINESS ADDRESS IS ${address || '—'}, HEREBY AUTHORIZE`,
    tm48AgentClause: 'TO ACT AS MY AGENTS FOR THE REGISTRATION OF MY TRADE MARK AND TO REPRESENT ME',
    tm48RatifyClause: 'I HEREBY RATIFY AND CONFIRM ALL ACTS DONE BY THE SAID AGENTS OR ANY OF THEM IN RESPECT OF THE SAID MATTERS OR PROCEEDINGS & FURTHER, I HEREBY REVOKE ALL PREVIOUS AUTHORIZATIONS IN RESPECT OF THE SAID MATTERS OR PROCEEDINGS',
    tm48Tm50Clause: 'I ALSO AUTHORIZE THE SAID AGENTS JOINTLY OR SEVERALLY TO COMPLETE FORM (S) TM-50 REQUESTING THE ENTRY OF AN ADDRESS FOR SERVICE AS PART OF MY REGISTRATION(S) OBTAINED OR MAINTAINED UNDER THE ABOVE AUTHORIZATION.',
    tm48SignatureCaption: '(SIGNATURE / THUMB IMPRESSION)',
    tm48SignatureName: `${prefixWithSpace}${personName}`.trim(),
    tm48SignatureSub: `(${entityLabel})`,
    tm48SignatoryDetail: '',
    usesPlural: false,
    warnings,
  };
}

export interface DerivedUsageClause {
  mode: UsageMode;
  displayText: string;
  needsConfirmation: boolean;
  legacyDateCandidate?: string;
}

/**
 * Defaults unconfirmed use to "PROPOSED TO BE USED" and never invents a historical date.
 */
export function deriveUsageClause(input: {
  usageMode?: UsageMode | null;
  usedSinceDate?: string | null;
  year?: string | null;
}): DerivedUsageClause {
  const mode: UsageMode = input.usageMode === 'used_since' || input.usageMode === 'proposed'
    ? input.usageMode
    : 'unconfirmed';
  const rawDate = String(input.usedSinceDate || input.year || '').trim().toUpperCase();

  if (mode === 'used_since') {
    if (rawDate) {
      return {
        mode: 'used_since',
        displayText: `BEING USED SINCE ${rawDate}`,
        needsConfirmation: false,
      };
    }
    return {
      mode: 'proposed',
      displayText: 'PROPOSED TO BE USED',
      needsConfirmation: true,
    };
  }

  if (mode === 'proposed') {
    return {
      mode: 'proposed',
      displayText: 'PROPOSED TO BE USED',
      needsConfirmation: false,
    };
  }

  // Unconfirmed legacy record — default output to PROPOSED TO BE USED without inventing a date
  return {
    mode: 'unconfirmed',
    displayText: 'PROPOSED TO BE USED',
    needsConfirmation: Boolean(rawDate),
    legacyDateCandidate: rawDate || undefined,
  };
}

export type TypographyPresetId = 'approved' | 'compact' | 'classic-legal' | 'executive';

export interface TypographyPreset {
  id: TypographyPresetId;
  label: string;
  description: string;
  fontFamily: 'cambria-legal' | 'times-serif' | 'calibri-clean';
  baseFontPt: number;
  headingPtOffset: number;
  bodyPtOffset: number;
  footerPtOffset: number;
}

export const TYPOGRAPHY_PRESETS: Record<TypographyPresetId, TypographyPreset> = {
  approved: {
    id: 'approved',
    label: 'Approved Brandex Layout',
    description: 'Default Cambria/Georgia legal serif at 10pt with balanced margins.',
    fontFamily: 'cambria-legal',
    baseFontPt: 10,
    headingPtOffset: 0,
    bodyPtOffset: 0,
    footerPtOffset: 0,
  },
  compact: {
    id: 'compact',
    label: 'Compact Fit (Long Specs)',
    description: 'Tighter 9pt scale to keep long Class descriptions inside one page.',
    fontFamily: 'cambria-legal',
    baseFontPt: 9,
    headingPtOffset: -0.5,
    bodyPtOffset: -0.5,
    footerPtOffset: -0.5,
  },
  'classic-legal': {
    id: 'classic-legal',
    label: 'Classic Court Times',
    description: 'Times New Roman headings and body matching stamped court filings.',
    fontFamily: 'times-serif',
    baseFontPt: 10,
    headingPtOffset: 0,
    bodyPtOffset: 0,
    footerPtOffset: 0,
  },
  executive: {
    id: 'executive',
    label: 'Modern Clean Sans',
    description: 'High-clarity Calibri/Segoe registry sans at 9.5pt.',
    fontFamily: 'calibri-clean',
    baseFontPt: 9.5,
    headingPtOffset: 0.5,
    bodyPtOffset: 0,
    footerPtOffset: 0,
  },
};

export function clampTypographyOffsets(input: {
  baseFontPt?: number;
  headingPtOffset?: number;
  bodyPtOffset?: number;
  footerPtOffset?: number;
}): {
  baseFontPt: number;
  headingPtOffset: number;
  bodyPtOffset: number;
  footerPtOffset: number;
} {
  const clamp = (val: unknown, min: number, max: number, fallback: number) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
    return Math.round(Math.min(max, Math.max(min, n)) * 2) / 2;
  };
  return {
    baseFontPt: clamp(input.baseFontPt, 8.5, 11.5, 10),
    headingPtOffset: clamp(input.headingPtOffset, -1.5, 1.5, 0),
    bodyPtOffset: clamp(input.bodyPtOffset, -1.5, 1.5, 0),
    footerPtOffset: clamp(input.footerPtOffset, -1, 1, 0),
  };
}

export function estimateClipWarnings(input: {
  paperSize: 'A4' | 'Legal' | 'IndianLegal' | 'Letter';
  baseFontPt: number;
  headingPtOffset: number;
  bodyPtOffset: number;
  footerPtOffset: number;
  classDescLength: number;
  addressLength: number;
  partnerCount: number;
  advocatesLength: number;
}): string[] {
  const warnings: string[] = [];
  const effectiveBody = input.baseFontPt + input.bodyPtOffset;
  const effectiveHeading = input.baseFontPt + input.headingPtOffset;
  const isCompactPaper = input.paperSize === 'A4' || input.paperSize === 'Letter';

  if (isCompactPaper && effectiveBody >= 11) {
    warnings.push(`Body size (${effectiveBody.toFixed(1)}pt) is near the ${input.paperSize} page capacity; verify preview margins for clipping before printing.`);
  }
  if (isCompactPaper && input.classDescLength > 680 && effectiveBody >= 9.5) {
    warnings.push('Long specification of goods/services on A4/Letter may push the TM-1 footer close to the page edge. Consider Compact Fit or US Legal.');
  }
  if (effectiveHeading >= 12.2) {
    warnings.push('Heading adjustment is large; check TM-1 banner and TM-48 title spacing for wrapping or overlap.');
  }
  if (isCompactPaper && (input.partnerCount >= 4 || input.addressLength > 180) && effectiveBody >= 10) {
    warnings.push('Multiple partners or a long address on A4/Letter may overflow TM-48. Check the preview or switch to Compact Fit / Legal.');
  }
  if (isCompactPaper && input.advocatesLength > 340 && effectiveBody >= 10.5) {
    warnings.push('Long advocates list on TM-48 with large body font may clip near the notary/registrar footer.');
  }
  return warnings;
}

export interface StageStatusSummary {
  preparedLabel: 'NOT PREPARED' | 'PACKET PREPARED';
  uploadedLabel: 'NONE' | 'UPLOADED (UNVERIFIED)' | 'VERIFIED';
  filedLabel: string;
  workflowLabel: string;
  hasExaminationNotice: boolean;
  hasPreparedReply: boolean;
}

/**
 * Strictly separates document preparation, proof upload, internal workflow status,
 * and official IPO filing stage.
 */
export function deriveStageStatusSummary(input: {
  workflowStatus?: string | null;
  filingProcess?: string | null;
  packetPreparedAt?: string | null;
  examinationNotice?: ExaminationNotice | null;
  examinationReply?: ExaminationReply | null;
  acknowledgmentProofs?: AcknowledgmentProofRecord[] | null;
}): StageStatusSummary {
  const proofs = Array.isArray(input.acknowledgmentProofs) ? input.acknowledgmentProofs : [];
  const hasVerifiedProof = proofs.some(p => p.tmNumberConfirmed === true);
  const hasAnyProof = proofs.length > 0;
  const hasExamNotice = Boolean(
    input.examinationNotice &&
    (input.examinationNotice.noticeRef?.trim() || input.examinationNotice.summary?.trim() || input.examinationNotice.noticeDate?.trim())
  );
  const hasReply = Boolean(
    input.examinationReply &&
    (input.examinationReply.summary?.trim() || input.examinationReply.documentUrl?.trim() || input.examinationReply.replyRef?.trim())
  );
  return {
    preparedLabel: input.packetPreparedAt ? 'PACKET PREPARED' : 'NOT PREPARED',
    uploadedLabel: hasVerifiedProof ? 'VERIFIED' : hasAnyProof ? 'UPLOADED (UNVERIFIED)' : 'NONE',
    filedLabel: String(input.filingProcess || 'PENDING').trim().toUpperCase() || 'PENDING',
    workflowLabel: String(input.workflowStatus || 'PENDING').trim().toUpperCase() || 'PENDING',
    hasExaminationNotice: hasExamNotice,
    hasPreparedReply: hasReply,
  };
}

export function buildPreExportWarnings(input: {
  appName: string;
  clientName?: string;
  appType?: string;
  partners?: PartnerEntry[];
  companySignatoryName?: string;
  companySignatoryCapacity?: string;
  usageMode?: UsageMode;
  usedSinceDate?: string;
  year?: string;
  hasApplicantSignature: boolean;
  clipWarnings: string[];
}): string[] {
  const warnings: string[] = [];
  const legalApplicant = input.appName.trim().toUpperCase();
  const clientName = (input.clientName || '').trim().toUpperCase();
  if (clientName && legalApplicant && clientName !== legalApplicant) {
    warnings.push(`Applicant mismatch check: Legal applicant (${legalApplicant}) differs from Client profile (${clientName}). Forms will use the case's legal applicant.`);
  }
  const wording = deriveApplicantWording({
    appType: input.appType,
    appName: input.appName,
    partners: input.partners,
    companySignatoryName: input.companySignatoryName,
    companySignatoryCapacity: input.companySignatoryCapacity,
  });
  warnings.push(...wording.warnings);

  const usage = deriveUsageClause({
    usageMode: input.usageMode,
    usedSinceDate: input.usedSinceDate,
    year: input.year,
  });
  if (usage.needsConfirmation && usage.legacyDateCandidate) {
    warnings.push(`Usage unconfirmed: Existing record stores "${usage.legacyDateCandidate}". Forms default to "PROPOSED TO BE USED" until you explicitly confirm Used Since vs Proposed.`);
  }
  if (!input.hasApplicantSignature) {
    warnings.push('No applicant/signatory signature image attached on TM-48. Draft export is still allowed, but wet/verified signature is required before filing.');
  }
  warnings.push(...input.clipWarnings);
  return warnings;
}

export function parseStage1MetaJson(raw: unknown): Stage1CaseMeta {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Stage1CaseMeta;
  } catch {
    return {};
  }
}

export function sanitizeStage1Meta(meta: Stage1CaseMeta): Stage1CaseMeta {
  const out: Stage1CaseMeta = {};
  if (meta.usageMode === 'proposed' || meta.usageMode === 'used_since' || meta.usageMode === 'unconfirmed') {
    out.usageMode = meta.usageMode;
  }
  if (typeof meta.usedSinceDate === 'string' && meta.usedSinceDate.trim()) {
    out.usedSinceDate = meta.usedSinceDate.trim().toUpperCase().slice(0, 60);
  }
  if (Array.isArray(meta.partners)) {
    const partners = normalizePartners(meta.partners).slice(0, 20);
    if (partners.length > 0) out.partners = partners;
  }
  if (typeof meta.companySignatoryName === 'string' && meta.companySignatoryName.trim()) {
    out.companySignatoryName = meta.companySignatoryName.trim().toUpperCase().slice(0, 120);
  }
  if (typeof meta.companySignatoryCapacity === 'string' && meta.companySignatoryCapacity.trim()) {
    out.companySignatoryCapacity = meta.companySignatoryCapacity.trim().toUpperCase().slice(0, 80);
  }
  if (meta.examinationNotice && typeof meta.examinationNotice === 'object') {
    out.examinationNotice = {
      noticeRef: String(meta.examinationNotice.noticeRef || '').trim().toUpperCase().slice(0, 80),
      noticeDate: String(meta.examinationNotice.noticeDate || '').trim().slice(0, 32),
      dueDate: String(meta.examinationNotice.dueDate || '').trim().slice(0, 32),
      summary: String(meta.examinationNotice.summary || '').trim().slice(0, 1000),
      sourceUrl: String(meta.examinationNotice.sourceUrl || '').trim().slice(0, 500),
    };
  }
  if (meta.examinationReply && typeof meta.examinationReply === 'object') {
    out.examinationReply = {
      replyRef: String(meta.examinationReply.replyRef || '').trim().toUpperCase().slice(0, 80),
      preparedAt: String(meta.examinationReply.preparedAt || '').trim().slice(0, 40),
      status: meta.examinationReply.status === 'prepared' ? 'prepared' : 'draft',
      summary: String(meta.examinationReply.summary || '').trim().slice(0, 2000),
      documentUrl: String(meta.examinationReply.documentUrl || '').trim().slice(0, 500),
      ...(Number.isSafeInteger(meta.examinationReply.documentId) ? { documentId: meta.examinationReply.documentId } : {}),
    };
  }
  if (Array.isArray(meta.acknowledgmentProofs)) {
    out.acknowledgmentProofs = meta.acknowledgmentProofs.slice(0, 20).map(p => {
      const rawUrl = String(p.fileUrl || '').trim();
      // Never embed/truncate binary data: URLs inside notes; resolve intact files from trademark_documents via documentId.
      const safeMetadataUrl = rawUrl.startsWith('data:') ? '' : rawUrl.slice(0, 2000);
      return {
        ...(Number.isSafeInteger(p.documentId) ? { documentId: p.documentId } : {}),
        fileName: String(p.fileName || 'proof').slice(0, 240),
        fileType: String(p.fileType || '').slice(0, 100),
        fileUrl: safeMetadataUrl,
        label: p.label ? String(p.label).slice(0, 160) : undefined,
        metadataNote: p.metadataNote ? String(p.metadataNote).slice(0, 500) : undefined,
        uploadedAt: String(p.uploadedAt || new Date().toISOString()).slice(0, 40),
        tmNumberProposed: p.tmNumberProposed ? String(p.tmNumberProposed).trim().toUpperCase().slice(0, 40) : undefined,
        tmNumberConfirmed: p.tmNumberConfirmed === true,
        confirmedAt: p.confirmedAt ? String(p.confirmedAt).slice(0, 40) : undefined,
        storageMode: p.storageMode === 'drive' ? 'drive' : 'case_document_storage',
        blockerNote: p.blockerNote ? String(p.blockerNote).slice(0, 400) : undefined,
      };
    });
  }
  if (typeof meta.packetPreparedAt === 'string' && meta.packetPreparedAt.trim()) {
    out.packetPreparedAt = meta.packetPreparedAt.trim().slice(0, 40);
  }
  if (Number.isSafeInteger(meta.revision) && (meta.revision as number) >= 1) {
    out.revision = meta.revision;
  }
  return out;
}
