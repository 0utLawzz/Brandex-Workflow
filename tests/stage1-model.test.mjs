import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPreExportWarnings,
  classifyApplicantType,
  clampTypographyOffsets,
  deriveApplicantWording,
  deriveStageStatusSummary,
  deriveUsageClause,
  estimateClipWarnings,
  TYPOGRAPHY_PRESETS,
} from '../lib/doc-studio/stage1-model.ts';
import {
  buildTmDocumentHtml,
  buildTmDownloadFilename,
  mapRecordToTmDocData,
} from '../lib/doc-studio/templates.ts';
import {
  decodeCaseNotesAndNoImage,
  decodeStage1MetaFromNotes,
  encodeCaseNotesAndNoImage,
} from '../lib/case-fields.ts';

test('applicant wording handles sole proprietor, two partners, multi-partner, and company without literal I/WE', () => {
  // Sole proprietor -> singular
  const sole = deriveApplicantWording({
    appType: 'SOLE PROPRIETOR',
    appName: 'QA APPLICANT ONE',
    appTrade: 'QA SERVICE TRADING',
    address: 'KHANEWAL',
    sigPrefix: 'MR.',
  });
  assert.equal(sole.category, 'sole_proprietor');
  assert.equal(sole.usesPlural, false);
  assert.match(sole.tm1NationalitySegment, /^PAKISTANI NATIONAL$/);
  assert.match(sole.tm48OpeningClause, /^I, QA APPLICANT ONE \(SOLE PROPRIETOR\), PAKISTANI NATIONAL/);
  assert.match(sole.tm48AgentClause, /MY AGENTS.*MY TRADE MARK.*REPRESENT ME/);
  assert.doesNotMatch(sole.tm48OpeningClause, /I\/WE/i);

  // Two partners -> "both are partners"
  const twoPartners = deriveApplicantWording({
    appType: 'PARTNERS',
    appTrade: 'QA PARTNERSHIP',
    address: 'LAHORE',
    partners: [
      { name: 'QA PARTNER ONE', cnic: 'TEST-PARTNER-ID-ONE' },
      { name: 'QA PARTNER TWO', cnic: 'TEST-PARTNER-ID-TWO' },
    ],
  });
  assert.equal(twoPartners.category, 'partnership');
  assert.equal(twoPartners.usesPlural, true);
  assert.match(twoPartners.tm1ProprietorClause, /QA PARTNER ONE AND QA PARTNER TWO, BOTH ARE PARTNERS/);
  assert.match(twoPartners.tm48OpeningClause, /^WE, QA PARTNER ONE AND QA PARTNER TWO, BOTH ARE PARTNERS/);
  assert.match(twoPartners.tm48AgentClause, /OUR AGENTS.*OUR TRADE MARK.*REPRESENT US/);
  assert.doesNotMatch(twoPartners.tm48OpeningClause, /I\/WE/i);

  // Three or more partners -> "all are partners"
  const threePartners = deriveApplicantWording({
    appType: 'PARTNERS',
    appTrade: 'QA MULTI PARTNERSHIP',
    address: 'KARACHI',
    partners: [
      { name: 'QA PARTNER A' },
      { name: 'QA PARTNER B' },
      { name: 'QA PARTNER C' },
    ],
  });
  assert.match(threePartners.tm1ProprietorClause, /QA PARTNER A, QA PARTNER B AND QA PARTNER C, ALL ARE PARTNERS/);
  assert.match(threePartners.tm48OpeningClause, /^WE, QA PARTNER A, QA PARTNER B AND QA PARTNER C, ALL ARE PARTNERS/);

  // Company -> registered legal name + incorporated wording, NO "I/WE", NO "PAKISTANI NATIONAL"
  const company = deriveApplicantWording({
    appType: 'A PAKISTANI COMPANY',
    appName: 'QA FOOD COMPANY (PVT.) LTD.',
    appTrade: 'QA FOOD COMPANY',
    address: 'ISLAMABAD',
    companySignatoryName: 'QA SIGNATORY ONE',
    companySignatoryCapacity: 'DIRECTOR',
  });
  assert.equal(company.category, 'company');
  assert.equal(classifyApplicantType('A PAKISTANI COMPANY'), 'company');
  assert.doesNotMatch(company.tm1ProprietorClause, /PAKISTANI NATIONAL/i);
  assert.doesNotMatch(company.tm48OpeningClause, /PAKISTANI NATIONAL/i);
  assert.doesNotMatch(company.tm48OpeningClause, /I\/WE/i);
  assert.match(company.tm1ProprietorClause, /A COMPANY INCORPORATED UNDER THE LAWS OF PAKISTAN/);
  assert.match(company.tm48SignatoryDetail, /QA SIGNATORY ONE, DIRECTOR/);
  assert.equal(company.warnings.length, 0);

  // Company missing signatory emits warning
  const missingSigCompany = deriveApplicantWording({
    appType: 'COMPANY',
    appName: 'QA TECH COMPANY LTD.',
    appTrade: 'QA TECH COMPANY',
    address: 'MULTAN',
  });
  assert.ok(missingSigCompany.warnings.length >= 2);
});

test('usage clause defaults unconfirmed records to PROPOSED TO BE USED without inventing dates', () => {
  const unconfirmed = deriveUsageClause({ usageMode: 'unconfirmed', year: '2021' });
  assert.equal(unconfirmed.displayText, 'PROPOSED TO BE USED');
  assert.equal(unconfirmed.needsConfirmation, true);
  assert.equal(unconfirmed.legacyDateCandidate, '2021');

  const proposed = deriveUsageClause({ usageMode: 'proposed', year: '1999' });
  assert.equal(proposed.displayText, 'PROPOSED TO BE USED');
  assert.equal(proposed.needsConfirmation, false);

  const used = deriveUsageClause({ usageMode: 'used_since', usedSinceDate: 'JAN 2024' });
  assert.equal(used.displayText, 'BEING USED SINCE JAN 2024');
  assert.equal(used.needsConfirmation, false);
});

test('three-page office packet keeps cover -> TM-1 -> TM-48 order and excludes cover from client review', () => {
  const baseRecord = {
    id: 701,
    clientId: 50,
    date: '2026-12-18',
    folder: 'QA LABS',
    tm: '',
    classNo: '42',
    appName: 'QA TECHNOLOGIES (PVT.) LTD.',
    appTrade: 'QA LABS',
    address: 'BLUE AREA, ISLAMABAD',
    year: '',
    conName: 'BRANDEX LAW ASSOCIATES',
    status: 'IN REVIEW',
    filingProcess: 'PENDING',
    selectionMenu: 'A',
    clientCode: '050',
    caseNo: '001',
    stage1Meta: {
      usageMode: 'proposed',
      companySignatoryName: 'QA SIGNATORY TWO',
      companySignatoryCapacity: 'CHIEF EXECUTIVE',
      revision: 1,
    },
  };

  const docData = mapRecordToTmDocData(baseRecord, { clientName: 'PARENT GROUP HOLDING' });

  // Packet -> 3 pages (A4)
  const packetA4 = buildTmDocumentHtml('packet', docData, { paperSize: 'A4' });
  assert.match(packetA4, /size: A4 portrait;/);
  const coverIdx = packetA4.indexOf('class="doc-page cover-page"');
  const tm1Idx = packetA4.indexOf('class="doc-page tm1-page"');
  const tm48Idx = packetA4.indexOf('class="doc-page tm48-page"');
  assert.ok(coverIdx > -1 && tm1Idx > coverIdx && tm48Idx > tm1Idx, 'Expected Cover -> TM-1 -> TM-48 order');
  assert.match(packetA4, /break-after:\s*auto/);
  assert.match(packetA4, /Times New Roman/);
  assert.doesNotMatch(packetA4, /PAYMENT AMOUNT|LEDGER BALANCE/i);

  // Packet -> Legal
  const packetLegal = buildTmDocumentHtml('packet', docData, { paperSize: 'Legal' });
  assert.match(packetLegal, /size: legal portrait;/);

  // Office Cover / A4 Case Report includes CEO signature block
  assert.match(packetA4, /\/assets\/a4-report-ceo-signature\.png/);
  assert.match(packetA4, /EHTASHAM UD DIN SIDDIQUI/);
  assert.match(packetA4, /Advocate \(IP Attorney\)/);
  assert.match(packetA4, /BRANDEX LAW ASSOCIATES/);
  assert.match(packetA4, /CEO \/ DIRECTOR/);

  // Client Review ("both") -> TM-1 + TM-48 only (NO workflow cover shared automatically)
  const clientReview = buildTmDocumentHtml('both', docData, { paperSize: 'A4' });
  assert.doesNotMatch(clientReview, /class="doc-page cover-page"/);
  assert.doesNotMatch(clientReview, /a4-report-ceo-signature\.png/);
  assert.match(clientReview, /class="doc-page tm1-page"/);
  assert.match(clientReview, /class="doc-page tm48-page"/);

  // Distinct download filenames
  assert.match(buildTmDownloadFilename('packet', docData, 'html'), /Office Packet\.html$/);
  assert.match(buildTmDownloadFilename('both', docData, 'html'), /TM-1 & TM-48\.html$/);

  // Pre-export warning flags client profile != legal applicant and missing signature without blocking draft
  const warnings = buildPreExportWarnings({
    appName: docData.appName,
    clientName: docData.clientName,
    appType: docData.appType,
    companySignatoryName: docData.companySignatoryName,
    companySignatoryCapacity: docData.companySignatoryCapacity,
    usageMode: docData.usageMode,
    hasApplicantSignature: false,
    clipWarnings: [],
  });
  assert.ok(warnings.some(w => /Applicant mismatch check/i.test(w)));
  assert.ok(warnings.some(w => /No applicant\/signatory signature image/i.test(w)));
});

test('two applicants under one client preserve separate legal applicant names and never share signature images', () => {
  const applicantA = mapRecordToTmDocData({
    id: 801,
    clientId: 77,
    date: '2026-12-18',
    folder: 'ALPHA MARK',
    tm: '',
    classNo: '3',
    appName: 'APPLICANT ONE',
    appTrade: 'ALPHA MARK',
    address: 'LAHORE',
    conName: 'BRANDEX LAW ASSOCIATES',
    status: 'IN REVIEW',
    filingProcess: 'PENDING',
    selectionMenu: 'A',
    clientCode: '077',
    caseNo: '001',
  });

  const applicantB = mapRecordToTmDocData({
    id: 802,
    clientId: 77,
    date: '2026-12-18',
    folder: 'BETA MARK',
    tm: '',
    classNo: '5',
    appName: 'APPLICANT TWO',
    appTrade: 'BETA MARK',
    address: 'KARACHI',
    conName: 'BRANDEX LAW ASSOCIATES',
    status: 'IN REVIEW',
    filingProcess: 'PENDING',
    selectionMenu: 'A',
    clientCode: '077',
    caseNo: '002',
  });

  // Never inherit applicantSignatureDataUrl across records
  assert.equal(applicantA.applicantSignatureDataUrl, '');
  assert.equal(applicantB.applicantSignatureDataUrl, '');
  assert.notEqual(applicantA.appName, applicantB.appName);
  assert.equal(applicantA.clientCode, applicantB.clientCode);

  // Signed vs unsigned TM-48 preview
  const fakePng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const signedHtml = buildTmDocumentHtml('tm48', { ...applicantA, applicantSignatureDataUrl: fakePng });
  const unsignedHtml = buildTmDocumentHtml('tm48', applicantA);
  assert.match(signedHtml, /class="tm48-applicant-sig-img"/);
  assert.match(signedHtml, /object-fit:\s*contain/);
  assert.doesNotMatch(unsignedHtml, /class="tm48-applicant-sig-img"/);
});

test('typography clamping, clip warnings, stage status separation, and stage1Meta encoding round-trip', () => {
  assert.ok(TYPOGRAPHY_PRESETS.approved);
  assert.ok(TYPOGRAPHY_PRESETS.compact);
  const clamped = clampTypographyOffsets({
    baseFontPt: 18,
    headingPtOffset: 5,
    bodyPtOffset: -5,
    footerPtOffset: 3,
  });
  assert.deepEqual(clamped, {
    baseFontPt: 11.5,
    headingPtOffset: 1.5,
    bodyPtOffset: -1.5,
    footerPtOffset: 1,
  });

  const clipWarnings = estimateClipWarnings({
    paperSize: 'A4',
    baseFontPt: 11.5,
    headingPtOffset: 1.5,
    bodyPtOffset: 1,
    footerPtOffset: 0.5,
    classDescLength: 900,
    addressLength: 220,
    partnerCount: 4,
    advocatesLength: 400,
  });
  assert.ok(clipWarnings.length >= 3);

  const summary = deriveStageStatusSummary({
    workflowStatus: 'IN REVIEW',
    filingProcess: 'PENDING',
    packetPreparedAt: '2026-12-18T10:00:00.000Z',
    acknowledgmentProofs: [
      {
        fileName: 'ack.pdf',
        fileType: 'application/pdf',
        fileUrl: 'https://example.com/ack.pdf',
        uploadedAt: '2026-12-18T10:05:00.000Z',
        tmNumberConfirmed: false,
      },
    ],
  });
  assert.equal(summary.preparedLabel, 'PACKET PREPARED');
  assert.equal(summary.uploadedLabel, 'UPLOADED (UNVERIFIED)');
  assert.equal(summary.filedLabel, 'PENDING');
  assert.equal(summary.workflowLabel, 'IN REVIEW');

  // Backward-compatible encode/decode inside existing notes column
  const meta = {
    usageMode: 'used_since',
    usedSinceDate: 'MAR 2023',
    partners: [{ name: 'ALI' }, { name: 'ZAIN' }],
    revision: 2,
  };
  const encoded = encodeCaseNotesAndNoImage('Original staff note', 'NEXUS MARK', meta);
  const decodedNotes = decodeCaseNotesAndNoImage(encoded);
  const decodedMeta = decodeStage1MetaFromNotes(encoded);
  assert.equal(decodedNotes.notes, 'Original staff note');
  assert.equal(decodedNotes.noImg, 'NEXUS MARK');
  assert.equal(decodedMeta.usageMode, 'used_since');
  assert.equal(decodedMeta.usedSinceDate, 'MAR 2023');
  assert.equal(decodedMeta.partners?.length, 2);

  // Plain legacy note without delimiter stays untouched with empty meta
  const legacy = decodeCaseNotesAndNoImage('Legacy plain note only');
  assert.equal(legacy.notes, 'Legacy plain note only');
  assert.deepEqual(decodeStage1MetaFromNotes('Legacy plain note only'), {});

  // Inline data: URLs in acknowledgmentProofs must never be truncated inside notes (hydrate from trademark_documents by documentId)
  const hugeDataUrl = `data:application/pdf;base64,${'A'.repeat(4000)}`;
  const proofEncoded = encodeCaseNotesAndNoImage('Case note', 'MARK', {
    acknowledgmentProofs: [
      {
        documentId: 91,
        fileName: 'ipo-ack.pdf',
        fileType: 'application/pdf',
        fileUrl: hugeDataUrl,
        uploadedAt: '2026-12-22T00:00:00.000Z',
        tmNumberConfirmed: false,
      },
      {
        documentId: 92,
        fileName: 'drive-ack.pdf',
        fileType: 'application/pdf',
        fileUrl: 'https://drive.google.com/file/d/abc123/view',
        uploadedAt: '2026-12-22T00:00:00.000Z',
        tmNumberConfirmed: false,
      },
    ],
  });
  const proofDecoded = decodeStage1MetaFromNotes(proofEncoded);
  assert.equal(proofDecoded.acknowledgmentProofs?.[0]?.fileUrl, '');
  assert.equal(proofDecoded.acknowledgmentProofs?.[0]?.documentId, 91);
  assert.equal(proofDecoded.acknowledgmentProofs?.[1]?.fileUrl, 'https://drive.google.com/file/d/abc123/view');
});
