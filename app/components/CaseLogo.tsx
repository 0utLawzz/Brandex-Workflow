'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import { caseLogoSource, DEFERRED_CASE_IMAGE, safeAssetHref } from '@/lib/asset-url';

export default function CaseLogo({ id, value, name, size = 44 }: { id: number; value?: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [id, value]);
  const source = caseLogoSource(id, value);
  const href = value === DEFERRED_CASE_IMAGE ? source : safeAssetHref(value);
  if (!source || failed) {
    return (
      <span
        className="inline-flex aspect-square shrink-0 items-center justify-center rounded-[4px] border border-dashed border-[var(--black)]/25 bg-[var(--bg-alt)] text-[0.7rem] text-[var(--muted)]"
        style={{ width: size, height: size }}
        aria-label={value ? 'Logo preview unavailable' : 'No image'}
        title={value ? 'Logo preview unavailable; original reference is preserved.' : 'No image'}
      >
        —
      </span>
    );
  }
  return (
    <a
      href={href || undefined}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`View logo for ${name}`}
      className="inline-flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-[4px] border-2 border-[var(--black)] bg-white"
      style={{ width: size, height: size }}
    >
      <Image
        src={source}
        alt={`${name} logo`}
        width={size}
        height={size}
        unoptimized
        onError={() => setFailed(true)}
        className="h-full w-full object-contain p-0.5"
      />
    </a>
  );
}
