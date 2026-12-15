import React, { Suspense } from 'react';
import TmDocStudio from '@/app/components/TmDocStudio';

export const dynamic = 'force-dynamic';

export default function DocStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--bg)] p-8 font-['DM_Mono',monospace] text-sm text-[var(--muted)]">
          Loading Document Studio…
        </div>
      }
    >
      <TmDocStudio />
    </Suspense>
  );
}
