export interface AppsScriptFailure {
  code?:
    | 'GOOGLE_DOCS_PERMISSION_REQUIRED'
    | 'GOOGLE_DRIVE_FOLDER_PERMISSION_REQUIRED'
    | 'GOOGLE_DRIVE_FOLDER_INVALID'
    | 'APPS_SCRIPT_AUTHENTICATION_FAILED'
    | 'APPS_SCRIPT_ACTION_UNSUPPORTED'
    | 'CLIENT_DRIVE_IDENTITY_INVALID'
    | 'CLIENT_DRIVE_ROOT_MISSING'
    | 'CLIENT_FOLDER_NOT_RESTRICTED'
    | 'CLIENT_FOLDER_DUPLICATE'
    | 'CLIENT_FOLDER_ROOT_CONFLICT'
    | 'LEGACY_N_FOLDER_CONFLICT'
    | 'CASE_FOLDER_CONFLICT'
    | 'DUPLICATE_DRIVE_NAME'
    | 'DRIVE_DESTINATION_CONFLICT'
    | 'CASE_FOLDER_MISMATCH'
    | 'MISSING_REQUIRED_FIELDS'
    | 'LOGO_READ_FAILED'
    | 'ATTACHMENT_INVALID'
    | 'VERSION_LIMIT_REACHED'
    | 'APPS_SCRIPT_BUSY';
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

  if (/unknown action/i.test(upstreamError)) {
    return {
      code: 'APPS_SCRIPT_ACTION_UNSUPPORTED',
      error: 'The deployed Apps Script web app does not support this generation action. Deploy the latest Apps Script version.',
    };
  }

  if (/client drive root is not configured/i.test(upstreamError)) {
    return {
      code: 'CLIENT_DRIVE_ROOT_MISSING',
      error: 'The Apps Script CLIENT_DRIVE_ROOT property for this client prefix (A, N, or X) is not configured.',
    };
  }

  if (/client folder must be restricted before saving documents/i.test(upstreamError)) {
    return {
      code: 'CLIENT_FOLDER_NOT_RESTRICTED',
      error: 'The client or case Drive folder must be set to Restricted sharing before documents can be saved.',
    };
  }

  if (/a verified saved client and case identity is required|invalid client prefix or code|invalid client folder name/i.test(upstreamError)) {
    return {
      code: 'CLIENT_DRIVE_IDENTITY_INVALID',
      error: 'Automatic Drive generation requires a saved client with prefix A, N, or X, a 3-digit client code, a 3-digit case number, and a valid client folder name.',
    };
  }

  if (/saved case folder does not match this exact case identity|saved case folder is outside the verified client folder|saved client folder could not be verified/i.test(upstreamError)) {
    return {
      code: 'CASE_FOLDER_MISMATCH',
      error: 'The saved Drive folder does not match this exact client and case identity. Review the folder in Drive and Client Details before retrying.',
    };
  }

  if (/multiple folders match this client code/i.test(upstreamError)) {
    return {
      code: 'CLIENT_FOLDER_DUPLICATE',
      error: 'Multiple folders in the Drive root match this client code. Review and resolve the duplicate client folder before retrying.',
    };
  }

  if (/saved client folder conflicts with the configured root/i.test(upstreamError)) {
    return {
      code: 'CLIENT_FOLDER_ROOT_CONFLICT',
      error: 'The saved client Drive folder ID conflicts with the folder found in the configured A/N/X root. Review the client folder association before retrying.',
    };
  }

  if (/existing n folder is a legacy case folder/i.test(upstreamError)) {
    return {
      code: 'LEGACY_N_FOLDER_CONFLICT',
      error: 'An existing N-prefix folder uses the legacy case-folder naming format. Review the client folder association before retrying.',
    };
  }

  if (/multiple or conflicting folders share this case reference|multiple current or legacy folders match this case identity/i.test(upstreamError)) {
    return {
      code: 'CASE_FOLDER_CONFLICT',
      error: 'Multiple or conflicting case folders inside the client folder match this case reference. Review the case folder name before retrying.',
    };
  }

  if (/multiple folders share the name|multiple files share the name/i.test(upstreamError)) {
    return {
      code: 'DUPLICATE_DRIVE_NAME',
      error: 'Multiple Drive folders or files share the exact same name in this destination. Review and resolve duplicates before retrying.',
    };
  }

  if (/drive destination conflicts with verified client folder|selected destination conflicts with the verified client folder/i.test(upstreamError)) {
    return {
      code: 'DRIVE_DESTINATION_CONFLICT',
      error: 'The selected destination conflicts with the verified client Drive folder. Review the folder assignment before retrying.',
    };
  }

  if (/missing required case fields/i.test(upstreamError)) {
    return {
      code: 'MISSING_REQUIRED_FIELDS',
      error: 'Required case fields (mark/folder, class, application type, or applicant) are missing for document generation.',
    };
  }

  if (/the saved logo could not be read|logo could not be saved|logo could not be inserted|logo dimensions are invalid/i.test(upstreamError)) {
    return {
      code: 'LOGO_READ_FAILED',
      error: 'The saved logo could not be read or inserted into the document. Reattach a PNG/JPEG logo or remove it before retrying.',
    };
  }

  if (/too many (?:document|file) versions/i.test(upstreamError)) {
    return {
      code: 'VERSION_LIMIT_REACHED',
      error: 'Too many document or file versions exist in this case folder. Review the folder before retrying.',
    };
  }

  if (/attach no more than 10 files|an attachment has an unsupported type|an attachment could not be decoded|each attachment must be 4 mb|combined attachments must be 8 mb/i.test(upstreamError)) {
    return {
      code: 'ATTACHMENT_INVALID',
      error: 'One or more attachments are invalid or exceed the size/count limit (PDF, PNG, JPEG, XLS, XLSX; max 4 MB each, 8 MB total, 10 files).',
    };
  }

  if (/lock timeout|could not acquire lock|service invoked too many times/i.test(upstreamError)) {
    return {
      code: 'APPS_SCRIPT_BUSY',
      error: 'Google Apps Script is temporarily busy or hit a lock timeout. Wait a moment and retry.',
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
