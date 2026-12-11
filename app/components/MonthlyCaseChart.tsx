'use client';

import { useMemo, useState } from 'react';
import { monthlyCaseAnalytics } from '@/lib/case-analytics';
import type { RecordItem } from '@/lib/standalone-db';
import { BarChart3, Table2 } from 'lucide-react';

type MetricKey = 'filed' | 'created' | 'dispatched' | 'delivered';

const METRICS: { key: MetricKey; label: string; color: string; bgClass: string }[] = [
  { key: 'filed', label: 'Filed', color: '#7C3AED', bgClass: 'bg-[#7C3AED]' },
  { key: 'created', label: 'Created', color: '#C94A00', bgClass: 'bg-[#C94A00]' },
  { key: 'dispatched', label: 'Dispatched', color: '#0284C7', bgClass: 'bg-[#0284C7]' },
  { key: 'delivered', label: 'Delivered', color: '#0D9970', bgClass: 'bg-[#0D9970]' },
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthLabel(ym: string) {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  return `${SHORT_MONTHS[idx] || m} ${y.slice(-2)}`;
}

export default function MonthlyCaseChart({
  records,
  loading = false,
}: {
  records: RecordItem[];
  loading?: boolean;
}) {
  const { buckets, missingCreatedDates, missingFilingDates } = useMemo(() => monthlyCaseAnalytics(records), [records]);
  const [activeMetric, setActiveMetric] = useState<'all' | MetricKey>('all');
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const visibleMetrics = activeMetric === 'all' ? METRICS : METRICS.filter(m => m.key === activeMetric);

  const totals = useMemo(
    () =>
      buckets.reduce(
        (acc, b) => ({
          filed: acc.filed + b.filed,
          created: acc.created + b.created,
          dispatched: acc.dispatched + b.dispatched,
          delivered: acc.delivered + b.delivered,
        }),
        { filed: 0, created: 0, dispatched: 0, delivered: 0 }
      ),
    [buckets]
  );

  const maximum = Math.max(
    1,
    ...buckets.flatMap(bucket => visibleMetrics.map(m => bucket[m.key]))
  );

  const inspectedBucket =
    buckets.find(b => b.month === hoveredMonth) ||
    [...buckets].reverse().find(b => b.filed + b.created + b.dispatched + b.delivered > 0) ||
    buckets[buckets.length - 1];

  return (
    <section
      aria-label="Monthly case activity"
      className="flex flex-col justify-between rounded-[6px] border-[2.5px] border-[#0C0C0C] bg-[#FAF6EE] p-4 shadow-[4px_4px_0_#0C0C0C]"
    >
      <div>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-['Bebas_Neue'] text-[1.4rem] leading-none tracking-[1px] text-[#0C0C0C]">
              Monthly Case Activity
            </h2>
            <p className="mt-1 text-[11px] normal-case text-[#555]">
              12-month timeline using Filing, Created, Dispatch &amp; Delivery dates (PKT).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveMetric('all')}
              className={`cursor-pointer rounded-[3px] border border-[#0C0C0C] px-2 py-1 font-['DM_Mono',monospace] text-[10px] font-bold transition ${
                activeMetric === 'all' ? 'bg-[#0C0C0C] text-[#FAF6EE]' : 'bg-white text-[#0C0C0C] hover:bg-[#E8DFC7]'
              }`}
            >
              All
            </button>
            {METRICS.map(m => (
              <button
                key={m.key}
                type="button"
                onClick={() => setActiveMetric(current => (current === m.key ? 'all' : m.key))}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[#0C0C0C] px-2 py-1 font-['DM_Mono',monospace] text-[10px] font-bold transition ${
                  activeMetric === m.key ? 'bg-[#0C0C0C] text-[#FAF6EE]' : 'bg-white text-[#0C0C0C] hover:bg-[#E8DFC7]'
                }`}
              >
                <span aria-hidden="true" className={`h-2 w-2 rounded-[1px] ${m.bgClass}`} />
                {m.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setViewMode(mode => (mode === 'chart' ? 'table' : 'chart'))}
              className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[#0C0C0C] bg-[#E8DFC7] px-2 py-1 font-['DM_Mono',monospace] text-[10px] font-bold text-[#0C0C0C] hover:bg-white"
              title={viewMode === 'chart' ? 'Switch to table view' : 'Switch to bar chart'}
            >
              {viewMode === 'chart' ? <Table2 className="h-3 w-3" /> : <BarChart3 className="h-3 w-3" />}
              {viewMode === 'chart' ? 'Table' : 'Chart'}
            </button>
          </div>
        </div>

        {/* 12-month totals strip */}
        <div className="mb-3 grid grid-cols-4 gap-2">
          {METRICS.map(m => (
            <div
              key={m.key}
              className="rounded-[4px] border border-[#0C0C0C]/25 bg-white px-2.5 py-1.5"
            >
              <div className="flex items-center gap-1.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[#555]">
                <span aria-hidden="true" className={`h-2 w-2 rounded-[1px] ${m.bgClass}`} />
                {m.label}
              </div>
              <div className="font-['Bebas_Neue'] text-[1.25rem] leading-tight text-[#0C0C0C] tabular-nums">
                {loading && records.length === 0 ? '—' : totals[m.key]}
              </div>
            </div>
          ))}
        </div>

        {loading && records.length === 0 ? (
          <div className="grid h-44 grid-cols-12 items-end gap-2 rounded-[4px] border border-[#0C0C0C]/20 bg-white p-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex h-full items-end gap-0.5">
                <div className="w-full rounded-t bg-[#E8DFC7]" style={{ height: `${25 + ((i * 19) % 60)}%` }} />
              </div>
            ))}
          </div>
        ) : viewMode === 'chart' ? (
          <div className="rounded-[4px] border border-[#0C0C0C]/25 bg-white p-3">
            {/* Inspected month readout */}
            {inspectedBucket && (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#0C0C0C]/10 pb-2 font-['DM_Mono',monospace] text-[11px] tabular-nums">
                <span className="font-bold text-[#0C0C0C]">
                  {formatMonthLabel(inspectedBucket.month)} ({inspectedBucket.month})
                </span>
                <div className="flex flex-wrap gap-3 text-[10px] font-bold">
                  <span className="text-[#7C3AED]">Filed: {inspectedBucket.filed}</span>
                  <span className="text-[#C94A00]">Created: {inspectedBucket.created}</span>
                  <span className="text-[#0284C7]">Dispatched: {inspectedBucket.dispatched}</span>
                  <span className="text-[#0D9970]">Delivered: {inspectedBucket.delivered}</span>
                </div>
              </div>
            )}

            {/* Grouped Bar Chart */}
            <div className="relative h-44 pt-3">
              {/* Y-axis horizontal reference lines */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-3 bottom-6 flex flex-col justify-between">
                {[maximum, Math.ceil(maximum / 2), 0].map((tick, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <span className="w-6 text-right font-['DM_Mono',monospace] text-[9px] text-[#777] tabular-nums">
                      {tick}
                    </span>
                    <div className="h-px flex-1 border-b border-dashed border-[#0C0C0C]/15" />
                  </div>
                ))}
              </div>

              <div className="relative z-10 flex h-full items-end gap-1 pl-7">
                {buckets.map(bucket => {
                  const isFocused = inspectedBucket?.month === bucket.month;
                  return (
                    <button
                      key={bucket.month}
                      type="button"
                      onMouseEnter={() => setHoveredMonth(bucket.month)}
                      onFocus={() => setHoveredMonth(bucket.month)}
                      onClick={() => setHoveredMonth(bucket.month)}
                      aria-label={`${formatMonthLabel(bucket.month)}: Filed ${bucket.filed}, Created ${bucket.created}, Dispatched ${bucket.dispatched}, Delivered ${bucket.delivered}`}
                      className={`group flex h-full flex-1 cursor-pointer flex-col justify-end rounded-[3px] px-0.5 pt-1 pb-0.5 transition ${
                        isFocused ? 'bg-[#F0E8D0]/80' : 'hover:bg-[#F0E8D0]/45'
                      }`}
                    >
                      <div className="flex flex-1 items-end justify-center gap-[2px] pb-1">
                        {visibleMetrics.map(m => {
                          const val = bucket[m.key];
                          const pct = val > 0 ? Math.max(6, Math.round((val / maximum) * 100)) : 2;
                          return (
                            <span
                              key={m.key}
                              style={{
                                height: `${pct}%`,
                                backgroundColor: val > 0 ? m.color : 'rgba(12,12,12,0.08)',
                              }}
                              className="w-full max-w-[10px] rounded-t-[2px] transition-all duration-200"
                            />
                          );
                        })}
                      </div>
                      <span className="block truncate text-center font-['DM_Mono',monospace] text-[9px] font-bold text-[#444]">
                        {SHORT_MONTHS[Number(bucket.month.slice(5, 7)) - 1]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-h-56 overflow-auto rounded-[4px] border border-[#0C0C0C]/25 bg-white">
            <table className="w-full text-left font-['DM_Mono',monospace] text-xs tabular-nums">
              <thead className="sticky top-0 bg-[#E8DFC7] text-[10px] font-bold">
                <tr>
                  <th className="p-2">Month</th>
                  <th className="p-2">Filed</th>
                  <th className="p-2">Created</th>
                  <th className="p-2">Dispatched</th>
                  <th className="p-2">Delivered</th>
                </tr>
              </thead>
              <tbody>
                {buckets.map(bucket => (
                  <tr key={bucket.month} className="border-t border-[#0C0C0C]/10">
                    <th scope="row" className="p-2 font-bold">
                      {formatMonthLabel(bucket.month)}
                    </th>
                    {METRICS.map(m => (
                      <td key={m.key} className="relative min-w-16 p-2">
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-1 left-0 opacity-20"
                          style={{
                            width: `${(bucket[m.key] / maximum) * 100}%`,
                            backgroundColor: m.color,
                          }}
                        />
                        <span className="relative">{bucket[m.key]}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(missingFilingDates > 0 || missingCreatedDates > 0) && (
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[10px] normal-case text-[#666]">
          {missingFilingDates > 0 && (
            <span>{missingFilingDates} cases have no filing date (excluded from Filed totals).</span>
          )}
          {missingCreatedDates > 0 && (
            <span>{missingCreatedDates} cases have no creation date (excluded from Created totals).</span>
          )}
        </div>
      )}
    </section>
  );
}
