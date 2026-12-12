'use client';

import React from 'react';
import './globals.css';
import { RefreshCw } from 'lucide-react';

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" className="theme-neobrutalism">
      <body className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4 text-[var(--black)]">
        <main className="bx-card w-full max-w-md p-6 text-center sm:p-8">
          <h1 className="bx-display text-3xl text-[var(--accent)]">Brandex needs to reload</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">A temporary application error occurred. Please reload and try again.</p>
          <button type="button" onClick={reset} className="bx-btn bx-btn-dark mt-5 px-4 py-2 text-xs"><RefreshCw className="h-4 w-4" /> Reload application</button>
        </main>
      </body>
    </html>
  );
}
