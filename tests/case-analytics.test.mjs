import test from 'node:test';
import assert from 'node:assert/strict';
import {
  monthlyCaseAnalytics,
  workflowPipelineAnalytics,
  clientPortfolioAnalytics,
  legalStageAnalytics,
  consultantAnalytics,
  classAndSeriesAnalytics,
} from '../lib/case-analytics.ts';

test('monthly metrics use actual event dates and Karachi month boundaries', () => {
  const result = monthlyCaseAnalytics([{ createdAt: '2026-10-31T21:00:00Z', dispatchedDate: '2026-11-04', deliveredDate: '2026-11-05' }, { createdAt: '' }, { createdAt: 'invalid' }], new Date('2026-11-24T12:00:00Z'));
  assert.equal(result.buckets.length, 12);
  assert.deepEqual(result.buckets.at(-1), { month: '2026-11', filed: 0, created: 1, dispatched: 1, delivered: 1 });
  assert.equal(result.missingCreatedDates, 2);
});

test('filing counts never substitute E-Stamp, creation or workflow dates', () => {
  const result = monthlyCaseAnalytics([
    { filingDate: '2026-10-10', createdAt: '2026-11-01T12:00:00Z' },
    { filingDate: '2026-11-05' },
    { date: '2026-11-06', issueDate: '2026-11-06', createdAt: '2026-11-06T12:00:00Z' },
    { filingDate: null }
  ], new Date('2026-11-24T12:00:00Z'));
  assert.equal(result.buckets.at(-2).filed, 1);
  assert.equal(result.buckets.at(-1).filed, 1);
  assert.equal(result.buckets.at(-1).created, 2);
  assert.equal(result.missingFilingDates, 2);
});

test('workflowPipelineAnalytics summarizes statuses, TM numbers, proofs, and delivery rate accurately', () => {
  const summary = workflowPipelineAnalytics([
    { status: 'PENDING', tm: '551001' },
    { status: 'IN REVIEW' },
    { status: 'GENERATING APPLICATION' },
    { status: 'APPROVED' },
    { status: 'REJECTED' },
    { status: 'DISPATCHED', dispatchedImage: 'data:image/png;base64,AA' },
    { status: 'DELIVERED', receiptImage: 'data:image/png;base64,BB', tm: '551002' },
    { status: 'DELIVERED' },
  ]);

  assert.equal(summary.total, 8);
  assert.equal(summary.review, 3);
  assert.equal(summary.generating, 1);
  assert.equal(summary.approved, 1);
  assert.equal(summary.rejected, 1);
  assert.equal(summary.dispatched, 1);
  assert.equal(summary.delivered, 2);
  assert.equal(summary.withTm, 2);
  assert.equal(summary.withProof, 2);
  assert.equal(summary.deliveryRate, 25);
  assert.equal(summary.approvalRate, 50);
  assert.equal(summary.activeCount, 5);
  assert.equal(summary.withProofRate, 25);
});

test('clientPortfolioAnalytics links cases by clientId or padded clientCode and ranks top clients', () => {
  const clients = [
    { id: 10, client_code: '005', client_name: 'ACME PHARMA', trading_as: 'ACME LABS' },
    { id: 11, client_code: '012', client_name: 'ZENITH FOODS' },
  ];
  const portfolio = clientPortfolioAnalytics([
    { clientId: 10, clientCode: '005', status: 'DELIVERED' },
    { clientCode: '5', status: 'DISPATCHED' },
    { clientId: 11, clientCode: '012', status: 'PENDING' },
    { appName: 'SOLO BRAND', status: 'APPROVED' },
  ], clients);

  assert.equal(portfolio.topClients[0].clientName, 'ACME PHARMA');
  assert.equal(portfolio.topClients[0].total, 2);
  assert.equal(portfolio.topClients[0].delivered, 1);
  assert.equal(portfolio.topClients[0].dispatched, 1);
  assert.equal(portfolio.savedClientCount, 2);
  assert.equal(portfolio.unassignedCases, 1);
  assert.equal(portfolio.multiIdentityCodes, 0);
});

test('legalStageAnalytics, consultantAnalytics, and classAndSeriesAnalytics group real fields cleanly', () => {
  const sample = [
    { filingProcess: 'APPLICATION FILED', lawFirm: 'BRANDEX LAW ASSOCIATES', classNo: '5', selectionMenu: 'A', status: 'DELIVERED' },
    { filingProcess: 'APPLICATION FILED', conName: 'BRANDEX LAW ASSOCIATES', classNo: 'Class 35', selectionMenu: 'A', status: 'DISPATCHED' },
    { filingProcess: '', lawFirm: 'AZIZ LAW ASSOCIATES', classNo: '5', selectionMenu: 'X', status: 'PENDING' },
  ];

  const stages = legalStageAnalytics(sample);
  assert.equal(stages[0].stage, 'APPLICATION FILED');
  assert.equal(stages[0].count, 2);

  const consultants = consultantAnalytics(sample);
  assert.equal(consultants[0].name, 'BRANDEX LAW ASSOCIATES');
  assert.equal(consultants[0].total, 2);
  assert.equal(consultants[0].delivered, 1);

  const classes = classAndSeriesAnalytics(sample);
  assert.equal(classes.goodsCount, 2);
  assert.equal(classes.servicesCount, 1);
  assert.equal(classes.topClasses[0].classNo, 5);
  assert.equal(classes.topClasses[0].count, 2);
  assert.equal(classes.seriesBreakdown[0].series, 'A');
  assert.equal(classes.seriesBreakdown[0].count, 2);
});
