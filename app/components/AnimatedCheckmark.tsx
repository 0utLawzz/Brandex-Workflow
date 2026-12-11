'use client';

import React from 'react';

export type CheckmarkTone = 'delivered' | 'dispatched' | 'approved' | 'rejected' | 'default';

const TONE_STYLES: Record<CheckmarkTone, { bg: string; border: string; ring: string; stroke: string }> = {
  delivered: {
    bg: 'bg-[#0D9970]',
    border: 'border-[#0C0C0C]',
    ring: 'border-[#0D9970]',
    stroke: '#FFFFFF',
  },
  dispatched: {
    bg: 'bg-[#0284C7]',
    border: 'border-[#0C0C0C]',
    ring: 'border-[#0284C7]',
    stroke: '#FFFFFF',
  },
  approved: {
    bg: 'bg-[#15803D]',
    border: 'border-[#0C0C0C]',
    ring: 'border-[#15803D]',
    stroke: '#FFFFFF',
  },
  rejected: {
    bg: 'bg-[#DC2626]',
    border: 'border-[#0C0C0C]',
    ring: 'border-[#DC2626]',
    stroke: '#FFFFFF',
  },
  default: {
    bg: 'bg-[#0C0C0C]',
    border: 'border-[#0C0C0C]',
    ring: 'border-[#0C0C0C]',
    stroke: '#FAF6EE',
  },
};

export function AnimatedCheckmark({
  size = 18,
  tone = 'delivered',
  animate = true,
  isReject = false,
  className = '',
  label,
}: {
  size?: number;
  tone?: CheckmarkTone;
  animate?: boolean;
  isReject?: boolean;
  className?: string;
  label?: string;
}) {
  const palette = TONE_STYLES[tone] || TONE_STYLES.default;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full border ${palette.bg} ${palette.border} ${
        animate ? 'animate-brandex-check-pop' : ''
      } ${className}`}
      style={{ width: size, height: size }}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {animate && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-full border-2 ${palette.ring} animate-brandex-check-ring`}
        />
      )}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-[66%] w-[66%]"
        aria-hidden="true"
      >
        {isReject ? (
          <path
            d="M7 7L17 17M17 7L7 17"
            stroke={palette.stroke}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={animate ? 'animate-brandex-check-draw' : ''}
          />
        ) : (
          <path
            d="M5 12.5L9.8 17.2L19 7.5"
            stroke={palette.stroke}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={animate ? 'animate-brandex-check-draw' : ''}
          />
        )}
      </svg>
    </span>
  );
}

const STAGE_STEPS = [
  { key: 'REVIEW', label: 'Review' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'DISPATCHED', label: 'Dispatched' },
  { key: 'DELIVERED', label: 'Delivered' },
] as const;

export function resolveWorkflowStepIndex(status?: string): { index: number; rejected: boolean } {
  const s = String(status || '').toUpperCase();
  if (s.includes('DELIVERED')) return { index: 3, rejected: false };
  if (s.includes('DISPATCHED')) return { index: 2, rejected: false };
  if (s.includes('APPROVED')) return { index: 1, rejected: false };
  if (s.includes('REJECT')) return { index: 1, rejected: true };
  return { index: 0, rejected: false };
}

export function WorkflowStageProgress({
  status,
  targetStage,
  animateKey,
  compact = false,
}: {
  status?: string;
  targetStage?: 'APPROVED' | 'REJECTED' | 'DISPATCHED' | 'DELIVERED';
  animateKey?: number | string;
  compact?: boolean;
}) {
  const resolved = resolveWorkflowStepIndex(status);
  const effectiveIndex = targetStage
    ? targetStage === 'DELIVERED'
      ? 3
      : targetStage === 'DISPATCHED'
      ? 2
      : 1
    : resolved.index;
  const isRejected = targetStage ? targetStage === 'REJECTED' : resolved.rejected;

  if (compact) {
    return (
      <div
        className="mt-1 inline-flex items-center gap-1"
        aria-label={`Workflow progress: ${STAGE_STEPS[effectiveIndex]?.label || 'Review'}${isRejected ? ' (Rejected)' : ''}`}
      >
        {STAGE_STEPS.map((step, idx) => {
          const completed = idx <= effectiveIndex;
          const isCurrentHighlight = Boolean(animateKey) && idx === effectiveIndex;
          const tone: CheckmarkTone =
            idx === 1 && isRejected
              ? 'rejected'
              : idx === 3
              ? 'delivered'
              : idx === 2
              ? 'dispatched'
              : idx === 1
              ? 'approved'
              : 'default';

          return (
            <React.Fragment key={`${step.key}-${isCurrentHighlight ? animateKey : 'static'}`}>
              {idx > 0 && (
                <span
                  aria-hidden="true"
                  className={`h-[2px] w-2.5 transition-colors duration-300 ${
                    idx <= effectiveIndex
                      ? isRejected && idx === 1
                        ? 'bg-[#DC2626]'
                        : 'bg-[#0D9970]'
                      : 'bg-[#0C0C0C]/20'
                  }`}
                />
              )}
              {completed ? (
                <AnimatedCheckmark
                  size={14}
                  tone={tone}
                  isReject={idx === 1 && isRejected}
                  animate={isCurrentHighlight}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full border border-[#0C0C0C]/40 bg-white"
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    );
  }

  return (
    <ol className="grid grid-cols-4 gap-1.5 rounded border-2 border-[#0C0C0C] bg-white p-2.5" aria-label="Workflow stages">
      {STAGE_STEPS.map((step, idx) => {
        const completed = idx <= effectiveIndex;
        const isTarget = Boolean(targetStage) && idx === effectiveIndex;
        const stageLabel = idx === 1 && isRejected ? 'Rejected' : step.label;
        const tone: CheckmarkTone =
          idx === 1 && isRejected
            ? 'rejected'
            : idx === 3
            ? 'delivered'
            : idx === 2
            ? 'dispatched'
            : idx === 1
            ? 'approved'
            : 'default';

        return (
          <li key={`${step.key}-${isTarget ? targetStage : 'base'}`} className="flex flex-col items-center gap-1 text-center">
            <div className="flex w-full items-center justify-center gap-1">
              {completed ? (
                <AnimatedCheckmark
                  size={18}
                  tone={tone}
                  isReject={idx === 1 && isRejected}
                  animate={isTarget || Boolean(animateKey && idx === effectiveIndex)}
                />
              ) : (
                <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full border border-[#0C0C0C]/40 bg-[#FAF6EE] font-['DM_Mono',monospace] text-[9px] font-bold text-[#666]">
                  {idx + 1}
                </span>
              )}
            </div>
            <span
              className={`font-['DM_Mono',monospace] text-[10px] font-bold tracking-tight ${
                completed
                  ? idx === 1 && isRejected
                    ? 'text-[#DC2626]'
                    : 'text-[#0C0C0C]'
                  : 'text-[#888]'
              }`}
            >
              {stageLabel}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
