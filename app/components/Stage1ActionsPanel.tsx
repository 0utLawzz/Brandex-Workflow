'use client';

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileText,
  Pencil,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { safeAssetHref } from '@/lib/asset-url';
import { PROOF_MAX_BYTES, validProofFile } from '@/lib/proof-policy';
import {
  deriveStageStatusSummary,
  type AcknowledgmentProofRecord,
  type ExaminationNotice,
  type ExaminationReply,
} from '@/lib/doc-studio/stage1-model';
import type { TmDocData, TmDocumentType } from '@/lib/doc-studio/types';

interface Stage1ActionsPanelProps {
  selectedCaseId: string;
  docData: TmDocData;
  docType: TmDocumentType;
  preExportWarnings: string[];
  savingMeta: boolean;
  onSelectDocType: (next: TmDocumentType) => void;
  onMarkPacketPrepared: () => Promise<void>;
  onSaveExaminationNotice: (notice: ExaminationNotice) => Promise<void>;
  onSaveExaminationReply: (reply: ExaminationReply) => Promise<void>;
  onUploadAcknowledgmentProof: (
    file: File,
    label: string,
    metadataNote: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateProofMetadata: (
    index: number,
    label: string,
    metadataNote: string
  ) => Promise<void>;
  onConfirmTmNumber: (index: number, officialTmNo: string) => Promise<void>;
}

export default function Stage1ActionsPanel({
  selectedCaseId,
  docData,
  docType,
  preExportWarnings,
  savingMeta,
  onSelectDocType,
  onMarkPacketPrepared,
  onSaveExaminationNotice,
  onSaveExaminationReply,
  onUploadAcknowledgmentProof,
  onUpdateProofMetadata,
  onConfirmTmNumber,
}: Stage1ActionsPanelProps) {
  const hasSavedCase = Boolean(selectedCaseId && docData.recordId);
  const summary = deriveStageStatusSummary({
    workflowStatus: docData.workflowStatus,
    filingProcess: docData.filingProcess,
    packetPreparedAt: docData.packetPreparedAt,
    examinationNotice: docData.examinationNotice,
    examinationReply: docData.examinationReply,
    acknowledgmentProofs: docData.acknowledgmentProofs,
  });

  const [showWarnings, setShowWarnings] = useState(false);
  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [showReplyForm, setShowReplyForm] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [editingProofIdx, setEditingProofIdx] = useState<number | null>(null);
  const [confirmingProofIdx, setConfirmingProofIdx] = useState<number | null>(null);

  const [noticeDraft, setNoticeDraft] = useState<ExaminationNotice>({
    noticeRef: '',
    noticeDate: '',
    dueDate: '',
    summary: '',
    sourceUrl: '',
  });
  const [replyDraft, setReplyDraft] = useState<ExaminationReply>({
    replyRef: '',
    status: 'prepared',
    summary: '',
    documentUrl: '',
  });

  const proofFileRef = useRef<HTMLInputElement>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofLabel, setProofLabel] = useState('IPO Acknowledgment Proof');
  const [proofMetaNote, setProofMetaNote] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);

  const [editLabel, setEditLabel] = useState('');
  const [editNote, setEditNote] = useState('');
  const [tmInput, setTmInput] = useState('');
  const [tmVerifiedCheck, setTmVerifiedCheck] = useState(false);

  const proofs: AcknowledgmentProofRecord[] = Array.isArray(docData.acknowledgmentProofs)
    ? docData.acknowledgmentProofs
    : [];

  const handleOpenNoticeEditor = () => {
    setNoticeDraft({
      noticeRef: docData.examinationNotice?.noticeRef || '',
      noticeDate: docData.examinationNotice?.noticeDate || '',
      dueDate: docData.examinationNotice?.dueDate || '',
      summary: docData.examinationNotice?.summary || '',
      sourceUrl: docData.examinationNotice?.sourceUrl || '',
    });
    setShowNoticeForm(prev => !prev);
  };

  const handleOpenReplyEditor = () => {
    setReplyDraft({
      replyRef: docData.examinationReply?.replyRef || '',
      status: docData.examinationReply?.status || 'prepared',
      summary: docData.examinationReply?.summary || '',
      documentUrl: docData.examinationReply?.documentUrl || '',
    });
    setShowReplyForm(prev => !prev);
  };

  const handleSubmitProof = async () => {
    setUploadError('');
    if (!proofFile) {
      setUploadError('Select a PDF, PNG, or JPEG acknowledgment proof file first.');
      return;
    }
    if (!validProofFile(proofFile, false)) {
      setUploadError(`Proof must be PDF, PNG, or JPEG up to ${Math.round(PROOF_MAX_BYTES / (1024 * 1024))} MB.`);
      return;
    }
    setUploadingProof(true);
    try {
      const res = await onUploadAcknowledgmentProof(proofFile, proofLabel.trim(), proofMetaNote.trim());
      if (!res.ok) {
        setUploadError(res.error || 'Upload failed. Nothing was marked as saved.');
        return;
      }
      setProofFile(null);
      setProofLabel('IPO Acknowledgment Proof');
      setProofMetaNote('');
      if (proofFileRef.current) proofFileRef.current.value = '';
      setShowUploadForm(false);
    } finally {
      setUploadingProof(false);
    }
  };

  return (
    <section className="bx-card p-4" aria-label="Stage-aware case actions">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--black)] pb-2">
        <h2 className="bx-display text-xl tracking-[0.8px]">Stage-Aware Actions</h2>
        <span className="font-['DM_Mono',monospace] text-[10px] font-bold uppercase text-[var(--muted)]">
          {hasSavedCase ? `Case #${docData.recordId}` : 'Draft Mode'}
        </span>
      </div>

      {/* Independent status separation — never conflates draft/prepared, uploaded, workflow, and official IPO filing */}
      <div className="mb-3 grid grid-cols-2 gap-1.5 font-['DM_Mono',monospace] text-[10px]">
        <div className="rounded-[4px] border border-[var(--black)] bg-[var(--panel)] p-1.5">
          <div className="text-[9px] uppercase text-[var(--muted)]">Workflow</div>
          <div className="truncate font-bold text-[var(--black)]">{summary.workflowLabel}</div>
        </div>
        <div className="rounded-[4px] border border-[var(--black)] bg-[var(--panel)] p-1.5">
          <div className="text-[9px] uppercase text-[var(--muted)]">IPO Filing Stage</div>
          <div className="truncate font-bold text-[var(--black)]">{summary.filedLabel}</div>
        </div>
        <div className="rounded-[4px] border border-[var(--black)] bg-[var(--panel)] p-1.5">
          <div className="text-[9px] uppercase text-[var(--muted)]">Prepared</div>
          <div className={`truncate font-bold ${summary.preparedLabel === 'PACKET PREPARED' ? 'text-[var(--teal)]' : 'text-[var(--muted)]'}`}>
            {summary.preparedLabel}
          </div>
        </div>
        <div className="rounded-[4px] border border-[var(--black)] bg-[var(--panel)] p-1.5">
          <div className="text-[9px] uppercase text-[var(--muted)]">Proof Upload</div>
          <div
            className={`truncate font-bold ${
              summary.uploadedLabel === 'VERIFIED'
                ? 'text-[var(--teal)]'
                : summary.uploadedLabel === 'UPLOADED (UNVERIFIED)'
                ? 'text-[#b45309]'
                : 'text-[var(--muted)]'
            }`}
          >
            {summary.uploadedLabel}
          </div>
        </div>
      </div>

      <p className="mb-3 font-['DM_Mono',monospace] text-[10px] leading-snug text-[var(--muted)]">
        Actions prepare documents or save proofs only — they never change the official IPO filing stage automatically.
      </p>

      {/* Action 1: Stage 1 Filing -> Prepare Packet */}
      <div className="mb-2.5 rounded-[4px] border border-[var(--black)] bg-[var(--bg-alt)] p-2.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-['DM_Mono',monospace] text-[11px] font-bold uppercase">
            Stage 1 Filing · Office Packet
          </span>
          {preExportWarnings.length > 0 && (
            <button
              type="button"
              onClick={() => setShowWarnings(w => !w)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[#b45309] bg-[#fef3c7] px-1.5 py-0.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[#92400e]"
            >
              <AlertTriangle className="h-3 w-3" />
              {preExportWarnings.length} {preExportWarnings.length === 1 ? 'Check' : 'Checks'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSelectDocType('packet');
              setShowWarnings(true);
            }}
            className={`bx-btn px-2.5 py-1.5 text-[11px] whitespace-nowrap shrink-0 ${
              docType === 'packet' ? 'bx-btn-primary' : 'bx-btn-panel'
            }`}
          >
            <FileText className="h-3 w-3" />
            Prepare 3-Page Packet
          </button>
          <button
            type="button"
            onClick={() => onSelectDocType('tm1')}
            className={`bx-btn px-2 py-1.5 text-[11px] whitespace-nowrap shrink-0 ${
              docType === 'tm1' ? 'bx-btn-dark' : 'bx-btn-panel'
            }`}
          >
            TM-1 Only
          </button>
          <button
            type="button"
            onClick={() => onSelectDocType('tm48')}
            className={`bx-btn px-2 py-1.5 text-[11px] whitespace-nowrap shrink-0 ${
              docType === 'tm48' ? 'bx-btn-dark' : 'bx-btn-panel'
            }`}
          >
            TM-48 Only
          </button>
          {hasSavedCase && (
            <button
              type="button"
              disabled={savingMeta}
              onClick={() => void onMarkPacketPrepared()}
              className="bx-btn bx-btn-teal px-2.5 py-1.5 text-[11px] whitespace-nowrap shrink-0"
            >
              <FileCheck2 className="h-3 w-3" />
              {docData.packetPreparedAt ? 'Update Prepared Stamp' : 'Mark Prepared'}
            </button>
          )}
        </div>

        {docData.packetPreparedAt && (
          <p className="mt-1.5 font-['DM_Mono',monospace] text-[10px] text-[var(--teal)]">
            Last marked prepared: {new Date(docData.packetPreparedAt).toLocaleString()} (Filing stage unchanged: {summary.filedLabel}).
          </p>
        )}

        {showWarnings && preExportWarnings.length > 0 && (
          <div className="mt-2 space-y-1 rounded-[4px] border border-[#b45309] bg-[#fffbeb] p-2 text-[11px] text-[#78350f]">
            <div className="flex items-center justify-between font-bold">
              <span>Pre-export checks (draft export still allowed):</span>
              <button type="button" onClick={() => setShowWarnings(false)} className="cursor-pointer p-0.5" aria-label="Close checks">
                <X className="h-3 w-3" />
              </button>
            </div>
            <ul className="list-disc space-y-1 pl-4">
              {preExportWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Action 2: Examination -> Prepare Reply (shown when notice recorded, plus record toggle) */}
      <div className="mb-2.5 rounded-[4px] border border-[var(--black)] bg-[var(--bg-alt)] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="font-['DM_Mono',monospace] text-[11px] font-bold uppercase">
            Examination · Reply
          </span>
          <div className="flex flex-wrap gap-1.5">
            {hasSavedCase && (
              <button
                type="button"
                onClick={handleOpenNoticeEditor}
                className="bx-btn bx-btn-panel px-2 py-1 text-[10px] whitespace-nowrap shrink-0"
              >
                {summary.hasExaminationNotice ? 'Edit Notice' : 'Record Notice'}
              </button>
            )}
            {summary.hasExaminationNotice && (
              <button
                type="button"
                onClick={handleOpenReplyEditor}
                className="bx-btn bx-btn-dark px-2.5 py-1 text-[10px] whitespace-nowrap shrink-0"
              >
                {summary.hasPreparedReply ? 'View / Update Reply' : 'Prepare Reply'}
              </button>
            )}
          </div>
        </div>

        {summary.hasExaminationNotice ? (
          <div className="mt-1.5 font-['DM_Mono',monospace] text-[10px] text-[var(--black)]">
            <div>
              Notice: <strong>{docData.examinationNotice?.noticeRef || 'UNNUMBERED'}</strong>
              {docData.examinationNotice?.dueDate ? ` · Due: ${docData.examinationNotice.dueDate}` : ''}
            </div>
            {docData.examinationNotice?.summary && (
              <div className="mt-0.5 text-[var(--muted)]">{docData.examinationNotice.summary}</div>
            )}
            {summary.hasPreparedReply && (
              <div className="mt-1 text-[var(--teal)]">
                Reply linked ({docData.examinationReply?.replyRef || 'Draft'})
                {docData.examinationReply?.documentUrl && safeAssetHref(docData.examinationReply.documentUrl) && (
                  <>
                    {' · '}
                    <a
                      href={safeAssetHref(docData.examinationReply.documentUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      Open Reply
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="mt-1 font-['DM_Mono',monospace] text-[10px] text-[var(--muted)]">
            No examination notice recorded for this case. &ldquo;Prepare reply&rdquo; appears once a notice is saved.
          </p>
        )}

        {showNoticeForm && hasSavedCase && (
          <div className="mt-2 space-y-2 rounded-[4px] border border-[var(--black)] bg-[var(--panel)] p-2.5 text-xs">
            <div className="grid grid-cols-2 gap-1.5">
              <input
                value={noticeDraft.noticeRef || ''}
                onChange={e => setNoticeDraft(d => ({ ...d, noticeRef: e.target.value.toUpperCase() }))}
                placeholder="Notice Ref #"
                className="bx-input p-1.5 text-[11px]"
              />
              <input
                type="date"
                aria-label="Examination notice date"
                value={noticeDraft.noticeDate || ''}
                onChange={e => setNoticeDraft(d => ({ ...d, noticeDate: e.target.value }))}
                className="bx-input p-1.5 text-[11px]"
              />
            </div>
            <input
              type="date"
              aria-label="Examination reply due date"
              value={noticeDraft.dueDate || ''}
              onChange={e => setNoticeDraft(d => ({ ...d, dueDate: e.target.value }))}
              className="bx-input w-full p-1.5 text-[11px]"
            />
            <textarea
              rows={2}
              value={noticeDraft.summary || ''}
              onChange={e => setNoticeDraft(d => ({ ...d, summary: e.target.value }))}
              placeholder="Objection / examination summary"
              className="bx-input w-full p-1.5 text-[11px]"
            />
            <input
              value={noticeDraft.sourceUrl || ''}
              onChange={e => setNoticeDraft(d => ({ ...d, sourceUrl: e.target.value }))}
              placeholder="Notice PDF/Drive URL (optional, https://...)"
              className="bx-input w-full p-1.5 text-[11px]"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={savingMeta}
                onClick={async () => {
                  await onSaveExaminationNotice(noticeDraft);
                  setShowNoticeForm(false);
                }}
                className="bx-btn bx-btn-primary px-2.5 py-1 text-[11px]"
              >
                Save Notice
              </button>
              <button type="button" onClick={() => setShowNoticeForm(false)} className="bx-btn bx-btn-panel px-2.5 py-1 text-[11px]">
                Cancel
              </button>
            </div>
          </div>
        )}

        {showReplyForm && hasSavedCase && (
          <div className="mt-2 space-y-2 rounded-[4px] border border-[var(--black)] bg-[var(--panel)] p-2.5 text-xs">
            <p className="rounded-[3px] border border-[#b45309]/40 bg-[#fffbeb] p-1.5 text-[10px] text-[#78350f]">
              Uses the same saved case and linked notice. Automated clause-template drafting is deferred in this Stage 1 patch; save or link your prepared reply directly under this case.
            </p>
            <input
              value={replyDraft.replyRef || ''}
              onChange={e => setReplyDraft(d => ({ ...d, replyRef: e.target.value.toUpperCase() }))}
              placeholder="Reply Ref (e.g. EX-REP-01)"
              className="bx-input w-full p-1.5 text-[11px]"
            />
            <textarea
              rows={2}
              value={replyDraft.summary || ''}
              onChange={e => setReplyDraft(d => ({ ...d, summary: e.target.value }))}
              placeholder="Summary of grounds / arguments prepared"
              className="bx-input w-full p-1.5 text-[11px]"
            />
            <input
              value={replyDraft.documentUrl || ''}
              onChange={e => setReplyDraft(d => ({ ...d, documentUrl: e.target.value }))}
              placeholder="Prepared reply HTTPS link (optional)"
              className="bx-input w-full p-1.5 text-[11px]"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={savingMeta}
                onClick={async () => {
                  await onSaveExaminationReply({
                    ...replyDraft,
                    status: 'prepared',
                    preparedAt: new Date().toISOString(),
                  });
                  setShowReplyForm(false);
                }}
                className="bx-btn bx-btn-teal px-2.5 py-1 text-[11px]"
              >
                Save / Link Reply
              </button>
              <button type="button" onClick={() => setShowReplyForm(false)} className="bx-btn bx-btn-panel px-2.5 py-1 text-[11px]">
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Action 3: Acknowledgment -> Upload Proof */}
      <div className="rounded-[4px] border border-[var(--black)] bg-[var(--bg-alt)] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="font-['DM_Mono',monospace] text-[11px] font-bold uppercase">
            Acknowledgment · Proof Upload
          </span>
          {hasSavedCase && (
            <button
              type="button"
              onClick={() => {
                setUploadError('');
                setShowUploadForm(v => !v);
              }}
              className="bx-btn bx-btn-primary px-2.5 py-1 text-[10px] whitespace-nowrap shrink-0"
            >
              <Upload className="h-3 w-3" />
              Upload Proof
            </button>
          )}
        </div>

        {!hasSavedCase && (
          <p className="mt-1 font-['DM_Mono',monospace] text-[10px] text-[var(--muted)]">
            Load a saved case to attach acknowledgment proofs directly under it.
          </p>
        )}

        {showUploadForm && hasSavedCase && (
          <div className="mt-2 space-y-2 rounded-[4px] border border-[var(--black)] bg-[var(--panel)] p-2.5 text-xs">
            <p className="text-[10px] text-[var(--muted)]">
              Direct Drive proof writing is unavailable in Doc Studio preview; files save to private case document storage (<code>trademark_documents</code>) under Case #{docData.recordId}. Uploading does not verify the TM number.
            </p>
            <input
              ref={proofFileRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              onChange={e => setProofFile(e.target.files?.[0] || null)}
              className="bx-input w-full p-1.5 text-[11px]"
            />
            <input
              value={proofLabel}
              onChange={e => setProofLabel(e.target.value)}
              placeholder="Proof label"
              className="bx-input w-full p-1.5 text-[11px]"
            />
            <input
              value={proofMetaNote}
              onChange={e => setProofMetaNote(e.target.value)}
              placeholder="Metadata note (optional)"
              className="bx-input w-full p-1.5 text-[11px]"
            />
            {uploadError && (
              <p role="alert" className="text-[11px] font-bold text-[var(--danger)]">
                {uploadError}
              </p>
            )}
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={uploadingProof}
                onClick={() => void handleSubmitProof()}
                className="bx-btn bx-btn-teal px-2.5 py-1 text-[11px]"
              >
                {uploadingProof ? 'Saving…' : 'Save Proof to Case'}
              </button>
              <button type="button" onClick={() => setShowUploadForm(false)} className="bx-btn bx-btn-panel px-2.5 py-1 text-[11px]">
                Cancel
              </button>
            </div>
          </div>
        )}

        {proofs.length > 0 && (
          <ul className="mt-2 space-y-2">
            {proofs.map((proof, idx) => {
              const safeUrl = safeAssetHref(proof.fileUrl);
              return (
                <li key={`${proof.fileName}-${idx}`} className="rounded-[4px] border border-[var(--black)]/40 bg-[var(--panel)] p-2 text-[11px]">
                  <div className="flex flex-wrap items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="font-bold truncate">{proof.label || proof.fileName}</div>
                      <div className="font-['DM_Mono',monospace] text-[10px] text-[var(--muted)]">
                        {proof.fileName} · {proof.storageMode === 'drive' ? 'Drive' : 'Case storage'}
                      </div>
                      {proof.metadataNote && <div className="mt-0.5 text-[10px] text-[var(--muted)]">{proof.metadataNote}</div>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bx-btn bx-btn-panel px-2 py-0.5 text-[10px] no-underline"
                        >
                          Open <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditLabel(proof.label || proof.fileName);
                          setEditNote(proof.metadataNote || '');
                          setEditingProofIdx(editingProofIdx === idx ? null : idx);
                          setConfirmingProofIdx(null);
                        }}
                        className="bx-btn bx-btn-panel px-1.5 py-0.5 text-[10px]"
                        aria-label="Edit proof label and metadata"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-black/10 pt-1.5">
                    {proof.tmNumberConfirmed ? (
                      <span className="inline-flex items-center gap-1 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--teal)]">
                        <CheckCircle2 className="h-3 w-3" />
                        TM # Confirmed: {proof.tmNumberProposed || docData.tm || 'YES'}
                      </span>
                    ) : (
                      <>
                        <span className="font-['DM_Mono',monospace] text-[10px] font-bold text-[#92400e]">
                          Unverified upload (not yet confirmed)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setTmInput(proof.tmNumberProposed || docData.tm || '');
                            setTmVerifiedCheck(false);
                            setConfirmingProofIdx(confirmingProofIdx === idx ? null : idx);
                            setEditingProofIdx(null);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-[3px] border border-[var(--teal)] px-1.5 py-0.5 font-['DM_Mono',monospace] text-[10px] font-bold text-[var(--teal)]"
                        >
                          <ShieldCheck className="h-3 w-3" />
                          Confirm TM #
                        </button>
                      </>
                    )}
                  </div>

                  {editingProofIdx === idx && (
                    <div className="mt-2 space-y-1.5 border-t border-black/15 pt-2">
                      <input
                        value={editLabel}
                        onChange={e => setEditLabel(e.target.value)}
                        placeholder="Label (original file stays unchanged)"
                        className="bx-input w-full p-1 text-[11px]"
                      />
                      <input
                        value={editNote}
                        onChange={e => setEditNote(e.target.value)}
                        placeholder="Metadata note"
                        className="bx-input w-full p-1 text-[11px]"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={savingMeta}
                          onClick={async () => {
                            await onUpdateProofMetadata(idx, editLabel.trim(), editNote.trim());
                            setEditingProofIdx(null);
                          }}
                          className="bx-btn bx-btn-dark px-2 py-0.5 text-[10px]"
                        >
                          Save Metadata
                        </button>
                        <button type="button" onClick={() => setEditingProofIdx(null)} className="bx-btn bx-btn-panel px-2 py-0.5 text-[10px]">
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmingProofIdx === idx && (
                    <div className="mt-2 space-y-1.5 border-t border-black/15 pt-2">
                      <input
                        value={tmInput}
                        onChange={e => setTmInput(e.target.value.toUpperCase())}
                        placeholder="Official IPO TM Number"
                        className="bx-input w-full p-1 font-['DM_Mono',monospace] text-[11px] font-bold uppercase"
                      />
                      <label className="flex cursor-pointer items-center gap-1.5 text-[10px]">
                        <input
                          type="checkbox"
                          checked={tmVerifiedCheck}
                          onChange={e => setTmVerifiedCheck(e.target.checked)}
                          className="h-3.5 w-3.5 accent-[var(--teal)]"
                        />
                        <span>I verified this official TM number against the uploaded IPO receipt.</span>
                      </label>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={savingMeta || !tmVerifiedCheck || !tmInput.trim()}
                          onClick={async () => {
                            await onConfirmTmNumber(idx, tmInput.trim());
                            setConfirmingProofIdx(null);
                          }}
                          className="bx-btn bx-btn-teal px-2 py-0.5 text-[10px]"
                        >
                          Apply Official TM #
                        </button>
                        <button type="button" onClick={() => setConfirmingProofIdx(null)} className="bx-btn bx-btn-panel px-2 py-0.5 text-[10px]">
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
