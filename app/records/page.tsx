'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import Navbar from '@/app/components/Navbar';
import Footer from '@/app/components/Footer';
import DriveFolderPicker from '@/app/components/DriveFolderPicker';
import MonthlyCaseChart from '@/app/components/MonthlyCaseChart';
import DashboardPortfolioCharts from '@/app/components/DashboardPortfolioCharts';
import { AnimatedCheckmark, WorkflowStageProgress, type CheckmarkTone } from '@/app/components/AnimatedCheckmark';
import CaseLogo from '@/app/components/CaseLogo';
import { caseLogoSource, safeAssetHref } from '@/lib/asset-url';
import { validProofFile, DISPATCH_PROOF_TYPES, DELIVERY_RECEIPT_TYPES } from '@/lib/proof-policy';
import { RecordItem, ClientProfile, DocumentAttachment, HistoryLog } from '@/lib/standalone-db';
import { supabaseDB } from '@/lib/supabase-db';
import { CASE_STAGE_OPTIONS, CONSULTANT_DATA } from '@/lib/data';
import { formatCaseReference, toDateInputValue } from '@/lib/case-reference';
import { buildTmDocumentHtml, mapRecordToTmDocData } from '@/lib/doc-studio/templates';
import { validateWorkflowTransition } from '@/lib/case-workflow';
import { workflowPipelineAnalytics } from '@/lib/case-analytics';
import { buildCaseEditUpdates, getInlineAssetBytes, MAX_INLINE_ASSET_BYTES } from '@/lib/case-edit-payload';
import { readWorkspacePreferences } from '@/lib/workspace-preferences';
import { requireClientProfiles } from '@/lib/client-read';
import { isDisplayableCase } from '@/lib/record-visibility';
import {
  CheckSquare,
  Square,
  Download,
  Upload,
  BarChart3,
  RefreshCw,
  X,
  Plus,
  HelpCircle,
  Settings,
  Check,
  Truck,
  PackageCheck,
  FileText,
  Pencil,
  Trash2,
  Receipt,
  Eye,
  Paperclip,
  Search,
  ChevronUp,
  ChevronDown,
  Printer,
  ExternalLink,
  CheckCircle2,
  FileDown,
} from 'lucide-react';

// Highlight query matches in text
function HighlightText({ text, query }: { text?: string | number | null; query: string }) {
  if (text === undefined || text === null || text === '') return <span>—</span>;
  const str = String(text);
  if (!query || !query.trim()) return <>{str}</>;
  const q = query.trim();
  const escaped = q.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
  const parts = str.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={i}
            className="bg-[var(--accent3)] text-[var(--black)] font-bold px-0.5 border border-[var(--black)]"
          >
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </>
  );
}

// Format short date
function formatShortDate(d?: string) {
  const value = toDateInputValue(d || '');
  if (!value) return d || '—';
  const [year, month, day] = value.split('-');
  return `${day}-${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month) - 1]}-${year.slice(-2)}`;
}

type TableColumn = 'date' | 'selectionMenu' | 'clientCode' | 'caseNo' | 'folder' | 'classNo' | 'status' | 'filingProcess' | 'appName';
function columnValue(record: RecordItem, column: TableColumn): string {
  if (column === 'clientCode') return record.clientCode ? String(record.clientCode).padStart(3, '0') : '';
  if (column === 'caseNo') return record.caseNo ? String(record.caseNo).padStart(3, '0') : '';
  return String(record[column] || '');
}

function isApprovedOrFinalizedStatus(status?: string): boolean {
  const s = String(status || '').toUpperCase();
  return s.includes('APPROVED') || s.includes('DISPATCHED') || s.includes('DELIVERED');
}

function ColumnControl({ label, value, direction, onSort, onFilter }: {
  label: string; value: string; direction?: 'asc' | 'desc'; onSort: () => void; onFilter: (value: string) => void;
}) {
  return <div className="min-w-20">
    <button type="button" onClick={onSort} className="whitespace-nowrap cursor-pointer hover:text-[var(--accent3)]" aria-label={`Sort by ${label}`}>{label} {direction === 'asc' ? '↑' : direction === 'desc' ? '↓' : '↕'}</button>
    <details className="mt-1 text-[10px] font-normal normal-case tracking-normal">
      <summary className={`cursor-pointer select-none ${value ? 'font-bold text-[var(--accent3)]' : 'text-[var(--panel)]/75 hover:text-white'}`}>{value ? `Filtered: "${value}"` : 'Filter'}</summary>
      <div className="mt-1 flex items-center gap-1">
        <input aria-label={`Filter ${label}`} value={value} onChange={event => onFilter(event.target.value)} className="bx-input w-24 px-1.5 py-1 text-xs" placeholder="Contains…" />
        {value && (
          <button type="button" onClick={() => onFilter('')} className="rounded-[4px] border border-white/40 px-1.5 py-0.5 text-[10px] text-[var(--panel)] hover:bg-white/15 cursor-pointer" aria-label={`Clear ${label} filter`}>
            ×
          </button>
        )}
      </div>
    </details>
  </div>;
}

// Format class number purely as number (1-45)
function formatClassPure(c?: string | number) {
  if (!c) return '—';
  const digits = String(c).replace(/\D/g, '');
  return digits || String(c);
}

export default function RecordsPage() {
  const [allRecords, setAllRecords] = useState<RecordItem[]>([]);
  const [showIncompleteRecords, setShowIncompleteRecords] = useState(false);
  const [savedClients, setSavedClients] = useState<ClientProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [dbSource, setDbSource] = useState<'supabase' | 'local'>('supabase');

  // 1. Default status is "PENDING & IN REVIEW"
  const [filterStatus, setFilterStatus] = useState<string>('PENDING_IN_REVIEW');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterYear, setFilterYear] = useState('');
  const [selectedConsultants, setSelectedConsultants] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'date-desc' | 'date-asc' | 'mark' | 'status'>('date-desc');
  const [pageSize, setPageSize] = useState<number>(50);
  const [columnFilters, setColumnFilters] = useState<Partial<Record<TableColumn, string>>>({});
  const [columnSort, setColumnSort] = useState<{ column: TableColumn; direction: 'asc' | 'desc' } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  // Bulk Selection & Dashboard View
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [bulkNoticeTone, setBulkNoticeTone] = useState<CheckmarkTone | null>(null);
  const [bulkGenerating, setBulkGenerating] = useState(false);
  const [selectedClientForAssign, setSelectedClientForAssign] = useState<string>('');
  const [showAnalytics, setShowAnalytics] = useState(true);
  const [recentlyCompletedWorkflow, setRecentlyCompletedWorkflow] = useState<{
    ids: number[];
    stage: 'APPROVED' | 'REJECTED' | 'DISPATCHED' | 'DELIVERED';
    nonce: number;
  } | null>(null);

  // Floating Action Button & Modals
  const [fabOpen, setFabOpen] = useState(false);
  const [helpModalOpen, setHelpModalOpen] = useState(false);

  // Workflow Stage Transition Modals
  // Approved/Rejected modal
  const [approveRejectModal, setApproveRejectModal] = useState<{
    open: boolean;
    record?: RecordItem;
    isBulk?: boolean;
    decision: 'APPROVED' | 'REJECTED';
    notes: string;
  }>({
    open: false,
    decision: 'APPROVED',
    notes: ''
  });

  // Dispatch modal
  const [dispatchModal, setDispatchModal] = useState<{
    open: boolean;
    record?: RecordItem;
    isBulk?: boolean;
    date: string;
    note: string;
    trackingId: string;
    dispatchedImage?: string;
    dispatchedDocName?: string;
    dispatchedDocType?: string;
  }>({
    open: false,
    date: new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
    note: '',
    trackingId: '',
    dispatchedImage: '',
    dispatchedDocName: '',
    dispatchedDocType: ''
  });

  // Delivered modal
  const [deliveredModal, setDeliveredModal] = useState<{
    open: boolean;
    record?: RecordItem;
    isBulk?: boolean;
    date: string;
    receiverName: string;
    receiptImage: string;
  }>({
    open: false,
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }),
    receiverName: '',
    receiptImage: ''
  });

  // Receipt & Proof Viewer Modal (for full-size viewing of dispatch receipt or delivery receipt)
  const [proofModal, setProofModal] = useState<{
    open: boolean;
    title: string;
    url: string;
    docName?: string;
    docType?: string;
  }>({
    open: false,
    title: '',
    url: ''
  });

  // Edit Single Record Modal
  const [editingRecord, setEditingRecord] = useState<RecordItem | null>(null);
  const [originalEditingRecord, setOriginalEditingRecord] = useState<RecordItem | null>(null);
  const [editCustomFirm, setEditCustomFirm] = useState(false);
  const [savingRecord, setSavingRecord] = useState(false);
  const [editingDocuments, setEditingDocuments] = useState<DocumentAttachment[]>([]);
  const [loadingEditingDocuments, setLoadingEditingDocuments] = useState(false);
  const [workflowHistory, setWorkflowHistory] = useState<HistoryLog[]>([]);
  const [loadingWorkflowHistory, setLoadingWorkflowHistory] = useState(false);
  const [workflowHistoryError, setWorkflowHistoryError] = useState('');
  const [newDocumentName, setNewDocumentName] = useState('');
  const [newDocumentUrl, setNewDocumentUrl] = useState('');
  const [pdfExportingId, setPdfExportingId] = useState<number | null>(null);
  const [highlightedRecordId, setHighlightedRecordId] = useState<number | null>(null);
  const [generationReceipt, setGenerationReceipt] = useState<{
    id: number;
    ref?: string;
    folder?: string;
    classNo?: string;
    appName?: string;
    serialNo?: string;
    folderUrl?: string;
    tm1Url?: string;
    tm48Url?: string;
    completedAt: number;
    seconds?: number;
  } | null>(null);

  useEffect(() => {
    if (!editingRecord?.id) { setWorkflowHistory([]); setWorkflowHistoryError(''); return; }
    let active = true;
    setLoadingWorkflowHistory(true);
    setWorkflowHistoryError('');
    supabaseDB.getHistory(editingRecord.id)
      .then(entries => { if (active) setWorkflowHistory(entries); })
      .catch(error => { if (active) setWorkflowHistoryError(error instanceof Error ? error.message : 'Workflow history could not be loaded.'); })
      .finally(() => { if (active) setLoadingWorkflowHistory(false); });
    return () => { active = false; };
  }, [editingRecord?.id]);

  // File input refs & post-generation receipt hydration
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const genParam = Number(params.get('generatedId') || params.get('caseId') || '');
      if (Number.isSafeInteger(genParam) && genParam > 0) {
        setHighlightedRecordId(genParam);
      }
      const value = sessionStorage.getItem('brandex_generation_receipt');
      sessionStorage.removeItem('brandex_generation_receipt');
      if (!value) return;
      const receipt = JSON.parse(value);
      if (Number.isSafeInteger(receipt.id) && receipt.id > 0 && Number.isFinite(receipt.completedAt) && Date.now() - receipt.completedAt >= 0 && Date.now() - receipt.completedAt < 300000) {
        setGenerationReceipt(receipt);
        setHighlightedRecordId(receipt.id);
        setBulkNotice(`Documents generated and references saved for case #${receipt.id}${Number.isFinite(receipt.seconds) ? ` in ${receipt.seconds} seconds` : ''}.`);
      }
    } catch { /* A missing browser receipt must not prevent loading real records. */ }
  }, []);

  const receiptImgInputRef = useRef<HTMLInputElement>(null);
  const dispatchDocInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNewDocumentName('');
    setNewDocumentUrl('');
    if (!editingRecord?.id) { setEditingDocuments([]); return; }
    let active = true;
    setLoadingEditingDocuments(true);
    supabaseDB.getDocumentReferences(editingRecord.id)
      .then(documents => { if (active) setEditingDocuments(documents); })
      .catch(error => { if (active) setErrorMsg(error instanceof Error ? error.message : 'Case attachments could not be loaded.'); })
      .finally(() => { if (active) setLoadingEditingDocuments(false); });
    return () => { active = false; };
  }, [editingRecord?.id]);

  useEffect(() => {
    const preferences = readWorkspacePreferences();
    setPageSize(preferences.pageSize);
    loadAllRecords();
  }, []);

  const loadAllRecords = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [recordsResult, clientsResult] = await Promise.all([
        supabaseDB.getRecords({ includeImageData: false }),
        supabaseDB.getClients(),
      ]);
      if (recordsResult.error) throw new Error(`Supabase records could not be loaded: ${recordsResult.error}`);
      const clients = requireClientProfiles(clientsResult);
      setSavedClients(clients);
      setDbSource(recordsResult.source);
      setAllRecords(recordsResult.records);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load records');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEditRecord = (r: RecordItem) => {
    const firm = (r.lawFirm || r.conName || '').trim().toUpperCase();
    setEditCustomFirm(Boolean(firm && !CONSULTANT_DATA.some(c => c.name.toUpperCase() === firm)));
    setEditingRecord({ ...r });
    setOriginalEditingRecord({ ...r });
    if (!r.id) return;
    void supabaseDB.getRecord(r.id).then(full => {
      if (!full) return;
      const hydratedAssets = {
        img: full.img,
        dispatchedImage: full.dispatchedImage,
        dispatchedDocName: full.dispatchedDocName,
        dispatchedDocType: full.dispatchedDocType,
        dispatchDocumentId: full.dispatchDocumentId,
        receiptImage: full.receiptImage,
      };
      setOriginalEditingRecord(current => {
        if (!current || current.id !== r.id) return current;
        return { ...current, ...hydratedAssets };
      });
      setEditingRecord(current => {
        if (!current || current.id !== r.id) return current;
        return {
          ...current,
          img: current.img === r.img ? full.img : current.img,
          dispatchedImage: current.dispatchedImage === r.dispatchedImage ? full.dispatchedImage : current.dispatchedImage,
          dispatchedDocName: current.dispatchedDocName === r.dispatchedDocName ? full.dispatchedDocName : current.dispatchedDocName,
          dispatchedDocType: current.dispatchedDocType === r.dispatchedDocType ? full.dispatchedDocType : current.dispatchedDocType,
          dispatchDocumentId: current.dispatchDocumentId === r.dispatchDocumentId ? full.dispatchDocumentId : current.dispatchDocumentId,
          receiptImage: current.receiptImage === r.receiptImage ? full.receiptImage : current.receiptImage,
        };
      });
    }).catch(() => {});
  };

  const handleConvertToPdf = async (record: RecordItem) => {
    if (!record.id || pdfExportingId === record.id) return;
    setPdfExportingId(record.id);
    setErrorMsg('');
    try {
      const fullRecord = (await supabaseDB.getRecord(record.id)) || record;
      const mapped = mapRecordToTmDocData(fullRecord);
      if (mapped.imgSrc && !mapped.imgSrc.startsWith('data:')) {
        try {
          const fetchUrl = caseLogoSource(fullRecord.id, fullRecord.img) || mapped.imgSrc;
          if (fetchUrl.startsWith('/')) {
            const resp = await fetch(fetchUrl, { credentials: 'same-origin' });
            if (resp.ok) {
              const blob = await resp.blob();
              if (blob.type.startsWith('image/')) {
                mapped.imgSrc = await new Promise<string>((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
                  reader.onerror = () => reject(new Error('Failed to read image'));
                  reader.readAsDataURL(blob);
                });
              }
            }
          }
        } catch {
          // Keep original URL if inline conversion fails
        }
      }

      const html = buildTmDocumentHtml('both', mapped, { editablePreview: false });
      const frame = document.createElement('iframe');
      frame.style.position = 'fixed';
      frame.style.right = '0';
      frame.style.bottom = '0';
      frame.style.width = '0';
      frame.style.height = '0';
      frame.style.border = '0';
      frame.setAttribute('aria-hidden', 'true');
      frame.srcdoc = html;
      frame.onload = () => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } finally {
          window.setTimeout(() => frame.remove(), 60000);
        }
      };
      document.body.appendChild(frame);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF conversion could not be prepared.');
    } finally {
      setPdfExportingId(null);
    }
  };

  // Helper date parser
  const parseDateForSort = (d: string) => {
    const value = toDateInputValue(d || '');
    return value ? Date.parse(`${value}T00:00:00Z`) : 0;
  };

  const displayRecords = useMemo(() => showIncompleteRecords ? allRecords : allRecords.filter(isDisplayableCase), [allRecords, showIncompleteRecords]);
  const incompleteRecordCount = allRecords.length - displayRecords.filter(isDisplayableCase).length;

  // List of all unique consultants for multi-select filter
  const allConsultantsList = useMemo(() => {
    const set = new Set<string>();
    displayRecords.forEach(r => {
      const c = (r.lawFirm || r.conName || '').trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort();
  }, [displayRecords]);

  // List of unique years
  const yearsList = useMemo(() => {
    const set = new Set<string>();
    displayRecords.forEach(r => {
      if (r.year) set.add(String(r.year).trim());
    });
    return Array.from(set).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
  }, [displayRecords]);

  // Filtered & Sorted records
  const filteredAndSortedRecords = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const st = filterStatus.toUpperCase();
    const y = filterYear.trim();

    const filtered = displayRecords.filter(r => {
      if (Object.entries(columnFilters).some(([column, value]) => !columnValue(r, column as TableColumn).toLowerCase().includes((value || '').trim().toLowerCase()))) return false;
      const recordStatus = String(r.status || '').toUpperCase();

      // Default Status Filter: PENDING & IN REVIEW
      if (st === 'PENDING_IN_REVIEW') {
        const isPendingOrReview = recordStatus.includes('PENDING') || recordStatus.includes('REVIEW') || recordStatus.includes('GENERATING');
        if (!isPendingOrReview) return false;
      } else if (st && st !== 'ALL') {
        if (!recordStatus.includes(st)) return false;
      }

      // Year filter
      if (y && String(r.year || '').trim() !== y) return false;

      // Multi-select Legal Consultant filter
      if (selectedConsultants.length > 0) {
        const firm = (r.lawFirm || r.conName || '').toUpperCase();
        const matches = selectedConsultants.some(c => firm.includes(c.toUpperCase()));
        if (!matches) return false;
      }

      // Query search
      if (!q) return true;
      return [
        r.folder,
        r.tm,
        r.appName,
        r.appTrade,
        r.lawFirm,
        r.conName,
        r.classNo,
        r.status,
        r.trackingId,
        r.clientCode,
        r.caseNo,
        r.date,
        r.dispatchedDate,
        r.deliveredDate,
        r.receiverName
      ].some(v => String(v || '').toLowerCase().includes(q));
    });

    return filtered.sort((a, b) => {
      if (columnSort) {
        const left = columnValue(a, columnSort.column);
        const right = columnValue(b, columnSort.column);
        const comparison = columnSort.column === 'date'
          ? toDateInputValue(left).localeCompare(toDateInputValue(right))
          : left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
        return comparison * (columnSort.direction === 'asc' ? 1 : -1);
      }
      if (sortBy === 'date-desc') return parseDateForSort(b.date) - parseDateForSort(a.date);
      if (sortBy === 'date-asc') return parseDateForSort(a.date) - parseDateForSort(b.date);
      if (sortBy === 'mark') return (a.folder || '').localeCompare(b.folder || '');
      if (sortBy === 'status') return (a.status || '').localeCompare(b.status || '');
      return 0;
    });
  }, [displayRecords, searchQuery, filterStatus, filterYear, selectedConsultants, sortBy, columnFilters, columnSort]);

  const columnControl = (column: TableColumn, label: string) => <ColumnControl label={label} value={columnFilters[column] || ''}
    direction={columnSort?.column === column ? columnSort.direction : undefined}
    onSort={() => { setColumnSort(current => ({ column, direction: current?.column === column && current.direction === 'asc' ? 'desc' : 'asc' })); setCurrentPage(1); }}
    onFilter={value => { setColumnFilters(current => ({ ...current, [column]: value })); setCurrentPage(1); }} />;

  const caseSummary = useMemo(() => workflowPipelineAnalytics(displayRecords), [displayRecords]);

  const activeColumnFilterEntries = useMemo(
    () => Object.entries(columnFilters).filter(([, value]) => Boolean((value || '').trim())),
    [columnFilters]
  );
  const hasAnyActiveFilter =
    filterStatus !== 'ALL' ||
    Boolean(searchQuery.trim()) ||
    Boolean(filterYear) ||
    selectedConsultants.length > 0 ||
    activeColumnFilterEntries.length > 0;

  const clearAllFilters = () => {
    setFilterStatus('ALL');
    setSearchQuery('');
    setFilterYear('');
    setSelectedConsultants([]);
    setColumnFilters({});
    setCurrentPage(1);
  };

  const triggerWorkflowCompletion = (ids: number[], stage: 'APPROVED' | 'REJECTED' | 'DISPATCHED' | 'DELIVERED') => {
    const tone: CheckmarkTone =
      stage === 'DELIVERED'
        ? 'delivered'
        : stage === 'DISPATCHED'
        ? 'dispatched'
        : stage === 'REJECTED'
        ? 'rejected'
        : 'approved';
    setBulkNoticeTone(tone);
    setRecentlyCompletedWorkflow({ ids, stage, nonce: Date.now() });
    setTimeout(() => {
      setRecentlyCompletedWorkflow(current => (current && Date.now() - current.nonce >= 3000 ? null : current));
    }, 3200);
  };

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRecords.length / pageSize));
  const pageRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredAndSortedRecords.slice(start, start + pageSize);
  }, [filteredAndSortedRecords, currentPage, pageSize]);

  // Bulk Selection Helpers
  const isAllCurrentSelected = pageRecords.length > 0 && pageRecords.every(r => selectedIds.includes(r.id));

  const toggleSelectAll = () => {
    if (isAllCurrentSelected) {
      const pageIdSet = new Set(pageRecords.map(r => r.id));
      setSelectedIds(prev => prev.filter(id => !pageIdSet.has(id)));
    } else {
      const newIds = Array.from(new Set([...selectedIds, ...pageRecords.map(r => r.id)]));
      setSelectedIds(newIds);
    }
  };

  const toggleSelectRow = (id: number) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  // Bulk Reassign to Saved Client
  const handleBulkAssignClient = async () => {
    if (!selectedClientForAssign || selectedIds.length === 0) return;
    const client = savedClients.find(c => String(c.id) === selectedClientForAssign);
    if (!client) return;

    try {
      await supabaseDB.bulkAssignClient(selectedIds, client);
      await loadAllRecords();
      setBulkNotice(`✓ Reassigned ${selectedIds.length} cases to client "${client.client_name}" (#${client.client_code})`);
      setSelectedIds([]);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to reassign selected cases');
    }
    setTimeout(() => setBulkNotice(null), 4000);
  };

  const handleBulkGenerateDocuments = async () => {
    if (!selectedIds.length || bulkGenerating) return;
    if (selectedIds.length > 50) {
      setErrorMsg('Generate documents for up to 50 selected cases at a time.');
      return;
    }
    setBulkGenerating(true);
    setErrorMsg('');
    try {
      const results = await supabaseDB.bulkGenerateDocuments(selectedIds);
      const succeeded = results.filter(result => result.ok).length;
      const failed = results.filter(result => !result.ok);
      setBulkNotice(`Document generation complete: ${succeeded} succeeded, ${failed.length} failed.`);
      if (failed.length) setErrorMsg(failed.map(result => `Case #${result.id}: ${result.error || 'Generation failed'}`).join('\n'));
      await loadAllRecords();
      setSelectedIds([]);
    } catch (error: any) {
      setErrorMsg(error.message || 'Bulk document generation failed.');
    } finally {
      setBulkGenerating(false);
    }
  };

  // Stage Transition Triggers:
  // Rules are: Pending / In Review > Approved / Rejected > Dispatched > Delivered
  const handleOpenStageTransition = (record: RecordItem, targetStage: string) => {
    const current = (record.status || '').toUpperCase();

    if (targetStage === 'APPROVED_OR_REJECTED') {
      const approved = validateWorkflowTransition(current, 'APPROVED');
      const rejected = validateWorkflowTransition(current, 'REJECTED');
      if (!approved.valid && !rejected.valid) { setErrorMsg(approved.error || rejected.error || 'This case cannot be advanced from its current status.'); return; }
      setApproveRejectModal({
        open: true,
        record,
        decision: 'APPROVED',
        notes: ''
      });
    } else if (targetStage === 'DISPATCHED') {
      if (current !== 'APPROVED') { setErrorMsg('Only APPROVED cases can be dispatched.'); return; }
      setDispatchModal({
        open: true,
        record,
        date: new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
        note: record.dispatchedNote || '',
        trackingId: record.trackingId || '',
        dispatchedImage: record.dispatchedImage || '',
        dispatchedDocName: record.dispatchedDocName || '',
        dispatchedDocType: record.dispatchedDocType || ''
      });
    } else if (targetStage === 'DELIVERED') {
      if (current !== 'DISPATCHED') { setErrorMsg('Only DISPATCHED cases can be marked delivered.'); return; }
      setDeliveredModal({
        open: true,
        record,
        date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }),
        receiverName: record.receiverName || '',
        receiptImage: record.receiptImage || ''
      });
    }
  };

  // Submit Approved or Rejected Decision
  const handleSaveApproveReject = async () => {
    try {
    let completedIds: number[] = [];
    if (approveRejectModal.record) {
      const r = approveRejectModal.record;
      await supabaseDB.updateRecord(r.id, {
        status: approveRejectModal.decision,
        notes: approveRejectModal.notes ? `${r.notes || ''} [Decision: ${approveRejectModal.notes}]` : r.notes
      });
      completedIds = [r.id];
      setBulkNotice(`Case ${r.folder} marked as ${approveRejectModal.decision}`);
    } else if (approveRejectModal.isBulk && selectedIds.length > 0) {
      await supabaseDB.bulkUpdateStatus(selectedIds, approveRejectModal.decision, approveRejectModal.notes || `Bulk marked as ${approveRejectModal.decision}`);
      completedIds = [...selectedIds];
      setBulkNotice(`Marked ${selectedIds.length} cases as ${approveRejectModal.decision}`);
      setSelectedIds([]);
    }
    triggerWorkflowCompletion(completedIds, approveRejectModal.decision);
    setApproveRejectModal({ open: false, decision: 'APPROVED', notes: '' });
    await loadAllRecords();
    setTimeout(() => { setBulkNotice(null); setBulkNoticeTone(null); }, 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update case status');
    }
  };

  // Submit Dispatch Details (Including courier tracking and proof of sending)
  const handleSaveDispatch = async () => {
    try {
    let completedIds: number[] = [];
    if (dispatchModal.record) {
      const r = dispatchModal.record;
      await supabaseDB.updateRecord(r.id, {
        status: 'DISPATCHED',
        dispatchedDate: dispatchModal.date,
        dispatchedNote: dispatchModal.note,
        trackingId: dispatchModal.trackingId || r.trackingId,
        dispatchedImage: dispatchModal.dispatchedImage,
        dispatchedDocName: dispatchModal.dispatchedDocName,
        dispatchedDocType: dispatchModal.dispatchedDocType
      });
      completedIds = [r.id];
      setBulkNotice(`Case ${r.folder} marked as DISPATCHED.`);
    } else if (dispatchModal.isBulk && selectedIds.length > 0) {
      await supabaseDB.bulkUpdateStatus(selectedIds, 'DISPATCHED', `Bulk dispatched on ${dispatchModal.date}. ${dispatchModal.note}`, {
        dispatchedDate: dispatchModal.date,
        dispatchedNote: dispatchModal.note,
        trackingId: dispatchModal.trackingId,
        dispatchedImage: dispatchModal.dispatchedImage,
        dispatchedDocName: dispatchModal.dispatchedDocName,
        dispatchedDocType: dispatchModal.dispatchedDocType
      });
      completedIds = [...selectedIds];
      setBulkNotice(`Marked ${selectedIds.length} cases as DISPATCHED.`);
      setSelectedIds([]);
    }
    triggerWorkflowCompletion(completedIds, 'DISPATCHED');
    setDispatchModal({
      open: false,
      date: '',
      note: '',
      trackingId: '',
      dispatchedImage: '',
      dispatchedDocName: '',
      dispatchedDocType: ''
    });
    await loadAllRecords();
    setTimeout(() => { setBulkNotice(null); setBulkNoticeTone(null); }, 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save dispatch details');
    }
  };

  // Submit Delivered Details
  const handleSaveDelivered = async () => {
    try {
    let completedIds: number[] = [];
    if (deliveredModal.record) {
      const r = deliveredModal.record;
      await supabaseDB.updateRecord(r.id, {
        status: 'DELIVERED',
        deliveredDate: deliveredModal.date,
        receiverName: deliveredModal.receiverName,
        receiptImage: deliveredModal.receiptImage
      });
      completedIds = [r.id];
      setBulkNotice(`Case ${r.folder} marked as DELIVERED to ${deliveredModal.receiverName}`);
    } else if (deliveredModal.isBulk && selectedIds.length > 0) {
      await supabaseDB.bulkUpdateStatus(selectedIds, 'DELIVERED', `Bulk delivered on ${deliveredModal.date}. Receiver: ${deliveredModal.receiverName}`, {
        deliveredDate: deliveredModal.date,
        receiverName: deliveredModal.receiverName,
        receiptImage: deliveredModal.receiptImage
      });
      completedIds = [...selectedIds];
      setBulkNotice(`Marked ${selectedIds.length} cases as DELIVERED.`);
      setSelectedIds([]);
    }
    triggerWorkflowCompletion(completedIds, 'DELIVERED');
    setDeliveredModal({ open: false, date: '', receiverName: '', receiptImage: '' });
    await loadAllRecords();
    setTimeout(() => { setBulkNotice(null); setBulkNoticeTone(null); }, 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save delivery details');
    }
  };

  // Handle receipt image upload for Delivery confirmation
  const handleReceiptImgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!validProofFile(file, true)) { setErrorMsg('Delivery receipt must be a PNG or JPEG no larger than 8 MB.'); e.target.value = ''; return; }
    const reader = new FileReader();
    reader.onload = (ev) => {
      setDeliveredModal(prev => ({ ...prev, receiptImage: ev.target?.result as string }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Handle Proof of Sending (Receipt / Doc / Waybill) upload for Dispatch
  const handleDispatchFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!validProofFile(file)) { setErrorMsg('Dispatch proof must be a PDF, PNG, or JPEG no larger than 8 MB.'); e.target.value = ''; return; }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      setDispatchModal(prev => ({
        ...prev,
        dispatchedImage: result,
        dispatchedDocName: file.name,
        dispatchedDocType: file.type
      }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddDocumentReference = async () => {
    if (!editingRecord) return;
    const name = newDocumentName.trim();
    const rawUrl = newDocumentUrl.trim();
    if (!name || !rawUrl) { setErrorMsg('Enter both an attachment name and a secure document URL.'); return; }
    let parsed: URL;
    try { parsed = new URL(rawUrl); } catch { setErrorMsg('Enter a valid HTTPS document URL.'); return; }
    if (parsed.protocol !== 'https:') { setErrorMsg('Only secure HTTPS document links are accepted.'); return; }
    try {
      await supabaseDB.saveDocumentReferences([{ record_id: editingRecord.id, file_name: name, file_type: 'application/octet-stream', file_url: parsed.toString() }]);
      setEditingDocuments(await supabaseDB.getDocumentReferences(editingRecord.id));
      setNewDocumentName('');
      setNewDocumentUrl('');
      setBulkNotice('Attachment link saved. Existing documents were preserved.');
      setTimeout(() => setBulkNotice(null), 4000);
    } catch (error) { setErrorMsg(error instanceof Error ? error.message : 'Attachment link could not be saved.'); }
  };

  const handleSelectDispatchProof = async (document: DocumentAttachment) => {
    if (!editingRecord || savingRecord) return;
    const caseId = editingRecord.id;
    setSavingRecord(true);
    try {
      const updated = await supabaseDB.updateRecordWithHistory(caseId, { dispatchDocumentId: document.id }, 'Existing attachment selected as current dispatch proof');
      if (!updated) throw new Error('Proof selection was not confirmed. Reload before retrying.');
      const proof = { dispatchDocumentId: updated.dispatchDocumentId, dispatchedImage: updated.dispatchedImage, dispatchedDocName: updated.dispatchedDocName, dispatchedDocType: updated.dispatchedDocType };
      setEditingRecord(current => current?.id === caseId ? { ...current, ...proof } : current);
      setOriginalEditingRecord(current => current?.id === caseId ? { ...current, ...proof } : current);
      setBulkNotice('Current dispatch proof saved. Document history was preserved.');
      await loadAllRecords();
    } catch (error) { setErrorMsg(error instanceof Error ? error.message : 'Proof selection failed.'); }
    finally { setSavingRecord(false); }
  };

  // Handle single record edit save
  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    const cnicDigits = String(editingRecord.cnic || '').replace(/\D/g, '');
    if (cnicDigits && !/^\d{13}$/.test(cnicDigits)) { setErrorMsg('CNIC must contain exactly 13 digits (for example, 35201-1234567-1).'); return; }
    setSavingRecord(true);
    try {
      const updates = originalEditingRecord
        ? buildCaseEditUpdates(editingRecord, originalEditingRecord)
        : editingRecord;
      if (getInlineAssetBytes(updates) > MAX_INLINE_ASSET_BYTES) {
        throw new Error('Combined inline images must be 8 MB or smaller.');
      }
      if (Object.keys(updates).length > 0) {
        await supabaseDB.updateRecordWithHistory(editingRecord.id, updates, 'Case metadata edited directly in CMS');
      }
      setBulkNotice(`✓ Updated details for case ${editingRecord.folder}`);
      setEditingRecord(null);
      setOriginalEditingRecord(null);
      await loadAllRecords();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update record');
    } finally {
      setSavingRecord(false);
      setTimeout(() => setBulkNotice(null), 4000);
    }
  };

  const handleDeleteRecord = async (id: number, name: string) => {
    if (confirm(`Are you sure you want to delete case "${name}"?`)) {
      try {
        await supabaseDB.deleteRecord(id);
        await loadAllRecords();
        setBulkNotice(`Case "${name}" removed.`);
        setTimeout(() => setBulkNotice(null), 4000);
      } catch (err: any) {
        setErrorMsg(err.message || 'Failed to delete case');
      }
    }
  };

  const statusBadge = (status: string) => {
    const s = String(status || '').toUpperCase();
    if (s.includes('DELIVERED')) return 'bg-[var(--accent4)] text-white';
    if (s.includes('DISPATCHED')) return 'bg-[var(--info)] text-white';
    if (s.includes('APPROVED')) return 'bg-[var(--accent2)] text-white';
    if (s.includes('REJECT')) return 'bg-[var(--danger)] text-white';
    if (s.includes('GENERATING')) return 'bg-[var(--filed)] text-white';
    if (s.includes('REVIEW')) return 'bg-[var(--accent3)] text-[var(--black)]';
    return 'bg-[var(--panel)] text-[var(--black)]';
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--black)] relative">
      <Navbar />

      {/* Hidden Receipt Image File Input */}
      <input
        type="file"
        ref={receiptImgInputRef}
        accept={DELIVERY_RECEIPT_TYPES.join(',')}
        onChange={handleReceiptImgUpload}
        className="hidden"
      />

      {/* Hidden Dispatch Receipt / Doc File Input (Images & PDFs) */}
      <input
        type="file"
        ref={dispatchDocInputRef}
        accept={DISPATCH_PROOF_TYPES.join(',')}
        onChange={handleDispatchFileUpload}
        className="hidden"
      />

      <div className="w-full max-w-[1460px] mx-auto p-4 sm:p-7 pb-24 flex-1">
        {/* Header Bar */}
        <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="bx-label text-[0.7rem] px-2 py-0.5 bg-[var(--black)] text-[var(--panel)] rounded-[4px] border border-[var(--black)]">
                BRANDEX LAW ASSOCIATES
              </span>
              <span className="bx-label text-[0.7rem] text-[var(--muted)]">
                TRADEMARK &amp; IP REGISTRY CMS
              </span>
            </div>
            <h1 className="bx-display text-[2.2rem] tracking-[1.5px]">
              Case Record
            </h1>
          </div>

          <div className="flex gap-2 flex-wrap items-center">
            <button
              type="button"
              onClick={() => setShowAnalytics(prev => !prev)}
              className={`bx-btn px-3 py-2 text-[0.72rem] ${
                showAnalytics ? 'bx-btn-dark' : 'bx-btn-panel'
              }`}
              aria-expanded={showAnalytics}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Analytics</span>
              {showAnalytics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={loadAllRecords}
              className="bx-btn bx-btn-panel p-2.5"
              title="Refresh Records"
              aria-label="Refresh Records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {incompleteRecordCount > 0 && <div className="bx-alert-warning mb-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs shadow-[var(--shadow-xs)]">
          <span>{incompleteRecordCount} incomplete {incompleteRecordCount === 1 ? 'record is' : 'records are'} hidden from the case list. Nothing was deleted.</span>
          <button type="button" onClick={() => { setShowIncompleteRecords(value => !value); setCurrentPage(1); }} className="font-bold underline cursor-pointer">
            {showIncompleteRecords ? 'Hide incomplete records' : 'Show incomplete records'}
          </button>
        </div>}

        {/* =========================================================================
            KPI SUMMARY BOXES (CLICK TO FILTER STAGE)
           ========================================================================= */}
        <section aria-label="Case summary" className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {loading && allRecords.length === 0 ? (
            Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="rounded-[6px] border-2 border-[var(--black)]/30 bg-[var(--panel)] p-3"
                aria-hidden="true"
              >
                <div className="h-3 w-20 bg-[var(--bg-alt)]" />
                <div className="mt-2 h-8 w-16 bg-[var(--bg-alt)]" />
                <div className="mt-2 h-2.5 w-24 bg-[var(--bg)]" />
              </div>
            ))
          ) : (
            [
              {
                key: 'ALL',
                label: 'Total Cases',
                value: caseSummary.total,
                sub: `${savedClients.length} clients · ${caseSummary.withTm} TM # · ${caseSummary.activeCount} active`,
                bar: 'bg-[var(--black)]',
                valueColor: 'text-[var(--black)]',
              },
              {
                key: 'PENDING_IN_REVIEW',
                label: 'Pending / Review',
                value: caseSummary.review,
                sub: caseSummary.generating > 0
                  ? `${caseSummary.generating} generating docs`
                  : `${caseSummary.total > 0 ? Math.round((caseSummary.review / caseSummary.total) * 100) : 0}% awaiting decision`,
                bar: 'bg-[var(--accent3)]',
                valueColor: 'text-[var(--accent)]',
              },
              {
                key: 'APPROVED',
                label: 'Approved',
                value: caseSummary.approved,
                sub: `${caseSummary.approvalRate}% progressed · PDF ready`,
                bar: 'bg-[var(--accent2)]',
                valueColor: 'text-[var(--accent2)]',
              },
              {
                key: 'REJECT',
                label: 'Rejected',
                value: caseSummary.rejected,
                sub: `${caseSummary.total > 0 ? Math.round((caseSummary.rejected / caseSummary.total) * 100) : 0}% of total`,
                bar: 'bg-[var(--danger)]',
                valueColor: 'text-[var(--danger)]',
              },
              {
                key: 'DISPATCHED',
                label: 'Dispatched',
                value: caseSummary.dispatched,
                sub: `${caseSummary.withProofRate}% cases with proof`,
                bar: 'bg-[var(--info)]',
                valueColor: 'text-[var(--info)]',
              },
              {
                key: 'DELIVERED',
                label: 'Delivered',
                value: caseSummary.delivered,
                sub: `${caseSummary.deliveryRate}% final completion`,
                bar: 'bg-[var(--accent4)]',
                valueColor: 'text-[var(--accent4)]',
                hasCheckmark: true,
              },
            ].map(card => {
              const isActive = filterStatus === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => {
                    setFilterStatus(card.key);
                    setCurrentPage(1);
                  }}
                  aria-pressed={isActive}
                  className={`group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[6px] border-[2.5px] border-[var(--black)] p-3 text-left transition ${
                    isActive
                      ? 'bg-[var(--black)] text-[var(--panel)] shadow-[var(--shadow-accent)]'
                      : 'bg-[var(--panel)] text-[var(--black)] shadow-[var(--shadow-sm)] hover:bg-[var(--surface)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[var(--shadow)]'
                  }`}
                >
                  <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${card.bar}`} />
                  <div className="flex items-center justify-between gap-1 pt-0.5">
                    <span
                      className={`bx-label text-[10px] tracking-[0.8px] ${
                        isActive ? 'text-[var(--panel)]/85' : 'text-[var(--muted)]'
                      }`}
                    >
                      {card.label}
                    </span>
                    {card.hasCheckmark && (
                      <AnimatedCheckmark size={16} tone="delivered" animate={false} />
                    )}
                  </div>
                  <div
                    className={`mt-1 bx-display text-[2rem] leading-none tracking-[1px] tabular-nums ${
                      isActive ? 'text-[var(--accent3)]' : card.valueColor
                    }`}
                  >
                    {card.value}
                  </div>
                  <div
                    className={`mt-1 truncate font-['DM_Mono',monospace] text-[10px] tabular-nums ${
                      isActive ? 'text-[var(--panel)]/75' : 'text-[var(--muted)]'
                    }`}
                  >
                    {card.sub}
                  </div>
                </button>
              );
            })
          )}
        </section>

        {/* =========================================================================
            ANALYTICS DECK: MONTHLY ACTIVITY + CLIENTS / STAGES / CLASSES CHARTS
           ========================================================================= */}
        {showAnalytics && (
          <div className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-7">
              <MonthlyCaseChart records={displayRecords} loading={loading} />
            </div>
            <div className="xl:col-span-5">
              <DashboardPortfolioCharts
                records={displayRecords}
                clients={savedClients}
                loading={loading}
                selectedConsultants={selectedConsultants}
                onFilterByClient={token => {
                  setSearchQuery(token);
                  setFilterStatus('ALL');
                  setCurrentPage(1);
                }}
                onFilterByLegalStage={stage => {
                  setColumnFilters(prev => ({ ...prev, filingProcess: stage }));
                  setFilterStatus('ALL');
                  setCurrentPage(1);
                }}
                onToggleConsultant={firm => {
                  setSelectedConsultants(prev =>
                    prev.some(c => c.toUpperCase() === firm.toUpperCase())
                      ? prev.filter(c => c.toUpperCase() !== firm.toUpperCase())
                      : [...prev, firm]
                  );
                  setCurrentPage(1);
                }}
                onFilterByClass={classDigits => {
                  setColumnFilters(prev => ({ ...prev, classNo: classDigits }));
                  setFilterStatus('ALL');
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>
        )}

        {/* =========================================================================
            POST-GENERATION RESULT CARD (VISIBLE AFTER CREATING / GENERATING CASE)
           ========================================================================= */}
        {(() => {
          const highlightedRecord = highlightedRecordId
            ? allRecords.find(r => r.id === highlightedRecordId)
            : undefined;
          if (!generationReceipt && !highlightedRecord) return null;
          const activeCase = highlightedRecord;
          const displayId = generationReceipt?.id || activeCase?.id;
          const displayRef =
            generationReceipt?.ref ||
            (activeCase ? formatCaseReference(activeCase.selectionMenu || '', activeCase.clientCode || '', activeCase.caseNo || '') : `#${displayId}`);
          const displayFolder = generationReceipt?.folder || activeCase?.folder || 'Trademark Case';
          const displaySerial = generationReceipt?.serialNo || activeCase?.serialNo || '';
          const canConvertPdf = activeCase ? isApprovedOrFinalizedStatus(activeCase.status) : false;

          return (
            <section
              aria-label="Document generation result"
              className="bx-card mb-5 border-[3px] border-[var(--accent4)] bg-[var(--panel)] p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bx-badge bg-[var(--accent4)] px-2.5 py-0.5 text-[11px] text-white">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {generationReceipt ? 'DOCUMENTS GENERATED' : 'CASE READY'}
                    </span>
                    <span className="font-['DM_Mono',monospace] text-xs font-bold text-[var(--accent)]">
                      {displayRef}
                    </span>
                    {generationReceipt?.seconds !== undefined && (
                      <span className="font-['DM_Mono',monospace] text-[11px] text-[var(--muted)]">
                        Completed in {generationReceipt.seconds}s
                      </span>
                    )}
                  </div>
                  <h2 className="bx-display mt-1.5 text-[1.45rem] text-[var(--black)]">
                    {displayFolder}
                    {activeCase?.classNo ? ` · Class ${formatClassPure(activeCase.classNo)}` : generationReceipt?.classNo ? ` · Class ${generationReceipt.classNo}` : ''}
                  </h2>
                  <p className="mt-0.5 font-['DM_Mono',monospace] text-xs text-[var(--muted)]">
                    {generationReceipt?.appName || activeCase?.appName || 'Applicant recorded'}
                    {displaySerial ? ` · Serial: ${displaySerial}` : ''}
                    {activeCase?.status ? ` · Status: ${activeCase.status}` : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => { setGenerationReceipt(null); setHighlightedRecordId(null); }}
                  className="bx-btn-icon bg-[var(--bg-alt)] p-1.5 hover:bg-white"
                  aria-label="Dismiss result card"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--black)]/20 pt-3">
                {(() => {
                  const safeFolderHref = generationReceipt?.folderUrl ? safeAssetHref(generationReceipt.folderUrl) : '';
                  const safeTm1Href = generationReceipt?.tm1Url ? safeAssetHref(generationReceipt.tm1Url) : '';
                  const safeTm48Href = generationReceipt?.tm48Url ? safeAssetHref(generationReceipt.tm48Url) : '';
                  const folderHref = safeFolderHref.startsWith('https://')
                    ? safeFolderHref
                    : activeCase?.generatedDriveFolderId
                    ? `https://drive.google.com/drive/folders/${encodeURIComponent(activeCase.generatedDriveFolderId)}`
                    : '';
                  return (
                    <>
                      {folderHref && (
                        <a
                          href={folderHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bx-btn bx-btn-panel px-3 py-1.5 text-xs no-underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Drive Folder
                        </a>
                      )}
                      {safeTm1Href.startsWith('https://') && (
                        <a href={safeTm1Href} target="_blank" rel="noopener noreferrer" className="bx-btn bx-btn-panel px-3 py-1.5 text-xs no-underline">
                          <ExternalLink className="h-3.5 w-3.5" /> TM-1 Doc
                        </a>
                      )}
                      {safeTm48Href.startsWith('https://') && (
                        <a href={safeTm48Href} target="_blank" rel="noopener noreferrer" className="bx-btn bx-btn-panel px-3 py-1.5 text-xs no-underline">
                          <ExternalLink className="h-3.5 w-3.5" /> TM-48 Doc
                        </a>
                      )}
                    </>
                  );
                })()}
                {displayId && (
                  <Link
                    href={`/doc-studio?caseId=${encodeURIComponent(String(displayId))}&doc=both`}
                    className="bx-btn bx-btn-teal px-3 py-1.5 text-xs no-underline"
                  >
                    <Printer className="h-3.5 w-3.5" /> Open HTML Doc Studio
                  </Link>
                )}
                {activeCase && (
                  <button
                    type="button"
                    onClick={() => handleOpenEditRecord(activeCase)}
                    className="bx-btn bx-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" /> View / Edit Case
                  </button>
                )}
                {activeCase && (
                  <button
                    type="button"
                    disabled={pdfExportingId === activeCase.id || !canConvertPdf}
                    onClick={() => void handleConvertToPdf(activeCase)}
                    title={canConvertPdf ? 'Convert finalized/approved case documents to PDF' : 'Approve & finalize this case to unlock Convert to PDF'}
                    className={`bx-btn px-3 py-1.5 text-xs ${canConvertPdf ? 'bx-btn-primary' : 'bx-btn-panel opacity-65'}`}
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    {pdfExportingId === activeCase.id ? 'Preparing PDF…' : canConvertPdf ? 'Convert to PDF' : 'PDF (Approve Case First)'}
                  </button>
                )}
              </div>
            </section>
          );
        })()}

        {/* =========================================================================
            STREAMLINED SEARCH & TABLE TOOLBAR
           ========================================================================= */}
        <div className="bx-card-sm mb-4 p-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-auto sm:min-w-[220px] sm:flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="text"
                aria-label="Search cases"
                placeholder="Search case name, applicant, law firm, ref, TM no..."
                value={searchQuery}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="bx-input w-full py-2 pr-8 pl-9 text-[0.82rem]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-0.5 text-[var(--muted)] hover:text-[var(--black)]"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="Filter by consultant or law firm"
              value={selectedConsultants[0] || ''}
              onChange={e => {
                setSelectedConsultants(e.target.value ? [e.target.value] : []);
                setCurrentPage(1);
              }}
              className="bx-input w-full sm:w-auto sm:max-w-[220px] cursor-pointer p-2 text-[0.78rem] font-bold"
            >
              <option value="">All Law Firms ({allConsultantsList.length})</option>
              {allConsultantsList.map(cName => (
                <option key={cName} value={cName}>
                  {cName}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by year"
              value={filterYear}
              onChange={e => {
                setFilterYear(e.target.value);
                setCurrentPage(1);
              }}
              className="bx-input w-full sm:w-auto cursor-pointer p-2 text-[0.78rem] font-bold"
            >
              <option value="">All Years</option>
              {yearsList.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>

            <select
              aria-label="Sort cases"
              value={sortBy}
              onChange={e => { setSortBy(e.target.value as typeof sortBy); setColumnSort(null); setCurrentPage(1); }}
              className="bx-input w-full sm:w-auto cursor-pointer p-2 text-[0.78rem] font-bold"
            >
              <option value="date-desc">Recent Date (Newest)</option>
              <option value="date-asc">Oldest Date First</option>
              <option value="mark">Case Name (A–Z)</option>
              <option value="status">Workflow Stage</option>
            </select>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--black)]/15 pt-2 text-[11px] font-['DM_Mono',monospace] tabular-nums">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-[var(--black)]">
                Showing {filteredAndSortedRecords.length} of {displayRecords.length} cases
              </span>
              {filterStatus !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => { setFilterStatus('ALL'); setCurrentPage(1); }}
                  className="bx-badge cursor-pointer bg-[var(--black)] px-2 py-0.5 text-[10px] text-[var(--panel)] hover:bg-[var(--accent)]"
                >
                  Stage: {filterStatus.replace(/_/g, ' ')} <X className="h-3 w-3" />
                </button>
              )}
              {selectedConsultants.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => { setSelectedConsultants(prev => prev.filter(item => item !== c)); setCurrentPage(1); }}
                  className="bx-badge cursor-pointer bg-[var(--accent)] px-2 py-0.5 text-[10px] text-white"
                >
                  Firm: {c.length > 18 ? `${c.slice(0, 18)}…` : c} <X className="h-3 w-3" />
                </button>
              ))}
              {filterYear && (
                <button
                  type="button"
                  onClick={() => { setFilterYear(''); setCurrentPage(1); }}
                  className="bx-badge cursor-pointer bg-[var(--surface)] px-2 py-0.5 text-[10px] text-[var(--black)]"
                >
                  Year: {filterYear} <X className="h-3 w-3" />
                </button>
              )}
              {activeColumnFilterEntries.map(([col, val]) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => { setColumnFilters(prev => ({ ...prev, [col]: '' })); setCurrentPage(1); }}
                  className="bx-badge cursor-pointer bg-[var(--accent3)] px-2 py-0.5 text-[10px] text-[var(--black)]"
                >
                  {col}: &ldquo;{val}&rdquo; <X className="h-3 w-3" />
                </button>
              ))}
              {hasAnyActiveFilter && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="cursor-pointer px-1.5 py-0.5 text-[10px] font-bold text-[var(--danger)] underline"
                >
                  Reset All
                </button>
              )}
            </div>
            <span className="normal-case text-[10px] text-[var(--muted)]">
              Tip: Click column headers to sort or filter per column.
            </span>
          </div>
        </div>

        {/* =========================================================================
            BULK ACTIONS TOOLBAR (WHEN ROWS ARE CHECKED)
           ========================================================================= */}
        {selectedIds.length > 0 && (
          <div className="bg-[var(--black)] text-[var(--panel)] border-[3px] border-[var(--accent)] p-4 rounded-[6px] shadow-[var(--shadow-accent)] mb-4 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <span className="bx-label text-[0.8rem] text-[var(--accent3)]">
                [{selectedIds.length} CASES SELECTED]
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={handleBulkGenerateDocuments}
                disabled={bulkGenerating || selectedIds.length > 50}
                className="bx-btn bx-btn-primary text-[0.72rem] py-1.5 px-3 border-[var(--panel)]"
              >
                {bulkGenerating ? 'Generating documents…' : 'Generate Google Documents'}
              </button>
              {/* Stage Transition Buttons */}
              <button
                type="button"
                onClick={() => setApproveRejectModal({ open: true, isBulk: true, decision: 'APPROVED', notes: '' })}
                className="bx-btn bx-btn-teal text-[0.72rem] py-1.5 px-3 border-[var(--panel)]"
              >
                Mark Approved/Reject
              </button>

              <button
                type="button"
                onClick={() => setDispatchModal({
                  open: true,
                  isBulk: true,
                  date: new Date().toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
                  note: '',
                  trackingId: '',
                  dispatchedImage: '',
                  dispatchedDocName: '',
                  dispatchedDocType: ''
                })}
                className="bx-btn bx-btn-info text-[0.72rem] py-1.5 px-3 border-[var(--panel)]"
              >
                Mark Dispatched
              </button>

              <button
                type="button"
                onClick={() => setDeliveredModal({
                  open: true,
                  isBulk: true,
                  date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }),
                  receiverName: '',
                  receiptImage: ''
                })}
                className="bx-btn bx-btn-success text-[0.72rem] py-1.5 px-3 border-[var(--panel)]"
              >
                Mark Delivered
              </button>

              {/* Bulk Reassign to Saved Client */}
              <div className="flex items-center gap-1.5 sm:pl-2 sm:border-l sm:border-white/25">
                <select
                  value={selectedClientForAssign}
                  onChange={e => setSelectedClientForAssign(e.target.value)}
                  className="p-1.5 bg-[var(--black)] text-[var(--panel)] border-2 border-[var(--panel)]/60 rounded-[0px] font-['DM_Mono',monospace] text-[0.7rem]"
                >
                  <option value="">-- Bulk Reassign to Saved Client --</option>
                  {savedClients.map(c => (
                    <option key={c.id} value={c.id}>
                      [{c.client_code}] {c.client_name}
                    </option>
                  ))}
                </select>
                {selectedClientForAssign && (
                  <button
                    type="button"
                    onClick={handleBulkAssignClient}
                    className="bx-btn bx-btn-primary text-[0.7rem] py-1.5 px-3 border-[var(--panel)]"
                  >
                    Assign
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="font-['DM_Mono',monospace] text-[0.7rem] py-1.5 px-2 bg-transparent text-[var(--panel)]/70 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* =========================================================================
            RECORDS TABLE WITH SPECIFIED COLUMNS + ACTIONS
           ========================================================================= */}
        <div className="bx-card overflow-hidden mb-6">
          <div className="overflow-x-auto">
            <table className="min-w-[1180px] w-full border-collapse text-[0.78rem]">
              <thead>
                <tr className="bg-[var(--black)] text-[var(--panel)] border-b-2 border-[var(--black)]">
                  {/* Col 1: Tickmark Col */}
                  <th className="p-3 text-center w-10">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="text-[var(--panel)] hover:text-[var(--accent)] cursor-pointer"
                      title="Select all on page"
                    >
                      {isAllCurrentSelected ? (
                        <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>

                  {/* Col 2: Date (Short, sorted by recent date) */}
                  <th className="p-3 text-left bx-label text-[0.68rem] whitespace-nowrap w-[96px]">
                    {columnControl('date', 'Date')}
                  </th>

                  {/* Col 3–5: Case Ref split into 3 independent columns */}
                  <th className="p-3 text-center bx-label text-[0.68rem] whitespace-nowrap w-[68px]">
                    {columnControl('selectionMenu', 'Series')}
                  </th>
                  <th className="p-3 text-center bx-label text-[0.68rem] whitespace-nowrap w-[70px]">
                    {columnControl('clientCode', 'Code')}
                  </th>
                  <th className="p-3 text-center bx-label text-[0.68rem] whitespace-nowrap w-[76px]">
                    {columnControl('caseNo', 'Case No')}
                  </th>

                  {/* Col 6–7: Case Name */}
                  <th className="p-2 text-center bx-label text-[0.68rem] w-[68px]">Image</th>
                  <th className="p-3 text-left bx-label text-[0.68rem] min-w-[210px]">
                    {columnControl('folder', 'Case Name')}
                  </th>

                  {/* Col 8: Class (1-45) Just Numbers */}
                  <th className="p-3 text-center bx-label text-[0.68rem] w-[64px]">
                    {columnControl('classNo', 'Class')}
                  </th>

                  {/* Col 9: Workflow Stage */}
                  <th className="p-3 text-center bx-label text-[0.68rem] min-w-[150px] whitespace-nowrap">
                    {columnControl('status', 'Workflow Status')}
                  </th>

                  {/* Col 10–11: Legal Stage & Applicant */}
                  <th className="p-2 text-left bx-label text-[0.68rem] min-w-[130px]">{columnControl('filingProcess', 'Legal Case Stage')}</th>
                  <th className="p-3 text-left bx-label text-[0.68rem] min-w-[155px]">
                    {columnControl('appName', 'Applicant')}
                  </th>

                  {/* Actions */}
                  <th className="p-3 text-center bx-label text-[0.68rem] w-[172px] min-w-[172px]">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={12} className="p-12 text-center font-['DM_Mono',monospace]">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--accent)]" />
                      Loading case records...
                    </td>
                  </tr>
                ) : pageRecords.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="p-12 text-center font-['DM_Mono',monospace] text-[var(--muted)]">
                      No cases match current filter.
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFilterStatus('ALL');
                            setSearchQuery('');
                            setSelectedConsultants([]);
                            setColumnFilters({});
                            setFilterYear('');
                            setCurrentPage(1);
                          }}
                          className="font-bold underline text-[var(--accent)] cursor-pointer"
                        >
                          View All Cases
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pageRecords.map((r, idx) => {
                    const isSelected = selectedIds.includes(r.id);
                    const isHighlighted = highlightedRecordId === r.id;
                    const isJustCompleted = Boolean(recentlyCompletedWorkflow?.ids.includes(r.id));
                    const classPure = formatClassPure(r.classNo);
                    const shortDate = formatShortDate(r.date);

                    return (
                      <tr
                        key={r.id || idx}
                        className={`border-b border-[var(--black)]/15 transition-colors ${isJustCompleted ? 'animate-brandex-row-complete ' : ''}${isSelected ? 'bg-[var(--accent3-soft)]' : isHighlighted ? 'bg-[var(--accent4-soft)]' : idx % 2 === 0 ? 'bg-[var(--panel)]' : 'bg-[var(--bg-alt-subtle)]'
                          } hover:bg-[var(--bg-alt)]`}
                      >
                        {/* Col 1: Tickmark Checkbox */}
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => toggleSelectRow(r.id)}
                            className="cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-[var(--accent)]" />
                            ) : (
                              <Square className="w-4 h-4 text-[var(--muted)]" />
                            )}
                          </button>
                        </td>

                        {/* Col 2: Date (Short, sorted by recent date) */}
                        <td className="p-2.5 font-['DM_Mono',monospace] text-[0.74rem] font-bold text-[var(--black)] whitespace-nowrap">
                          {shortDate}
                        </td>

                        {/* Col 3–5: Case Reference as 3 separate columns */}
                        <td className="p-2.5 text-center font-['DM_Mono',monospace] text-[0.75rem] font-bold text-[var(--black)] whitespace-nowrap">
                          {r.selectionMenu || '—'}
                        </td>
                        <td className="p-2.5 text-center font-['DM_Mono',monospace] text-[0.75rem] font-bold text-[var(--accent)] whitespace-nowrap tabular-nums">
                          {r.clientCode ? String(r.clientCode).padStart(3, '0') : '—'}
                        </td>
                        <td className="p-2.5 text-center font-['DM_Mono',monospace] text-[0.75rem] font-bold text-[var(--black)] whitespace-nowrap tabular-nums">
                          {r.caseNo ? String(r.caseNo).padStart(3, '0') : '—'}
                        </td>

                        {/* Col 6: Square Image */}
                        <td className="w-[68px] p-2 text-center align-middle">
                          <div className="flex items-center justify-center">
                            <CaseLogo id={r.id} value={r.img} name={r.folder} />
                          </div>
                        </td>
                        {/* Col 7: Case Name */}
                        <td className="min-w-[210px] p-2.5 font-bold text-[0.85rem] text-[var(--black)]">
                          <HighlightText text={r.folder} query={searchQuery} />
                          {r.tm && (
                            <div className="text-[0.68rem] text-[var(--muted)] font-normal font-['DM_Mono',monospace]">
                              TM #{r.tm}
                            </div>
                          )}
                          {(r.dispatchedImage || r.receiptImage) && <div className="mt-1 flex gap-1" aria-label="Case evidence">
                            {r.dispatchedImage && <button type="button" onClick={() => setProofModal({ open: true, title: `Dispatch Proof - ${r.folder}`, url: r.dispatchedImage!, docName: r.dispatchedDocName || `dispatch_receipt_${r.folder}`, docType: r.dispatchedDocType || (r.dispatchedImage?.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg') })} className="bx-btn-icon bg-[var(--info-soft)] p-1 hover:bg-white" title="View dispatch proof" aria-label={`View dispatch proof for ${r.folder}`}><Receipt className="h-3.5 w-3.5 text-[var(--info)]" /></button>}
                            {r.receiptImage && <button type="button" onClick={() => setProofModal({ open: true, title: `Delivery Receipt - ${r.folder}`, url: r.receiptImage!, docName: `delivery_receipt_${r.folder}`, docType: 'image/jpeg' })} className="bx-btn-icon bg-[var(--accent4-soft)] p-1 hover:bg-white" title="View delivery receipt" aria-label={`View delivery receipt for ${r.folder}`}><FileText className="h-3.5 w-3.5 text-[var(--accent4)]" /></button>}
                          </div>}
                        </td>

                        {/* Col 6: Class (1-45) Just Numbers */}
                        <td className="p-2.5 text-center bx-display text-[1.2rem] text-[var(--accent)]">
                          {classPure}
                        </td>

                        {/* Col 7: Workflow Stage */}
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <div className="flex flex-col items-center gap-0.5">
                            <span className={`bx-badge text-[0.68rem] py-1 px-2.5 ${statusBadge(r.status)}`}>
                              {String(r.status || '').toUpperCase().includes('DELIVERED') && (
                                <AnimatedCheckmark size={14} tone="delivered" animate={isJustCompleted} />
                              )}
                              {String(r.status || '').toUpperCase().includes('DISPATCHED') && (
                                <AnimatedCheckmark size={14} tone="dispatched" animate={isJustCompleted} />
                              )}
                              {String(r.status || '').toUpperCase().includes('APPROVED') && (
                                <AnimatedCheckmark size={14} tone="approved" animate={isJustCompleted} />
                              )}
                              {String(r.status || '').toUpperCase().includes('REJECT') && (
                                <AnimatedCheckmark size={14} tone="rejected" isReject animate={isJustCompleted} />
                              )}
                              {r.status || 'PENDING'}
                            </span>
                            <WorkflowStageProgress
                              compact
                              status={r.status}
                              animateKey={isJustCompleted ? recentlyCompletedWorkflow?.nonce : undefined}
                            />
                          </div>
                        </td>

                        {/* Col 8: Applicant */}
                        <td className="p-2.5 text-center"><span className="bx-badge bg-[var(--surface)] px-2 py-0.5 text-[0.68rem] text-[var(--black)]">{r.filingProcess || '—'}</span></td>
                        <td className="p-2.5 text-[0.78rem] min-w-[155px]">
                          <div className="font-bold">
                            <HighlightText text={r.appName} query={searchQuery} />
                          </div>
                          {r.appTrade && (
                            <div className="text-[0.68rem] text-[var(--muted)] font-['DM_Mono',monospace] truncate max-w-[190px]" title={r.appTrade}>
                              {r.appTrade}
                            </div>
                          )}
                        </td>

                        {/* Col 12: Actions */}
                        <td className="w-[172px] min-w-[172px] p-2.5 text-center whitespace-nowrap align-middle">
                          <div className="grid grid-cols-4 items-center justify-items-center gap-1.5">
                            <Link
                              href={`/doc-studio?caseId=${encodeURIComponent(String(r.id))}&doc=both`}
                              className="bx-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--accent3-soft)] hover:bg-[var(--accent3)]"
                              title="Open HTML Doc Studio (TM-1 & TM-48)"
                              aria-label={`Open HTML Doc Studio for case ${r.folder}`}
                            >
                              <Printer className="w-4 h-4 text-[var(--black)]" />
                            </Link>
                            <Link
                              href={`/trademark-application?retryId=${encodeURIComponent(String(r.id))}&retryFolder=${encodeURIComponent(r.folder || '')}&retryTm=${encodeURIComponent(r.tm || '')}`}
                              className="bx-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--panel)] hover:bg-[var(--accent4-soft)]"
                              title="Retry document generation for this existing case"
                              aria-label={`Retry documents for case ${r.folder}`}
                            >
                              <RefreshCw className="w-4 h-4 text-[var(--accent2)]" />
                            </Link>
                            {/* Workflow Stage Advancers */}
                            <button
                              type="button"
                              disabled={!['PENDING', 'IN REVIEW', 'IN_REVIEW', 'PENDING / IN REVIEW', 'PENDING IN REVIEW', 'PENDING_IN_REVIEW'].includes(String(r.status || '').toUpperCase())}
                              onClick={() => handleOpenStageTransition(r, 'APPROVED_OR_REJECTED')}
                              className="bx-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--panel)] hover:bg-[var(--accent3-soft)]"
                              title="Advance: Approve or Reject"
                            >
                              <Check className="w-4 h-4 text-[var(--accent2)]" />
                            </button>

                            <button
                              type="button"
                              disabled={String(r.status || '').toUpperCase() !== 'APPROVED'}
                              onClick={() => handleOpenStageTransition(r, 'DISPATCHED')}
                              className="bx-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--panel)] hover:bg-[var(--info-soft)]"
                              title="Advance: Mark Dispatched"
                            >
                              <Truck className="w-4 h-4 text-[var(--info)]" />
                            </button>

                            <button
                              type="button"
                              disabled={String(r.status || '').toUpperCase() !== 'DISPATCHED'}
                              onClick={() => handleOpenStageTransition(r, 'DELIVERED')}
                              className="bx-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--panel)] hover:bg-[var(--accent4-soft)]"
                              title="Advance: Mark Delivered"
                            >
                              <PackageCheck className="w-4 h-4 text-[var(--accent4)]" />
                            </button>

                            {isApprovedOrFinalizedStatus(r.status) && (
                              <button
                                type="button"
                                disabled={pdfExportingId === r.id}
                                onClick={() => void handleConvertToPdf(r)}
                                className="bx-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--accent4-soft)] hover:bg-white"
                                title="Convert finalized/approved case to PDF"
                                aria-label={`Convert case ${r.folder} to PDF`}
                              >
                                <FileDown className="w-4 h-4 text-[var(--accent4)]" />
                              </button>
                            )}

                            {/* Edit Case details */}
                            <button
                              type="button"
                              onClick={() => handleOpenEditRecord(r)}
                              className="bx-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--panel)] hover:bg-[var(--surface)]"
                              title="Edit Case Details"
                            >
                              <Pencil className="w-4 h-4 text-[var(--black)]" />
                            </button>

                            {/* Delete Case */}
                            <button
                              type="button"
                              onClick={() => handleDeleteRecord(r.id, r.folder)}
                              className="bx-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--panel)] hover:bg-[var(--danger-soft)]"
                              title="Delete Case"
                            >
                              <Trash2 className="w-4 h-4 text-[var(--danger)]" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="bg-[var(--bg-alt)] border-t-2 border-[var(--black)] p-3 flex items-center justify-between flex-wrap gap-2">
            <div className="font-['DM_Mono',monospace] text-[0.72rem] text-[var(--black)]">
              Showing {filteredAndSortedRecords.length > 0 ? (currentPage - 1) * pageSize + 1 : 0} to{' '}
              {Math.min(currentPage * pageSize, filteredAndSortedRecords.length)} of {filteredAndSortedRecords.length} filtered cases
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                className="bx-btn bx-btn-panel text-[0.7rem] px-2.5 py-1"
              >
                Prev
              </button>
              <span className="font-['DM_Mono',monospace] text-[0.7rem] font-bold px-2">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                className="bx-btn bx-btn-panel text-[0.7rem] px-2.5 py-1"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          FLOATING ACTION BUTTON (FAB)
          Quick access to Open Help and Workspace Settings
         ========================================================================= */}
      <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end">
        {fabOpen && (
          <div className="bx-card mb-3 flex flex-col items-end gap-2 p-3 min-w-[210px]">
            <div className="bx-label text-[0.68rem] text-[var(--muted)] pb-1 border-b border-[var(--black)]/20 w-full text-left">
              Quick Actions
            </div>

            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                setHelpModalOpen(true);
              }}
              className="flex items-center gap-2 w-full text-left font-['DM_Mono',monospace] text-[0.75rem] font-bold p-1.5 hover:bg-[var(--bg-alt)] rounded-[4px] cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 text-[var(--info)]" />
              <span>Open Help &amp; Rules</span>
            </button>

            <Link href="/settings" onClick={() => setFabOpen(false)} className="flex items-center gap-2 w-full text-left font-['DM_Mono',monospace] text-[0.75rem] font-bold p-1.5 hover:bg-[var(--bg-alt)] rounded-[4px]">
              <Settings className="w-4 h-4 text-[var(--muted)]" />
              <span>Workspace Settings</span>
            </Link>
          </div>
        )}

        <button
          type="button"
          onClick={() => setFabOpen(!fabOpen)}
          className="bx-btn bx-btn-primary w-13 h-13 border-[3px]"
          title="Quick CMS Actions"
          aria-label="Quick CMS Actions"
        >
          {fabOpen ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
        </button>
      </div>

      {/* =========================================================================
          DIALOG 1: APPROVED OR REJECTED MODAL
         ========================================================================= */}
      {approveRejectModal.open && (
        <div className="bx-modal-backdrop fixed inset-0 z-[1200] flex items-center justify-center p-4">
          <div className="bx-modal max-w-md w-full p-6 relative">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[var(--black)] mb-4">
              <h3 className="bx-display text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <Check className="w-5 h-5 text-[var(--accent2)]" />
                Stage Decision: Approved or Rejected?
              </h3>
              <button
                type="button"
                onClick={() => setApproveRejectModal({ open: false, decision: 'APPROVED', notes: '' })}
                className="bx-btn-icon p-1.5 bg-[var(--bg-alt)] hover:bg-[var(--surface)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-3">
              <WorkflowStageProgress
                status={approveRejectModal.record?.status || 'IN REVIEW'}
                targetStage={approveRejectModal.decision}
              />
            </div>

            <p className="text-[0.85rem] text-[var(--black)] mb-4">
              Please specify whether this case ({approveRejectModal.record ? approveRejectModal.record.folder : `${selectedIds.length} selected cases`}) has been officially <strong>APPROVED</strong> or <strong>REJECTED</strong> by the IPO Examiner.
            </p>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <button
                type="button"
                onClick={() => setApproveRejectModal(prev => ({ ...prev, decision: 'APPROVED' }))}
                className={`bx-btn py-3 px-4 text-[0.82rem] ${approveRejectModal.decision === 'APPROVED'
                    ? 'bx-btn-teal'
                    : 'bx-btn-panel'
                  }`}
              >
                ✓ Approve Case
              </button>

              <button
                type="button"
                onClick={() => setApproveRejectModal(prev => ({ ...prev, decision: 'REJECTED' }))}
                className={`bx-btn py-3 px-4 text-[0.82rem] ${approveRejectModal.decision === 'REJECTED'
                    ? 'bx-btn-danger'
                    : 'bx-btn-panel'
                  }`}
              >
                ✕ Reject Case
              </button>
            </div>

            <div className="mb-4">
              <label className="bx-label block text-[0.7rem] mb-1">
                Official Examination Note / Reason:
              </label>
              <textarea
                rows={3}
                placeholder="E.g., Granted IPO Acknowledgment receipt / Objection under Section 14"
                value={approveRejectModal.notes}
                onChange={e => setApproveRejectModal(prev => ({ ...prev, notes: e.target.value }))}
                className="bx-input w-full p-2.5 text-[0.82rem]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t-2 border-[var(--black)]">
              <button
                type="button"
                onClick={() => setApproveRejectModal({ open: false, decision: 'APPROVED', notes: '' })}
                className="bx-btn bx-btn-secondary text-[0.75rem] py-2 px-4"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveApproveReject}
                className="bx-btn bx-btn-primary text-[0.75rem] py-2 px-5"
              >
                Save Decision
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          DIALOG 2: DISPATCH MODAL (Date, Note, Tracking ID)
         ========================================================================= */}
      {dispatchModal.open && (
        <div className="bx-modal-backdrop fixed inset-0 z-[1200] flex items-center justify-center p-4">
          <div className="bx-modal max-w-md w-full p-6 relative">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[var(--black)] mb-4">
              <h3 className="bx-display text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <Truck className="w-5 h-5 text-[var(--info)]" />
                Dispatch Shipment Details
              </h3>
              <button
                type="button"
                onClick={() => setDispatchModal({ open: false, date: '', note: '', trackingId: '' })}
                className="bx-btn-icon p-1.5 bg-[var(--bg-alt)] hover:bg-[var(--surface)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-3">
              <WorkflowStageProgress status={dispatchModal.record?.status || 'APPROVED'} targetStage="DISPATCHED" />
            </div>

            <div className="flex flex-col gap-3 text-[0.85rem]">
              <div>
                <label className="bx-label block text-[0.7rem] mb-1">
                  Dispatched Date (ddd DD-MMM-YYYY) *
                </label>
                <input
                  type="text"
                  required
                  value={dispatchModal.date}
                  onChange={e => setDispatchModal(prev => ({ ...prev, date: e.target.value }))}
                  className="bx-input w-full p-2 font-bold"
                />
              </div>

              <div>
                <label className="bx-label block text-[0.7rem] mb-1">
                  Courier Tracking ID
                </label>
                <input
                  type="text"
                  placeholder="E.g., TCS-TRK-99120488 or LCS-881920"
                  value={dispatchModal.trackingId}
                  onChange={e => setDispatchModal(prev => ({ ...prev, trackingId: e.target.value.toUpperCase() }))}
                  className="bx-input w-full p-2 uppercase font-bold"
                />
              </div>

              <div>
                <label className="bx-label block text-[0.7rem] mb-1">
                  Dispatch Note / Shipping Manifest
                </label>
                <textarea
                  rows={2}
                  placeholder="E.g., Hardcopy TM-1 & TM-48 documents dispatched via Leopard Courier."
                  value={dispatchModal.note}
                  onChange={e => setDispatchModal(prev => ({ ...prev, note: e.target.value }))}
                  className="bx-input w-full p-2 text-[0.8rem]"
                />
              </div>

              {/* Courier Receipt & Proof of Sending Upload */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="bx-label text-[0.7rem] flex items-center gap-1.5 text-[var(--black)]">
                    <Receipt className="w-3.5 h-3.5 text-[var(--info)]" />
                    Proof of Sending (Optional)
                  </label>
                  {dispatchModal.dispatchedImage && (
                    <button
                      type="button"
                      onClick={() => setDispatchModal(prev => ({ ...prev, dispatchedImage: '', dispatchedDocName: '', dispatchedDocType: '' }))}
                      className="text-[0.65rem] text-[var(--danger)] font-bold hover:underline cursor-pointer"
                    >
                      Remove Slip
                    </button>
                  )}
                </div>

                <div
                  onClick={() => dispatchDocInputRef.current?.click()}
                  className="border-2 border-dashed border-[var(--black)] p-3 text-center bg-[var(--bg-alt)] cursor-pointer hover:bg-[var(--bg)] rounded-[4px] transition-colors"
                >
                  {dispatchModal.dispatchedImage ? (
                    <div className="flex items-center justify-between gap-2.5 text-left bg-[var(--surface)] p-2 border-2 border-[var(--black)] rounded-[4px] shadow-[var(--shadow-xs)]">
                      <div className="flex items-center gap-2.5 overflow-hidden">
                        {dispatchModal.dispatchedDocType?.includes('pdf') || dispatchModal.dispatchedImage.startsWith('data:application/pdf') ? (
                          <div className="w-10 h-10 bg-[var(--danger-soft)] border border-[var(--danger)] rounded-[4px] flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5 text-[var(--danger)]" />
                          </div>
                        ) : (
                          <div className="w-10 h-10 border border-[var(--black)] rounded-[4px] overflow-hidden shrink-0 bg-[var(--panel)]">
                            <Image
                              src={dispatchModal.dispatchedImage}
                              alt="Receipt Slip"
                              width={40}
                              height={40}
                              className="object-cover w-full h-full"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                        )}
                        <div className="overflow-hidden">
                          <p className="font-['DM_Mono',monospace] text-[0.72rem] font-bold truncate text-[var(--black)]">
                            {dispatchModal.dispatchedDocName || 'Courier_Booking_Receipt'}
                          </p>
                          <span className="font-['DM_Mono',monospace] text-[0.65rem] text-[var(--accent4)] font-bold flex items-center gap-1">
                            <Check className="w-3 h-3 text-[var(--accent4)]" />
                            Receipt attached (Click to change)
                          </span>
                        </div>
                      </div>
                      <span className="bx-badge bg-[var(--panel)] px-2 py-1 text-[0.68rem] shrink-0">
                        Replace
                      </span>
                    </div>
                  ) : (
                    <div className="py-2">
                      <Upload className="w-5 h-5 mx-auto mb-1 text-[var(--info)]" />
                      <p className="font-['DM_Mono',monospace] text-[0.72rem] font-bold text-[var(--black)]">
                        Optionally upload a courier receipt, waybill, or slip
                      </p>
                      <p className="text-[0.65rem] text-[var(--muted)] mt-0.5">
                        Accepts TCS, Leopard, Post booking receipts (Images or PDF documents up to 8 MB)
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t-2 border-[var(--black)] mt-4">
              <button
                type="button"
                onClick={() => setDispatchModal({ open: false, date: '', note: '', trackingId: '', dispatchedImage: '', dispatchedDocName: '', dispatchedDocType: '' })}
                className="bx-btn bx-btn-secondary text-[0.75rem] py-2 px-4"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDispatch}
                disabled={!dispatchModal.date.trim() || !(dispatchModal.trackingId.trim() || dispatchModal.note.trim())}
                className="bx-btn bx-btn-info text-[0.75rem] py-2 px-5"
              >
                Save Dispatch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          DIALOG 3: DELIVERED MODAL (Date, Receiver Name, Upload Image Receipt)
         ========================================================================= */}
      {deliveredModal.open && (
        <div className="bx-modal-backdrop fixed inset-0 z-[1200] flex items-center justify-center p-4">
          <div className="bx-modal max-w-md w-full p-6 relative">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[var(--black)] mb-4">
              <h3 className="bx-display text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <PackageCheck className="w-5 h-5 text-[var(--accent4)]" />
                Delivery Confirmation &amp; Receipt
              </h3>
              <button
                type="button"
                onClick={() => setDeliveredModal({ open: false, date: '', receiverName: '', receiptImage: '' })}
                className="bx-btn-icon p-1.5 bg-[var(--bg-alt)] hover:bg-[var(--surface)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-3">
              <WorkflowStageProgress status={deliveredModal.record?.status || 'DISPATCHED'} targetStage="DELIVERED" />
            </div>

            <div className="flex flex-col gap-3 text-[0.85rem]">
              <div>
                <label className="bx-label block text-[0.7rem] mb-1">
                  Delivered Date (DD-MMM-YY) *
                </label>
                <input
                  type="text"
                  required
                  value={deliveredModal.date}
                  onChange={e => setDeliveredModal(prev => ({ ...prev, date: e.target.value }))}
                  className="bx-input w-full p-2 font-bold"
                />
              </div>

              <div>
                <label className="bx-label block text-[0.7rem] mb-1">
                  Name of Receiver *
                </label>
                <input
                  type="text"
                  required
                  placeholder="E.g., Abdul Razzaq (Manager)"
                  value={deliveredModal.receiverName}
                  onChange={e => setDeliveredModal(prev => ({ ...prev, receiverName: e.target.value.toUpperCase() }))}
                  className="bx-input w-full p-2 uppercase font-bold"
                />
              </div>

              <div>
                <label className="bx-label block text-[0.7rem] mb-1">
                  Upload Delivery Receipt Image
                </label>
                <div
                  onClick={() => receiptImgInputRef.current?.click()}
                  className="border-2 border-dashed border-[var(--black)] p-4 text-center bg-[var(--bg-alt)] cursor-pointer hover:bg-[var(--bg)] rounded-[4px]"
                >
                  {deliveredModal.receiptImage ? (
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-20 h-20 border-2 border-[var(--black)] rounded-[4px] overflow-hidden bg-[var(--surface)]">
                        <Image
                          src={deliveredModal.receiptImage}
                          alt="Receipt Preview"
                          width={80}
                          height={80}
                          className="object-contain w-full h-full"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <span className="font-['DM_Mono',monospace] text-[0.65rem] text-[var(--accent4)] font-bold">
                        ✓ Receipt Image Uploaded (Click to replace)
                      </span>
                    </div>
                  ) : (
                    <div>
                      <Upload className="w-5 h-5 mx-auto mb-1 text-[var(--muted)]" />
                      <span className="font-['DM_Mono',monospace] text-[0.72rem] font-bold">
                        Click to select delivery receipt photo
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t-2 border-[var(--black)] mt-4">
              <button
                type="button"
                onClick={() => setDeliveredModal({ open: false, date: '', receiverName: '', receiptImage: '' })}
                className="bx-btn bx-btn-secondary text-[0.75rem] py-2 px-4"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDelivered}
                disabled={!deliveredModal.date.trim() || !deliveredModal.receiverName.trim() || !deliveredModal.receiptImage}
                className="bx-btn bx-btn-success text-[0.75rem] py-2 px-5"
              >
                Confirm Delivery
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          DIALOG 4: EDIT CASE DETAILS MODAL
         ========================================================================= */}
      {editingRecord && (
        <div className="bx-modal-backdrop fixed inset-0 z-[1200] flex items-center justify-center p-4">
          <div className="bx-modal max-w-2xl w-full p-6 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[var(--black)] mb-4">
              <h3 className="bx-display text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <Pencil className="w-4 h-4 text-[var(--accent)]" />
                Edit Case ({editingRecord.folder})
              </h3>
              <button
                type="button"
                onClick={() => { setEditingRecord(null); setOriginalEditingRecord(null); }}
                className="bx-btn-icon p-1.5 bg-[var(--bg-alt)] hover:bg-[var(--surface)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-4">
              <WorkflowStageProgress status={editingRecord.status} />
            </div>

            <form onSubmit={handleSaveRecord} className="flex flex-col gap-3 text-[0.85rem]">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="bx-label block text-[0.7rem] mb-1">Category</span>
                  <input value={editingRecord.category || ''} onChange={event => setEditingRecord({ ...editingRecord, category: event.target.value })} className="bx-input w-full p-2" />
                </label>
                <label className="block">
                  <span className="bx-label block text-[0.7rem] mb-1">Serial number</span>
                  <input value={editingRecord.serialNo || ''} onChange={event => setEditingRecord({ ...editingRecord, serialNo: event.target.value })} className="bx-input w-full p-2" />
                </label>
                <label className="block">
                  <span className="bx-label block text-[0.7rem] mb-1">Client profile</span>
                  <select value={editingRecord.clientId || ''} onChange={event => { if (!event.target.value) { setEditingRecord({ ...editingRecord, clientId: null }); return; } const selected = savedClients.find(client => client.id === Number(event.target.value)); if (selected) setEditingRecord({ ...editingRecord, clientId: selected.id, clientCode: selected.client_code }); }} className="bx-input w-full p-2">
                    <option value="">Unassigned / legacy</option>
                    {savedClients.map(client => (
                      <option key={client.id} value={client.id}>
                        {client.client_prefix ? `${client.client_prefix}-` : ''}{String(client.client_code).padStart(3, '0')} · {client.client_name}{client.father_name ? ` (S/O ${client.father_name})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="rounded-[4px] border-2 border-[var(--black)] bg-[var(--surface)] p-3">
                <p className="mb-2 text-sm font-bold">Case Drive destination</p>
                <DriveFolderPicker recordId={editingRecord.id} onError={setErrorMsg} onSaved={() => { setBulkNotice('Case destination saved. Future generation will use this folder.'); }} />
                {editingRecord.generatedDriveFolderId && (
                  <a href={`https://drive.google.com/drive/folders/${encodeURIComponent(editingRecord.generatedDriveFolderId)}`} target="_blank" rel="noopener noreferrer" className="mt-2 block text-xs font-bold text-[var(--accent2)] underline">
                    Open last generated folder
                  </a>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Case Series</label>
                  <input type="text" list="brandex-edit-series" required maxLength={8} value={editingRecord.selectionMenu || 'A'}
                    onChange={e => setEditingRecord({ ...editingRecord, selectionMenu: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) })}
                    className="bx-input w-full p-2 uppercase font-bold" />
                  <datalist id="brandex-edit-series"><option value="A" /><option value="X" /><option value="N" /><option value="B" /></datalist>
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Client Code</label>
                  <input type="text" required maxLength={3} value={editingRecord.clientCode || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, clientCode: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                    className="bx-input w-full p-2 font-bold" />
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Case No</label>
                  <input type="text" required maxLength={3} value={editingRecord.caseNo || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, caseNo: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                    className="bx-input w-full p-2 font-bold" />
                </div>
              </div>
              <div className="text-xs font-['DM_Mono',monospace] font-bold text-[var(--accent)]">
                Reference: {formatCaseReference(editingRecord.selectionMenu || 'A', editingRecord.clientCode || '', editingRecord.caseNo || '') || '—'}
              </div>
              <div>
                <label className="bx-label block text-[0.7rem] mb-1">Case Name *</label>
                <input
                  type="text"
                  required
                  value={editingRecord.folder || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, folder: e.target.value.toUpperCase() })}
                  className="bx-input w-full p-2 uppercase font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Class (1–45)</label>
                  <input
                    type="text"
                    value={editingRecord.classNo || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, classNo: e.target.value.replace(/\D/g, '') })}
                    className="bx-input w-full p-2 font-bold"
                  />
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">TM Number</label>
                  <input
                    type="text"
                    value={editingRecord.tm || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, tm: e.target.value.toUpperCase() })}
                    className="bx-input w-full p-2 font-bold uppercase"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="bx-label text-[0.7rem]">Law Firm / Consultant *</label>
                  <button
                    type="button"
                    onClick={() => setEditCustomFirm(v => !v)}
                    className="bx-btn-icon bg-[var(--bg-alt)] px-2 py-0.5 font-['DM_Mono',monospace] text-[0.65rem] font-bold uppercase hover:bg-white"
                  >
                    {editCustomFirm ? 'Preset List' : 'Custom'}
                  </button>
                </div>
                {editCustomFirm ? (
                  <input
                    type="text"
                    value={editingRecord.lawFirm || editingRecord.conName || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, lawFirm: e.target.value.toUpperCase(), conName: e.target.value.toUpperCase() })}
                    className="bx-input w-full p-2 uppercase font-bold"
                  />
                ) : (
                  <select
                    value={String(editingRecord.lawFirm || editingRecord.conName || '').toUpperCase()}
                    onChange={e => {
                      const firm = e.target.value.toUpperCase();
                      const match = CONSULTANT_DATA.find(c => c.name.toUpperCase() === firm);
                      setEditingRecord({
                        ...editingRecord,
                        lawFirm: firm,
                        conName: firm,
                        conAddr: match ? match.addr.toUpperCase() : editingRecord.conAddr,
                      });
                    }}
                    className="bx-input w-full cursor-pointer p-2 uppercase font-bold"
                  >
                    {(editingRecord.lawFirm || editingRecord.conName) &&
                      !CONSULTANT_DATA.some(c => c.name.toUpperCase() === String(editingRecord.lawFirm || editingRecord.conName || '').toUpperCase()) && (
                        <option value={String(editingRecord.lawFirm || editingRecord.conName || '').toUpperCase()}>
                          {String(editingRecord.lawFirm || editingRecord.conName || '').toUpperCase()} (Custom)
                        </option>
                      )}
                    {CONSULTANT_DATA.map(c => (
                      <option key={c.name} value={c.name.toUpperCase()}>{c.name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="bx-label block text-[0.7rem] mb-1">Legal Case Stage</label>
                <select value={editingRecord.filingProcess || 'PENDING'}
                  onChange={e => setEditingRecord({ ...editingRecord, filingProcess: e.target.value })}
                  className="bx-input w-full p-2 font-bold">
                  {!CASE_STAGE_OPTIONS.includes(editingRecord.filingProcess || '') && editingRecord.filingProcess && <option value={editingRecord.filingProcess}>{editingRecord.filingProcess} (Legacy)</option>}
                  {CASE_STAGE_OPTIONS.map(stage => <option key={stage} value={stage}>{stage}</option>)}
                </select>
              </div>
              <div>
                <label className="bx-label block text-[0.7rem] mb-1">Applicant Name</label>
                <input
                  type="text"
                  value={editingRecord.appName || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, appName: e.target.value.toUpperCase() })}
                  className="bx-input w-full p-2 uppercase font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Father / Representative Name</label>
                  <input type="text" value={editingRecord.fatherName || ''} onChange={e => setEditingRecord({ ...editingRecord, fatherName: e.target.value.toUpperCase() })} className="bx-input w-full p-2 uppercase" />
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">CNIC</label>
                  <input type="text" maxLength={15} placeholder="35201-1234567-1" value={editingRecord.cnic || ''} onChange={e => setEditingRecord({ ...editingRecord, cnic: e.target.value })} className="bx-input w-full p-2 font-bold" />
                </div>
              </div>
              <div>
                <label className="bx-label block text-[0.7rem] mb-1">Applicant Address</label>
                <textarea rows={2} value={editingRecord.address || ''} onChange={e => setEditingRecord({ ...editingRecord, address: e.target.value })} className="bx-input w-full p-2" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">E-Stamp Issue Date</label>
                  <input type="date" value={toDateInputValue(editingRecord.date || editingRecord.issueDate)} onChange={e => setEditingRecord({ ...editingRecord, date: e.target.value, issueDate: e.target.value })} className="bx-input w-full p-2" />
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">E-Stamp Expiry Date</label>
                  <input type="date" value={toDateInputValue(editingRecord.expiryDate || '')} onChange={e => setEditingRecord({ ...editingRecord, expiryDate: e.target.value })} className="bx-input w-full p-2" />
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Using Since</label>
                  <input type="text" value={editingRecord.year || ''} onChange={e => setEditingRecord({ ...editingRecord, year: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) })} className="bx-input w-full p-2" />
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Application Type</label>
                  <input type="text" value={editingRecord.appType || ''} onChange={e => setEditingRecord({ ...editingRecord, appType: e.target.value })} className="bx-input w-full p-2" />
                </div>
              </div>
              <div>
                <label htmlFor="edit-filing-date" className="bx-label block text-[0.7rem] mb-1">Application Filing Date</label>
                <input id="edit-filing-date" type="date" value={editingRecord.filingDate || ''} onChange={event => setEditingRecord({ ...editingRecord, filingDate: event.target.value })} className="bx-input mb-3 w-full p-2" />
                <label className="bx-label block text-[0.7rem] mb-1">Class Description</label>
                <textarea rows={2} value={editingRecord.classDesc || ''} onChange={e => setEditingRecord({ ...editingRecord, classDesc: e.target.value })} className="bx-input w-full p-2" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Consultant / Law Firm Address</label>
                  <textarea rows={2} value={editingRecord.conAddr || ''} onChange={e => setEditingRecord({ ...editingRecord, conAddr: e.target.value })} className="bx-input w-full p-2" />
                </div>
                <div className="rounded-[4px] border-2 border-[var(--black)] bg-[var(--surface)] p-2">
                  <label className="bx-label block text-[0.7rem] mb-2">Applicant / Mark Image</label>
                  {editingRecord.img ? <div className="mb-2 flex items-center gap-2"><CaseLogo id={editingRecord.id} value={editingRecord.img} name={editingRecord.folder} size={56} /><button type="button" onClick={() => setEditingRecord({ ...editingRecord, img: '' })} className="text-xs font-bold text-[var(--danger)] underline cursor-pointer">Remove image</button></div> : <p className="mb-2 text-xs text-[var(--muted)]">No image attached.</p>}
                  <input type="file" accept="image/*" className="block w-full text-xs" onChange={e => { const file=e.target.files?.[0]; if(!file)return; if(!file.type.startsWith('image/') || file.size>MAX_INLINE_ASSET_BYTES){setErrorMsg('Applicant image must be an image no larger than 8 MB.');e.target.value='';return;} const reader=new FileReader(); reader.onload=ev=>setEditingRecord(prev=>prev?({...prev,img:ev.target?.result as string}):null); reader.readAsDataURL(file); e.target.value=''; }} />
                </div>
              </div>

              <div>
                <label className="bx-label block text-[0.7rem] mb-1">Trading As / Business</label>
                <input
                  type="text"
                  value={editingRecord.appTrade || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, appTrade: e.target.value.toUpperCase() })}
                  className="bx-input w-full p-2 uppercase"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Dispatched Date</label>
                  <input
                    type="date"
                    value={toDateInputValue(editingRecord.dispatchedDate)}
                    onChange={e => setEditingRecord({ ...editingRecord, dispatchedDate: e.target.value })}
                    className="bx-input w-full p-2"
                  />
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Tracking ID</label>
                  <input
                    type="text"
                    value={editingRecord.trackingId || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, trackingId: e.target.value.toUpperCase() })}
                    className="bx-input w-full p-2 uppercase font-bold"
                  />
                </div>
              </div>

              {/* Dispatch Proof of Sending / Receipt in Edit Modal */}
              <div className="p-2.5 bg-[var(--panel)] border-2 border-[var(--black)] rounded-[4px]">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="bx-label text-[0.7rem] flex items-center gap-1.5 text-[var(--info)]">
                    <Receipt className="w-3.5 h-3.5" />
                    Dispatch Proof of Sending:
                  </span>
                  {editingRecord.dispatchedImage && (
                    <button
                      type="button"
                      onClick={() => setEditingRecord({ ...editingRecord, dispatchDocumentId: null, dispatchedImage: '', dispatchedDocName: '', dispatchedDocType: '' })}
                      className="text-[0.65rem] text-[var(--danger)] font-bold hover:underline cursor-pointer"
                    >
                      Clear current proof
                    </button>
                  )}
                </div>
                {editingRecord.dispatchedImage ? (
                  <div className="flex items-center justify-between gap-2 bg-[var(--surface)] p-2 border border-[var(--black)] rounded-[4px] shadow-[1px_1px_0_var(--black)]">
                    <div className="flex items-center gap-2 overflow-hidden">
                      {editingRecord.dispatchedDocType?.includes('pdf') || editingRecord.dispatchedImage.startsWith('data:application/pdf') ? (
                        <FileText className="w-4 h-4 text-[var(--danger)] shrink-0" />
                      ) : (
                        <div className="w-6 h-6 border border-[var(--black)] rounded-[2px] overflow-hidden shrink-0">
                          <Image
                            src={editingRecord.dispatchedImage}
                            alt="Slip"
                            width={24}
                            height={24}
                            className="object-cover w-full h-full"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                      <span className="font-['DM_Mono',monospace] text-[0.7rem] font-bold truncate">
                        {editingRecord.dispatchedDocName || 'Dispatch_Receipt_Attached'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProofModal({
                        open: true,
                        title: `Dispatch Proof - ${editingRecord.folder}`,
                        url: editingRecord.dispatchedImage!,
                        docName: editingRecord.dispatchedDocName || 'Dispatch_Receipt',
                        docType: editingRecord.dispatchedDocType
                      })}
                      className="bx-badge bg-[var(--info-soft)] text-[var(--info)] px-2 py-0.5 text-[0.68rem] hover:bg-white cursor-pointer shrink-0"
                    >
                      <Eye className="w-3 h-3" />
                      View
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-1.5 py-2 px-3 border border-dashed border-[var(--black)] bg-[var(--surface)] rounded-[4px] cursor-pointer hover:bg-[var(--bg)] font-['DM_Mono',monospace] text-[0.7rem] font-bold text-[var(--muted)]">
                    <Upload className="w-3.5 h-3.5 text-[var(--info)]" />
                    <span>Upload Dispatch Receipt / Slip</span>
                    <input
                      type="file"
                      accept={DISPATCH_PROOF_TYPES.join(',')}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (!validProofFile(file)) { setErrorMsg('Dispatch proof must be a PDF, PNG, or JPEG no larger than 8 MB.'); e.target.value = ''; return; }
                        const reader = new FileReader();
                        reader.onload = (ev) => {
                          setEditingRecord(prev => prev ? ({
                            ...prev,
                            dispatchedImage: ev.target?.result as string,
                            dispatchedDocName: file.name,
                            dispatchedDocType: file.type
                          }) : null);
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Delivered Date</label>
                  <input
                    type="date"
                    value={toDateInputValue(editingRecord.deliveredDate)}
                    onChange={e => setEditingRecord({ ...editingRecord, deliveredDate: e.target.value })}
                    className="bx-input w-full p-2"
                  />
                </div>
                <div>
                  <label className="bx-label block text-[0.7rem] mb-1">Receiver Name</label>
                  <input
                    type="text"
                    value={editingRecord.receiverName || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, receiverName: e.target.value.toUpperCase() })}
                    className="bx-input w-full p-2 uppercase"
                  />
                </div>
              </div>

              <div className="rounded-[4px] border-2 border-[var(--black)] bg-[var(--surface)] p-3">
                <div className="bx-label mb-2 flex items-center gap-2 text-[0.7rem]"><Paperclip className="h-4 w-4" /> LINKED CASE ATTACHMENTS</div>
                {loadingEditingDocuments ? <p className="text-xs text-[var(--muted)]">Loading attachments…</p> : editingDocuments.length ? (
                  <ul className="mb-3 space-y-2">{editingDocuments.map(document => <li key={document.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="min-w-0 truncate">{document.file_name}</span><span className="flex items-center gap-2"><a href={safeAssetHref(document.file_url) || undefined} target="_blank" rel="noopener noreferrer" className="font-bold text-[var(--accent)] underline">Open</a><button type="button" disabled={savingRecord || editingRecord.dispatchDocumentId === document.id} onClick={() => void handleSelectDispatchProof(document)} className="bx-btn bx-btn-panel px-2 py-1 text-[11px]">{editingRecord.dispatchDocumentId === document.id ? 'Current dispatch proof' : 'Use as dispatch proof'}</button></span></li>)}</ul>
                ) : <p className="mb-3 text-xs text-[var(--muted)]">No linked attachments recorded.</p>}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_2fr_auto]">
                  <input value={newDocumentName} onChange={e=>setNewDocumentName(e.target.value)} placeholder="Attachment name" className="bx-input min-w-0 p-2 text-xs" />
                  <input value={newDocumentUrl} onChange={e=>setNewDocumentUrl(e.target.value)} placeholder="https://drive.google.com/…" className="bx-input min-w-0 p-2 text-xs" />
                  <button type="button" onClick={handleAddDocumentReference} className="bx-btn bx-btn-secondary px-3 py-2 text-xs">Add link</button>
                </div>
                <p className="mt-1 text-[0.65rem] text-[var(--muted)]">Adds a secure link only; existing files and links are never deleted or moved.</p>
              </div>
              <div className="rounded-[4px] border-2 border-[var(--black)] bg-[var(--surface)] p-3">
                <div className="bx-label mb-2 text-[0.7rem]">DELIVERY RECEIPT</div>
                {editingRecord.receiptImage ? <div className="flex items-center gap-2"><button type="button" onClick={()=>setProofModal({open:true,title:`Delivery Receipt - ${editingRecord.folder}`,url:editingRecord.receiptImage!,docName:`Delivery_Receipt_${editingRecord.folder}`,docType:'image/jpeg'})} className="bx-btn bx-btn-success px-2.5 py-1 text-xs">View receipt</button><button type="button" onClick={()=>setEditingRecord({...editingRecord,receiptImage:''})} className="text-xs font-bold text-[var(--danger)] underline cursor-pointer">Remove</button></div> : <p className="mb-2 text-xs text-[var(--muted)]">No delivery receipt attached.</p>}
                <input type="file" accept="image/*" className="mt-2 block w-full text-xs" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith('image/')||file.size>MAX_INLINE_ASSET_BYTES){setErrorMsg('Delivery receipt must be an image no larger than 8 MB.');e.target.value='';return;}const reader=new FileReader();reader.onload=ev=>setEditingRecord(prev=>prev?({...prev,receiptImage:ev.target?.result as string}):null);reader.readAsDataURL(file);e.target.value='';}} />
              </div>
              <div>
                <label className="bx-label block text-[0.7rem] mb-1">Internal Notes</label>
                <textarea
                  rows={2}
                  value={editingRecord.notes || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, notes: e.target.value })}
                  className="bx-input w-full p-2 text-[0.8rem]"
                />
              </div>

              <section className="rounded-[4px] border-2 border-[var(--black)] bg-[var(--surface)] p-3" aria-labelledby="workflow-history-heading">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 id="workflow-history-heading" className="bx-label text-[0.7rem]">WORKFLOW HISTORY</h4>
                  <span className="text-[0.65rem] text-[var(--muted)]">{workflowHistory.length} {workflowHistory.length === 1 ? 'entry' : 'entries'}</span>
                </div>
                {loadingWorkflowHistory ? <p role="status" className="text-xs text-[var(--muted)]">Loading workflow history…</p> : workflowHistoryError ? <p role="alert" className="text-xs font-semibold text-[var(--danger)]">{workflowHistoryError}</p> : workflowHistory.length ? (
                  <ol className="max-h-48 space-y-2 overflow-y-auto">
                    {workflowHistory.map(entry => {
                      const timestamp = Date.parse(entry.created_at);
                      return <li key={entry.id} className="rounded-[4px] border border-[var(--black)]/25 bg-[var(--panel)] p-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-xs">{String(entry.action || 'WORKFLOW UPDATE').replace(/[_-]+/g, ' ')}</strong>
                          <time dateTime={entry.created_at} className="text-[0.65rem] text-[var(--muted)]">{Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : entry.created_at}</time>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--black)]/80">{entry.notes || 'No note recorded.'}</p>
                      </li>;
                    })}
                  </ol>
                ) : <p className="text-xs text-[var(--muted)]">No workflow history recorded for this case yet.</p>}
              </section>

              <div className="flex flex-wrap justify-between gap-2 pt-3 border-t-2 border-[var(--black)] mt-2">
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/doc-studio?caseId=${encodeURIComponent(String(editingRecord.id))}&doc=both`}
                    className="bx-btn bx-btn-teal text-[0.75rem] py-2 px-4 no-underline"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Doc Studio (TM-1 &amp; TM-48)
                  </Link>
                  {isApprovedOrFinalizedStatus(editingRecord.status) && (
                    <button
                      type="button"
                      disabled={pdfExportingId === editingRecord.id}
                      onClick={() => void handleConvertToPdf(editingRecord)}
                      className="bx-btn bx-btn-success text-[0.75rem] py-2 px-4"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      {pdfExportingId === editingRecord.id ? 'Preparing PDF…' : 'Convert to PDF'}
                    </button>
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingRecord(null)}
                    className="bx-btn bx-btn-secondary text-[0.75rem] py-2 px-4"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingRecord}
                    className="bx-btn bx-btn-primary text-[0.75rem] py-2 px-5"
                  >
                    {savingRecord ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          DIALOG 5: HELP & WORKFLOW RULES MODAL
         ========================================================================= */}
      {helpModalOpen && (
        <div className="bx-modal-backdrop fixed inset-0 z-[1200] flex items-center justify-center p-4">
          <div className="bx-modal max-w-lg w-full p-6 relative">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[var(--black)] mb-4">
              <h3 className="bx-display text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-[var(--info)]" />
                CMS Workflow Rules &amp; Guide
              </h3>
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="bx-btn-icon p-1.5 bg-[var(--bg-alt)] hover:bg-[var(--surface)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-[0.85rem] text-[var(--black)]">
              <div className="p-3 bg-[var(--accent3-soft)] border-2 border-[var(--black)] rounded-[4px]">
                <div className="bx-label text-[0.72rem] text-[var(--black)] mb-1">
                  1. WORKFLOW SEQUENCE
                </div>
                <div>Pending / In Review → Approved / Rejected → Dispatched → Delivered</div>
              </div>

              <div className="p-3 bg-[var(--accent4-soft)] border-2 border-[var(--black)] rounded-[4px]">
                <div className="bx-label text-[0.72rem] text-[var(--accent4)] mb-1">
                  2. CSV IMPORT &amp; EXPORT
                </div>
                <div>You can download all cases at any time as CSV or import cases directly with zero network latency.</div>
              </div>

              <div className="p-3 bg-[var(--surface)] border-2 border-[var(--black)] rounded-[4px]">
                <div className="bx-label text-[0.72rem] text-[var(--accent)] mb-1">
                  3. BULK REASSIGNMENT
                </div>
                <div>Select any number of rows with checkboxes to bulk update their status or reassign them to an existing saved client.</div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t-2 border-[var(--black)] mt-4">
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="bx-btn bx-btn-dark text-[0.75rem] py-2 px-5"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          DIALOG 6: PROOF OF SENDING / RECEIPT VIEWER MODAL
         ========================================================================= */}
      {proofModal.open && (
        <div className="bx-modal-backdrop fixed inset-0 z-[1300] flex items-center justify-center p-3 sm:p-5">
          <div className="bx-modal max-w-2xl w-full max-h-[92vh] flex flex-col relative overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b-2 border-[var(--black)] bg-[var(--panel)]">
              <div className="flex items-center gap-2 overflow-hidden">
                <Receipt className="w-5 h-5 text-[var(--info)] shrink-0" />
                <h3 className="bx-display text-[1.4rem] tracking-[1px] truncate">
                  {proofModal.title || 'Proof of Sending / Receipt'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setProofModal({ open: false, title: '', url: '' })}
                className="bx-btn-icon p-1.5 bg-[var(--bg-alt)] hover:bg-[var(--surface)]"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 flex-1 overflow-y-auto bg-[var(--bg)] flex flex-col items-center justify-center min-h-[300px]">
              {proofModal.url.startsWith('data:application/pdf') || proofModal.docType?.includes('pdf') || proofModal.docName?.toLowerCase().endsWith('.pdf') ? (
                <div className="w-full h-[500px] flex flex-col bg-[var(--surface)] border-2 border-[var(--black)] rounded-[4px] overflow-hidden">
                  <div className="p-2 bg-[var(--bg-alt)] border-b border-[var(--black)] flex items-center justify-between text-xs font-['DM_Mono',monospace]">
                    <span className="font-bold truncate flex items-center gap-1.5 text-[var(--danger)]">
                      <FileText className="w-4 h-4" />
                      {proofModal.docName || 'Dispatch_Document.pdf'}
                    </span>
                    <span className="text-[var(--muted)]">PDF Document</span>
                  </div>
                  <iframe
                    src={safeAssetHref(proofModal.url) || undefined}
                    className="w-full flex-1 border-none"
                    title="Proof PDF Viewer"
                  />
                </div>
              ) : (
                <div className="relative max-h-[550px] w-full flex items-center justify-center p-2 bg-[var(--surface)] border-2 border-[var(--black)] rounded-[4px] shadow-[var(--shadow-sm)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={safeAssetHref(proofModal.url) || undefined}
                    alt={proofModal.title}
                    className="max-h-[500px] max-w-full object-contain"
                  />
                </div>
              )}
            </div>

            <div className="p-3.5 bg-[var(--panel)] border-t-2 border-[var(--black)] flex flex-wrap items-center justify-between gap-3">
              <span className="font-['DM_Mono',monospace] text-[0.7rem] text-[var(--muted)] truncate max-w-[280px]">
                {proofModal.docName || 'Receipt_Verification_Proof'}
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href={safeAssetHref(proofModal.url) || undefined}
                  download={proofModal.docName || 'Brandex_Dispatch_Proof'}
                  className="bx-btn bx-btn-info text-[0.72rem] py-2 px-4"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download File
                </a>
                <button
                  type="button"
                  onClick={() => setProofModal({ open: false, title: '', url: '' })}
                  className="bx-btn bx-btn-secondary text-[0.72rem] py-2 px-4"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Footer />
      {(errorMsg || bulkNotice) && <div className="fixed bottom-20 right-4 left-4 z-[1300] flex flex-col gap-2 sm:left-auto sm:w-full sm:max-w-md" aria-live="polite">
        {errorMsg && <div role="alert" className="bx-alert-error flex items-start justify-between gap-3 p-3 text-sm font-semibold shadow-[4px_4px_0_var(--black)]"><span className="min-w-0 break-words">{errorMsg}</span><button type="button" aria-label="Dismiss error" onClick={() => setErrorMsg('')} className="shrink-0 rounded-[4px] border border-[var(--danger)] p-1 cursor-pointer"><X className="h-4 w-4" /></button></div>}
        {bulkNotice && (
          <div role="status" className="bx-alert-success flex items-center justify-between gap-3 p-3 text-sm font-semibold shadow-[4px_4px_0_var(--black)]">
            <span className="flex min-w-0 items-center gap-2.5">
              <AnimatedCheckmark
                key={bulkNotice}
                size={22}
                tone={bulkNoticeTone || 'delivered'}
                isReject={bulkNoticeTone === 'rejected'}
                animate
              />
              <span className="min-w-0 break-words">{bulkNotice}</span>
            </span>
            <button type="button" aria-label="Dismiss message" onClick={() => { setBulkNotice(null); setBulkNoticeTone(null); }} className="shrink-0 rounded-[4px] border border-[var(--accent4)] p-1 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>}
    </div>
  );
}

