import type {
  AcknowledgmentProofRecord,
  ExaminationNotice,
  ExaminationReply,
  PartnerEntry,
  TypographyPresetId,
  UsageMode,
} from './stage1-model.ts';

export type TmDocumentType = 'tm1' | 'tm48' | 'both' | 'packet';

export type PaperSizeId = 'A4' | 'Legal' | 'IndianLegal' | 'Letter';

export type FontFamilyId =
  | 'cambria-legal'
  | 'times-serif'
  | 'garamond-classic'
  | 'palatino-legal'
  | 'space-grotesk'
  | 'arial-sans'
  | 'calibri-clean'
  | 'verdana-official'
  | 'courier-mono';

export interface PaperDimensions {
  id: PaperSizeId;
  label: string;
  widthCss: string;
  heightCss: string;
  widthPx: number;
  heightPx: number;
  cssPageSize: string;
}

export const PAPER_SIZES: Record<PaperSizeId, PaperDimensions> = {
  A4: {
    id: 'A4',
    label: 'A4 (210 × 297 mm)',
    widthCss: '210mm',
    heightCss: '297mm',
    widthPx: 794,
    heightPx: 1123,
    cssPageSize: 'A4',
  },
  Legal: {
    id: 'Legal',
    label: 'US Legal (8.5 × 14 in)',
    widthCss: '8.5in',
    heightCss: '14in',
    widthPx: 816,
    heightPx: 1344,
    cssPageSize: 'legal',
  },
  IndianLegal: {
    id: 'IndianLegal',
    label: 'Foolscap / Legal (8.5 × 13.5 in)',
    widthCss: '8.5in',
    heightCss: '13.5in',
    widthPx: 816,
    heightPx: 1296,
    cssPageSize: '8.5in 13.5in',
  },
  Letter: {
    id: 'Letter',
    label: 'US Letter (8.5 × 11 in)',
    widthCss: '8.5in',
    heightCss: '11in',
    widthPx: 816,
    heightPx: 1056,
    cssPageSize: 'letter',
  },
};

export const FONT_FAMILIES: Record<FontFamilyId, { label: string; bodyCss: string; headingCss: string }> = {
  'cambria-legal': {
    label: 'Legal Serif (Cambria / Georgia)',
    bodyCss: 'Georgia, Cambria, "Times New Roman", Times, serif',
    headingCss: '"Trebuchet MS", "Segoe UI", Arial, sans-serif',
  },
  'times-serif': {
    label: 'Classic Times New Roman',
    bodyCss: '"Times New Roman", Times, Georgia, serif',
    headingCss: '"Times New Roman", Times, serif',
  },
  'garamond-classic': {
    label: 'Garamond Court Serif',
    bodyCss: 'Garamond, "EB Garamond", "Book Antiqua", Georgia, serif',
    headingCss: 'Garamond, "EB Garamond", Georgia, serif',
  },
  'palatino-legal': {
    label: 'Palatino / Book Antiqua',
    bodyCss: '"Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif',
    headingCss: '"Palatino Linotype", "Book Antiqua", Palatino, serif',
  },
  'space-grotesk': {
    label: 'Modern BrandEx Sans',
    bodyCss: '"Space Grotesk", "Segoe UI", Arial, sans-serif',
    headingCss: '"Space Grotesk", "Segoe UI", Arial, sans-serif',
  },
  'arial-sans': {
    label: 'Clean Official Sans (Arial)',
    bodyCss: 'Arial, Helvetica, sans-serif',
    headingCss: 'Arial, Helvetica, sans-serif',
  },
  'calibri-clean': {
    label: 'Calibri / Segoe Registry Sans',
    bodyCss: 'Calibri, Carlito, "Segoe UI", Arial, sans-serif',
    headingCss: 'Calibri, Carlito, "Segoe UI", Arial, sans-serif',
  },
  'verdana-official': {
    label: 'Verdana High-Clarity Sans',
    bodyCss: 'Verdana, Geneva, Tahoma, sans-serif',
    headingCss: 'Verdana, Geneva, Tahoma, sans-serif',
  },
  'courier-mono': {
    label: 'Gazette Typewriter Mono (Courier)',
    bodyCss: '"Courier New", Courier, "DM Mono", monospace',
    headingCss: '"Courier New", Courier, monospace',
  },
};

export type EStampImageSlot = 'image1' | 'image2' | 'qr';
export interface EStampSourceImage { scope: string; dataUrl: string; fileName: string }

export interface TmDocData {
  recordId?: number;
  selectionMenu: string;
  clientCode: string;
  caseNo: string;
  folder: string;
  tm: string;
  classNo: string;
  goodsServices: 'GOODS' | 'SERVICES';
  classDesc: string;
  appType: string;
  appName: string;
  fatherName: string;
  cnic: string;
  appTrade: string;
  address: string;
  year: string;
  usageMode?: UsageMode;
  usedSinceDate?: string;
  partners?: PartnerEntry[];
  companySignatoryName?: string;
  companySignatoryCapacity?: string;
  conName: string;
  conAddr: string;
  serialNo: string;
  issueDate: string;
  expiryDate: string;
  longDate: string;
  imgSrc: string;
  noImg: string;
  // Session-only original issued header; never inherited or stored in case records.
  issuedEStampHeader?: EStampSourceImage;
  // Original case-specific source fragments, session only; not an issued header.
  issuedEStampSlots?: Partial<Record<EStampImageSlot, EStampSourceImage>>;
  // Optional case/revision-scoped private applicant signature (TM-48 only; separate from advocate signature)
  applicantSignatureDataUrl?: string;
  applicantSignatureName?: string;
  // Read-only context for CMS workflow cover & stage-aware checks
  clientName?: string;
  workflowStatus?: string;
  filingProcess?: string;
  filingDate?: string;
  trackingId?: string;
  dispatchedDate?: string;
  deliveredDate?: string;
  caseNotes?: string;
  revision?: number;
  packetPreparedAt?: string;
  examinationNotice?: ExaminationNotice;
  examinationReply?: ExaminationReply;
  acknowledgmentProofs?: AcknowledgmentProofRecord[];
  // TM-1 specific configurable fields
  seriesCount: string;
  domainType: string;
  colorClaimed: string;
  tm1RegistrarLines: string;
  signatoryName: string;
  signatoryTitle: string;
  signatoryEmail: string;
  // TM-48 specific configurable fields
  tm48Heading: 'FROM TM-48' | 'FORM TM-48';
  stampType: string;
  stampAmount: string;
  stampDesc: string;
  amountWords: string;
  vendorInfo: string;
  vendorNameShort: string;
  vendorLicenseNo: string;
  vendorLocationShort: string;
  advocatesList: string;
  sigPrefix: string;
  tm48RegistrarCity: string;
}

export interface TmRenderOptions {
  paperSize: PaperSizeId;
  fontFamily: FontFamilyId;
  baseFontPt: number;
  typographyPreset: TypographyPresetId;
  headingPtOffset: number;
  bodyPtOffset: number;
  footerPtOffset: number;
  showSignatureGraphic: boolean;
  showVendorStamps: boolean;
  showNotaryStamp: boolean;
  showBlueUnderlines: boolean;
  editablePreview: boolean;
  footerIncludeSeries: boolean;
}

export const DEFAULT_ADVOCATES_LIST =
  'MUMTAZ ALI GHURI (ADVOCATE HIGH COURT) AZIZ-UR-REHMAN (ADVOCATE HIGH COURT) MR. USMAN (ADVOCATE HIGH COURT) MR. IRFAN (ADVOCATE HIGH COURT) MR. UMAIR (ADVOCATE HIGH COURT) MR. SHOAIB (ADVOCATE HIGH COURT) MR RASHID JAVED (ADVOCATE) MR. EHTASHAM UD DIN SIDDIQUI ADVOCATES';

export const DEFAULT_RENDER_OPTIONS: TmRenderOptions = {
  paperSize: 'A4',
  fontFamily: 'cambria-legal',
  baseFontPt: 10,
  typographyPreset: 'approved',
  headingPtOffset: 0,
  bodyPtOffset: 0,
  footerPtOffset: 0,
  showSignatureGraphic: true,
  showVendorStamps: false,
  showNotaryStamp: false,
  showBlueUnderlines: true,
  editablePreview: true,
  footerIncludeSeries: false,
};
