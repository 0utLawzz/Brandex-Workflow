'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_BRAND, validateSharedSettings } from '@/lib/shared-settings';
import type { SharedSettings } from '@/lib/shared-settings';

export default function SharedBrandSettings() {
  const [settings, setSettings] = useState<SharedSettings>(DEFAULT_BRAND);
  const [migrationPending, setMigrationPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const load = async () => {
    setBusy(true);
    try {
      const response = await fetch('/api/settings', { cache: 'no-store' }); const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSettings(validateSharedSettings(data));
      const pending = Boolean(data.migrationPending);
      setMigrationPending(pending);
      setMessage(pending ? 'Using default branding until the workspace_settings Supabase migration is applied.' : '');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Settings unavailable.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, []);
  const save = async () => {
    setBusy(true);
    try {
      const response = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(validateSharedSettings(settings)) }); const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const saved = validateSharedSettings(data); setSettings(saved); setMigrationPending(false); setMessage('Shared branding saved for all staff.');
      window.dispatchEvent(new CustomEvent('brandex-brand-updated', { detail: saved }));
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Settings save failed.'); }
    finally { setBusy(false); }
  };
  return <section className="bx-card-sm mb-5 p-4 sm:p-5">
    <h2 className="bx-display mb-3 text-2xl">Shared Branding</h2>
    <div className="grid gap-3 sm:grid-cols-2">{([['display_name', 'Display name'], ['brand_prefix', 'Brand prefix'], ['tagline', 'Tagline'], ['logo_url', 'Logo HTTPS URL']] as const).map(([key, label]) => <label key={key} className="bx-label block text-xs">{label}<input value={settings[key]} onChange={event => setSettings(current => ({ ...current, [key]: event.target.value }))} maxLength={key === 'logo_url' ? 2048 : key === 'tagline' ? 160 : key === 'brand_prefix' ? 12 : 80} className="bx-input mt-1 w-full p-2 font-['Space_Grotesk'] text-sm normal-case" /></label>)}</div>
    <div className="mt-4 flex flex-wrap items-center gap-3"><button type="button" disabled={busy || settings.revision < 1 || migrationPending} onClick={() => void save()} className="bx-btn bx-btn-primary px-4 py-2 text-xs">Save shared branding</button><button type="button" disabled={busy} onClick={() => void load()} className="bx-btn bx-btn-secondary px-3 py-2 text-xs">Reload</button></div>
    {message && <p role="status" className="mt-3 text-xs font-semibold text-[var(--accent4)]">{message}</p>}
  </section>;
}
