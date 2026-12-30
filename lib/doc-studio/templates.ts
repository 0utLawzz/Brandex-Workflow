import { CLASS_DATA, CONSULTANT_DATA, LAW_FIRM_DEFAULT } from '../data.ts';
import type { ClientProfile, RecordItem } from '../standalone-db.ts';
import { caseLogoSource, safeAssetHref } from '../asset-url.ts';
import { toDateInputValue } from '../case-reference.ts';
import {
  DEFAULT_ADVOCATES_LIST,
  DEFAULT_RENDER_OPTIONS,
  FONT_FAMILIES,
  PAPER_SIZES,
  type FontFamilyId,
  type PaperSizeId,
  type TmDocData,
  type TmDocumentType,
  type TmRenderOptions,
} from './types.ts';
import {
  clampTypographyOffsets,
  deriveApplicantWording,
  deriveStageStatusSummary,
  deriveUsageClause,
} from './stage1-model.ts';

const LONG_DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const LONG_MONTHS = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];
const SHORT_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatLongLegalDate(raw?: string): string {
  const inputDate = toDateInputValue(raw || '');
  let d: Date;
  if (inputDate) {
    const [y, m, day] = inputDate.split('-').map(Number);
    d = new Date(Date.UTC(y, m - 1, day, 12, 0, 0));
    return `${LONG_DAYS[d.getUTCDay()]}, ${String(d.getUTCDate()).padStart(2, '0')} ${LONG_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }
  const parsed = raw ? Date.parse(raw) : NaN;
  if (Number.isFinite(parsed)) {
    d = new Date(parsed);
  } else {
    d = new Date();
  }
  return `${LONG_DAYS[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')} ${LONG_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatIssueDateDisplay(raw?: string): string {
  if (raw && /\d{2}-[A-Z]{3}-\d{4}\s+\d{2}:\d{2}\s+(AM|PM)/i.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  const parsed = raw ? Date.parse(raw) : NaN;
  const d = Number.isFinite(parsed) ? new Date(parsed) : new Date();
  let hh = d.getHours();
  const ampm = hh >= 12 ? 'PM' : 'AM';
  hh = hh % 12;
  if (hh === 0) hh = 12;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}-${SHORT_MONTHS[d.getMonth()]}-${d.getFullYear()} ${pad(hh)}:${pad(d.getMinutes())} ${ampm}`;
}

export function resolveClassMetadata(classNoRaw?: string | number | null): {
  classDigits: string;
  goodsServices: 'GOODS' | 'SERVICES';
  defaultDesc: string;
} {
  const digits = String(classNoRaw ?? '').replace(/\D/g, '');
  const numeric = digits ? parseInt(digits, 10) : 0;
  const found = CLASS_DATA.find(item => item.n === numeric);
  const goodsServices: 'GOODS' | 'SERVICES' =
    found?.type || (numeric >= 1 && numeric <= 34 ? 'GOODS' : 'SERVICES');
  return {
    classDigits: digits || '1',
    goodsServices,
    defaultDesc: found?.desc || '',
  };
}

export function resolveConsultantAddress(conName?: string, conAddr?: string | null): string {
  if (conAddr && conAddr.trim()) return conAddr.trim().toUpperCase();
  const normalizedName = String(conName || '').trim().toUpperCase();
  const match = CONSULTANT_DATA.find(c => c.name.toUpperCase() === normalizedName);
  return (match?.addr || LAW_FIRM_DEFAULT.addr).toUpperCase();
}

export function createBlankTmDocData(): TmDocData {
  const now = new Date();
  const classInfo = resolveClassMetadata('45');
  return {
    selectionMenu: 'A',
    clientCode: '001',
    caseNo: '001',
    folder: 'SAMPLE TRADEMARK',
    tm: '',
    classNo: classInfo.classDigits,
    goodsServices: classInfo.goodsServices,
    classDesc: classInfo.defaultDesc.toUpperCase(),
    appType: 'SOLE PROPRIETOR',
    appName: 'MUHAMMAD USMAN',
    fatherName: 'NAZAR MUHAMMAD',
    cnic: '36103-8454379-7',
    appTrade: 'AL KHAIR RISHTA CENTER',
    address: 'NEAR POLICE STATION, TEHSIL & ZELA KHANEWAL',
    year: String(now.getFullYear()),
    conName: LAW_FIRM_DEFAULT.name,
    conAddr: LAW_FIRM_DEFAULT.addr,
    serialNo: '',
    issueDate: formatIssueDateDisplay(now.toISOString()),
    expiryDate: '',
    longDate: formatLongLegalDate(now.toISOString()),
    imgSrc: '',
    noImg: 'SAMPLE TRADEMARK',
    seriesCount: 'NIL',
    domainType: 'NIL',
    colorClaimed: 'ALL',
    tm1RegistrarLines: 'IPO LAHORE/ TMR KARACHI.',
    signatoryName: 'MUMTAZ ALI GHURI',
    signatoryTitle: '(ADVOCATE HIGH COURT)',
    signatoryEmail: 'BRANDEX004@GMAIL.COM',
    tm48Heading: 'FROM TM-48',
    stampType: 'Low Denomination',
    stampAmount: 'Rs 300/-',
    stampDesc: 'AFFIDAVIT',
    amountWords: 'THREE HUNDRED RUPEES ONLY',
    vendorInfo: 'TARIQ IQBAL | PB-499 | TRAMERY TARLIE, ISLAMABAD',
    vendorNameShort: 'MUHAMMAD SUBHANI MUGHAL',
    vendorLicenseNo: 'Lic No 499',
    vendorLocationShort: 'Tramery Tarlai Islamabad',
    advocatesList: DEFAULT_ADVOCATES_LIST,
    sigPrefix: 'MR. ',
    tm48RegistrarCity: 'KARACHI',
  };
}

export function mapRecordToTmDocData(
  record: RecordItem,
  overrides: Partial<TmDocData> = {}
): TmDocData {
  const blank = createBlankTmDocData();
  const classInfo = resolveClassMetadata(record.classNo);
  const conName = (record.conName || record.lawFirm || LAW_FIRM_DEFAULT.name).trim().toUpperCase();
  const conAddr = resolveConsultantAddress(conName, record.conAddr);
  const resolvedImg = record.id
    ? caseLogoSource(record.id, record.img)
    : safeAssetHref(record.img || '');
  const rawAppType = (record.appType || 'SOLE PROPRIETOR').trim().toUpperCase();
  const defaultSigPrefix =
    rawAppType.includes('COMPANY') || rawAppType.includes('PARTNER') ? '' : 'MR. ';

  return {
    ...blank,
    recordId: record.id,
    selectionMenu: String(record.selectionMenu || 'A').trim().toUpperCase() || 'A',
    clientCode: String(record.clientCode || '000').replace(/\D/g, '').padStart(3, '0'),
    caseNo: String(record.caseNo || '001').replace(/\D/g, '').padStart(3, '0'),
    folder: (record.folder || 'UNTITLED CASE').trim().toUpperCase(),
    tm: (record.tm || '').trim().toUpperCase(),
    classNo: classInfo.classDigits,
    goodsServices: classInfo.goodsServices,
    classDesc: (record.classDesc || classInfo.defaultDesc || '').trim().toUpperCase(),
    appType: rawAppType,
    appName: (record.appName || '').trim().toUpperCase(),
    fatherName: (record.fatherName || '').trim().toUpperCase(),
    cnic: (record.cnic || '').trim(),
    appTrade: (record.appTrade || '').trim().toUpperCase(),
    address: (record.address || '').trim().toUpperCase(),
    year: (record.year || '').trim().toUpperCase(),
    usageMode: record.stage1Meta?.usageMode || 'unconfirmed',
    usedSinceDate: record.stage1Meta?.usedSinceDate || '',
    partners: record.stage1Meta?.partners ? record.stage1Meta.partners.map(p => ({ ...p })) : [],
    companySignatoryName: record.stage1Meta?.companySignatoryName || '',
    companySignatoryCapacity: record.stage1Meta?.companySignatoryCapacity || '',
    conName,
    conAddr,
    serialNo: (record.serialNo || '').trim().toUpperCase(),
    issueDate: formatIssueDateDisplay(record.issueDate || record.date),
    expiryDate: (record.expiryDate || '').trim().toUpperCase(),
    longDate: formatLongLegalDate(record.issueDate || record.date),
    imgSrc: resolvedImg,
    noImg: (record.noImg || record.folder || '').trim().toUpperCase(),
    // Never auto-copy or inherit applicant signatures across cases.
    applicantSignatureDataUrl: '',
    applicantSignatureName: '',
    workflowStatus: String(record.status || '').trim().toUpperCase() || 'PENDING',
    filingProcess: String(record.filingProcess || '').trim().toUpperCase() || 'PENDING',
    filingDate: String(record.filingDate || '').trim(),
    trackingId: String(record.trackingId || '').trim().toUpperCase(),
    dispatchedDate: String(record.dispatchedDate || '').trim(),
    deliveredDate: String(record.deliveredDate || '').trim(),
    caseNotes: String(record.notes || '').trim(),
    revision: record.stage1Meta?.revision || 1,
    packetPreparedAt: record.stage1Meta?.packetPreparedAt || '',
    examinationNotice: record.stage1Meta?.examinationNotice,
    examinationReply: record.stage1Meta?.examinationReply,
    acknowledgmentProofs: record.stage1Meta?.acknowledgmentProofs || [],
    sigPrefix: defaultSigPrefix,
    ...overrides,
  };
}

function buildSignatorySignatureSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 78" width="146" height="62" role="img" aria-label="Authorized Signatory Signature">
    <path d="M22,52 C28,44 35,34 42,24 C45,19 46,35 44,44 C42,54 39,65 37,71 C36,64 48,46 58,36 C63,31 64,41 60,48 C58,51 67,44 74,38 C78,35 76,47 82,42 C89,36 96,24 103,16 C100,29 94,45 92,55 C99,45 110,33 119,25 C124,20 124,33 116,42 C108,50 116,49 128,39 C137,31 146,21 154,14 M134,35 L157,20 M139,40 L161,26"
      fill="none" stroke="#0c0c0c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M51,48 C63,46 86,43 106,46 C113,47 110,55 98,55 C87,55 83,46 95,41 C106,36 122,38 128,43"
      fill="none" stroke="#0c0c0c" stroke-width="2.1" stroke-linecap="round"/>
  </svg>`;
}

function editableAttrs(opts: TmRenderOptions, fieldKey: string): string {
  return opts.editablePreview
    ? ` contenteditable="true" spellcheck="false" data-field="${escapeHtml(fieldKey)}"`
    : '';
}

function dynSpan(opts: TmRenderOptions, fieldKey: string, value: string, extraClass = ''): string {
  const cls = ['dyn-val', opts.showBlueUnderlines ? 'dyn-navy-underline' : 'dyn-plain-underline', extraClass]
    .filter(Boolean)
    .join(' ');
  return `<span class="${cls}"${editableAttrs(opts, fieldKey)}>${escapeHtml(value)}</span>`;
}

export function buildTmFooterReference(data: TmDocData, includeSeries: boolean): string {
  const prefix = includeSeries && data.selectionMenu ? `${data.selectionMenu}-` : '';
  const code = String(data.clientCode || '000').padStart(3, '0');
  const caseNo = String(data.caseNo || '001').padStart(3, '0');
  const mark = data.folder || 'UNTITLED CASE';
  const cls = data.classNo ? ` C${data.classNo}` : '';
  return `${prefix}${code}-${caseNo} ${mark}${cls}`;
}

export function buildWorkflowCoverPageHtml(data: TmDocData, opts: TmRenderOptions): string {
  const ref = [data.selectionMenu, data.clientCode, data.caseNo].filter(Boolean).join('-') || '—';
  const wording = deriveApplicantWording(data);
  const usage = deriveUsageClause({
    usageMode: data.usageMode,
    usedSinceDate: data.usedSinceDate,
    year: data.year,
  });
  const statusSummary = deriveStageStatusSummary({
    workflowStatus: data.workflowStatus,
    filingProcess: data.filingProcess,
    packetPreparedAt: data.packetPreparedAt,
    examinationNotice: data.examinationNotice,
    examinationReply: data.examinationReply,
    acknowledgmentProofs: data.acknowledgmentProofs,
  });
  const footerRef = buildTmFooterReference(data, opts.footerIncludeSeries);
  const logoHtml = data.imgSrc
    ? `<img src="${escapeHtml(data.imgSrc)}" alt="${escapeHtml(data.folder)} Mark" class="cover-logo-img" />`
    : `<div class="cover-logo-fallback">${escapeHtml(data.noImg || data.folder || 'MARK PENDING')}</div>`;

  const partnerRows = wording.category === 'partnership' && wording.cleanPartners.length > 0
    ? wording.cleanPartners
        .map((p, idx) => `<tr><td class="cover-k">Partner ${idx + 1}</td><td class="cover-v">${escapeHtml(p.name)}${p.fatherName ? ` · S/O ${escapeHtml(p.fatherName)}` : ''}${p.cnic ? ` · CNIC: ${escapeHtml(p.cnic)}` : ''}</td></tr>`)
        .join('')
    : '';

  const companySignatoryRow = wording.category === 'company'
    ? `<tr><td class="cover-k">Authorized Signatory</td><td class="cover-v">${escapeHtml(data.companySignatoryName || '—')}</td></tr>
       <tr><td class="cover-k">Designation / Capacity</td><td class="cover-v">${escapeHtml(data.companySignatoryCapacity || '—')}</td></tr>`
    : '';

  const verifiedProof = (data.acknowledgmentProofs || []).find(p => p.tmNumberConfirmed);
  const latestProof = verifiedProof || (data.acknowledgmentProofs || [])[0];
  const tmDisplay = data.tm && data.tm !== 'PENDING' ? data.tm : (verifiedProof?.tmNumberProposed || '');

  return `<section class="doc-page cover-page" aria-label="CMS Workflow Cover — Internal Initiation Record">
    <header class="cover-header">
      <div>
        <div class="cover-eyebrow">BRANDEX LAW ASSOCIATES · INTERNAL WORKFLOW COVER</div>
        <h1 class="cover-title">STAGE 1 CASE INITIATION RECORD</h1>
        <div class="cover-sub">CMS Packet Page 1 of 3 &nbsp;|&nbsp; Office Copy — Not Automatically Shared With Client</div>
      </div>
      <div class="cover-ref-box">
        <div class="cover-ref-label">CASE REFERENCE</div>
        <div class="cover-ref-value">${escapeHtml(ref)}</div>
        <div class="cover-ref-rev">REV ${escapeHtml(data.revision || 1)} · ${escapeHtml(opts.paperSize)}</div>
      </div>
    </header>

    <div class="cover-status-strip">
      <div class="cover-status-cell">
        <div class="cover-status-k">WORKFLOW STATUS</div>
        <div class="cover-status-v">${escapeHtml(statusSummary.workflowLabel)}</div>
      </div>
      <div class="cover-status-cell">
        <div class="cover-status-k">IPO FILING STAGE</div>
        <div class="cover-status-v">${escapeHtml(statusSummary.filedLabel)}</div>
      </div>
      <div class="cover-status-cell">
        <div class="cover-status-k">PACKET PREPARED</div>
        <div class="cover-status-v">${escapeHtml(statusSummary.preparedLabel)}</div>
      </div>
      <div class="cover-status-cell">
        <div class="cover-status-k">ACK. PROOF</div>
        <div class="cover-status-v">${escapeHtml(statusSummary.uploadedLabel)}</div>
      </div>
    </div>

    <div class="cover-hero-grid">
      <div class="cover-mark-panel">
        <div class="cover-section-title">TRADEMARK IDENTITY</div>
        <table class="cover-table">
          <tbody>
            <tr><td class="cover-k">Mark / Folder</td><td class="cover-v strong">${escapeHtml(data.folder || '—')}</td></tr>
            <tr><td class="cover-k">Class</td><td class="cover-v strong">CLASS ${escapeHtml(data.classNo || '—')} (${escapeHtml(data.goodsServices)})</td></tr>
            <tr><td class="cover-k">Usage Claim</td><td class="cover-v">${escapeHtml(usage.displayText)}${usage.needsConfirmation ? ' (UNCONFIRMED)' : ''}</td></tr>
            <tr><td class="cover-k">Trading As</td><td class="cover-v">${escapeHtml(data.appTrade || '—')}</td></tr>
            <tr><td class="cover-k">E-Stamp Serial</td><td class="cover-v mono">${escapeHtml(data.serialNo || '—')}</td></tr>
            <tr><td class="cover-k">Issue Date</td><td class="cover-v">${escapeHtml(data.issueDate || '—')}</td></tr>
          </tbody>
        </table>
      </div>
      <div class="cover-logo-panel">
        <div class="cover-logo-frame">${logoHtml}</div>
      </div>
    </div>

    <div class="cover-section">
      <div class="cover-section-title">LEGAL APPLICANT &amp; CONSTITUTION</div>
      <table class="cover-table">
        <tbody>
          <tr><td class="cover-k">Legal Applicant</td><td class="cover-v strong">${escapeHtml(data.appName || '—')}</td></tr>
          <tr><td class="cover-k">Applicant Type</td><td class="cover-v">${escapeHtml(wording.entityLabel)}</td></tr>
          ${wording.category === 'sole_proprietor' ? `<tr><td class="cover-k">Father / Rep (S/O)</td><td class="cover-v">${escapeHtml(data.fatherName || '—')}</td></tr><tr><td class="cover-k">CNIC</td><td class="cover-v mono">${escapeHtml(data.cnic || '—')}</td></tr>` : ''}
          ${partnerRows}
          ${companySignatoryRow}
          <tr><td class="cover-k">Business Address</td><td class="cover-v">${escapeHtml(data.address || '—')}</td></tr>
          <tr><td class="cover-k">Address for Service</td><td class="cover-v">${escapeHtml(data.conName)} — ${escapeHtml(data.conAddr)}</td></tr>
        </tbody>
      </table>
    </div>

    <div class="cover-section">
      <div class="cover-section-title">GOODS / SERVICES SPECIFICATION (SUMMARY)</div>
      <div class="cover-spec-box">${escapeHtml(data.classDesc || '—')}</div>
    </div>

    <div class="cover-section">
      <div class="cover-section-title">STAGE 1 FILING &amp; LATER-STAGE TRACKING (LEAVE BLANK UNTIL RECORDED)</div>
      <table class="cover-table cover-tracking-table">
        <tbody>
          <tr>
            <td class="cover-k">Official TM Number</td>
            <td class="cover-v mono">${escapeHtml(tmDisplay || '')}</td>
            <td class="cover-k">Application Filing Date</td>
            <td class="cover-v">${escapeHtml(data.filingDate || '')}</td>
          </tr>
          <tr>
            <td class="cover-k">Dispatch Date</td>
            <td class="cover-v">${escapeHtml(data.dispatchedDate || '')}</td>
            <td class="cover-k">Courier / Tracking ID</td>
            <td class="cover-v mono">${escapeHtml(data.trackingId || '')}</td>
          </tr>
          <tr>
            <td class="cover-k">Delivery Date</td>
            <td class="cover-v">${escapeHtml(data.deliveredDate || '')}</td>
            <td class="cover-k">Acknowledgment Proof</td>
            <td class="cover-v">${escapeHtml(latestProof ? `${latestProof.label || latestProof.fileName} (${latestProof.tmNumberConfirmed ? 'VERIFIED' : 'UPLOADED'})` : '')}</td>
          </tr>
          <tr>
            <td class="cover-k">Examination Notice</td>
            <td class="cover-v">${escapeHtml(data.examinationNotice?.noticeRef || '')}</td>
            <td class="cover-k">Examination Reply</td>
            <td class="cover-v">${escapeHtml(data.examinationReply?.replyRef || '')}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="cover-section cover-packet-checklist">
      <div class="cover-section-title">OFFICE PACKET CHECKLIST &amp; SIGNATURE STATUS</div>
      <div class="cover-check-grid">
        <div>[ 1 ] CMS Workflow Cover — Internal Initiation Record</div>
        <div>[ 2 ] Form TM-1 — Application for Registration</div>
        <div>[ 3 ] Form TM-48 — Authorization of Agent</div>
        <div>Applicant Sig. on TM-48: <strong>${data.applicantSignatureDataUrl ? 'IMAGE ATTACHED (UNVERIFIED)' : 'NOT ATTACHED (DRAFT)'}</strong></div>
      </div>
      <p class="cover-disclaimer">
        Note: Preparing this packet does not file the application with IPO Pakistan and does not alter the case&apos;s legal filing stage.
        An attached signature image is not, by itself, verification of signing authority or a substitute for any required original.
      </p>
    </div>

    <div class="cover-signoff-row">
      <div class="cover-signoff-box">Prepared By: __________________________</div>
      <div class="cover-signoff-box">Checked By: __________________________</div>
      <div class="cover-signoff-box">Date: _________________</div>
    </div>

    <footer class="tm1-footer-bar">
      <div class="tm1-footer-left">${escapeHtml(footerRef)} — INTERNAL OFFICE COVER</div>
      <div class="tm1-footer-sep" aria-hidden="true">|</div>
      <div class="tm1-footer-right">PAGE 1 OF 3 · CONFIDENTIAL</div>
    </footer>
  </section>`;
}

export function buildTm1PageHtml(data: TmDocData, opts: TmRenderOptions): string {
  const logoHtml = data.imgSrc
    ? `<img src="${escapeHtml(data.imgSrc)}" alt="${escapeHtml(data.folder)} Trademark Logo" class="tm1-logo-img" />`
    : `<div class="tm1-logo-fallback"${editableAttrs(opts, 'noImg')}>${escapeHtml(data.noImg || data.folder || 'TRADEMARK')}</div>`;

  const wording = deriveApplicantWording(data);
  const usage = deriveUsageClause({
    usageMode: data.usageMode,
    usedSinceDate: data.usedSinceDate,
    year: data.year,
  });

  const footerRef = buildTmFooterReference(data, opts.footerIncludeSeries);
  const registrarLinesHtml = escapeHtml(data.tm1RegistrarLines || 'IPO LAHORE/ TMR KARACHI.')
    .replace(/\n/g, '<br/>');

  const tm1ProprietorHtml = (() => {
    if (wording.category === 'company') {
      const companyName = data.appName || data.appTrade || 'REGISTERED COMPANY';
      const tradingHtml = data.appTrade && data.appTrade.trim().toUpperCase() !== companyName.trim().toUpperCase()
        ? ` TRADING AS ${dynSpan(opts, 'appTrade', data.appTrade)}`
        : '';
      const signatoryNote = data.companySignatoryName
        ? ` <span class="tm1-signatory-inline">(AUTHORIZED SIGNATORY: ${escapeHtml(data.companySignatoryName.toUpperCase())}${data.companySignatoryCapacity ? `, ${escapeHtml(data.companySignatoryCapacity.toUpperCase())}` : ''})</span>`
        : '';
      return `IN THE NAME OF ${dynSpan(opts, 'appName', companyName)}
        <span class="tm1-parens"${editableAttrs(opts, 'appType')}>(${escapeHtml(wording.entityLabel)})</span>,
        ${dynSpan(opts, 'nationality', wording.tm1NationalitySegment)}${tradingHtml}
        WHOSE REGISTERED / BUSINESS ADDRESS IS ${dynSpan(opts, 'address', data.address)}.${signatoryNote}`;
    }

    if (wording.category === 'partnership') {
      const partnerDisplay = wording.cleanPartners.length >= 2
        ? (wording.cleanPartners.length === 2
            ? `${wording.cleanPartners[0].name} AND ${wording.cleanPartners[1].name}, BOTH ARE PARTNERS`
            : `${wording.cleanPartners.slice(0, -1).map(p => p.name).join(', ')} AND ${wording.cleanPartners[wording.cleanPartners.length - 1].name}, ALL ARE PARTNERS`)
        : wording.cleanPartners.length === 1
        ? `${wording.cleanPartners[0].name}, PARTNER`
        : `${data.appName || 'PARTNERS'}, PARTNERS`;
      return `IN THE NAMES OF ${dynSpan(opts, 'appName', partnerDisplay)}
        ${dynSpan(opts, 'nationality', wording.tm1NationalitySegment)}
        TRADING AS ${dynSpan(opts, 'appTrade', data.appTrade)}
        WHOSE TRADE OR BUSINESS ADDRESS IS ${dynSpan(opts, 'address', data.address)}.`;
    }

    return `IN THE NAME OF ${dynSpan(opts, 'appName', data.appName)}
      <span class="tm1-parens"${editableAttrs(opts, 'appType')}>(${escapeHtml(wording.entityLabel)})</span>
      ${dynSpan(opts, 'nationality', wording.tm1NationalitySegment)}
      TRADING AS ${dynSpan(opts, 'appTrade', data.appTrade)}
      WHOSE TRADE OR BUSINESS ADDRESS IS ${dynSpan(opts, 'address', data.address)}.`;
  })();

  const claimWord = wording.usesPlural ? 'WHO CLAIM' : 'WHO CLAIMS';
  const pronounPhrase = wording.category === 'company'
    ? 'BY WHICH'
    : wording.usesPlural
    ? 'BY WHOM'
    : 'BY WHOM';

  return `<section class="doc-page tm1-page" aria-label="Form TM-1">
    <div class="tm1-top-banner">TM-1</div>

    <header class="tm1-title-block">
      <div class="tm1-title-line">APPLICATION FOR REGISTRATION OF TRADE MARK FOR GOODS OR SERVICES AND TO REGISTER A DOMAIN NAME</div>
      <div class="tm1-subtitle-line">UNDER SECTION 22(1), SECTION 84(2) ; RULE 12</div>
    </header>

    <div class="tm1-logo-stage">
      ${logoHtml}
    </div>

    <hr class="tm1-rule" />

    <p class="tm1-lead">
      APPLICATION IS HEREBY MADE FOR REGISTRATION OF THE ACCOMPANYING TRADE MARK IN
      ${dynSpan(opts, 'classNoPrefix', `CLASS-${data.classNo}`)}
    </p>

    <table class="tm1-spec-table">
      <colgroup>
        <col style="width: 18%;" />
        <col style="width: 82%;" />
      </colgroup>
      <tbody>
        <tr>
          <td class="tm1-spec-label">IN<br/>RESPECT(S)<br/>OF</td>
          <td class="tm1-spec-desc"${editableAttrs(opts, 'classDesc')}>${escapeHtml(data.classDesc || 'SPECIFICATION OF GOODS OR SERVICES')}</td>
        </tr>
      </tbody>
    </table>

    <p class="tm1-proprietor">
      ${tm1ProprietorHtml}
    </p>

    <div class="tm1-declarations">
      <p>${claimWord} TO BE THE ${wording.usesPlural ? 'PROPRIETORS' : 'PROPRIETOR'} THEREOF AND ${pronounPhrase} THE SAID MARK IS ${dynSpan(opts, 'usageClause', usage.displayText)} IN RESPECT OF SAID ${dynSpan(opts, 'goodsServices', data.goodsServices)}.</p>
      <p>IF THE APPLICATION IS FOR A SERIES OF MARKS, INDICATE HOW MANY MARKS IN THE SERVICES ${dynSpan(opts, 'seriesCount', data.seriesCount || 'NIL')}.</p>
      <p>IF THE APPLICATION IS FOR DOMAIN NAME INDICATE WHETHER IT IS IN RESPECT OF GOODS OR SERVICES ${dynSpan(opts, 'domainType', data.domainType || 'NIL')}.</p>
      <p>IF COLOR IS CLAIMED, INDICATE HERE AND STATE THE COLOR(S) ${dynSpan(opts, 'colorClaimed', data.colorClaimed || 'ALL')}.</p>
      <p>ADDRESS FOR SERVICE IN PAKISTAN TO WHICH ALL CORRESPONDENCE SHOULD BE SENT:</p>
    </div>

    <hr class="tm1-rule" />

    <div class="tm1-service-address">
      <div class="tm1-firm-name"${editableAttrs(opts, 'conName')}>${escapeHtml(data.conName)}</div>
      <div class="tm1-firm-box"${editableAttrs(opts, 'conAddr')}>${escapeHtml(data.conAddr)}</div>
    </div>

    <div class="tm1-date-row">
      <span class="dyn-val ${opts.showBlueUnderlines ? 'dyn-navy-underline' : 'dyn-plain-underline'}">DATE: <span${editableAttrs(opts, 'longDate')}>${escapeHtml(data.longDate)}</span></span>
    </div>

    <div class="tm1-bottom-grid">
      <div class="tm1-bottom-left">
        <div class="tm1-registrar">
          <div>To,</div>
          <div>THE REGISTRAR OF TRADE MARKS,</div>
          <div${editableAttrs(opts, 'tm1RegistrarLines')}>${registrarLinesHtml}</div>
        </div>

        <table class="tm1-enclosure-table">
          <colgroup>
            <col style="width: 30%;" />
            <col style="width: 8%;" />
            <col style="width: 62%;" />
          </colgroup>
          <tbody>
            <tr>
              <td rowspan="3" class="tm1-enclosure-title">LIST OF<br/>ENCLOSURE</td>
              <td class="tm1-enclosure-num">1</td>
              <td class="tm1-enclosure-text"${editableAttrs(opts, 'enclosure1')}>FORM TM-1 + 7, ADDITIONAL COPIES</td>
            </tr>
            <tr>
              <td class="tm1-enclosure-num">2</td>
              <td class="tm1-enclosure-text"${editableAttrs(opts, 'enclosure2')}>POWER OF ATTORNEY</td>
            </tr>
            <tr>
              <td class="tm1-enclosure-num">3</td>
              <td class="tm1-enclosure-text"${editableAttrs(opts, 'enclosure3')}>P.O OF PRESCRIBED FEE.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="tm1-bottom-right">
        <div class="tm1-sig-area">
          ${opts.showSignatureGraphic ? buildSignatorySignatureSvg() : '<div class="tm1-sig-spacer"></div>'}
        </div>
        <div class="tm1-signatory-row">
          <div class="tm1-signatory-label">NAME OF<br/>SIGNATORY:-</div>
          <div class="tm1-signatory-info">
            <div class="tm1-signatory-name"${editableAttrs(opts, 'signatoryName')}>${escapeHtml(data.signatoryName)}</div>
            <div class="tm1-signatory-sub"${editableAttrs(opts, 'signatoryTitle')}>${escapeHtml(data.signatoryTitle)}</div>
            <div class="tm1-signatory-sub"${editableAttrs(opts, 'signatoryEmail')}>${escapeHtml(data.signatoryEmail)}</div>
          </div>
        </div>
      </div>
    </div>

    <footer class="tm1-footer-bar">
      <div class="tm1-footer-left"${editableAttrs(opts, 'footerRef')}>${escapeHtml(footerRef)}</div>
      <div class="tm1-footer-sep" aria-hidden="true">|</div>
      <div class="tm1-footer-right">WEBSITE: WWW.IPO.GOV.PK &nbsp;EMAIL: TMR@IPO.GOV.PK</div>
    </footer>
  </section>`;
}

// Bound to the selected saved case, actual recorded stamp reference, applicant and revision.
// The image is an original header supplied by staff; the application does not authenticate issuance.
export function issuedEStampScope(data: TmDocData): string {
  if (!Number.isSafeInteger(data.recordId) || !data.recordId || !data.serialNo.trim() || !data.appName.trim()) return '';
  return JSON.stringify([data.recordId, data.revision || 1, data.selectionMenu, data.clientCode, data.caseNo,
    data.serialNo.trim().toUpperCase(), data.issueDate, data.appName, data.appType, data.cnic,
    data.fatherName, data.appTrade, data.address, data.classNo, data.tm, data.folder,
    data.companySignatoryName, data.companySignatoryCapacity, data.partners]);
}

export function isIssuedEStampHeaderAttached(data: TmDocData): boolean {
  const scope = issuedEStampScope(data);
  const header = data.issuedEStampHeader;
  return Boolean(scope && header && header.scope === scope && header.dataUrl.length <= 6_000_000 &&
    /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(header.dataUrl));
}

export function buildTm48PageHtml(data: TmDocData, opts: TmRenderOptions): string {
  const wording = deriveApplicantWording(data);
  const issuedHeader = isIssuedEStampHeaderAttached(data) ? data.issuedEStampHeader : undefined;
  const safeApplicantSig =
    data.applicantSignatureDataUrl && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(data.applicantSignatureDataUrl)
      ? data.applicantSignatureDataUrl
      : '';
  return `<section class="doc-page tm48-page" aria-label="Form TM-48">
    <div class="estamp-section">
      ${issuedHeader
        ? `<img class="issued-estamp-header" src="${escapeHtml(issuedHeader.dataUrl)}" alt="Original case-specific issued E-Stamp header (staff supplied)" />`
        : `<div class="estamp-draft-grid" aria-label="TM-48 draft layout with blank fields and temporary image placeholders">
            <div class="estamp-draft-left">
              <div class="estamp-temp-top-row">
                <div class="estamp-temp-box estamp-temp-barcode" aria-label="Temporary barcode placeholder">
                  <span>[TEMP IMAGE]</span>
                  <small>BARCODE SLOT</small>
                </div>
                <div class="estamp-draft-title">E-STAMP</div>
                <div class="estamp-temp-box estamp-temp-qr" aria-label="Temporary QR placeholder">
                  <span>[TEMP IMAGE]</span>
                  <small>QR SLOT</small>
                </div>
              </div>
              <table class="estamp-blank-meta-table" aria-label="Blank E-Stamp metadata fields">
                <tbody>
                  <tr><td class="meta-k">E-Stamp ID:</td><td class="meta-blank">${data.serialNo ? `${escapeHtml(data.serialNo)} <small class="meta-unverified">(unverified ref)</small>` : '&nbsp;'}</td></tr>
                  <tr><td class="meta-k">Stamp Type:</td><td class="meta-blank">&nbsp;</td></tr>
                  <tr><td class="meta-k">Amount:</td><td class="meta-blank">&nbsp;</td></tr>
                  <tr><td class="meta-k">Description:</td><td class="meta-blank">&nbsp;</td></tr>
                  <tr class="meta-spacer"><td colspan="2"></td></tr>
                  <tr><td class="meta-k">Applicant:</td><td class="meta-blank">&nbsp;</td></tr>
                  <tr><td class="meta-k">S/O:</td><td class="meta-blank">&nbsp;</td></tr>
                  <tr><td class="meta-k">Address:</td><td class="meta-blank">&nbsp;</td></tr>
                  <tr><td class="meta-k">Issue Date:</td><td class="meta-blank">&nbsp;</td></tr>
                  <tr><td class="meta-k">Amount in Words:</td><td class="meta-blank">&nbsp;</td></tr>
                  <tr><td class="meta-k">Vendor Information:</td><td class="meta-blank">&nbsp;</td></tr>
                </tbody>
              </table>
              <div class="estamp-draft-notice-box">
                <strong>TM-48 DRAFT — ORIGINAL E-STAMP HEADER REQUIRED</strong>
                <span>Blank fields &amp; [TEMP] slots for layout only (not an issued E-Stamp). Attach the original case-specific E-Stamp header before filing.</span>
              </div>
            </div>
            <div class="estamp-temp-stamps-col" aria-label="Temporary placeholders for right-hand physical stamp images">
              <div class="temp-stamp-circle">
                <span>[TEMP IMAGE]</span>
                <small>Oath Comm. Seal</small>
              </div>
              <div class="temp-stamp-rect">
                <span>[TEMP IMAGE]</span>
                <small>Stamp Vendor</small>
              </div>
              <div class="temp-stamp-note">
                <span>[TEMP IMAGE]</span>
                <small>Vendor Note Box</small>
              </div>
            </div>
          </div>`}
    </div>

    <header class="tm48-title-block">
      <h1 class="tm48-form-heading"${editableAttrs(opts, 'tm48Heading')}>${escapeHtml(data.tm48Heading)}</h1>
      <div class="tm48-act-line">TRADE MARKS ACT, 2001</div>
      <div class="tm48-sub-underlined">FORM OF AUTHORIZATION OF AGENT IN A MATTER OR PROCEEDING</div>
      <div class="tm48-sub-underlined">UNDER THE ACT UNDER SECTION 84, RULE 12</div>
    </header>

    <div class="tm48-body">
      <p class="tm48-para">
        ${dynSpan(opts, 'tm48Opening', wording.tm48OpeningClause)}
        <span${editableAttrs(opts, 'advocatesList')}>${escapeHtml(data.advocatesList)}</span>
        OF THE LAW FIRM ${dynSpan(opts, 'lawFirmAndAddr', `${data.conName}, ${data.conAddr}`)}
        JOINTLY OR SEVERALLY ${escapeHtml(wording.tm48AgentClause)} IN ALL MATTERS IN CONNECTION WITH THE REGISTRATION AND POST RECTIFICATION(S), RENEWAL(S) AND GENERALLY ALL PRE-REGISTRATION AND POST-REGISTRATION MATTERS AND PROCEEDINGS, AND TO WITHDRAW THE SAME IF CONSIDERED NECESSARY OR EXPEDIENT, AND REQUEST THAT ALL NOTICES REQUISITIONS AND COMMUNICATIONS RELATING THERETO MAY BE SENT TO SUCH AGENTS AT THE ABOVE ADDRESS &amp; ${escapeHtml(wording.tm48RatifyClause)}
      </p>

      <p class="tm48-para">
        ${escapeHtml(wording.tm48Tm50Clause)}
      </p>
    </div>

    <div class="tm48-date-row">
      <span class="dyn-val ${opts.showBlueUnderlines ? 'dyn-navy-underline' : 'dyn-plain-underline'}">DATED: <span${editableAttrs(opts, 'longDate')}>${escapeHtml(data.longDate)}</span></span>
    </div>

    <footer class="tm48-footer">
      <div class="tm48-attestation-row">
        <div class="tm48-notary-slot">
          ${issuedHeader
            ? '<!-- Reserved blank space for actual attestation, never generated. -->'
            : `<div class="tm48-notary-temp-circle" aria-label="Temporary placeholder for attestation stamp">
                <span>[TEMP IMAGE]</span>
                <small>Attestation / Notary<br/>Stamp Area</small>
              </div>`}
        </div>
        <div class="tm48-signature-block">
          ${safeApplicantSig
            ? `<div class="tm48-applicant-sig-wrap"><img src="${escapeHtml(safeApplicantSig)}" alt="Applicant or Authorized Signatory Signature" class="tm48-applicant-sig-img" /></div>`
            : `<div class="tm48-applicant-sig-wrap"><div class="tm48-temp-sig-box" aria-label="Temporary placeholder for signature image"><span>[TEMP SIGNATURE]</span><small>Add signature image later</small></div></div>`}
          <div class="tm48-sig-caption">${escapeHtml(wording.tm48SignatureCaption)}</div>
          <div class="tm48-sig-name"${editableAttrs(opts, 'sigDisplay')}>${escapeHtml(wording.tm48SignatureName)}</div>
          <div class="tm48-sig-type"${editableAttrs(opts, 'appTypeSig')}>${escapeHtml(wording.tm48SignatureSub)}</div>
          ${wording.tm48SignatoryDetail ? `<div class="tm48-sig-detail"${editableAttrs(opts, 'sigDetail')}>${escapeHtml(wording.tm48SignatoryDetail)}</div>` : ''}
        </div>
      </div>
      <div class="tm48-registrar">
        <div>To,</div>
        <div class="tm48-registrar-indent">THE REGISTRAR OF TRADE MARKS</div>
        <div class="tm48-registrar-indent"${editableAttrs(opts, 'tm48RegistrarCity')}>${escapeHtml(data.tm48RegistrarCity)}</div>
      </div>
    </footer>
  </section>`;
}

export function buildDocumentCss(opts: TmRenderOptions): string {
  const paper = PAPER_SIZES[opts.paperSize] || PAPER_SIZES.A4;
  const font = FONT_FAMILIES[opts.fontFamily] || FONT_FAMILIES['cambria-legal'];
  const clamped = clampTypographyOffsets(opts);
  const pt = clamped.baseFontPt;
  const hPt = Math.max(8, Math.min(13.5, pt + clamped.headingPtOffset));
  const bPt = Math.max(7.5, Math.min(12.5, pt + clamped.bodyPtOffset));
  const fPt = Math.max(6.5, Math.min(11, pt + clamped.footerPtOffset));

  return `
    @page {
      size: ${paper.cssPageSize} portrait;
      margin: 0;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #e5e7eb;
      color: #0c0c0c;
      font-family: ${font.bodyCss};
      font-size: ${bPt}pt;
      line-height: 1.38;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .doc-stack {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 20px;
      padding: 16px;
    }

    .doc-page {
      width: ${paper.widthCss};
      min-height: ${paper.heightCss};
      height: ${paper.heightCss};
      background: #ffffff;
      color: #0c0c0c;
      padding: 0.42in 0.48in 0.36in 0.48in;
      box-shadow: 0 4px 18px rgba(0, 0, 0, 0.14);
      display: flex;
      flex-direction: column;
      position: relative;
      overflow: hidden;
    }

    .doc-page + .doc-page {
      page-break-before: always;
      break-before: page;
    }

    .doc-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
${opts.editablePreview ? `
    [contenteditable="true"] {
      outline: none;
      border-radius: 2px;
      transition: background-color 120ms ease;
    }

    [contenteditable="true"]:hover,
    [contenteditable="true"]:focus {
      background-color: rgba(212, 168, 0, 0.16);
    }
` : ''}
    .dyn-val {
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .dyn-navy-underline {
      color: #0B1254;
      text-decoration-color: #0B1254;
    }

    .dyn-plain-underline {
      color: #0c0c0c;
      text-decoration-color: #0c0c0c;
    }

    /* ================= TM-1 STYLES ================= */
    .tm1-top-banner {
      background: #0B1254;
      color: #ffffff;
      font-family: ${font.headingCss};
      font-weight: 700;
      font-size: ${hPt * 1.15}pt;
      letter-spacing: 0.08em;
      text-align: center;
      padding: 4px 10px;
      margin-bottom: 10px;
    }

    .tm1-title-block {
      text-align: center;
      border-bottom: 1.5px solid #222222;
      padding-bottom: 8px;
      margin-bottom: 10px;
      font-variant: small-caps;
      font-weight: 700;
    }

    .tm1-title-line {
      font-size: ${hPt * 1.05}pt;
      letter-spacing: 0.02em;
    }

    .tm1-subtitle-line {
      font-size: ${hPt * 1.0}pt;
      margin-top: 2px;
    }

    .tm1-logo-stage {
      min-height: 150px;
      max-height: 195px;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8px 16px;
      margin: 4px 0 8px 0;
    }

    .tm1-logo-img {
      max-height: 175px;
      max-width: 280px;
      width: auto;
      height: auto;
      object-fit: contain;
    }

    .tm1-logo-fallback {
      font-family: ${font.headingCss};
      font-size: ${pt * 2.2}pt;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      text-align: center;
      color: #0c0c0c;
    }

    .tm1-rule {
      border: none;
      border-top: 1.5px solid #222222;
      margin: 6px 0 10px 0;
    }

    .tm1-lead {
      margin: 0 0 10px 0;
      font-size: ${pt * 0.98}pt;
      font-weight: 700;
      font-variant: small-caps;
    }

    .tm1-spec-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      margin-bottom: 12px;
    }

    .tm1-spec-table td {
      border: 1px solid #d1d5db;
      padding: 8px 10px;
      vertical-align: middle;
      overflow-wrap: break-word;
      word-break: break-word;
    }

    .tm1-spec-label {
      width: 18%;
      background: #efefef;
      font-size: ${pt * 0.92}pt;
      font-weight: 700;
      font-variant: small-caps;
      line-height: 1.3;
    }

    .tm1-spec-desc {
      width: 82%;
      background: #ffffff;
      font-family: ${font.headingCss};
      font-size: ${pt * 0.88}pt;
      font-weight: 700;
      line-height: 1.35;
      text-transform: uppercase;
    }

    .tm1-proprietor {
      margin: 0 0 10px 0;
      font-size: ${pt * 1.12}pt;
      font-weight: 700;
      font-variant: small-caps;
      line-height: 1.38;
    }

    .tm1-parens {
      font-family: ${font.headingCss};
      font-size: ${pt * 1.0}pt;
    }

    .tm1-declarations {
      font-family: ${font.headingCss};
      font-size: ${pt * 0.88}pt;
      font-weight: 700;
      line-height: 1.48;
      margin-bottom: 6px;
    }

    .tm1-declarations p {
      margin: 0 0 2px 0;
    }

    .tm1-service-address {
      text-align: center;
      margin: 10px 0 16px 0;
    }

    .tm1-firm-name {
      font-family: ${font.headingCss};
      font-size: ${pt * 2.15}pt;
      font-weight: 800;
      color: #0B1254;
      letter-spacing: 0.02em;
      line-height: 1.15;
      margin-bottom: 8px;
    }

    .tm1-firm-box {
      display: inline-block;
      width: 92%;
      border: 2px solid #0B1254;
      padding: 8px 14px;
      font-family: ${font.headingCss};
      font-size: ${pt * 0.92}pt;
      font-weight: 700;
      color: #0B1254;
      line-height: 1.35;
      text-transform: uppercase;
    }

    .tm1-date-row {
      font-weight: 700;
      font-variant: small-caps;
      font-size: ${pt * 1.05}pt;
      margin-bottom: 12px;
    }

    .tm1-bottom-grid {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 20px;
      margin-top: auto;
      padding-bottom: 10px;
    }

    .tm1-bottom-left {
      width: 52%;
    }

    .tm1-registrar {
      font-weight: 700;
      font-variant: small-caps;
      font-size: ${pt * 1.0}pt;
      line-height: 1.38;
      margin-bottom: 10px;
    }

    .tm1-enclosure-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      font-family: ${font.headingCss};
      font-size: ${pt * 0.78}pt;
    }

    .tm1-enclosure-table td {
      border: 1.25px solid #0c0c0c;
      padding: 2px 6px;
      overflow-wrap: break-word;
    }

    .tm1-enclosure-title {
      font-weight: 700;
      text-align: center;
      width: 30%;
      line-height: 1.25;
    }

    .tm1-enclosure-num {
      text-align: center;
      font-weight: 700;
      width: 8%;
    }

    .tm1-enclosure-text {
      font-weight: 600;
    }

    .tm1-bottom-right {
      width: 45%;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      text-align: right;
    }

    .tm1-sig-area {
      min-height: 62px;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      width: 100%;
      margin-bottom: 4px;
    }

    .tm1-sig-spacer {
      height: 54px;
    }

    .tm1-signatory-row {
      display: flex;
      align-items: flex-start;
      justify-content: flex-end;
      gap: 12px;
      width: 100%;
    }

    .tm1-signatory-label {
      font-family: ${font.headingCss};
      font-size: ${pt * 0.72}pt;
      font-weight: 700;
      color: #4b5563;
      text-align: right;
      line-height: 1.25;
      padding-top: 3px;
    }

    .tm1-signatory-info {
      text-align: center;
      color: #0B1254;
      font-family: ${font.headingCss};
    }

    .tm1-signatory-name {
      font-size: ${pt * 1.38}pt;
      font-weight: 800;
      line-height: 1.1;
    }

    .tm1-signatory-sub {
      font-size: ${pt * 0.7}pt;
      font-weight: 700;
      line-height: 1.25;
    }

    .tm1-footer-bar {
      background: #0B1254;
      color: #ffffff;
      font-family: ${font.headingCss};
      font-size: ${fPt * 0.78}pt;
      font-weight: 700;
      padding: 4px 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 4px;
    }

    .tm1-footer-left {
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tm1-footer-sep {
      opacity: 0.75;
    }

    .tm1-footer-right {
      white-space: nowrap;
    }

    /* ================= TM-48 STYLES ================= */
    /* Stamped E-Stamp block intentionally preserves Times New Roman regardless of preset. */
    .estamp-section,
    .estamp-section table,
    .estamp-section td,
    .estamp-section .estamp-heading,
    .estamp-section .estamp-notice-en {
      font-family: "Times New Roman", Times, Georgia, serif !important;
    }

    .issued-estamp-header {
      display: block;
      width: 100%;
      height: auto;
      max-height: 66mm;
      object-fit: contain;
      object-position: center top;
      margin: 0 auto 3mm;
    }
    .estamp-draft-grid {
      display: grid;
      grid-template-columns: 71% 29%;
      gap: 8px;
      margin-bottom: 3mm;
      align-items: stretch;
    }
    .estamp-draft-left {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .estamp-temp-top-row {
      display: grid;
      grid-template-columns: 42% 28% 30%;
      align-items: center;
      gap: 6px;
    }
    .estamp-temp-box {
      border: 1px dashed #6b7280;
      background: #fafafa;
      color: #4b5563;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      line-height: 1.15;
    }
    .estamp-temp-box span {
      font-size: 6.5pt;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .estamp-temp-box small {
      font-size: 6pt;
    }
    .estamp-temp-barcode {
      height: 30px;
      width: 100%;
    }
    .estamp-temp-qr {
      height: 46px;
      width: 46px;
      justify-self: center;
    }
    .estamp-draft-title {
      text-align: center;
      font-size: ${pt * 1.4}pt;
      font-weight: 700;
      text-decoration: underline;
      letter-spacing: 0.04em;
      color: #0c0c0c;
    }
    .estamp-blank-meta-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      font-size: ${Math.min(8.4, pt * 0.84)}pt;
      line-height: 1.18;
    }
    .estamp-blank-meta-table td {
      padding: 1px 4px 1px 0;
      vertical-align: bottom;
    }
    .estamp-blank-meta-table .meta-k {
      width: 28%;
      font-weight: 700;
      white-space: nowrap;
      color: #111827;
    }
    .estamp-blank-meta-table .meta-blank {
      border-bottom: 1px dotted #9ca3af;
      color: #374151;
      overflow-wrap: anywhere;
    }
    .estamp-blank-meta-table .meta-unverified {
      font-size: 6.5pt;
      color: #6b7280;
    }
    .estamp-blank-meta-table .meta-spacer td {
      height: 6px;
    }
    .estamp-draft-notice-box {
      border: 1.25px solid #222222;
      background: #fafafa;
      padding: 3px 6px;
      display: flex;
      flex-direction: column;
      gap: 1px;
      text-align: center;
      color: #1f2937;
    }
    .estamp-draft-notice-box strong {
      font-size: 7.4pt;
      letter-spacing: 0.03em;
    }
    .estamp-draft-notice-box span {
      font-size: 6.5pt;
      line-height: 1.2;
      color: #4b5563;
    }
    .estamp-temp-stamps-col {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: center;
      gap: 5px;
      padding: 2px 0;
    }
    .temp-stamp-circle,
    .temp-stamp-rect,
    .temp-stamp-note {
      border: 1px dashed #6b7280;
      background: #fafafa;
      color: #4b5563;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      line-height: 1.15;
    }
    .temp-stamp-circle {
      width: 66px;
      height: 66px;
      border-radius: 999px;
      padding: 4px;
    }
    .temp-stamp-rect {
      width: 100%;
      min-height: 44px;
      padding: 4px;
    }
    .temp-stamp-note {
      width: 100%;
      min-height: 40px;
      border-style: dashed;
      padding: 4px;
    }
    .temp-stamp-circle span,
    .temp-stamp-rect span,
    .temp-stamp-note span {
      font-size: 6.3pt;
      font-weight: 700;
      letter-spacing: 0.03em;
    }
    .temp-stamp-circle small,
    .temp-stamp-rect small,
    .temp-stamp-note small {
      font-size: 5.9pt;
    }

    .estamp-header-row {
      display: grid;
      grid-template-columns: 34% 21% 16% 29%;
      align-items: start;
      gap: 6px;
      margin-bottom: 4px;
      position: relative;
    }

    .estamp-barcode-svg {
      width: 100%;
      max-width: 220px;
      height: 36px;
      display: block;
    }

    .estamp-title-col {
      text-align: center;
      padding-top: 2px;
    }

    .estamp-heading {
      font-size: ${pt * 1.45}pt;
      font-weight: 700;
      text-decoration: underline;
      letter-spacing: 0.04em;
    }

    .estamp-qr-col {
      display: flex;
      justify-content: center;
      align-items: flex-start;
    }

    .estamp-qr-svg {
      width: 66px;
      height: 66px;
      display: block;
    }

    .estamp-vendor-col {
      position: relative;
      min-height: 70px;
    }

    .vendor-stamps-wrap {
      position: absolute;
      right: 0;
      top: -6px;
      width: 185px;
      text-align: center;
      pointer-events: none;
      z-index: 2;
    }

    .vendor-seal {
      display: block;
      margin: 0 auto 2px auto;
    }

    .vendor-text-stamp {
      font-family: Arial, sans-serif;
      font-size: 7.5pt;
      font-weight: 700;
      color: #243c96;
      line-height: 1.18;
      transform: rotate(-4deg);
      opacity: 0.85;
      margin-bottom: 3px;
    }

    .vendor-urdu-box {
      border: 1px solid #243c96;
      padding: 2px 4px;
      font-size: 6.5pt;
      color: #243c96;
      line-height: 1.25;
      background: rgba(255, 255, 255, 0.85);
      opacity: 0.82;
    }

    .vendor-urdu-title {
      font-weight: 700;
    }

    .estamp-meta-table {
      width: 78%;
      table-layout: fixed;
      border-collapse: collapse;
      font-size: ${pt * 0.92}pt;
      line-height: 1.32;
      margin-top: -24px;
      margin-bottom: 8px;
      position: relative;
      z-index: 1;
    }

    .estamp-meta-table td {
      padding: 1px 4px 1px 0;
      vertical-align: top;
      overflow-wrap: break-word;
      word-break: break-word;
    }

    .estamp-meta-table .meta-k {
      width: 29%;
      font-weight: 700;
      white-space: nowrap;
    }

    .estamp-meta-table .meta-v.strong {
      font-weight: 700;
    }

    .estamp-meta-table .meta-spacer td {
      height: 10px;
    }

    .estamp-notice-box {
      border: 1px solid #222222;
      padding: 4px 8px;
      margin-bottom: 10px;
      background: #ffffff;
    }

    .estamp-notice-urdu {
      font-size: ${pt * 0.92}pt;
      text-align: center;
      line-height: 1.45;
    }

    .estamp-notice-en {
      font-size: ${pt * 0.78}pt;
      text-align: left;
      margin-top: 2px;
    }

    .tm48-title-block {
      text-align: center;
      margin-bottom: 12px;
    }

    .tm48-form-heading {
      font-family: ${font.headingCss};
      font-size: ${pt * 1.95}pt;
      font-weight: 800;
      margin: 0 0 3px 0;
      letter-spacing: 0.02em;
      text-decoration: underline;
      text-decoration-thickness: 2px;
      text-underline-offset: 3px;
    }

    .tm48-act-line {
      font-family: ${font.headingCss};
      font-size: ${pt * 1.32}pt;
      font-weight: 700;
      margin-bottom: 3px;
    }

    .tm48-sub-underlined {
      font-family: ${font.headingCss};
      font-size: ${pt * 0.92}pt;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 2px;
      line-height: 1.32;
    }

    .tm48-body {
      text-align: justify;
      font-size: ${pt * 1.0}pt;
      font-variant: small-caps;
      font-weight: 600;
      line-height: 1.42;
      margin-bottom: 10px;
    }

    .tm48-para {
      margin: 0 0 10px 0;
      text-indent: 0.45in;
    }

    .tm48-date-row {
      font-weight: 700;
      font-variant: small-caps;
      font-size: ${pt * 1.05}pt;
      margin-bottom: 16px;
    }

    .tm48-signature-block {
      text-align: right;
      width: 62%;
    }

    .tm48-applicant-sig-wrap {
      display: flex;
      justify-content: flex-end;
      align-items: flex-end;
      min-height: 46px;
      margin-bottom: 3px;
    }

    .tm48-applicant-sig-img {
      max-height: 54px;
      max-width: 195px;
      width: auto;
      height: auto;
      object-fit: contain;
      display: block;
    }

    .tm48-applicant-sig-space {
      height: 36px;
    }

    .tm48-sig-caption {
      font-size: ${fPt * 0.84}pt;
      font-variant: small-caps;
      font-weight: 700;
      text-decoration: underline;
      margin-bottom: 2px;
    }

    .tm48-sig-name {
      font-size: ${hPt * 1.45}pt;
      font-weight: 800;
      color: #0B1254;
      text-decoration: underline;
      text-underline-color: #0B1254;
      line-height: 1.15;
    }

    .tm48-sig-type {
      font-size: ${bPt * 0.9}pt;
      font-weight: 700;
      text-decoration: underline;
      margin-top: 2px;
    }

    .tm48-sig-detail {
      font-size: ${fPt * 0.8}pt;
      font-weight: 600;
      color: #1f2937;
      margin-top: 2px;
    }

    .tm1-signatory-inline {
      font-family: ${font.headingCss};
      font-size: ${bPt * 0.88}pt;
      font-weight: 700;
      color: #0B1254;
    }

    .tm48-footer {
      margin-top: auto;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
    }

    .tm48-attestation-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      width: 100%;
    }

    .tm48-notary-slot {
      width: 35%;
      min-height: 82px;
      display: flex;
      align-items: flex-end;
      padding-left: 16px;
    }
    .tm48-notary-temp-circle {
      width: 82px;
      height: 82px;
      border-radius: 999px;
      border: 1px dashed #6b7280;
      background: #fafafa;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      padding: 6px;
      gap: 2px;
      color: #4b5563;
      font-family: "Times New Roman", Times, Georgia, serif;
    }
    .tm48-notary-temp-circle span {
      font-size: 6.5pt;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .tm48-notary-temp-circle small {
      font-size: 6pt;
      line-height: 1.2;
    }
    .tm48-temp-sig-box {
      width: 175px;
      height: 44px;
      border: 1px dashed #6b7280;
      background: #fafafa;
      color: #4b5563;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 2px;
      font-family: "Times New Roman", Times, Georgia, serif;
    }
    .tm48-temp-sig-box span {
      font-size: 6.8pt;
      font-weight: 700;
      letter-spacing: 0.04em;
    }
    .tm48-temp-sig-box small {
      font-size: 6pt;
      line-height: 1.15;
    }

    .notary-stamp-wrap {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      transform: rotate(-4deg);
    }

    .notary-title {
      font-family: Arial, sans-serif;
      font-size: 11pt;
      font-weight: 800;
      letter-spacing: 0.14em;
      color: #243c96;
      opacity: 0.78;
      margin-bottom: -6px;
    }

    .tm48-registrar {
      font-variant: small-caps;
      font-weight: 700;
      font-size: ${pt * 0.96}pt;
      line-height: 1.32;
    }

    .tm48-registrar-indent {
      padding-left: 36px;
    }

    /* ================= CMS WORKFLOW COVER STYLES ================= */
    .cover-page {
      gap: 10px;
      font-size: ${bPt * 0.92}pt;
    }
    .cover-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
      border-bottom: 3px solid #0c0c0c;
      padding-bottom: 8px;
    }
    .cover-eyebrow {
      font-family: ${font.headingCss};
      font-size: ${fPt * 0.78}pt;
      font-weight: 800;
      letter-spacing: 0.08em;
      color: #0B1254;
    }
    .cover-title {
      font-family: ${font.headingCss};
      font-size: ${hPt * 1.5}pt;
      font-weight: 800;
      margin: 2px 0;
      letter-spacing: 0.03em;
      color: #0c0c0c;
    }
    .cover-sub {
      font-size: ${fPt * 0.78}pt;
      color: #4b5563;
      font-weight: 600;
    }
    .cover-ref-box {
      border: 2px solid #0c0c0c;
      background: #faf6ee;
      padding: 6px 12px;
      text-align: right;
      min-width: 155px;
    }
    .cover-ref-label {
      font-family: ${font.headingCss};
      font-size: ${fPt * 0.66}pt;
      font-weight: 700;
      color: #4b5563;
      letter-spacing: 0.08em;
    }
    .cover-ref-value {
      font-family: "Courier New", Courier, monospace;
      font-size: ${hPt * 1.25}pt;
      font-weight: 800;
      color: #0B1254;
    }
    .cover-ref-rev {
      font-size: ${fPt * 0.68}pt;
      color: #374151;
      font-weight: 700;
    }
    .cover-status-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      border: 2px solid #0c0c0c;
      background: #ffffff;
    }
    .cover-status-cell {
      padding: 6px 8px;
      border-right: 1.5px solid #0c0c0c;
    }
    .cover-status-cell:last-child { border-right: none; }
    .cover-status-k {
      font-family: ${font.headingCss};
      font-size: ${fPt * 0.64}pt;
      font-weight: 700;
      color: #4b5563;
      letter-spacing: 0.05em;
    }
    .cover-status-v {
      font-family: "Courier New", Courier, monospace;
      font-size: ${fPt * 0.82}pt;
      font-weight: 800;
      color: #0c0c0c;
      margin-top: 2px;
    }
    .cover-hero-grid {
      display: grid;
      grid-template-columns: 1fr 180px;
      gap: 10px;
      align-items: stretch;
    }
    .cover-logo-panel {
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1.5px solid #0c0c0c;
      background: #faf6ee;
      padding: 8px;
    }
    .cover-logo-frame {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 118px;
      background: #ffffff;
      border: 1px solid #d1d5db;
      padding: 6px;
    }
    .cover-logo-img {
      max-height: 104px;
      max-width: 150px;
      width: auto;
      height: auto;
      object-fit: contain;
    }
    .cover-logo-fallback {
      font-family: ${font.headingCss};
      font-size: ${bPt * 0.9}pt;
      font-weight: 800;
      text-align: center;
      color: #374151;
    }
    .cover-section-title {
      background: #0c0c0c;
      color: #faf6ee;
      font-family: ${font.headingCss};
      font-size: ${fPt * 0.74}pt;
      font-weight: 700;
      letter-spacing: 0.06em;
      padding: 4px 8px;
    }
    .cover-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .cover-table td {
      border: 1px solid #9ca3af;
      padding: 4px 7px;
      vertical-align: top;
      overflow-wrap: break-word;
      font-size: ${bPt * 0.84}pt;
      line-height: 1.3;
    }
    .cover-k {
      width: 28%;
      background: #f3f4f6;
      font-weight: 700;
      color: #111827;
    }
    .cover-tracking-table .cover-k {
      width: 22%;
    }
    .cover-tracking-table .cover-v {
      width: 28%;
      min-height: 22px;
    }
    .cover-v.strong { font-weight: 700; }
    .cover-v.mono { font-family: "Courier New", Courier, monospace; }
    .cover-spec-box {
      border: 1px solid #9ca3af;
      padding: 6px 8px;
      font-size: ${bPt * 0.82}pt;
      line-height: 1.35;
      max-height: 98px;
      overflow: hidden;
      background: #ffffff;
    }
    .cover-check-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px 12px;
      border: 1px solid #9ca3af;
      padding: 6px 8px;
      font-size: ${fPt * 0.8}pt;
      background: #ffffff;
    }
    .cover-disclaimer {
      margin: 4px 0 0 0;
      font-size: ${fPt * 0.72}pt;
      color: #374151;
      font-style: italic;
    }
    .cover-signoff-row {
      margin-top: auto;
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding-top: 8px;
      font-size: ${fPt * 0.78}pt;
      font-weight: 700;
    }

    @media print {
      html, body {
        background: #ffffff !important;
      }
      .doc-stack {
        padding: 0 !important;
        gap: 0 !important;
      }
      .doc-page {
        box-shadow: none !important;
        margin: 0 !important;
        width: ${paper.widthCss} !important;
        height: ${paper.heightCss} !important;
        min-height: ${paper.heightCss} !important;
        max-height: ${paper.heightCss} !important;
        overflow: hidden !important;
      }
      .doc-page + .doc-page {
        page-break-before: always !important;
        break-before: page !important;
      }
      .doc-page:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
${opts.editablePreview ? `
      [contenteditable="true"]:hover,
      [contenteditable="true"]:focus {
        background-color: transparent !important;
      }
` : ''}
    }
  `;
}

export function buildTmDocumentHtml(
  docType: TmDocumentType,
  data: TmDocData,
  options: Partial<TmRenderOptions> = {}
): string {
  const opts: TmRenderOptions = { ...DEFAULT_RENDER_OPTIONS, ...options };
  const pages: string[] = [];

  if (docType === 'packet') {
    pages.push(buildWorkflowCoverPageHtml(data, opts));
  }
  if (docType === 'tm1' || docType === 'both' || docType === 'packet') {
    pages.push(buildTm1PageHtml(data, opts));
  }
  if (docType === 'tm48' || docType === 'both' || docType === 'packet') {
    pages.push(buildTm48PageHtml(data, opts));
  }

  const label =
    docType === 'packet'
      ? 'Stage 1 Office Packet (Cover + TM-1 + TM-48)'
      : docType === 'both'
      ? 'TM-1 & TM-48 Packet'
      : docType === 'tm1'
      ? 'TM-1 Application'
      : 'TM-48 Authorization';

  const title = `${buildTmFooterReference(data, true)} — ${label}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>${buildDocumentCss(opts)}</style>
</head>
<body>
  <main class="doc-stack">
    ${pages.join('\n')}
  </main>
</body>
</html>`;
}

export function buildTmWordDoc(
  docType: TmDocumentType,
  data: TmDocData,
  options: Partial<TmRenderOptions> = {}
): string {
  const html = buildTmDocumentHtml(docType, data, {
    ...options,
    editablePreview: false,
  });
  return html
    .replace(
      '<html lang="en">',
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="en">'
    )
    .replace(
      '</head>',
      `<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->\n</head>`
    );
}

export function buildTmDownloadFilename(
  docType: TmDocumentType,
  data: TmDocData,
  extension: 'html' | 'doc'
): string {
  const ref = buildTmFooterReference(data, false)
    .replace(/[\\/:*?"<>|]+/g, '')
    .trim()
    .replace(/\s+/g, ' ');
  const suffix =
    docType === 'packet'
      ? 'Office Packet'
      : docType === 'both'
      ? 'TM-1 & TM-48'
      : docType === 'tm1'
      ? 'TM-1'
      : 'TM-48';
  return `${ref || 'Brandex Case'} - ${suffix}.${extension}`;
}

const CLIENT_FIXED_COLUMNS = [
  { key: 'prefix', label: 'Series', width: '6%' },
  { key: 'code', label: 'Code', width: '7%' },
  { key: 'name', label: 'Client Name', width: '14%' },
  { key: 'city', label: 'City', width: '9%' },
  { key: 'father', label: 'Father / Rep (S/O)', width: '13%' },
  { key: 'trading', label: 'Trading As / Business', width: '16%' },
  { key: 'firm', label: 'Law Firm / Consultant', width: '15%' },
  { key: 'phone', label: 'Phone', width: '9%' },
  { key: 'email', label: 'Email', width: '11%' },
] as const;

export function buildClientDirectoryFixedHtml(
  clients: ClientProfile[],
  options: { fontFamily?: FontFamilyId; paperSize?: PaperSizeId; title?: string } = {}
): string {
  const font = FONT_FAMILIES[options.fontFamily || 'cambria-legal'] || FONT_FAMILIES['cambria-legal'];
  const paper = PAPER_SIZES[options.paperSize || 'A4'] || PAPER_SIZES.A4;
  const title = options.title || 'BrandEx Client Directory — Fixed-Column Register';
  const generatedStamp = formatLongLegalDate(new Date().toISOString());

  const colgroupHtml = CLIENT_FIXED_COLUMNS.map(col => `<col style="width: ${col.width};" />`).join('\n      ');
  const headerHtml = CLIENT_FIXED_COLUMNS.map(col => `<th>${escapeHtml(col.label)}</th>`).join('');
  const rowsHtml = clients.length
    ? clients.map((c, idx) => `
      <tr class="${idx % 2 === 0 ? 'row-even' : 'row-odd'}">
        <td class="mono center">${escapeHtml(c.client_prefix || '—')}</td>
        <td class="mono center bold">${escapeHtml(c.client_code ? String(c.client_code).padStart(3, '0') : '—')}</td>
        <td class="bold">${escapeHtml(c.client_name || '—')}</td>
        <td>${escapeHtml(c.city || '—')}</td>
        <td>${escapeHtml(c.father_name ? `S/O: ${c.father_name}` : '—')}</td>
        <td class="bold">${escapeHtml(c.trading_as || '—')}</td>
        <td>${escapeHtml(c.consultant_name || '—')}</td>
        <td class="mono">${escapeHtml(c.phone || '—')}</td>
        <td class="mono">${escapeHtml(c.email || '—')}</td>
      </tr>`).join('\n')
    : `<tr><td colspan="${CLIENT_FIXED_COLUMNS.length}" class="center muted">No client records available.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: ${paper.cssPageSize} landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0c0c0c;
      font-family: ${font.bodyCss};
      font-size: 8.5pt;
      line-height: 1.32;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet { padding: 14px; }
    .sheet-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2.5px solid #0c0c0c;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .sheet-title {
      font-family: ${font.headingCss};
      font-size: 13pt;
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #0b1254;
    }
    .sheet-meta {
      font-size: 7.5pt;
      color: #4b5563;
      text-align: right;
    }
    .client-fixed-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
    }
    .client-fixed-table th {
      background: #0c0c0c;
      color: #faf6ee;
      font-family: ${font.headingCss};
      font-size: 7.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      text-align: left;
      padding: 6px 5px;
      border: 1px solid #0c0c0c;
      overflow-wrap: break-word;
    }
    .client-fixed-table td {
      border: 1px solid #9ca3af;
      padding: 5px;
      vertical-align: top;
      overflow-wrap: anywhere;
      word-break: break-word;
      font-size: 8pt;
    }
    .row-even td { background: #ffffff; }
    .row-odd td { background: #f9fafb; }
    .mono { font-family: "Courier New", Courier, monospace; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .muted { color: #6b7280; padding: 16px; }
  </style>
</head>
<body>
  <div class="sheet">
    <header class="sheet-head">
      <div class="sheet-title">${escapeHtml(title)}</div>
      <div class="sheet-meta">TOTAL PROFILES: ${clients.length} &nbsp;|&nbsp; ${escapeHtml(generatedStamp)}</div>
    </header>
    <table class="client-fixed-table">
      <colgroup>
      ${colgroupHtml}
      </colgroup>
      <thead>
        <tr>${headerHtml}</tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  </div>
</body>
</html>`;
}

export function buildClientDirectoryFixedWordDoc(
  clients: ClientProfile[],
  options: { fontFamily?: FontFamilyId; paperSize?: PaperSizeId; title?: string } = {}
): string {
  return buildClientDirectoryFixedHtml(clients, options)
    .replace(
      '<html lang="en">',
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="en">'
    )
    .replace(
      '</head>',
      '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->\n</head>'
    );
}

