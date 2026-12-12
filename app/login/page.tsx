'use client';

import React, { useState, Suspense } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Lock, User, ShieldCheck, ArrowRight, AlertCircle } from 'lucide-react';

function LoginForm() {
  const searchParams = useSearchParams();
  const from = searchParams.get('from') || '/records';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [cookieBlocked, setCookieBlocked] = useState(false);

  const safeTarget = from.startsWith('/') && !from.startsWith('//') ? from : '/records';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setErrorMsg('Please enter both username and password.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setCookieBlocked(false);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = await res.json();

      if (res.ok && data.ok) {
        const checkRes = await fetch('/api/auth/login', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        const checkData = await checkRes.json().catch(() => null);
        if (checkData?.authenticated) {
          window.location.assign(safeTarget);
          return;
        }
        setCookieBlocked(true);
        setErrorMsg('Login succeeded, but your browser blocked the session cookie inside this embedded preview.');
      } else {
        setErrorMsg(data.error || 'Invalid credentials. Please verify your username and password.');
      }
    } catch {
      setErrorMsg('Login request failed. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bx-card w-full max-w-[440px] p-6 shadow-[8px_8px_0_#0C0C0C] sm:p-8">
      {/* Header */}
      <div className="mb-6 flex flex-col items-center text-center">
        <Image
          src="/assets/aistudio/ChatGPT_Image_Nov_8__2026__10_03_54_PM_067fea60.png"
          alt="Brandex Logo"
          width={64}
          height={64}
          className="mb-3 rounded-[6px] border-2 border-[var(--accent)] bg-white object-contain p-1 shadow-[3px_3px_0_#0C0C0C]"
          referrerPolicy="no-referrer"
        />
        <h1 className="bx-display text-[2.2rem] tracking-[1.5px]">
          BRANDEX LAW ASSOCIATES
        </h1>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="bx-badge bg-[var(--black)] px-2 py-0.5 text-[0.7rem] text-[var(--panel)]">
            <ShieldCheck className="h-3 w-3 text-[var(--accent2)]" /> SECURE PORTAL
          </span>
          <span className="bx-label text-[0.7rem] text-[var(--muted)]">
            STAFF ACCESS
          </span>
        </div>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div className="bx-alert-error mb-4 flex flex-col gap-2 p-3 text-[0.8rem] font-bold">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {cookieBlocked && (
            <a
              href={`/login?from=${encodeURIComponent(safeTarget)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="bx-btn bx-btn-dark px-3 py-2 text-[0.75rem]"
            >
              <span>Open Portal in New Tab</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Login Form */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 font-['Space_Grotesk']">
        <div>
          <label className="bx-label mb-1 block text-[0.78rem]">
            USERNAME:
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              required
              autoComplete="username"
              className="bx-input w-full py-2.5 pr-3 pl-9 font-['Space_Grotesk'] text-[0.9rem]"
            />
          </div>
        </div>

        <div>
          <label className="bx-label mb-1 block text-[0.78rem]">
            PASSWORD:
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
              autoComplete="current-password"
              className="bx-input w-full py-2.5 pr-3 pl-9 font-['Space_Grotesk'] text-[0.9rem]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="bx-btn bx-btn-primary mt-2 w-full px-4 py-3 text-[0.88rem]"
        >
          {loading ? (
            'Verifying...'
          ) : (
            <>
              <span>Sign In to Brandex CMS</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-6 border-t-2 border-[var(--black)]/15 pt-4 text-center">
        <p className="flex items-center justify-center gap-1.5 font-['DM_Mono',monospace] text-[0.7rem] text-[var(--muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent4)]" /> Protected Staff Session · Encrypted Cookie Auth
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] p-4 text-[var(--black)]">
      <Suspense fallback={<div className="font-['DM_Mono',monospace] text-sm">Loading CMS Login...</div>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
