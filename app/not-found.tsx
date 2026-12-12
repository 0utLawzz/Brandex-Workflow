import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] p-4 text-center text-[var(--black)]">
      <div className="bx-card w-full max-w-md p-8 shadow-[8px_8px_0_#0C0C0C]">
        <h1 className="bx-display mb-2 text-[3rem]">404 — Page Not Found</h1>
        <p className="mb-6 font-['DM_Mono',monospace] text-[0.85rem] text-[var(--muted)]">The page you are looking for does not exist or has been moved.</p>
        <Link
          href="/records"
          className="bx-btn bx-btn-primary px-6 py-3 text-[0.85rem] no-underline"
        >
          Open Records
        </Link>
      </div>
    </div>
  );
}
