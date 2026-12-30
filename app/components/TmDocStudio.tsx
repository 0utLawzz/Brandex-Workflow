'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Navbar from '@/app/components/Navbar';
import Footer from '@/app/components/Footer';
import Stage1ActionsPanel from '@/app/components/Stage1ActionsPanel';
import { CLASS_DATA, CONSULTANT_DATA } from '@/lib/data';
import type { ClientProfile, DocumentAttachment, RecordItem } from '@/lib/standalone-db';
import { originalTm48Documents } from '@/lib/doc-studio/original-tm48';
import { supabaseDB } from '@/lib/supabase-db';
import { formatCaseReference } from '@/lib/case-reference';
import { caseLogoSource, safeAssetHref } from '@/lib/asset-url';
import { isDisplayableCase } from '@/lib/record-visibility';
import { hydrateAcknowledgmentProofs, findUploadedProof } from '@/lib/doc-studio/acknowledgment-proof';
import {
  buildPreExportWarnings,
  clampTypographyOffsets,
  classifyApplicantType,
  estimateClipWarnings,
  sanitizeStage1Meta,
  TYPOGRAPHY_PRESETS,
  type ExaminationNotice,
  type ExaminationReply,
  type PartnerEntry,
  type Stage1CaseMeta,
  type TypographyPresetId,
  type UsageMode,
} from '@/lib/doc-studio/stage1-model';
import {
  clearSavedTypography,
  loadCaseSignature,
  loadSavedTypography,
  removeCaseSignature,
  saveCaseSignature,
  saveTypography,
} from '@/lib/doc-studio/stage1-storage';
import {
  buildClientDirectoryFixedHtml,
  buildClientDirectoryFixedWordDoc,
  buildTmDocumentHtml,
  buildTmDownloadFilename,
  buildTmWordDoc,
  createBlankTmDocData,
  issuedEStampScope,
  isIssuedEStampHeaderAttached,
  isIssuedEStampSlotAttached,
  hasEStampSourceImages,
  ESTAMP_IMAGE_SLOTS,
  mapRecordToTmDocData,
  resolveClassMetadata,
} from '@/lib/doc-studio/templates';
import {
  DEFAULT_RENDER_OPTIONS,
  FONT_FAMILIES,
  PAPER_SIZES,
  type FontFamilyId,
  type EStampImageSlot,
  type PaperSizeId,
  type TmDocData,
  type TmDocumentType,
  type TmRenderOptions,
} from '@/lib/doc-studio/types';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  FileText,
  Maximize2,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';

type ZoomMode = 'fit' | '75' | '100';
type SectionKey = 'case' | 'applicant' | 'legal' | 'layout';

const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read image data'));
    reader.readAsDataURL(blob);
  });
}

function buildStage1MetaFromDocData(data: TmDocData): Stage1CaseMeta {
  return sanitizeStage1Meta({
    usageMode: data.usageMode,
    usedSinceDate: data.usageMode === 'used_since' ? (data.usedSinceDate || data.year) : data.usedSinceDate,
    partners: data.partners,
    companySignatoryName: data.companySignatoryName,
    companySignatoryCapacity: data.companySignatoryCapacity,
    examinationNotice: data.examinationNotice,
    examinationReply: data.examinationReply,
    acknowledgmentProofs: data.acknowledgmentProofs,
    packetPreparedAt: data.packetPreparedAt,
    revision: data.revision || 1,
  });
}

export default function TmDocStudio() {
  const searchParams = useSearchParams();
  const initialCaseIdParam = searchParams.get('caseId');
  const initialDocParam = searchParams.get('doc');
  const initialAutoPrint = searchParams.get('autoprint') === '1';

  const [docType, setDocType] = useState<TmDocumentType>(() => {
    if (
      initialDocParam === 'tm1' ||
      initialDocParam === 'tm48' ||
      initialDocParam === 'both' ||
      initialDocParam === 'packet'
    ) {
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
  const [savingMeta, setSavingMeta] = useState(false);
  const [originalTm48, setOriginalTm48] = useState<{ caseId: number; docs: DocumentAttachment[]; error?: boolean } | null>(null);
  useEffect(() => {
    const caseId = Number(selectedCaseId);
    setOriginalTm48(null);
    if (!Number.isSafeInteger(caseId) || caseId < 1) return;
    let active = true;
    void supabaseDB.getDocumentReferences(caseId).then(docs => {
      if (active) setOriginalTm48({ caseId, docs: originalTm48Documents(caseId, docs) });
    }).catch(() => { if (active) setOriginalTm48({ caseId, docs: [], error: true }); });
    return () => { active = false; };
  }, [selectedCaseId]);

  const [openSection, setOpenSection] = useState<SectionKey>('case');
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fit');
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [previewWidthPx, setPreviewWidthPx] = useState(640);
  const [notice, setNotice] = useState('');
  const [exportingClients, setExportingClients] = useState(false);
  const [runtimeOverflowPages, setRuntimeOverflowPages] = useState<string[]>([]);

  const previewContainerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const modalIframeRef = useRef<HTMLIFrameElement>(null);
  const logoUploadRef = useRef<HTMLInputElement>(null);
  const sigUploadRef = useRef<HTMLInputElement>(null);
  const eStampUploadRef = useRef<HTMLInputElement>(null);
  const eStampSlotRefs = useRef<Partial<Record<EStampImageSlot, HTMLInputElement | null>>>({});
  const [eStampConfirmed, setEStampConfirmed] = useState(false);
  const eStampScope = issuedEStampScope(docData);
  const eStampAttached = isIssuedEStampHeaderAttached(docData);
  useEffect(() => {
    setEStampConfirmed(false);
    setDocData(prev => {
      const mismatch = String(prev.recordId) !== selectedCaseId;
      const invalidHeader = prev.issuedEStampHeader && !isIssuedEStampHeaderAttached(prev);
      const invalidSlot = ESTAMP_IMAGE_SLOTS.some(slot => prev.issuedEStampSlots?.[slot] && !isIssuedEStampSlotAttached(prev, slot));
      return mismatch || invalidHeader || invalidSlot ? {...prev, issuedEStampHeader: undefined, issuedEStampSlots: undefined} : prev;
    });
  }, [eStampScope, selectedCaseId]);
  const autoLoadedCaseRef = useRef<string | null>(null);
  const autoPrintTriggeredRef = useRef(false);
  const cachedClientsRef = useRef<ClientProfile[] | null>(null);
  const currentRecordRef = useRef<RecordItem | null>(null);
  const hydratedTypoScopeRef = useRef<string>('');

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

  // Hydrate saved typography per case+revision or template scope
  useEffect(() => {
    const scopeKey = docData.recordId ? `case:${docData.recordId}:rev:${docData.revision || 1}` : `template:${docType}`;
    hydratedTypoScopeRef.current = '';
    const saved = loadSavedTypography(docData.recordId, docData.revision || 1, docType);
    if (saved) {
      setRenderOptions(prev => ({
        ...prev,
        ...saved,
      }));
    }
    hydratedTypoScopeRef.current = scopeKey;
  }, [docData.recordId, docData.revision, docType]);

  // Persist typography changes for current case+revision or template
  useEffect(() => {
    const scopeKey = docData.recordId ? `case:${docData.recordId}:rev:${docData.revision || 1}` : `template:${docType}`;
    if (hydratedTypoScopeRef.current !== scopeKey) return;
    saveTypography(
      {
        fontFamily: renderOptions.fontFamily,
        baseFontPt: renderOptions.baseFontPt,
        typographyPreset: renderOptions.typographyPreset,
        headingPtOffset: renderOptions.headingPtOffset,
        bodyPtOffset: renderOptions.bodyPtOffset,
        footerPtOffset: renderOptions.footerPtOffset,
        paperSize: renderOptions.paperSize,
      },
      docData.recordId,
      docData.revision || 1,
      docType
    );
  }, [
    docData.recordId,
    docData.revision,
    docType,
    renderOptions.fontFamily,
    renderOptions.baseFontPt,
    renderOptions.typographyPreset,
    renderOptions.headingPtOffset,
    renderOptions.bodyPtOffset,
    renderOptions.footerPtOffset,
    renderOptions.paperSize,
  ]);

  // Select a case and hydrate full details, client name (for mismatch check only), and case-scoped private signature
  const handleSelectCase = async (idStr: string) => {
    setSelectedCaseId(idStr);
    if (!idStr) {
      currentRecordRef.current = null;
      setDocData(createBlankTmDocData());
      setRuntimeOverflowPages([]);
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

      currentRecordRef.current = sourceRecord;
      const mapped = mapRecordToTmDocData(sourceRecord);

      // Look up client profile name strictly for mismatch warnings (never overwrite applicant name)
      if (sourceRecord.clientId) {
        try {
          let clients = cachedClientsRef.current;
          if (!clients) {
            const clientRes = await supabaseDB.getClients();
            if (!clientRes.error) {
              clients = clientRes.clients;
              cachedClientsRef.current = clients;
            }
          }
          const matchedClient = clients?.find(c => c.id === sourceRecord.clientId);
          if (matchedClient?.client_name) {
            mapped.clientName = matchedClient.client_name.trim().toUpperCase();
          }
        } catch {
          // Non-blocking mismatch lookup
        }
      }

      // Hydrate intact acknowledgment proof URLs from trademark_documents (data: URIs are not stored in notes).
      if (Array.isArray(mapped.acknowledgmentProofs) && mapped.acknowledgmentProofs.length > 0) {
        try {
          const docs = await supabaseDB.getDocumentReferences(sourceRecord.id);
          mapped.acknowledgmentProofs = hydrateAcknowledgmentProofs(sourceRecord.id, mapped.acknowledgmentProofs, docs);
        } catch {
          // Non-blocking proof URL hydration
        }
      }

      // Load private applicant signature strictly for THIS (caseId, revision); never reuse from another case
      const savedSig = loadCaseSignature(sourceRecord.id, mapped.revision || 1);
      mapped.applicantSignatureDataUrl = savedSig?.dataUrl || '';
      mapped.applicantSignatureName = savedSig?.fileName || '';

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
      setRuntimeOverflowPages([]);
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

  const previewData = useMemo(() => loadingCaseDetail || (docData.recordId && String(docData.recordId) !== selectedCaseId)
    ? {...docData, issuedEStampHeader: undefined, issuedEStampSlots: undefined} : docData, [docData, loadingCaseDetail, selectedCaseId]);
  const generatedHtml = useMemo(
    () => buildTmDocumentHtml(docType, previewData, {...renderOptions, editablePreview: renderOptions.editablePreview && !hasEStampSourceImages(previewData)}),
    [docType, previewData, renderOptions]
  );
  const isPreviewHeaderCurrent = (doc: Document | null | undefined) => {
    if (loadingCaseDetail || (docData.recordId && String(docData.recordId) !== selectedCaseId)) return false;
    const actual = doc?.querySelector('.issued-estamp-header')?.getAttribute('src') || '';
    const expected = docType !== 'tm1' && isIssuedEStampHeaderAttached(previewData) ? previewData.issuedEStampHeader?.dataUrl : '';
    return actual === expected && ESTAMP_IMAGE_SLOTS.every(slot => {
      const actualSlot = doc?.querySelector(`[data-estamp-slot="${slot}"]`)?.getAttribute('src') || '';
      const expectedSlot = docType !== 'tm1' && !expected && isIssuedEStampSlotAttached(previewData, slot) ? previewData.issuedEStampSlots?.[slot]?.dataUrl : '';
      return actualSlot === expectedSlot;
    });
  };

  // Build snapshot HTML respecting any inline contenteditable edits inside the active preview iframe
  const getExportHtml = (forWord = false): string => {
    const activeIframe = fullscreenOpen ? modalIframeRef.current : iframeRef.current;
    const iframeDoc = activeIframe?.contentDocument;

    if (iframeDoc && iframeDoc.querySelector('.doc-stack') && isPreviewHeaderCurrent(iframeDoc) && !hasEStampSourceImages(previewData)) {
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
      ? buildTmWordDoc(docType, previewData, renderOptions)
      : buildTmDocumentHtml(docType, previewData, { ...renderOptions, editablePreview: false });
  };

  const checkIframeOverflow = () => {
    const iframeDoc = iframeRef.current?.contentDocument;
    if (!iframeDoc) return;
    const overflowing: string[] = [];
    iframeDoc.querySelectorAll('.doc-page').forEach((el, idx) => {
      if (el.scrollHeight > el.clientHeight + 4) {
        const label = el.classList.contains('cover-page')
          ? 'Page 1 (CMS Workflow Cover)'
          : el.classList.contains('tm1-page')
          ? 'TM-1'
          : el.classList.contains('tm48-page')
          ? 'TM-48'
          : `Page ${idx + 1}`;
        overflowing.push(`${label} content exceeds printable height (${el.scrollHeight}px > ${el.clientHeight}px).`);
      }
    });
    setRuntimeOverflowPages(overflowing);
  };

  const tryAutoPrint = () => {
    checkIframeOverflow();
    if (!initialAutoPrint || autoPrintTriggeredRef.current) return;
    if (initialCaseIdParam && (loadingCaseDetail || docData.recordId !== Number(initialCaseIdParam))) return;
    const win = iframeRef.current?.contentWindow;
    if (!win || !isPreviewHeaderCurrent(iframeRef.current?.contentDocument)) return;
    autoPrintTriggeredRef.current = true;
    window.setTimeout(() => {
      win.focus();
      win.print();
    }, 180);
  };

  const handlePrint = () => {
    const targetIframe = fullscreenOpen ? modalIframeRef.current : iframeRef.current;
    const win = targetIframe?.contentWindow;
    if (win && isPreviewHeaderCurrent(targetIframe?.contentDocument)) {
      win.focus();
      win.print();
      return;
    }
    setNotice('Preview is still preparing. Please try Print again in a moment.');
  };

  const handleDownloadHtml = () => {
    if (loadingCaseDetail || (docData.recordId && String(docData.recordId) !== selectedCaseId)) { setNotice('Wait until the selected case is loaded.'); return; }
    const html = getExportHtml(false);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildTmDownloadFilename(docType, docData, 'html');
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(`Downloaded ${a.download}`);
  };

  const handleDownloadWord = () => {
    if (loadingCaseDetail || (docData.recordId && String(docData.recordId) !== selectedCaseId)) { setNotice('Wait until the selected case is loaded.'); return; }
    const docHtml = getExportHtml(true);
    const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildTmDownloadFilename(docType, docData, 'doc');
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
          window.setTimeout(() => {
            try {
              frame.contentWindow?.focus();
              frame.contentWindow?.print();
            } finally {
              window.setTimeout(() => frame.remove(), 60000);
            }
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
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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

  const handleIssuedEStampUpload = async (e: React.ChangeEvent<HTMLInputElement>, slot?: EStampImageSlot) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const scope = issuedEStampScope(docData);
    if (!scope || !eStampConfirmed || loadingCaseDetail || String(docData.recordId) !== selectedCaseId) {
      setNotice('Select a saved case, enter the issued E-Stamp reference, and confirm it matches first.');
      return;
    }
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 4 * 1024 * 1024 || file.size === 0) {
      setNotice('Upload the genuine issued E-Stamp header as PNG or JPG, maximum 4 MB.');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      const png = bytes.length === 8 && [137,80,78,71,13,10,26,10].every((n,i) => bytes[i] === n);
      const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
      if ((file.type === 'image/png' && !png) || (file.type === 'image/jpeg' && !jpeg)) throw new Error('Invalid image file.');
      const bitmap = await createImageBitmap(file);
      const isHeader = bitmap.width >= 500 && bitmap.width / bitmap.height >= 1.8 && bitmap.width / bitmap.height <= 5;
      bitmap.close();
      if (!slot && !isHeader) throw new Error('Use the original full-width E-Stamp header including its existing QR and stamps, not individual stamp graphics or a full page.');
      const dataUrl = await blobToDataUrl(file);
      setDocData(prev => issuedEStampScope(prev) === scope ? (slot
        ? {...prev, issuedEStampHeader: undefined, issuedEStampSlots: {...prev.issuedEStampSlots, [slot]: {scope, dataUrl, fileName: file.name}}}
        : {...prev, issuedEStampHeader: {scope, dataUrl, fileName: file.name}, issuedEStampSlots: undefined}) : prev);
      setEStampConfirmed(false);
      setNotice(slot ? 'Original source image attached to this case only. The draft remains unissued.' : 'Original header attached to the matching case only. Review the preview before printing; issuance is not verified by this app.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not read the E-Stamp image.');
    }
  };

  const handleApplicantSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > MAX_SIGNATURE_BYTES) {
      setNotice('Applicant signature must be a PNG or JPG image under 2 MB.');
      return;
    }
    const dataUrl = await blobToDataUrl(file);
    const rev = docData.revision || 1;
    if (docData.recordId) {
      const ok = saveCaseSignature(docData.recordId, rev, dataUrl, file.name);
      if (!ok) {
        setNotice('Signature preview loaded for this view, but session storage could not persist it privately.');
      } else {
        setNotice(`Private TM-48 signature attached for Case #${docData.recordId} (Rev ${rev}). Never reused across cases.`);
      }
    } else {
      setNotice('Applicant signature attached for this draft session only. Load a saved case to scope it privately.');
    }
    setDocData(prev => ({
      ...prev,
      applicantSignatureDataUrl: dataUrl,
      applicantSignatureName: file.name,
    }));
  };

  const handleRemoveApplicantSignature = () => {
    if (docData.recordId) {
      removeCaseSignature(docData.recordId, docData.revision || 1);
    }
    setDocData(prev => ({
      ...prev,
      applicantSignatureDataUrl: '',
      applicantSignatureName: '',
    }));
    setNotice('Applicant signature image removed from TM-48 preview.');
  };

  const persistStage1Meta = async (
    nextMeta: Stage1CaseMeta,
    auditNote: string,
    extraRecordUpdates: Partial<RecordItem> = {}
  ): Promise<boolean> => {
    if (!docData.recordId) {
      setNotice('Load a saved case before saving Stage 1 details.');
      return false;
    }
    setSavingMeta(true);
    try {
      const sanitized = sanitizeStage1Meta(nextMeta);
      const saved = await supabaseDB.updateRecordWithHistory(
        docData.recordId,
        {
          notes: currentRecordRef.current?.notes ?? docData.caseNotes ?? '',
          noImg: docData.noImg,
          stage1Meta: sanitized,
          ...extraRecordUpdates,
        },
        auditNote
      );
      if (!saved) throw new Error('Case update was not confirmed saved.');
      currentRecordRef.current = saved;
      // Preserve live hydrated file URLs (including data: URLs stored in trademark_documents) in active UI state.
      const liveProofs = Array.isArray(nextMeta.acknowledgmentProofs)
        ? nextMeta.acknowledgmentProofs
        : undefined;
      setDocData(prev => ({
        ...prev,
        tm: saved.tm || prev.tm,
        year: extraRecordUpdates.year !== undefined ? (saved.year || '') : prev.year,
        usageMode: sanitized.usageMode ?? prev.usageMode,
        usedSinceDate: sanitized.usedSinceDate ?? prev.usedSinceDate,
        partners: sanitized.partners ?? prev.partners,
        companySignatoryName: sanitized.companySignatoryName ?? prev.companySignatoryName,
        companySignatoryCapacity: sanitized.companySignatoryCapacity ?? prev.companySignatoryCapacity,
        examinationNotice: sanitized.examinationNotice ?? prev.examinationNotice,
        examinationReply: sanitized.examinationReply ?? prev.examinationReply,
        acknowledgmentProofs: liveProofs ?? prev.acknowledgmentProofs,
        packetPreparedAt: sanitized.packetPreparedAt ?? prev.packetPreparedAt,
        revision: sanitized.revision ?? prev.revision,
        workflowStatus: saved.status || prev.workflowStatus,
        filingProcess: saved.filingProcess || prev.filingProcess,
      }));
      return true;
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save Stage 1 metadata.');
      return false;
    } finally {
      setSavingMeta(false);
    }
  };

  const handleSaveStage1Details = async () => {
    const nextMeta = buildStage1MetaFromDocData(docData);
    const ok = await persistStage1Meta(
      nextMeta,
      'Stage 1 applicant/usage metadata saved from Doc Studio (legal filing stage unchanged)',
      docData.usageMode === 'used_since' ? { year: (docData.usedSinceDate || docData.year).trim().toUpperCase() } : {}
    );
    if (ok) setNotice(`Saved Stage 1 applicant & usage details to Case #${docData.recordId}.`);
  };

  const handleMarkPacketPrepared = async () => {
    const nextMeta: Stage1CaseMeta = {
      ...buildStage1MetaFromDocData(docData),
      packetPreparedAt: new Date().toISOString(),
    };
    const ok = await persistStage1Meta(
      nextMeta,
      'Stage 1 3-page office packet marked prepared in Doc Studio (official IPO filing stage unchanged)'
    );
    if (ok) setNotice(`Packet marked prepared for Case #${docData.recordId}. Legal filing stage remains unchanged.`);
  };

  const handleSaveExaminationNotice = async (examNotice: ExaminationNotice) => {
    const nextMeta: Stage1CaseMeta = {
      ...buildStage1MetaFromDocData(docData),
      examinationNotice: examNotice,
    };
    const ok = await persistStage1Meta(nextMeta, 'Examination notice recorded/updated from Doc Studio');
    if (ok) setNotice(`Examination notice saved under Case #${docData.recordId}.`);
  };

  const handleSaveExaminationReply = async (reply: ExaminationReply) => {
    if (reply.documentUrl?.trim() && !safeAssetHref(reply.documentUrl.trim())) {
      setNotice('Reply document link must be a valid HTTPS URL.');
      return;
    }
    const nextMeta: Stage1CaseMeta = {
      ...buildStage1MetaFromDocData(docData),
      examinationReply: reply,
    };
    let linkWarning = '';
    if (docData.recordId && reply.documentUrl?.trim() && safeAssetHref(reply.documentUrl.trim())) {
      try {
        await supabaseDB.saveDocumentReferences([
          {
            record_id: docData.recordId,
            file_name: `${reply.replyRef || 'EXAMINATION-REPLY'}.link`,
            file_type: 'text/url',
            file_url: reply.documentUrl.trim(),
          },
        ]);
      } catch (err) {
        linkWarning = ` (Document reference table could not save the URL: ${err instanceof Error ? err.message : 'storage error'}.)`;
      }
    }
    const ok = await persistStage1Meta(nextMeta, 'Examination reply prepared/linked under saved case (clause automation deferred)');
    if (ok) setNotice(`Prepared examination reply linked to Case #${docData.recordId}. Clause-template automation is deferred.${linkWarning}`);
  };

  const handleUploadAcknowledgmentProof = async (
    file: File,
    label: string,
    metadataNote: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!docData.recordId) return { ok: false, error: 'Load a saved case before uploading proof.' };
    try {
      const dataUrl = await blobToDataUrl(file);
      if (!safeAssetHref(dataUrl)) {
        return { ok: false, error: 'Unsupported file type. Upload PDF, PNG, or JPEG only.' };
      }
      await supabaseDB.saveDocumentReferences([
        {
          record_id: docData.recordId,
          file_name: file.name.slice(0, 240),
          file_size: file.size,
          file_type: file.type,
          file_url: dataUrl,
        },
      ]);
      // Confirm saved row directly from case document storage before marking metadata
      const docs = await supabaseDB.getDocumentReferences(docData.recordId);
      const matched = findUploadedProof(docData.recordId, dataUrl, docs);
      if (!matched) {
        return { ok: false, error: 'Storage did not confirm the uploaded file. Nothing was marked as saved.' };
      }
      const existingProofs = Array.isArray(docData.acknowledgmentProofs) ? docData.acknowledgmentProofs : [];
      const nextProofs = [
        {
          documentId: matched.id,
          fileName: matched.file_name,
          fileType: matched.file_type || file.type,
          fileUrl: matched.file_url,
          label: label || matched.file_name,
          metadataNote: metadataNote || undefined,
          uploadedAt: new Date().toISOString(),
          tmNumberConfirmed: false,
          storageMode: 'case_document_storage' as const,
          blockerNote: 'Direct Drive proof writing unavailable in Doc Studio preview; saved in private case document storage.',
        },
        ...existingProofs,
      ];
      const ok = await persistStage1Meta(
        { ...buildStage1MetaFromDocData(docData), acknowledgmentProofs: nextProofs },
        `Acknowledgment proof uploaded (${matched.file_name}) — unverified until official TM # confirmed`
      );
      if (!ok) {
        return { ok: false, error: 'File saved in storage, but case metadata note could not be updated.' };
      }
      setNotice(`Proof saved under Case #${docData.recordId} (unverified upload). Confirm official TM # separately before applying it.`);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Proof upload failed.' };
    }
  };

  const handleUpdateProofMetadata = async (index: number, label: string, metadataNote: string) => {
    const existingProofs = Array.isArray(docData.acknowledgmentProofs) ? [...docData.acknowledgmentProofs] : [];
    if (!existingProofs[index]) return;
    existingProofs[index] = {
      ...existingProofs[index],
      label: label || existingProofs[index].fileName,
      metadataNote: metadataNote || undefined,
    };
    const ok = await persistStage1Meta(
      { ...buildStage1MetaFromDocData(docData), acknowledgmentProofs: existingProofs },
      `Updated acknowledgment proof metadata label (original file unchanged)`
    );
    if (ok) setNotice('Proof label/metadata updated. Original uploaded file was left unchanged.');
  };

  const handleConfirmTmNumber = async (index: number, officialTmNo: string) => {
    const existingProofs = Array.isArray(docData.acknowledgmentProofs) ? [...docData.acknowledgmentProofs] : [];
    if (!existingProofs[index]) return;
    existingProofs[index] = {
      ...existingProofs[index],
      tmNumberProposed: officialTmNo.toUpperCase(),
      tmNumberConfirmed: true,
      confirmedAt: new Date().toISOString(),
    };
    const ok = await persistStage1Meta(
      { ...buildStage1MetaFromDocData(docData), acknowledgmentProofs: existingProofs },
      `Official TM number confirmed (${officialTmNo.toUpperCase()}) against acknowledgment proof`,
      { tm: officialTmNo.toUpperCase() }
    );
    if (ok) setNotice(`Official TM # ${officialTmNo.toUpperCase()} confirmed and applied to Case #${docData.recordId}.`);
  };

  const updateField = <K extends keyof TmDocData>(key: K, value: TmDocData[K]) => {
    setDocData(prev => ({ ...prev, [key]: value }));
  };

  const updateOption = <K extends keyof TmRenderOptions>(key: K, value: TmRenderOptions[K]) => {
    setRenderOptions(prev => ({ ...prev, [key]: value }));
  };

  const applyTypographyPreset = (presetId: TypographyPresetId) => {
    const preset = TYPOGRAPHY_PRESETS[presetId];
    if (!preset) return;
    setRenderOptions(prev => ({
      ...prev,
      typographyPreset: preset.id,
      fontFamily: preset.fontFamily,
      baseFontPt: preset.baseFontPt,
      headingPtOffset: preset.headingPtOffset,
      bodyPtOffset: preset.bodyPtOffset,
      footerPtOffset: preset.footerPtOffset,
    }));
  };

  const handleResetTypography = () => {
    clearSavedTypography(docData.recordId, docData.revision || 1, docType);
    setRenderOptions(prev => ({
      ...prev,
      fontFamily: DEFAULT_RENDER_OPTIONS.fontFamily,
      baseFontPt: DEFAULT_RENDER_OPTIONS.baseFontPt,
      typographyPreset: DEFAULT_RENDER_OPTIONS.typographyPreset,
      headingPtOffset: DEFAULT_RENDER_OPTIONS.headingPtOffset,
      bodyPtOffset: DEFAULT_RENDER_OPTIONS.bodyPtOffset,
      footerPtOffset: DEFAULT_RENDER_OPTIONS.footerPtOffset,
    }));
    setNotice('Typography reset to approved Brandex layout.');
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

  const applicantCategory = classifyApplicantType(docData.appType);
  const partnersList: PartnerEntry[] = Array.isArray(docData.partners) ? docData.partners : [];
  const clampedTypo = clampTypographyOffsets(renderOptions);
  const estimatedClipWarnings = useMemo(
    () =>
      estimateClipWarnings({
        paperSize: renderOptions.paperSize,
        ...clampedTypo,
        classDescLength: docData.classDesc.length,
        addressLength: docData.address.length,
        partnerCount: partnersList.filter(p => p.name.trim()).length,
        advocatesLength: docData.advocatesList.length,
      }),
    [renderOptions.paperSize, clampedTypo, docData.classDesc.length, docData.address.length, partnersList, docData.advocatesList.length]
  );
  const allClipWarnings = useMemo(
    () => Array.from(new Set([...estimatedClipWarnings, ...runtimeOverflowPages])),
    [estimatedClipWarnings, runtimeOverflowPages]
  );
  const preExportWarnings = useMemo(
    () =>
      buildPreExportWarnings({
        appName: docData.appName,
        clientName: docData.clientName,
        appType: docData.appType,
        partners: partnersList,
        companySignatoryName: docData.companySignatoryName,
        companySignatoryCapacity: docData.companySignatoryCapacity,
        usageMode: docData.usageMode,
        usedSinceDate: docData.usedSinceDate,
        year: docData.year,
        hasApplicantSignature: Boolean(docData.applicantSignatureDataUrl),
        clipWarnings: allClipWarnings,
      }),
    [docData, partnersList, allClipWarnings]
  );

  const paperSpec = PAPER_SIZES[renderOptions.paperSize];
  const pageCount = docType === 'packet' ? 3 : docType === 'both' ? 2 : 1;
  const rawCanvasHeight = paperSpec.heightPx * pageCount + (pageCount - 1) * 24 + 36;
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
                { id: 'packet', label: 'Office Packet (3 Pages)' },
                { id: 'both', label: 'Client Review (TM-1 + TM-48)' },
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

        {docType !== 'tm1' && selectedCaseId && !loadingCaseDetail && String(docData.recordId) === selectedCaseId && (
          <section className="bx-card-sm mb-4 p-3" aria-label="Original case TM-48 documents">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">Original TM-48 · preserved Google Docs source</h2>
                <p className="text-xs text-[var(--muted)]">Open the existing case-specific document to retain its original image positions and layout. HTML below is a separate printable draft.</p>
              </div>
              <Link href={`/settings?legacyCaseId=${encodeURIComponent(selectedCaseId)}#legacy-generator`} className="bx-btn bx-btn-panel px-3 py-2 text-xs no-underline">Open preserved Legacy Generator</Link>
            </div>
            {originalTm48?.caseId === Number(selectedCaseId) && (originalTm48.error
              ? <p className="mt-2 text-xs">Saved document links could not be loaded. The existing case is unchanged.</p>
              : originalTm48.docs.length > 0
                ? <ul className="mt-2 space-y-1">{originalTm48.docs.map(doc => <li key={doc.id}><a href={doc.file_url} target="_blank" rel="noopener noreferrer" className="text-xs font-bold underline">{doc.file_name}</a><span className="ml-2 text-xs text-[var(--muted)]">{doc.created_at ? doc.created_at.slice(0, 10) : ''}</span></li>)}</ul>
                : <p className="mt-2 text-xs">No original TM-48 Google Docs reference is saved for this case. Use the preserved generator after verifying the case and destination.</p>)}
          </section>
        )}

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
                    currentRecordRef.current = null;
                    setSelectedCaseId('');
                    setDocData(createBlankTmDocData());
                    setRuntimeOverflowPages([]);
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

            {/* Stage-Aware Case Actions (replaces sandbox selector) */}
            <Stage1ActionsPanel
              selectedCaseId={selectedCaseId}
              docData={docData}
              docType={docType}
              preExportWarnings={preExportWarnings}
              savingMeta={savingMeta}
              onSelectDocType={setDocType}
              onMarkPacketPrepared={handleMarkPacketPrepared}
              onSaveExaminationNotice={handleSaveExaminationNotice}
              onSaveExaminationReply={handleSaveExaminationReply}
              onUploadAcknowledgmentProof={handleUploadAcknowledgmentProof}
              onUpdateProofMetadata={handleUpdateProofMetadata}
              onConfirmTmNumber={handleConfirmTmNumber}
            />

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
                    {docData.clientName && docData.clientName !== docData.appName && (
                      <div className="flex items-start gap-2 rounded-[4px] border border-[#b45309] bg-[#fffbeb] p-2 text-[11px] text-[#78350f]">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Client profile is <strong>{docData.clientName}</strong>. Forms keep the case&apos;s legal applicant (<strong>{docData.appName || 'UNSET'}</strong>) separate.
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Legal Applicant Name</label>
                        <input
                          value={docData.appName}
                          onChange={e => updateField('appName', e.target.value.toUpperCase())}
                          className="bx-input w-full p-2 text-xs font-bold uppercase"
                        />
                      </div>
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Application Type</label>
                        <select
                          value={docData.appType}
                          onChange={e => updateField('appType', e.target.value.toUpperCase())}
                          className="bx-input w-full cursor-pointer p-2 text-xs font-bold uppercase"
                        >
                          <option value="SOLE PROPRIETOR">SOLE PROPRIETOR</option>
                          <option value="PARTNERS">PARTNERS (2 = BOTH, 3+ = ALL)</option>
                          <option value="A PAKISTANI COMPANY">A PAKISTANI COMPANY</option>
                          {!['SOLE PROPRIETOR', 'PARTNERS', 'A PAKISTANI COMPANY'].includes(docData.appType) && (
                            <option value={docData.appType}>{docData.appType}</option>
                          )}
                        </select>
                      </div>
                    </div>

                    {applicantCategory === 'sole_proprietor' && (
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
                    )}

                    {applicantCategory === 'partnership' && (
                      <div className="space-y-2 rounded-[4px] border border-[var(--black)] bg-[var(--bg-alt)] p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="bx-label text-[10px]">
                            Named Partners ({partnersList.filter(p => p.name.trim()).length === 2 ? 'both are partners' : partnersList.filter(p => p.name.trim()).length >= 3 ? 'all are partners' : 'add 2+'})
                          </span>
                          <button
                            type="button"
                            onClick={() => updateField('partners', [...partnersList, { name: '', fatherName: '', cnic: '' }])}
                            className="bx-btn bx-btn-panel px-2 py-0.5 text-[10px]"
                          >
                            <Plus className="h-3 w-3" /> Add Partner
                          </button>
                        </div>
                        {partnersList.length === 0 && (
                          <p className="text-[10px] text-[var(--muted)]">Add named partners to derive &ldquo;both are partners&rdquo; or &ldquo;all are partners&rdquo; wording automatically.</p>
                        )}
                        {partnersList.map((partner, idx) => (
                          <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                            <input
                              value={partner.name}
                              onChange={e => {
                                const next = [...partnersList];
                                next[idx] = { ...next[idx], name: e.target.value.toUpperCase() };
                                updateField('partners', next);
                              }}
                              placeholder={`Partner ${idx + 1} full name`}
                              className="bx-input col-span-6 p-1.5 text-[11px] uppercase"
                            />
                            <input
                              value={partner.cnic || ''}
                              onChange={e => {
                                const next = [...partnersList];
                                next[idx] = { ...next[idx], cnic: e.target.value };
                                updateField('partners', next);
                              }}
                              placeholder="CNIC (optional)"
                              className="bx-input col-span-5 p-1.5 font-['DM_Mono',monospace] text-[10px]"
                            />
                            <button
                              type="button"
                              onClick={() => updateField('partners', partnersList.filter((_, i) => i !== idx))}
                              className="col-span-1 flex cursor-pointer justify-center p-1 text-[var(--danger)]"
                              aria-label="Remove partner"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {applicantCategory === 'company' && (
                      <div className="grid grid-cols-2 gap-2 rounded-[4px] border border-[var(--black)] bg-[var(--bg-alt)] p-2.5">
                        <div>
                          <label className="bx-label mb-1 block text-[10px]">Verified Signatory Name</label>
                          <input
                            value={docData.companySignatoryName || ''}
                            onChange={e => updateField('companySignatoryName', e.target.value.toUpperCase())}
                            placeholder="E.G. AHMED RAZA"
                            className="bx-input w-full p-1.5 text-[11px] uppercase"
                          />
                        </div>
                        <div>
                          <label className="bx-label mb-1 block text-[10px]">Designation / Capacity</label>
                          <input
                            value={docData.companySignatoryCapacity || ''}
                            onChange={e => updateField('companySignatoryCapacity', e.target.value.toUpperCase())}
                            placeholder="DIRECTOR / CEO"
                            className="bx-input w-full p-1.5 text-[11px] uppercase"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="bx-label mb-1 block text-[10px]">Usage Status</label>
                        <select
                          value={docData.usageMode || 'unconfirmed'}
                          onChange={e => updateField('usageMode', e.target.value as UsageMode)}
                          className="bx-input w-full cursor-pointer p-2 text-xs font-bold"
                        >
                          <option value="proposed">Proposed to be used</option>
                          <option value="used_since">Being used since (confirmed)</option>
                          <option value="unconfirmed">Unconfirmed (Legacy default: Proposed)</option>
                        </select>
                      </div>
                      {docData.usageMode === 'used_since' && (
                        <div>
                          <label className="bx-label mb-1 block text-[10px]">Confirmed Used Since</label>
                          <input
                            value={docData.usedSinceDate || docData.year}
                            onChange={e => {
                              const val = e.target.value.toUpperCase();
                              setDocData(prev => ({ ...prev, usedSinceDate: val, year: val }));
                            }}
                            placeholder="E.G. JAN 2024"
                            className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs uppercase"
                          />
                        </div>
                      )}
                    </div>
                    {docData.usageMode === 'unconfirmed' && docData.year && (
                      <p className="font-['DM_Mono',monospace] text-[10px] text-[#92400e]">
                        Legacy record stores &ldquo;{docData.year}&rdquo;. Forms default to &ldquo;PROPOSED TO BE USED&rdquo; — confirm Usage Status above before applying a historical date.
                      </p>
                    )}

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

                    {docData.recordId && (
                      <button
                        type="button"
                        disabled={savingMeta}
                        onClick={() => void handleSaveStage1Details()}
                        className="bx-btn bx-btn-teal w-full py-2 text-xs"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingMeta ? 'Saving…' : `Save Stage 1 Details to Case #${docData.recordId}`}
                      </button>
                    )}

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
                      <label className="bx-label mb-1 block text-[10px]">Actual E-Stamp ID (from issued document)</label>
                      <input value={docData.serialNo} onChange={e => updateField('serialNo', e.target.value.toUpperCase())} className="bx-input w-full p-2 font-['DM_Mono',monospace] text-xs font-bold" />
                    </div>
                    <div className="space-y-2 rounded-[4px] border-2 border-[var(--black)] bg-[var(--bg-alt)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="bx-label text-[10px]">Original stamped E-Stamp header (TM-48)</span>
                        {docData.issuedEStampHeader && <button type="button" onClick={() => setDocData(prev => ({...prev, issuedEStampHeader: undefined}))} className="text-[11px] font-bold text-[var(--danger)] underline">Remove</button>}
                      </div>
                      <input ref={eStampUploadRef} type="file" accept="image/png,image/jpeg" onChange={e => handleIssuedEStampUpload(e)} className="hidden" />
                      {eStampAttached ? <div className="text-xs font-bold break-all">{docData.issuedEStampHeader?.fileName} · attached for this case/revision</div> : <p className="text-[11px]">No matching original attached. The preview remains a draft.</p>}
                      <label className="flex items-start gap-2 text-[11px]">
                        <input type="checkbox" checked={eStampConfirmed} onChange={e => setEStampConfirmed(e.target.checked)} disabled={!eStampScope || loadingCaseDetail} />
                        <span>I confirm the uploaded source is an original issued image for this exact applicant and case.</span>
                      </label>
                      <button type="button" disabled={!eStampScope || !eStampConfirmed || loadingCaseDetail} onClick={() => eStampUploadRef.current?.click()} className="bx-btn bx-btn-panel w-full py-2 text-xs disabled:opacity-50"><Upload className="h-3.5 w-3.5" /> Upload original header (PNG/JPG)</button>
                      <div className="grid grid-cols-1 gap-2" aria-label="Original case-specific image slots">
                        {ESTAMP_IMAGE_SLOTS.map(slot => {
                          const label = slot === 'qr' ? 'Original QR image' : `Original image ${slot === 'image1' ? '1' : '2'}`;
                          const attached = isIssuedEStampSlotAttached(docData, slot);
                          return <div key={slot} className="flex items-center gap-2">
                            <input ref={el => {eStampSlotRefs.current[slot] = el;}} type="file" accept="image/png,image/jpeg" className="hidden" onChange={e => handleIssuedEStampUpload(e, slot)} />
                            <button type="button" disabled={!eStampScope || !eStampConfirmed || loadingCaseDetail} onClick={() => eStampSlotRefs.current[slot]?.click()} className="bx-btn bx-btn-panel flex-1 py-2 text-xs disabled:opacity-50"><Upload className="h-3.5 w-3.5" /> {label}{attached ? ' · attached' : ''}</button>
                            {attached && <button type="button" className="text-[11px] font-bold text-[var(--danger)] underline" onClick={() => setDocData(prev => ({...prev, issuedEStampSlots: {...prev.issuedEStampSlots, [slot]: undefined}}))}>Remove</button>}
                          </div>;
                        })}
                      </div>
                      <p className="text-[10px] leading-snug text-[var(--muted)]">Use either the full original header or the three original image slots. Partial images stay clearly marked as draft. Nothing is recreated or verified as issued; attachments remain private to this case session and are detached when identity changes. Inline editing is disabled while originals are attached.</p>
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

                    {/* Private Applicant / Signatory Signature Image (TM-48 only — separate from TM-1 advocate stroke) */}
                    <div className="space-y-2 rounded-[4px] border-2 border-[var(--black)] bg-[var(--bg-alt)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="bx-label text-[10px]">
                          Applicant / Signatory Signature (TM-48 Only)
                        </span>
                        {docData.applicantSignatureDataUrl && (
                          <button
                            type="button"
                            onClick={handleRemoveApplicantSignature}
                            className="cursor-pointer text-[11px] font-bold text-[var(--danger)] underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <input
                        ref={sigUploadRef}
                        type="file"
                        accept="image/png,image/jpeg"
                        onChange={handleApplicantSignatureUpload}
                        className="hidden"
                      />
                      {docData.applicantSignatureDataUrl ? (
                        <div className="flex items-center gap-3 rounded-[4px] border border-[var(--black)]/40 bg-white p-2">
                          <img
                            src={docData.applicantSignatureDataUrl}
                            alt="Applicant signature placement preview"
                            className="h-12 w-28 object-contain"
                          />
                          <div className="min-w-0 flex-1 text-[10px]">
                            <div className="truncate font-bold">{docData.applicantSignatureName || 'Uploaded signature'}</div>
                            <div className="text-[var(--muted)]">
                              Aspect ratio preserved · Scoped privately to {docData.recordId ? `Case #${docData.recordId} Rev ${docData.revision || 1}` : 'this draft session'}.
                            </div>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => sigUploadRef.current?.click()}
                          className="bx-btn bx-btn-panel w-full py-2 text-xs"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Upload Private PNG / JPG Signature (Optional)
                        </button>
                      )}
                      <p className="text-[10px] leading-snug text-[var(--muted)]">
                        Kept separate from the TM-1 advocate signature and never reused on another case. A signature image is not, by itself, verification of signing authority or a substitute for any required original. Already signed official scans stay unchanged.
                      </p>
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
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="bx-label text-[10px]">Typography Preset</label>
                        <button
                          type="button"
                          onClick={handleResetTypography}
                          className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-bold text-[var(--accent)] underline"
                        >
                          <RotateCcw className="h-2.5 w-2.5" /> Reset Approved
                        </button>
                      </div>
                      <select
                        value={renderOptions.typographyPreset}
                        onChange={e => applyTypographyPreset(e.target.value as TypographyPresetId)}
                        className="bx-input w-full cursor-pointer p-2 text-xs font-bold"
                      >
                        {Object.values(TYPOGRAPHY_PRESETS).map(preset => (
                          <option key={preset.id} value={preset.id}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-[10px] text-[var(--muted)]">
                        Saved per {docData.recordId ? `Case #${docData.recordId} Rev ${docData.revision || 1}` : `template (${docType})`}. E-Stamp section stays locked to Times New Roman.
                      </p>
                    </div>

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

                    <div className="space-y-2.5 rounded-[4px] border border-[var(--black)]/40 bg-[var(--bg-alt)] p-2.5">
                      <div>
                        <div className="mb-1 flex items-center justify-between font-['DM_Mono',monospace] text-xs">
                          <span className="bx-label text-[10px]">Base Font Scale</span>
                          <span className="font-bold tabular-nums">{renderOptions.baseFontPt.toFixed(1)} pt</span>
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

                      <div>
                        <div className="mb-1 flex items-center justify-between font-['DM_Mono',monospace] text-[10px]">
                          <span className="bx-label text-[10px]">Headings Offset</span>
                          <span className="font-bold tabular-nums">{renderOptions.headingPtOffset >= 0 ? `+${renderOptions.headingPtOffset.toFixed(1)}` : renderOptions.headingPtOffset.toFixed(1)} pt</span>
                        </div>
                        <input
                          type="range"
                          min={-1.5}
                          max={1.5}
                          step={0.5}
                          value={renderOptions.headingPtOffset}
                          onChange={e => updateOption('headingPtOffset', Number(e.target.value))}
                          className="w-full cursor-pointer accent-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between font-['DM_Mono',monospace] text-[10px]">
                          <span className="bx-label text-[10px]">Body Offset</span>
                          <span className="font-bold tabular-nums">{renderOptions.bodyPtOffset >= 0 ? `+${renderOptions.bodyPtOffset.toFixed(1)}` : renderOptions.bodyPtOffset.toFixed(1)} pt</span>
                        </div>
                        <input
                          type="range"
                          min={-1.5}
                          max={1.5}
                          step={0.5}
                          value={renderOptions.bodyPtOffset}
                          onChange={e => updateOption('bodyPtOffset', Number(e.target.value))}
                          className="w-full cursor-pointer accent-[var(--accent)]"
                        />
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between font-['DM_Mono',monospace] text-[10px]">
                          <span className="bx-label text-[10px]">Footer Offset</span>
                          <span className="font-bold tabular-nums">{renderOptions.footerPtOffset >= 0 ? `+${renderOptions.footerPtOffset.toFixed(1)}` : renderOptions.footerPtOffset.toFixed(1)} pt</span>
                        </div>
                        <input
                          type="range"
                          min={-1}
                          max={1}
                          step={0.5}
                          value={renderOptions.footerPtOffset}
                          onChange={e => updateOption('footerPtOffset', Number(e.target.value))}
                          className="w-full cursor-pointer accent-[var(--accent)]"
                        />
                      </div>
                    </div>

                    {/* Reserved custom font upload slot */}
                    <div className="rounded-[4px] border border-dashed border-[var(--black)]/40 bg-[var(--panel)] p-2 text-[10px] text-[var(--muted)]">
                      <div className="font-bold uppercase text-[var(--black)]">Custom Font Upload Slot (WOFF2 / TTF — Reserved)</div>
                      <p className="mt-0.5">
                        Custom font upload is deferred until licensed WOFF2/TTF fonts load reliably across both HTML preview and print/PDF export. Built-in presets remain active as fallback.
                      </p>
                    </div>

                    {allClipWarnings.length > 0 && (
                      <div role="alert" className="space-y-1 rounded-[4px] border border-[#b45309] bg-[#fffbeb] p-2 text-[10px] text-[#78350f]">
                        <div className="flex items-center gap-1 font-bold">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>Layout Clip / Overflow Warning</span>
                        </div>
                        <ul className="list-disc space-y-0.5 pl-4">
                          {allClipWarnings.map((warning, i) => (
                            <li key={i}>{warning}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2 pt-1 text-xs">
                      {(
                        [
                          ['showSignatureGraphic', 'Show Advocate Signature Stroke (TM-1, separate)'],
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
