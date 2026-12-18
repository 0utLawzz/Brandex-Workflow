'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Navbar from '@/app/components/Navbar';
import Footer from '@/app/components/Footer';
import { CLASS_DATA, CONSULTANT_DATA } from '@/lib/data';
import type { ClientProfile, RecordItem } from '@/lib/standalone-db';
import { supabaseDB } from '@/lib/supabase-db';
import { formatCaseReference } from '@/lib/case-reference';
import { caseLogoSource } from '@/lib/asset-url';
import { isDisplayableCase } from '@/lib/record-visibility';
import {
  buildClientDirectoryFixedHtml,
  buildClientDirectoryFixedWordDoc,
  buildTmDocumentHtml,
  buildTmDownloadFilename,
  buildTmWordDoc,
  createBlankTmDocData,
  generateEStampSerial,
  mapRecordToTmDocData,
  resolveClassMetadata,
} from '@/lib/doc-studio/templates';
import {
  DEFAULT_RENDER_OPTIONS,
  FONT_FAMILIES,
  PAPER_SIZES,
  type FontFamilyId,
  type PaperSizeId,
  type TmDocData,
  type TmDocumentType,
  type TmRenderOptions,
} from '@/lib/doc-studio/types';
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  FileText,
  Maximize2,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';

type ZoomMode = 'fit' | '75' | '100';
type SectionKey = 'case' | 'applicant' | 'legal' | 'layout';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read image data'));
    reader.readAsDataURL(blob);
  });
}

export default function TmDocStudio() {
  const searchParams = useSearchParams();
  const initialCaseIdParam = searchParams.get('caseId');
  const initialDocParam = searchParams.get('doc');
  const initialAutoPrint = searchParams.get('autoprint') === '1';

  const [docType, setDocType] = useState<TmDocumentType>(() => {
    if (initialDocParam === 'tm1' || initialDocParam === 'tm48' || initialDocParam === 'both') {
      return initialDocParam;
    }
    return 'both';
  });

  const [docData, setDocData] = useState<TmDocData>(() => createBlankTmDocData());
  const [renderOptions, setRenderOptions] = useState<TmRenderOptions>(DEFAULT_RENDER_OPTIONS);

  const [cases, setCases] = useState<RecordItem[]>([]);
  const [loadingCases, setLoadingCases] = useState(true);
  const [casesError, setCasesError] = useState('');
  const [caseSearch, setCaseSearch] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState<string>(initialCaseIdParam || '');
  const [loadingCaseDetail, setLoadingCaseDetail] = useState(false);

  const [openSection, setOpenSection] = useState<SectionKey>('case');
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [previewWidthPx, setPreviewWidthPx] = useState(640);
  const [notice, setNotice] = useState('');
  const [exportingClients, setExportingClients] = useState(false);

  const previewContainerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const modalIframeRef = useRef<HTMLIFrameElement>(null);
  const logoUploadRef = useRef<HTMLInputElement>(null);
  const autoLoadedCaseRef = useRef<string | null>(null);
  const autoPrintTriggeredRef = useRef(false);
  const cachedClientsRef = useRef<ClientProfile[] | null>(null);

  // Measure live preview stage for responsive Fit scaling
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setPreviewWidthPx(Math.max(280, rect.width - 28));
      }
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load case summaries from Supabase for quick selection
  const loadCaseList = async () => {
    setLoadingCases(true);
    setCasesError('');
    try {
      const result = await supabaseDB.getRecords({ includeImageData: false });
      if (result.error) throw new Error(result.error);
      setCases(result.records.filter(isDisplayableCase));
    } catch (err) {
      setCasesError(err instanceof Error ? err.message : 'Cases could not be loaded.');
    } finally {
      setLoadingCases(false);
    }
  };

  useEffect(() => {
    void loadCaseList();
  }, []);

  // Select a case and hydrate full details + inline base64 logo
  const handleSelectCase = async (idStr: string) => {
    setSelectedCaseId(idStr);
    if (!idStr) {
      setDocData(createBlankTmDocData());
      return;
    }
    const id = Number(idStr);
    if (!Number.isSafeInteger(id) || id < 1) return;

    setLoadingCaseDetail(true);
    setNotice('');
    try {
      const fullRecord = await supabaseDB.getRecord(id);
      const fallbackSummary = cases.find(c => c.id === id);
      const sourceRecord = fullRecord || fallbackSummary;
      if (!sourceRecord) {
        setNotice('Selected case record was not found.');
        return;
      }

      const mapped = mapRecordToTmDocData(sourceRecord);

      // If image is stored as a relative /api/case-image URL or Drive-backed URL, inline as base64
      // so standalone HTML/Word downloads include the trademark artwork offline.
      if (mapped.imgSrc && !mapped.imgSrc.startsWith('data:')) {
        try {
          const fetchUrl = caseLogoSource(sourceRecord.id, sourceRecord.img) || mapped.imgSrc;
          if (fetchUrl.startsWith('/')) {
            const resp = await fetch(fetchUrl, { credentials: 'same-origin' });
            if (resp.ok) {
              const blob = await resp.blob();
              if (blob.type.startsWith('image/')) {
                mapped.imgSrc = await blobToDataUrl(blob);
              }
            }
          }
        } catch {
          // Keep original URL if inline conversion fails
        }
      }

      setDocData(mapped);
      setNotice(`Loaded ${formatCaseReference(mapped.selectionMenu, mapped.clientCode, mapped.caseNo)} · ${mapped.folder}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not load full case record.');
    } finally {
      setLoadingCaseDetail(false);
    }
  };

  // Auto-load ?caseId= from URL once cases or mount finishes
  useEffect(() => {
    if (!initialCaseIdParam || autoLoadedCaseRef.current === initialCaseIdParam) return;
    autoLoadedCaseRef.current = initialCaseIdParam;
    void handleSelectCase(initialCaseIdParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCaseIdParam]);

  const filteredCases = useMemo(() => {
    const q = caseSearch.trim().toLowerCase();
    if (!q) return cases.slice(0, 120);
    return cases
      .filter(r =>
        [
          formatCaseReference(r.selectionMenu || '', r.clientCode || '', r.caseNo || ''),
          r.folder,
          r.appName,
          r.appTrade,
          r.tm,
          r.classNo,
        ].some(val => String(val || '').toLowerCase().includes(q))
      )
      .slice(0, 120);
  }, [cases, caseSearch]);

  const generatedHtml = useMemo(
    () => buildTmDocumentHtml(docType, docData, renderOptions),
    [docType, docData, renderOptions]
  );

  // Build snapshot HTML respecting any inline contenteditable edits inside the active preview iframe
  const getExportHtml = (forWord = false): string => {
    const activeIframe = fullscreenOpen ? modalIframeRef.current : iframeRef.current;
    const iframeDoc = activeIframe?.contentDocument;

    if (iframeDoc && iframeDoc.querySelector('.doc-stack')) {
      const clone = iframeDoc.documentElement.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[contenteditable]').forEach(node => {
        node.removeAttribute('contenteditable');
        node.removeAttribute('spellcheck');
      });
      let serialized = '<!DOCTYPE html>\n' + clone.outerHTML;
      if (forWord) {
        serialized = serialized
          .replace(
            '<html lang="en">',
            '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="en">'
          )
          .replace(
            '</head>',
            `<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->\n</head>`
          );
      }
      return serialized;
    }

    return forWord
      ? buildTmWordDoc(docType, docData, renderOptions)
      : buildTmDocumentHtml(docType, docData, { ...renderOptions, editablePreview: false });
  };

  const tryAutoPrint = () => {
    if (!initialAutoPrint || autoPrintTriggeredRef.current) return;
    if (initialCaseIdParam && (loadingCaseDetail || docData.recordId !== Number(initialCaseIdParam))) return;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    autoPrintTriggeredRef.current = true;
    setTimeout(() => {
      win.focus();
      win.print();
    }, 180);
  };

  useEffect(() => {
    tryAutoPrint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAutoPrint, initialCaseIdParam, loadingCaseDetail, docData.recordId, generatedHtml]);

  const handlePrint = () => {
    const targetIframe = fullscreenOpen ? modalIframeRef.current : iframeRef.current;
    const win = targetIframe?.contentWindow;
    if (win) {
      win.focus();
      win.print();
      return;
    }
    setNotice('Preview is still preparing. Please try Print again in a moment.');
  };

  const handleDownloadHtml = () => {
    const html = getExportHtml(false);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildTmDownloadFilename(docType, docData, 'html');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice(`Downloaded ${a.download}`);
  };

  const handleDownloadWord = () => {
    const docHtml = getExportHtml(true);
    const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildTmDownloadFilename(docType, docData, 'doc');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice(`Downloaded ${a.download}`);
  };

  const handleExportClientFixedSheet = async (format: 'print' | 'html' | 'word') => {
    setExportingClients(true);
    try {
      let clients = cachedClientsRef.current;
      if (!clients) {
        const res = await supabaseDB.getClients();
        if (res.error) throw new Error(res.error);
        clients = res.clients;
        cachedClientsRef.current = clients;
      }
      const options = {
        fontFamily: renderOptions.fontFamily,
        paperSize: renderOptions.paperSize,
      };
      if (format === 'print') {
        const html = buildClientDirectoryFixedHtml(clients, options);
        const frame = document.createElement('iframe');
        frame.style.position = 'fixed';
        frame.style.right = '0';
        frame.style.bottom = '0';
        frame.style.width = '0';
        frame.style.height = '0';
        frame.style.border = '0';
        frame.setAttribute('aria-hidden', 'true');
        frame.onload = () => {
          setTimeout(() => {
            frame.contentWindow?.focus();
            frame.contentWindow?.print();
            setTimeout(() => frame.remove(), 1200);
          }, 120);
        };
        frame.srcdoc = html;
        document.body.appendChild(frame);
        setNotice(`Prepared fixed-column client directory PDF/Print (${clients.length} profiles).`);
      } else if (format === 'html') {
        const html = buildClientDirectoryFixedHtml(clients, options);
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'BrandEx_Client_Directory_Fixed.html';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setNotice(`Downloaded ${a.download} (${clients.length} profiles).`);
      } else {
        const docHtml = buildClientDirectoryFixedWordDoc(clients, options);
        const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'BrandEx_Client_Directory_Fixed.doc';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setNotice(`Downloaded ${a.download} (${clients.length} profiles).`);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Client fixed-column export failed.');
    } finally {
      setExportingClients(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 4 * 1024 * 1024) {
      setNotice('Logo image must be a PNG or JPEG under 4 MB.');
      return;
    }
    const dataUrl = await blobToDataUrl(file);
    setDocData(prev => ({ ...prev, imgSrc: dataUrl }));
  };

  const updateField = <K extends keyof TmDocData>(key: K, value: TmDocData[K]) => {
    setDocData(prev => ({ ...prev, [key]: value }));
  };

  const updateOption = <K extends keyof TmRenderOptions>(key: K, value: TmRenderOptions[K]) => {
    setRenderOptions(prev => ({ ...prev, [key]: value }));
  };

  const handleClassChange = (val: string) => {
    const info = resolveClassMetadata(val);
    setDocData(prev => ({
      ...prev,
      classNo: info.classDigits,
      goodsServices: info.goodsServices,
      classDesc: (info.defaultDesc || prev.classDesc).toUpperCase(),
    }));
  };

  const paperSpec = PAPER_SIZES[renderOptions.paperSize];
  const pageCount = docType === 'both' ? 2 : 1;
  const rawCanvasHeight = paperSpec.heightPx * pageCount + (pageCount === 2 ? 56 : 36);
  const rawCanvasWidth = paperSpec.widthPx + 36;
  const scaleFactor =
    zoomMode === '100'
      ? 1
      : zoomMode === '75'
      ? 0.75
      : Math.min(1, previewWidthPx / rawCanvasWidth);

  const scaledHeight = Math.ceil(rawCanvasHeight * scaleFactor);

  const toggleSection = (key: SectionKey) => {
    setOpenSection(prev => (prev === key ? prev : key));
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--black)]">
      <Navbar />

      <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 pt-3 pb-14 sm:px-6">
        {/* Studio Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="bx-display text-[2.1rem] tracking-[1px]">HTML Document Studio</h1>
            <p className="font-['DM_Mono',monospace] text-xs text-[var(--muted)]">
              Direct TM-1 &amp; TM-48 generation, live inline editing, print-to-PDF, and HTML/Word export without Google Docs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={selectedCaseId ? `/records?caseId=${encodeURIComponent(selectedCaseId)}` : '/trademark-application'}
              className="bx-btn bx-btn-panel px-3.5 py-2 text-xs whitespace-nowrap shrink-0 no-underline"
            >
              {selectedCaseId ? 'Back to Cases' : 'Create New Case'}
            </Link>
            <button
              type="button"
              onClick={handlePrint}
              className="bx-btn bx-btn-primary px-4 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="bx-btn bx-btn-dark px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              HTML
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              className="bx-btn bx-btn-teal px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Word (.doc)
            </button>
          </div>
        </div>

        {/* Document Type Bar + Case Status */}
        <div className="bx-card-sm mb-4 flex flex-wrap items-center justify-between gap-3 p-3">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Document template selector">
            {(
              [
                { id: 'both', label: 'Both (TM-1 + TM-48)' },
                { id: 'tm1', label: 'TM-1 Application' },
                { id: 'tm48', label: 'TM-48 Authorization' },
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={docType === tab.id}
                onClick={() => setDocType(tab.id)}
                className={`bx-btn px-3.5 py-2 text-xs whitespace-nowrap shrink-0 ${
                  docType === tab.id ? 'bx-btn-primary' : 'bx-btn-panel'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-['DM_Mono',monospace] text-xs text-[var(--muted)] tabular-nums">
            <span>
              Ref: <strong className="text-[var(--black)]">{formatCaseReference(docData.selectionMenu, docData.clientCode, docData.caseNo)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Class <strong className="text-[var(--black)]">{docData.classNo}</strong> ({docData.goodsServices})
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {pageCount} {pageCount === 1 ? 'Page' : 'Pages'} · {paperSpec.id}
            </span>
          </div>
        </div>

        {/* Client Fixed-Column Sheet Export Bar (respects selected Studio font & paper size) */}
        <div className="bx-card-sm mb-4 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-alt)] px-3 py-2">
          <div className="flex items-center gap-2 font-['DM_Mono',monospace] text-xs font-semibold text-[var(--black)]">
            <Users className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>Client Fixed-Column Export</span>
            <span className="hidden text-[11px] font-normal text-[var(--muted)] sm:inline">
              (Uses selected font: {FONT_FAMILIES[renderOptions.fontFamily]?.label || renderOptions.fontFamily})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={exportingClients}
              onClick={() => void handleExportClientFixedSheet('print')}
              className="bx-btn bx-btn-panel px-2.5 py-1 text-[11px] whitespace-nowrap shrink-0"
            >
              <Printer className="h-3 w-3" />
              {exportingClients ? 'Loading…' : 'Print / PDF Clients'}
            </button>
            <button
              type="button"
              disabled={exportingClients}
              onClick={() => void handleExportClientFixedSheet('html')}
              className="bx-btn bx-btn-dark px-2.5 py-1 text-[11px] whitespace-nowrap shrink-0"
            >
              <FileCode2 className="h-3 w-3" />
              Clients HTML
            </button>
            <button
              type="button"
              disabled={exportingClients}
              onClick={() => void handleExportClientFixedSheet('word')}
              className="bx-btn bx-btn-teal px-2.5 py-1 text-[11px] whitespace-nowrap shrink-0"
            >
              <Download className="h-3 w-3" />
              Clients Word
            </button>
          </div>
        </div>

        {notice && (
          <div role="status" className="bx-alert-info mb-4 flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs font-semibold">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="cursor-pointer p-0.5" aria-label="Dismiss notice">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 12-Column Split Studio */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* LEFT CONTROL RAIL (5 cols) */}
          <aside className="flex flex-col gap-4 lg:col-span-5">
            {/* Case Picker */}
            <section className="bx-card p-4">
              <div className="mb-3 flex items-center justify-between gap-2 border-b-2 border-[var(--black)] pb-2">
                <h2 className="bx-display text-xl tracking-[0.8px]">1. Load Saved Case</h2>
                <button
                  type="button"
                  onClick={() => void loadCaseList()}
                  disabled={loadingCases}
                  className="bx-btn bx-btn-panel px-2.5 py-1 text-[11px] whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingCases ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              <div className="relative mb-2">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  type="text"
                  aria-label="Filter saved cases"
                  placeholder="Filter by reference, mark name, applicant, TM #..."
                  value={caseSearch}
                  onChange={e => setCaseSearch(e.target.value)}
                  className="bx-input w-full py-2 pr-3 pl-8 text-xs"
                />
              </div>

              <select
                aria-label="Select saved case"
                value={selectedCaseId}
                onChange={e => void handleSelectCase(e.target.value)}
                disabled={loadingCases || loadingCaseDetail}
                className="bx-input mb-2 w-full cursor-pointer p-2.5 font-['DM_Mono',monospace] text-xs font-medium"
              >
                <option value="">
                  {loadingCases
                    ? 'Loading Supabase cases…'
                    : casesError
                    ? 'Cases unavailable — using manual draft'
                    : `-- Custom / Sample Draft (${cases.length} saved cases available) --`}
                </option>
                {filteredCases.map(c => {
                  const ref = formatCaseReference(c.selectionMenu || '', c.clientCode || '', c.caseNo || '') || `#${c.id}`;
                  return (
                    <option key={c.id} value={String(c.id)}>
                      [{ref}] {c.folder || 'UNTITLED'} — {c.appName || 'NO APPLICANT'} (C{String(c.classNo || '').replace(/\D/g, '') || '?'})
                    </option>
                  );
                })}
              </select>

              {casesError && (
                <p role="alert" className="mb-2 text-xs font-semibold text-[var(--danger)]">
                  {casesError}
                </p>
              )}

              {loadingCaseDetail && (
                <p role="status" className="font-['DM_Mono',monospace] text-xs text-[var(--accent)]">
                  Loading full case data &amp; trademark logo…
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCaseId('');
                    setDocData(createBlankTmDocData());
                    setNotice('Reset to blank sample TM-1 & TM-48 draft.');
                  }}
                  className="bx-btn bx-btn-secondary px-3 py-1.5 text-[11px] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset Draft
                </button>
                <span className="font-['DM_Mono',monospace] text-[11px] text-[var(--muted)]">
                  Tip: Click highlighted fields in preview to edit inline.
                </span>
              </div>
            </section>

            {/* Accordion Field Editor */}
            <section className="bx-card overflow-hidden">
              {/* Section: Case & Mark */}
              <div className="border-b-2 border-[var(--black)]">
                <button
                  type="button"
                  onClick={() => toggleSection('case')}
                  className="flex w-full cursor-pointer items-center justify-between bg-[var(--bg-alt)] px-4 py-3 text-left"
                  aria-expanded={openSection === 'case'}
                >
                  <span className="bx-display text-lg tracking-[0.8px]">2. Case, Class &amp; Trademark Logo</span>
                  {openSection === 'case' ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {openSection === 'case' && (
                  <div className="space-y-3 p-4">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Series</label>
                        <input
                          value={docData.selectionMenu}
                          onChange={e => updateField('selectionMenu', e.target.value.toUpperCase())}
                          className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs font-bold uppercase"
                        />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Client Code</label>
                        <input
                          value={docData.clientCode}
                          onChange={e => updateField('clientCode', e.target.value.replace(/\D/g, '').slice(0, 3))}
                          className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Case No</label>
                        <input
                          value={docData.caseNo}
                          onChange={e => updateField('caseNo', e.target.value.replace(/\D/g, '').slice(0, 3))}
                          className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs font-bold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="bx-label mb-1 block text-[10px]">Mark / Folder Name</label>
                      <input
                        value={docData.folder}
                        onChange={e => updateField('folder', e.target.value.toUpperCase())}
                        className="bx-input w-full p-2 text-xs font-bold uppercase"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Class (1–45)</label>
                        <select
                          value={docData.classNo}
                          onChange={e => handleClassChange(e.target.value)}
                          className="bx-input w-full cursor-pointer p-2 font-['DM_Mono',monospace] text-xs font-bold"
                        >
                          {CLASS_DATA.map(c => (
                            <option key={c.n} value={String(c.n)}>
                              Class {c.n} ({c.type})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Goods / Services</label>
                        <select
                          value={docData.goodsServices}
                          onChange={e => updateField('goodsServices', e.target.value as 'GOODS' | 'SERVICES')}
                          className="bx-input w-full cursor-pointer p-2 font-['DM_Mono',monospace] text-xs font-bold"
                        >
                          <option value="GOODS">GOODS</option>
                          <option value="SERVICES">SERVICES</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="bx-label mb-1 block text-[10px]">Specification of Goods / Services</label>
                      <textarea
                        rows={3}
                        value={docData.classDesc}
                        onChange={e => updateField('classDesc', e.target.value.toUpperCase())}
                        className="bx-input w-full p-2 text-xs uppercase"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Using Since</label>
                        <input
                          value={docData.year}
                          onChange={e => updateField('year', e.target.value.toUpperCase())}
                          placeholder="E.G. JAN 2024"
                          className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs"
                        />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Fallback Mark Text</label>
                        <input
                          value={docData.noImg}
                          onChange={e => updateField('noImg', e.target.value.toUpperCase())}
                          className="bx-input w-full p-2 text-xs uppercase"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="bx-label text-[10px]">Trademark Artwork (TM-1)</label>
                        {docData.imgSrc && (
                          <button
                            type="button"
                            onClick={() => updateField('imgSrc', '')}
                            className="cursor-pointer text-[11px] font-bold text-[var(--danger)] underline"
                          >
                            Remove Logo
                          </button>
                        )}
                      </div>
                      <input
                        ref={logoUploadRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => logoUploadRef.current?.click()}
                        className="bx-btn bx-btn-panel w-full py-2 text-xs whitespace-nowrap shrink-0"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {docData.imgSrc ? 'Replace Logo Image' : 'Upload Trademark Logo'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Section: Applicant & Law Firm */}
              <div className="border-b-2 border-[var(--black)]">
                <button
                  type="button"
                  onClick={() => toggleSection('applicant')}
                  className="flex w-full cursor-pointer items-center justify-between bg-[var(--bg-alt)] px-4 py-3 text-left"
                  aria-expanded={openSection === 'applicant'}
                >
                  <span className="bx-display text-lg tracking-[0.8px]">3. Applicant &amp; Law Firm</span>
                  {openSection === 'applicant' ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {openSection === 'applicant' && (
                  <div className="space-y-3 p-4">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Applicant Name</label>
                        <input
                          value={docData.appName}
                          onChange={e => updateField('appName', e.target.value.toUpperCase())}
                          className="bx-input w-full p-2 text-xs font-bold uppercase"
                        />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Application Type</label>
                        <input
                          value={docData.appType}
                          onChange={e => updateField('appType', e.target.value.toUpperCase())}
                          className="bx-input w-full p-2 text-xs uppercase"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Father Name (S/O)</label>
                        <input
                          value={docData.fatherName}
                          onChange={e => updateField('fatherName', e.target.value.toUpperCase())}
                          className="bx-input w-full p-2 text-xs uppercase"
                        />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">CNIC</label>
                        <input
                          value={docData.cnic}
                          onChange={e => updateField('cnic', e.target.value)}
                          className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="bx-label mb-1 block text-[10px]">Trading As</label>
                      <input
                        value={docData.appTrade}
                        onChange={e => updateField('appTrade', e.target.value.toUpperCase())}
                        className="bx-input w-full p-2 text-xs font-bold uppercase"
                      />
                    </div>

                    <div>
                      <label className="bx-label mb-1 block text-[10px]">Business Address</label>
                      <textarea
                        rows={2}
                        value={docData.address}
                        onChange={e => updateField('address', e.target.value.toUpperCase())}
                        className="bx-input w-full p-2 text-xs uppercase"
                      />
                    </div>

                    <div>
                      <label className="bx-label mb-1 block text-[10px]">Law Firm Preset</label>
                      <select
                        value=""
                        onChange={e => {
                          const found = CONSULTANT_DATA.find(c => c.name === e.target.value);
                          if (found) {
                            setDocData(prev => ({ ...prev, conName: found.name.toUpperCase(), conAddr: found.addr.toUpperCase() }));
                          }
                        }}
                        className="bx-input mb-2 w-full cursor-pointer p-2 text-xs"
                      >
                        <option value="">-- Choose Law Firm / Consultant Preset --</option>
                        {CONSULTANT_DATA.map(c => (
                          <option key={c.name} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                      <input
                        value={docData.conName}
                        onChange={e => updateField('conName', e.target.value.toUpperCase())}
                        placeholder="Law Firm Name"
                        className="bx-input mb-2 w-full p-2 text-xs font-bold uppercase"
                      />
                      <textarea
                        rows={2}
                        value={docData.conAddr}
                        onChange={e => updateField('conAddr', e.target.value.toUpperCase())}
                        placeholder="Address for Service"
                        className="bx-input w-full p-2 text-xs uppercase"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Section: Legal / E-Stamp / Signatory */}
              <div className="border-b-2 border-[var(--black)]">
                <button
                  type="button"
                  onClick={() => toggleSection('legal')}
                  className="flex w-full cursor-pointer items-center justify-between bg-[var(--bg-alt)] px-4 py-3 text-left"
                  aria-expanded={openSection === 'legal'}
                >
                  <span className="bx-display text-lg tracking-[0.8px]">4. E-Stamp, Signatory &amp; Clauses</span>
                  {openSection === 'legal' ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {openSection === 'legal' && (
                  <div className="space-y-3 p-4">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Document Date</label>
                        <input
                          value={docData.longDate}
                          onChange={e => updateField('longDate', e.target.value.toUpperCase())}
                          className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs"
                        />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">E-Stamp Issue Date</label>
                        <input
                          value={docData.issueDate}
                          onChange={e => updateField('issueDate', e.target.value.toUpperCase())}
                          className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="bx-label text-[10px]">E-Stamp ID (TM-48 Barcode &amp; QR)</label>
                        <button
                          type="button"
                          onClick={() => updateField('serialNo', generateEStampSerial())}
                          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[var(--accent)] underline"
                        >
                          <Sparkles className="h-3 w-3" /> New ID
                        </button>
                      </div>
                      <input
                        value={docData.serialNo}
                        onChange={e => updateField('serialNo', e.target.value.toUpperCase())}
                        className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs font-bold"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Series Marks</label>
                        <input value={docData.seriesCount} onChange={e => updateField('seriesCount', e.target.value.toUpperCase())} className="bx-input w-full p-2 text-xs" />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Domain</label>
                        <input value={docData.domainType} onChange={e => updateField('domainType', e.target.value.toUpperCase())} className="bx-input w-full p-2 text-xs" />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Color Claimed</label>
                        <input value={docData.colorClaimed} onChange={e => updateField('colorClaimed', e.target.value.toUpperCase())} className="bx-input w-full p-2 text-xs" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">TM-1 Registrar</label>
                        <input value={docData.tm1RegistrarLines} onChange={e => updateField('tm1RegistrarLines', e.target.value.toUpperCase())} className="bx-input w-full p-2 text-xs" />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">TM-48 Registrar City</label>
                        <input value={docData.tm48RegistrarCity} onChange={e => updateField('tm48RegistrarCity', e.target.value.toUpperCase())} className="bx-input w-full p-2 text-xs" />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Signatory Name</label>
                        <input value={docData.signatoryName} onChange={e => updateField('signatoryName', e.target.value.toUpperCase())} className="bx-input w-full p-2 text-xs font-bold" />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Title</label>
                        <input value={docData.signatoryTitle} onChange={e => updateField('signatoryTitle', e.target.value.toUpperCase())} className="bx-input w-full p-2 text-xs" />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Email</label>
                        <input value={docData.signatoryEmail} onChange={e => updateField('signatoryEmail', e.target.value.toUpperCase())} className="bx-input w-full p-2 text-xs" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">TM-48 Title</label>
                        <select
                          value={docData.tm48Heading}
                          onChange={e => updateField('tm48Heading', e.target.value as 'FROM TM-48' | 'FORM TM-48')}
                          className="bx-input w-full cursor-pointer p-2 text-xs font-bold"
                        >
                          <option value="FROM TM-48">FROM TM-48</option>
                          <option value="FORM TM-48">FORM TM-48</option>
                        </select>
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Signature Prefix</label>
                        <input value={docData.sigPrefix} onChange={e => updateField('sigPrefix', e.target.value.toUpperCase())} placeholder="MR. / MS. / blank" className="bx-input w-full p-2 text-xs" />
                      </div>
                    </div>

                    <div>
                      <label className="bx-label mb-1 block text-[10px]">Authorized Advocates (TM-48)</label>
                      <textarea
                        rows={3}
                        value={docData.advocatesList}
                        onChange={e => updateField('advocatesList', e.target.value.toUpperCase())}
                        className="bx-input w-full p-2 text-xs uppercase"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Section: Page & Visual Settings */}
              <div>
                <button
                  type="button"
                  onClick={() => toggleSection('layout')}
                  className="flex w-full cursor-pointer items-center justify-between bg-[var(--bg-alt)] px-4 py-3 text-left"
                  aria-expanded={openSection === 'layout'}
                >
                  <span className="bx-display text-lg tracking-[0.8px]">5. Paper Size, Fonts &amp; Stamps</span>
                  {openSection === 'layout' ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {openSection === 'layout' && (
                  <div className="space-y-3 p-4">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Paper Size</label>
                        <select
                          value={renderOptions.paperSize}
                          onChange={e => updateOption('paperSize', e.target.value as PaperSizeId)}
                          className="bx-input w-full cursor-pointer p-2 text-xs font-bold"
                        >
                          {Object.values(PAPER_SIZES).map(p => (
                            <option key={p.id} value={p.id}>{p.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Font Family</label>
                        <select
                          value={renderOptions.fontFamily}
                          onChange={e => updateOption('fontFamily', e.target.value as FontFamilyId)}
                          className="bx-input w-full cursor-pointer p-2 text-xs font-bold"
                        >
                          {Object.entries(FONT_FAMILIES).map(([id, f]) => (
                            <option key={id} value={id}>{f.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between font-['DM_Mono',monospace] text-xs">
                        <span className="bx-label text-[10px]">Base Font Scale</span>
                        <span className="font-bold tabular-nums">{renderOptions.baseFontPt} pt</span>
                      </div>
                      <input
                        type="range"
                        min={8.5}
                        max={11.5}
                        step={0.5}
                        value={renderOptions.baseFontPt}
                        onChange={e => updateOption('baseFontPt', Number(e.target.value))}
                        className="w-full cursor-pointer accent-[var(--accent)]"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-2 pt-1 text-xs">
                      {(
                        [
                          ['showSignatureGraphic', 'Show Advocate Signature Stroke (TM-1)'],
                          ['showVendorStamps', 'Show E-Stamp Vendor Seals (TM-48)'],
                          ['showNotaryStamp', 'Show Notary Attestation Stamp (TM-48)'],
                          ['showBlueUnderlines', 'Navy Blue Underlined Dynamic Fields'],
                          ['footerIncludeSeries', 'Include Series Prefix in TM-1 Footer'],
                          ['editablePreview', 'Allow Click-to-Edit Directly in Preview'],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key} className="flex cursor-pointer items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={renderOptions[key]}
                            onChange={e => updateOption(key, e.target.checked)}
                            className="h-4 w-4 cursor-pointer accent-[var(--accent)]"
                          />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </aside>

          {/* RIGHT PREVIEW WORKSPACE (7 cols) */}
          <section className="bx-card overflow-hidden lg:col-span-7" aria-label="Live document preview">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--black)] bg-[var(--black)] px-4 py-2.5 text-[var(--panel)]">
              <div className="flex items-center gap-2 font-['DM_Mono',monospace] text-xs">
                <strong className="tracking-wider uppercase">Live Print Preview</strong>
                <span className="text-[var(--panel)]/65">· {paperSpec.label}</span>
              </div>

              <div className="flex items-center gap-1.5">
                {(['fit', '75', '100'] as const).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setZoomMode(mode)}
                    className={`cursor-pointer rounded-[4px] border px-2.5 py-1 font-['DM_Mono',monospace] text-[11px] font-bold uppercase whitespace-nowrap shrink-0 transition ${
                      zoomMode === mode
                        ? 'border-[var(--panel)] bg-[var(--accent)] text-white'
                        : 'border-white/25 bg-transparent text-[var(--panel)]/80 hover:bg-white/10'
                    }`}
                  >
                    {mode === 'fit' ? 'Fit' : `${mode}%`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(true)}
                  className="ml-1 inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-white/30 px-2.5 py-1 font-['DM_Mono',monospace] text-[11px] font-bold text-[var(--panel)] uppercase hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="h-3 w-3" />
                  Expand
                </button>
              </div>
            </div>

            <div
              ref={previewContainerRef}
              className="overflow-auto bg-[#d8d4c8] p-3.5"
              style={{ maxHeight: '82vh' }}
            >
              <div
                className="mx-auto overflow-hidden border border-black/20 bg-[#e5e7eb] shadow-[4px_4px_0_rgba(12,12,12,0.2)]"
                style={{
                  width: `${Math.ceil(rawCanvasWidth * scaleFactor)}px`,
                  height: `${scaledHeight}px`,
                }}
              >
                <iframe
                  ref={iframeRef}
                  title="TM-1 and TM-48 Document Preview"
                  srcDoc={generatedHtml}
                  onLoad={tryAutoPrint}
                  style={{
                    width: `${rawCanvasWidth}px`,
                    height: `${rawCanvasHeight}px`,
                    border: 'none',
                    transform: `scale(${scaleFactor})`,
                    transformOrigin: 'top left',
                    background: '#e5e7eb',
                  }}
                />
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Fullscreen Print Preview Modal */}
      {fullscreenOpen && (
        <div className="bx-modal-backdrop fixed inset-0 z-[1300] flex items-center justify-center p-3 sm:p-5">
          <div className="bx-modal flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--black)] bg-[var(--black)] px-4 py-3 text-[var(--panel)]">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--accent3)]" />
                <span className="bx-display text-xl tracking-[1px]">
                  {formatCaseReference(docData.selectionMenu, docData.clientCode, docData.caseNo)} · {docData.folder}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={handlePrint} className="bx-btn bx-btn-primary px-3 py-1.5 text-xs whitespace-nowrap shrink-0">
                  <Printer className="h-3.5 w-3.5" />
                  Print / Save PDF
                </button>
                <button type="button" onClick={handleDownloadHtml} className="bx-btn bx-btn-panel px-3 py-1.5 text-xs whitespace-nowrap shrink-0">
                  <FileCode2 className="h-3.5 w-3.5" />
                  HTML
                </button>
                <button type="button" onClick={handleDownloadWord} className="bx-btn bx-btn-teal px-3 py-1.5 text-xs whitespace-nowrap shrink-0">
                  <Download className="h-3.5 w-3.5" />
                  Word
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(false)}
                  className="bx-btn-icon bg-[var(--panel)] p-1.5 text-[var(--black)]"
                  aria-label="Close fullscreen preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#e5e7eb] p-4">
              <iframe
                ref={modalIframeRef}
                title="Fullscreen TM Document Preview"
                srcDoc={generatedHtml}
                className="mx-auto h-full min-h-[1150px] w-full max-w-[900px] border-none bg-[#e5e7eb]"
              />
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
