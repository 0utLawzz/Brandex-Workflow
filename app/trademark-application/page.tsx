'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { readWorkspacePreferences } from '@/lib/workspace-preferences';
import { resolveCaseClient, requireClientProfiles } from '@/lib/client-read';
import Navbar from '@/app/components/Navbar';
import Footer from '@/app/components/Footer';
import { CLASS_DATA, CONSULTANT_DATA, LAW_FIRM_DEFAULT, CATEGORIES, WORKFLOW_STATUSES } from '@/lib/data';
import { supabaseDB, type CaseSeries } from '@/lib/supabase-db';
import { buildGenerationRetryDraft, buildGenerationRetryUpdates, parseGenerationRetryId } from '@/lib/generation-retry';
import { matchesApplicantSearch, matchesClientSearch, type ApplicantChoice } from '@/lib/client-applicants';
import type { ClientProfile, RecordItem } from '@/lib/standalone-db';
import { caseLogoSource } from '@/lib/asset-url';
import { requestWithTransfer } from '@/lib/api-request-client';
import { CASE_ATTACHMENT_ACCEPT, CASE_ATTACHMENT_MIME_TYPES, CASE_ATTACHMENT_MAX_FILES, CASE_ATTACHMENT_MAX_FILE_BYTES, CASE_ATTACHMENT_MAX_TOTAL_BYTES } from '@/lib/attachment-policy';
import { formatCaseReference, getNextCaseNumber, normalizeCaseSeries, formatPakistaniCnic, isValidPakistaniCnic } from '@/lib/case-reference';
import { Copy, Check, ExternalLink, X, ShieldAlert, ArrowRight, Printer } from 'lucide-react';

function getTodayDateInputValue(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export default function TrademarkApplicationPage() {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState('INITIAL');
  const [selectionMenu, setSelectionMenu] = useState('A');
  const [seriesOptions, setSeriesOptions] = useState<CaseSeries[]>([]);
  const [seriesLoading, setSeriesLoading] = useState(true);
  const [seriesLoadError, setSeriesLoadError] = useState('');
  const [seriesReload, setSeriesReload] = useState(0);
  const [clientCode, setClientCode] = useState('');
  const [caseNo, setCaseNo] = useState('');
  const [numberingLoading, setNumberingLoading] = useState(false);
  const [numberingError, setNumberingError] = useState('');
  const [numberingReload, setNumberingReload] = useState(0);

  const [savedClients, setSavedClients] = useState<ClientProfile[]>([]);
  const [clientSearch, setClientSearch] = useState('');
  const [applicantSearch, setApplicantSearch] = useState('');
  const [applicantChoices, setApplicantChoices] = useState<ApplicantChoice[]>([]);
  const [applicantChoicesFor, setApplicantChoicesFor] = useState('');
  const [applicantChoicesError, setApplicantChoicesError] = useState('');
  const [applicantReload, setApplicantReload] = useState(0);
  const [applicantSource, setApplicantSource] = useState('');
  const [applicantLoading, setApplicantLoading] = useState(false);
  const [applicantError, setApplicantError] = useState('');
  const applicantRequestRef = useRef(0);
  const [clientsLoading, setClientsLoading] = useState(true);
  const [clientsLoadError, setClientsLoadError] = useState('');
  const [clientsReload, setClientsReload] = useState(0);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedClientName, setSelectedClientName] = useState('');
  const [selectedClientPrefix, setSelectedClientPrefix] = useState('A');
  const [selectedClientCity, setSelectedClientCity] = useState('');
  const [selectedClientFolderReference, setSelectedClientFolderReference] = useState('');

  const [classNo, setClassNo] = useState('3');
  const [classList] = useState(CLASS_DATA);
  const [classDesc, setClassDesc] = useState(() => CLASS_DATA.find(c => c.n === 3)?.desc || '');
  const [classDescEditable, setClassDescEditable] = useState(false);

  const [conName, setConName] = useState(LAW_FIRM_DEFAULT.name);
  const [conAdd, setConAdd] = useState(LAW_FIRM_DEFAULT.addr);
  const [conEditable, setConEditable] = useState(false);

  const [folder, setFolder] = useState('');
  const [tm, setTm] = useState(''); // Optional (acknowledgment stage)
  const [appType, setAppType] = useState('');
  const [appName, setAppName] = useState('');
  const [appSo, setAppSo] = useState('');
  const [appCnic, setAppCnic] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [filingDate, setFilingDate] = useState('');
  const [appTrade, setAppTrade] = useState('');
  const [appAdd, setAppAdd] = useState('');
  const [year, setYear] = useState('2023');
  const [noImg, setNoImg] = useState('');

  const [status, setStatus] = useState('IN REVIEW');
  const [trackingId, setTrackingId] = useState('');

  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [additionalFiles, setAdditionalFiles] = useState<File[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [progressLabel, setProgressLabel] = useState('Preparing');
  const [showProgress, setShowProgress] = useState(false);

  const [statusMsg, setStatusMsg] = useState('');
  const [statusType, setStatusType] = useState<'success' | 'error' | 'info' | ''>('');

  // Google Apps Script Permission Guide Modal State
  const [permissionErrorModalOpen, setPermissionErrorModalOpen] = useState(false);
  const [copiedManifest, setCopiedManifest] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [lastSavedCaseId, setLastSavedCaseId] = useState<number | null>(null);
  const [lastSavedSerialNo, setLastSavedSerialNo] = useState('');
  const [lastSavedFolder, setLastSavedFolder] = useState<string>('');
  const [lastSavedToSupabase, setLastSavedToSupabase] = useState(false);
  const [lastSavedToAppsScript, setLastSavedToAppsScript] = useState(false);
  const [generationPending, setGenerationPending] = useState(false);
  const [retryForm, setRetryForm] = useState<'loading' | 'unavailable' | 'ready'>('loading');
  const [retryImageData, setRetryImageData] = useState('');
  const [logoRemoved, setLogoRemoved] = useState(false);
  const retryRecordRef = useRef<RecordItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const multiFileInputRef = useRef<HTMLInputElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    let active = true;
    supabaseDB.getClients()
      .then(res => {
        if (!active) return;
        setSavedClients(requireClientProfiles(res));
        setClientsLoadError('');
      })
      .catch(error => {
        if (!active) return;
        setClientsLoadError(error instanceof Error ? error.message : 'Clients could not be loaded from Supabase.');
      })
      .finally(() => { if (active) setClientsLoading(false); });
    return () => { active = false; };
  }, [clientsReload]);

  useEffect(() => {
    if (!selectedClientId) return;
    let active = true;
    supabaseDB.getClientApplicants(Number(selectedClientId))
      .then(rows => {
        if (!active) return;
        setApplicantChoices(rows);
        setApplicantChoicesFor(selectedClientId);
      })
      .catch(() => {
        if (!active) return;
        setApplicantChoicesError('Previous applicants could not be loaded.');
        setApplicantChoicesFor(selectedClientId);
      });
    return () => { active = false; };
  }, [selectedClientId, applicantReload]);

  useEffect(() => {
    let active = true;
    const retryMode = new URLSearchParams(window.location.search).has('retryId');
    supabaseDB.getSeries()
      .then(rows => {
        if (!active) return;
        setSeriesOptions(rows);
        const enabled = rows.filter(item => item.is_active);
        if (!retryMode) {
          if (enabled.length === 0) {
            setSeriesLoadError('No active case series are configured. Ask an administrator to activate a series in Settings.');
            return;
          }
          setSeriesLoadError('');
          setSelectionMenu(current => enabled.some(item => item.series_code === current) ? current : enabled[0].series_code);
        }
      })
      .catch(error => {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'Shared case series could not be loaded.';
        setSeriesLoadError(message);
        setStatusType('error');
        setStatusMsg(message + ' Case creation is disabled until the shared series list is available.');
      })
      .finally(() => { if (active) setSeriesLoading(false); });
    return () => { active = false; };
  }, [seriesReload]);

  const formatDisplayDate = (d: Date) => {
    const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    let hh = d.getHours();
    const ampm = hh >= 12 ? 'PM' : 'AM';
    hh = hh % 12; if (hh === 0) hh = 12;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}-${MONTHS_SHORT[d.getMonth()]}-${d.getFullYear()} ${pad(hh)}:${pad(d.getMinutes())} ${ampm}`;
  };

  const updateExpiry = React.useCallback((d: Date) => {
    const expiry = new Date(d.getTime() + 7 * 24 * 60 * 60 * 1000);
    setExpiryDate(formatDisplayDate(expiry));
  }, []);

  const onClassChange = React.useCallback((val: string) => {
    setClassNo(val);
    const item = CLASS_DATA.find(c => c.n === parseInt(val, 10));
    if (item) {
      setClassDesc(item.desc);
    } else {
      setClassDesc('');
    }
  }, []);

  const handleRemoveClassDesc = () => {
    setClassDesc('');
  };

  const handleIssueDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setIssueDate(val);
    if (val) {
      updateExpiry(new Date(val));
    }
  };

  useEffect(() => {
    let active = true;
    const now = new Date();
    const pad = (n: number) => n.toString().padStart(2, '0');
    const localStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    setIssueDate(localStr);
    updateExpiry(now);

    async function loadSavedCase() {
      try {
        const retryId = parseGenerationRetryId(new URLSearchParams(window.location.search).get('retryId'));
        if (retryId === null) {
          setFilingDate(current => current || getTodayDateInputValue());
          setYear(current => current || '2023');
          setRetryForm('ready');
          return;
        }
        const existing = await supabaseDB.getRecord(retryId);
        if (!active) return;
        if (!existing || existing.id !== retryId) throw new Error('This case could not be found. Open the case again from Records.');
        const draft = buildGenerationRetryDraft(existing);
        retryRecordRef.current = existing;
        setSelectedCategory(draft.category);
        setSelectionMenu(draft.selectionMenu);
        setClientCode(draft.clientCode);
        setCaseNo(draft.caseNo);
        setSelectedClientId(draft.clientId ? String(draft.clientId) : '');
        setClassNo(draft.classNo);
        setClassDesc(draft.classDesc);
        setConName(draft.conName);
        setConAdd(draft.conAddr);
        setFolder(draft.folder);
        setTm(draft.tm);
        setAppType(draft.appType);
        setAppName(draft.appName);
        setAppSo(draft.appSo);
        setAppCnic(draft.appCnic);
        setIssueDate(draft.issueDate);
        setExpiryDate(draft.expiryDate);
        setFilingDate(draft.filingDate);
        setAppTrade(draft.appTrade);
        setAppAdd(draft.appAdd);
        setYear(draft.year);
        setNoImg(draft.noImg);
        setStatus(draft.status);
        setTrackingId(draft.trackingId);
        setRetryImageData(draft.imageData);
        setPreviewSrc(draft.imageData || caseLogoSource(existing.id, existing.img) || null);
        setLastSavedCaseId(retryId);
        setLastSavedSerialNo(draft.serialNo);
        setLastSavedFolder(draft.folder);
        setLastSavedToSupabase(true);
        setLastSavedToAppsScript(false);
        setGenerationPending(true);
        setRetryForm('ready');
        setStatusType('info');
        setStatusMsg('Existing case loaded for document retry. Missing applicant details must be completed below. Reattach any additional files because those are not stored in the case record.');
      } catch (error) {
        if (!active) return;
        setRetryForm('unavailable');
        setStatusType('error');
        setStatusMsg(error instanceof Error ? error.message : 'Could not load this case for retry. Please try again.');
      }
    }
    void loadSavedCase();
    return () => { active = false; };
  }, [updateExpiry]);

  useEffect(() => {
    if (seriesLoading || generationPending || new URLSearchParams(window.location.search).has('retryId')) { setNumberingLoading(false); return; }
    if (!/^\d{1,3}$/.test(clientCode) || !/^[A-Z][A-Z0-9]{0,7}$/.test(selectionMenu)) {
      setCaseNo('');
      setNumberingLoading(false);
      setNumberingError('');
      return;
    }
    let active = true;
    setCaseNo('');
    setNumberingLoading(true);
    setNumberingError('');
    supabaseDB.getCaseNumberRecords().then(result => {
      if (!active) return;
      if (result.error) throw new Error(result.error);
      setCaseNo(getNextCaseNumber(result.records, clientCode, selectionMenu));
    }).catch(error => {
      if (!active) return;
      setCaseNo('');
      setNumberingError(error instanceof Error ? error.message : 'Could not calculate the next case number.');
    }).finally(() => { if (active) setNumberingLoading(false); });
    return () => { active = false; };
  }, [clientCode, selectionMenu, seriesLoading, generationPending, numberingReload]);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && !generationPending && !new URLSearchParams(window.location.search).has('retryId')) {
        setNumberingReload(current => current + 1);
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [generationPending]);

  const handleSeriesChange = (value: string) => {
    const normalized = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    setSelectionMenu(normalized);
  };

  const clearApplicant = () => {
    applicantRequestRef.current += 1;
    setApplicantLoading(false);
    setApplicantSource('');
    setApplicantError('');
    setAppType('');
    setAppName('');
    setAppSo('');
    setAppTrade('');
    setAppCnic('');
    setAppAdd('');
    setIssueDate('');
    setExpiryDate('');
  };

  const handleClientSelect = (clientId: string) => {
    const client = savedClients.find(c => String(c.id) === clientId);
    const prefix = String(client?.client_prefix || '').trim().toUpperCase();
    if (clientId && (!client || !prefix)) {
      setStatusType('error');
      setStatusMsg('The client needs a saved category prefix before a new case can be created.');
      return;
    }
    clearApplicant();
    setClientSearch('');
    setApplicantSearch('');
    setApplicantChoices([]);
    setApplicantChoicesFor('');
    setApplicantChoicesError('');
    setSelectedClientId(clientId);
    setSelectedClientPrefix(prefix || 'A');
    setSelectedClientName(client?.client_name || '');
    setSelectedClientCity(client?.city || '');
    setSelectedClientFolderReference(client?.folder_reference || '');
    setClientCode(String(client?.client_code || '').replace(/\D/g, '').slice(0, 3));
    setNumberingReload(current => current + 1);
  };

  const selectClientAsApplicant = () => {
    const client = savedClients.find(c => String(c.id) === selectedClientId);
    if (!client) return;
    clearApplicant();
    setApplicantSource('Client profile');
    setAppName(client.client_name || '');
    setAppSo(client.father_name || '');
    setAppTrade(client.trading_as || '');
    setAppCnic(client.cnic || '');
    setAppAdd(client.address || '');
  };

  const selectPreviousApplicant = async (candidate: ApplicantChoice) => {
    clearApplicant();
    const request = applicantRequestRef.current;
    setApplicantLoading(true);
    try {
      const row = await supabaseDB.getClientApplicant(Number(selectedClientId), candidate.id);
      if (request !== applicantRequestRef.current) return;
      setApplicantSource('Previous case ' + candidate.caseReference);
      setAppName(row.applicant_name || '');
      setAppSo(row.father_name || '');
      setAppTrade(row.trading_as || '');
      setAppCnic(row.cnic || '');
      setAppAdd(row.address || '');
      const type = String(row.app_type || '').toUpperCase();
      setAppType(['SOLE PROPRIETOR', 'PARTNERS', 'A PAKISTANI COMPANY'].includes(type) ? type : '');
    } catch {
      if (request === applicantRequestRef.current) setApplicantError('Could not load this applicant. Try again, or enter a new applicant.');
    } finally {
      if (request === applicantRequestRef.current) setApplicantLoading(false);
    }
  };

  const handleCnicInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAppCnic(formatPakistaniCnic(e.target.value));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (!['image/png', 'image/jpeg'].includes(file.type)) {
        e.target.value = '';
        setStatusType('error');
        setStatusMsg('Choose a PNG or JPEG image.');
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        e.target.value = '';
        setStatusType('error');
        setStatusMsg('Logo images must be 2 MB or smaller.');
        return;
      }

      setSelectedFile(file);
      setLogoRemoved(false);
      const reader = new FileReader();
      reader.onload = (ev) => {
        setPreviewSrc(ev.target?.result as string);
        setNoImg('IMAGE UPLOADED');
      };
      reader.readAsDataURL(file);
    }
  };

  const handleMultipleFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const filesArr = Array.from(e.target.files);
      const acceptedTypes = new Set<string>(CASE_ATTACHMENT_MIME_TYPES);
      const combined = [...additionalFiles, ...filesArr];
      const invalidType = combined.find(file => !acceptedTypes.has(file.type));
      const tooLarge = combined.find(file => file.size > CASE_ATTACHMENT_MAX_FILE_BYTES);
      if (combined.length > CASE_ATTACHMENT_MAX_FILES || combined.reduce((total, file) => total + file.size, 0) > CASE_ATTACHMENT_MAX_TOTAL_BYTES || invalidType || tooLarge) {
        e.target.value = '';
        setStatusType('error');
        setStatusMsg(invalidType
          ? 'Additional files must be PDFs, JPEGs, PNGs, XLS, or XLSX spreadsheets.'
          : tooLarge
            ? 'Each attachment must be 4 MB or smaller.'
            : 'Attach up to 10 files and keep their combined size under 8 MB.');
        return;
      }
      setAdditionalFiles(combined);
    }
  };

  const primeAudio = () => {
    try {
      const AudioCtxRef = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtxRef();
      if (audioCtxRef.current.state === 'suspended') void audioCtxRef.current.resume().catch(() => {});
    } catch { }
  };

  const notifyResult = (success: boolean, message: string) => {
    try {
      const preferences = readWorkspacePreferences();
      if (preferences.enableSounds) primeAudio();
      const ctx = preferences.enableSounds ? audioCtxRef.current : null;
      if (ctx) {
        const gain = ctx.createGain();
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
        const tones = success ? [523, 659, 784] : [220, 165];
        tones.forEach((freq, index) => {
          const osc = ctx.createOscillator();
          osc.type = success ? 'triangle' : 'sawtooth';
          osc.frequency.value = freq;
          osc.connect(gain);
          const startAt = ctx.currentTime + (index * 0.09);
          osc.start(startAt);
          osc.stop(startAt + 0.11);
        });
      }
      if (preferences.enableNotifications && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(success ? 'Documents Generated' : 'Document Error', { body: message });
      }
    } catch { }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!folder.trim() || !classNo.trim() || !appType || !appName.trim() || !issueDate || !appTrade.trim() || !year.trim()) {
      setStatusType('error');
      setStatusMsg('❌ Error: Please fill in all required fields.');
      return;
    }
    if (!isValidPakistaniCnic(appCnic)) {
      setStatusType('error');
      setStatusMsg('CNIC must contain exactly 13 digits in XXXXX-XXXXXXX-X format.');
      return;
    }

    await submitApplication(generationPending);
  };

  const handleSaveAndOpenDocStudio = async () => {
    if (submitting) return;
    if (!folder.trim() || !classNo.trim() || !appType || !appName.trim() || !issueDate || !appTrade.trim() || !year.trim()) {
      setStatusType('error');
      setStatusMsg('❌ Error: Please fill in all required fields before opening Doc Studio.');
      return;
    }
    if (!isValidPakistaniCnic(appCnic)) {
      setStatusType('error');
      setStatusMsg('CNIC must contain exactly 13 digits in XXXXX-XXXXXXX-X format.');
      return;
    }
    await submitApplication(generationPending, true);
  };

  const submitApplication = async (retryGeneration: boolean, openHtmlStudioOnly = false) => {
    if (submitting) return;
    const hasImage = !!selectedFile || (retryGeneration && !!retryImageData && !logoRemoved);
    if (!hasImage && (!noImg.trim() || /^\[(TEXT HERE|NO IMAGE PROVIDED)\]$/i.test(noImg.trim()))) {
      setStatusType('error');
      setStatusMsg('Enter the trademark text in Fallback Text, or attach an image before generating documents.');
      return;
    }
    if (!retryGeneration && (numberingLoading || numberingError)) {
      setStatusType('error');
      setStatusMsg(numberingError || 'Wait for the next case number to finish loading.');
      return;
    }
    if (readWorkspacePreferences().enableSounds) primeAudio();
    const startedAt = performance.now();
    const selectedSeries = seriesOptions.find(item => item.series_code === selectionMenu);
    const seriesAllowed = !!selectedSeries && !seriesLoadError &&
      (selectedSeries.is_active || (retryGeneration && generationPending));
    if (seriesLoading || !seriesAllowed) {
      setStatusType('error');
      setStatusMsg(seriesLoading
        ? 'Shared case series are still loading. Please wait and try again.'
        : (seriesLoadError || 'Select an active shared case series before creating a new case.'));
      return;
    }
    let resolvedClientId: number | undefined = selectedClientId ? Number(selectedClientId) : undefined;
    if (!retryGeneration) {
      if (!selectedClientId || applicantLoading) {
        setStatusType('error');
        setStatusMsg('Select the client and finish loading applicant details before creating a case.');
        return;
      }
      const clientResolution = resolveCaseClient(savedClients, { selectedClientId, clientCode });
      if (!clientResolution.client) {
        setStatusType('error');
        setStatusMsg(
          clientResolution.ambiguousMatches.length > 1
            ? `Client code ${clientCode.trim().padStart(3, '0')} has ${clientResolution.ambiguousMatches.length} identities (${clientResolution.ambiguousMatches.map(m => m.client_name).join(', ')}). Select the exact client identity in the top Client Profile card before continuing.`
            : 'Select the matching client account in the Client Account card.'
        );
        return;
      }
      if (selectedClientId && String(clientResolution.client.id) !== selectedClientId) {
        setStatusType('error');
        setStatusMsg('The selected client and client code do not match. Select the client again before creating the case.');
        return;
      }
      resolvedClientId = clientResolution.client.id;
    }
    if (retryGeneration) {
      if (!isValidPakistaniCnic(appCnic)) {
        setStatusType('error'); setStatusMsg('CNIC must contain exactly 13 digits.'); return;
      }
      const missing = [
        !folder.trim() && 'case folder',
        !/^\d{1,3}$/.test(clientCode) && 'client code',
        !/^[A-Z][A-Z0-9]{0,7}$/.test(selectionMenu.toUpperCase()) && 'case series (A, X, N, B or custom)',
        !/^\d{1,3}$/.test(caseNo) && 'case number',
        !classNo.trim() && 'class',
        !appName.trim() && 'applicant name',
        !appSo.trim() && 'father name',
        !appCnic.trim() && 'CNIC',
        !appAdd.trim() && 'applicant address',
        !issueDate && 'issue date',
        !appTrade.trim() && 'trading name',
        !year.trim() && 'year',
      ].filter(Boolean);
      if (missing.length) {
        setStatusType('info');
        setStatusMsg(`Complete these required details before retrying: ${missing.join(', ')}. The existing case will be reused.`);
        return;
      }
    }
    let recordSavedToSupabase = retryGeneration ? lastSavedToSupabase : false;

    const payload: Record<string, any> = {
      action: 'generateFromForm',
      category: selectedCategory,
      selectionMenu: normalizeCaseSeries(selectionMenu),
      clientCode: String(clientCode).replace(/\D/g, '').padStart(3, '0'),
      caseNo: String(caseNo).replace(/\D/g, '').padStart(3, '0'),
      clientName: selectedClientName,
      clientPrefix: selectedClientPrefix,
      clientCity: selectedClientCity,
      clientFolderReference: selectedClientFolderReference,
      folder: folder.trim().toUpperCase(),
      tm: tm.trim().toUpperCase(),
      classNo: classNo.trim().toUpperCase(),
      classDesc: classDesc.trim().toUpperCase(),
      appType: appType.toUpperCase(),
      appName: appName.trim().toUpperCase(),
      appSo: appSo.trim().toUpperCase(),
      appCnic: appCnic.trim().toUpperCase(),
      issueDate: formatDisplayDate(issueDate ? new Date(issueDate) : new Date()).toUpperCase(),
      expiryDate: expiryDate.trim().toUpperCase(),
      filingDate,
      appTrade: appTrade.trim().toUpperCase(),
      appAdd: appAdd.trim().toUpperCase(),
      year,
      conName: conName.trim().toUpperCase(),
      conAdd: conAdd.trim().toUpperCase(),
      status: status.toUpperCase(),
      trackingId: trackingId.trim().toUpperCase(),
      noImg: (noImg.trim() || '[NO IMAGE PROVIDED]').toUpperCase()
    };

    setSubmitting(true);
    setShowProgress(true);
    setProgressPercent(10);
    setProgressLabel('Preparing request');
    setStatusType('info');
    setStatusMsg(retryGeneration
      ? 'Retrying document generation for the saved Supabase case...'
      : 'Saving the case in Supabase, then generating its documents in Google Drive...');

    try {
      if (selectedFile) {
        setProgressPercent(18);
        setProgressLabel('Reading logo image');
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(selectedFile);
        });
        payload.imageBase64 = base64;
        payload.imageName = selectedFile.name;
        payload.imageMime = selectedFile.type;
      } else if (retryGeneration && retryImageData && !logoRemoved) {
        payload.imageBase64 = retryImageData;
        payload.imageName = `${folder.trim()}.${retryImageData.startsWith('data:image/jpeg') ? 'jpg' : 'png'}`;
        payload.imageMime = retryImageData.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png';
      }

      if (additionalFiles.length > 0) {
        setProgressPercent(24);
        setProgressLabel('Preparing additional attachments');
        payload.additionalFiles = await Promise.all(additionalFiles.map(async file => {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          return { name: file.name, mimeType: file.type, dataUrl };
        }));
      }

      // A generation retry reuses the record that was already saved before
      // Apps Script failed. Never insert a second case for the same retry.
      let insertedRecordId = retryGeneration && !lastSavedToSupabase ? null : lastSavedCaseId;
      if (!retryGeneration) {
        setProgressPercent(30);
        setProgressLabel('Saving record in Supabase Database');
        const newRec = await supabaseDB.addRecord({
        clientId: resolvedClientId,
        category: selectedCategory,
        selectionMenu: normalizeCaseSeries(selectionMenu),
        clientCode: String(clientCode).replace(/\D/g, '').padStart(3, '0'),
        caseNo: String(caseNo).replace(/\D/g, '').padStart(3, '0'),
        tm: tm.trim().toUpperCase() || 'PENDING',
        folder: folder.trim().toUpperCase(),
        classNo: classNo.trim().toUpperCase(),
        classDesc: classDesc.trim().toUpperCase(),
        appType: appType.toUpperCase(),
        appName: appName.trim().toUpperCase(),
        fatherName: appSo.trim().toUpperCase(),
        cnic: appCnic.trim().toUpperCase(),
        address: appAdd.trim().toUpperCase(),
        appTrade: appTrade.trim().toUpperCase(),
        conName: conName.trim().toUpperCase(),
        status: status.toUpperCase(),
        trackingId: trackingId.trim().toUpperCase(),
        year,
        date: payload.issueDate,
        expiryDate: expiryDate.trim().toUpperCase(),
        filingDate,
        conAddr: conAdd.trim().toUpperCase(),
        img: payload.imageBase64 || '',
        noImg,
        filingProcess: 'PENDING',
        });
        if (!newRec?.id) throw new Error('Supabase did not confirm the new case ID.');
        retryRecordRef.current = newRec;
        recordSavedToSupabase = true;
        insertedRecordId = newRec.id;
        setLastSavedCaseId(insertedRecordId);
        setLastSavedSerialNo(newRec.serialNo || '');
        setLastSavedFolder(payload.folder);
        setLastSavedToSupabase(recordSavedToSupabase);
        setLastSavedToAppsScript(false);
      }

      if (retryGeneration) {
        const original = retryRecordRef.current;
        if (!insertedRecordId || !original || original.id !== insertedRecordId) throw new Error('Reload the saved case before retrying. No new case was created.');
        const draft = {
          ...buildGenerationRetryDraft(original), category: selectedCategory, selectionMenu, clientCode, caseNo,
          clientId: selectedClientId ? Number(selectedClientId) : original.clientId ?? null,
          classNo, classDesc, conName, conAddr: conAdd, folder, tm, appType, appName, appSo, appCnic,
          issueDate, expiryDate, filingDate, appTrade, appAdd, year, noImg, trackingId,
        };
        const updates = buildGenerationRetryUpdates(original, draft, payload.issueDate, logoRemoved ? '' : selectedFile ? payload.imageBase64 : undefined);
        if (Object.keys(updates).length) {
          setProgressPercent(30); setProgressLabel('Saving changes to the existing case');
          const saved = await supabaseDB.updateRecordWithHistory(insertedRecordId, updates, 'Application details edited before document retry');
          if (!saved) throw new Error('Retry changes were not confirmed saved.');
          retryRecordRef.current = saved;
        }
      }

      if (!retryGeneration && !insertedRecordId) throw new Error('The saved case could not be found for document generation.');
      payload.recordId = insertedRecordId;
      payload.serialNo = retryGeneration ? lastSavedSerialNo : '';

      if (openHtmlStudioOnly && insertedRecordId) {
        setProgressPercent(100);
        setProgressLabel('Opening HTML Doc Studio');
        setStatusType('success');
        setStatusMsg(`Case saved to database (${formatCaseReference(selectionMenu, clientCode, caseNo)}). Opening HTML Doc Studio for TM-1 & TM-48...`);
        setGenerationPending(false);
        router.push(`/doc-studio?caseId=${encodeURIComponent(String(insertedRecordId))}&doc=both`);
        return;
      }

      setProgressPercent(60);
      setProgressLabel('Generating documents via Google Apps Script');

      let data: any = null;
      try {
        const res = await requestWithTransfer('/api/applications', payload, progress => {
          if (progress.phase === 'upload') {
            setProgressPercent(60 + Math.round(progress.completed / progress.total * 10));
            setProgressLabel(`Sending case files (${progress.completed}/${progress.total})`);
          } else if (progress.phase === 'execute') {
            setProgressPercent(75); setProgressLabel('Checking saved case and generating documents');
          } else {
            setProgressPercent(85); setProgressLabel('Receiving the checked response');
          }
        });

        setProgressPercent(85);
        setProgressLabel('Processing response');

        const text = await res.text();
        try {
          data = JSON.parse(text);
        } catch {}

        if (res.ok && data && data.ok === true) {
          setProgressPercent(100);
          setProgressLabel('Completed');

          setStatusType('success');
          if (recordSavedToSupabase && insertedRecordId) {
            // addRecord already saves new cases as IN REVIEW. Do not route this
            // same-state confirmation through the forward-transition RPC.
            setStatus('IN REVIEW');
            payload.status = 'IN REVIEW';
          }
          setStatusMsg(`Documents generated and saved successfully for ${formatCaseReference(selectionMenu, clientCode, caseNo)}.`);
          notifyResult(true, `${payload.folder} — saved case and generated documents.`);
          setGenerationPending(false);
          try {
            sessionStorage.setItem('brandex_generation_receipt', JSON.stringify({
              id: insertedRecordId,
              ref: formatCaseReference(selectionMenu, clientCode, caseNo),
              folder: payload.folder,
              classNo: payload.classNo,
              appName: payload.appName,
              serialNo: data?.serialNo || lastSavedSerialNo || '',
              folderUrl: data?.folderUrl || '',
              tm1Url: data?.tm1Url || '',
              tm48Url: data?.tm48Url || '',
              completedAt: Date.now(),
              seconds: Math.round((performance.now() - startedAt) / 1000),
            }));
          } catch { /* Navigation and saved case remain available when browser storage is blocked. */ }
          router.push(`/records?generatedId=${encodeURIComponent(String(insertedRecordId))}`);
          return;
        } else {
          const errMsg = data?.error || `Google Apps Script returned status ${res.status}`;
          setProgressPercent(0);
          setProgressLabel('Failed — retry available');
          const isDocAuth = data?.code === 'GOOGLE_DOCS_PERMISSION_REQUIRED';
          if (isDocAuth) {
            setPermissionErrorModalOpen(true);
          }
          setStatusType('error');
          setGenerationPending(true);
          const diagnostic = typeof data?.diagnostic === 'string' ? ` Details: ${data.diagnostic}` : '';
          setStatusMsg(recordSavedToSupabase
            ? `Case saved, but document generation failed: ${errMsg}${diagnostic}`
            : `Case was not saved: ${errMsg}`);
          notifyResult(false, recordSavedToSupabase || (retryGeneration && lastSavedToAppsScript)
            ? 'Case saved in database. Apps Script doc generation pending.'
            : 'Case is only in this browser. Apps Script doc generation pending.');
        }
      } catch (scriptErr: any) {
        setProgressPercent(0);
        setProgressLabel('Failed — retry available');
        setStatusType('error');
        setGenerationPending(true);
        setStatusMsg(recordSavedToSupabase
          ? `Case saved, but document generation failed: ${scriptErr.message || 'Service unavailable'}`
          : `Case was not saved: ${scriptErr.message || 'Service unavailable'}`);
        notifyResult(false, recordSavedToSupabase || (retryGeneration && lastSavedToAppsScript)
          ? 'Case saved; document generation failed. Retry is available.'
          : 'Case was not confirmed saved. Review the error before retrying.');
      }
    } catch (err: any) {
      setProgressPercent(0);
      setProgressLabel('Failed — review the error and retry');

      const errText = String(err?.message || err || '');
      const isDuplicateRef = !retryGeneration && /already exists|duplicate case reference|uq_trademark_records_client_series_case/i.test(errText);
      if (isDuplicateRef) {
        setNumberingReload(current => current + 1);
      }
      setStatusType('error');
      setStatusMsg(isDuplicateRef
        ? `❌ Submission error: ${errText} Refreshing the Case No field to the next available number now.`
        : '❌ Submission error: ' + errText);
      notifyResult(false, errText);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    if (new URLSearchParams(window.location.search).has('retryId')) {
      window.location.assign('/trademark-application');
      return;
    }
    retryRecordRef.current = null;
    setRetryImageData('');
    setLogoRemoved(false);
    setLastSavedSerialNo('');
    setLastSavedFolder('');
    setLastSavedToAppsScript(false);
    setGenerationPending(false);
    setLastSavedCaseId(null);
    setLastSavedToSupabase(false);
    setCaseNo('');
    setNumberingError('');
    clearApplicant();
    setApplicantSearch('');
    setFolder('');
    setTm('');
    onClassChange('3');
    setAppType('');
    setAppName('');
    setAppSo('');
    setAppCnic('');
    setYear('2023');
    setFilingDate(getTodayDateInputValue());
    setAppTrade('');
    setAppAdd('');
    setStatus('IN REVIEW');
    setTrackingId('');
    setNoImg('');
    setPreviewSrc(null);
    setSelectedFile(null);
    setAdditionalFiles([]);
    setStatusMsg('');
    setStatusType('');
    setShowProgress(false);
    setNumberingReload(current => current + 1);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--black)]">
      <Navbar />

      <div className="mx-auto w-full max-w-[880px] flex-1 p-4 pb-16 sm:p-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="bx-display text-[2rem] tracking-[1px]">{generationPending ? 'Case Documents' : 'Create Case'}</h1>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/clients" className="bx-btn bx-btn-panel px-3.5 py-2 text-[0.72rem] no-underline">
              Manage Clients
            </Link>
            <Link href="/records" className="bx-btn bx-btn-panel px-3.5 py-2 text-[0.72rem] no-underline">
              Record View &amp; Timeline
            </Link>
            <Link href="/" className="bx-btn bx-btn-panel px-3.5 py-2 text-[0.72rem] no-underline">
              ← Back to CMS
            </Link>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="mb-6 flex flex-wrap gap-2.5">
          {CATEGORIES.map(cat => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`bx-btn px-4 py-2.5 text-[0.75rem] ${selectedCategory === cat.id ? 'bx-btn-primary' : 'bx-btn-panel'}`}
            >
              {cat.name} {cat.placeholder ? '(Soon)' : ''}
            </button>
          ))}
        </div>

        {retryForm === 'loading' ? (
          <p role="status" className="font-['DM_Mono',monospace] text-sm text-[var(--muted)]">Loading case form…</p>
        ) : retryForm === 'unavailable' ? (
          <button type="button" onClick={() => window.location.reload()} className="bx-btn bx-btn-secondary px-4 py-2 text-xs">
            Reload saved case
          </button>
        ) : selectedCategory !== 'INITIAL' ? (
          <div className="bx-card p-8 text-center">
            <h2 className="bx-display mb-2 text-[1.8rem]">{CATEGORIES.find(c => c.id === selectedCategory)?.name} Module</h2>
            <p className="font-['DM_Mono',monospace] text-[0.85rem] text-[var(--muted)]">This module template is currently under development. Switch to Initial Trademark to use the active generator.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-5">
            <section className="bx-card p-5" aria-labelledby="client-account-title">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--black)] pb-2">
                <h2 id="client-account-title" className="bx-display text-[1.25rem]">1. Client Account</h2>
                <Link href="/clients" className="text-xs font-bold text-[var(--accent)] hover:underline">+ Add New Client to Directory</Link>
              </div>
              <p className="mb-2 text-xs">The client account sets the case reference and Drive destination, not the legal applicant.</p>
              {selectedClientId ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">{selectedClientPrefix}-{clientCode.padStart(3, '0')} · {selectedClientName || 'Saved client'}</p>
                  {!generationPending && <button type="button" className="bx-btn bx-btn-panel px-3 py-1.5 text-xs" onClick={() => handleClientSelect('')}>Change client</button>}
                </div>
              ) : (
                <>
                  <label htmlFor="client-account-search" className="bx-label text-xs">Search by code, name or city</label>
                  <input id="client-account-search" className="bx-input mt-1 w-full p-2.5" type="search" value={clientSearch} placeholder="e.g. A005 or Islamabad"
                    disabled={clientsLoading || !!clientsLoadError || generationPending} onChange={e => setClientSearch(e.target.value)} />
                  {clientsLoading && <p role="status" className="mt-2 text-xs">Loading client accounts…</p>}
                  {clientsLoadError && <div role="alert" className="mt-2 text-xs">{clientsLoadError} <button type="button" className="font-bold underline"
                    onClick={() => { setClientsLoading(true); setClientsLoadError(''); setClientsReload(value => value + 1); }}>Retry</button></div>}
                  {!clientsLoading && !clientsLoadError && !generationPending && (() => {
                    const matches = savedClients.filter(client => matchesClientSearch(client, clientSearch));
                    return <>
                      <p role="status" className="mt-2 text-xs">{matches.length ? (matches.length > 8 ? 'Showing 8 of ' + matches.length + '. Type to narrow your search.' : matches.length + ' client accounts found.') : 'No client account found.'}</p>
                      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                        {matches.slice(0, 8).map(client => (
                          <li key={client.id}>
                            <button type="button" className="bx-btn bx-btn-panel w-full break-words px-3 py-1.5 text-left text-xs" onClick={() => handleClientSelect(String(client.id))}>
                              {client.client_prefix || 'PREFIX NEEDED'}-{String(client.client_code).padStart(3, '0')} · {client.client_name}
                              {client.city ? ' · ' + client.city : ''}{client.trading_as ? ' · ' + client.trading_as : ''}{client.father_name ? ' · S/O ' + client.father_name : ''}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>;
                  })()}
                </>
              )}
            </section>

            {/* Card 1: Case References */}
            <div className="bx-card p-5">
              <div className="bx-display mb-4 border-b-2 border-[var(--black)] pb-2 text-[1.25rem]">
                Case Reference &amp; Menu
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Selection Menu <span className="text-[var(--accent)]">*</span>
                  </label>
                  <select
                    required
                    value={selectionMenu}
                    disabled={seriesLoading || !!seriesLoadError || (seriesOptions.every(item => !item.is_active) && !generationPending)}
                    onChange={e => {
                      handleSeriesChange(e.target.value);
                    }}
                    className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.9rem] font-bold uppercase"
                  >
                    {seriesLoading && <option value={selectionMenu}>Loading shared series…</option>}
                    {!seriesLoading && seriesOptions.filter(item => item.is_active || (generationPending && item.series_code === selectionMenu)).map(item => (
                      <option key={item.id} value={item.series_code}>{item.series_code}{item.is_active ? '' : ' (inactive — existing case)'}</option>
                    ))}
                  </select>
                  {seriesLoadError && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p role="alert" className="text-xs font-semibold text-[var(--danger)]">{seriesLoadError}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setSeriesLoading(true);
                          setSeriesLoadError('');
                          setStatusMsg('');
                          setStatusType('');
                          setSeriesReload(current => current + 1);
                        }}
                        className="cursor-pointer text-xs font-bold underline"
                      >
                        Retry shared series
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Client Code (3 Digits) <span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={3}
                    placeholder="Select a client first"
                    value={clientCode}
                    onChange={e => {
                      const code = e.target.value.replace(/\D/g, '').slice(0, 3);
                      setClientCode(code);
                      if (selectedClientId) {
                        const selected = savedClients.find(c => String(c.id) === selectedClientId);
                        const selectedNormalized = String(selected?.client_code || '').replace(/\D/g, '').padStart(3, '0');
                        if (!code || (code.length === 3 && code.padStart(3, '0') !== selectedNormalized)) {
                          setSelectedClientId('');
                          setSelectedClientName('');
                          setSelectedClientPrefix('A');
                          setSelectedClientCity('');
                          setSelectedClientFolderReference('');
                        }
                      }
                    }}
                    className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.9rem] font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Case No (Auto 3 Digits) <span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={3}
                    placeholder="001"
                    value={caseNo}
                    disabled={numberingLoading}
                    onChange={e => setCaseNo(e.target.value.replace(/\D/g, '').slice(0, 3))}
                    className="bx-input w-full bg-[var(--bg-alt)] p-2.5 font-['DM_Mono',monospace] text-[0.9rem] font-bold uppercase"
                  />
                  {numberingLoading && <p role="status" className="mt-1 text-xs text-[var(--muted)]">Checking the next case number…</p>}
                  {numberingError && <p role="alert" className="mt-1 text-xs text-[var(--danger)]">{numberingError}</p>}
                </div>
              </div>
              <div className="mt-3 font-['DM_Mono',monospace] text-sm text-[var(--black)]">
                Case Reference Preview: <strong className="text-[var(--accent)]">{formatCaseReference(selectionMenu, clientCode, caseNo) || '—'}</strong>
              </div>
            </div>

            {/* Card 2: Case Information */}
            <div className="bx-card p-5">
              <div className="bx-display mb-4 border-b-2 border-[var(--black)] pb-2 text-[1.25rem]">
                Case Information &amp; Trademark Acknowledgment
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Case / Mark Name <span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="HUSNA BEAUTY SOAP"
                    value={folder}
                    onChange={e => setFolder(e.target.value.toUpperCase())}
                    className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                  />
                  <p className="mt-1 text-[0.68rem] text-[var(--muted)]">Same mark name is allowed across different Class or Case No.</p>
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Trademark No <span className="text-[0.65rem] text-[var(--muted)] normal-case">(Acknowledgment stage - optional)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="E.G. 123456 (OPTIONAL)"
                    value={tm}
                    onChange={e => setTm(e.target.value.toUpperCase())}
                    className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.9rem] uppercase"
                  />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Class <span className="text-[var(--accent)]">*</span>
                  </label>
                  <select
                    required
                    value={classNo}
                    onChange={e => onClassChange(e.target.value)}
                    className="bx-input w-full cursor-pointer p-2.5 font-['DM_Mono',monospace] text-[0.9rem] font-bold uppercase"
                  >
                    <option value="">-- SELECT CLASS (1–45) --</option>
                    {classList.map(c => (
                      <option key={c.n} value={c.n}>
                        {c.n}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Workflow Status <span className="text-[var(--accent)]">*</span>
                  </label>
                  <select
                    required
                    value={status}
                    disabled={generationPending}
                    onChange={e => setStatus(e.target.value)}
                    className="bx-input w-full cursor-pointer p-2.5 font-['DM_Mono',monospace] text-[0.9rem] font-bold uppercase"
                  >
                    {(generationPending ? [status] : WORKFLOW_STATUSES).map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <label className="bx-label text-[0.75rem]">
                      Class Description / Specification of Services
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setClassDescEditable(!classDescEditable)}
                        className="bx-btn-icon bg-[var(--bg-alt)] px-2 py-0.5 font-['DM_Mono',monospace] text-[0.65rem] font-bold uppercase hover:bg-white"
                      >
                        ✏️ {classDescEditable ? 'Lock' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveClassDesc}
                        className="bx-btn-icon bg-[var(--danger-soft)] px-2 py-0.5 font-['DM_Mono',monospace] text-[0.65rem] font-bold text-[var(--danger)] uppercase"
                      >
                        🗑️ Clear
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    readOnly={!classDescEditable}
                    value={classDesc}
                    onChange={e => setClassDesc(e.target.value.toUpperCase())}
                    placeholder="SELECT A CLASS ABOVE OR TYPE MANUALLY"
                    className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.85rem] uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Application Type <span className="text-[var(--accent)]">*</span>
                  </label>
                  <select
                    required
                    value={appType}
                    onChange={e => setAppType(e.target.value)}
                    className="bx-input w-full cursor-pointer p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                  >
                    <option value="" disabled>Select application type</option>
                    <option value="SOLE PROPRIETOR">SOLE PROPRIETOR</option>
                    <option value="PARTNERS">PARTNERS</option>
                    <option value="A PAKISTANI COMPANY">COMPANY</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Card 3: Applicant Details */}
            <div className="bx-card p-5">
              <h2 className="bx-display mb-4 border-b-2 border-[var(--black)] pb-2 text-[1.25rem]">2. Legal Applicant</h2>
              {!generationPending && selectedClientId && (
                <div className="mb-4 space-y-2">
                  <p className="text-xs">These details go on TM-1 and TM-48. A new applicant can be reused once this case is saved.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="bx-btn bx-btn-panel px-3 py-1.5 text-xs" onClick={selectClientAsApplicant}>Use client as applicant</button>
                    <button type="button" className="bx-btn bx-btn-panel px-3 py-1.5 text-xs" onClick={clearApplicant}>Enter new applicant</button>
                  </div>
                  <label htmlFor="client-applicant-search" className="bx-label text-xs">Search this client’s previous applicants</label>
                  <input id="client-applicant-search" className="bx-input w-full p-2.5" type="search" value={applicantSearch} placeholder="Search name, trading name or case ref"
                    onChange={e => setApplicantSearch(e.target.value)} />
                  {applicantChoicesFor !== selectedClientId ? <p role="status" className="text-xs">Loading previous applicants…</p> :
                    applicantChoicesError ? (
                      <p role="alert" className="text-xs">{applicantChoicesError} <button type="button" className="font-bold underline"
                        onClick={() => { setApplicantChoicesFor(''); setApplicantChoicesError(''); setApplicantReload(value => value + 1); }}>Retry</button></p>
                    ) : (() => {
                      const matches = applicantChoices.filter(candidate => matchesApplicantSearch(candidate, applicantSearch));
                      return <>
                        <p role="status" className="text-xs">{matches.length > 6 ? 'Showing 6 of ' + matches.length + '. Type to narrow.' : matches.length === 0 ? 'No matching previous applicant.' : matches.length + ' matching applicant choices.'}</p>
                        <ul className="grid gap-2 sm:grid-cols-2">
                          {matches.slice(0, 6).map(candidate => <li key={candidate.id}>
                            <button type="button" onClick={() => void selectPreviousApplicant(candidate)} className="bx-btn bx-btn-panel w-full break-words px-3 py-1.5 text-left text-xs">
                              {candidate.name}{candidate.fatherName ? ' · S/O ' + candidate.fatherName : ''}{candidate.tradingAs ? ' · ' + candidate.tradingAs : ''} · {candidate.caseReference}
                            </button>
                          </li>)}
                        </ul>
                      </>;
                    })()}
                  {applicantLoading && <p role="status" className="text-xs">Loading applicant details…</p>}
                  {applicantError && <p role="alert" className="text-xs">{applicantError}</p>}
                  {applicantSource && <p role="status" className="text-xs">Applicant source: {applicantSource}. Verify the details and dates before saving.</p>}
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Applicant Name <span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={appName}
                    readOnly={!!applicantSource}
                    onChange={e => setAppName(e.target.value.toUpperCase())}
                    className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                  />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">Fathers Name</label>
                  <input
                    type="text"
                    value={appSo}
                    onChange={e => setAppSo(e.target.value.toUpperCase())}
                    className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                  />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">CNIC No</label>
                  <input
                    type="text"
                    placeholder="37405-1234567-9"
                    value={appCnic}
                    onChange={handleCnicInput}
                    className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.9rem]"
                  />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    E-Stamp Issue Date <span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={issueDate}
                    onChange={handleIssueDateChange}
                    suppressHydrationWarning
                    className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.9rem]"
                  />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    E-Stamp Expiry Date <span className="text-[0.65rem] text-[var(--muted)] normal-case">(auto = issue +7 days)</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={expiryDate}
                    suppressHydrationWarning
                    className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.9rem] uppercase"
                  />
                </div>
                <div>
                  <label htmlFor="application-filing-date" className="bx-label mb-1 block text-[0.75rem]">Application Filing Date <span className="text-[0.65rem] text-[var(--muted)] normal-case">(optional)</span></label>
                  <input id="application-filing-date" type="date" value={filingDate} onChange={event => setFilingDate(event.target.value)} className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.9rem]" />
                </div>
                <div className="sm:col-span-2">
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Business Name / Trading As <span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={appTrade}
                    onChange={e => setAppTrade(e.target.value.toUpperCase())}
                    className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="bx-label mb-1 block text-[0.75rem]">Applicant Address</label>
                  <textarea
                    rows={2}
                    value={appAdd}
                    onChange={e => setAppAdd(e.target.value.toUpperCase())}
                    className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.85rem] uppercase"
                  />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    USING Year / Since <span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    list="yearList"
                    value={year}
                    onChange={e => setYear(e.target.value)}
                    className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.9rem]"
                  />
                  <datalist id="yearList">
                    <option value="2020" />
                    <option value="2021" />
                    <option value="2022" />
                    <option value="2023" />
                    <option value="2024" />
                    <option value="2025" />
                    <option value="2026" />
                    <option value="2027" />
                    <option value="2028" />
                  </datalist>
                </div>
              </div>
            </div>

            {/* Card 4: Law Firm / Consultant & Dispatch Tracking */}
            <div className="bx-card p-5">
              <div className="bx-display mb-4 border-b-2 border-[var(--black)] pb-2 text-[1.25rem]">
                Law Firm / Consultant &amp; Dispatch Tracking
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label htmlFor="law-firm-select" className="bx-label text-[0.75rem]">
                      Law Firm / Consultant <span className="text-[var(--accent)]">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setConEditable(!conEditable)}
                      className="bx-btn-icon bg-[var(--bg-alt)] px-2 py-0.5 font-['DM_Mono',monospace] text-[0.65rem] font-bold uppercase hover:bg-white"
                    >
                      ✏️ {conEditable ? 'Preset List' : 'Custom Edit'}
                    </button>
                  </div>
                  {conEditable ? (
                    <input
                      id="law-firm-select"
                      type="text"
                      value={conName}
                      onChange={e => setConName(e.target.value.toUpperCase())}
                      className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                    />
                  ) : (
                    <select
                      id="law-firm-select"
                      required
                      value={conName.toUpperCase()}
                      onChange={e => {
                        const selectedName = e.target.value.toUpperCase();
                        setConName(selectedName);
                        const match = CONSULTANT_DATA.find(c => c.name.toUpperCase() === selectedName);
                        if (match) setConAdd(match.addr.toUpperCase());
                      }}
                      className="bx-input w-full cursor-pointer p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                    >
                      {conName && !CONSULTANT_DATA.some(c => c.name.toUpperCase() === conName.toUpperCase()) && (
                        <option value={conName.toUpperCase()}>{conName.toUpperCase()} (Custom)</option>
                      )}
                      {CONSULTANT_DATA.map(c => (
                        <option key={c.name} value={c.name.toUpperCase()}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.75rem]">Law Firm Address</label>
                  <input
                    type="text"
                    readOnly={!conEditable}
                    value={conAdd}
                    onChange={e => setConAdd(e.target.value.toUpperCase())}
                    className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="bx-label mb-1 block text-[0.75rem]">
                    Dispatch Tracking ID
                  </label>
                  <input
                    type="text"
                    placeholder="E.G. TCS-TRK-982341"
                    value={trackingId}
                    onChange={e => setTrackingId(e.target.value.toUpperCase())}
                    className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.9rem] uppercase"
                  />
                </div>
              </div>
            </div>

            {/* Card 5: Trademark Image & Multiple Document Uploads */}
            <div className="bx-card p-5">
              <div className="bx-display mb-4 border-b-2 border-[var(--black)] pb-2 text-[1.25rem]">
                Trademark Logo &amp; Supporting Documents (PDFs, Scans)
              </div>
              <div
                onClick={() => fileInputRef.current?.click()}
                className="mb-4 cursor-pointer rounded-[4px] border-2 border-dashed border-[var(--black)] bg-[var(--bg-alt)] p-6 text-center transition-colors hover:bg-[var(--bg)]"
              >
                <p className="font-['DM_Mono',monospace] text-[0.85rem] font-bold">Click or Drag &amp; Drop Logo Image Here</p>
                <p className="mt-1 font-['DM_Mono',monospace] text-[0.68rem] text-[var(--muted)]">PNG or JPEG · Maximum 2 MB</p>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/png,image/jpeg"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {previewSrc && (
                  <Image
                    src={previewSrc}
                    alt="Preview"
                    width={128}
                    height={128}
                    className="mx-auto mt-3 max-h-32 border-2 border-[var(--black)] bg-white object-contain"
                    referrerPolicy="no-referrer"
                    unoptimized
                  />
                )}
              </div>

              {previewSrc && <button type="button" onClick={() => { setSelectedFile(null); setRetryImageData(''); setPreviewSrc(null); setLogoRemoved(true); setNoImg(''); }} className="mb-3 cursor-pointer text-xs font-bold text-[var(--danger)] underline">Remove logo from this case</button>}

              {/* Multiple Document Upload */}
              <div className="mb-4 rounded-[4px] border-2 border-[var(--black)] bg-white p-4">
                <label className="bx-label mb-2 block text-[0.75rem]">
                  Attach Additional Documents (PDFs, scans, XLS/XLSX spreadsheets)
                </label>
                <input
                  type="file"
                  multiple
                  accept={CASE_ATTACHMENT_ACCEPT}
                  ref={multiFileInputRef}
                  onChange={handleMultipleFilesChange}
                  className="w-full font-['DM_Mono',monospace] text-[0.75rem]"
                />
                {additionalFiles.length > 0 && (
                  <ul className="mt-2 font-['DM_Mono',monospace] text-[0.75rem] font-bold text-[var(--accent4)]">
                    {additionalFiles.map((f, i) => (
                      <li key={i}>✓ {f.name} ({(f.size / 1024).toFixed(1)} KB)</li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <label className="bx-label mb-1 block text-[0.75rem]">
                  Fallback Text (If No Image) <span className="text-[var(--accent)]">*</span>
                </label>
                <input
                  type="text"
                  required={!selectedFile && !(generationPending && retryImageData && !logoRemoved)}
                  value={noImg}
                  onChange={e => setNoImg(e.target.value.toUpperCase())}
                  placeholder="Enter the trademark text if no image is attached"
                  className="bx-input w-full p-2.5 font-['Space_Grotesk'] text-[0.9rem] uppercase"
                />
              </div>
            </div>

            {/* Submit buttons */}
            <div className="flex flex-wrap gap-3 sm:gap-4">
              <button
                type="submit"
                disabled={submitting || clientsLoading || !!clientsLoadError || seriesLoading || !!seriesLoadError || (!generationPending && seriesOptions.every(item => !item.is_active))}
                className="bx-btn bx-btn-primary px-6 py-3.5 text-[0.88rem]"
              >
                {submitting ? 'Saving & Generating Case...' : generationPending ? 'Retry Case Documents' : 'Create Case & Generate Documents'}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAndOpenDocStudio()}
                disabled={submitting || clientsLoading || !!clientsLoadError || seriesLoading || !!seriesLoadError || (!generationPending && seriesOptions.every(item => !item.is_active))}
                className="bx-btn bx-btn-teal px-5 py-3.5 text-[0.85rem]"
              >
                <Printer className="h-4 w-4" />
                Save &amp; Open HTML Doc Studio
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="bx-btn bx-btn-panel px-6 py-3.5 text-[0.88rem]"
              >
                Reset Case Form
              </button>
            </div>
          </form>
        )}

        {/* Progress bar */}
        {showProgress && (
          <div className="bx-card-sm mt-6 p-4">
            <div className="mb-2 flex justify-between font-['DM_Mono',monospace] text-[0.8rem] font-bold">
              <span>{progressLabel}</span>
              <span className="tabular-nums">{progressPercent}%</span>
            </div>
            <div role="progressbar" aria-label={progressLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent} className="h-4 w-full overflow-hidden border-2 border-[var(--black)] bg-[var(--bg-alt)]">
              <div
                className="h-full bg-[var(--accent4)] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Status box */}
        {statusMsg && (
          <div
            className={`mt-6 border-[3px] p-5 font-['Space_Grotesk'] text-[0.95rem] font-medium shadow-[5px_5px_0_#0C0C0C] ${statusType === 'success'
              ? 'bx-alert-success'
              : statusType === 'error'
                ? 'bx-alert-error'
                : 'bx-alert-warning'
              }`}
          >
            <div role={statusType === 'error' ? 'alert' : 'status'} aria-live="polite">{statusMsg}</div>
            {lastSavedCaseId && statusType === 'error' && (
              <div className="mt-3">
                <Link
                  href={`/doc-studio?caseId=${encodeURIComponent(String(lastSavedCaseId))}&doc=both`}
                  className="bx-btn bx-btn-teal px-4 py-2 text-xs no-underline"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Generate TM-1 &amp; TM-48 Offline in HTML Doc Studio →
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Apps Script Permission Authorization Guide Modal */}
        {permissionErrorModalOpen && (
          <div className="bx-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="bx-modal max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5 text-[var(--black)] sm:p-6">
              {/* Header */}
              <div className="mb-4 flex items-start justify-between border-b-2 border-[var(--black)] pb-3">
                <div>
                  <div className="bx-badge mb-1.5 bg-[var(--accent3)] px-2 py-0.5 text-[0.7rem] text-[var(--black)]">
                    <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent)]" />
                    ACTION REQUIRED: GOOGLE DOCS SCOPE
                  </div>
                  <h3 className="bx-display text-[1.8rem]">
                    Authorize Google Apps Script Permissions
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPermissionErrorModalOpen(false)}
                  className="bx-btn-icon bg-[var(--bg-alt)] p-1.5 hover:bg-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Status Note */}
              <div className="bx-alert-success mb-4 p-3 font-['Space_Grotesk'] text-[0.85rem]">
                <strong className="font-bold">Good news:</strong> Your case <strong>{lastSavedFolder || folder || 'Trademark Case'}</strong> (Client {clientCode} · Case #{caseNo}) has a copy saved in this browser. You can view it in this browser&apos;s Records Dashboard.
              </div>

              <p className="mb-4 font-['Space_Grotesk'] text-[0.88rem] leading-relaxed">
                To auto-generate live <strong>TM-1</strong> and <strong>TM-48</strong> Google Docs in your Drive folder, Google requires you to grant the <code className="border border-[var(--black)] bg-[var(--bg-alt)] px-1 py-0.5 font-['DM_Mono',monospace] text-[0.8rem]">https://www.googleapis.com/auth/documents</code> OAuth permission to your Apps Script deployment.
              </p>

              {/* 4 Steps */}
              <div className="mb-6 space-y-4">
                {/* Step 1 */}
                <div className="rounded-[4px] border-2 border-[var(--black)] bg-white p-3.5 shadow-[3px_3px_0_#0C0C0C]">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="bx-badge bg-[var(--accent)] px-2 py-0.5 text-[0.75rem] text-white">
                      STEP 1
                    </span>
                    <a
                      href="https://script.google.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 font-['DM_Mono',monospace] text-[0.72rem] font-bold text-[var(--accent)] underline"
                    >
                      Open Google Apps Script <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="mb-1 text-[0.85rem] font-bold">Open your Apps Script Project</p>
                  <p className="text-[0.8rem] text-[var(--muted)]">
                    Open your Brandex mailmerge project at script.google.com. On the left sidebar, click <strong>Project Settings (⚙️)</strong> and check <strong>&quot;Show &apos;appsscript.json&apos; manifest file in editor&quot;</strong>.
                  </p>
                </div>

                {/* Step 2 */}
                <div className="rounded-[4px] border-2 border-[var(--black)] bg-white p-3.5 shadow-[3px_3px_0_#0C0C0C]">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="bx-badge bg-[var(--accent2)] px-2 py-0.5 text-[0.75rem] text-white">
                      STEP 2
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const manifestContent = JSON.stringify({
                          timeZone: "Asia/Karachi",
                          dependencies: {},
                          exceptionLogging: "STACKDRIVER",
                          runtimeVersion: "V8",
                          oauthScopes: [
                            "https://www.googleapis.com/auth/documents",
                            "https://www.googleapis.com/auth/drive"
                          ]
                        }, null, 2);
                        navigator.clipboard.writeText(manifestContent);
                        setCopiedManifest(true);
                        setTimeout(() => setCopiedManifest(false), 2000);
                      }}
                      className="bx-btn-icon flex items-center gap-1 bg-[var(--panel)] px-2.5 py-1 font-['DM_Mono',monospace] text-[0.72rem] font-bold hover:bg-white"
                    >
                      {copiedManifest ? <Check className="h-3 w-3 text-[var(--accent4)]" /> : <Copy className="h-3 w-3" />}
                      {copiedManifest ? 'Copied Manifest!' : 'Copy appsscript.json'}
                    </button>
                  </div>
                  <p className="mb-1 text-[0.85rem] font-bold">Verify appsscript.json Manifest</p>
                  <p className="text-[0.8rem] text-[var(--muted)]">
                    Switch to the Editor tab (<code className="font-['DM_Mono',monospace] text-xs">&lt; &gt;</code>), click <strong>appsscript.json</strong>, and ensure <code className="font-['DM_Mono',monospace] text-xs">&quot;https://www.googleapis.com/auth/documents&quot;</code> is listed in <code className="font-['DM_Mono',monospace] text-xs">oauthScopes</code>.
                  </p>
                </div>

                {/* Step 3 */}
                <div className="rounded-[4px] border-2 border-[var(--black)] bg-white p-3.5 shadow-[3px_3px_0_#0C0C0C]">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <span className="bx-badge bg-[var(--accent3)] px-2 py-0.5 text-[0.75rem] text-[var(--black)]">
                      STEP 3
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const snippet = `function authorizeScript() {\n  var response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', {\n    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },\n    muteHttpExceptions: true\n  });\n  if (response.getResponseCode() !== 200) throw new Error('Drive API authorization check failed (HTTP ' + response.getResponseCode() + ').');\n  JSON.parse(response.getContentText());\n  var doc = DocumentApp.create("Brandex_Permission_Check_Temp");\n  DriveApp.getFileById(doc.getId()).setTrashed(true);\n  Logger.log("✅ Docs, Drive, and external request permissions authorized!");\n}`;
                        navigator.clipboard.writeText(snippet);
                        setCopiedScript(true);
                        setTimeout(() => setCopiedScript(false), 2000);
                      }}
                      className="bx-btn-icon flex items-center gap-1 bg-[var(--panel)] px-2.5 py-1 font-['DM_Mono',monospace] text-[0.72rem] font-bold hover:bg-white"
                    >
                      {copiedScript ? <Check className="h-3 w-3 text-[var(--accent4)]" /> : <Copy className="h-3 w-3" />}
                      {copiedScript ? 'Copied Function!' : 'Copy authorizeScript'}
                    </button>
                  </div>
                  <p className="mb-1 text-[0.85rem] font-bold">Run authorizeScript to grant Preview Google permissions</p>
                  <p className="text-[0.8rem] text-[var(--muted)]">
                    In <strong>Code.gs</strong>, select <strong>authorizeScript</strong> in the toolbar dropdown and click <strong>Run</strong>. When Google prompts &quot;Authorization required&quot;, click:
                    <br />
                    <span className="font-semibold text-[var(--black)]">Review permissions → Select Google Account → Advanced → Go to Brandex (unsafe) → Allow</span>.
                  </p>
                </div>

                {/* Step 4 */}
                <div className="rounded-[4px] border-2 border-[var(--black)] bg-[var(--accent3-soft)] p-3.5 shadow-[3px_3px_0_#0C0C0C]">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="bx-badge bg-[var(--black)] px-2 py-0.5 text-[0.75rem] text-[var(--panel)]">
                      STEP 4 · CRITICAL
                    </span>
                  </div>
                  <p className="mb-1 text-[0.85rem] font-bold">Deploy as a &quot;New Version&quot;</p>
                  <p className="text-[0.8rem] text-[var(--black)]/80">
                    In Google Apps Script, web app permissions only update when a new version is created:
                    <br />
                    Click <strong>Deploy → Manage deployments → ✏️ Edit icon</strong>.
                    <br />
                    Change the Version dropdown to <strong>&quot;New version&quot;</strong> and click <strong>Deploy</strong>.
                  </p>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex flex-wrap justify-end gap-3 border-t-2 border-[var(--black)] pt-3">
                {lastSavedCaseId && (
                  <Link
                    href={`/doc-studio?caseId=${encodeURIComponent(String(lastSavedCaseId))}&doc=both`}
                    className="bx-btn bx-btn-teal px-4 py-2.5 text-[0.78rem] no-underline"
                  >
                    <Printer className="h-4 w-4" /> Open HTML Doc Studio (No Google Docs)
                  </Link>
                )}
                <Link
                  href="/records"
                  className="bx-btn bx-btn-success px-4 py-2.5 text-[0.78rem] no-underline"
                >
                  <ArrowRight className="h-4 w-4" /> Go to Records Dashboard
                </Link>
                <button
                  type="button"
                  onClick={() => setPermissionErrorModalOpen(false)}
                  className="bx-btn bx-btn-secondary px-4 py-2.5 text-[0.78rem]"
                >
                  Close &amp; Continue
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <Footer />
    </div>
  );
}
