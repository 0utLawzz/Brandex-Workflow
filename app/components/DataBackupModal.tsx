'use client';

import React, { useState, useRef } from 'react';
import { Download, Upload, RefreshCw, X, ShieldCheck, Database } from 'lucide-react';
import { standaloneDB } from '@/lib/standalone-db';
import { supabaseDB } from '@/lib/supabase-db';

interface DataBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDataChanged?: () => void;
}

export default function DataBackupModal({ isOpen, onClose, onDataChanged }: DataBackupModalProps) {
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleExport = async () => {
    try {
      const json = await supabaseDB.getBackupSnapshot();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `brandex-cms-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg({ text: 'Backup JSON downloaded successfully!', type: 'success' });
    } catch (e: any) {
      setStatusMsg({ text: e.message || 'Failed to export backup', type: 'error' });
    }
  };

  const importBackup = async (content: string) => {
    try {
      const restored = await supabaseDB.restoreBackupJSON(content);
      const importedClientCount = restored.clients;
      setStatusMsg({
        text: `Imported ${restored.count} cases and ${importedClientCount} clients. Existing cloud rows were preserved. History and document links were not restored.`,
        type: 'success'
      });
      if (onDataChanged) onDataChanged();
    } catch (err: any) {
      setStatusMsg({ text: err.message || 'Failed to import backup', type: 'error' });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) void importBackup(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmReset = () => {
    standaloneDB.clearAllData();
    setConfirmingReset(false);
    setStatusMsg({ text: 'Browser cache cleared. Supabase cloud records remain intact.', type: 'success' });
    if (onDataChanged) onDataChanged();
  };

  return (
    <div className="fixed inset-0 z-[3000] bg-[rgba(12,12,12,0.85)] flex items-center justify-center p-4">
      <div className="bg-[#FAF6EE] border-[3.5px] border-[#0C0C0C] shadow-[10px_10px_0_#C94A00] p-6 max-w-lg w-full rounded-[6px] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b-2 border-[#0C0C0C] mb-4">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-[#C94A00]" />
            <h2 className="font-['Bebas_Neue'] text-[1.8rem] tracking-[1.5px] text-[#0C0C0C]">
              SUPABASE DATA BACKUP
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 border-2 border-[#0C0C0C] bg-[#FAF6EE] hover:bg-[#E8DFC7] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-4 p-3 bg-[#EBF7F2] border-2 border-[#0D9970] rounded-[4px] flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#0D9970] shrink-0" />
          <div className="text-[0.78rem] font-['DM_Mono',monospace] text-[#0C0C0C]">
            <span className="font-bold">Supabase is the system of record:</span> Cases and client profiles are stored in the Supabase database. Google Drive stores generated documents and files only.
          </div>
        </div>

        {statusMsg && (
          <div className={`p-3 mb-4 border-2 border-[#0C0C0C] text-[0.8rem] font-['DM_Mono',monospace] font-bold ${
            statusMsg.type === 'success' ? 'bg-[#0D9970] text-white' : 'bg-[#C94A00] text-white'
          }`}>
            {statusMsg.text}
          </div>
        )}

        {/* Export Backup */}
        <div className="mb-5 p-4 border-2 border-[#0C0C0C] bg-white rounded-[4px]">
          <h3 className="font-['Bebas_Neue'] text-[1.3rem] tracking-[1px] mb-1">1. Download Backup File</h3>
          <p className="text-[0.75rem] font-['DM_Mono',monospace] text-[#555] mb-3">
            Save a full snapshot of all your trademark records, client directory, and history logs as a JSON file.
          </p>
          <button
            onClick={handleExport}
            className="flex items-center gap-2 font-['DM_Mono',monospace] text-[0.8rem] font-bold py-2.5 px-4 bg-[#C94A00] text-white border-2 border-[#0C0C0C] rounded-[4px] shadow-[3px_3px_0_#0C0C0C] hover:translate-x-[-1px] hover:translate-y-[-1px] cursor-pointer"
          >
            <Download className="w-4 h-4" /> EXPORT BACKUP (.JSON)
          </button>
        </div>

        {/* Import Backup */}
        <div className="mb-5 p-4 border-2 border-[#0C0C0C] bg-white rounded-[4px]">
          <h3 className="font-['Bebas_Neue'] text-[1.3rem] tracking-[1px] mb-1">2. Restore from Backup</h3>
          <p className="text-[0.75rem] font-['DM_Mono',monospace] text-[#555] mb-3">
            Restore previously exported case records and client profiles directly into Supabase Cloud.
          </p>
          <div className="flex gap-2">
            <input
              type="file"
              ref={fileInputRef}
              accept=".json"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 font-['DM_Mono',monospace] text-[0.8rem] font-bold py-2.5 px-4 bg-[#0D9970] text-white border-2 border-[#0C0C0C] rounded-[4px] shadow-[3px_3px_0_#0C0C0C] hover:translate-x-[-1px] hover:translate-y-[-1px] cursor-pointer"
            >
              <Upload className="w-4 h-4" /> CHOOSE BACKUP FILE (.JSON)
            </button>
          </div>
        </div>

        {/* Clear Browser Data */}
        <div className="p-4 border-2 border-[#0C0C0C] bg-[#FAF6EE] rounded-[4px] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-['Bebas_Neue'] text-[1.15rem]">Clear Browser Cache</div>
              <div className="text-[0.7rem] font-['DM_Mono',monospace] text-[#666]">
                Remove temporary local browser cache entries without affecting Supabase Cloud data.
              </div>
            </div>
            {!confirmingReset && (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="flex items-center gap-1.5 font-['DM_Mono',monospace] text-[0.75rem] font-bold py-2 px-3 bg-[#FAF6EE] border-2 border-[#0C0C0C] rounded-[4px] hover:bg-[#E8DFC7] cursor-pointer shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Reset
              </button>
            )}
          </div>
          {confirmingReset && (
            <div className="p-2.5 bg-[#FEE2E2] border border-[#DC2626] rounded-[4px] flex items-center justify-between gap-2 flex-wrap">
              <span className="font-['DM_Mono',monospace] text-[0.7rem] font-bold text-[#991B1B]">
                Clear all temporary browser data?
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="font-['DM_Mono',monospace] text-[0.7rem] py-1 px-2.5 bg-white border border-[#0C0C0C] rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="font-['DM_Mono',monospace] text-[0.7rem] font-bold py-1 px-2.5 bg-[#DC2626] text-white border border-[#0C0C0C] rounded cursor-pointer"
                >
                  Confirm Clear
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
