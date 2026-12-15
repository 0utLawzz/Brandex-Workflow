export type TmDocumentType = 'tm1' | 'tm48' | 'both';

export type PaperSizeId = 'A4' | 'Legal' | 'IndianLegal' | 'Letter';

export type FontFamilyId = 'cambria-legal' | 'times-serif' | 'space-grotesk' | 'arial-sans';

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
};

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
  conName: string;
  conAddr: string;
  serialNo: string;
  issueDate: string;
  expiryDate: string;
  longDate: string;
  imgSrc: string;
  noImg: string;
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
  showSignatureGraphic: true,
  showVendorStamps: true,
  showNotaryStamp: true,
  showBlueUnderlines: true,
  editablePreview: true,
  footerIncludeSeries: false,
};
