import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Inbox, Plus, Search, RotateCw, Eye, Pencil, Trash2, ChevronLeft, ChevronRight, X } from 'lucide-react';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import GeneralPetitionDetailsModal from '../components/generalPetitions/GeneralPetitionDetailsModal';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { visibleDistricts, myDistrictNames, isGlobalSession } from '../lib/userDistricts';
import { RECEIVED_FROM, STATUSES, STATUS_TONE, statusNeedsDate, fmtDay } from '../lib/generalPetitions';

const PAGE_SIZE = 25;
const th = 'py-3 px-3 text-left text-[11px] font-bold uppercase tracking-[0.07em] text-ink-text-soft whitespace-nowrap';
const td = 'py-3 px-3 align-top text-[12.5px]';
const EMPTY_FILTERS = { search: '', districtId: '', receivedFrom: '', allegation: '', status: '', year: '' };

export default function GeneralPetitionsList() {
  const { showError, showSuccess } = useToast();
  const role = localStorage.getItem('role');
  const canWrite = role === 'admin' || role === 'user';
  const scopeLabel = isGlobalSession() ? 'State-wide' : (myDistrictNames().join(', ') || 'My district');

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ data: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [districts, setDistricts] = useState([]);
  const [allegations, setAllegations] = useState([]);
  const [selected, setSelected] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const activeOnly = (data) => (Array.isArray(data) ? data.filter(d => d.isActive) : []);
    apiFetch('/districts').then(r => r.json()).then(d => setDistricts(visibleDistricts(activeOnly(d)))).catch(() => {});
    apiFetch('/master-items/allegation').then(r => r.json()).then(d => setAllegations(activeOnly(d).map(a => a.name))).catch(() => {});
  }, []);

  // Search waits for the user to pause typing
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters(prev => (prev.search === searchText.trim() ? prev : { ...prev, search: searchText.trim() }));
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchText]);

  // Only the latest request may update the table: a newer load (filter change,
  // Refresh) or leaving the page cancels the one still running.
  const inFlight = useRef(null);
  const load = useCallback(async () => {
    inFlight.current?.abort();
    const ctrl = new AbortController();
    inFlight.current = ctrl;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const res = await apiFetch(`/general-petitions?${params.toString()}`, { signal: ctrl.signal });
      const json = await res.json().catch(() => ({}));
      if (ctrl.signal.aborted) return;
      if (!res.ok) throw new Error(json.error || res.status);
      setResult({ data: json.data || [], total: json.total || 0, totalPages: json.totalPages || 1 });
    } catch (err) {
      if (ctrl.signal.aborted) return;
      console.error('General petitions load failed', err);
      showError('Could not load the general petitions. Please try again.');
    } finally {
      if (inFlight.current === ctrl) setLoading(false);
    }
  }, [filters, page, showError]);

  useEffect(() => {
    load();
    return () => inFlight.current?.abort();
  }, [load]);

  const setFilter = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setPage(1);
  };
  const resetFilters = () => {
    setSearchText('');
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };
  const filtersOn = Object.values(filters).some(Boolean) || !!searchText;

  const openDetails = async (row) => {
    setSelected(row);
    try {
      const res = await apiFetch(`/general-petitions/${row.id}`);
      if (res.ok) {
        const full = await res.json();
        setSelected(prev => (prev && prev.id === row.id ? full : prev));
      }
    } catch (err) {
      console.error('General petition details failed', err);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/general-petitions/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || 'Delete failed');
      }
      showSuccess(`Petition ${deleteTarget.petitionNo} deleted.`);
      setDeleteTarget(null);
      load();
    } catch (err) {
      showError(err.message || 'Could not delete the petition.');
    } finally {
      setDeleting(false);
    }
  };

  const showDistrictFilter = districts.length > 1;
  const firstRow = (page - 1) * PAGE_SIZE;
  const rangeLabel = useMemo(() => {
    if (!result.total) return 'No records';
    return `Showing ${firstRow + 1}–${Math.min(firstRow + PAGE_SIZE, result.total)} of ${result.total.toLocaleString('en-IN')}`;
  }, [result.total, firstRow]);

  return (
    <div className="space-y-5 pb-12">
      <div className="bg-[#FFFDF7] border border-rule/70 rounded-xl p-5 shadow-soft flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-serif font-bold text-ink-text leading-tight flex items-center gap-2.5">
            <Inbox className="w-6 h-6 text-[#7A5412]" /> General Petitions
          </h1>
          <p className="text-[12.5px] text-ink-text-soft mt-1">
            ಸಾಮಾನ್ಯ ಅರ್ಜಿಗಳು · Register of general petitions · <span className="font-semibold text-ink-text">{scopeLabel}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="px-4 py-2 rounded-xl border border-[#EAD7B0] bg-[#FBF4E6] text-right">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#7A5412]">Total Petitions</div>
            <div className="font-serif text-[22px] font-bold text-ink-text leading-none tabular-nums">{loading ? '…' : result.total.toLocaleString('en-IN')}</div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}>
            <RotateCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          {canWrite && (
            <Link to="/general-petitions/new" className="btn btn-primary btn-sm">
              <Plus className="w-3.5 h-3.5" /> Add Petition
            </Link>
          )}
        </div>
      </div>

      <section className="bg-[#FFFDF7] border border-rule/70 rounded-xl p-4 shadow-soft grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
        <label className="relative lg:col-span-3">
          <Search className="w-4 h-4 text-ink-text-faint absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            className="app-input !pl-9"
            placeholder="Search petition no, petitioner, mobile, respondent…"
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
          />
        </label>
        {showDistrictFilter && (
          <select className="app-input lg:col-span-2" value={filters.districtId} onChange={e => setFilter('districtId', e.target.value)} aria-label="District">
            <option value="">All Districts</option>
            {districts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        )}
        <select className="app-input lg:col-span-2" value={filters.receivedFrom} onChange={e => setFilter('receivedFrom', e.target.value)} aria-label="Received From">
          <option value="">Received From: All</option>
          {RECEIVED_FROM.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        <select className="app-input lg:col-span-2" value={filters.allegation} onChange={e => setFilter('allegation', e.target.value)} aria-label="Allegation">
          <option value="">Allegation: All</option>
          {allegations.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        <select className="app-input lg:col-span-2" value={filters.status} onChange={e => setFilter('status', e.target.value)} aria-label="Status">
          <option value="">Status: All</option>
          {STATUSES.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
        <input
          type="text"
          inputMode="numeric"
          maxLength={4}
          className="app-input lg:col-span-1"
          placeholder="Year"
          aria-label="Year"
          value={filters.year}
          onChange={e => setFilter('year', e.target.value.replace(/\D/g, '').slice(0, 4))}
        />
        {filtersOn && (
          <button type="button" className="btn btn-secondary btn-sm self-center justify-self-start" onClick={resetFilters}>
            <X className="w-3.5 h-3.5" /> Reset
          </button>
        )}
      </section>

      <section className="bg-[#FFFDF7] border border-rule/70 rounded-xl shadow-soft overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1500px]">
            <thead className="bg-[#FAF6ED] border-b border-rule/70">
              <tr>
                <th className={th}>Sl</th>
                <th className={th}>Petition No.</th>
                <th className={th}>Date of Petition</th>
                <th className={th}>District</th>
                <th className={th}>Received From</th>
                <th className={th}>Petitioner</th>
                <th className={th}>Mobile No.</th>
                <th className={th}>Respondents</th>
                <th className={th}>Allegation</th>
                <th className={th}>Status</th>
                <th className={th}>Status Date</th>
                <th className={th}>Verification Officer</th>
                <th className={`${th} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule/50">
              {loading && result.data.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}><td colSpan={13} className="py-4 px-3"><div className="h-5 skeleton-line rounded" /></td></tr>
                ))
              ) : result.data.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-14 text-center">
                    <Inbox className="w-8 h-8 text-ink-text-faint mx-auto mb-2" />
                    <div className="text-[14px] font-semibold text-ink-text">{filtersOn ? 'No petitions match the filters' : 'No general petitions registered yet'}</div>
                    {!filtersOn && canWrite && (
                      <Link to="/general-petitions/new" className="btn btn-primary btn-sm mt-4 inline-flex">
                        <Plus className="w-3.5 h-3.5" /> Add the first petition
                      </Link>
                    )}
                  </td>
                </tr>
              ) : result.data.map((p, i) => {
                const shown = (p.respondents || []).slice(0, 3);
                const more = (p.respondents || []).length - shown.length;
                return (
                  <tr key={p.id} className="hover:bg-[#FBF8F0] cursor-pointer" onClick={() => openDetails(p)}>
                    <td className={`${td} text-ink-text-faint`}>{firstRow + i + 1}</td>
                    <td className={`${td} font-mono font-semibold text-[#000E89] whitespace-nowrap`}>{p.petitionNo}</td>
                    <td className={`${td} whitespace-nowrap`}>{fmtDay(p.petitionDate)}</td>
                    <td className={`${td} whitespace-nowrap`}>{p.district?.name}</td>
                    <td className={`${td} whitespace-nowrap`}>{p.receivedFrom}</td>
                    <td className={`${td} font-semibold text-ink-text max-w-[180px]`}>{p.petitionerName}</td>
                    <td className={`${td} font-mono whitespace-nowrap`}>{p.petitionerMobile || '—'}</td>
                    <td className={`${td} max-w-[240px]`}>
                      {shown.map(r => (
                        <div key={r.id} className="leading-snug mb-0.5">
                          <span className="font-semibold text-ink-text">{r.name}</span>
                          <span className="text-ink-text-soft"> · {r.designation}</span>
                        </div>
                      ))}
                      {more > 0 && <div className="text-[11.5px] font-semibold text-brass">+{more} more</div>}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{p.allegation}</td>
                    <td className={td}>
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${STATUS_TONE[p.status] || ''}`}>{p.status}</span>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{statusNeedsDate(p.status) ? fmtDay(p.statusDate) : '—'}</td>
                    <td className={`${td} max-w-[200px]`}>
                      <div className="font-semibold text-ink-text">{p.verificationOfficerName}</div>
                      <div className="text-[11.5px] text-ink-text-soft">{p.verificationOfficerDesignation}</div>
                    </td>
                    <td className={`${td} text-right whitespace-nowrap`} onClick={e => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button type="button" className="icon-btn" title="View" aria-label={`View ${p.petitionNo}`} onClick={() => openDetails(p)}>
                          <Eye className="w-4 h-4" />
                        </button>
                        {canWrite && (
                          <>
                            <Link to={`/general-petitions/${p.id}/edit`} className="icon-btn" title="Edit" aria-label={`Edit ${p.petitionNo}`}>
                              <Pencil className="w-4 h-4" />
                            </Link>
                            <button type="button" className="icon-btn hover:!text-brick" title="Delete" aria-label={`Delete ${p.petitionNo}`} onClick={() => setDeleteTarget(p)}>
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-rule/60 text-[12.5px] text-ink-text-soft">
          <span>{rangeLabel}</span>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <span className="font-semibold text-ink-text">Page {page} of {result.totalPages}</span>
            <button type="button" className="btn btn-secondary btn-sm" disabled={page >= result.totalPages || loading} onClick={() => setPage(p => p + 1)}>
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      <GeneralPetitionDetailsModal petition={selected} canEdit={canWrite} onClose={() => setSelected(null)} />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Petition?"
        message={deleteTarget ? `Delete general petition ${deleteTarget.petitionNo}? It will be removed from the register.` : ''}
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
        loading={deleting}
      />
    </div>
  );
}
