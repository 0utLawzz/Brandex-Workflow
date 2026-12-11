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
      className="flex flex-col justify-between rounded-[6px] border-[2.5px] border-[#0C0C0C] bg-[#FAF6EE] p-4 shadow-[4px_4px_0_#0C0C0C]"
    >
      <div>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-['Bebas_Neue'] text-[1.4rem] leading-none tracking-[1px] text-[#0C0C0C]">
              Portfolio Breakdown
            </h2>
            <p className="mt-1 text-[11px] normal-case text-[#555]">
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
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[#0C0C0C] px-2 py-1 font-['DM_Mono',monospace] text-[10px] font-bold transition ${
                    active ? 'bg-[#0C0C0C] text-[#FAF6EE]' : 'bg-white text-[#0C0C0C] hover:bg-[#E8DFC7]'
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
          <div className="space-y-2.5 rounded-[4px] border border-[#0C0C0C]/20 bg-white p-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-1">
                <div className="h-3 w-1/2 rounded bg-[#E8DFC7]" />
                <div className="h-3 w-full rounded bg-[#F0E8D0]" />
              </div>
            ))}
          </div>
        ) : records.length === 0 ? (
          <div className="flex h-48 items-center justify-center rounded-[4px] border border-[#0C0C0C]/20 bg-white p-4 text-center font-['DM_Mono',monospace] text-xs text-[#666]">
            No case data loaded yet.
          </div>
        ) : (
          <div className="rounded-[4px] border border-[#0C0C0C]/25 bg-white p-3">
            {tab === 'clients' && (
              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#0C0C0C]/10 pb-2 font-['DM_Mono',monospace] text-[10px] font-bold text-[#555] tabular-nums">
                  <span>
                    Saved Clients: <strong className="text-[#0C0C0C]">{portfolio.savedClientCount}</strong> · Active Accounts:{' '}
                    <strong className="text-[#0C0C0C]">{portfolio.uniqueClientsInCases}</strong>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-2 w-2 bg-[#0D9970]" />Delivered</span>
                    <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-2 w-2 bg-[#0284C7]" />Dispatched</span>
                    <span className="inline-flex items-center gap-1"><i aria-hidden="true" className="h-2 w-2 bg-[#C94A00]" />Pending/Appr.</span>
                  </span>
                </div>
                <div className="space-y-2">
                  {portfolio.topClients.slice(0, 6).map(client => {
                    const deliveredW = (client.delivered / maxClientTotal) * 100;
                    const dispatchedW = (client.dispatched / maxClientTotal) * 100;
                    const activeCount = client.review + client.approved;
                    const activeW = (activeCount / maxClientTotal) * 100;
                    const filterToken = client.clientCode || client.clientName;

                    return (
                      <button
                        key={client.key}
                        type="button"
                        onClick={() => onFilterByClient(filterToken)}
                        className="block w-full cursor-pointer rounded-[3px] p-1 text-left transition hover:bg-[#FAF6EE]"
                        title={`Filter cases by ${client.clientName}`}
                      >
                        <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate font-bold text-[#0C0C0C]">
                            {client.clientCode ? `[${client.clientCode}] ` : ''}
                            {client.clientName}
                          </span>
                          <span className="shrink-0 font-['DM_Mono',monospace] text-[10px] font-bold text-[#444] tabular-nums">
                            {client.total} ({client.delivered} del)
                          </span>
                        </div>
                        <div className="flex h-2.5 w-full overflow-hidden rounded-[2px] border border-[#0C0C0C]/20 bg-[#F0E8D0]">
                          {deliveredW > 0 && <div className="h-full bg-[#0D9970]" style={{ width: `${deliveredW}%` }} />}
                          {dispatchedW > 0 && <div className="h-full bg-[#0284C7]" style={{ width: `${dispatchedW}%` }} />}
                          {activeW > 0 && <div className="h-full bg-[#C94A00]" style={{ width: `${activeW}%` }} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'stages' && (
              <div className="space-y-2">
                <div className="mb-2 border-b border-[#0C0C0C]/10 pb-1.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[#555]">
                  Legal Case Stage Distribution ({legalStages.length} stages)
                </div>
                {legalStages.slice(0, 7).map(item => (
                  <button
                    key={item.stage}
                    type="button"
                    onClick={() => onFilterByLegalStage(item.stage)}
                    className="block w-full cursor-pointer rounded-[3px] p-1 text-left transition hover:bg-[#FAF6EE]"
                  >
                    <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-bold text-[#0C0C0C]">{item.stage}</span>
                      <span className="shrink-0 font-['DM_Mono',monospace] text-[10px] font-bold text-[#444] tabular-nums">
                        {item.count} ({item.share}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-[2px] border border-[#0C0C0C]/20 bg-[#F0E8D0]">
                      <div
                        className="h-full bg-[#D97706]"
                        style={{ width: `${Math.max(3, (item.count / maxStageCount) * 100)}%` }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}

            {tab === 'consultants' && (
              <div className="space-y-2">
                <div className="mb-2 border-b border-[#0C0C0C]/10 pb-1.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[#555]">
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
                        isSelected ? 'bg-[#FFE066]/40 ring-1 ring-[#0C0C0C]' : 'hover:bg-[#FAF6EE]'
                      }`}
                    >
                      <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-bold text-[#0C0C0C]">
                          {isSelected ? '✓ ' : ''}
                          {firm.name}
                        </span>
                        <span className="shrink-0 font-['DM_Mono',monospace] text-[10px] font-bold text-[#444] tabular-nums">
                          {firm.total} ({firm.delivered} del)
                        </span>
                      </div>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-[2px] border border-[#0C0C0C]/20 bg-[#F0E8D0]">
                        <div className="h-full bg-[#0D9970]" style={{ width: `${(firm.delivered / maxConsultantTotal) * 100}%` }} />
                        <div className="h-full bg-[#0284C7]" style={{ width: `${(firm.dispatched / maxConsultantTotal) * 100}%` }} />
                        <div className="h-full bg-[#C94A00]" style={{ width: `${(firm.active / maxConsultantTotal) * 100}%` }} />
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
                  <div className="mb-1 flex items-center justify-between font-['DM_Mono',monospace] text-[10px] font-bold tabular-nums">
                    <span>Goods (Cl. 1–34): {classSeries.goodsCount} ({goodsPct}%)</span>
                    <span>Services (Cl. 35–45): {classSeries.servicesCount} ({servicesPct}%)</span>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-[2px] border border-[#0C0C0C]">
                    <div className="h-full bg-[#C94A00]" style={{ width: `${goodsPct}%` }} />
                    <div className="h-full bg-[#0284C7]" style={{ width: `${servicesPct}%` }} />
                  </div>
                </div>

                {/* Top Classes */}
                <div>
                  <div className="mb-1.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[#555]">
                    Top Trademark Classes
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {classSeries.topClasses.slice(0, 6).map(item => (
                      <button
                        key={item.classNo}
                        type="button"
                        onClick={() => onFilterByClass(String(item.classNo))}
                        className="cursor-pointer rounded-[3px] border border-[#0C0C0C]/25 bg-[#FAF6EE] p-1.5 text-left hover:border-[#0C0C0C]"
                      >
                        <div className="flex items-center justify-between font-['DM_Mono',monospace] text-[10px] font-bold tabular-nums">
                          <span>Class {item.classNo}</span>
                          <span className="text-[#C94A00]">{item.count}</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full rounded-[1px] bg-[#E8DFC7]">
                          <div
                            className={`h-full rounded-[1px] ${item.type === 'GOODS' ? 'bg-[#C94A00]' : 'bg-[#0284C7]'}`}
                            style={{ width: `${Math.max(8, (item.count / maxClassCount) * 100)}%` }}
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Series Breakdown */}
                <div className="border-t border-[#0C0C0C]/10 pt-2">
                  <div className="mb-1 font-['DM_Mono',monospace] text-[10px] font-bold text-[#555]">
                    Case Series Distribution
                  </div>
                  <div className="flex flex-wrap gap-2 font-['DM_Mono',monospace] text-[11px] font-bold tabular-nums">
                    {classSeries.seriesBreakdown.map(s => (
                      <span
                        key={s.series}
                        className="rounded-[3px] border border-[#0C0C0C]/30 bg-[#FAF6EE] px-2 py-0.5"
                      >
                        {s.series}: <strong className="text-[#C94A00]">{s.count}</strong>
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
        <p className="mt-2.5 text-[10px] normal-case text-[#666]">
          {portfolio.unassignedCases} cases are grouped by applicant name (not yet linked to a saved client code).
        </p>
      )}
    </section>
  );
}
