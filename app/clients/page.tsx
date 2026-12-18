'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Navbar from '@/app/components/Navbar';
import Footer from '@/app/components/Footer';
import DriveFolderPicker from '@/app/components/DriveFolderPicker';
import { CONSULTANT_DATA, LAW_FIRM_DEFAULT } from '@/lib/data';
import { buildClientDirectoryFixedHtml, buildClientDirectoryFixedWordDoc } from '@/lib/doc-studio/templates';
import { ClientProfile } from '@/lib/standalone-db';
import { supabaseDB } from '@/lib/supabase-db';
import { formatPakistaniCnic, isValidPakistaniCnic } from '@/lib/case-reference';
import { Trash2, Plus, Users, Pencil, X, Download, FileCode2, Printer } from 'lucide-react';

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [dbSource, setDbSource] = useState<'supabase' | 'local'>('supabase');
  const [clientCode, setClientCode] = useState('646');
  const [clientPrefix, setClientPrefix] = useState('A');
  const [clientCity, setClientCity] = useState('');
  const [clientFolderReference, setClientFolderReference] = useState('');
  const [clientName, setClientName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [tradingAs, setTradingAs] = useState('');
  const [cnic, setCnic] = useState('');
  const [address, setAddress] = useState('');
  const [consultantName, setConsultantName] = useState(LAW_FIRM_DEFAULT.name);
  const [customConsultant, setCustomConsultant] = useState(false);
  const [driveFolderId, setDriveFolderId] = useState('');
  const [driveFolderName, setDriveFolderName] = useState('');
  const [allowMultiIdentity, setAllowMultiIdentity] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [search, setSearch] = useState('');
  const [prefixFilter, setPrefixFilter] = useState('');
  const [sort, setSort] = useState<{ field: 'client_prefix' | 'client_code' | 'client_name' | 'trading_as' | 'phone' | 'email'; descending: boolean }>({ field: 'client_code', descending: false });
  const visibleClients = useMemo(() => clients.filter(client =>
    (!prefixFilter || client.client_prefix === prefixFilter) &&
    [client.client_prefix, client.client_code, client.client_name, client.father_name, client.trading_as, client.consultant_name, client.city, client.phone, client.email]
      .some(value => String(value || '').toLowerCase().includes(search.trim().toLowerCase()))
  ).sort((a, b) => String(a[sort.field] || '').localeCompare(String(b[sort.field] || ''), undefined, { numeric: true, sensitivity: 'base' }) * (sort.descending ? -1 : 1)), [clients, search, prefixFilter, sort]);
  const matchingCodeClients = useMemo(() => {
    const normalized = clientCode.trim().padStart(3, '0');
    if (!/^\d{1,3}$/.test(clientCode.trim())) return [];
    return clients.filter(c => String(c.client_code || '').trim().padStart(3, '0') === normalized);
  }, [clients, clientCode]);
  useEffect(() => {
    if (matchingCodeClients.length === 0) setAllowMultiIdentity(false);
  }, [matchingCodeClients.length]);
  useEffect(() => {
    if (!successMsg) return;
    const timeout = window.setTimeout(() => setSuccessMsg(''), 5000);
    return () => window.clearTimeout(timeout);
  }, [successMsg]);
  const sortHeading = (field: typeof sort.field, label: string) => <button type="button" onClick={() => setSort(current => ({ field, descending: current.field === field && !current.descending }))}>{label} {sort.field === field ? sort.descending ? '↓' : '↑' : '↕'}</button>;

  // Edit Client Modal State
  const [editingClient, setEditingClient] = useState<ClientProfile | null>(null);
  const [editFormData, setEditFormData] = useState<Partial<ClientProfile>>({});
  const [editCustomConsultant, setEditCustomConsultant] = useState(false);
  const [editSaving, setEditSaving] = useState(false);

  const printFixedClientSheet = () => {
    const list = visibleClients.length ? visibleClients : clients;
    const html = buildClientDirectoryFixedHtml(list, { title: 'BrandEx Client Directory — Fixed-Column Sheet' });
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
  };

  const downloadFixedClientFile = (format: 'html' | 'doc') => {
    const list = visibleClients.length ? visibleClients : clients;
    const content = format === 'doc'
      ? buildClientDirectoryFixedWordDoc(list)
      : buildClientDirectoryFixedHtml(list);
    const blob = new Blob([format === 'doc' ? '\ufeff' : '', content], {
      type: format === 'doc' ? 'application/msword;charset=utf-8' : 'text/html;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `brandex-clients-fixed-columns.${format}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSuccessMsg(`Exported ${list.length} client profiles in fixed-column ${format.toUpperCase()} layout.`);
  };

  useEffect(() => {
    loadClients();
  }, []);

  const loadClients = async () => {
    setLoading(true);
    setErrorMsg('');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch('/api/clients', { cache: 'no-store', signal: controller.signal });
      const res = await response.json().catch(() => null) as {
        ok?: boolean;
        error?: string;
        clients?: ClientProfile[];
        source?: 'supabase' | 'local';
      } | null;
      if (!response.ok || res?.ok !== true || !Array.isArray(res.clients)) {
        throw new Error(res?.error || `Client profiles could not be loaded (${response.status}).`);
      }
      const loadedClients = res.clients;
      setClients(loadedClients);
      setDbSource(res.source === 'local' ? 'local' : 'supabase');

      // Compute next suggested client code
      if (loadedClients.length > 0) {
        const codes = loadedClients.map(c => parseInt(c.client_code, 10)).filter(n => !isNaN(n));
        if (codes.length > 0) {
          setClientCode(String(Math.max(...codes) + 1).padStart(3, '0'));
        }
      }
    } catch (error: any) {
      setErrorMsg(error?.name === 'AbortError'
        ? 'Client profiles took too long to load. Retry, or check the database connection.'
        : error?.message || 'Clients could not be loaded from Supabase.');
    } finally {
      clearTimeout(timeout);
      setLoading(false);
    }
  };

  const handleOpenEdit = (client: ClientProfile) => {
    const firmName = (client.consultant_name || LAW_FIRM_DEFAULT.name).trim().toUpperCase();
    setEditCustomConsultant(!CONSULTANT_DATA.some(c => c.name.toUpperCase() === firmName));
    setEditingClient(client);
    setEditFormData({
      client_code: client.client_code,
      client_prefix: client.client_prefix || '',
      city: client.city || '',
      folder_reference: client.folder_reference || '',
      client_name: client.client_name,
      phone: client.phone || '',
      email: client.email || '',
      father_name: client.father_name || '',
      trading_as: client.trading_as || '',
      cnic: client.cnic || '',
      address: client.address || '',
      consultant_name: firmName
    });
  };

  const handleSaveEditedClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient || !editFormData.client_name?.trim()) return;
    if (!/^\d{1,3}$/.test(String(editFormData.client_code || '').trim())) { setErrorMsg('Client code must contain 1 to 3 digits.'); return; }
    const editPrefix = String(editFormData.client_prefix || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{0,7}$/.test(editPrefix)) {
      setErrorMsg('Client prefix must start with a letter and contain 1–8 letters or numbers.');
      return;
    }
    const editCnic = formatPakistaniCnic(editFormData.cnic || '');
    if (editCnic && !isValidPakistaniCnic(editCnic)) {
      setErrorMsg('CNIC must contain exactly 13 digits (XXXXX-XXXXXXX-X).');
      return;
    }
    setEditSaving(true);
    try {
      const updated = await supabaseDB.updateClient(editingClient.id, {
        client_code: (editFormData.client_code || '').trim().padStart(3, '0'),
        client_prefix: String(editFormData.client_prefix || '').trim().toUpperCase(),
        city: (editFormData.city || '').trim().toUpperCase(),
        folder_reference: (editFormData.folder_reference || '').trim().toUpperCase(),
        client_name: (editFormData.client_name || '').trim().toUpperCase(),
        father_name: (editFormData.father_name || '').trim().toUpperCase(),
        trading_as: (editFormData.trading_as || '').trim().toUpperCase(),
        cnic: editCnic,
        address: (editFormData.address || '').trim().toUpperCase(),
        consultant_name: (editFormData.consultant_name || '').trim().toUpperCase(),
        phone: editFormData.phone || '', email: editFormData.email || ''
      });
      if (updated) {
        await loadClients();
        setSuccessMsg(`Client profile for "${updated.client_name}" successfully updated!`);
        setEditingClient(null);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update client');
    } finally {
      setEditSaving(false);
    }
  };

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) return;
    if (!/^[A-Z][A-Z0-9]{0,7}$/.test(clientPrefix.trim().toUpperCase())) {
      setErrorMsg('Client prefix must start with a letter and contain 1–8 letters or numbers.');
      return;
    }
    const newCnic = formatPakistaniCnic(cnic);
    if (newCnic && !isValidPakistaniCnic(newCnic)) {
      setErrorMsg('CNIC must contain exactly 13 digits (XXXXX-XXXXXXX-X).');
      return;
    }
    if (!/^\d{1,3}$/.test(clientCode.trim())) {
      setErrorMsg('Client code must contain 1 to 3 digits.');
      return;
    }
    if (matchingCodeClients.length > 0 && !allowMultiIdentity) {
      setErrorMsg(`Client code ${clientCode.trim().padStart(3, '0')} already has ${matchingCodeClients.length} profile(s). Enable "Register as an additional identity under this client code" or use a new code.`);
      return;
    }
    setSubmitting(true);
    setSuccessMsg('');
    setErrorMsg('');

    try {
      const added = await supabaseDB.addClient({
        client_code: clientCode.trim().padStart(3, '0'),
        client_prefix: clientPrefix.trim().toUpperCase(),
        city: clientCity.trim().toUpperCase(),
        folder_reference: clientFolderReference.trim().toUpperCase(),
        drive_folder_id: driveFolderId || undefined,
        allowMultiIdentity: matchingCodeClients.length > 0 && allowMultiIdentity,
        client_name: clientName.trim().toUpperCase(),
        father_name: fatherName.trim().toUpperCase(),
        trading_as: tradingAs.trim().toUpperCase(),
        cnic: newCnic,
        address: address.trim().toUpperCase(),
        consultant_name: consultantName.trim().toUpperCase(),
        phone: phone.trim(), email: email.trim(),
        total_cases: 0,
        created_at: new Date().toISOString()
      });

      await loadClients();
      setSuccessMsg(`Client profile for "${added.client_name}" saved.`);

      // Reset form
      setClientName('');
      setClientCity('');
      setClientFolderReference('');
      setFatherName('');
      setTradingAs('');
      setCnic('');
      setAddress('');
      setPhone(''); setEmail('');
      setDriveFolderId('');
      setDriveFolderName('');
      setAllowMultiIdentity(false);
      setClientCode(String(parseInt(clientCode, 10) + 1).padStart(3, '0'));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save client');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteClient = async (id: number, name: string) => {
    if (confirm(`Delete client profile for ${name}?`)) {
      try {
        await supabaseDB.deleteClient(id);
        await loadClients();
        setSuccessMsg(`Client ${name} removed.`);
      } catch (err: any) {
        setErrorMsg(err.message || 'Failed to delete client');
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--black)]">
      <Navbar />

      <div className="mx-auto w-full max-w-[1050px] flex-1 p-4 pb-16 sm:p-7">
        {/* Compact page header */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="bx-display text-[2.2rem]">Client Profiles</h1>
            <p className="mt-1 text-xs text-[var(--muted)]">{clients.length} saved client profiles</p>
          </div>
          <button type="button" onClick={() => setShowAddForm(open => !open)} aria-expanded={showAddForm} className="bx-btn bx-btn-primary px-4 py-2.5 text-xs">
            {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{showAddForm ? 'Close form' : 'New Client'}
          </button>
        </div>

        {/* Add Client Form */}
        {showAddForm && (
        <div className="bx-card mb-8 p-5 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--black)] pb-3">
            <h2 className="bx-display flex items-center gap-2 text-[1.45rem]">
              <Users className="h-5 w-5 text-[var(--accent)]" />
              Register New Client Profile
            </h2>
            <span className="font-['DM_Mono',monospace] text-[0.7rem] text-[var(--muted)]">
              Auto-syncs with Trademark Application Generator
            </span>
          </div>

          <form onSubmit={handleAddClient} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="bx-label mb-1 block text-[0.72rem]">Client Prefix / Category *</label>
              <input type="text" list="brandex-client-prefixes" required maxLength={8} value={clientPrefix}
                onChange={e => setClientPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
                className="bx-input w-full p-2.5 font-['DM_Mono',monospace] font-bold uppercase" />
              <datalist id="brandex-client-prefixes"><option value="A" /><option value="X" /><option value="N" /><option value="B" /></datalist>
            </div>
            <div>
              <label className="bx-label mb-1 block text-[0.72rem]">
                Client Code (3 Digits) *
              </label>
              <input
                type="text"
                required
                maxLength={3}
                value={clientCode}
                onChange={e => setClientCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
                className="bx-input w-full p-2.5 font-['DM_Mono',monospace] text-[0.95rem] font-bold"
              />
            </div>

            {matchingCodeClients.length > 0 && (
              <div className="sm:col-span-3 rounded-[4px] border-2 border-[var(--black)] bg-[var(--accent3-soft)] p-3 text-xs">
                <div className="font-bold text-[var(--black)]">
                  Existing {matchingCodeClients.length === 1 ? 'identity' : 'identities'} using code {clientCode.trim().padStart(3, '0')}:
                </div>
                <ul className="mt-1 space-y-0.5 font-['DM_Mono',monospace] text-[0.72rem]">
                  {matchingCodeClients.map(m => (
                    <li key={m.id}>
                      [{m.client_prefix || 'A'}-{String(m.client_code).padStart(3, '0')}] {m.client_name}
                      {m.father_name ? ` · S/O: ${m.father_name}` : ''}
                      {m.trading_as ? ` · ${m.trading_as}` : ''}
                    </li>
                  ))}
                </ul>
                <label className="mt-2 flex cursor-pointer items-center gap-2 font-bold text-[var(--black)]">
                  <input
                    type="checkbox"
                    checked={allowMultiIdentity}
                    onChange={e => setAllowMultiIdentity(e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-[var(--accent)]"
                  />
                  <span>Register as an additional identity under client code {clientCode.trim().padStart(3, '0')} (multi-identity)</span>
                </label>
              </div>
            )}

            <div>
              <label className="bx-label mb-1 block text-[0.72rem]">
                Client Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="MUHAMMAD NADEEM"
                value={clientName}
                onChange={e => setClientName(e.target.value.toUpperCase())}
                className="bx-input w-full p-2.5 font-['Space_Grotesk'] uppercase"
              />
            </div>

            <div>
              <label className="bx-label mb-1 block text-[0.72rem]">
                Father / Husband Name
              </label>
              <input
                type="text"
                placeholder="MUHAMMAD ASLAM"
                value={fatherName}
                onChange={e => setFatherName(e.target.value.toUpperCase())}
                className="bx-input w-full p-2.5 font-['Space_Grotesk'] uppercase"
              />
            </div>

            <div>
              <label className="bx-label mb-1 block text-[0.72rem]">
                Trading As / Business Name *
              </label>
              <input
                type="text"
                required
                placeholder="BRANDEX ASSOCIATES"
                value={tradingAs}
                onChange={e => setTradingAs(e.target.value.toUpperCase())}
                className="bx-input w-full p-2.5 font-['Space_Grotesk'] uppercase"
              />
            </div>

            <div>
              <label className="bx-label mb-1 block text-[0.72rem]">
                CNIC Number (5-7-1)
              </label>
              <input
                type="text"
                placeholder="37405-1234567-9"
                value={cnic}
                maxLength={15}
                onChange={e => setCnic(formatPakistaniCnic(e.target.value))}
                className="bx-input w-full p-2.5 font-['DM_Mono',monospace]"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="bx-label text-[0.72rem]">
                  Law Firm / Consultant
                </label>
                <button
                  type="button"
                  onClick={() => setCustomConsultant(v => !v)}
                  className="bx-btn-icon bg-[var(--bg-alt)] px-2 py-0.5 font-['DM_Mono',monospace] text-[0.65rem] font-bold uppercase hover:bg-white"
                >
                  {customConsultant ? 'Preset List' : 'Custom'}
                </button>
              </div>
              {customConsultant ? (
                <input
                  type="text"
                  value={consultantName}
                  onChange={e => setConsultantName(e.target.value.toUpperCase())}
                  className="bx-input w-full p-2.5 font-['Space_Grotesk'] uppercase"
                />
              ) : (
                <select
                  value={consultantName}
                  onChange={e => setConsultantName(e.target.value.toUpperCase())}
                  className="bx-input w-full cursor-pointer p-2.5 font-['Space_Grotesk'] uppercase"
                >
                  {!CONSULTANT_DATA.some(c => c.name.toUpperCase() === consultantName.toUpperCase()) && consultantName && (
                    <option value={consultantName}>{consultantName}</option>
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
              <label className="bx-label mb-1 block text-[0.72rem]">City</label>
              <input type="text" placeholder="ISLAMABAD" value={clientCity} onChange={e => setClientCity(e.target.value.toUpperCase())}
                className="bx-input w-full p-2.5 font-['Space_Grotesk'] uppercase" />
            </div>
            <div>
              <label className="bx-label mb-1 block text-[0.72rem]">Additional Folder Reference</label>
              <input type="text" placeholder="CA / OPTIONAL" value={clientFolderReference} onChange={e => setClientFolderReference(e.target.value.toUpperCase())}
                className="bx-input w-full p-2.5 font-['Space_Grotesk'] uppercase" />
            </div>
            <label className="bx-label block text-[0.72rem]">Phone<input type="tel" maxLength={40} value={phone} onChange={event => setPhone(event.target.value)} className="bx-input mt-1 w-full p-2.5 font-['Space_Grotesk'] text-sm normal-case" /></label>
            <label className="bx-label block text-[0.72rem]">Email<input type="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} className="bx-input mt-1 w-full p-2.5 font-['Space_Grotesk'] text-sm normal-case" /></label>
            <div className="sm:col-span-2">
              <label className="bx-label mb-1 block text-[0.72rem]">
                Client Registered Address *
              </label>
              <input
                type="text"
                required
                placeholder="OFFICE # 4, GIGA MALL ROAD, DHA 2, ISLAMABAD"
                value={address}
                onChange={e => setAddress(e.target.value.toUpperCase())}
                className="bx-input w-full p-2.5 font-['Space_Grotesk'] uppercase"
              />
            </div>

            <div className="sm:col-span-2 rounded-[4px] border-2 border-[var(--black)] bg-[var(--bg-alt)] p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="bx-label text-[0.72rem]">Google Drive Folder (Optional)</span>
                {driveFolderId && (
                  <button
                    type="button"
                    onClick={() => { setDriveFolderId(''); setDriveFolderName(''); }}
                    className="cursor-pointer text-[0.7rem] font-bold text-[var(--danger)] underline"
                  >
                    Remove selected folder
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <DriveFolderPicker
                  mode="select"
                  buttonLabel={driveFolderId ? 'Change Google Drive folder' : 'Choose Google Drive folder'}
                  onError={setErrorMsg}
                  onSaved={(id, name) => {
                    setDriveFolderId(id);
                    setDriveFolderName(name || '');
                    setSuccessMsg(`Google Drive folder verified${name ? `: ${name}` : ''}.`);
                  }}
                />
                {driveFolderId ? (
                  <div className="text-xs font-semibold text-[var(--accent4)]">
                    Selected: <strong>{driveFolderName || driveFolderId}</strong>{' '}
                    <a
                      href={`https://drive.google.com/drive/folders/${encodeURIComponent(driveFolderId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1 underline"
                    >
                      Open
                    </a>
                  </div>
                ) : (
                  <span className="text-xs text-[var(--muted)]">Pick a Drive folder for automatic case document storage.</span>
                )}
              </div>
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="bx-btn bx-btn-primary w-full px-4 py-3 text-[0.82rem]"
              >
                <Plus className="h-4 w-4" />
                {submitting ? 'Saving...' : 'Save to Directory'}
              </button>
            </div>
          </form>
        </div>

        )}

        {/* Clients Table */}
        <div className="bx-card p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--black)] pb-3">
            <h2 className="bx-display text-[1.45rem]">Client Directory ({visibleClients.length}/{clients.length})</h2>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={printFixedClientSheet} disabled={clients.length === 0} className="bx-btn bx-btn-panel px-2.5 py-1.5 text-[0.7rem]">
                <Printer className="h-3.5 w-3.5" /> Fixed Print / PDF
              </button>
              <button type="button" onClick={() => downloadFixedClientFile('html')} disabled={clients.length === 0} className="bx-btn bx-btn-panel px-2.5 py-1.5 text-[0.7rem]">
                <FileCode2 className="h-3.5 w-3.5" /> Fixed HTML
              </button>
              <button type="button" onClick={() => downloadFixedClientFile('doc')} disabled={clients.length === 0} className="bx-btn bx-btn-teal px-2.5 py-1.5 text-[0.7rem]">
                <Download className="h-3.5 w-3.5" /> Fixed Word
              </button>
              <div className="font-['DM_Mono',monospace] text-[0.72rem] font-bold text-[var(--accent4)]">
                ✓ {dbSource === 'supabase' ? 'Connected to cloud' : 'Local data'}
              </div>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
            <input type="search" aria-label="Search clients" placeholder="Search clients, business, contact…" value={search} onChange={event => setSearch(event.target.value)} className="bx-input w-full p-2 text-sm sm:w-auto sm:min-w-60 sm:flex-1" />
            <select aria-label="Filter client prefix" value={prefixFilter} onChange={event => setPrefixFilter(event.target.value)} className="bx-input w-full p-2 text-sm sm:w-auto"><option value="">All prefixes</option>{Array.from(new Set(clients.map(client => client.client_prefix).filter(Boolean))).sort().map(prefix => <option key={prefix} value={prefix}>{prefix}</option>)}</select>
            {(search || prefixFilter) && <button type="button" onClick={() => { setSearch(''); setPrefixFilter(''); }} className="cursor-pointer text-xs font-bold text-[var(--danger)] underline">Clear filters</button>}
          </div>
          {loading ? (
            <div className="p-8 text-center font-['DM_Mono',monospace] text-[var(--muted)]">Loading client directory...</div>
          ) : clients.length === 0 ? (
            <div className="p-8 text-center font-['DM_Mono',monospace] text-[var(--muted)]">
              No clients found. Add your first client profile above.
            </div>
          ) : (
            <div className="overflow-x-auto border-2 border-[var(--black)]">
              <table className="w-full border-collapse text-[0.85rem]">
                <thead>
                  <tr className="border-b-2 border-[var(--black)] bg-[var(--black)] font-['DM_Mono',monospace] text-[var(--panel)] uppercase">
                    <th className="p-2.5 text-left text-xs">{sortHeading('client_prefix', 'Prefix')}</th>
                    <th className="p-2.5 text-left text-xs">{sortHeading('client_code', 'Code')}</th>
                    <th className="p-2.5 text-left text-xs">{sortHeading('client_name', 'Client / S/O')}</th>
                    <th className="p-2.5 text-left text-xs">{sortHeading('trading_as', 'Business / Consultant')}</th>
                    <th className="p-2.5 text-left text-xs">{sortHeading('phone', 'Phone')}</th>
                    <th className="p-2.5 text-left text-xs">{sortHeading('email', 'Email')}</th>
                    <th className="p-2.5 text-center text-[0.7rem]">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleClients.length === 0 && <tr><td colSpan={7} className="bg-white p-6 text-center text-sm text-[var(--muted)]">No clients match these filters.</td></tr>}
                  {visibleClients.map((c, idx) => (
                    <tr key={c.id} className={`border-b border-[var(--black)]/20 transition-colors hover:bg-[var(--bg-alt)] ${idx % 2 === 0 ? 'bg-[var(--panel)]' : 'bg-[var(--bg-alt-subtle)]'}`}>
                      <td className="p-2.5 font-['DM_Mono',monospace] font-bold">{c.client_prefix || '—'}</td>
                      <td className="p-2.5 font-['DM_Mono',monospace] font-bold text-[var(--accent)]">
                        {c.client_code || '—'}
                      </td>
                      <td className="p-2.5 font-bold">
                        <div>{c.client_name}</div>
                        {c.city && <div className="text-xs font-normal text-[var(--muted)]">{c.city}</div>}
                        {c.father_name && (
                          <div className="font-['DM_Mono',monospace] text-[0.7rem] font-normal text-[var(--muted)]">
                            S/O: {c.father_name}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 font-medium">{c.trading_as || '—'}<div className="text-xs text-[var(--muted)]">{c.consultant_name}</div></td>
                      <td className="p-2.5 font-['DM_Mono',monospace] text-xs">{c.phone || '—'}</td>
                      <td className="p-2.5 text-xs">{c.email || '—'}</td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(c)}
                            className="bx-btn-icon bg-[var(--panel)] p-1.5 text-[var(--black)] hover:bg-white"
                            title="Edit client profile"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteClient(c.id, c.client_name)}
                            className="bx-btn-icon bg-[var(--panel)] p-1.5 text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                            title="Delete client profile"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Edit Client Modal */}
      {editingClient && (
        <div className="bx-modal-backdrop fixed inset-0 z-[1200] flex items-center justify-center p-4">
          <div className="bx-modal relative max-h-[90vh] w-full max-w-lg overflow-y-auto p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between border-b-2 border-[var(--black)] pb-3">
              <h3 className="bx-display flex items-center gap-2 text-[1.4rem]">
                <Pencil className="h-4 w-4 text-[var(--accent)]" />
                Edit Client Profile (#{editingClient.client_code})
              </h3>
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                className="bx-btn-icon bg-[var(--bg-alt)] p-1 hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedClient} className="flex flex-col gap-3 font-['Space_Grotesk'] text-[0.85rem]">
              <div className="grid gap-3 sm:grid-cols-2"><label className="bx-label text-[0.7rem]">Phone<input type="tel" maxLength={40} value={editFormData.phone || ''} onChange={event => setEditFormData(current => ({ ...current, phone: event.target.value }))} className="bx-input mt-1 w-full p-2 font-['Space_Grotesk'] text-sm normal-case" /></label><label className="bx-label text-[0.7rem]">Email<input type="email" maxLength={254} value={editFormData.email || ''} onChange={event => setEditFormData(current => ({ ...current, email: event.target.value }))} className="bx-input mt-1 w-full p-2 font-['Space_Grotesk'] text-sm normal-case" /></label></div>
              <div className="rounded-[4px] border-2 border-[var(--black)] bg-white p-3"><p className="bx-label mb-2 text-[0.7rem]">Google Drive destination</p><DriveFolderPicker clientId={editingClient.id} onError={setErrorMsg} onSaved={() => { setEditingClient(null); void loadClients(); setSuccessMsg('Google Drive destination saved.'); }} />{editingClient.drive_folder_id && <a href={`https://drive.google.com/drive/folders/${encodeURIComponent(editingClient.drive_folder_id)}`} target="_blank" rel="noopener noreferrer" className="mt-2 block text-xs font-bold text-[var(--accent4)] underline">Open saved folder</a>}</div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="bx-label mb-1 block text-[0.7rem]">Prefix</label>
                  <input type="text" list="brandex-edit-prefixes" maxLength={8} value={editFormData.client_prefix || ''}
                    onChange={e => setEditFormData({ ...editFormData, client_prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) })}
                    className="bx-input w-full p-2 font-['DM_Mono',monospace] font-bold uppercase" />
                  <datalist id="brandex-edit-prefixes"><option value="A" /><option value="X" /><option value="N" /><option value="B" /></datalist>
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.7rem]">Code</label>
                  <input
                    type="text"
                    required
                    value={editFormData.client_code || ''}
                    onChange={e => setEditFormData({ ...editFormData, client_code: e.target.value })}
                    className="bx-input w-full p-2 font-['DM_Mono',monospace] font-bold uppercase"
                  />
                </div>
                <div className="col-span-2">
                  <label className="bx-label mb-1 block text-[0.7rem]">Client Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editFormData.client_name || ''}
                    onChange={e => setEditFormData({ ...editFormData, client_name: e.target.value })}
                    className="bx-input w-full p-2 font-bold uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="bx-label mb-1 block text-[0.7rem]">Father&apos;s Name</label>
                  <input
                    type="text"
                    value={editFormData.father_name || ''}
                    onChange={e => setEditFormData({ ...editFormData, father_name: e.target.value })}
                    className="bx-input w-full p-2 uppercase"
                  />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.7rem]">CNIC No</label>
                  <input
                    type="text"
                    placeholder="35202-1234567-1"
                    value={editFormData.cnic || ''}
                    maxLength={15}
                    onChange={e => setEditFormData({ ...editFormData, cnic: formatPakistaniCnic(e.target.value) })}
                    className="bx-input w-full p-2 font-['DM_Mono',monospace]"
                  />
                </div>
              </div>

              <div>
                <label className="bx-label mb-1 block text-[0.7rem]">Trading As / Business</label>
                <input
                  type="text"
                  value={editFormData.trading_as || ''}
                  onChange={e => setEditFormData({ ...editFormData, trading_as: e.target.value })}
                  className="bx-input w-full p-2 uppercase"
                />
              </div>

              <div>
                <label className="bx-label mb-1 block text-[0.7rem]">Address</label>
                <textarea
                  rows={2}
                  value={editFormData.address || ''}
                  onChange={e => setEditFormData({ ...editFormData, address: e.target.value })}
                  className="bx-input w-full p-2 text-[0.8rem] uppercase"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="bx-label mb-1 block text-[0.7rem]">City</label>
                  <input type="text" value={editFormData.city || ''} onChange={e => setEditFormData({ ...editFormData, city: e.target.value })} className="bx-input w-full p-2 uppercase" />
                </div>
                <div>
                  <label className="bx-label mb-1 block text-[0.7rem]">Additional Folder Reference</label>
                  <input type="text" value={editFormData.folder_reference || ''} onChange={e => setEditFormData({ ...editFormData, folder_reference: e.target.value })} className="bx-input w-full p-2 uppercase" />
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="bx-label text-[0.7rem]">Assigned Law Firm / Consultant</label>
                  <button
                    type="button"
                    onClick={() => setEditCustomConsultant(v => !v)}
                    className="bx-btn-icon bg-[var(--bg-alt)] px-2 py-0.5 font-['DM_Mono',monospace] text-[0.65rem] font-bold uppercase hover:bg-white"
                  >
                    {editCustomConsultant ? 'Preset List' : 'Custom'}
                  </button>
                </div>
                {editCustomConsultant ? (
                  <input
                    type="text"
                    value={editFormData.consultant_name || ''}
                    onChange={e => setEditFormData({ ...editFormData, consultant_name: e.target.value.toUpperCase() })}
                    className="bx-input w-full p-2 uppercase"
                  />
                ) : (
                  <select
                    value={String(editFormData.consultant_name || '').toUpperCase()}
                    onChange={e => setEditFormData({ ...editFormData, consultant_name: e.target.value.toUpperCase() })}
                    className="bx-input w-full cursor-pointer p-2 uppercase"
                  >
                    {editFormData.consultant_name && !CONSULTANT_DATA.some(c => c.name.toUpperCase() === String(editFormData.consultant_name).toUpperCase()) && (
                      <option value={String(editFormData.consultant_name).toUpperCase()}>{String(editFormData.consultant_name).toUpperCase()} (Custom)</option>
                    )}
                    {CONSULTANT_DATA.map(c => (
                      <option key={c.name} value={c.name.toUpperCase()}>{c.name}</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="mt-2 flex justify-end gap-2.5 border-t-2 border-[var(--black)] pt-3">
                <button
                  type="button"
                  onClick={() => setEditingClient(null)}
                  className="bx-btn bx-btn-secondary px-4 py-2 text-[0.75rem]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="bx-btn bx-btn-primary px-5 py-2 text-[0.75rem]"
                >
                  {editSaving ? 'Saving Changes...' : 'Save Client Updates'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Footer />

      {(errorMsg || successMsg) && <div className="fixed right-4 bottom-4 left-4 z-[1300] flex flex-col gap-2 sm:left-auto sm:w-full sm:max-w-md" aria-live="polite">
        {errorMsg && <div role="alert" className="bx-alert-error flex items-start justify-between gap-3 p-3 text-sm font-semibold shadow-[4px_4px_0_#0C0C0C]"><span className="min-w-0 break-words">{errorMsg}</span><button type="button" aria-label="Dismiss error" onClick={() => setErrorMsg('')} className="bx-btn-icon shrink-0 border-[var(--danger)] p-1"><X className="h-4 w-4" /></button></div>}
        {successMsg && <div role="status" className="bx-alert-success flex items-start justify-between gap-3 p-3 text-sm font-semibold shadow-[4px_4px_0_#0C0C0C]"><span className="min-w-0 break-words">{successMsg}</span><button type="button" aria-label="Dismiss message" onClick={() => setSuccessMsg('')} className="bx-btn-icon shrink-0 border-[var(--accent4)] p-1"><X className="h-4 w-4" /></button></div>}
      </div>}
    </div>
  );
}

