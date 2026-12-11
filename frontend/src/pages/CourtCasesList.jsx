import React, { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search, Plus, Eye, Pencil, Download, RotateCcw, MapPin, Landmark, AlertTriangle, X, FileDown, ChevronDown, ChevronUp, ArrowUpDown, ArrowUp, ArrowDown,
  Layers, Scale, Gavel
} from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, visibleDistricts, myDistrictNames } from '../lib/userDistricts';
import { exportCourtCasesToExcel, exportCourtCaseToPdf } from '../lib/exports';
import {
  HC_BENCHES, STATUS_META, PENDING, caseStaySummary, stayCoverageLabel, agoStayStatus, petitionLabel,
  daysBetween, formatDuration, formatCaseDate, fetchCourtCaseAnalytics, CASE_TYPES
} from '../lib/courtCases';

const PAGE_SIZE = 15;
// AGOs shown per case before "+N more" (as respondents in the petitions register)
const AGO_PREVIEW = 3;

const agoTone = (st) => (
  st === 'Quashed' || st === 'Quash'
    ? 'bg-[#FCECEB] text-[#B3261E] border-[#F2C3C0]'
    : st === 'Stay'
      ? 'bg-[#FEF6E7] text-[#9A6700] border-[#F2D388]'
      : st === 'Charge Sheeted'
        ? 'bg-[#EEF2FB] text-[#000E89] border-[#CBD8EF]'
        : 'bg-[#F3EFE6] text-ink-text-soft border-rule/80'
);
// Stay / vacated / quashed — colours as on the case page, always with the text label
const stayTone = (st) => (
  st === 'Vacated'
    ? 'bg-[#E8F2FA] text-[#1D6FA8] border-[#BBD8EE]'
    : st === 'Quash'
      ? 'bg-[#FCECEB] text-[#B3261E] border-[#F2C3C0]'
      : 'bg-[#FEF6E7] text-[#9A6700] border-[#F2D388]'
);
// sppName, scStatus, ptStage, judgementResult, agoStatus, invAge, attention and the keys after
// them have no dropdown here but arrive from dashboard and report links (shown in the drill-down banner)
const FILTER_KEYS = [
  'districtId', 'ioName', 'caseStage', 'caseType', 'hcBench', 'hcStatus', 'sppName', 'stayType', 'scStatus', 'attention', 'ptStage', 'judgementResult', 'agoStatus', 'invAge',
  'courtName', 'department', 'subDepartment', 'counselInfo', 'parawise', 'hearing', 'clcOpinion', 'appealToSc', 'petitionType'
];
// Follow-up recorded against a High Court petition (Stay report)
const PETITION_FOLLOW_UP = {
  counselInfo: 'Information about Counsel',
  parawise: 'Parawise remarks',
  hearing: 'Hearing',
  clcOpinion: 'Opinion of CLC',
  appealToSc: 'Petitioner appeal to Supreme Court',
  petitionType: 'Petition type'
};

const ATTENTION_LABELS = {
  sppNotInformed: 'Stays where the counsel has not yet informed the I.O',
  hearingOverdue: 'Stays whose next hearing date has passed',
  hearingUpcoming: 'Petitions with a hearing in the next 30 days',
  noStage: 'Cases without a stage of the case',
  ptStageMissing: 'Cases in trial (PT) without the stage of the PT',
  courtMissing: 'Cases in trial (PT) without the court name or CC No',
  firDateMissing: 'Cases without the FIR registration date',
  firDateWrong: 'Cases with a wrong year in the FIR date',
  firDateIssue: 'Cases without an FIR date or with a wrong year in it',
  investigationOver2y: 'Cases under investigation for more than 2 years since the FIR'
};
const INV_AGE_LABELS = {
  lt1y: 'under 1 year', '1to2y': '1–2 years', '2to5y': '2–5 years', '5plus': 'over 5 years', na: 'FIR date missing or wrong'
};
const SC_LABELS = { filed: 'SLP filed', Vacated: 'SC vacated', Quash: 'SC quashed' };
const HC_LABELS = { [PENDING]: 'Stay', Vacated: 'Stay vacated', Quash: 'Quashed' };

// Quick views above the filters; each sets caseStage / hcStatus / scStatus and clears the other two
const VIEW_KEYS = ['caseStage', 'hcStatus', 'scStatus'];
const VIEWS = [
  { id: 'all', label: 'All Cases', icon: Layers, color: '#000E89', params: {}, count: c => c.total },
  { id: 'ui', label: 'Under Investigation', icon: Search, color: '#4F67C9', params: { caseStage: 'Under investigation' }, count: c => c.stages?.ui },
  { id: 'pt', label: 'PT (Trial)', icon: Scale, color: '#0B6E4F', params: { caseStage: 'PT' }, count: c => c.stages?.pt },
  { id: 'hc', label: 'High Court Cases', icon: Landmark, color: '#9A6700', params: { hcStatus: 'any' }, count: c => c.stayCases },
  { id: 'sc', label: 'Supreme Court Cases', icon: Gavel, color: '#7E2A34', params: { scStatus: 'filed' }, count: c => c.scCases }
];
const viewMatches = (v, filters) => VIEW_KEYS.every(k => (filters[k] || '') === (v.params[k] || ''));

// Plain-language chips for the drill-down filters that have no dropdown
function drillDownChips(filters) {
  const chips = [];
  // Stages other than the two quick views (Under investigation, PT) come only from report links
  if (filters.caseStage && !['Under investigation', 'PT'].includes(filters.caseStage)) {
    chips.push({ key: 'caseStage', label: filters.caseStage === '__none' ? 'Stage of the case not recorded' : `Stage of the case: ${filters.caseStage}` });
  }
  if (filters.caseType === '__none') chips.push({ key: 'caseType', label: 'Type of case not recorded' });
  if (filters.stayType) chips.push({ key: 'stayType', label: `Stay type: ${filters.stayType}` });
  if (filters.attention) chips.push({ key: 'attention', label: ATTENTION_LABELS[filters.attention] || filters.attention });
  if (filters.invAge) chips.push({ key: 'invAge', label: `Under investigation · ${INV_AGE_LABELS[filters.invAge] || filters.invAge} since FIR` });
  if (filters.ptStage) chips.push({ key: 'ptStage', label: filters.ptStage === '__none' ? 'Stage of the PT not recorded' : `Stage of the PT: ${filters.ptStage}` });
  if (filters.judgementResult) chips.push({ key: 'judgementResult', label: `Judgement: ${filters.judgementResult}` });
  if (filters.agoStatus) chips.push({ key: 'agoStatus', label: `Has an AGO with status: ${filters.agoStatus === 'Stay' ? 'Stay' : filters.agoStatus}` });
  if (filters.sppName) chips.push({ key: 'sppName', label: filters.sppName === '__none' ? 'Spl PP not recorded' : `Spl PP: ${filters.sppName}` });
  if (filters.courtName) chips.push({ key: 'courtName', label: filters.courtName === '__none' ? 'Court not recorded' : `Court: ${filters.courtName}` });
  if (filters.department) chips.push({ key: 'department', label: filters.department === '__none' ? 'Has an AGO without a department' : `Department: ${filters.department}` });
  if (filters.subDepartment) chips.push({ key: 'subDepartment', label: `Sub department: ${filters.subDepartment}` });
  Object.entries(PETITION_FOLLOW_UP).forEach(([key, label]) => {
    if (filters[key]) chips.push({ key, label: `${label}: ${filters[key] === '__none' ? 'not recorded' : filters[key]}` });
  });
  if (filters.hcStatus && filters.hcStatus !== 'any') chips.push({ key: 'hcStatus', label: `High Court: ${HC_LABELS[filters.hcStatus] || filters.hcStatus}` });
  if (filters.scStatus && filters.scStatus !== 'filed') chips.push({ key: 'scStatus', label: SC_LABELS[filters.scStatus] || `SC: ${filters.scStatus}` });
  return chips;
}

export default function CourtCasesList() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showError, showSuccess } = useToast();

  const role = localStorage.getItem('role');
  const currentUserId = localStorage.getItem('userId');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  const isGlobalUser = role === 'admin' || isHeadOffice;
  // Admin / Head Office, or a district user with several districts, choose a district
  const canPick = !isSingleDistrictUser();
  const userDistrictName = localStorage.getItem('districtName') || '';

  // Dashboard / report drill-downs arrive as query params
  const [filters, setFilters] = useState(() => Object.fromEntries(FILTER_KEYS.map(k => [k, searchParams.get(k) || ''])));
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [page, setPage] = useState(1);
  // FIR date sort: '' = newest entries first (default), 'desc' = latest FIR first, 'asc' = oldest FIR first
  const [firSort, setFirSort] = useState(['asc', 'desc'].includes(searchParams.get('firSort')) ? searchParams.get('firSort') : '');
  const cycleFirSort = () => setFirSort(v => (v === '' ? 'desc' : v === 'desc' ? 'asc' : ''));
  const sortParams = firSort ? { sortBy: 'firRegDate', sortDir: firSort } : {};
  const [cases, setCases] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState(null);
  const [districts, setDistricts] = useState([]);
  const [ioNames, setIoNames] = useState([]);

  const setFilter = (key, value) => setFilters(f => ({ ...f, [key]: value }));

  // Cases whose full AGO list is open
  const [expanded, setExpanded] = useState({});
  const toggleExpand = (id) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

  /* An AGO's name and designation can wrap onto two lines; give the status and stay cells on
   * that line the same height so every badge stays beside its AGO. */
  const tableRef = useRef(null);
  const syncAgoRows = useCallback(() => {
    const root = tableRef.current;
    if (!root) return;
    const cells = [...root.querySelectorAll('[data-ago-row], [data-ago-align]')];
    cells.forEach(el => { el.style.minHeight = ''; });
    const key = (el) => el.dataset.agoRow || el.dataset.agoAlign;
    const heights = new Map();
    cells.forEach(el => heights.set(key(el), Math.max(heights.get(key(el)) || 0, Math.ceil(el.getBoundingClientRect().height))));
    cells.forEach(el => { el.style.minHeight = `${heights.get(key(el))}px`; });
  }, []);
  useLayoutEffect(() => { syncAgoRows(); }, [cases, expanded, loading, syncAgoRows]);
  useEffect(() => {
    let frame = 0;
    const onResize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(syncAgoRows); };
    window.addEventListener('resize', onResize);
    document.fonts?.ready.then(syncAgoRows).catch(() => {});
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', onResize); };
  }, [syncAgoRows]);

  const downloadSummary = async (c) => {
    try {
      showSuccess(`Downloading summary for ${c.crimeNo}…`);
      await exportCourtCaseToPdf(c);
    } catch (err) {
      console.error('Summary PDF failed', err);
      showError('Failed to create the summary PDF.');
    }
  };

  useEffect(() => {
    const activeOnly = (d) => (Array.isArray(d) ? d.filter(x => x.isActive) : []);
    if (canPick) apiFetch('/districts').then(r => r.json()).then(d => setDistricts(visibleDistricts(activeOnly(d)))).catch(() => {});
  }, [canPick]);

  // IO names on record in the chosen district(s)
  useEffect(() => {
    const qs = filters.districtId ? `?districtId=${filters.districtId}` : '';
    apiFetch(`/court-cases/meta/io-names${qs}`).then(r => (r.ok ? r.json() : [])).then(setIoNames).catch(() => setIoNames([]));
  }, [filters.districtId]);

  // Status tab counts follow the district filter
  useEffect(() => {
    fetchCourtCaseAnalytics(filters.districtId).then(d => setCounts(d.totals)).catch(() => setCounts(null));
  }, [filters.districtId]);

  const fetchCases = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (search) params.set('search', search);
    Object.entries(sortParams).forEach(([k, v]) => params.set(k, v));
    Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });

    apiFetch(`/court-cases?${params.toString()}`)
      .then(res => (res.ok ? res.json() : Promise.reject()))
      .then(data => {
        setCases(data.data);
        setTotal(data.total);
        setTotalPages(data.totalPages);
      })
      .catch(err => console.error('Failed to load court cases', err))
      .finally(() => setLoading(false));
  }, [page, search, filters, firSort]);

  useEffect(() => {
    const timer = setTimeout(fetchCases, 250);
    return () => clearTimeout(timer);
  }, [fetchCases]);

  useEffect(() => { setPage(1); }, [search, filters, firSort]);

  const resetFilters = () => {
    setSearch('');
    setFilters(Object.fromEntries(FILTER_KEYS.map(k => [k, ''])));
  };

  const handleExport = async () => {
    try {
      const scope = filters.districtId ? (districts.find(d => d.id === filters.districtId)?.name || 'Selected District') : (isGlobalUser ? 'State-wide' : canPick ? myDistrictNames().join(', ') : `${userDistrictName} District`);
      await exportCourtCasesToExcel({ search, ...filters, ...sortParams }, scope);
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export court cases to Excel.');
    }
  };

  const applyView = (v) => setFilters(f => ({ ...f, ...Object.fromEntries(VIEW_KEYS.map(k => [k, v.params[k] || ''])) }));
  const hasFilters = search || Object.values(filters).some(Boolean);

  return (
    <div>
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2 className="text-[19px] font-serif font-semibold text-ink-text leading-tight">Case Details — All Cases</h2>
          <p className="text-[12.5px] text-ink-text-soft">{total} case{total === 1 ? '' : 's'} {hasFilters ? 'match the filters' : 'on record'}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-excel btn-sm" onClick={handleExport}>
            <Download className="w-[15px] h-[15px]" />
            Export
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/court-cases/new')}>
            <Plus className="w-4 h-4" strokeWidth={2.3} />
            Add Case
          </button>
        </div>
      </div>

      {/* Quick views — slim tiles; the count fades in once when it loads or changes */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 mb-3">
        {VIEWS.map(v => {
          const active = viewMatches(v, filters);
          const count = counts ? (v.count(counts) || 0) : null;
          const Icon = v.icon;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => applyView(v)}
              aria-pressed={active}
              className={`relative flex items-center gap-2 pl-3 pr-3 py-1.5 rounded-lg border text-left transition-colors duration-150 overflow-hidden ${
                active ? 'text-white shadow-sm' : 'bg-white text-ink-text border-rule/80 hover:border-[#C9BE9F] hover:bg-[#FFFDF7]'
              }`}
              style={active ? { backgroundColor: v.color, borderColor: v.color } : undefined}
            >
              {!active && <span className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ backgroundColor: v.color }} />}
              <span
                className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0"
                style={active ? { backgroundColor: 'rgba(255,255,255,0.16)' } : { backgroundColor: `${v.color}12`, color: v.color }}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span className={`flex-1 min-w-0 text-[10.5px] font-bold uppercase tracking-[0.05em] leading-tight ${active ? 'text-white/85' : 'text-ink-text-soft'}`}>{v.label}</span>
              <span
                key={count === null ? 'loading' : count}
                className={`font-serif text-[18px] font-bold leading-none tabular-nums flex-shrink-0 ${active ? 'text-white' : 'text-ink-text'}`}
                style={{ animation: 'popIn .35s cubic-bezier(.16, 1, .3, 1)' }}
              >
                {count === null ? '—' : count.toLocaleString('en-IN')}
              </span>
            </button>
          );
        })}
      </div>

      {drillDownChips(filters).length > 0 && (
        <div className="mb-4 flex flex-col gap-1.5">
          {drillDownChips(filters).map(ch => (
            <div key={ch.key} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[12.5px] font-semibold text-amber-900">
              <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 flex-shrink-0" /> Showing: {ch.label}</span>
              <button type="button" onClick={() => setFilter(ch.key, '')} className="inline-flex items-center gap-1 hover:underline flex-shrink-0">
                <X className="w-3.5 h-3.5" /> Clear
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(220px,1.6fr)_repeat(4,minmax(140px,1fr))_auto] gap-2 mb-3 items-center [&_.app-input]:!py-2 [&_.app-input]:!min-h-0">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-text-faint pointer-events-none" />
          <input
            type="text"
            className="app-input pl-[38px]"
            placeholder="Search crime no, complainant, AGO, section, I.O…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {!canPick ? (
          <span className="font-mono text-xs font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-3 py-2.5 rounded-lg inline-flex items-center gap-1.5 truncate">
            <MapPin className="w-3.5 h-3.5 text-brass flex-shrink-0" />
            {userDistrictName}
          </span>
        ) : (
          <SearchableSelect
            className="w-full"
            value={filters.districtId}
            onChange={(val) => setFilters(f => ({ ...f, districtId: val, ioName: '' }))}
            options={[{ value: '', label: isGlobalUser ? 'All Districts' : 'All My Districts' }, ...districts.map(d => ({ value: d.id, label: d.name }))]}
            label="Filter by District"
          />
        )}
        <SearchableSelect
          className="w-full"
          value={filters.ioName}
          onChange={(val) => setFilter('ioName', val)}
          options={[
            { value: '', label: 'All I.O Names' },
            ...ioNames.map(io => ({ value: io.name, label: `${io.name}${io.designation ? ` (${io.designation})` : ''} · ${io.count}` })),
            ...(filters.ioName && !ioNames.some(io => io.name === filters.ioName) ? [{ value: filters.ioName, label: filters.ioName }] : [])
          ]}
          label="Filter by I.O Name"
        />
        <SearchableSelect
          className="w-full"
          value={filters.caseType}
          onChange={(val) => setFilter('caseType', val)}
          options={[{ value: '', label: 'All Case Types' }, ...CASE_TYPES.map(t => ({ value: t, label: t }))]}
          label="Filter by Type"
        />
        <SearchableSelect
          className="w-full"
          value={filters.hcBench}
          onChange={(val) => setFilter('hcBench', val)}
          options={[{ value: '', label: 'All Benches' }, ...HC_BENCHES.map(b => ({ value: b, label: `${b} Bench` }))]}
          label="Filter by Bench"
        />
        <button type="button" className="btn btn-secondary justify-center" onClick={resetFilters} title="Reset filters">
          <RotateCcw className="w-[15px] h-[15px]" />
          Reset
        </button>
      </section>

      {loading ? (
        <div className="h-72 skeleton-card rounded-xl" />
      ) : cases.length === 0 ? (
        <div className="flex flex-col items-center text-center py-20 px-5 bg-[#FFFDF7] border border-rule rounded-m shadow-soft">
          <Landmark className="w-[52px] h-[52px] text-ink-text-faint mb-[18px]" strokeWidth={1.5} />
          <h3 className="text-[19px] text-ink-text mb-2 font-serif">No cases found</h3>
          <p className="text-[13.5px] text-ink-text-soft mb-6 max-w-[360px]">
            {hasFilters ? 'No cases match these filters.' : 'Register the first case to start the Case Details register.'}
          </p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/court-cases/new')}>
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.3} />
            Add Case
          </button>
        </div>
      ) : (
        <>
          {/* Fixed layout: columns share the width and text wraps, so the whole row fits on screen.
              It scrolls sideways only on narrow screens (below 1240px). */}
          <section className="bg-white border border-[#C9D6F0] rounded-m overflow-hidden shadow-soft flex flex-col">
            <div ref={tableRef} className="overflow-auto max-h-[calc(100vh-275px)] min-h-[380px]">
              <table className="data-table cc-table !overflow-visible !rounded-none w-full min-w-[1240px] table-fixed [&_thead_th]:px-2 [&_thead_th]:py-2.5 [&_thead_th]:text-[10px] [&_thead_th]:tracking-[0.05em] [&_thead_th]:leading-tight [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_td]:!px-2 [&_thead_th]:!bg-[#EAF0FB] [&_thead_th]:!text-[#13266F] [&_thead_th]:!border-b [&_thead_th]:!border-[#C9D6F0] [&_td]:!border-[#E4EAF6] [&_tbody_tr]:!bg-white [&_tbody_tr:nth-child(even)]:!bg-[#F6F8FD] [&_tbody_tr:hover]:!bg-[#E9F0FF]">
                <colgroup>
                  <col className="w-[62px]" />
                  <col className="w-[7.5%]" />
                  <col className="w-[11%]" />
                  <col className="w-[6.5%]" />
                  <col className="w-[5.5%]" />
                  <col className="w-[10%]" />
                  <col className="w-[8.5%]" />
                  <col className="w-[7%]" />
                  <col className="w-[8%]" />
                  <col className="w-[12%]" />
                  <col className="w-[7%]" />
                  <col className="w-[9.5%]" />
                  <col className="w-[7.5%]" />
                </colgroup>
                <thead>
                  <tr>
                    <th className="text-center">#</th>
                    <th>District</th>
                    <th>Crime No</th>
                    <th aria-sort={firSort === 'asc' ? 'ascending' : firSort === 'desc' ? 'descending' : 'none'}>
                      <button
                        type="button"
                        onClick={cycleFirSort}
                        className={`group inline-flex items-center gap-1.5 uppercase tracking-[0.06em] font-black text-left ${firSort ? 'text-[#000E89]' : 'text-ink-text'} hover:text-[#000E89]`}
                        title={firSort === '' ? 'Sort by FIR date — latest first' : firSort === 'desc' ? 'Sort by FIR date — oldest first' : 'Clear FIR date sort'}
                      >
                        <span className="leading-tight">FIR Date{firSort && <span className="block text-[9px] tracking-[0.03em] font-bold text-[#000E89]/70 normal-case">{firSort === 'desc' ? 'Latest first' : 'Oldest first'}</span>}</span>
                        <span className={`w-6 h-6 rounded-md border inline-flex items-center justify-center flex-shrink-0 transition-colors ${firSort ? 'bg-[#000E89] text-white border-[#000E89]' : 'bg-white text-ink-text-soft border-rule group-hover:border-[#000E89]'}`}>
                          {firSort === 'desc' ? <ArrowDown className="w-3.5 h-3.5" /> : firSort === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowUpDown className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    </th>
                    <th>Type of Case</th>
                    <th>Act &amp; Section</th>
                    <th>I.O Name</th>
                    <th>Stage of the Case</th>
                    <th>Complainant</th>
                    <th>AGOs</th>
                    <th className="text-center">AGO Status</th>
                    <th>High Court Stay</th>
                    <th>Supreme Court</th>
                  </tr>
                </thead>
                <tbody>
                  {cases.map((c, idx) => {
                    const stay = caseStaySummary(c);
                    const petitions = stay.petitions;
                    const coverage = stayCoverageLabel(stay);
                    const scPetitions = petitions.filter(p => p.scPetitionNo);
                    const canEdit = role === 'admin' || c.createdById === currentUserId;
                    const agos = c.agos || [];
                    const hasMore = agos.length > AGO_PREVIEW;
                    const isExpanded = !!expanded[c.id];
                    const shownAgos = hasMore && !isExpanded ? agos.slice(0, AGO_PREVIEW) : agos;
                    const actList = c.actSections?.length
                      ? c.actSections
                      : (c.act || c.section || c.sectionOfLaw ? [{ act: c.act, section: c.section || c.sectionOfLaw }] : []);
                    // One line per act with all its sections: "PC Act 1988 — 7(a), 13(1)(d)"
                    const actGroups = [];
                    actList.forEach(a => {
                      const name = (a.act || '').trim() || 'Act not entered';
                      let g = actGroups.find(x => x.act === name);
                      if (!g) { g = { act: name, sections: [] }; actGroups.push(g); }
                      if (a.section && !g.sections.includes(a.section)) g.sections.push(a.section);
                    });

                    // Footer under the per-AGO cells: the "+N more" toggle in the AGO column, a filler elsewhere
                    const moreFooter = (withButton) => hasMore && (
                      <div className="h-[28px] bg-[#FAF6EC]/80 border-t border-[#E2D9C2] flex items-center justify-center">
                        {withButton ? (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); toggleExpand(c.id); }}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold text-[#000E89] hover:bg-[#000E89] hover:text-white transition-all shadow-xs border border-[#CBD8EF] bg-white"
                          >
                            {isExpanded
                              ? <><ChevronUp className="w-3 h-3" /> Show less</>
                              : <>+{agos.length - AGO_PREVIEW} more <ChevronDown className="w-3 h-3" /></>}
                          </button>
                        ) : (
                          <span className="text-[10px] text-ink-text-faint/60 font-mono italic">{isExpanded ? '—' : `+${agos.length - AGO_PREVIEW}`}</span>
                        )}
                      </div>
                    );
                    const noAgo = (
                      <div className="min-h-[34px] px-2.5 py-1.5 flex items-center text-[11.5px] text-ink-text-faint italic font-mono">—</div>
                    );
                    const dash = <span className="text-ink-text-faint">—</span>;

                    return (
                      <tr key={c.id} onClick={() => navigate(`/court-cases/${c.id}`)} className="cursor-pointer">
                        {/* Number with edit / summary PDF below */}
                        <td onClick={e => e.stopPropagation()} className="text-center align-top px-1 py-2">
                          <div className="flex flex-col items-center gap-1">
                            <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1 rounded-md bg-[#000E89] text-white font-mono font-bold text-[11px] shadow-xs">
                              {(page - 1) * PAGE_SIZE + idx + 1}
                            </span>
                            <div className="flex items-center gap-1">
                            <button
                              type="button"
                              className="w-6 h-6 rounded-md inline-flex items-center justify-center border bg-[#F4F7FC] hover:bg-[#000E89] text-[#000E89] hover:text-white border-[#CBD8EF] transition-all"
                              title={canEdit ? 'Edit case' : 'View case'}
                              aria-label={canEdit ? `Edit ${c.crimeNo}` : `View ${c.crimeNo}`}
                              onClick={() => navigate(canEdit ? `/court-cases/${c.id}/edit` : `/court-cases/${c.id}`)}
                            >
                              {canEdit ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              className="w-6 h-6 rounded-md inline-flex items-center justify-center border border-emerald-300 hover:border-emerald-600 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white shadow-2xs active:scale-90 transition-all"
                              title={`Summary Download (PDF) - ${c.crimeNo}`}
                              aria-label={`Summary PDF ${c.crimeNo}`}
                              onClick={() => downloadSummary(c)}
                            >
                              <FileDown className="w-3.5 h-3.5" />
                            </button>
                            </div>
                          </div>
                        </td>

                        {/* District */}
                        <td className="align-top py-2.5 px-2.5">
                          <div className="text-[12px] font-semibold text-ink-text leading-snug break-words">{c.district?.name || '—'}</div>
                        </td>

                        {/* Crime No — breaks only after a "/" when the column is narrow */}
                        <td className="align-top py-2.5 px-2.5">
                          <span className="inline-block font-mono text-[11px] font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-1 py-0.5 rounded leading-snug" title={c.crimeNo}>
                            {(c.crimeNo || '').split('/').map((part, i, all) => (
                              <React.Fragment key={i}>{part}{i < all.length - 1 && <>/<wbr /></>}</React.Fragment>
                            ))}
                          </span>
                        </td>

                        {/* FIR date */}
                        <td className="align-top py-2.5 px-2.5">
                          <span className={`text-[12px] tabular-nums whitespace-nowrap ${firSort ? 'text-[#000E89] font-bold' : 'text-ink-text font-medium'}`}>
                            {c.firRegDate ? formatCaseDate(c.firRegDate) : <span className="text-ink-text-faint">—</span>}
                          </span>
                        </td>

                        {/* Type of case */}
                        <td className="align-top py-2.5 px-2.5">
                          {c.caseType
                            ? <span className="inline-block text-[11px] font-semibold px-1.5 py-0.5 rounded border bg-slate-50 text-slate-700 border-slate-200 leading-tight">{c.caseType}</span>
                            : <span className="text-ink-text-faint">—</span>}
                        </td>

                        {/* Act & Section — every act with all its sections */}
                        <td className="align-top py-2.5 px-2.5">
                          {actGroups.length ? (
                            <div className="space-y-1.5">
                              {actGroups.map(g => (
                                <div key={g.act} className="leading-snug">
                                  <div className="text-[11px] leading-[1.3] font-medium text-ink-text break-words">{g.act}</div>
                                  {g.sections.length > 0 && (
                                    <div className="text-[11px] font-mono text-[#000E89] break-words">Sec {g.sections.join(', ')}</div>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : dash}
                        </td>

                        {/* I.O */}
                        <td className="align-top py-2.5 px-2.5">
                          {c.ioName ? (
                            <>
                              <div className="text-[12.5px] font-semibold text-ink-text break-words leading-snug">{c.ioName}</div>
                              {c.ioDesignation && <div className="text-[10.5px] text-ink-text-soft break-words leading-snug mt-0.5">{c.ioDesignation}</div>}
                            </>
                          ) : dash}
                        </td>

                        {/* Stage of the case (and of the PT) */}
                        <td className="align-top py-2.5 px-2.5">
                          {c.caseStage ? (
                            <div className="font-semibold text-[12.5px] text-[#000E89] leading-snug">{c.caseStage}</div>
                          ) : <span className="text-[11.5px] text-ink-text-faint italic">Not recorded</span>}
                          {c.caseStage === 'PT' && c.ptStage && (
                            <div className="text-[11px] text-ink-text-soft mt-0.5 leading-snug">
                              {c.ptStage}
                              {c.judgementResult && (
                                <span className={`font-bold ${c.judgementResult === 'Conviction' ? 'text-brick' : 'text-[#17683F]'}`}> · {c.judgementResult}</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Complainant */}
                        <td className="align-top py-2.5 px-2.5">
                          {c.complainantName ? (
                            <div className="font-semibold text-ink-text text-[12.5px] leading-snug break-words line-clamp-4" title={c.complainantName}>{c.complainantName}</div>
                          ) : dash}
                        </td>

                        {/* AGOs, one line each */}
                        <td className="p-0 align-top">
                          <div className="divide-y divide-[#E2D9C2]">
                            {shownAgos.length ? shownAgos.map((a, i) => (
                              <div
                                key={a.id || i}
                                data-ago-row={`${c.id}:${i}`}
                                className="min-h-[34px] px-2.5 py-1.5 text-[12px] flex items-start gap-1.5 leading-snug"
                                title={`${a.name}${a.designation ? ` (${a.designation})` : ''}${a.department ? ` · ${a.department}` : ''}`}
                              >
                                <span className="w-4 h-4 rounded-full bg-[#EAE4D2] text-[#4A3E25] text-[9.5px] font-bold flex items-center justify-center flex-shrink-0 border border-[#DDD5BE] mt-0.5">{i + 1}</span>
                                <div className="flex-1 min-w-0">
                                  <div className="font-bold text-ink-text text-[12.5px] break-words">{a.name || 'Unnamed'}</div>
                                  {a.designation && <div className="text-[11px] text-ink-text-soft break-words">{a.designation}</div>}
                                </div>
                              </div>
                            )) : noAgo}
                          </div>
                          {moreFooter(true)}
                        </td>

                        {/* AGO status, on each AGO's line */}
                        <td className="p-0 align-top">
                          <div className="divide-y divide-[#E2D9C2]">
                            {shownAgos.length ? shownAgos.map((a, i) => {
                              const s = agoStayStatus(a, petitions);
                              const displayStatus = s.status === 'Quash' ? 'Quashed' : a.status;
                              return (
                                <div key={a.id || i} data-ago-align={`${c.id}:${i}`} className="min-h-[34px] px-1.5 py-1.5 flex items-center justify-center">
                                  {displayStatus ? (
                                    <span className={`inline-block px-1.5 py-0.5 rounded-md border text-[10.5px] font-bold text-center leading-tight ${agoTone(displayStatus)}`}>{displayStatus}</span>
                                  ) : (
                                    <span className="text-[11.5px] text-ink-text-faint font-mono">—</span>
                                  )}
                                </div>
                              );
                            }) : noAgo}
                          </div>
                          {moreFooter(false)}
                        </td>

                        {/* High Court stay, on each AGO's line */}
                        <td className="p-0 align-top">
                          <div className="divide-y divide-[#E2D9C2]">
                            {shownAgos.length ? shownAgos.map((a, i) => {
                              const s = agoStayStatus(a, petitions);
                              const p = s.petition;
                              return (
                                <div key={a.id || i} data-ago-align={`${c.id}:${i}`} className="min-h-[34px] px-2.5 py-1.5 flex flex-col justify-center gap-0.5">
                                  {p ? (
                                    <>
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className={`inline-block px-1.5 rounded border text-[10px] font-bold whitespace-nowrap ${stayTone(s.status)}`}>
                                          {STATUS_META[s.status].label}
                                        </span>
                                        <span className="font-mono text-[11px] font-semibold text-ink-text break-words" title={`${petitionLabel(p) || 'No. not entered'}${p.hcBench ? ` · ${p.hcBench}` : ''}${p.hcStayType ? ` · ${p.hcStayType}` : ''}`}>
                                          {petitionLabel(p) || 'No. not entered'}
                                        </span>
                                      </div>
                                      {(p.hcStayDate || p.hcNextHearingDate) && (
                                        <div className="text-[10px] text-ink-text-soft">
                                          {p.hcStayDate && <>Stay {formatCaseDate(p.hcStayDate)}</>}
                                          {s.status === PENDING && p.hcStayDate && (() => {
                                            const days = daysBetween(p.hcStayDate);
                                            return <span className={`ml-1 font-bold ${days >= 365 ? 'text-brick' : 'text-rust'}`}>({formatDuration(days)})</span>;
                                          })()}
                                          {p.hcNextHearingDate && s.status === PENDING && <span className="block text-[#000E89] font-medium">Next: {formatCaseDate(p.hcNextHearingDate)}</span>}
                                        </div>
                                      )}
                                    </>
                                  ) : (
                                    <span className="text-[11.5px] text-ink-text-faint font-mono">—</span>
                                  )}
                                </div>
                              );
                            }) : noAgo}
                          </div>
                          {moreFooter(false)}
                          {coverage && (
                            <div className="px-2.5 py-1 border-t border-[#E2D9C2] bg-[#FAF6EC]/50 text-[10.5px] font-bold text-[#9A6700]" title="AGOs not covered by a stay remain under investigation">
                              {coverage}
                            </div>
                          )}
                        </td>

                        {/* Supreme Court — each appeal: type and number, date filed, hearing date, counsel */}
                        <td className="align-top py-2.5 px-2.5">
                          {scPetitions.length ? (
                            <div className="space-y-2">
                              {scPetitions.map(p => (
                                <div key={p.id || p.scPetitionNo} className="leading-snug">
                                  {p.scPetitionType && (
                                    <span className="inline-block text-[9.5px] font-bold px-1.5 rounded border bg-[#F6E3E6] text-[#7E2A34] border-[#E2C3C8] mb-0.5">{p.scPetitionType}</span>
                                  )}
                                  <div className="font-mono text-[11px] font-semibold text-ink-text break-words">{p.scPetitionNo}</div>
                                  {p.scPetitionDate && <div className="text-[10px] text-ink-text-soft">Filed {formatCaseDate(p.scPetitionDate)}</div>}
                                  {p.scHearingDate && <div className="text-[10px] text-[#000E89] font-medium">Hearing {formatCaseDate(p.scHearingDate)}</div>}
                                  {p.scCounselName && <div className="text-[10px] text-ink-text-soft break-words">Counsel: {p.scCounselName}</div>}
                                </div>
                              ))}
                            </div>
                          ) : dash}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* Pager, a slim footer of the table card */}
            <div className="flex items-center justify-between gap-3 px-3 py-1.5 bg-[#F3F6FC] border-t border-[#C9D6F0]">
              <p className="text-[12px] text-ink-text-soft">
                Showing <span className="font-bold text-ink-text tabular-nums">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)}</span> of <span className="font-bold text-ink-text tabular-nums">{total}</span>
              </p>
              <div className="flex items-center gap-1.5">
                <button type="button" className="btn btn-secondary btn-sm !py-1 !min-h-0" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Prev</button>
                <span className="text-[12px] text-ink-text-soft px-2 tabular-nums">Page {page} of {totalPages}</span>
                <button type="button" className="btn btn-secondary btn-sm !py-1 !min-h-0" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
