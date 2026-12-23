'use client';
import { useEffect, useState } from 'react';
import { terminalPickerAction } from '@/lib/picker-action';

const scripts = new Map<string, Promise<void>>();
const pickerScriptUrls = ['https://apis.google.com/js/api.js', 'https://accounts.google.com/gsi/client'];

function withTimeout<T>(operation: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    operation.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

function loadScript(url: string): Promise<void> {
  if (!scripts.has(url)) scripts.set(url, new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = url; script.async = true;
    script.onload = () => { script.dataset.brandexLoaded = 'true'; resolve(); };
    script.onerror = () => { scripts.delete(url); reject(new Error('Google Drive libraries could not load.')); };
    document.head.appendChild(script);
  }));
  return scripts.get(url)!;
}

function clearPendingScripts(): void {
  for (const url of pickerScriptUrls) {
    const script = Array.from(document.scripts).find(item => item.src === url);
    if (script && script.dataset.brandexLoaded !== 'true') script.remove();
    if (script?.dataset.brandexLoaded !== 'true') scripts.delete(url);
  }
}

export default function DriveFolderPicker({ clientId, recordId, mode, buttonLabel, onSaved, onError }: { clientId?: number; recordId?: number; mode?: 'save' | 'select'; buttonLabel?: string; onSaved: (folderId: string, folderName?: string) => void; onError?: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [message, setMessage] = useState('');
  const [pickerReady, setPickerReady] = useState(false);
  const [pickerLoadError, setPickerLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const initialize = async () => {
      try {
        if (!process.env.NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID || !process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY || !process.env.NEXT_PUBLIC_GOOGLE_PROJECT_NUMBER) {
          throw new Error('Google Drive Picker is not configured.');
        }
        await withTimeout(Promise.all(pickerScriptUrls.map(loadScript)), 15000, 'Google Drive libraries took too long to load. Check your connection and retry.');
        const { gapi } = window as unknown as { gapi: any };
        await withTimeout(new Promise<void>((resolve, reject) => gapi.load('picker', {
          callback: resolve,
          onerror: () => reject(new Error('Google Picker API failed to load.')),
          timeout: 15000,
          ontimeout: () => reject(new Error('Google Picker API load timed out.')),
        })), 17000, 'Google Picker did not finish loading. Check its API configuration and retry.');
        if (active) { setPickerReady(true); setPickerLoadError(''); }
      } catch (error) {
        clearPendingScripts();
        if (active) setPickerLoadError(error instanceof Error ? error.message : 'Google Picker could not be initialized. Retry.');
      }
    };
    void initialize();
    return () => { active = false; };
  }, [loadAttempt]);

  const reportError = (text: string) => {
    if (onError) onError(text);
    else setMessage(text);
  };

  const showPicker = (token: string) => {
    const { google } = window as unknown as { google: any };
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
    const appId = process.env.NEXT_PUBLIC_GOOGLE_PROJECT_NUMBER;
    if (!apiKey || !appId) throw new Error('Google Drive Picker is not configured.');

    let pickerTimer: ReturnType<typeof setTimeout> | undefined;
    let handled = false;
    const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true);
    const picker = new google.picker.PickerBuilder().setAppId(appId).setDeveloperKey(apiKey).setOAuthToken(token).setOrigin(window.location.origin).addView(view).setCallback(async (result: any) => {
      if (handled) return;
      // The picker may call back while loading or navigating. Do not close it,
      // stop its timeout, or accept data until a documented terminal action.
      const action = terminalPickerAction(result?.[google.picker.Response?.ACTION || 'action'], google.picker.Action);
      if (!action) return;
      handled = true;
      if (pickerTimer) clearTimeout(pickerTimer);
      setStatus('');
      if (action === 'cancel') { setBusy(false); return; }
      if (action === 'error') {
        picker.setVisible(false);
        reportError('Google Picker encountered a Drive error. Check folder access and retry.');
        setBusy(false);
        return;
      }
      const docs = result?.[google.picker.Response?.DOCUMENTS || 'docs'];
      const folderIdValue = docs?.[0]?.[google.picker.Document?.ID || 'id'];
      const folderId = typeof folderIdValue === 'string' ? folderIdValue : '';
      if (!folderId) { reportError('Google Picker selected no folder. Choose a folder and retry.'); setBusy(false); return; }
      const validateOnly = mode === 'select' || (clientId === undefined && recordId === undefined);
      setStatus(validateOnly ? 'Validating selected folder…' : 'Saving selected folder…');
      try {
        const controller = new AbortController();
        const requestTimer = setTimeout(() => controller.abort(), 20000);
        let response: Response;
        try {
          response = await fetch('/api/drive/folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId, recordId, folderId, oauthToken: token, validateOnly }), signal: controller.signal });
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') throw new Error('Saving the Drive folder timed out. Retry the selection.');
          throw error;
        } finally { clearTimeout(requestTimer); }
        const saved = await response.json();
        if (!response.ok || !saved.ok) throw new Error(saved.error || 'Folder could not be saved.');
        onSaved(saved.folderId, typeof saved.name === 'string' ? saved.name : undefined);
      } catch (error) { reportError(error instanceof Error ? error.message : 'Folder selection failed.'); }
      finally { setBusy(false); setStatus(''); }
    }).build();

    setStatus('Choose a Google Drive folder…');
    picker.setVisible(true);
    pickerTimer = setTimeout(() => {
      if (handled) return;
      handled = true;
      picker.setVisible(false);
      setBusy(false);
      setStatus('');
      reportError('Google Picker did not finish. Retry or check Google OAuth and authorized-origin settings.');
    }, 120000);
  };

  const choose = () => {
    if (!pickerReady || busy) return;
    const clientIdConfig = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID;
    if (!clientIdConfig) { reportError('Google Drive Picker is not configured.'); return; }
    const { google } = window as unknown as { google: any };
    setBusy(true);
    setMessage('');
    setStatus('Waiting for Google sign-in…');
    onError?.('');

    let authFinished = false;
    const failAuthorization = (text: string) => {
      if (authFinished) return;
      authFinished = true;
      clearTimeout(authTimer);
      setBusy(false);
      setStatus('');
      reportError(text);
    };
    const authTimer = setTimeout(() => failAuthorization('Google Drive authorization did not finish. Check pop-up blocking, then retry.'), 120000);

    try {
      const tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: clientIdConfig,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: (response: any) => {
          if (authFinished) return;
          if (!response?.access_token) { failAuthorization('Google authorization returned no access token. Retry the selection.'); return; }
          authFinished = true;
          clearTimeout(authTimer);
          try { showPicker(response.access_token); }
          catch (error) { setBusy(false); setStatus(''); reportError(error instanceof Error ? error.message : 'Google Picker could not open. Retry.'); }
        },
        error_callback: (error: any) => {
          const errorMessage = error?.type === 'popup_failed_to_open'
            ? 'Google sign-in popup could not open. Allow popups for this site, then retry.'
            : error?.type === 'popup_closed'
              ? 'Google authorization did not complete. If this app is in Testing, ask a developer to add this account as a test user, then retry.'
              : 'Google authorization did not complete. Check OAuth test-user and authorized-origin settings, then retry.';
          failAuthorization(errorMessage);
        },
      });
      // Keep this call directly inside the click handler so Google can open its OAuth popup.
      tokenClient.requestAccessToken({ prompt: '' });
    } catch (error) { failAuthorization(error instanceof Error ? error.message : 'Google authorization could not start. Retry the selection.'); }
  };

  const retryPickerLoad = () => {
    setPickerReady(false);
    setPickerLoadError('');
    setMessage('');
    setLoadAttempt(current => current + 1);
  };

  return <div>
    <button type="button" disabled={busy || (!pickerReady && !pickerLoadError)} onClick={pickerLoadError ? retryPickerLoad : choose} className="bx-btn bx-btn-panel px-3 py-2 text-xs">
      {pickerLoadError ? 'Retry Google Drive setup' : !pickerReady ? 'Loading Google Drive…' : busy ? status || 'Selecting folder…' : buttonLabel || 'Choose Google Drive folder'}
    </button>
    {pickerLoadError && <p role="alert" className="mt-2 text-xs font-semibold text-[var(--danger)]">{pickerLoadError}</p>}
    {message && <div role="alert" className="bx-alert-error fixed right-4 bottom-4 left-4 z-[1300] max-w-md p-3 text-sm font-semibold shadow-[4px_4px_0_#0C0C0C] sm:left-auto">{message}</div>}
  </div>;
}
