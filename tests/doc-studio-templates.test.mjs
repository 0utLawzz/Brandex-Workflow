import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCode128BarcodeSvg, buildQrCodeSvg } from '../lib/doc-studio/barcode.ts';
import {
  buildClientDirectoryFixedHtml,
  buildClientDirectoryFixedWordDoc,
  buildTmDocumentHtml,
  buildTmDownloadFilename,
  buildTmFooterReference,
  buildTmWordDoc,
  createBlankTmDocData,
  issuedEStampScope,
  isIssuedEStampHeaderAttached,
  mapRecordToTmDocData,
} from '../lib/doc-studio/templates.ts';
import { FONT_FAMILIES } from '../lib/doc-studio/types.ts';

test('barcode and QR SVG generators output deterministic valid SVGs', () => {
  const barcode = buildCode128BarcodeSvg('PB-ISB-LYS8T34BLNFF8J9RUT');
  assert.match(barcode, /^<svg[^>]+role="img"[^>]*aria-label="E-Stamp Barcode"/);
  assert.match(barcode, /<rect /);
  assert.match(barcode, /<\/svg>$/);

  const qr1 = buildQrCodeSvg('PB-ISB-LYS8T34BLNFF8J9RUT');
  const qr2 = buildQrCodeSvg('PB-ISB-LYS8T34BLNFF8J9RUT');
  assert.equal(qr1, qr2);
  assert.match(qr1, /^<svg[^>]+aria-label="E-Stamp Verification QR Code"/);
  assert.match(qr1, /viewBox="0 0 \d+ \d+"/);
});

test('mapRecordToTmDocData derives GOODS vs SERVICES and consultant defaults', () => {
  const servicesDoc = mapRecordToTmDocData({
    id: 559,
    date: '2026-12-14',
    folder: 'AL KHAIR RISHTA CENTER',
    tm: '',
    classNo: '45',
    appName: 'MUHAMMAD USMAN',
    fatherName: 'NAZAR MUHAMMAD',
    cnic: '36103-8454379-7',
    appTrade: 'AL KHAIR RISHTA CENTER',
    address: 'NEAR POLICE STATION, TEHSIL & ZELA KHANEWAL',
    year: 'JAN 2024',
    conName: 'BRANDEX LAW ASSOCIATES',
    status: 'IN REVIEW',
    filingProcess: 'PENDING',
    selectionMenu: 'A',
    clientCode: '559',
    caseNo: '007',
    serialNo: 'PB-ISB-LYS8T34BLNFF8J9RUT',
  });

  assert.equal(servicesDoc.goodsServices, 'SERVICES');
  assert.equal(servicesDoc.classNo, '45');
  assert.match(servicesDoc.longDate, /MONDAY, 14 DECEMBER 2026/);
  assert.match(servicesDoc.conAddr, /ABDULLAH CENTRE/);
  assert.equal(buildTmFooterReference(servicesDoc, false), '559-007 AL KHAIR RISHTA CENTER C45');
  assert.equal(buildTmFooterReference(servicesDoc, true), 'A-559-007 AL KHAIR RISHTA CENTER C45');

  const goodsDoc = mapRecordToTmDocData({
    id: 12,
    date: '2026-12-14',
    folder: 'HUSNA SOAP',
    tm: '',
    classNo: '3',
    appName: 'ALI',
    appTrade: 'HUSNA TRADERS',
    year: '2025',
    conName: 'BRANDEX LAW ASSOCIATES',
    status: 'IN REVIEW',
    filingProcess: 'PENDING',
    clientCode: '002',
    caseNo: '001',
  });
  assert.equal(goodsDoc.goodsServices, 'GOODS');
  assert.match(goodsDoc.classDesc, /COSMETICS/i);
});

test('buildTmDocumentHtml renders TM-1, TM-48, and Combined Packet safely with paper CSS', () => {
  const docData = mapRecordToTmDocData({
    id: 559,
    date: '2026-12-14',
    folder: 'AL KHAIR <script>alert(1)</script>',
    tm: '',
    classNo: '45',
    appName: 'MUHAMMAD USMAN',
    fatherName: 'NAZAR MUHAMMAD',
    cnic: '36103-8454379-7',
    appTrade: 'AL KHAIR RISHTA CENTER',
    address: 'KHANEWAL',
    year: 'JAN 2024',
    conName: 'BRANDEX LAW ASSOCIATES',
    status: 'IN REVIEW',
    filingProcess: 'PENDING',
    clientCode: '559',
    caseNo: '007',
    serialNo: 'PB-ISB-LYS8T34BLNFF8J9RUT',
  });

  const tm1Html = buildTmDocumentHtml('tm1', docData, { paperSize: 'Legal' });
  assert.match(tm1Html, /size: legal portrait;/);
  assert.match(tm1Html, /class="doc-page tm1-page"/);
  assert.doesNotMatch(tm1Html, /class="doc-page tm48-page"/);
  assert.match(tm1Html, /CLASS-45/);
  assert.match(tm1Html, /FORM TM-1 \+ 7, ADDITIONAL COPIES/);
  assert.match(tm1Html, /WEBSITE: WWW\.IPO\.GOV\.PK/);
  assert.doesNotMatch(tm1Html, /<script>alert\(1\)<\/script>/);
  assert.match(tm1Html, /&lt;SCRIPT&gt;ALERT\(1\)&lt;\/SCRIPT&gt;/);

  const tm48Html = buildTmDocumentHtml('tm48', docData, { paperSize: 'A4' });
  assert.match(tm48Html, /size: A4 portrait;/);
  assert.match(tm48Html, /class="doc-page tm48-page"/);
  assert.match(tm48Html, /E-STAMP/);
  assert.match(tm48Html, /PB-ISB-LYS8T34BLNFF8J9RUT/);
  assert.match(tm48Html, /TRADE MARKS ACT, 2001/);
  assert.match(tm48Html, /FORM \(S\) TM-50/);
  assert.match(tm48Html, /ORIGINAL E-STAMP HEADER REQUIRED/);
  assert.match(tm48Html, /\[TEMP IMAGE\]/);
  assert.match(tm48Html, /BARCODE SLOT/);
  assert.match(tm48Html, /QR SLOT/);
  assert.match(tm48Html, /Oath Comm\. Seal/);
  assert.match(tm48Html, /\[TEMP SIGNATURE\]/);
  assert.doesNotMatch(tm48Html, /aria-label="Stamp Vendor Circular Seal"|aria-label="E-Stamp Verification QR Code"|aria-label="Notary Public Attestation"/);

  const bothHtml = buildTmDocumentHtml('both', docData);
  assert.match(bothHtml, /class="doc-page tm1-page"/);
  assert.match(bothHtml, /class="doc-page tm48-page"/);
});

test('buildTmWordDoc and buildTmDownloadFilename produce Word-ready non-editable output', () => {
  const docData = mapRecordToTmDocData({
    id: 1,
    date: '2026-12-14',
    folder: 'AL KHAIR RISHTA CENTER',
    tm: '',
    classNo: '45',
    appName: 'MUHAMMAD USMAN',
    appTrade: 'AL KHAIR RISHTA CENTER',
    year: '2024',
    conName: 'BRANDEX LAW ASSOCIATES',
    status: 'IN REVIEW',
    filingProcess: 'PENDING',
    selectionMenu: 'A',
    clientCode: '559',
    caseNo: '007',
  });

  const word = buildTmWordDoc('both', docData);
  assert.match(word, /urn:schemas-microsoft-com:office:word/);
  assert.doesNotMatch(word, /contenteditable="true"/);

  assert.equal(buildTmDownloadFilename('tm1', docData, 'doc'), '559-007 AL KHAIR RISHTA CENTER C45 - TM-1.doc');
  assert.equal(buildTmDownloadFilename('tm48', docData, 'doc'), '559-007 AL KHAIR RISHTA CENTER C45 - TM-48.doc');
  const file = buildTmDownloadFilename('both', docData, 'html');
  assert.equal(file, '559-007 AL KHAIR RISHTA CENTER C45 - TM-1 & TM-48.html');
});

test('Doc Studio exposes expanded fonts and fixed-column client directory exports', () => {
  assert.ok(Object.keys(FONT_FAMILIES).length >= 9);
  for (const id of ['garamond-classic', 'palatino-legal', 'calibri-clean', 'verdana-official', 'courier-mono']) {
    assert.ok(FONT_FAMILIES[id], `Expected font ${id}`);
  }

  const fixedHtml = buildClientDirectoryFixedHtml([
    {
      id: 1,
      client_prefix: 'A',
      client_code: '010',
      client_name: 'ASHAR',
      city: 'KARACHI',
      father_name: 'MUHAMMAD ALI',
      trading_as: 'WEAVE',
      consultant_name: 'BRANDEX LAW ASSOCIATES',
      phone: '',
      email: 'abc@gmail.com',
    },
    {
      id: 2,
      client_prefix: 'A',
      client_code: '010',
      client_name: 'MUHAMMAD KAMRAN',
      city: 'KARACHI',
      father_name: 'MUHAMMAD USMAN',
      trading_as: 'BATTERO FAST CHARGE',
      consultant_name: 'BRANDEX LAW ASSOCIATES',
    },
  ], { fontFamily: 'garamond-classic', paperSize: 'Legal' });

  assert.match(fixedHtml, /table-layout:\s*fixed/);
  assert.match(fixedHtml, /<colgroup>/);
  assert.match(fixedHtml, /size:\s*legal landscape;/);
  assert.match(fixedHtml, /Garamond/);
  assert.match(fixedHtml, /BATTERO FAST CHARGE/);

  const fixedWord = buildClientDirectoryFixedWordDoc([], { fontFamily: 'calibri-clean' });
  assert.match(fixedWord, /urn:schemas-microsoft-com:office:word/);
  assert.match(fixedWord, /table-layout:\s*fixed/);
});


test('issued E-Stamp header is a case-specific source image, never fabricated or reused', () => {
  assert.equal(createBlankTmDocData().serialNo, '');
  const data = {...createBlankTmDocData(), recordId: 81001, revision: 1, appName: 'SYNTHETIC QA APPLICANT', serialNo: 'TEST-REFERENCE-001'};
  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
  const header = {scope: issuedEStampScope(data), dataUrl, fileName:'synthetic.png'};
  const scoped = {...data, issuedEStampHeader:header};
  assert.ok(isIssuedEStampHeaderAttached(scoped));
  for (const variant of [{recordId:81002},{revision:2},{serialNo:'OTHER'},{appName:'OTHER'},{address:'OTHER'},{cnic:'OTHER'},{caseNo:'999'}]) {
    const changed = {...scoped,...variant}; assert.equal(isIssuedEStampHeaderAttached(changed),false);
    assert.match(buildTmDocumentHtml('tm48',changed),/ORIGINAL E-STAMP HEADER REQUIRED/);
    assert.doesNotMatch(buildTmDocumentHtml('tm48',changed),/src="data:image\/png;base64/);
  }
  const html = buildTmDocumentHtml('tm48',scoped,{showVendorStamps:true,showNotaryStamp:true});
  assert.match(html, /class="issued-estamp-header"/);
  assert.ok(html.includes(dataUrl));
  assert.doesNotMatch(html, /aria-label="Stamp Vendor Circular Seal"|aria-label="E-Stamp Verification QR Code"|aria-label="Notary Public Attestation"/);
  assert.ok(buildTmWordDoc('tm48',scoped).includes(dataUrl));
  assert.ok(!buildTmDocumentHtml('tm1',scoped).includes(dataUrl));
  assert.equal(isIssuedEStampHeaderAttached({...scoped,issuedEStampHeader:{...header,dataUrl:'data:image/svg+xml;base64,PHN2Zz4='}}),false);
});

test('TM-48 draft restores applicant, relationship, trading and address without simulated stamp', () => {
  const data = {...createBlankTmDocData(), recordId:999, appName:'SYNTHETIC APPLICANT',
    appType:'SOLE PROPRIETOR', fatherName:'SYNTHETIC PARENT', appTrade:'EXAMPLE TRADING',
    address:'EXAMPLE ADDRESS', cnic:'TEST-ID', classNo:'3', folder:'EXAMPLE MARK'};
  const html = buildTmDocumentHtml('tm48', data);
  assert.match(html, /SYNTHETIC APPLICANT \[TEST-ID\]/);
  assert.match(html, /S\/O:<\/span><b>SYNTHETIC PARENT/);
  assert.match(html, /Trading as:<\/span><b>EXAMPLE TRADING/);
  assert.match(html, /Address:<\/span><b>EXAMPLE ADDRESS/);
  assert.match(html, /INTERNAL CASE DETAILS \(NOT AN E-STAMP\)/);
  assert.doesNotMatch(html, /aria-label="E-Stamp Verification QR Code"|aria-label="Stamp Vendor Circular Seal"|aria-label="Notary Public Attestation"/);
  assert.doesNotMatch(html, /<div class="tm48-notary-draft-box">/);
});

test('classic TM-48 layout restores signature before the registrar footer without simulated stamps', () => {
  const data = {...createBlankTmDocData(), appName: 'SYNTHETIC APPLICANT', folder: 'SYNTHETIC MARK'};
  const html = buildTmDocumentHtml('tm48',data);
  const date = html.indexOf('class="tm48-date-row"');
  const signature = html.indexOf('class="tm48-signature-block"');
  const footer = html.indexOf('class="tm48-footer"');
  assert.ok(date > 0 && signature > date && footer > signature);
  assert.doesNotMatch(html,/aria-label="Stamp Vendor Circular Seal"|aria-label="Notary Public Attestation"|aria-label="E-Stamp Verification QR Code"/);
});
