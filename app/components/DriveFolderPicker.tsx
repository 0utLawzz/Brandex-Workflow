'use client';
import { useState } from 'react';

const scripts = new Map<string, Promise<void>>();
function withTimeout<T>(operation: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    operation.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

function loadScript(url: string): Promise<void> {
  if (!scripts.has(url)) scripts.set(url, new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = url; script.async = true;
    script.onload = () => resolve(); script.onerror = () => { scripts.delete(url); reject(new Error('Google Picker could not load.')); };
    document.head.appendChild(script);
  }));
  return scripts.get(url)!;
}

export default function DriveFolderPicker({ clientId, recordId, onSaved, onError }: { clientId?: number; recordId?: number; onSaved: (folderId: string) => void; onError?: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const reportError = (text: string) => {
    if (onError) onError(text);
    else setMessage(text);
  };
  const choose = async () => {
    setBusy(true); setMessage('');
    try {
      const clientIdConfig = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID;
      const apiKey = process.env.NEXT_PUBLIC_GOOGLE_PICKER_API_KEY;
      const appId = process.env.NEXT_PUBLIC_GOOGLE_PROJECT_NUMBER;
      if (!clientIdConfig || !apiKey || !appId) throw new Error('Google Drive Picker is not configured.');
      await withTimeout(Promise.all([loadScript('https://apis.google.com/js/api.js'), loadScript('https://accounts.google.com/gsi/client')]), 15000, 'Google Drive libraries took too long to load. Check your connection and retry.');
      const { google, gapi } = window as unknown as { google: any; gapi: any };
      await withTimeout(new Promise<void>((resolve, reject) => gapi.load('picker', {
        callback: resolve,
        onerror: () => reject(new Error('Google Picker API failed to load.')),
        timeout: 15000,
        ontimeout: () => reject(new Error('Google Picker API load timed out.')),
      })), 17000, 'Google Picker did not finish loading. Check its API configuration and retry.');
      const token = await withTimeout(new Promise<string>((resolve, reject) => google.accounts.oauth2.initTokenClient({ client_id: clientIdConfig, scope: 'https://www.googleapis.com/auth/drive.file', callback: (response: any) => response.access_token ? resolve(response.access_token) : reject(new Error('Google authorization failed.')), error_callback: (error: any) => {
        const message = error?.type === 'popup_failed_to_open'
          ? 'Google sign-in popup could not open. Allow popups for this site, then retry.'
          : error?.type === 'popup_closed'
            ? 'Google authorization did not complete. If this app is in Testing, ask a developer to add this account as a test user, then retry.'
            : 'Google authorization did not complete. Check OAuth test-user and authorized-origin settings, then retry.';
        reject(new Error(message));
      } }).requestAccessToken({ prompt: '' })), 120000, 'Google Drive authorization did not finish. Allow the Google sign-in popup, then retry.');
      const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true);
      let pickerTimer: ReturnType<typeof setTimeout> | undefined;
      const picker = new google.picker.PickerBuilder().setAppId(appId).setDeveloperKey(apiKey).setOAuthToken(token).setOrigin(window.location.origin).addView(view).setCallback(async (result: any) => {
        if (pickerTimer) clearTimeout(pickerTimer);
        const action = typeof result?.action === 'string' ? result.action.toLowerCase() : '';
        if (action === String(google.picker.Action.CANCEL).toLowerCase() || action === 'cancel') { setBusy(false); return; }
        if (action !== String(google.picker.Action.PICKED).toLowerCase() && action !== 'picked') { reportError('Google Picker did not return a folder. Retry the selection.'); setBusy(false); return; }
        const folderId = typeof result?.docs?.[0]?.id === 'string' ? result.docs[0].id : '';
        if (!folderId) { reportError('Google Picker selected no folder. Choose a folder and retry.'); setBusy(false); return; }
        try {
          const controller = new AbortController();
          const requestTimer = setTimeout(() => controller.abort(), 20000);
          let response: Response;
          try {
            response = await fetch('/api/drive/folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId, recordId, folderId, oauthToken: token }), signal: controller.signal });
          } catch (error) {
            if (error instanceof Error && error.name === 'AbortError') throw new Error('Saving the Drive folder timed out. Retry the selection.');
            throw error;
          } finally { clearTimeout(requestTimer); }
          const saved = await response.json();
          if (!response.ok || !saved.ok) throw new Error(saved.error || 'Folder could not be saved.');
          onSaved(saved.folderId);
        } catch (error) { reportError(error instanceof Error ? error.message : 'Folder selection failed.'); }
        finally { setBusy(false); }
      }).build();
      picker.setVisible(true);
      pickerTimer = setTimeout(() => {
        picker.setVisible(false);
        setBusy(false);
        reportError('Google Picker did not finish. Retry or check Google OAuth and authorized-origin settings.');
      }, 120000);
    } catch (error) { reportError(error instanceof Error ? error.message : 'Folder selection failed.'); setBusy(false); }
  };
  return <div><button type="button" disabled={busy} onClick={() => void choose()} className="rounded border-2 border-[#0C0C0C] bg-white px-3 py-2 text-sm disabled:opacity-50">{busy ? 'Selecting folder…' : 'Choose Google Drive folder'}</button>{message && <div role="alert" className="fixed bottom-4 right-4 left-4 z-[1300] max-w-md rounded border-2 border-[#991B1B] bg-[#FEE2E2] p-3 text-sm font-semibold text-[#991B1B] shadow-[4px_4px_0_#0C0C0C] sm:left-auto">{message}</div>}</div>;
}

