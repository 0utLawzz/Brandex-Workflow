'use client';

import React, { useState, useEffect } from 'react';
import { DEFAULT_BRAND, validateSharedSettings } from '@/lib/shared-settings';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Menu, X, Table2, FilePlus2, Users, Settings, Home, LogOut, Printer } from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/clients', label: 'Clients', icon: Users },
  { href: '/records', label: 'Cases', icon: Table2 },
  { href: '/trademark-application', label: 'Create Case', icon: FilePlus2 },
  { href: '/doc-studio', label: 'Doc Studio', icon: Printer }
];

export default function Navbar() {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [brand, setBrand] = useState(DEFAULT_BRAND);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/settings', { cache: 'no-store', signal: controller.signal }).then(async response => { if (response.ok) setBrand(validateSharedSettings(await response.json())); }).catch(() => { /* Default branding remains visible if shared settings cannot load. */ });
    const update = (event: Event) => { try { setBrand(validateSharedSettings((event as CustomEvent).detail)); } catch { /* Reject malformed update events. */ } };
    window.addEventListener('brandex-brand-updated', update);
    return () => { controller.abort(); window.removeEventListener('brandex-brand-updated', update); };
  }, []);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } catch {
      // Redirect to the login page even if the network request fails.
    } finally {
      window.location.assign('/login');
    }
  };

  const navLinkClass = (href: string) =>
    `bx-label flex items-center gap-2 rounded-[4px] border px-3 py-2 text-xs transition sm:px-3.5 ${(href === '/' ? pathname === '/' : pathname === href) ? 'border-[var(--panel)]/40 bg-[var(--accent)] text-white shadow-[2px_2px_0_#000]' : 'border-transparent text-[var(--panel)]/80 hover:border-white/25 hover:bg-white/10 hover:text-white'}`;

  return (
    <><nav className="bx-nav">
      <div className="mx-auto flex min-h-[58px] w-full max-w-[1500px] items-center justify-between gap-3 px-3 sm:px-5">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 text-inherit no-underline" aria-label="Brandex Home">
          <Image src={brand.logo_url || '/assets/aistudio/ChatGPT_Image_Nov_8__2026__10_03_54_PM_067fea60.png'} alt={brand.display_name} unoptimized width={40} height={40} className="h-9 w-9 rounded-[4px] border-2 border-[var(--accent)] bg-[var(--panel)] object-contain p-0.5" />
          <span className="max-w-48 truncate text-[var(--panel)]" title={brand.display_name}>
            <span className="bx-display block truncate text-xl tracking-[2px] sm:text-2xl">{brand.display_name}</span>
            {brand.tagline && <span className="hidden truncate font-['DM_Mono',monospace] text-[10px] tracking-[0.5px] text-[var(--brand-gold)] sm:block">{brand.tagline}</span>}
          </span>
        </Link>
        <div className="hidden min-w-0 flex-1 items-center justify-center gap-1 md:flex">
          {NAV_ITEMS.map(item => { const Icon = item.icon; return <Link key={item.href} href={item.href} className={navLinkClass(item.href)}><Icon className="h-3.5 w-3.5" />{item.label}</Link>; })}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/settings" aria-label="Settings" title="Settings" className={`rounded-[4px] border border-white/30 p-2 text-[var(--panel)] transition hover:bg-white/10 ${pathname === '/settings' ? 'border-[var(--panel)]/40 bg-[var(--accent)] text-white' : ''}`}><Settings className="h-4 w-4" /></Link>
          <button type="button" onClick={handleLogout} className="bx-label inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-[var(--danger)] px-2.5 py-2 text-[11px] text-[var(--panel)] transition hover:bg-[var(--danger)]/20" title="Sign out"><LogOut className="h-4 w-4 text-[var(--danger)]" /><span className="hidden sm:inline">Exit</span></button>
          <button type="button" onClick={() => setMobileMenuOpen(open => !open)} className="inline-flex cursor-pointer rounded-[4px] border border-white/30 p-2 text-[var(--panel)] md:hidden" aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={mobileMenuOpen}>{mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      {mobileMenuOpen && <div className="grid grid-cols-2 gap-1.5 border-t-2 border-[var(--accent)] bg-[var(--bg2)] p-2.5 md:hidden">{NAV_ITEMS.map(item => { const Icon = item.icon; return <Link key={item.href} href={item.href} onClick={() => setMobileMenuOpen(false)} className={navLinkClass(item.href)}><Icon className="h-4 w-4" />{item.label}</Link>; })}</div>}
    </nav>
    <nav aria-label="Breadcrumb" className="mx-auto w-full max-w-[1500px] px-4 pt-3 font-['DM_Mono',monospace] text-xs text-[var(--muted)] sm:px-6">
      <ol className="flex items-center gap-2">
        <li>{pathname === '/' ? <span aria-current="page" className="font-bold text-[var(--black)]">Home</span> : <Link href="/" className="text-[var(--accent4)] underline underline-offset-2 hover:text-[var(--accent)]">Home</Link>}</li>
        {pathname !== '/' && <><li aria-hidden="true">/</li><li aria-current="page" className="font-bold text-[var(--black)]">{pathname === '/settings' ? 'Settings' : NAV_ITEMS.find(item => item.href === pathname)?.label || 'Workspace'}</li></>}
      </ol>
    </nav></>
  );
}
