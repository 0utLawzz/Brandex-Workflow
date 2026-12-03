export interface AppsScriptFailure {
  code?:
    | 'GOOGLE_DOCS_PERMISSION_REQUIRED'
    | 'GOOGLE_DRIVE_FOLDER_PERMISSION_REQUIRED'
    | 'GOOGLE_DRIVE_FOLDER_INVALID'
    | 'APPS_SCRIPT_AUTHENTICATION_FAILED';
  error: string;
}

export function describeAppsScriptFailure(upstreamError: string): AppsScriptFailure {
  if (/generation account needs permission to add files to the selected folder|cannot add (?:files|children) to (?:the )?selected folder/i.test(upstreamError)) {
    return {
      code: 'GOOGLE_DRIVE_FOLDER_PERMISSION_REQUIRED',
      error: 'The Preview Apps Script account could not add files to the selected Drive folder. Verify that the saved QA folder is writable by that account.',
    };
  }

  if (/invalid drive folder id|selected drive folder (?:was not found|is unavailable)/i.test(upstreamError)) {
    return {
      code: 'GOOGLE_DRIVE_FOLDER_INVALID',
      error: 'The saved Drive folder could not be opened. Select and save the QA folder again, then retry.',
    };
  }

  if (/DocumentApp|permissions are not sufficient|auth\/documents/i.test(upstreamError)) {
    return {
      code: 'GOOGLE_DOCS_PERMISSION_REQUIRED',
      error: 'Google Docs authorization is required. Follow the permission setup instructions.',
    };
  }

  if (/authentication required|unauthorized|invalid token/i.test(upstreamError)) {
    return {
      code: 'APPS_SCRIPT_AUTHENTICATION_FAILED',
      error: 'Apps Script rejected the backend token. Make APPS_SCRIPT_RECORDS_TOKEN and the Apps Script RECORDS_ACCESS_TOKEN property identical.',
    };
  }

  return { error: 'Apps Script request failed.' };
}

export function sanitizeAppsScriptDiagnostic(upstreamError: string, requestValues: unknown[] = []): string {
  let safe = upstreamError;
  const privateValues = requestValues
    .filter((value): value is string => typeof value === 'string' && value.trim().length >= 4)
    .map(value => value.trim())
    .sort((a, b) => b.length - a.length);
  for (const value of privateValues) {
    safe = safe.replace(new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[case data]');
  }
  return safe
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\b[A-Za-z0-9_-]{20,}\b/g, '[id]')
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, '[email]')
    .replace(/\b\d{5}-\d{7}-\d\b/g, '[cnic]')
    .replace(/\+?\d[\d\s()-]{7,}\d/g, '[phone]')
    .slice(0, 500);
}
