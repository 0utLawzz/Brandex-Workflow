import { toDateInputValue } from './case-reference.ts';

type AnalyticsCase = {
  id?: number;
  clientId?: number | null;
  clientCode?: string;
  appName?: string;
  appTrade?: string;
  classNo?: string;
  selectionMenu?: string;
  status?: string;
  filingProcess?: string;
  lawFirm?: string;
  conName?: string;
  tm?: string;
  dispatchedImage?: string;
  receiptImage?: string;
  createdAt?: string;
  filingDate?: string | null;
  dispatchedDate?: string;
  deliveredDate?: string;
};

type AnalyticsClient = {
  id: number;
  client_code: string;
  client_name: string;
  trading_as?: string;
  consultant_name?: string;
};

function monthOf(value: string | undefined): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit' }).formatToParts(date);
    return `${parts.find(part => part.type === 'year')?.value}-${parts.find(part => part.type === 'month')?.value}`;
  }
  return toDateInputValue(value).slice(0, 7);
}

export function monthlyCaseAnalytics(records: AnalyticsCase[], now = new Date()) {
  const current = monthOf(now.toISOString());
  const [year, month] = current.split('-').map(Number);
  const buckets = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 12 + index, 1));
    return { month: date.toISOString().slice(0, 7), filed: 0, created: 0, dispatched: 0, delivered: 0 };
  });
  const byMonth = new Map(buckets.map(bucket => [bucket.month, bucket]));
  let missingCreatedDates = 0;
  let missingFilingDates = 0;
  for (const record of records) {
    const created = monthOf(record.createdAt);
    if (!created) missingCreatedDates++;
    const filed = monthOf(record.filingDate || undefined);
    if (!filed) missingFilingDates++;
    for (const [key, value] of [['filed', filed], ['created', created], ['dispatched', monthOf(record.dispatchedDate)], ['delivered', monthOf(record.deliveredDate)]] as const) {
      const bucket = byMonth.get(value);
      if (bucket) bucket[key]++;
    }
  }
  return { buckets, missingCreatedDates, missingFilingDates };
}

export interface WorkflowPipelineSummary {
  total: number;
  review: number;
  approved: number;
  rejected: number;
  dispatched: number;
  delivered: number;
  generating: number;
  withTm: number;
  withProof: number;
  deliveryRate: number;
  approvalRate: number;
  activeCount: number;
  withProofRate: number;
}

export function workflowPipelineAnalytics(records: AnalyticsCase[]): WorkflowPipelineSummary {
  let review = 0;
  let approved = 0;
  let rejected = 0;
  let dispatched = 0;
  let delivered = 0;
  let generating = 0;
  let withTm = 0;
  let withProof = 0;

  for (const record of records) {
    const status = String(record.status || '').toUpperCase();
    if (status.includes('DELIVERED')) delivered++;
    else if (status.includes('DISPATCHED')) dispatched++;
    else if (status.includes('APPROVED')) approved++;
    else if (status.includes('REJECT')) rejected++;
    else {
      review++;
      if (status.includes('GENERATING')) generating++;
    }

    if (String(record.tm || '').trim()) withTm++;
    if (String(record.dispatchedImage || '').trim() || String(record.receiptImage || '').trim()) withProof++;
  }

  const total = records.length;
  const deliveryRate = total > 0 ? Math.round((delivered / total) * 100) : 0;
  const progressed = approved + dispatched + delivered;
  const approvalRate = total > 0 ? Math.round((progressed / total) * 100) : 0;
  const activeCount = review + approved + dispatched;
  const withProofRate = total > 0 ? Math.round((withProof / total) * 100) : 0;
  return { total, review, approved, rejected, dispatched, delivered, generating, withTm, withProof, deliveryRate, approvalRate, activeCount, withProofRate };
}

export interface ClientPortfolioItem {
  key: string;
  clientId: number | null;
  clientCode: string;
  clientName: string;
  tradingAs: string;
  total: number;
  review: number;
  approved: number;
  rejected: number;
  dispatched: number;
  delivered: number;
}

function normalizeClientCode(code?: string): string {
  const trimmed = String(code || '').trim();
  if (!trimmed) return '';
  return /^\d+$/.test(trimmed) ? trimmed.padStart(3, '0') : trimmed.toUpperCase();
}

export function clientPortfolioAnalytics(records: AnalyticsCase[], clients: AnalyticsClient[] = []) {
  const byClientId = new Map<number, AnalyticsClient>();
  const byClientCode = new Map<string, AnalyticsClient>();

  for (const client of clients) {
    byClientId.set(client.id, client);
    const code = normalizeClientCode(client.client_code);
    if (code && !byClientCode.has(code)) byClientCode.set(code, client);
  }

  const groups = new Map<string, ClientPortfolioItem>();
  let unassignedCases = 0;

  for (const record of records) {
    const matchedById = record.clientId ? byClientId.get(record.clientId) : undefined;
    const normalizedCode = normalizeClientCode(record.clientCode);
    const matchedClient = matchedById || (normalizedCode ? byClientCode.get(normalizedCode) : undefined);

    const applicantFallback = String(record.appName || '').trim().toUpperCase();
    let key: string;
    let clientId: number | null = null;
    let clientCode = normalizedCode;
    let clientName = '';
    let tradingAs = String(record.appTrade || '').trim();

    if (matchedClient) {
      key = `client:${matchedClient.id}`;
      clientId = matchedClient.id;
      clientCode = normalizeClientCode(matchedClient.client_code);
      clientName = matchedClient.client_name || applicantFallback || `Client #${clientCode}`;
      tradingAs = matchedClient.trading_as || tradingAs;
    } else if (normalizedCode) {
      key = `code:${normalizedCode}`;
      clientName = applicantFallback || `Client #${normalizedCode}`;
    } else if (applicantFallback) {
      key = `app:${applicantFallback}`;
      clientName = applicantFallback;
      unassignedCases++;
    } else {
      key = 'unassigned';
      clientName = 'UNASSIGNED / LEGACY';
      unassignedCases++;
    }

    let item = groups.get(key);
    if (!item) {
      item = {
        key,
        clientId,
        clientCode,
        clientName,
        tradingAs,
        total: 0,
        review: 0,
        approved: 0,
        rejected: 0,
        dispatched: 0,
        delivered: 0,
      };
      groups.set(key, item);
    }

    item.total++;
    const status = String(record.status || '').toUpperCase();
    if (status.includes('DELIVERED')) item.delivered++;
    else if (status.includes('DISPATCHED')) item.dispatched++;
    else if (status.includes('APPROVED')) item.approved++;
    else if (status.includes('REJECT')) item.rejected++;
    else item.review++;
  }

  const codeCounts = new Map<string, number>();
  for (const client of clients) {
    const code = normalizeClientCode(client.client_code);
    if (code) codeCounts.set(code, (codeCounts.get(code) || 0) + 1);
  }
  const multiIdentityCodes = Array.from(codeCounts.values()).filter(count => count > 1).length;

  const sorted = Array.from(groups.values()).sort((a, b) => b.total - a.total || a.clientName.localeCompare(b.clientName));
  return {
    items: sorted,
    topClients: sorted.slice(0, 8),
    uniqueClientsInCases: sorted.filter(item => item.key !== 'unassigned').length,
    savedClientCount: clients.length,
    unassignedCases,
    multiIdentityCodes,
  };
}

export interface LegalStageBreakdownItem {
  stage: string;
  count: number;
  share: number;
}

export function legalStageAnalytics(records: AnalyticsCase[]): LegalStageBreakdownItem[] {
  const counts = new Map<string, number>();
  for (const record of records) {
    const stage = String(record.filingProcess || '').trim().toUpperCase() || 'PENDING';
    counts.set(stage, (counts.get(stage) || 0) + 1);
  }
  const total = Math.max(1, records.length);
  return Array.from(counts.entries())
    .map(([stage, count]) => ({ stage, count, share: Math.round((count / total) * 100) }))
    .sort((a, b) => b.count - a.count || a.stage.localeCompare(b.stage));
}

export interface ConsultantBreakdownItem {
  name: string;
  total: number;
  delivered: number;
  dispatched: number;
  active: number;
}

export function consultantAnalytics(records: AnalyticsCase[]): ConsultantBreakdownItem[] {
  const groups = new Map<string, ConsultantBreakdownItem>();
  for (const record of records) {
    const name = String(record.lawFirm || record.conName || '').trim().toUpperCase() || 'UNSPECIFIED FIRM';
    let item = groups.get(name);
    if (!item) {
      item = { name, total: 0, delivered: 0, dispatched: 0, active: 0 };
      groups.set(name, item);
    }
    item.total++;
    const status = String(record.status || '').toUpperCase();
    if (status.includes('DELIVERED')) item.delivered++;
    else if (status.includes('DISPATCHED')) item.dispatched++;
    else if (!status.includes('REJECT')) item.active++;
  }
  return Array.from(groups.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export function classAndSeriesAnalytics(records: AnalyticsCase[]) {
  let goodsCount = 0;
  let servicesCount = 0;
  let unspecifiedClassCount = 0;
  const classCounts = new Map<number, number>();
  const seriesCounts = new Map<string, number>();

  for (const record of records) {
    const classDigits = String(record.classNo || '').replace(/\D/g, '');
    const classNumber = classDigits ? parseInt(classDigits, 10) : NaN;
    if (Number.isFinite(classNumber) && classNumber >= 1 && classNumber <= 45) {
      classCounts.set(classNumber, (classCounts.get(classNumber) || 0) + 1);
      if (classNumber <= 34) goodsCount++;
      else servicesCount++;
    } else {
      unspecifiedClassCount++;
    }

    const series = String(record.selectionMenu || '').trim().toUpperCase() || 'UNSET';
    seriesCounts.set(series, (seriesCounts.get(series) || 0) + 1);
  }

  const topClasses = Array.from(classCounts.entries())
    .map(([classNo, count]) => ({
      classNo,
      count,
      type: (classNo <= 34 ? 'GOODS' : 'SERVICES') as 'GOODS' | 'SERVICES',
    }))
    .sort((a, b) => b.count - a.count || a.classNo - b.classNo)
    .slice(0, 8);

  const seriesBreakdown = Array.from(seriesCounts.entries())
    .map(([series, count]) => ({ series, count }))
    .sort((a, b) => b.count - a.count || a.series.localeCompare(b.series));

  return {
    goodsCount,
    servicesCount,
    unspecifiedClassCount,
    topClasses,
    seriesBreakdown,
  };
}
