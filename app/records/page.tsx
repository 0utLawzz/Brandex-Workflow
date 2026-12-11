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
import { safeAssetHref } from '@/lib/asset-url';
import { validProofFile, DISPATCH_PROOF_TYPES, DELIVERY_RECEIPT_TYPES } from '@/lib/proof-policy';
import { RecordItem, ClientProfile, DocumentAttachment, HistoryLog } from '@/lib/standalone-db';
import { supabaseDB } from '@/lib/supabase-db';
import { CASE_STAGE_OPTIONS } from '@/lib/data';
import { formatCaseReference, toDateInputValue } from '@/lib/case-reference';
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
            className="bg-[#FFE066] text-[#0C0C0C] font-bold px-0.5 rounded-[2px] border border-[#0C0C0C]"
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

type TableColumn = 'date' | 'reference' | 'folder' | 'classNo' | 'status' | 'filingProcess' | 'appName';
function columnValue(record: RecordItem, column: TableColumn): string {
  if (column === 'reference') return formatCaseReference(record.selectionMenu || '', record.clientCode || '', record.caseNo || '');
  return String(record[column] || '');
}

function ColumnControl({ label, value, direction, onSort, onFilter }: {
  label: string; value: string; direction?: 'asc' | 'desc'; onSort: () => void; onFilter: (value: string) => void;
}) {
  return <div className="min-w-20">
    <button type="button" onClick={onSort} className="whitespace-nowrap cursor-pointer hover:text-[#FFE066]" aria-label={`Sort by ${label}`}>{label} {direction === 'asc' ? '↑' : direction === 'desc' ? '↓' : '↕'}</button>
    <details className="mt-1 text-[10px] font-normal normal-case tracking-normal">
      <summary className={`cursor-pointer select-none ${value ? 'font-bold text-[#FFE066]' : 'text-[#FAF6EE]/70 hover:text-white'}`}>{value ? `Filtered: "${value}"` : 'Filter'}</summary>
      <div className="mt-1 flex items-center gap-1">
        <input aria-label={`Filter ${label}`} value={value} onChange={event => onFilter(event.target.value)} className="w-24 rounded border border-[#FAF6EE]/40 bg-white px-1.5 py-1 text-black" placeholder="Contains…" />
        {value && (
          <button type="button" onClick={() => onFilter('')} className="rounded border border-white/30 px-1 py-0.5 text-[10px] text-[#FAF6EE] hover:bg-white/15" aria-label={`Clear ${label} filter`}>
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
  const [savingRecord, setSavingRecord] = useState(false);
  const [editingDocuments, setEditingDocuments] = useState<DocumentAttachment[]>([]);
  const [loadingEditingDocuments, setLoadingEditingDocuments] = useState(false);
  const [workflowHistory, setWorkflowHistory] = useState<HistoryLog[]>([]);
  const [loadingWorkflowHistory, setLoadingWorkflowHistory] = useState(false);
  const [workflowHistoryError, setWorkflowHistoryError] = useState('');
  const [newDocumentName, setNewDocumentName] = useState('');
  const [newDocumentUrl, setNewDocumentUrl] = useState('');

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

  // File input refs
  useEffect(() => {
    try {
      const value = sessionStorage.getItem('brandex_generation_receipt');
      sessionStorage.removeItem('brandex_generation_receipt');
      if (!value) return;
      const receipt = JSON.parse(value);
      if (Number.isSafeInteger(receipt.id) && receipt.id > 0 && Number.isFinite(receipt.completedAt) && Date.now() - receipt.completedAt >= 0 && Date.now() - receipt.completedAt < 300000) setBulkNotice(`Documents generated and references saved for case #${receipt.id}${Number.isFinite(receipt.seconds) ? ` in ${receipt.seconds} seconds` : ''}.`);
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
    if (s.includes('DELIVERED')) return 'bg-[#0D9970] text-white';
    if (s.includes('DISPATCHED')) return 'bg-[#0284c7] text-white';
    if (s.includes('APPROVED')) return 'bg-[#15803d] text-white';
    if (s.includes('REJECT')) return 'bg-[#dc2626] text-white';
    if (s.includes('GENERATING')) return 'bg-[#7c3aed] text-white';
    if (s.includes('REVIEW')) return 'bg-[#d97706] text-white';
    return 'bg-[#FAF6EE] text-[#0C0C0C]';
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F0E8D0] text-[#0C0C0C] relative">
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

      <div className="w-full max-w-[1350px] mx-auto p-4 sm:p-7 pb-24 flex-1">
        {/* Header Bar */}
        <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="font-['DM_Mono',monospace] text-[0.7rem] font-bold px-2 py-0.5 bg-[#0C0C0C] text-[#FAF6EE] rounded border border-[#0C0C0C]">
                BRANDEX LAW ASSOCIATES
              </span>
              <span className="font-['DM_Mono',monospace] text-[0.7rem] text-[#666] font-bold">
                TRADEMARK &amp; IP REGISTRY CMS
              </span>
            </div>
            <h1 className="font-['Bebas_Neue'] text-[2.2rem] tracking-[1.5px] leading-tight">
              Case Record
            </h1>
          </div>

          <div className="flex gap-2 flex-wrap items-center">
            <button
              type="button"
              onClick={() => setShowAnalytics(prev => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 border-[2px] border-[#0C0C0C] rounded-[4px] shadow-[2px_2px_0_#0C0C0C] font-['DM_Mono',monospace] text-[0.72rem] font-bold cursor-pointer transition ${
                showAnalytics ? 'bg-[#0C0C0C] text-[#FAF6EE]' : 'bg-[#FAF6EE] text-[#0C0C0C] hover:bg-white'
              }`}
              aria-expanded={showAnalytics}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Analytics</span>
              {showAnalytics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={loadAllRecords}
              className="p-2 border-[2px] border-[#0C0C0C] bg-[#FAF6EE] hover:bg-white rounded-[4px] shadow-[2px_2px_0_#0C0C0C] cursor-pointer"
              title="Refresh Records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {incompleteRecordCount > 0 && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-[#9a6700]/40 bg-[#fff8c5] px-3 py-2 text-xs text-[#594300]">
          <span>{incompleteRecordCount} incomplete {incompleteRecordCount === 1 ? 'record is' : 'records are'} hidden from the case list. Nothing was deleted.</span>
          <button type="button" onClick={() => { setShowIncompleteRecords(value => !value); setCurrentPage(1); }} className="font-bold underline">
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
                className="rounded-[6px] border-2 border-[#0C0C0C]/30 bg-[#FAF6EE] p-3"
                aria-hidden="true"
              >
                <div className="h-3 w-20 rounded bg-[#E8DFC7]" />
                <div className="mt-2 h-8 w-16 rounded bg-[#E8DFC7]" />
                <div className="mt-2 h-2.5 w-24 rounded bg-[#F0E8D0]" />
              </div>
            ))
          ) : (
            [
              {
                key: 'ALL',
                label: 'Total Cases',
                value: caseSummary.total,
                sub: `${savedClients.length} clients · ${caseSummary.withTm} TM #`,
                bar: 'bg-[#0C0C0C]',
                valueColor: 'text-[#0C0C0C]',
                activeBg: 'bg-[#0C0C0C] text-[#FAF6EE]',
              },
              {
                key: 'PENDING_IN_REVIEW',
                label: 'Pending / Review',
                value: caseSummary.review,
                sub: caseSummary.generating > 0
                  ? `${caseSummary.generating} generating docs`
                  : `${caseSummary.total > 0 ? Math.round((caseSummary.review / caseSummary.total) * 100) : 0}% in queue`,
                bar: 'bg-[#D97706]',
                valueColor: 'text-[#D97706]',
                activeBg: 'bg-[#0C0C0C] text-[#FAF6EE]',
              },
              {
                key: 'APPROVED',
                label: 'Approved',
                value: caseSummary.approved,
                sub: 'Ready to dispatch',
                bar: 'bg-[#15803D]',
                valueColor: 'text-[#15803D]',
                activeBg: 'bg-[#0C0C0C] text-[#FAF6EE]',
              },
              {
                key: 'REJECT',
                label: 'Rejected',
                value: caseSummary.rejected,
                sub: `${caseSummary.total > 0 ? Math.round((caseSummary.rejected / caseSummary.total) * 100) : 0}% of total`,
                bar: 'bg-[#DC2626]',
                valueColor: 'text-[#DC2626]',
                activeBg: 'bg-[#0C0C0C] text-[#FAF6EE]',
              },
              {
                key: 'DISPATCHED',
                label: 'Dispatched',
                value: caseSummary.dispatched,
                sub: `${caseSummary.total > 0 ? Math.round((caseSummary.dispatched / caseSummary.total) * 100) : 0}% in transit`,
                bar: 'bg-[#0284C7]',
                valueColor: 'text-[#0284C7]',
                activeBg: 'bg-[#0C0C0C] text-[#FAF6EE]',
              },
              {
                key: 'DELIVERED',
                label: 'Delivered',
                value: caseSummary.delivered,
                sub: `${caseSummary.deliveryRate}% completed`,
                bar: 'bg-[#0D9970]',
                valueColor: 'text-[#0D9970]',
                activeBg: 'bg-[#0C0C0C] text-[#FAF6EE]',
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
                  className={`group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[6px] border-[2.5px] border-[#0C0C0C] p-3 text-left transition ${
                    isActive
                      ? `${card.activeBg} shadow-[4px_4px_0_#C94A00]`
                      : 'bg-[#FAF6EE] text-[#0C0C0C] shadow-[3px_3px_0_#0C0C0C] hover:bg-white'
                  }`}
                >
                  <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${card.bar}`} />
                  <div className="flex items-center justify-between gap-1 pt-0.5">
                    <span
                      className={`font-['DM_Mono',monospace] text-[10px] font-bold tracking-[0.8px] uppercase ${
                        isActive ? 'text-[#FAF6EE]/80' : 'text-[#555]'
                      }`}
                    >
                      {card.label}
                    </span>
                    {card.hasCheckmark && (
                      <AnimatedCheckmark size={16} tone="delivered" animate={false} />
                    )}
                  </div>
                  <div
                    className={`mt-1 font-['Bebas_Neue'] text-[2rem] leading-none tracking-[1px] tabular-nums ${
                      isActive ? 'text-[#FFE066]' : card.valueColor
                    }`}
                  >
                    {card.value}
                  </div>
                  <div
                    className={`mt-1 truncate font-['DM_Mono',monospace] text-[10px] tabular-nums ${
                      isActive ? 'text-[#FAF6EE]/75' : 'text-[#666]'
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
            STREAMLINED SEARCH & TABLE TOOLBAR (NO REDUNDANT FILTER ACCORDION)
           ========================================================================= */}
        <div className="mb-4 rounded-[6px] border-[2.5px] border-[#0C0C0C] bg-[#FAF6EE] p-3 shadow-[4px_4px_0_#0C0C0C]">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#666]" />
              <input
                type="text"
                aria-label="Search cases"
                placeholder="SEARCH CASE NAME, APPLICANT, LAW FIRM, REF, TM NO..."
                value={searchQuery}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full rounded-[4px] border-2 border-[#0C0C0C] bg-white py-2 pr-8 pl-9 font-['Space_Grotesk'] text-[0.82rem] uppercase"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#666] hover:text-[#0C0C0C]"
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
              className="max-w-[220px] cursor-pointer rounded-[4px] border-2 border-[#0C0C0C] bg-white p-2 font-['Space_Grotesk'] text-[0.78rem] font-bold"
            >
              <option value="">ALL LAW FIRMS ({allConsultantsList.length})</option>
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
              className="cursor-pointer rounded-[4px] border-2 border-[#0C0C0C] bg-white p-2 font-['Space_Grotesk'] text-[0.78rem] font-bold"
            >
              <option value="">ALL YEARS</option>
              {yearsList.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>

            <select
              aria-label="Sort cases"
              value={sortBy}
              onChange={e => { setSortBy(e.target.value as typeof sortBy); setColumnSort(null); setCurrentPage(1); }}
              className="cursor-pointer rounded-[4px] border-2 border-[#0C0C0C] bg-white p-2 font-['Space_Grotesk'] text-[0.78rem] font-bold"
            >
              <option value="date-desc">Recent Date (Newest)</option>
              <option value="date-asc">Oldest Date First</option>
              <option value="mark">Case Name (A–Z)</option>
              <option value="status">Workflow Stage</option>
            </select>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#0C0C0C]/15 pt-2 text-[11px] font-['DM_Mono',monospace] tabular-nums">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-[#444]">
                Showing {filteredAndSortedRecords.length} of {displayRecords.length} cases
              </span>
              {filterStatus !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => { setFilterStatus('ALL'); setCurrentPage(1); }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[#0C0C0C] bg-[#0C0C0C] px-2 py-0.5 text-[10px] font-bold text-[#FAF6EE] hover:bg-[#333]"
                >
                  Stage: {filterStatus.replace(/_/g, ' ')} <X className="h-3 w-3" />
                </button>
              )}
              {selectedConsultants.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => { setSelectedConsultants(prev => prev.filter(item => item !== c)); setCurrentPage(1); }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[#0C0C0C] bg-[#C94A00] px-2 py-0.5 text-[10px] font-bold text-white"
                >
                  Firm: {c.length > 18 ? `${c.slice(0, 18)}…` : c} <X className="h-3 w-3" />
                </button>
              ))}
              {filterYear && (
                <button
                  type="button"
                  onClick={() => { setFilterYear(''); setCurrentPage(1); }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[#0C0C0C] bg-white px-2 py-0.5 text-[10px] font-bold text-[#0C0C0C]"
                >
                  Year: {filterYear} <X className="h-3 w-3" />
                </button>
              )}
              {activeColumnFilterEntries.map(([col, val]) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => { setColumnFilters(prev => ({ ...prev, [col]: '' })); setCurrentPage(1); }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[#0C0C0C] bg-[#FFE066] px-2 py-0.5 text-[10px] font-bold text-[#0C0C0C]"
                >
                  {col}: &ldquo;{val}&rdquo; <X className="h-3 w-3" />
                </button>
              ))}
              {hasAnyActiveFilter && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="cursor-pointer px-1.5 py-0.5 text-[10px] font-bold text-[#DC2626] underline"
                >
                  Reset All
                </button>
              )}
            </div>
            <span className="normal-case text-[10px] text-[#666]">
              Tip: Click column headers to sort or filter per column.
            </span>
          </div>
        </div>

        {/* =========================================================================
            BULK ACTIONS TOOLBAR (WHEN ROWS ARE CHECKED)
           ========================================================================= */}
        {selectedIds.length > 0 && (
          <div className="bg-[#0C0C0C] text-[#FAF6EE] border-[3px] border-[#C94A00] p-4 rounded-[6px] shadow-[4px_4px_0_#C94A00] mb-4 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <span className="font-['DM_Mono',monospace] text-[0.8rem] font-bold text-[#FFE066]">
                [{selectedIds.length} CASES SELECTED]
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button type="button" onClick={handleBulkGenerateDocuments} disabled={bulkGenerating || selectedIds.length > 50}
                className="font-['DM_Mono',monospace] text-[0.72rem] font-bold py-1.5 px-3 bg-[#C94A00] text-white border border-[#FAF6EE] rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                {bulkGenerating ? 'Generating documents…' : 'Generate Google Documents'}
              </button>
              {/* Stage Transition Buttons */}
              <button
                type="button"
                onClick={() => setApproveRejectModal({ open: true, isBulk: true, decision: 'APPROVED', notes: '' })}
                className="font-['DM_Mono',monospace] text-[0.72rem] font-bold py-1.5 px-3 bg-[#0D9970] text-white border border-[#FAF6EE] rounded cursor-pointer"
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
                className="font-['DM_Mono',monospace] text-[0.72rem] font-bold py-1.5 px-3 bg-[#0284c7] text-white border border-[#FAF6EE] rounded cursor-pointer"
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
                className="font-['DM_Mono',monospace] text-[0.72rem] font-bold py-1.5 px-3 bg-[#15803d] text-white border border-[#FAF6EE] rounded cursor-pointer"
              >
                Mark Delivered
              </button>

              {/* Bulk Reassign to Saved Client */}
              <div className="flex items-center gap-1.5 pl-2 border-l border-white/20">
                <select
                  value={selectedClientForAssign}
                  onChange={e => setSelectedClientForAssign(e.target.value)}
                  className="p-1.5 bg-[#1f1f1f] text-[#FAF6EE] border border-white/40 font-['DM_Mono',monospace] text-[0.7rem] rounded"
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
                    className="font-['DM_Mono',monospace] text-[0.7rem] font-bold py-1.5 px-3 bg-[#C94A00] text-white border border-white rounded cursor-pointer"
                  >
                    Assign
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="font-['DM_Mono',monospace] text-[0.7rem] py-1.5 px-2 bg-transparent text-[#999] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* =========================================================================
            RECORDS TABLE WITH SPECIFIED 11 COLUMNS + ACTIONS
           ========================================================================= */}
        <div className="bg-[#FAF6EE] border-[3px] border-[#0C0C0C] shadow-[5px_5px_0_#0C0C0C] rounded-[6px] overflow-hidden mb-6">
          <div className="overflow-x-auto">
            <table className="min-w-[760px] w-full border-collapse text-[0.78rem]">
              <thead>
                <tr className="bg-[#0C0C0C] text-[#FAF6EE] border-b-2 border-[#0C0C0C]">
                  {/* Col 1: Tickmark Col */}
                  <th className="p-3 text-center w-10">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="text-[#FAF6EE] hover:text-[#C94A00] cursor-pointer"
                      title="Select all on page"
                    >
                      {isAllCurrentSelected ? (
                        <CheckSquare className="w-4 h-4 text-[#C94A00]" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>

                  {/* Col 2: Date (Short, sorted by recent date) */}
                  <th className="p-3 text-left font-['DM_Mono',monospace] text-[0.68rem] tracking-[1px] uppercase whitespace-nowrap">
                    {columnControl('date', 'Date')}
                  </th>

                  {/* Col 3: Case Ref in box of 3 col */}
                  <th className="p-3 text-center font-['DM_Mono',monospace] text-[0.68rem] tracking-[1px] uppercase whitespace-nowrap">
                    {columnControl('reference', 'Case Reference')}
                  </th>

                  {/* Col 5: Case Name */}
                  <th className="p-2 text-center text-[0.68rem]">Image</th>
                  <th className="p-3 text-left font-['DM_Mono',monospace] text-[0.68rem] tracking-[1px] uppercase">
                    {columnControl('folder', 'Case Name')}
                  </th>

                  {/* Col 6: Class (1-45) Just Numbers */}
                  <th className="p-3 text-center font-['DM_Mono',monospace] text-[0.68rem] tracking-[1px] uppercase">
                    {columnControl('classNo', 'Class')}
                  </th>

                  {/* Col 7: Workflow Stage */}
                  <th className="p-3 text-center font-['DM_Mono',monospace] text-[0.68rem] tracking-[1px] uppercase">
                    {columnControl('status', 'Workflow Status')}
                  </th>

                  {/* Col 8: Applicant */}
                  <th className="p-2 text-left text-[0.68rem]">{columnControl('filingProcess', 'Legal Case Stage')}</th>
                  <th className="p-3 text-left font-['DM_Mono',monospace] text-[0.68rem] tracking-[1px] uppercase">
                    {columnControl('appName', 'Applicant')}
                  </th>

                  {/* Actions */}
                  <th className="p-3 text-center font-['DM_Mono',monospace] text-[0.68rem] tracking-[1px] uppercase">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={10} className="p-12 text-center font-['DM_Mono',monospace]">
                      <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#C94A00]" />
                      Loading case records...
                    </td>
                  </tr>
                ) : pageRecords.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-12 text-center font-['DM_Mono',monospace] text-[#666]">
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
                          className="font-bold underline text-[#C94A00] cursor-pointer"
                        >
                          View All Cases
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  pageRecords.map((r, idx) => {
                    const isSelected = selectedIds.includes(r.id);
                    const isJustCompleted = Boolean(recentlyCompletedWorkflow?.ids.includes(r.id));
                    const classPure = formatClassPure(r.classNo);
                    const shortDate = formatShortDate(r.date);

                    return (
                      <tr
                        key={r.id || idx}
                        className={`border-b border-[#ddd] transition-colors ${isJustCompleted ? 'animate-brandex-row-complete ' : ''}${isSelected ? 'bg-[#FFE066]/30' : idx % 2 === 0 ? 'bg-[#FAF6EE]' : 'bg-[#F5EEDC]'
                          } hover:bg-[#E8DFC7]`}
                      >
                        {/* Col 1: Tickmark Checkbox */}
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => toggleSelectRow(r.id)}
                            className="cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-[#C94A00]" />
                            ) : (
                              <Square className="w-4 h-4 text-[#666]" />
                            )}
                          </button>
                        </td>

                        {/* Col 2: Date (Short, sorted by recent date) */}
                        <td className="p-2.5 font-['DM_Mono',monospace] text-[0.74rem] font-bold text-[#0C0C0C] whitespace-nowrap">
                          {shortDate}
                        </td>

                        {/* Col 3: one reference group with three separately readable segments */}
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <span role="group" aria-label={`Case reference ${formatCaseReference(r.selectionMenu || '', r.clientCode || '', r.caseNo || '') || 'unassigned'}`} className="inline-flex items-center gap-1 font-['DM_Mono',monospace] text-[0.72rem] font-bold text-[#C94A00]">
                            {formatCaseReference(r.selectionMenu || '', r.clientCode || '', r.caseNo || '').split('-').map((segment, index) => <React.Fragment key={index}>{index > 0 && <span aria-hidden="true" className="text-[#666]">-</span>}<span className="min-w-[1ch]">{segment}</span></React.Fragment>)}
                          </span>
                        </td>

                        {/* Col 5: Case Name */}
                        <td className="p-2 text-center"><CaseLogo id={r.id} value={r.img} name={r.folder} /></td>
                        <td className="min-w-[240px] w-[30%] p-2.5 font-bold font-['Space_Grotesk'] text-[0.85rem] text-[#0C0C0C]">
                          <HighlightText text={r.folder} query={searchQuery} />
                          {r.tm && (
                            <div className="text-[0.68rem] text-[#666] font-normal font-['DM_Mono',monospace]">
                              TM #{r.tm}
                            </div>
                          )}
                          {(r.dispatchedImage || r.receiptImage) && <div className="mt-1 flex gap-1" aria-label="Case evidence">
                            {r.dispatchedImage && <button type="button" onClick={() => setProofModal({ open: true, title: `Dispatch Proof - ${r.folder}`, url: r.dispatchedImage!, docName: r.dispatchedDocName || `dispatch_receipt_${r.folder}`, docType: r.dispatchedDocType || (r.dispatchedImage?.startsWith('data:application/pdf') ? 'application/pdf' : 'image/jpeg') })} className="rounded border border-[#0C0C0C] bg-[#e0f2fe] p-1 hover:bg-[#bae6fd]" title="View dispatch proof" aria-label={`View dispatch proof for ${r.folder}`}><Receipt className="h-3.5 w-3.5 text-[#0284c7]" /></button>}
                            {r.receiptImage && <button type="button" onClick={() => setProofModal({ open: true, title: `Delivery Receipt - ${r.folder}`, url: r.receiptImage!, docName: `delivery_receipt_${r.folder}`, docType: 'image/jpeg' })} className="rounded border border-[#0C0C0C] bg-[#dcfce7] p-1 hover:bg-[#bbf7d0]" title="View delivery receipt" aria-label={`View delivery receipt for ${r.folder}`}><FileText className="h-3.5 w-3.5 text-[#15803d]" /></button>}
                          </div>}
                        </td>

                        {/* Col 6: Class (1-45) Just Numbers */}
                        <td className="p-2.5 text-center font-['Bebas_Neue'] text-[1.2rem] text-[#C94A00]">
                          {classPure}
                        </td>

                        {/* Col 7: Workflow Stage */}
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <div className="flex flex-col items-center gap-0.5">
                            <span className={`inline-flex items-center gap-1.5 font-['DM_Mono',monospace] text-[0.68rem] font-bold py-1 px-2.5 rounded-[3px] border border-[#0C0C0C] shadow-[1px_1px_0_#0C0C0C] uppercase ${statusBadge(r.status)}`}>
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
                        <td className="p-2.5 text-center"><span className="inline-block rounded border border-[#0C0C0C] bg-white px-2 py-1 text-[0.68rem] font-bold">{r.filingProcess || '—'}</span></td>
                        <td className="p-2.5 text-[0.78rem]">
                          <div className="font-bold">
                            <HighlightText text={r.appName} query={searchQuery} />
                          </div>
                          {r.appTrade && (
                            <div className="text-[0.68rem] text-[#666] font-['DM_Mono',monospace] truncate max-w-[160px]" title={r.appTrade}>
                              {r.appTrade}
                            </div>
                          )}
                        </td>

                        {/* Col 12: Actions */}
                        <td className="p-2.5 text-center whitespace-nowrap">
                          <div className="grid grid-cols-3 items-center justify-items-center gap-1">
                              <Link
                                href={`/trademark-application?retryId=${encodeURIComponent(String(r.id))}&retryFolder=${encodeURIComponent(r.folder || '')}&retryTm=${encodeURIComponent(r.tm || '')}`}
                                className="p-1.5 border border-[#0C0C0C] bg-[#FAF6EE] hover:bg-[#d1fae5] rounded shadow-[1px_1px_0_#0C0C0C] cursor-pointer inline-flex"
                                title="Retry document generation for this existing case"
                                aria-label={`Retry documents for case ${r.folder}`}
                              >
                                <RefreshCw className="w-3.5 h-3.5 text-[#0D9970]" />
                              </Link>
                            {/* Workflow Stage Advancers */}
                            <button
                              type="button"
                              disabled={!['PENDING', 'IN REVIEW', 'IN_REVIEW', 'PENDING / IN REVIEW', 'PENDING IN REVIEW', 'PENDING_IN_REVIEW'].includes(String(r.status || '').toUpperCase())}
                              onClick={() => handleOpenStageTransition(r, 'APPROVED_OR_REJECTED')}
                              className="p-1.5 border border-[#0C0C0C] bg-[#FAF6EE] hover:bg-[#FFE066] rounded shadow-[1px_1px_0_#0C0C0C] cursor-pointer"
                              title="Advance: Approve or Reject"
                            >
                              <Check className="w-3.5 h-3.5 text-[#0D9970]" />
                            </button>

                            <button
                              type="button"
                              disabled={String(r.status || '').toUpperCase() !== 'APPROVED'}
                              onClick={() => handleOpenStageTransition(r, 'DISPATCHED')}
                              className="p-1.5 border border-[#0C0C0C] bg-[#FAF6EE] hover:bg-[#e0f2fe] rounded shadow-[1px_1px_0_#0C0C0C] cursor-pointer"
                              title="Advance: Mark Dispatched"
                            >
                              <Truck className="w-3.5 h-3.5 text-[#0284c7]" />
                            </button>

                            <button
                              type="button"
                              disabled={String(r.status || '').toUpperCase() !== 'DISPATCHED'}
                              onClick={() => handleOpenStageTransition(r, 'DELIVERED')}
                              className="p-1.5 border border-[#0C0C0C] bg-[#FAF6EE] hover:bg-[#EBF7F2] rounded shadow-[1px_1px_0_#0C0C0C] cursor-pointer"
                              title="Advance: Mark Delivered"
                            >
                              <PackageCheck className="w-3.5 h-3.5 text-[#15803d]" />
                            </button>

                            {/* Edit Case details */}
                            <button
                              type="button"
                              onClick={() => { setEditingRecord({ ...r }); setOriginalEditingRecord({ ...r }); }}
                              className="p-1.5 border border-[#0C0C0C] bg-[#FAF6EE] hover:bg-white rounded shadow-[1px_1px_0_#0C0C0C] cursor-pointer"
                              title="Edit Case Details"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#0C0C0C]" />
                            </button>

                            {/* Delete Case */}
                            <button
                              type="button"
                              onClick={() => handleDeleteRecord(r.id, r.folder)}
                              className="p-1.5 border border-[#0C0C0C] bg-[#FAF6EE] hover:bg-[#fee2e2] rounded shadow-[1px_1px_0_#0C0C0C] cursor-pointer"
                              title="Delete Case"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-[#dc2626]" />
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
          <div className="bg-[#E8DFC7] border-t-2 border-[#0C0C0C] p-3 flex items-center justify-between flex-wrap gap-2">
            <div className="font-['DM_Mono',monospace] text-[0.72rem] text-[#333]">
              Showing {filteredAndSortedRecords.length > 0 ? (currentPage - 1) * pageSize + 1 : 0} to{' '}
              {Math.min(currentPage * pageSize, filteredAndSortedRecords.length)} of {filteredAndSortedRecords.length} filtered cases
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                className="font-['DM_Mono',monospace] text-[0.7rem] font-bold px-2.5 py-1 border border-[#0C0C0C] bg-[#FAF6EE] hover:bg-white rounded disabled:opacity-40 cursor-pointer"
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
                className="font-['DM_Mono',monospace] text-[0.7rem] font-bold px-2.5 py-1 border border-[#0C0C0C] bg-[#FAF6EE] hover:bg-white rounded disabled:opacity-40 cursor-pointer"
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
          <div className="mb-3 flex flex-col items-end gap-2 bg-[#FAF6EE] border-[3px] border-[#0C0C0C] p-3 rounded-[6px] shadow-[6px_6px_0_#0C0C0C] min-w-[210px] animate-in fade-in slide-in-from-bottom-2">
            <div className="font-['DM_Mono',monospace] text-[0.68rem] font-bold tracking-[1px] uppercase text-[#666] pb-1 border-b border-[#ddd] w-full text-left">
              Quick Actions
            </div>

            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                setHelpModalOpen(true);
              }}
              className="flex items-center gap-2 w-full text-left font-['DM_Mono',monospace] text-[0.75rem] font-bold p-1.5 hover:bg-[#E8DFC7] rounded cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 text-[#0284c7]" />
              <span>Open Help &amp; Rules</span>
            </button>

            <Link href="/settings" onClick={() => setFabOpen(false)} className="flex items-center gap-2 w-full text-left font-['DM_Mono',monospace] text-[0.75rem] font-bold p-1.5 hover:bg-[#E8DFC7] rounded">
              <Settings className="w-4 h-4 text-[#666]" />
              <span>Workspace Settings</span>
            </Link>
          </div>
        )}

        <button
          type="button"
          onClick={() => setFabOpen(!fabOpen)}
          className="w-13 h-13 rounded-full bg-[#C94A00] text-white border-[3px] border-[#0C0C0C] flex items-center justify-center shadow-[4px_4px_0_#0C0C0C] hover:scale-105 active:scale-95 transition-all cursor-pointer font-bold"
          title="Quick CMS Actions (FAB)"
        >
          {fabOpen ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
        </button>
      </div>

      {/* =========================================================================
          DIALOG 1: APPROVED OR REJECTED MODAL
         ========================================================================= */}
      {approveRejectModal.open && (
        <div className="fixed inset-0 z-[1200] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[#FAF6EE] border-[3.5px] border-[#0C0C0C] shadow-[8px_8px_0_#0C0C0C] rounded-[6px] max-w-md w-full p-6 relative">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#0C0C0C] mb-4">
              <h3 className="font-['Bebas_Neue'] text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <Check className="w-5 h-5 text-[#0D9970]" />
                Stage Decision: Approved or Rejected?
              </h3>
              <button
                type="button"
                onClick={() => setApproveRejectModal({ open: false, decision: 'APPROVED', notes: '' })}
                className="p-1 border border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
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

            <p className="font-['Space_Grotesk'] text-[0.85rem] text-[#333] mb-4">
              Please specify whether this case ({approveRejectModal.record ? approveRejectModal.record.folder : `${selectedIds.length} selected cases`}) has been officially <strong>APPROVED</strong> or <strong>REJECTED</strong> by the IPO Examiner.
            </p>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <button
                type="button"
                onClick={() => setApproveRejectModal(prev => ({ ...prev, decision: 'APPROVED' }))}
                className={`py-3 px-4 border-[2.5px] border-[#0C0C0C] rounded-[4px] font-['DM_Mono',monospace] text-[0.85rem] font-bold cursor-pointer transition-all ${approveRejectModal.decision === 'APPROVED'
                    ? 'bg-[#0D9970] text-white shadow-[3px_3px_0_#0C0C0C]'
                    : 'bg-white text-[#0C0C0C]'
                  }`}
              >
                ✓ Approve Case
              </button>

              <button
                type="button"
                onClick={() => setApproveRejectModal(prev => ({ ...prev, decision: 'REJECTED' }))}
                className={`py-3 px-4 border-[2.5px] border-[#0C0C0C] rounded-[4px] font-['DM_Mono',monospace] text-[0.85rem] font-bold cursor-pointer transition-all ${approveRejectModal.decision === 'REJECTED'
                    ? 'bg-[#dc2626] text-white shadow-[3px_3px_0_#0C0C0C]'
                    : 'bg-white text-[#0C0C0C]'
                  }`}
              >
                ✕ Reject Case
              </button>
            </div>

            <div className="mb-4">
              <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">
                Official Examination Note / Reason:
              </label>
              <textarea
                rows={3}
                placeholder="E.g., Granted IPO Acknowledgment receipt / Objection under Section 14"
                value={approveRejectModal.notes}
                onChange={e => setApproveRejectModal(prev => ({ ...prev, notes: e.target.value }))}
                className="w-full p-2.5 border-2 border-[#0C0C0C] bg-white rounded text-[0.82rem] font-['Space_Grotesk'] uppercase"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t-2 border-[#0C0C0C]">
              <button
                type="button"
                onClick={() => setApproveRejectModal({ open: false, decision: 'APPROVED', notes: '' })}
                className="font-['DM_Mono',monospace] text-[0.75rem] py-2 px-4 border-2 border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveApproveReject}
                className="font-['DM_Mono',monospace] text-[0.75rem] font-bold py-2 px-5 border-2 border-[#0C0C0C] bg-[#C94A00] text-white rounded shadow-[2px_2px_0_#0C0C0C] cursor-pointer"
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
        <div className="fixed inset-0 z-[1200] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[#FAF6EE] border-[3.5px] border-[#0C0C0C] shadow-[8px_8px_0_#0C0C0C] rounded-[6px] max-w-md w-full p-6 relative">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#0C0C0C] mb-4">
              <h3 className="font-['Bebas_Neue'] text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <Truck className="w-5 h-5 text-[#0284c7]" />
                Dispatch Shipment Details
              </h3>
              <button
                type="button"
                onClick={() => setDispatchModal({ open: false, date: '', note: '', trackingId: '' })}
                className="p-1 border border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-3">
              <WorkflowStageProgress status={dispatchModal.record?.status || 'APPROVED'} targetStage="DISPATCHED" />
            </div>

            <div className="flex flex-col gap-3 font-['Space_Grotesk'] text-[0.85rem]">
              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">
                  Dispatched Date (ddd DD-MMM-YYYY) *
                </label>
                <input
                  type="text"
                  required
                  value={dispatchModal.date}
                  onChange={e => setDispatchModal(prev => ({ ...prev, date: e.target.value }))}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded font-bold"
                />
              </div>

              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">
                  Courier Tracking ID
                </label>
                <input
                  type="text"
                  placeholder="E.g., TCS-TRK-99120488 or LCS-881920"
                  value={dispatchModal.trackingId}
                  onChange={e => setDispatchModal(prev => ({ ...prev, trackingId: e.target.value.toUpperCase() }))}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase font-bold"
                />
              </div>

              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">
                  Dispatch Note / Shipping Manifest
                </label>
                <textarea
                  rows={2}
                  placeholder="E.g., Hardcopy TM-1 & TM-48 documents dispatched via Leopard Courier."
                  value={dispatchModal.note}
                  onChange={e => setDispatchModal(prev => ({ ...prev, note: e.target.value }))}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase text-[0.8rem]"
                />
              </div>

              {/* Courier Receipt & Proof of Sending Upload */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-['DM_Mono',monospace] text-[0.7rem] font-bold flex items-center gap-1.5 text-[#0C0C0C]">
                    <Receipt className="w-3.5 h-3.5 text-[#0284c7]" />
                    Proof of Sending (Optional)
                  </label>
                  {dispatchModal.dispatchedImage && (
                    <button
                      type="button"
                      onClick={() => setDispatchModal(prev => ({ ...prev, dispatchedImage: '', dispatchedDocName: '', dispatchedDocType: '' }))}
                      className="text-[0.65rem] text-[#dc2626] font-bold hover:underline cursor-pointer"
                    >
                      Remove Slip
                    </button>
                  )}
                </div>

                <div
                  onClick={() => dispatchDocInputRef.current?.click()}
                  className="border-2 border-dashed border-[#0C0C0C] p-3 text-center bg-[#E8DFC7] cursor-pointer hover:bg-[#dfd7bf] rounded transition-colors"
                >
                  {dispatchModal.dispatchedImage ? (
                    <div className="flex items-center justify-between gap-2.5 text-left bg-white p-2 border border-[#0C0C0C] rounded shadow-[2px_2px_0_#0C0C0C]">
                      <div className="flex items-center gap-2.5 overflow-hidden">
                        {dispatchModal.dispatchedDocType?.includes('pdf') || dispatchModal.dispatchedImage.startsWith('data:application/pdf') ? (
                          <div className="w-10 h-10 bg-[#fee2e2] border border-[#ef4444] rounded flex items-center justify-center shrink-0">
                            <FileText className="w-5 h-5 text-[#b91c1c]" />
                          </div>
                        ) : (
                          <div className="w-10 h-10 border border-[#0C0C0C] rounded overflow-hidden shrink-0 bg-[#FAF6EE]">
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
                          <p className="font-['DM_Mono',monospace] text-[0.72rem] font-bold truncate text-[#0C0C0C]">
                            {dispatchModal.dispatchedDocName || 'Courier_Booking_Receipt'}
                          </p>
                          <span className="font-['DM_Mono',monospace] text-[0.65rem] text-[#0D9970] font-bold flex items-center gap-1">
                            <Check className="w-3 h-3 text-[#0D9970]" />
                            Receipt attached (Click to change)
                          </span>
                        </div>
                      </div>
                      <span className="text-[0.68rem] font-['DM_Mono',monospace] px-2 py-1 bg-[#FAF6EE] border border-[#0C0C0C] rounded font-bold shrink-0">
                        Replace
                      </span>
                    </div>
                  ) : (
                    <div className="py-2">
                      <Upload className="w-5 h-5 mx-auto mb-1 text-[#0284c7]" />
                      <p className="font-['DM_Mono',monospace] text-[0.72rem] font-bold text-[#0C0C0C]">
                        Optionally upload a courier receipt, waybill, or slip
                      </p>
                      <p className="font-['Space_Grotesk'] text-[0.65rem] text-[#666] mt-0.5">
                        Accepts TCS, Leopard, Post booking receipts (Images or PDF documents up to 8 MB)
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t-2 border-[#0C0C0C] mt-4">
              <button
                type="button"
                onClick={() => setDispatchModal({ open: false, date: '', note: '', trackingId: '', dispatchedImage: '', dispatchedDocName: '', dispatchedDocType: '' })}
                className="font-['DM_Mono',monospace] text-[0.75rem] py-2 px-4 border-2 border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDispatch}
                disabled={!dispatchModal.date.trim() || !(dispatchModal.trackingId.trim() || dispatchModal.note.trim())}
                className="font-['DM_Mono',monospace] text-[0.75rem] font-bold py-2 px-5 border-2 border-[#0C0C0C] bg-[#0284c7] text-white rounded shadow-[2px_2px_0_#0C0C0C] cursor-pointer"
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
        <div className="fixed inset-0 z-[1200] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[#FAF6EE] border-[3.5px] border-[#0C0C0C] shadow-[8px_8px_0_#0C0C0C] rounded-[6px] max-w-md w-full p-6 relative">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#0C0C0C] mb-4">
              <h3 className="font-['Bebas_Neue'] text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <PackageCheck className="w-5 h-5 text-[#15803d]" />
                Delivery Confirmation &amp; Receipt
              </h3>
              <button
                type="button"
                onClick={() => setDeliveredModal({ open: false, date: '', receiverName: '', receiptImage: '' })}
                className="p-1 border border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-3">
              <WorkflowStageProgress status={deliveredModal.record?.status || 'DISPATCHED'} targetStage="DELIVERED" />
            </div>

            <div className="flex flex-col gap-3 font-['Space_Grotesk'] text-[0.85rem]">
              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">
                  Delivered Date (DD-MMM-YY) *
                </label>
                <input
                  type="text"
                  required
                  value={deliveredModal.date}
                  onChange={e => setDeliveredModal(prev => ({ ...prev, date: e.target.value }))}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded font-bold"
                />
              </div>

              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">
                  Name of Receiver *
                </label>
                <input
                  type="text"
                  required
                  placeholder="E.g., Abdul Razzaq (Manager)"
                  value={deliveredModal.receiverName}
                  onChange={e => setDeliveredModal(prev => ({ ...prev, receiverName: e.target.value.toUpperCase() }))}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase font-bold"
                />
              </div>

              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">
                  Upload Delivery Receipt Image
                </label>
                <div
                  onClick={() => receiptImgInputRef.current?.click()}
                  className="border-2 border-dashed border-[#0C0C0C] p-4 text-center bg-[#E8DFC7] cursor-pointer hover:bg-[#dfd7bf] rounded"
                >
                  {deliveredModal.receiptImage ? (
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-20 h-20 border border-[#0C0C0C] rounded overflow-hidden">
                        <Image
                          src={deliveredModal.receiptImage}
                          alt="Receipt Preview"
                          width={80}
                          height={80}
                          className="object-contain w-full h-full"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <span className="font-['DM_Mono',monospace] text-[0.65rem] text-[#0D9970] font-bold">
                        ✓ Receipt Image Uploaded (Click to replace)
                      </span>
                    </div>
                  ) : (
                    <div>
                      <Upload className="w-5 h-5 mx-auto mb-1 text-[#666]" />
                      <span className="font-['DM_Mono',monospace] text-[0.72rem] font-bold">
                        Click to select delivery receipt photo
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t-2 border-[#0C0C0C] mt-4">
              <button
                type="button"
                onClick={() => setDeliveredModal({ open: false, date: '', receiverName: '', receiptImage: '' })}
                className="font-['DM_Mono',monospace] text-[0.75rem] py-2 px-4 border-2 border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDelivered}
                disabled={!deliveredModal.date.trim() || !deliveredModal.receiverName.trim() || !deliveredModal.receiptImage}
                className="font-['DM_Mono',monospace] text-[0.75rem] font-bold py-2 px-5 border-2 border-[#0C0C0C] bg-[#15803d] text-white rounded shadow-[2px_2px_0_#0C0C0C] cursor-pointer"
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
        <div className="fixed inset-0 z-[1200] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[#FAF6EE] border-[3.5px] border-[#0C0C0C] shadow-[8px_8px_0_#0C0C0C] rounded-[6px] max-w-2xl w-full p-6 relative max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#0C0C0C] mb-4">
              <h3 className="font-['Bebas_Neue'] text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <Pencil className="w-4 h-4 text-[#C94A00]" />
                Edit Case ({editingRecord.folder})
              </h3>
              <button
                type="button"
                onClick={() => { setEditingRecord(null); setOriginalEditingRecord(null); }}
                className="p-1 border border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-4">
              <WorkflowStageProgress status={editingRecord.status} />
            </div>

            <form onSubmit={handleSaveRecord} className="flex flex-col gap-3 font-['Space_Grotesk'] text-[0.85rem]">
              <div className="grid gap-3 sm:grid-cols-3"><label>Category<input value={editingRecord.category || ''} onChange={event => setEditingRecord({ ...editingRecord, category: event.target.value })} className="mt-1 w-full rounded border-2 p-2" /></label><label>Serial number<input value={editingRecord.serialNo || ''} onChange={event => setEditingRecord({ ...editingRecord, serialNo: event.target.value })} className="mt-1 w-full rounded border-2 p-2" /></label><label>Client profile<select value={editingRecord.clientId || ''} onChange={event => { if (!event.target.value) { setEditingRecord({ ...editingRecord, clientId: null }); return; } const selected = savedClients.find(client => client.id === Number(event.target.value)); if (selected) setEditingRecord({ ...editingRecord, clientId: selected.id, clientCode: selected.client_code }); }} className="mt-1 w-full rounded border-2 p-2"><option value="">Unassigned / legacy</option>{savedClients.map(client => <option key={client.id} value={client.id}>{client.client_code} · {client.client_name}</option>)}</select></label></div>
              <div className="rounded border p-3">
                <p className="mb-2 text-sm font-bold">Case Drive destination</p>
                <DriveFolderPicker recordId={editingRecord.id} onError={setErrorMsg} onSaved={() => { setBulkNotice('Case destination saved. Future generation will use this folder.'); }} />
                {editingRecord.generatedDriveFolderId && (
                  <a href={`https://drive.google.com/drive/folders/${encodeURIComponent(editingRecord.generatedDriveFolderId)}`} target="_blank" rel="noopener noreferrer" className="mt-2 block text-xs font-bold underline">
                    Open last generated folder
                  </a>
                )}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Case Series</label>
                  <input type="text" list="brandex-edit-series" required maxLength={8} value={editingRecord.selectionMenu || 'A'}
                    onChange={e => setEditingRecord({ ...editingRecord, selectionMenu: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase font-bold" />
                  <datalist id="brandex-edit-series"><option value="A" /><option value="X" /><option value="N" /><option value="B" /></datalist>
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Client Code</label>
                  <input type="text" required maxLength={3} value={editingRecord.clientCode || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, clientCode: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded font-bold" />
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Case No</label>
                  <input type="text" required maxLength={3} value={editingRecord.caseNo || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, caseNo: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded font-bold" />
                </div>
              </div>
              <div className="text-xs font-['DM_Mono',monospace] text-[#C94A00]">
                Reference: {formatCaseReference(editingRecord.selectionMenu || 'A', editingRecord.clientCode || '', editingRecord.caseNo || '') || '—'}
              </div>
              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Case Name *</label>
                <input
                  type="text"
                  required
                  value={editingRecord.folder || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, folder: e.target.value.toUpperCase() })}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Class (1–45)</label>
                  <input
                    type="text"
                    value={editingRecord.classNo || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, classNo: e.target.value.replace(/\D/g, '') })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded font-bold"
                  />
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">TM Number</label>
                  <input
                    type="text"
                    value={editingRecord.tm || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, tm: e.target.value.toUpperCase() })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded font-bold uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Law Firm Name *</label>
                <input
                  type="text"
                  value={editingRecord.lawFirm || editingRecord.conName || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, lawFirm: e.target.value.toUpperCase(), conName: e.target.value.toUpperCase() })}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase font-bold"
                />
              </div>

              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Legal Case Stage</label>
                <select value={editingRecord.filingProcess || 'PENDING'}
                  onChange={e => setEditingRecord({ ...editingRecord, filingProcess: e.target.value })}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded font-bold">
                  {!CASE_STAGE_OPTIONS.includes(editingRecord.filingProcess || '') && editingRecord.filingProcess && <option value={editingRecord.filingProcess}>{editingRecord.filingProcess} (Legacy)</option>}
                  {CASE_STAGE_OPTIONS.map(stage => <option key={stage} value={stage}>{stage}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Applicant Name</label>
                <input
                  type="text"
                  value={editingRecord.appName || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, appName: e.target.value.toUpperCase() })}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Father / Representative Name</label>
                  <input type="text" value={editingRecord.fatherName || ''} onChange={e => setEditingRecord({ ...editingRecord, fatherName: e.target.value.toUpperCase() })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase" />
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">CNIC</label>
                  <input type="text" maxLength={15} placeholder="35201-1234567-1" value={editingRecord.cnic || ''} onChange={e => setEditingRecord({ ...editingRecord, cnic: e.target.value })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded font-bold" />
                </div>
              </div>
              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Applicant Address</label>
                <textarea rows={2} value={editingRecord.address || ''} onChange={e => setEditingRecord({ ...editingRecord, address: e.target.value })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">E-Stamp Issue Date</label>
                  <input type="date" value={toDateInputValue(editingRecord.date || editingRecord.issueDate)} onChange={e => setEditingRecord({ ...editingRecord, date: e.target.value, issueDate: e.target.value })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded" />
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">E-Stamp Expiry Date</label>
                  <input type="date" value={toDateInputValue(editingRecord.expiryDate || '')} onChange={e => setEditingRecord({ ...editingRecord, expiryDate: e.target.value })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded" />
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Using Since</label>
                  <input type="text" value={editingRecord.year || ''} onChange={e => setEditingRecord({ ...editingRecord, year: e.target.value.replace(/[^0-9]/g, '').slice(0, 4) })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded" />
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Application Type</label>
                  <input type="text" value={editingRecord.appType || ''} onChange={e => setEditingRecord({ ...editingRecord, appType: e.target.value })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded" />
                </div>
              </div>
              <div>
                <label htmlFor="edit-filing-date" className="block text-xs font-bold mb-1">Application Filing Date</label>
                <input id="edit-filing-date" type="date" value={editingRecord.filingDate || ''} onChange={event => setEditingRecord({ ...editingRecord, filingDate: event.target.value })} className="mb-3 w-full p-2 border-2 border-[#0C0C0C] bg-white rounded" />
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Class Description</label>
                <textarea rows={2} value={editingRecord.classDesc || ''} onChange={e => setEditingRecord({ ...editingRecord, classDesc: e.target.value })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Consultant / Law Firm Address</label>
                  <textarea rows={2} value={editingRecord.conAddr || ''} onChange={e => setEditingRecord({ ...editingRecord, conAddr: e.target.value })} className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded" />
                </div>
                <div className="rounded border-2 border-[#0C0C0C] bg-white p-2">
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-2">Applicant / Mark Image</label>
                  {editingRecord.img ? <div className="mb-2 flex items-center gap-2"><CaseLogo id={editingRecord.id} value={editingRecord.img} name={editingRecord.folder} size={56} /><button type="button" onClick={() => setEditingRecord({ ...editingRecord, img: '' })} className="text-xs font-bold text-red-700 underline">Remove image</button></div> : <p className="mb-2 text-xs text-[#666]">No image attached.</p>}
                  <input type="file" accept="image/*" className="block w-full text-xs" onChange={e => { const file=e.target.files?.[0]; if(!file)return; if(!file.type.startsWith('image/') || file.size>MAX_INLINE_ASSET_BYTES){setErrorMsg('Applicant image must be an image no larger than 8 MB.');e.target.value='';return;} const reader=new FileReader(); reader.onload=ev=>setEditingRecord(prev=>prev?({...prev,img:ev.target?.result as string}):null); reader.readAsDataURL(file); e.target.value=''; }} />
                </div>
              </div>

              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Trading As / Business</label>
                <input
                  type="text"
                  value={editingRecord.appTrade || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, appTrade: e.target.value.toUpperCase() })}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Dispatched Date</label>
                  <input
                    type="date"
                    value={toDateInputValue(editingRecord.dispatchedDate)}
                    onChange={e => setEditingRecord({ ...editingRecord, dispatchedDate: e.target.value })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded"
                  />
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Tracking ID</label>
                  <input
                    type="text"
                    value={editingRecord.trackingId || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, trackingId: e.target.value.toUpperCase() })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase font-bold"
                  />
                </div>
              </div>

              {/* Dispatch Proof of Sending / Receipt in Edit Modal */}
              <div className="p-2.5 bg-[#FAF6EE] border-2 border-[#0C0C0C] rounded">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-['DM_Mono',monospace] text-[0.7rem] font-bold flex items-center gap-1.5 text-[#0284c7]">
                    <Receipt className="w-3.5 h-3.5" />
                    Dispatch Proof of Sending:
                  </span>
                  {editingRecord.dispatchedImage && (
                    <button
                      type="button"
                      onClick={() => setEditingRecord({ ...editingRecord, dispatchDocumentId: null, dispatchedImage: '', dispatchedDocName: '', dispatchedDocType: '' })}
                      className="text-[0.65rem] text-[#dc2626] font-bold hover:underline cursor-pointer"
                    >
                      Clear current proof
                    </button>
                  )}
                </div>
                {editingRecord.dispatchedImage ? (
                  <div className="flex items-center justify-between gap-2 bg-white p-2 border border-[#0C0C0C] rounded shadow-[1px_1px_0_#0C0C0C]">
                    <div className="flex items-center gap-2 overflow-hidden">
                      {editingRecord.dispatchedDocType?.includes('pdf') || editingRecord.dispatchedImage.startsWith('data:application/pdf') ? (
                        <FileText className="w-4 h-4 text-[#b91c1c] shrink-0" />
                      ) : (
                        <div className="w-6 h-6 border border-[#0C0C0C] rounded overflow-hidden shrink-0">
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
                      className="font-['DM_Mono',monospace] text-[0.68rem] font-bold px-2 py-0.5 bg-[#e0f2fe] text-[#0369a1] border border-[#0284c7] rounded hover:bg-[#bae6fd] cursor-pointer flex items-center gap-1 shrink-0"
                    >
                      <Eye className="w-3 h-3" />
                      View
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-1.5 py-2 px-3 border border-dashed border-[#0C0C0C] bg-white rounded cursor-pointer hover:bg-[#F0E8D0] font-['DM_Mono',monospace] text-[0.7rem] font-bold text-[#555]">
                    <Upload className="w-3.5 h-3.5 text-[#0284c7]" />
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Delivered Date</label>
                  <input
                    type="date"
                    value={toDateInputValue(editingRecord.deliveredDate)}
                    onChange={e => setEditingRecord({ ...editingRecord, deliveredDate: e.target.value })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded"
                  />
                </div>
                <div>
                  <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Receiver Name</label>
                  <input
                    type="text"
                    value={editingRecord.receiverName || ''}
                    onChange={e => setEditingRecord({ ...editingRecord, receiverName: e.target.value.toUpperCase() })}
                    className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded uppercase"
                  />
                </div>
              </div>

              <div className="rounded border-2 border-[#0C0C0C] bg-white p-3">
                <div className="mb-2 flex items-center gap-2 font-['DM_Mono',monospace] text-[0.7rem] font-bold"><Paperclip className="h-4 w-4" /> LINKED CASE ATTACHMENTS</div>
                {loadingEditingDocuments ? <p className="text-xs text-[#666]">Loading attachments…</p> : editingDocuments.length ? (
                  <ul className="mb-3 space-y-2">{editingDocuments.map(document => <li key={document.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="min-w-0 truncate">{document.file_name}</span><span className="flex items-center gap-2"><a href={safeAssetHref(document.file_url) || undefined} target="_blank" rel="noopener noreferrer" className="font-bold text-[#C94A00] underline">Open</a><button type="button" disabled={savingRecord || editingRecord.dispatchDocumentId === document.id} onClick={() => void handleSelectDispatchProof(document)} className="rounded border px-2 py-1 disabled:opacity-50">{editingRecord.dispatchDocumentId === document.id ? 'Current dispatch proof' : 'Use as dispatch proof'}</button></span></li>)}</ul>
                ) : <p className="mb-3 text-xs text-[#666]">No linked attachments recorded.</p>}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_2fr_auto]">
                  <input value={newDocumentName} onChange={e=>setNewDocumentName(e.target.value)} placeholder="Attachment name" className="min-w-0 rounded border-2 border-[#0C0C0C] p-2 text-xs" />
                  <input value={newDocumentUrl} onChange={e=>setNewDocumentUrl(e.target.value)} placeholder="https://drive.google.com/…" className="min-w-0 rounded border-2 border-[#0C0C0C] p-2 text-xs" />
                  <button type="button" onClick={handleAddDocumentReference} className="rounded border-2 border-[#0C0C0C] bg-[#E8DFC7] px-3 py-2 text-xs font-bold">Add link</button>
                </div>
                <p className="mt-1 text-[0.65rem] text-[#666]">Adds a secure link only; existing files and links are never deleted or moved.</p>
              </div>
              <div className="rounded border-2 border-[#0C0C0C] bg-white p-3">
                <div className="mb-2 font-['DM_Mono',monospace] text-[0.7rem] font-bold">DELIVERY RECEIPT</div>
                {editingRecord.receiptImage ? <div className="flex items-center gap-2"><button type="button" onClick={()=>setProofModal({open:true,title:`Delivery Receipt - ${editingRecord.folder}`,url:editingRecord.receiptImage!,docName:`Delivery_Receipt_${editingRecord.folder}`,docType:'image/jpeg'})} className="rounded border border-[#0C0C0C] bg-[#dcfce7] px-2 py-1 text-xs font-bold">View receipt</button><button type="button" onClick={()=>setEditingRecord({...editingRecord,receiptImage:''})} className="text-xs font-bold text-red-700 underline">Remove</button></div> : <p className="mb-2 text-xs text-[#666]">No delivery receipt attached.</p>}
                <input type="file" accept="image/*" className="mt-2 block w-full text-xs" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith('image/')||file.size>MAX_INLINE_ASSET_BYTES){setErrorMsg('Delivery receipt must be an image no larger than 8 MB.');e.target.value='';return;}const reader=new FileReader();reader.onload=ev=>setEditingRecord(prev=>prev?({...prev,receiptImage:ev.target?.result as string}):null);reader.readAsDataURL(file);e.target.value='';}} />
              </div>
              <div>
                <label className="block font-['DM_Mono',monospace] text-[0.7rem] font-bold mb-1">Internal Notes</label>
                <textarea
                  rows={2}
                  value={editingRecord.notes || ''}
                  onChange={e => setEditingRecord({ ...editingRecord, notes: e.target.value })}
                  className="w-full p-2 border-2 border-[#0C0C0C] bg-white rounded text-[0.8rem]"
                />
              </div>

              <section className="rounded border-2 border-[#0C0C0C] bg-white p-3" aria-labelledby="workflow-history-heading">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h4 id="workflow-history-heading" className="font-['DM_Mono',monospace] text-[0.7rem] font-bold">WORKFLOW HISTORY</h4>
                  <span className="text-[0.65rem] text-[#666]">{workflowHistory.length} {workflowHistory.length === 1 ? 'entry' : 'entries'}</span>
                </div>
                {loadingWorkflowHistory ? <p role="status" className="text-xs text-[#666]">Loading workflow history…</p> : workflowHistoryError ? <p role="alert" className="text-xs font-semibold text-red-700">{workflowHistoryError}</p> : workflowHistory.length ? (
                  <ol className="max-h-48 space-y-2 overflow-y-auto">
                    {workflowHistory.map(entry => {
                      const timestamp = Date.parse(entry.created_at);
                      return <li key={entry.id} className="rounded border border-[#D6CDBA] bg-[#FAF6EE] p-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-xs">{String(entry.action || 'WORKFLOW UPDATE').replace(/[_-]+/g, ' ')}</strong>
                          <time dateTime={entry.created_at} className="text-[0.65rem] text-[#666]">{Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : entry.created_at}</time>
                        </div>
                        <p className="mt-1 whitespace-pre-wrap text-xs text-[#444]">{entry.notes || 'No note recorded.'}</p>
                      </li>;
                    })}
                  </ol>
                ) : <p className="text-xs text-[#666]">No workflow history recorded for this case yet.</p>}
              </section>

              <div className="flex justify-end gap-2 pt-3 border-t-2 border-[#0C0C0C] mt-2">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="font-['DM_Mono',monospace] text-[0.75rem] py-2 px-4 border-2 border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRecord}
                  className="font-['DM_Mono',monospace] text-[0.75rem] font-bold py-2 px-5 border-2 border-[#0C0C0C] bg-[#C94A00] text-white rounded shadow-[2px_2px_0_#0C0C0C] cursor-pointer"
                >
                  {savingRecord ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          DIALOG 5: HELP & WORKFLOW RULES MODAL
         ========================================================================= */}
      {helpModalOpen && (
        <div className="fixed inset-0 z-[1200] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[#FAF6EE] border-[3.5px] border-[#0C0C0C] shadow-[8px_8px_0_#0C0C0C] rounded-[6px] max-w-lg w-full p-6 relative">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#0C0C0C] mb-4">
              <h3 className="font-['Bebas_Neue'] text-[1.4rem] tracking-[1px] flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-[#0284c7]" />
                CMS Workflow Rules &amp; Guide
              </h3>
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="p-1 border border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 font-['Space_Grotesk'] text-[0.85rem] text-[#333]">
              <div className="p-3 bg-[#FFE066]/30 border-2 border-[#0C0C0C] rounded">
                <div className="font-['DM_Mono',monospace] text-[0.72rem] font-bold text-[#0C0C0C] mb-1">
                  1. WORKFLOW SEQUENCE
                </div>
                <div>Pending / In Review → Approved / Rejected → Dispatched → Delivered</div>
              </div>

              <div className="p-3 bg-[#EBF7F2] border-2 border-[#0C0C0C] rounded">
                <div className="font-['DM_Mono',monospace] text-[0.72rem] font-bold text-[#0D9970] mb-1">
                  2. CSV IMPORT &amp; EXPORT
                </div>
                <div>You can download all cases at any time as CSV or import cases directly with zero network latency.</div>
              </div>

              <div className="p-3 bg-white border-2 border-[#0C0C0C] rounded">
                <div className="font-['DM_Mono',monospace] text-[0.72rem] font-bold text-[#C94A00] mb-1">
                  3. BULK REASSIGNMENT
                </div>
                <div>Select any number of rows with checkboxes to bulk update their status or reassign them to an existing saved client.</div>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t-2 border-[#0C0C0C] mt-4">
              <button
                type="button"
                onClick={() => setHelpModalOpen(false)}
                className="font-['DM_Mono',monospace] text-[0.75rem] font-bold py-2 px-5 border-2 border-[#0C0C0C] bg-[#0C0C0C] text-[#FAF6EE] rounded cursor-pointer"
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
        <div className="fixed inset-0 z-[1300] bg-black/75 flex items-center justify-center p-3 sm:p-5 backdrop-blur-[2px]">
          <div className="bg-[#FAF6EE] border-[3.5px] border-[#0C0C0C] shadow-[8px_8px_0_#0C0C0C] rounded-[6px] max-w-2xl w-full max-h-[92vh] flex flex-col relative overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b-2 border-[#0C0C0C] bg-[#FAF6EE]">
              <div className="flex items-center gap-2 overflow-hidden">
                <Receipt className="w-5 h-5 text-[#0284c7] shrink-0" />
                <h3 className="font-['Bebas_Neue'] text-[1.4rem] tracking-[1px] truncate">
                  {proofModal.title || 'Proof of Sending / Receipt'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setProofModal({ open: false, title: '', url: '' })}
                className="p-1 border-2 border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 flex-1 overflow-y-auto bg-[#F0E8D0] flex flex-col items-center justify-center min-h-[300px]">
              {proofModal.url.startsWith('data:application/pdf') || proofModal.docType?.includes('pdf') || proofModal.docName?.toLowerCase().endsWith('.pdf') ? (
                <div className="w-full h-[500px] flex flex-col bg-white border-2 border-[#0C0C0C] rounded overflow-hidden">
                  <div className="p-2 bg-[#E8DFC7] border-b border-[#0C0C0C] flex items-center justify-between text-xs font-['DM_Mono',monospace]">
                    <span className="font-bold truncate flex items-center gap-1.5 text-[#b91c1c]">
                      <FileText className="w-4 h-4" />
                      {proofModal.docName || 'Dispatch_Document.pdf'}
                    </span>
                    <span className="text-[#666]">PDF Document</span>
                  </div>
                  <iframe
                    src={safeAssetHref(proofModal.url) || undefined}
                    className="w-full flex-1 border-none"
                    title="Proof PDF Viewer"
                  />
                </div>
              ) : (
                <div className="relative max-h-[550px] w-full flex items-center justify-center p-2 bg-white border-2 border-[#0C0C0C] rounded shadow-[3px_3px_0_#0C0C0C]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={safeAssetHref(proofModal.url) || undefined}
                    alt={proofModal.title}
                    className="max-h-[500px] max-w-full object-contain rounded"
                  />
                </div>
              )}
            </div>

            <div className="p-3.5 bg-[#FAF6EE] border-t-2 border-[#0C0C0C] flex items-center justify-between gap-3">
              <span className="font-['DM_Mono',monospace] text-[0.7rem] text-[#666] truncate max-w-[280px]">
                {proofModal.docName || 'Receipt_Verification_Proof'}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={safeAssetHref(proofModal.url) || undefined}
                  download={proofModal.docName || 'Brandex_Dispatch_Proof'}
                  className="font-['DM_Mono',monospace] text-[0.72rem] font-bold py-2 px-4 border-2 border-[#0C0C0C] bg-[#0284c7] text-white rounded shadow-[2px_2px_0_#0C0C0C] flex items-center gap-1.5 hover:bg-[#0369a1] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download File
                </a>
                <button
                  type="button"
                  onClick={() => setProofModal({ open: false, title: '', url: '' })}
                  className="font-['DM_Mono',monospace] text-[0.72rem] py-2 px-4 border-2 border-[#0C0C0C] bg-[#E8DFC7] hover:bg-white rounded cursor-pointer"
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
        {errorMsg && <div role="alert" className="flex items-start justify-between gap-3 rounded border-2 border-[#991B1B] bg-[#FEE2E2] p-3 text-sm font-semibold text-[#991B1B] shadow-[4px_4px_0_#0C0C0C]"><span className="min-w-0 break-words">{errorMsg}</span><button type="button" aria-label="Dismiss error" onClick={() => setErrorMsg('')} className="shrink-0 rounded border border-[#991B1B] p-1"><X className="h-4 w-4" /></button></div>}
        {bulkNotice && (
          <div role="status" className="flex items-center justify-between gap-3 rounded border-2 border-[#0D9970] bg-[#EBF7F2] p-3 text-sm font-semibold text-[#08734F] shadow-[4px_4px_0_#0C0C0C]">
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
            <button type="button" aria-label="Dismiss message" onClick={() => { setBulkNotice(null); setBulkNoticeTone(null); }} className="shrink-0 rounded border border-[#0D9970] p-1">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>}
    </div>
  );
}

