'use client';

import { useMemo, useState } from 'react';
import { monthlyCaseAnalytics } from '@/lib/case-analytics';
import type { RecordItem } from '@/lib/standalone-db';
import { BarChart3, Table2 } from 'lucide-react';

type MetricKey = 'filed' | 'created' | 'dispatched' | 'delivered';

const METRICS: { key: MetricKey; label: string; color: string; bgClass: string; textClass: string }[] = [
  { key: 'filed', label: 'Filed', color: '#6D28D9', bgClass: 'bg-[var(--filed)]', textClass: 'text-[var(--filed)]' },
  { key: 'created', label: 'Created', color: '#C94A00', bgClass: 'bg-[var(--accent)]', textClass: 'text-[var(--accent)]' },
  { key: 'dispatched', label: 'Dispatched', color: '#0369A1', bgClass: 'bg-[var(--info)]', textClass: 'text-[var(--info)]' },
  { key: 'delivered', label: 'Delivered', color: '#0A6B52', bgClass: 'bg-[var(--accent4)]', textClass: 'text-[var(--accent4)]' },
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

  const completionRate = totals.created > 0 ? Math.round((totals.delivered / totals.created) * 100) : 0;
  const peakBucket = useMemo(
    () =>
      buckets.reduce(
        (best, cur) =>
          cur.created + cur.filed + cur.delivered > best.created + best.filed + best.delivered ? cur : best,
        buckets[0]
      ),
    [buckets]
  );

  return (
    <section
      aria-label="Monthly case activity"
      className="bx-card-sm flex h-full flex-col justify-between p-4"
    >
      <div>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="bx-display text-[1.45rem] text-[var(--black)]">
              Monthly Case Activity
            </h2>
            <p className="mt-1 text-[11px] text-[var(--muted)]">
              12-month timeline using Filing, Created, Dispatch &amp; Delivery dates (PKT).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveMetric('all')}
              className={`cursor-pointer rounded-[4px] border border-[var(--black)] px-2 py-1 font-['DM_Mono',monospace] text-[10px] font-bold uppercase transition ${
                activeMetric === 'all' ? 'bg-[var(--black)] text-[var(--panel)]' : 'bg-white text-[var(--black)] hover:bg-[var(--bg-alt)]'
              }`}
            >
              All
            </button>
            {METRICS.map(m => (
              <button
                key={m.key}
                type="button"
                onClick={() => setActiveMetric(current => (current === m.key ? 'all' : m.key))}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-[var(--black)] px-2 py-1 font-['DM_Mono',monospace] text-[10px] font-bold uppercase transition ${
                  activeMetric === m.key ? 'bg-[var(--black)] text-[var(--panel)]' : 'bg-white text-[var(--black)] hover:bg-[var(--bg-alt)]'
                }`}
              >
                <span aria-hidden="true" className={`h-2 w-2 ${m.bgClass}`} />
                {m.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setViewMode(mode => (mode === 'chart' ? 'table' : 'chart'))}
              className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-[var(--black)] bg-[var(--bg-alt)] px-2 py-1 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--black)] uppercase transition hover:bg-white"
              title={viewMode === 'chart' ? 'Switch to table view' : 'Switch to bar chart'}
            >
              {viewMode === 'chart' ? <Table2 className="h-3 w-3" /> : <BarChart3 className="h-3 w-3" />}
              {viewMode === 'chart' ? 'Table' : 'Chart'}
            </button>
          </div>
        </div>

        {/* 12-month totals strip */}
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {METRICS.map(m => {
            const shareOfCreated =
              m.key !== 'created' && totals.created > 0
                ? `${Math.round((totals[m.key] / totals.created) * 100)}% vs created`
                : `Peak: ${peakBucket ? formatMonthLabel(peakBucket.month) : '—'}`;
            return (
              <div
                key={m.key}
                className="rounded-[4px] border border-[var(--black)]/25 bg-white px-2.5 py-1.5"
              >
                <div className="flex items-center justify-between gap-1 font-['DM_Mono',monospace] text-[10px] font-bold uppercase text-[var(--muted)]">
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={`h-2 w-2 ${m.bgClass}`} />
                    {m.label}
                  </span>
                  {m.key === 'delivered' && totals.created > 0 && (
                    <span className="text-[9px] text-[var(--accent4)]">{completionRate}%</span>
                  )}
                </div>
                <div className="bx-display text-[1.3rem] leading-tight text-[var(--black)] tabular-nums">
                  {loading && records.length === 0 ? '—' : totals[m.key]}
                </div>
                <div className="truncate font-['DM_Mono',monospace] text-[9px] text-[var(--muted)] tabular-nums">
                  {loading && records.length === 0 ? '…' : shareOfCreated}
                </div>
              </div>
            );
          })}
        </div>

        {loading && records.length === 0 ? (
          <div className="grid h-44 grid-cols-12 items-end gap-2 rounded-[4px] border border-[var(--black)]/25 bg-white p-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex h-full items-end gap-0.5">
                <div className="w-full bg-[var(--bg-alt)]" style={{ height: `${25 + ((i * 19) % 60)}%` }} />
              </div>
            ))}
          </div>
        ) : viewMode === 'chart' ? (
          <div className="rounded-[4px] border border-[var(--black)]/25 bg-white p-3">
            {/* Inspected month readout */}
            {inspectedBucket && (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--black)]/15 pb-2 font-['DM_Mono',monospace] text-[11px] tabular-nums">
                <span className="font-bold text-[var(--black)]">
                  {formatMonthLabel(inspectedBucket.month)} ({inspectedBucket.month})
                </span>
                <div className="flex flex-wrap gap-3 text-[10px] font-bold">
                  <span className="text-[var(--filed)]">Filed: {inspectedBucket.filed}</span>
                  <span className="text-[var(--accent)]">Created: {inspectedBucket.created}</span>
                  <span className="text-[var(--info)]">Dispatched: {inspectedBucket.dispatched}</span>
                  <span className="text-[var(--accent4)]">Delivered: {inspectedBucket.delivered}</span>
                </div>
              </div>
            )}

            {/* Grouped Bar Chart */}
            <div className="relative h-44 pt-3">
              {/* Y-axis horizontal reference lines */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-3 bottom-6 flex flex-col justify-between">
                {[maximum, Math.ceil(maximum / 2), 0].map((tick, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <span className="w-6 text-right font-['DM_Mono',monospace] text-[9px] text-[var(--muted)] tabular-nums">
                      {tick}
                    </span>
                    <div className="h-px flex-1 border-b border-dashed border-[var(--black)]/15" />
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
                        isFocused ? 'bg-[var(--bg)]/80' : 'hover:bg-[var(--bg)]/45'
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
                              className="w-full max-w-[10px] transition-all duration-200"
                            />
                          );
                        })}
                      </div>
                      <span className="block truncate text-center font-['DM_Mono',monospace] text-[9px] font-bold text-[var(--muted)]">
                        {SHORT_MONTHS[Number(bucket.month.slice(5, 7)) - 1]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-h-56 overflow-auto rounded-[4px] border border-[var(--black)]/25 bg-white">
            <table className="w-full text-left font-['DM_Mono',monospace] text-xs tabular-nums">
              <thead className="sticky top-0 bg-[var(--bg-alt)] text-[10px] font-bold uppercase">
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
                  <tr key={bucket.month} className="border-t border-[var(--black)]/15">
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
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[var(--muted)]">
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
