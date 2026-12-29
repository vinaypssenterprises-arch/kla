import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  History, ArrowRightLeft, Award, LogOut, Download, RotateCcw, RotateCw, Search, AlertCircle, ChevronRight
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useToast } from '../components/ui/ToastProvider';
import SearchableSelect from '../components/ui/SearchableSelect';
import MovementDetailsModal from '../components/officers/MovementDetailsModal';
import { myDistrictNames } from '../lib/userDistricts';
import {
  MOVEMENT_STATUS, actionLabel, actionTone, fmtDay, dayOf, destinationOf, detailOf, approvedByOf,
  searchText, exportMovementHistoryExcel
} from '../lib/movementHistory';

const STATUS_TABS = [
  { key: 'APPROVED', label: 'Executed' },
  { key: 'PENDING', label: 'Pending approval' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'ALL', label: 'All' }
];
const ACTION_OPTIONS = [
  { value: '', label: 'All Actions' },
  { value: 'TRANSFER', label: 'Internal Transfer (all)' },
  { value: 'SWAP', label: 'Mutual Swap only' },
  { value: 'RETIREMENT', label: 'Retirement' },
  { value: 'OUT_FROM_LOKAYUKTA', label: 'Relieved from Lokayukta' }
];
const PERSON_OPTIONS = [
  { value: '', label: 'Officers & Staff' },
  { value: 'officer', label: 'Officers only' },
  { value: 'staff', label: 'Staff only' }
];

const matchesAction = (e, action) => {
  if (!action) return true;
  if (action === 'SWAP') return e.kind === 'TRANSFER' && e.isSwap;
  return e.kind === action;
};

function Kpi({ icon: Icon, label, kannada, value, note, tone, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`text-left rounded-xl bg-[#FFFDF7] border shadow-soft px-5 py-4 flex items-center gap-4 transition-all hover:-translate-y-[1px] ${
        active ? 'border-[#000E89] ring-2 ring-[#000E89]/15' : 'border-rule hover:border-[#B7A876]'
      }`}
    >
      <div className={`w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0 ${tone}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11.5px] font-bold uppercase tracking-wider text-ink-text-soft">{label}</div>
        <div className="text-[11.5px] font-semibold text-brass">{kannada}</div>
        {note && <div className="text-[11.5px] text-ink-text-faint mt-0.5">{note}</div>}
      </div>
      <div className="font-serif text-[30px] font-bold text-ink-text tabular-nums leading-none">{Number(value || 0).toLocaleString('en-IN')}</div>
    </button>
  );
}

const th = 'py-3 px-3 text-left text-[11px] font-bold uppercase tracking-[0.07em] text-ink-text-soft whitespace-nowrap';
const td = 'py-3 px-3 align-top text-[12.5px]';

export default function OfficerMovementHistory() {
  const { showError, showSuccess } = useToast();
  const [searchParams] = useSearchParams();
  const isGlobalUser = localStorage.getItem('role') === 'admin' || localStorage.getItem('isHeadOffice') === '1';
  const myNames = myDistrictNames().filter(Boolean);
  const scopeLabel = isGlobalUser ? 'State-wide' : (myNames.join(', ') || localStorage.getItem('districtName') || 'My district');

  const [status, setStatus] = useState('APPROVED');
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [action, setAction] = useState(searchParams.get('action') || '');
  const [district, setDistrict] = useState('');
  const [person, setPerson] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/officers/lifecycle/history?status=${status}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Failed to load movement history');
      setEvents(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  // Districts that appear in the movements (out of or into)
  const districtOptions = useMemo(() => {
    const names = new Set();
    events.forEach(e => { if (e.fromDistrict) names.add(e.fromDistrict); if (e.toDistrict) names.add(e.toDistrict); });
    return [{ value: '', label: 'All Districts' }, ...[...names].sort().map(n => ({ value: n, label: n }))];
  }, [events]);

  // Everything but the action filter (the tiles count the actions within these)
  const baseFiltered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return events.filter(e => {
      if (needle && !searchText(e).includes(needle)) return false;
      if (district && e.fromDistrict !== district && e.toDistrict !== district) return false;
      if (person === 'officer' && e.isStaff) return false;
      if (person === 'staff' && !e.isStaff) return false;
      const day = dayOf(e.effectiveDate);
      if (from && (!day || day < from)) return false;
      if (to && (!day || day > to)) return false;
      return true;
    });
  }, [events, q, district, person, from, to]);
  const filtered = useMemo(() => baseFiltered.filter(e => matchesAction(e, action)), [baseFiltered, action]);

  const counts = useMemo(() => ({
    total: baseFiltered.length,
    transfers: baseFiltered.filter(e => e.kind === 'TRANSFER').length,
    swaps: baseFiltered.filter(e => e.kind === 'TRANSFER' && e.isSwap).length,
    retired: baseFiltered.filter(e => e.kind === 'RETIREMENT').length,
    relieved: baseFiltered.filter(e => e.kind === 'OUT_FROM_LOKAYUKTA').length
  }), [baseFiltered]);

  const narrowed = q || action || district || person || from || to;
  const reset = () => { setQ(''); setAction(''); setDistrict(''); setPerson(''); setFrom(''); setTo(''); };
  const toggleAction = (key) => setAction(prev => (prev === key ? '' : key));

  const filterLabel = [
    STATUS_TABS.find(s => s.key === status)?.label,
    action && ACTION_OPTIONS.find(a => a.value === action)?.label,
    district,
    person && PERSON_OPTIONS.find(p => p.value === person)?.label,
    (from || to) && `Effective ${from ? fmtDay(from) : '…'} to ${to ? fmtDay(to) : '…'}`,
    q && `Search "${q.trim()}"`
  ].filter(Boolean).join(' · ');

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportMovementHistoryExcel(filtered, { scopeLabel, filterLabel });
      showSuccess(`Excel downloaded — ${filtered.length} movement${filtered.length === 1 ? '' : 's'}.`);
    } catch (err) {
      console.error('Movement history export error', err);
      showError('Failed to export movement history.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <div className="bg-[#FFFDF7] border border-rule/70 rounded-xl p-5 shadow-soft flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-serif font-bold text-ink-text leading-tight flex items-center gap-2.5">
            <History className="w-6 h-6 text-brass" /> Movement History
          </h1>
          <p className="text-[12.5px] text-ink-text-soft mt-1">
            ಚಲನವಲನ ಇತಿಹಾಸ · Internal transfers, mutual swaps, retirements and relieving from Lokayukta, with the order details ·{' '}
            <span className="font-semibold text-ink-text">{scopeLabel}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}>
            <RotateCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" className="btn btn-excel btn-sm" onClick={handleExport} disabled={loading || exporting || filtered.length === 0}>
            <Download className="w-3.5 h-3.5" /> {exporting ? 'Exporting…' : 'Export Excel'}
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Kpi icon={History} label="All Movements" kannada="ಒಟ್ಟು ಚಲನವಲನ" value={counts.total} tone="bg-[#F1ECDF] text-[#7A5A1E]"
          active={!action} onClick={() => setAction('')} />
        <Kpi icon={ArrowRightLeft} label="Internal Transfers" kannada="ಆಂತರಿಕ ವರ್ಗಾವಣೆ" value={counts.transfers} tone="bg-[#E7EDFB] text-[#000E89]"
          note={counts.swaps ? `of which ${counts.swaps} mutual swap${counts.swaps === 1 ? '' : 's'}` : undefined}
          active={action === 'TRANSFER'} onClick={() => toggleAction('TRANSFER')} />
        <Kpi icon={Award} label="Retirements" kannada="ನಿವೃತ್ತಿ" value={counts.retired} tone="bg-amber-50 text-amber-800"
          active={action === 'RETIREMENT'} onClick={() => toggleAction('RETIREMENT')} />
        <Kpi icon={LogOut} label="Relieved from Lokayukta" kannada="ಲೋಕಾಯುಕ್ತದಿಂದ ನಿರ್ಗಮನ" value={counts.relieved} tone="bg-rose-50 text-rose-800"
          active={action === 'OUT_FROM_LOKAYUKTA'} onClick={() => toggleAction('OUT_FROM_LOKAYUKTA')} />
      </section>

      <section className="bg-[#FFFDF7] border border-rule/70 rounded-xl p-4 shadow-soft flex flex-col gap-3">
        <div className="flex items-center gap-1.5 bg-[#FAF6ED] border border-rule/60 p-1 rounded-lg self-start flex-wrap">
          {STATUS_TABS.map(s => (
            <button
              key={s.key}
              type="button"
              onClick={() => setStatus(s.key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                status === s.key ? 'bg-[#000E89] text-white shadow-xs' : 'text-ink-text-soft hover:text-ink-text hover:bg-parchment'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-ink-text-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              className="app-input !pl-9"
              placeholder="Search name, KGID, order no…"
              title="Searches name, KGID, mobile, designation, districts, new post, order no. and remarks"
              value={q}
              onChange={e => setQ(e.target.value)}
            />
          </div>
          <SearchableSelect className="w-auto min-w-[200px]" value={action} onChange={setAction} options={ACTION_OPTIONS} label="Filter by Action" />
          <SearchableSelect className="w-auto min-w-[180px]" value={district} onChange={setDistrict} options={districtOptions} label="Filter by District" />
          <SearchableSelect className="w-auto min-w-[170px]" value={person} onChange={setPerson} options={PERSON_OPTIONS} label="Officers or Staff" />
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">Effective From</span>
            <input type="date" className="app-input !py-2" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">Effective To</span>
            <input type="date" className="app-input !py-2" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
          </label>
          <button type="button" className="btn btn-secondary" onClick={reset} disabled={!narrowed}>
            <RotateCcw className="w-[15px] h-[15px]" /> Reset
          </button>
        </div>
      </section>

      {error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center text-rose-800">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-rose-600" />
          <h3 className="font-serif font-bold text-base">{error}</h3>
          <button type="button" onClick={load} className="mt-3 btn btn-secondary btn-sm"><RotateCw className="w-3.5 h-3.5" /> Retry</button>
        </div>
      ) : loading ? (
        <div className="h-72 skeleton-card rounded-xl" />
      ) : (
        <section className="bg-[#FFFDF7] border border-rule rounded-xl shadow-soft overflow-hidden">
          <div className="px-5 py-3 border-b border-rule/70 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-[13px] font-semibold text-ink-text">
              {filtered.length.toLocaleString('en-IN')} movement{filtered.length === 1 ? '' : 's'}
              {narrowed ? <span className="font-normal text-ink-text-soft"> · filtered</span> : null}
            </span>
            <span className="text-[11.5px] text-ink-text-soft">Newest first, by effective date · click a row for every detail</span>
          </div>
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-[13px] text-ink-text-faint italic">
              {events.length === 0
                ? (status === 'APPROVED' ? 'No transfers, retirements or relieving recorded yet.' : 'No movements with this status.')
                : 'No movements match these filters.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[1280px]">
                <thead>
                  <tr className="bg-[#F5F2E9] border-b border-[#D8CEB2]">
                    <th className={`${th} text-center w-12`}>Sl</th>
                    <th className={th}>Effective Date</th>
                    <th className={th}>Action</th>
                    <th className={th}>Name</th>
                    <th className={th}>KGID No.</th>
                    <th className={th}>Designation</th>
                    <th className={th}>From District</th>
                    <th className={th}>To</th>
                    <th className={th}>New Post / Details</th>
                    <th className={th}>Order No.</th>
                    <th className={th}>Order Date</th>
                    {status !== 'APPROVED' && <th className={th}>Status</th>}
                    <th className={th}>Approved By</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule/50">
                  {filtered.map((e, i) => (
                    <tr
                      key={e.id}
                      onClick={() => setSelected(e)}
                      onKeyDown={ev => { if (ev.key === 'Enter') setSelected(e); }}
                      tabIndex={0}
                      className="cursor-pointer hover:bg-[#F9F6EE] focus:bg-[#F4F7FD] focus:outline-none transition-colors"
                    >
                      <td className={`${td} text-center font-mono text-ink-text-soft`}>{i + 1}</td>
                      <td className={`${td} font-mono whitespace-nowrap font-semibold text-ink-text`}>{fmtDay(e.effectiveDate) || '—'}</td>
                      <td className={td}>
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap ${actionTone(e)}`}>{actionLabel(e)}</span>
                      </td>
                      <td className={`${td} font-semibold text-ink-text`}>
                        {e.officerName || '—'}
                        {e.isStaff && <span className="ml-1.5 text-[10px] font-bold uppercase tracking-wide text-ink-text-soft border border-rule rounded px-1 py-px align-middle">Staff</span>}
                      </td>
                      <td className={`${td} font-mono text-ink-text-soft whitespace-nowrap`}>{e.kgidNumber || '—'}</td>
                      <td className={`${td} text-ink-text max-w-[220px]`}>{e.designation || '—'}</td>
                      <td className={`${td} text-ink-text whitespace-nowrap`}>{e.fromDistrict || '—'}</td>
                      <td className={`${td} text-ink-text font-semibold max-w-[200px]`}>{destinationOf(e) || '—'}</td>
                      <td className={`${td} text-ink-text-soft max-w-[240px]`}>{detailOf(e) || '—'}</td>
                      <td className={`${td} font-mono text-ink-text max-w-[200px]`}>
                        <span className="line-clamp-2 break-words" title={e.orderNumber}>{e.orderNumber || '—'}</span>
                      </td>
                      <td className={`${td} font-mono whitespace-nowrap text-ink-text-soft`}>{fmtDay(e.orderDate) || '—'}</td>
                      {status !== 'APPROVED' && (
                        <td className={td}>
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${MOVEMENT_STATUS[e.status]?.tone || ''}`}>
                            {MOVEMENT_STATUS[e.status]?.label || e.status}
                          </span>
                        </td>
                      )}
                      <td className={`${td} text-ink-text-soft`}>{approvedByOf(e) || '—'}</td>
                      <td className={`${td} text-ink-text-faint`}><ChevronRight className="w-4 h-4" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <MovementDetailsModal event={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
