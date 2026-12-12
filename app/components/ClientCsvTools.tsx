'use client';

import React, { useRef, useState } from 'react';
import { Download, Upload, FileSpreadsheet } from 'lucide-react';
import { standaloneDB } from '@/lib/standalone-db';
import { supabaseDB } from '@/lib/supabase-db';

export default function ClientCsvTools() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const download = (content: string, filename: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // Let the browser start reading the Blob before releasing its object URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportClients = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await supabaseDB.getClients();
      if (result.error) throw new Error(String(result.error));
      download(standaloneDB.exportClientsCSV(result.clients), `brandex-clients-${new Date().toISOString().slice(0, 10)}.csv`);
      setMessage(`Exported ${result.clients.length} client profiles.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Client export failed.'); }
    finally { setBusy(false); }
  };

  const importFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(''); setMessage('');
    if (file.size > 8 * 1024 * 1024) {
      setError('CSV must be 8 MiB or smaller.');
      return;
    }
    setBusy(true);
    try {
      const content = await file.text();
      const parsed = standaloneDB.importClientsCSV(content, false);
      if (!parsed.success) throw new Error(parsed.message);
      const count = await supabaseDB.importClients(parsed.clients || []);
      setMessage(`Imported ${count} client profiles.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Client import failed.'); }
    finally { setBusy(false); }
  };

  const downloadTemplate = () => {
    download(standaloneDB.generateSampleClientsCSV(), 'brandex-client-template.csv');
    setMessage('Client CSV template downloaded.'); setError('');
  };

  return (
    <section className="bx-card-sm p-4 sm:p-5">
      <h2 className="bx-display mb-1.5 flex items-center gap-2 text-2xl"><FileSpreadsheet className="h-5 w-5 text-[var(--accent)]" /> Client Import &amp; Export</h2>
      <p className="mb-4 text-xs text-[var(--muted)]">CSV tools are kept here so the Client Profiles page stays focused. Existing client fields remain unchanged.</p>
      <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={importFile} className="hidden" />
      <div className="flex flex-wrap gap-2.5">
        <button type="button" disabled={busy} onClick={downloadTemplate} className="bx-btn bx-btn-secondary px-3 py-2 text-xs"><FileSpreadsheet className="h-4 w-4" /> Template</button>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="bx-btn bx-btn-secondary px-3 py-2 text-xs"><Upload className="h-4 w-4" /> Import CSV</button>
        <button type="button" disabled={busy} onClick={exportClients} className="bx-btn bx-btn-primary px-3 py-2 text-xs"><Download className="h-4 w-4" /> Export CSV</button>
      </div>
      {busy && <p role="status" className="mt-3 text-xs text-[var(--muted)]">Working…</p>}
      {message && <p role="status" className="mt-3 text-xs font-semibold text-[var(--accent4)]">{message}</p>}
      {error && <p role="alert" className="mt-3 text-xs font-semibold text-[var(--danger)]">{error}</p>}
    </section>
  );
}
