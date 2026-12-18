'use client';

import { useMemo, useState } from 'react';
import {
  clientPortfolioAnalytics,
  legalStageAnalytics,
  consultantAnalytics,
  classAndSeriesAnalytics,
} from '@/lib/case-analytics';
import type { ClientProfile, RecordItem } from '@/lib/standalone-db';
import { Users, Scale, Building2, Tags } from 'lucide-react';

type AnalyticsTab = 'clients' | 'stages' | 'consultants' | 'classes';

export default function DashboardPortfolioCharts({
  records,
  clients,
  loading = false,
  selectedConsultants,
  onFilterByClient,
  onFilterByLegalStage,
  onToggleConsultant,
  onFilterByClass,
}: {
  records: RecordItem[];
  clients: ClientProfile[];
  loading?: boolean;
  selectedConsultants: string[];
  onFilterByClient: (clientCodeOrName: string) => void;
  onFilterByLegalStage: (stage: string) => void;
  onToggleConsultant: (consultant: string) => void;
  onFilterByClass: (classNo: string) => void;
}) {
  const [tab, setTab] = useState<AnalyticsTab>('clients');

  const portfolio = useMemo(() => clientPortfolioAnalytics(records, clients), [records, clients]);
  const legalStages = useMemo(() => legalStageAnalytics(records), [records]);
  const consultants = useMemo(() => consultantAnalytics(records), [records]);
  const classSeries = useMemo(() => classAndSeriesAnalytics(records), [records]);

  const maxClientTotal = Math.max(1, ...portfolio.topClients.map(c => c.total));
  const maxStageCount = Math.max(1, ...legalStages.map(s => s.count));
  const maxConsultantTotal = Math.max(1, ...consultants.slice(0, 8).map(c => c.total));
  const maxClassCount = Math.max(1, ...classSeries.topClasses.map(c => c.count));
  const classifiedTotal = Math.max(1, classSeries.goodsCount + classSeries.servicesCount);
  const goodsPct = Math.round((classSeries.goodsCount / classifiedTotal) * 100);
  const servicesPct = 100 - goodsPct;

  const tabs: { id: AnalyticsTab; label: string; icon: typeof Users }[] = [
    { id: 'clients', label: 'Clients', icon: Users },
    { id: 'stages', label: 'Legal Stages', icon: Scale },
    { id: 'consultants', label: 'Law Firms', icon: Building2 },
    { id: 'classes', label: 'Classes & Series', icon: Tags },
  ];

  return (
    <section
      aria-label="Portfolio analytics"
      className="bx-card-sm flex h-full flex-col justify-between p-4"
    >
      <div>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="bx-display text-[1.45rem] text-[var(--black)]">
              Portfolio Breakdown
            </h2>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              Click any bar to filter the case table below.
            </p>
          </div>

          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Portfolio chart views">
            {tabs.map(item => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-[var(--black)] px-2 py-1 font-['DM_Mono',monospace] text-[10px] font-bold uppercase transition ${
                    active ? 'bg-[var(--black)] text-[var(--panel)]' : 'bg-white text-[var(--black)] hover:bg-[var(--bg-alt)]'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading && records.length === 0 ? (
          <div className="space-y-2.5 rounded-[4px] border border-[var(--black)]/25 bg-white p-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-1">
                <div className="h-3 w-1/2 bg-[var(--bg-alt)]" />
                <div className="h-3 w-full bg-[var(--bg)]" />
              </div>
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="flex h-48 items-center justify-center rounded-[4px] border border-[var(--black)]/25 bg-white p-4 text-center font-['DM_Mono',monospace] text-xs text-[var(--muted)]">
            No case data loaded yet.
          </div>
        ) : (
          <div className="rounded-[4px] border border-[var(--black)]/25 bg-white p-3">
            {tab === 'clients' && (
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--black)]/15 pb-2 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--muted)] tabular-nums">
                  <span>
                    Profiles: <strong className="text-[var(--black)]">{portfolio.savedClientCount}</strong> · Active:{' '}
                    <strong className="text-[var(--black)]">{portfolio.uniqueClientsInCases}</strong>
                    {portfolio.multiIdentityCodes > 0 && (
                      <> · Shared Codes: <strong className="text-[var(--accent)]">{portfolio.multiIdentityCodes}</strong></>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-2 w-2 bg-[var(--accent4)]" />Delivered</span>
                    <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-2 w-2 bg-[var(--info)]" />Dispatched</span>
                    <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-2 w-2 bg-[var(--accent)]" />Pending/Appr.</span>
                  </span>
                </div>
                <div className="space-y-2">
                  {portfolio.topClients.slice(0, 6).map(client => {
                    const deliveredW = (client.delivered / maxClientTotal) * 100;
                    const dispatchedW = (client.dispatched / maxClientTotal) * 100;
                    const activeCount = client.review + client.approved;
                    const activeW = (activeCount / maxClientTotal) * 100;
                    const filterToken = client.clientName || client.clientCode;

                    return (
                      <button
                        key={client.key}
                        type="button"
                        onClick={() => onFilterByClient(filterToken)}
                        className="block w-full cursor-pointer rounded-[3px] p-1 text-left transition hover:bg-[var(--panel)]"
                        title={`Filter cases by ${client.clientName}${client.tradingAs ? ` (${client.tradingAs})` : ''}`}
                      >
                        <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate font-bold text-[var(--black)]">
                            {client.clientCode ? `[${client.clientCode}] ` : ''}
                            {client.clientName}
                            {client.tradingAs ? <span className="font-normal text-[var(--muted)]"> · {client.tradingAs}</span> : ''}
                          </span>
                          <span className="shrink-0 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--muted)] tabular-nums">
                            {client.total} ({client.delivered} del)
                          </span>
                        </div>
                        <div className="flex h-2.5 w-full overflow-hidden border border-[var(--black)]/25 bg-[var(--bg)]">
                          {deliveredW > 0 && <div className="h-full bg-[var(--accent4)]" style={{ width: `${deliveredW}%` }} />}
                          {dispatchedW > 0 && <div className="h-full bg-[var(--info)]" style={{ width: `${dispatchedW}%` }} />}
                          {activeW > 0 && <div className="h-full bg-[var(--accent)]" style={{ width: `${activeW}%` }} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'stages' && (
              <div className="space-y-2">
                <div className="mb-2 border-b border-[var(--black)]/15 pb-1.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--muted)]">
                  Legal Case Stage Distribution ({legalStages.length} stages)
                </div>
                {legalStages.slice(0, 7).map(item => (
                  <button
                    key={item.stage}
                    type="button"
                    onClick={() => onFilterByLegalStage(item.stage)}
                    className="block w-full cursor-pointer rounded-[3px] p-1 text-left transition hover:bg-[var(--panel)]"
                  >
                    <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-bold text-[var(--black)]">{item.stage}</span>
                      <span className="shrink-0 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--muted)] tabular-nums">
                        {item.count} ({item.share}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden border border-[var(--black)]/25 bg-[var(--bg)]">
                      <div
                        className="h-full border-r border-[var(--black)] bg-[var(--accent3)]"
                        style={{ width: `${Math.max(3, (item.count / maxStageCount) * 100)}%` }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}

            {tab === 'consultants' && (
              <div className="space-y-2">
                <div className="mb-2 border-b border-[var(--black)]/15 pb-1.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--muted)]">
                  Law Firms &amp; Consultants ({consultants.length} total)
                </div>
                {consultants.slice(0, 6).map(firm => {
                  const isSelected = selectedConsultants.some(c => c.toUpperCase() === firm.name);
                  return (
                    <button
                      key={firm.name}
                      type="button"
                      onClick={() => onToggleConsultant(firm.name)}
                      className={`block w-full cursor-pointer rounded-[3px] p-1 text-left transition ${
                        isSelected ? 'bg-[var(--accent3-soft)] ring-1 ring-[var(--black)]' : 'hover:bg-[var(--panel)]'
                      }`}
                    >
                      <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-bold text-[var(--black)]">
                          {isSelected ? '✓ ' : ''}
                          {firm.name}
                        </span>
                        <span className="shrink-0 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--muted)] tabular-nums">
                          {firm.total} ({firm.delivered} del)
                        </span>
                      </div>
                      <div className="flex h-2.5 w-full overflow-hidden border border-[var(--black)]/25 bg-[var(--bg)]">
                        <div className="h-full bg-[var(--accent4)]" style={{ width: `${(firm.delivered / maxConsultantTotal) * 100}%` }} />
                        <div className="h-full bg-[var(--info)]" style={{ width: `${(firm.dispatched / maxConsultantTotal) * 100}%` }} />
                        <div className="h-full bg-[var(--accent)]" style={{ width: `${(firm.active / maxConsultantTotal) * 100}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {tab === 'classes' && (
              <div className="space-y-3">
                {/* Goods vs Services split */}
                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-1 font-['DM_Mono',monospace] text-[10px] font-bold tabular-nums">
                    <span>Goods (Cl. 1–34): {classSeries.goodsCount} ({goodsPct}%)</span>
                    <span>Services (Cl. 35–45): {classSeries.servicesCount} ({servicesPct}%)</span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden border border-[var(--black)]">
                    <div className="h-full bg-[var(--accent)]" style={{ width: `${goodsPct}%` }} />
                    <div className="h-full bg-[var(--info)]" style={{ width: `${servicesPct}%` }} />
                  </div>
                </div>

                {/* Top Classes */}
                <div>
                  <div className="mb-1.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--muted)]">
                    Top Trademark Classes
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {classSeries.topClasses.slice(0, 6).map(item => (
                      <button
                        key={item.classNo}
                        type="button"
                        onClick={() => onFilterByClass(String(item.classNo))}
                        className="cursor-pointer rounded-[3px] border border-[var(--black)]/30 bg-[var(--panel)] p-1.5 text-left transition hover:border-[var(--black)]"
                      >
                        <div className="flex items-center justify-between font-['DM_Mono',monospace] text-[10px] font-bold tabular-nums">
                          <span>Class {item.classNo}</span>
                          <span className="text-[var(--accent)]">{item.count}</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full bg-[var(--bg-alt)]">
                          <div
                            className={`h-full ${item.type === 'GOODS' ? 'bg-[var(--accent)]' : 'bg-[var(--info)]'}`}
                            style={{ width: `${Math.max(8, (item.count / maxClassCount) * 100)}%` }}
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Series Breakdown */}
                <div className="border-t border-[var(--black)]/15 pt-2">
                  <div className="mb-1 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--muted)]">
                    Case Series Distribution
                  </div>
                  <div className="flex flex-wrap gap-2 font-['DM_Mono',monospace] text-[11px] font-bold tabular-nums">
                    {classSeries.seriesBreakdown.map(s => (
                      <span
                        key={s.series}
                        className="rounded-[3px] border border-[var(--black)]/35 bg-[var(--panel)] px-2 py-0.5"
                      >
                        {s.series}: <strong className="text-[var(--accent)]">{s.count}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {portfolio.unassignedCases > 0 && tab === 'clients' && (
        <p className="mt-2.5 text-[10px] text-[var(--muted)]">
          {portfolio.unassignedCases} cases are grouped by applicant name (not yet linked to a saved client code).
        </p>
      )}
    </section>
  );
}
