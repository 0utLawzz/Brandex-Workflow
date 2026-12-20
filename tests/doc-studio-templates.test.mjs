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
  assert.match(tm48Html, /نوٹ یہ ٹرانزیکشن/);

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
