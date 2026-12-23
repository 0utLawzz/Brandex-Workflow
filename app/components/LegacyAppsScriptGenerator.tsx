'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Archive, Check, Copy, ExternalLink, Printer, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { supabaseDB } from '@/lib/supabase-db';
import type { RecordItem } from '@/lib/standalone-db';
import { isDisplayableCase } from '@/lib/record-visibility';
import { formatCaseReference } from '@/lib/case-reference';
import { requestWithTransfer } from '@/lib/api-request-client';
import { safeAssetHref } from '@/lib/asset-url';
import { deriveUsageClause } from '@/lib/doc-studio/stage1-model';
import { buildTmDocumentHtml, buildTmDownloadFilename, mapRecordToTmDocData } from '@/lib/doc-studio/templates';

export default function LegacyAppsScriptGenerator() {
  const [cases, setCases] = useState<RecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusKind, setStatusKind] = useState<'info' | 'success' | 'error' | ''>('');
  const [lastResult, setLastResult] = useState<{
    folderUrl?: string;
    tm1Url?: string;
    tm48Url?: string;
    serialNo?: string;
    recordId: number;
  } | null>(null);
  const [permissionModalOpen, setPermissionModalOpen] = useState(false);
  const [copiedManifest, setCopiedManifest] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);

  const loadCases = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await supabaseDB.getRecords({ includeImageData: false });
      if (res.error) throw new Error(res.error);
      setCases(res.records.filter(isDisplayableCase));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Saved cases could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCases();
    const requested = new URLSearchParams(window.location.search).get('legacyCaseId');
    if (requested && /^\d+$/.test(requested)) setSelectedId(requested);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      const first = cases.slice(0, 120);
      const target = cases.find(c => String(c.id) === selectedId);
      return target && !first.some(c => c.id === target.id) ? [target, ...first] : first;
    }
    return cases
      .filter(c =>
        [
          formatCaseReference(c.selectionMenu || '', c.clientCode || '', c.caseNo || ''),
          c.folder,
          c.appName,
          c.appTrade,
          c.classNo,
        ].some(v => String(v || '').toLowerCase().includes(q))
      )
      .slice(0, 120);
  }, [cases, search, selectedId]);

  const selectedCase = useMemo(
    () => cases.find(c => String(c.id) === selectedId) || null,
    [cases, selectedId]
  );

  // Backup downloads are independent of Drive routing and Google Docs.
  // They produce unsigned drafts; no case record, folder, or filing changes.
  const handleDownloadDraft = async () => {
    if (!selectedCase || running) return;
    const recordId = selectedCase.id;
    setRunning(true);
    setLastResult(null);
    setStatusKind('info');
    setStatusMsg('Preparing printable drafts from the saved case…');
    try {
      const record = await supabaseDB.getRecord(recordId);
      if (!record || record.id !== recordId) throw new Error('The saved case could not be loaded. Retry after the connection is restored.');
      const data = mapRecordToTmDocData(record);
      const html = buildTmDocumentHtml('both', data, { editablePreview: false });
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = buildTmDownloadFilename('both', data, 'html');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusKind('success');
      setStatusMsg('TM-1 and TM-48 printable drafts downloaded. Open the HTML to print. No Drive or case records were changed.');
    } catch (error) {
      setStatusKind('error');
      setStatusMsg(error instanceof Error ? error.message : 'Draft download failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleRunLegacy = async () => {
    if (!selectedCase || !selectedId || running || loading) return;
    const recordId = Number(selectedId);
    if (!Number.isSafeInteger(recordId) || recordId < 1) {
      setStatusKind('error');
      setStatusMsg('Select a valid saved case before running the legacy Apps Script generator.');
      return;
    }

    setRunning(true);
    setStatusKind('info');
    setStatusMsg('Loading saved case details (reusing existing record — no duplicate case will be created)…');
    setLastResult(null);

    try {
      const fullRecord = (await supabaseDB.getRecord(recordId)) || selectedCase;
      if (!fullRecord || fullRecord.id !== recordId) {
        throw new Error(`Step: Load saved case — Case #${recordId} could not be retrieved.`);
      }

      const usage = deriveUsageClause({
        usageMode: fullRecord.stage1Meta?.usageMode,
        usedSinceDate: fullRecord.stage1Meta?.usedSinceDate,
        year: fullRecord.year,
      });

      const payload: Record<string, unknown> = {
        action: 'generateFromForm',
        recordId: fullRecord.id,
        category: fullRecord.category || 'INITIAL',
        selectionMenu: String(fullRecord.selectionMenu || 'A').trim().toUpperCase(),
        clientCode: String(fullRecord.clientCode || '000').replace(/\D/g, '').padStart(3, '0'),
        caseNo: String(fullRecord.caseNo || '001').replace(/\D/g, '').padStart(3, '0'),
        serialNo: fullRecord.serialNo || '',
        folder: String(fullRecord.folder || '').trim().toUpperCase(),
        tm: String(fullRecord.tm || '').trim().toUpperCase(),
        classNo: String(fullRecord.classNo || '').trim().toUpperCase(),
        classDesc: String(fullRecord.classDesc || '').trim().toUpperCase(),
        appType: String(fullRecord.appType || 'SOLE PROPRIETOR').trim().toUpperCase(),
        appName: String(fullRecord.appName || '').trim().toUpperCase(),
        appSo: String(fullRecord.fatherName || '').trim().toUpperCase(),
        appCnic: String(fullRecord.cnic || '').trim().toUpperCase(),
        issueDate: String(fullRecord.issueDate || fullRecord.date || '').trim().toUpperCase(),
        expiryDate: String(fullRecord.expiryDate || '').trim().toUpperCase(),
        filingDate: String(fullRecord.filingDate || '').trim(),
        appTrade: String(fullRecord.appTrade || '').trim().toUpperCase(),
        appAdd: String(fullRecord.address || '').trim().toUpperCase(),
        year: usage.mode === 'used_since' ? String(fullRecord.stage1Meta?.usedSinceDate || fullRecord.year || '').trim().toUpperCase() : 'PROPOSED TO BE USED',
        conName: String(fullRecord.conName || fullRecord.lawFirm || 'BRANDEX LAW ASSOCIATES').trim().toUpperCase(),
        conAdd: String(fullRecord.conAddr || '').trim().toUpperCase(),
        noImg: String(fullRecord.noImg || fullRecord.folder || '[NO IMAGE PROVIDED]').trim().toUpperCase(),
      };

      if (fullRecord.img?.startsWith('data:image/png;base64,')) {
        payload.imageBase64 = fullRecord.img;
        payload.imageMime = 'image/png';
        payload.imageName = `${payload.folder || 'case'}.png`;
      } else if (fullRecord.img?.startsWith('data:image/jpeg;base64,')) {
        payload.imageBase64 = fullRecord.img;
        payload.imageMime = 'image/jpeg';
        payload.imageName = `${payload.folder || 'case'}.jpg`;
      }

      setStatusMsg('Step: Calling legacy Apps Script endpoint (/api/applications) with saved case ID…');
      const res = await requestWithTransfer('/api/applications', payload);
      const rawText = await res.text();
      let data: Record<string, any> | null = null;
      try {
        data = JSON.parse(rawText);
      } catch {
        // Leave null to report raw status
      }

      if (res.ok && data?.ok === true) {
        setStatusKind('success');
        setStatusMsg(`Legacy Apps Script generated documents for saved case ${formatCaseReference(fullRecord.selectionMenu || '', fullRecord.clientCode || '', fullRecord.caseNo || '')} (#${fullRecord.id}). No duplicate case was created.`);
        setLastResult({
          folderUrl: data.folderUrl,
          tm1Url: data.tm1Url,
          tm48Url: data.tm48Url,
          serialNo: data.serialNo,
          recordId: fullRecord.id,
        });
        return;
      }

      if (data?.code === 'GOOGLE_DOCS_PERMISSION_REQUIRED') {
        setPermissionModalOpen(true);
      }
      const errDetail = String(data?.error || `Apps Script proxy returned HTTP ${res.status}`).replace(/\.+$/, '');
      const diagnostic = typeof data?.diagnostic === 'string' && data.diagnostic ? ` Details: ${data.diagnostic.replace(/\.+$/, '')}` : '';
      setStatusKind('error');
      setStatusMsg(`Step: Legacy Apps Script generation failed — ${errDetail}${diagnostic}. The existing case (#${fullRecord.id}) remains unchanged.`);
    } catch (err) {
      setStatusKind('error');
      setStatusMsg(err instanceof Error ? err.message : 'Legacy generator failed unexpectedly.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <details className="bx-card-sm mb-5 p-4 sm:p-5" id="legacy-generator" open={Boolean(selectedId) || undefined}>
      <summary className="bx-display flex cursor-pointer items-center gap-2 text-2xl">
        <Archive className="h-5 w-5 text-[var(--accent)]" />
        Legacy Generator (Apps Script / Google Docs Fallback)
      </summary>

      <div className="mt-3 space-y-3">
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          Standard case creation uses <strong>HTML Doc Studio</strong> by default and no longer invokes Google Apps Script automatically.
          Use this fallback only when you need legacy Google Docs generation for an <strong>already saved case</strong>. Invoking it here always reuses the saved case ID and preserves any existing Drive Picker destination.
        </p>

        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <input
            type="text"
            aria-label="Filter saved cases for legacy generator"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search saved case reference, mark name, or applicant…"
            className="bx-input p-2 text-xs"
          />
          <button
            type="button"
            onClick={() => void loadCases()}
            disabled={loading}
            className="bx-btn bx-btn-panel px-3 py-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <select
          aria-label="Select saved case for legacy generator"
          value={selectedId}
          onChange={e => {
            setSelectedId(e.target.value);
            setStatusMsg('');
            setStatusKind('');
            setLastResult(null);
          }}
          disabled={loading}
          className="bx-input w-full cursor-pointer p-2.5 font-['DM_Mono',monospace] text-xs"
        >
          <option value="">
            {loading ? 'Loading saved cases…' : loadError ? 'Saved cases unavailable' : `-- Select an existing saved case (${cases.length} available) --`}
          </option>
          {filtered.map(c => {
            const ref = formatCaseReference(c.selectionMenu || '', c.clientCode || '', c.caseNo || '') || `#${c.id}`;
            return (
              <option key={c.id} value={String(c.id)}>
                [{ref}] {c.folder || 'UNTITLED'} — {c.appName || 'NO APPLICANT'} (ID #{c.id})
              </option>
            );
          })}
        </select>

        {loadError && (
          <p role="alert" className="text-xs font-semibold text-[var(--danger)]">{loadError}</p>
        )}

        {selectedCase && (
          <div className="rounded-[4px] border-2 border-[var(--black)] bg-white p-3 font-['DM_Mono',monospace] text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span><strong>Case ID:</strong> #{selectedCase.id} (will be reused — no duplicate)</span>
              <span><strong>Ref:</strong> {formatCaseReference(selectedCase.selectionMenu || '', selectedCase.clientCode || '', selectedCase.caseNo || '')}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[var(--muted)]">
              <span><strong>Legal Applicant:</strong> {selectedCase.appName || '—'}</span>
              <span><strong>Saved Drive Folder:</strong> {selectedCase.generatedDriveFolderId ? selectedCase.generatedDriveFolderId : 'Default / Picker destination'}</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!selectedCase || loading || running}
            onClick={() => void handleRunLegacy()}
            className="bx-btn bx-btn-primary px-4 py-2 text-xs"
          >
            {running ? 'Running Legacy Generator…' : 'Run Legacy Apps Script for Saved Case'}
          </button>
          {selectedId && (
            <>
              <button type="button" disabled={running} onClick={() => void handleDownloadDraft()}
                className="bx-btn bx-btn-teal px-3.5 py-2 text-xs">
                <Printer className="h-3.5 w-3.5" />
                Download printable drafts (no Drive)
              </button>
              <Link
                href={`/doc-studio?caseId=${encodeURIComponent(selectedId)}&doc=packet`}
                className="bx-btn bx-btn-teal px-3.5 py-2 text-xs no-underline"
              >
                <Printer className="h-3.5 w-3.5" />
                Open in Doc Studio
              </Link>
              <Link
                href={`/trademark-application?retryId=${encodeURIComponent(selectedId)}&legacy=1`}
                className="bx-btn bx-btn-panel px-3.5 py-2 text-xs no-underline"
              >
                Open Full Retry Form
              </Link>
            </>
          )}
        </div>

        <div className="rounded-[4px] border border-[var(--border)] bg-[var(--panel)] p-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold">
            <span>Generation progress</span>
            <span className={statusKind === 'error' ? 'text-[var(--danger)]' : 'text-[var(--muted)]'}>
              {running ? 'Working…' : statusKind === 'success' ? 'Completed' : statusKind === 'error' ? 'Stopped — see error below' : 'Ready'}
            </span>
          </div>
          <progress
            aria-label="Legacy document generation progress"
            aria-valuetext={running ? statusMsg || 'Working' : statusKind === 'success' ? 'Completed' : statusKind === 'error' ? 'Stopped with an error' : 'Ready'}
            max={1}
            value={running ? undefined : statusKind === 'success' ? 1 : 0}
            className="block h-2.5 w-full overflow-hidden rounded-full accent-[var(--accent)]"
          />
        </div>

        {statusMsg && (
          <div
            role={statusKind === 'error' ? 'alert' : 'status'}
            className={`rounded-[4px] border-2 p-3 text-xs font-semibold ${
              statusKind === 'success'
                ? 'bx-alert-success'
                : statusKind === 'error'
                ? 'bx-alert-error'
                : 'bx-alert-info'
            }`}
          >
            {statusMsg}
            {lastResult && (
              <div className="mt-2 flex flex-wrap gap-2">
                {lastResult.folderUrl && safeAssetHref(lastResult.folderUrl) && (
                  <a href={safeAssetHref(lastResult.folderUrl)} target="_blank" rel="noopener noreferrer" className="bx-btn bx-btn-panel px-2.5 py-1 text-[11px] no-underline">
                    Drive Folder <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {lastResult.tm1Url && safeAssetHref(lastResult.tm1Url) && (
                  <a href={safeAssetHref(lastResult.tm1Url)} target="_blank" rel="noopener noreferrer" className="bx-btn bx-btn-panel px-2.5 py-1 text-[11px] no-underline">
                    TM-1 Doc <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {lastResult.tm48Url && safeAssetHref(lastResult.tm48Url) && (
                  <a href={safeAssetHref(lastResult.tm48Url)} target="_blank" rel="noopener noreferrer" className="bx-btn bx-btn-panel px-2.5 py-1 text-[11px] no-underline">
                    TM-48 Doc <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {permissionModalOpen && (
        <div className="bx-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="bx-modal max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5 text-[var(--black)]">
            <div className="mb-3 flex items-start justify-between border-b-2 border-[var(--black)] pb-2">
              <div>
                <div className="bx-badge mb-1 bg-[var(--accent3)] px-2 py-0.5 text-[0.7rem]">
                  <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent)]" />
                  GOOGLE DOCS SCOPE REQUIRED
                </div>
                <h3 className="bx-display text-2xl">Authorize Legacy Apps Script Permissions</h3>
              </div>
              <button type="button" onClick={() => setPermissionModalOpen(false)} className="bx-btn-icon bg-[var(--bg-alt)] p-1.5" aria-label="Close authorization guide">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs leading-relaxed">
              The legacy Google Docs generator requires the <code className="border px-1 font-['DM_Mono',monospace]">https://www.googleapis.com/auth/documents</code> scope in your Apps Script deployment. Use Doc Studio if you want to generate immediately without Google Docs.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const manifest = JSON.stringify({
                    timeZone: 'Asia/Karachi',
                    dependencies: {},
                    exceptionLogging: 'STACKDRIVER',
                    runtimeVersion: 'V8',
                    oauthScopes: [
                      'https://www.googleapis.com/auth/documents',
                      'https://www.googleapis.com/auth/drive',
                    ],
                  }, null, 2);
                  void navigator.clipboard.writeText(manifest);
                  setCopiedManifest(true);
                  window.setTimeout(() => setCopiedManifest(false), 2000);
                }}
                className="bx-btn bx-btn-panel px-3 py-1.5 text-xs"
              >
                {copiedManifest ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedManifest ? 'Copied Manifest' : 'Copy appsscript.json'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const snippet = `function authorizeScript() {\n  var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });\n  if (r.getResponseCode() !== 200) throw new Error('Drive API check failed: HTTP ' + r.getResponseCode());\n  var d = DocumentApp.create('Brandex_Permission_Check_Temp');\n  DriveApp.getFileById(d.getId()).setTrashed(true);\n}`;
                  void navigator.clipboard.writeText(snippet);
                  setCopiedScript(true);
                  window.setTimeout(() => setCopiedScript(false), 2000);
                }}
                className="bx-btn bx-btn-panel px-3 py-1.5 text-xs"
              >
                {copiedScript ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedScript ? 'Copied Snippet' : 'Copy authorizeScript'}
              </button>
              <button type="button" onClick={() => setPermissionModalOpen(false)} className="bx-btn bx-btn-secondary px-3 py-1.5 text-xs">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </details>
  );
}
