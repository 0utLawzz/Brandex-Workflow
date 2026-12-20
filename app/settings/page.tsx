'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/app/components/Navbar';
import Footer from '@/app/components/Footer';
import { Settings, Save, RotateCcw, CheckCircle2, Table2, Users, FilePlus2, ShieldCheck } from 'lucide-react';
import ClientCsvTools from '@/app/components/ClientCsvTools';
import CaseCsvTools from '@/app/components/CaseCsvTools';
import SeriesManagement from '@/app/components/SeriesManagement';
import SharedBrandSettings from '@/app/components/SharedBrandSettings';
import LegacyAppsScriptGenerator from '@/app/components/LegacyAppsScriptGenerator';
import { CASE_MERGE_FIELDS } from '@/lib/merge-contract';
import { DEFAULT_WORKSPACE_PREFERENCES, readWorkspacePreferences, saveWorkspacePreferences } from '@/lib/workspace-preferences';
import type { WorkspacePreferences } from '@/lib/workspace-preferences';

export default function SettingsPage() {
  const [preferences, setPreferences] = useState<WorkspacePreferences>(DEFAULT_WORKSPACE_PREFERENCES);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setPreferences(readWorkspacePreferences()); }, []);

  const update = (changes: Partial<WorkspacePreferences>) => {
    setPreferences(current => ({ ...current, ...changes }));
    setSaved(false);
    setError('');
  };

  const handleSave = () => {
    try {
      saveWorkspacePreferences(preferences);
      setSaved(true);
      setError('');
    } catch {
      setSaved(false);
      setError('Settings could not be saved in this browser. Check browser storage permissions and try again.');
    }
  };

  const handleReset = () => {
    setPreferences(DEFAULT_WORKSPACE_PREFERENCES);
    try {
      saveWorkspacePreferences(DEFAULT_WORKSPACE_PREFERENCES);
      setSaved(true);
      setError('');
    } catch {
      setSaved(false);
      setError('Default settings could not be saved. Please try again.');
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--black)]">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-9">
        <header className="mb-6 flex items-center gap-3">
          <div className="rounded-[6px] border-2 border-[var(--black)] bg-[var(--accent3)] p-3 shadow-[3px_3px_0_#0C0C0C]"><Settings className="h-6 w-6 text-[var(--black)]" /></div>
          <div><h1 className="bx-display text-3xl sm:text-4xl">Workspace Settings</h1><p className="text-sm text-[var(--muted)]">Manage display preferences and review naming rules.</p></div>
        </header>

        {saved && <div role="status" className="bx-alert-success mb-4 flex items-center gap-2 p-3 text-sm font-semibold"><CheckCircle2 className="h-4 w-4 shrink-0" /> Settings saved in this browser.</div>}
        {error && <div role="alert" className="bx-alert-error mb-4 p-3 text-sm font-semibold">{error}</div>}

        <section className="bx-card-sm mb-5 p-4 sm:p-5">
          <h2 className="bx-display mb-3 flex items-center gap-2 text-2xl"><Table2 className="h-5 w-5 text-[var(--accent)]" /> Records Display</h2>
          <label className="flex flex-col gap-2 text-sm font-semibold sm:flex-row sm:items-center sm:justify-between">Rows per page
            <select value={preferences.pageSize} onChange={event => update({ pageSize: Number(event.target.value) as WorkspacePreferences['pageSize'] })} className="bx-input w-full px-3 py-2 text-sm sm:w-44">
              <option value={10}>10 records</option><option value={25}>25 records</option><option value={50}>50 records</option><option value={100}>100 records</option>
            </select>
          </label>
        </section>

        <section className="bx-card-sm mb-5 p-4 sm:p-5">
          <h2 className="bx-display mb-3 text-2xl">Client &amp; Case Naming</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[4px] border border-[var(--black)]/25 bg-white p-3"><span className="bx-label text-[11px] text-[var(--muted)]">Case reference</span><div className="mt-1 font-['DM_Mono',monospace] text-xl font-bold text-[var(--accent)]">N-333-001</div><p className="mt-1 text-xs text-[var(--muted)]">Selected series + client code + case number. Client category prefix stays separate.</p></div>
            <div className="rounded-[4px] border border-[var(--black)]/25 bg-white p-3"><span className="bx-label text-[11px] text-[var(--muted)]">Numbering</span><div className="mt-1 text-base font-bold">Per client + series</div><p className="mt-1 text-xs text-[var(--muted)]">Har client aur series ka apna sequence.</p></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/clients" className="bx-btn bx-btn-secondary px-3 py-2 text-xs no-underline"><Users className="h-4 w-4" /> Manage client prefixes</Link>
            <Link href="/trademark-application" className="bx-btn bx-btn-secondary px-3 py-2 text-xs no-underline"><FilePlus2 className="h-4 w-4" /> Create case</Link>
          </div>
        </section>

        <SharedBrandSettings />
        <section className="bx-card-sm mb-5 p-4 sm:p-5">
          <h2 className="bx-display mb-3 text-2xl">Personal Feedback</h2>
          <label className="mb-2 flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={preferences.enableSounds} onChange={event => update({ enableSounds: event.target.checked })} />Enable completion/error sounds</label>
          <label className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={preferences.enableNotifications} onChange={event => update({ enableNotifications: event.target.checked })} />Enable browser notifications</label>
          <button type="button" onClick={async () => { if (!('Notification' in window)) { setError('Browser notifications are unavailable.'); return; } const permission = await Notification.requestPermission(); if (permission !== 'granted') setError('Notifications were not enabled by your browser. In-app messages remain available.'); }} className="mt-2 cursor-pointer text-xs font-bold text-[var(--accent4)] underline">Request browser notification permission</button>
          <p className="mt-2 text-xs text-[var(--muted)]">Use Save settings below to keep these choices in this browser.</p>
        </section>
        <details className="bx-card-sm mb-5 p-4 sm:p-5">
          <summary className="bx-display cursor-pointer text-2xl">Mail Merge &amp; API Field Map</summary>
          <p className="my-3 text-xs text-[var(--muted)]">Permanent text tags use double braces. {'{{IMAGE}}'} inserts the logo; URL tags insert text only. YEAR means Using Since; DATE is document generation date.</p>
          <div className="overflow-x-auto border-2 border-[var(--black)] bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead><tr className="bg-[var(--black)] text-[var(--panel)] font-['DM_Mono',monospace] uppercase"><th className="p-2">Tag</th><th className="p-2">API field</th><th className="p-2">Case field</th><th className="p-2">Storage</th></tr></thead>
              <tbody>{CASE_MERGE_FIELDS.map((field, idx) => <tr key={field.tag} className={`border-t border-[var(--black)]/15 ${idx % 2 === 1 ? 'bg-[var(--bg-alt-subtle)]' : 'bg-white'}`}><td className="p-2 font-['DM_Mono',monospace] font-bold text-[var(--accent)]">{'{{' + field.tag + '}}'}</td><td className="p-2 font-['DM_Mono',monospace]">{field.api}</td><td className="p-2">{field.record}</td><td className="p-2">{field.storage}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
        <LegacyAppsScriptGenerator />
        <SeriesManagement />

        <ClientCsvTools />
        <div className="mt-5"><CaseCsvTools /></div>

        <section className="my-6 rounded-[6px] border-2 border-[var(--black)] bg-[var(--bg-alt)] p-4">
          <div className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent4)]" /><div><strong className="text-sm">Access &amp; data protection</strong><p className="mt-1 text-xs text-[var(--muted)]">Login credentials are managed by secure deployment settings. They are intentionally not editable or stored on this page.</p></div></div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={handleReset} className="bx-btn bx-btn-secondary px-4 py-2.5 text-xs"><RotateCcw className="h-4 w-4" /> Reset defaults</button>
          <button type="button" onClick={handleSave} className="bx-btn bx-btn-primary px-5 py-2.5 text-xs"><Save className="h-4 w-4" /> Save settings</button>
        </div>
      </main>
      <Footer />
    </div>
  );
}
