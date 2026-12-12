'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, Table2 } from 'lucide-react';

export default function ErrorBoundary({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Keep technical details in the browser console, not in the user-facing page.
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4 text-[var(--black)]">
      <section className="bx-card w-full max-w-md p-6 text-center sm:p-8">
        <AlertTriangle className="mx-auto mb-3 h-9 w-9 text-[var(--accent)]" />
        <h1 className="bx-display text-3xl">Something went wrong</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">This page could not be loaded. Your saved records have not been changed by this error.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={reset} className="bx-btn bx-btn-dark px-4 py-2 text-xs"><RefreshCw className="h-4 w-4" /> Try again</button>
          <Link href="/records" className="bx-btn bx-btn-primary px-4 py-2 text-xs"><Table2 className="h-4 w-4" /> Open Records</Link>
        </div>
      </section>
    </main>
  );
}
