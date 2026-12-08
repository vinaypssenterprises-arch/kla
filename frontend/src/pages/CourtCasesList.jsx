import React, { useState, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search, Plus, Eye, Pencil, Download, RotateCcw, MapPin, Landmark, AlertTriangle, X, FileDown, FileText, ChevronDown, ChevronUp, Users,
  Layers, Scale, Gavel
} from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, visibleDistricts, myDistrictNames } from '../lib/userDistricts';
import { exportCourtCasesToExcel, exportCourtCaseToPdf } from '../lib/exports';
import {
  HC_BENCHES, STATUS_META, PENDING, caseStaySummary, stayCoverageLabel, agoStayStatus, petitionLabel,
  daysBetween, formatDuration, formatCaseDate, fetchCourtCaseAnalytics, CASE_TYPES, CASE_STAGES
} from '../lib/courtCases';

const PAGE_SIZE = 15;
// AGOs shown per case before "+N more" (as respondents in the petitions register)
const AGO_PREVIEW = 3;

const agoTone = (st) => (
  st === 'Stay'
    ? 'bg-[#FEF6E7] text-[#9A6700] border-[#F2D388]'
    : st === 'Charge Sheeted'
      ? 'bg-[#EEF2FB] text-[#000E89] border-[#CBD8EF]'
      : 'bg-[#F3EFE6] text-ink-text-soft border-rule/80'
);
// Stay in force / vacated / quashed — colours as on the case page, always with the text label
const stayTone = (st) => (
  st === 'Vacated'
    ? 'bg-[#E8F2FA] text-[#1D6FA8] border-[#BBD8EE]'
    : st === 'Quash'
      ? 'bg-[#FCECEB] text-[#B3261E] border-[#F2C3C0]'
      : 'bg-[#FEF6E7] text-[#9A6700] border-[#F2D388]'
);
// sppName, scStatus, ptStage, judgementResult, agoStatus, invAge and attention have no dropdown
// here but arrive from dashboard and report links (shown in the drill-down banner)
const FILTER_KEYS = ['districtId', 'caseStage', 'caseType', 'hcBench', 'hcStatus', 'sppName', 'stayType', 'scStatus', 'attention', 'ptStage', 'judgementResult', 'agoStatus', 'invAge'];

const ATTENTION_LABELS = {
  sppNotInformed: 'Stays where the SPP has not been informed yet',
  hearingOverdue: 'Stays in force whose next hearing date has passed',
  hearingUpcoming: 'Petitions with a hearing in the next 30 days',
  noStage: 'Cases without a stage of the case',
  ptStageMissing: 'Cases in trial (PT) without the stage of the PT',
  courtMissing: 'Cases in trial (PT) without the court name or CC No',
  firDateMissing: 'Cases without the FIR registration date',
  investigationOver2y: 'Cases under investigation for more than 2 years since the FIR'
};
const INV_AGE_LABELS = {
  lt1y: 'under 1 year', '1to2y': '1–2 years', '2to5y': '2–5 years', '5plus': 'over 5 years', na: 'FIR date not recorded'
};
const SC_LABELS = { filed: 'SLP filed', Vacated: 'SC vacated', Quash: 'SC quashed' };
const HC_LABELS = { [PENDING]: 'Stay in force', Vacated: 'Stay vacated', Quash: 'Quashed' };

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
  if (filters.attention) chips.push({ key: 'attention', label: ATTENTION_LABELS[filters.attention] || filters.attention });
  if (filters.invAge) chips.push({ key: 'invAge', label: `Under investigation · ${INV_AGE_LABELS[filters.invAge] || filters.invAge} since FIR` });
  if (filters.ptStage) chips.push({ key: 'ptStage', label: filters.ptStage === '__none' ? 'Stage of the PT not recorded' : `Stage of the PT: ${filters.ptStage}` });
  if (filters.judgementResult) chips.push({ key: 'judgementResult', label: `Judgement: ${filters.judgementResult}` });
  if (filters.agoStatus) chips.push({ key: 'agoStatus', label: `Has an AGO with status: ${filters.agoStatus === 'Stay' ? 'Stay' : filters.agoStatus}` });
  if (filters.sppName) chips.push({ key: 'sppName', label: filters.sppName === '__none' ? 'SPP not assigned' : `SPP: ${filters.sppName}` });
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
  const [cases, setCases] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState(null);
  const [districts, setDistricts] = useState([]);
  const [stayTypes, setStayTypes] = useState([]);

  const setFilter = (key, value) => setFilters(f => ({ ...f, [key]: value }));

  // Cases whose full AGO list is open
  const [expanded, setExpanded] = useState({});
  const toggleExpand = (id) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  const expandable = cases.filter(c => (c.agos?.length || 0) > AGO_PREVIEW);
  const allExpanded = expandable.length > 0 && expandable.every(c => expanded[c.id]);
  const toggleExpandAll = () => {
    const next = !allExpanded;
    setExpanded(Object.fromEntries(expandable.map(c => [c.id, next])));
  };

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
    apiFetch('/master-items/stayType').then(r => r.json()).then(d => setStayTypes(activeOnly(d))).catch(() => {});
  }, [canPick]);

  // Status tab counts follow the district filter
  useEffect(() => {
    fetchCourtCaseAnalytics(filters.districtId).then(d => setCounts(d.totals)).catch(() => setCounts(null));
  }, [filters.districtId]);

  const fetchCases = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (search) params.set('search', search);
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
  }, [page, search, filters]);

  useEffect(() => {
    const timer = setTimeout(fetchCases, 250);
    return () => clearTimeout(timer);
  }, [fetchCases]);

  useEffect(() => { setPage(1); }, [search, filters]);

  const resetFilters = () => {
    setSearch('');
    setFilters(Object.fromEntries(FILTER_KEYS.map(k => [k, ''])));
  };

  const handleExport = async () => {
    try {
      const scope = filters.districtId ? (districts.find(d => d.id === filters.districtId)?.name || 'Selected District') : (isGlobalUser ? 'State-wide' : canPick ? myDistrictNames().join(', ') : `${userDistrictName} District`);
      await exportCourtCasesToExcel({ search, ...filters }, scope);
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export court cases to Excel.');
    }
  };

  const applyView = (v) => setFilters(f => ({ ...f, ...Object.fromEntries(VIEW_KEYS.map(k => [k, v.params[k] || ''])) }));
  const hasFilters = search || Object.values(filters).some(Boolean);

  return (
    <div>
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h2 className="text-[21px] font-serif font-semibold text-ink-text">Case Details — All Cases</h2>
          <p className="text-[13.5px] text-ink-text-soft mt-1">{total} case{total === 1 ? '' : 's'} {hasFilters ? 'match the filters' : 'on record'}.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" className="btn btn-excel" onClick={handleExport}>
            <Download className="w-[15px] h-[15px]" />
            Export
          </button>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/court-cases/new')}>
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.3} />
            Add Case
          </button>
        </div>
      </div>

      {/* Quick views — the count fades in once when it loads or changes, nothing repeats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 mb-5">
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
              className={`group relative flex items-center gap-3 px-3.5 py-3 rounded-xl border text-left transition-all duration-200 overflow-hidden ${
                active ? 'text-white shadow-md' : 'bg-white text-ink-text border-rule/80 hover:shadow-sm hover:border-[#C9BE9F]'
              }`}
              style={active ? { backgroundColor: v.color, borderColor: v.color } : undefined}
            >
              {/* accent strip in the view's colour */}
              {!active && <span className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ backgroundColor: v.color }} />}
              <span
                className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"
                style={active ? { backgroundColor: 'rgba(255,255,255,0.16)' } : { backgroundColor: `${v.color}12`, color: v.color }}
              >
                <Icon className="w-[18px] h-[18px]" />
              </span>
              <span className="flex-1 min-w-0">
                <span className={`block text-[10.5px] font-bold uppercase tracking-[0.06em] truncate ${active ? 'text-white/80' : 'text-ink-text-soft'}`}>{v.label}</span>
                <span
                  key={count === null ? 'loading' : count}
                  className={`block font-serif text-[22px] font-bold leading-tight tabular-nums ${active ? 'text-white' : 'text-ink-text'}`}
                  style={{ animation: 'popIn .35s cubic-bezier(.16, 1, .3, 1)' }}
                >
                  {count === null ? '—' : count.toLocaleString('en-IN')}
                </span>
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
      <section className="flex flex-col md:flex-row md:flex-wrap gap-3 mb-[22px] items-stretch md:items-center">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-text-faint pointer-events-none" />
          <input
            type="text"
            className="app-input pl-[38px]"
            placeholder="Search crime no, WP/Crl.P, SLP, section, SPP, I.O…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {!canPick ? (
          <span className="font-mono text-xs font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-3 py-2 rounded-lg inline-flex items-center gap-1.5 flex-shrink-0">
            <MapPin className="w-3.5 h-3.5 text-brass" />
            {userDistrictName}
          </span>
        ) : (
          <SearchableSelect
            className="w-auto min-w-[160px]"
            value={filters.districtId}
            onChange={(val) => setFilter('districtId', val)}
            options={[{ value: '', label: isGlobalUser ? 'All Districts' : 'All My Districts' }, ...districts.map(d => ({ value: d.id, label: d.name }))]}
            label="Filter by District"
          />
        )}
        <SearchableSelect
          className="w-auto min-w-[150px]"
          value={filters.caseStage}
          onChange={(val) => setFilter('caseStage', val)}
          options={[{ value: '', label: 'All Stages' }, ...CASE_STAGES.map(s => ({ value: s, label: s })), { value: '__none', label: 'Stage not recorded' }]}
          label="Filter by Stage"
        />
        <SearchableSelect
          className="w-auto min-w-[140px]"
          value={filters.caseType}
          onChange={(val) => setFilter('caseType', val)}
          options={[{ value: '', label: 'All Case Types' }, ...CASE_TYPES.map(t => ({ value: t, label: t }))]}
          label="Filter by Type"
        />
        <SearchableSelect
          className="w-auto min-w-[140px]"
          value={filters.hcBench}
          onChange={(val) => setFilter('hcBench', val)}
          options={[{ value: '', label: 'All Benches' }, ...HC_BENCHES.map(b => ({ value: b, label: `${b} Bench` }))]}
          label="Filter by Bench"
        />
        <SearchableSelect
          className="w-auto min-w-[150px]"
          value={filters.stayType}
          onChange={(val) => setFilter('stayType', val)}
          options={[{ value: '', label: 'All Stay Types' }, ...stayTypes.map(s => ({ value: s.name, label: s.name }))]}
          label="Filter by Stay Type"
        />
        {expandable.length > 0 && (
          <button
            type="button"
            className="btn btn-secondary hidden md:inline-flex"
            onClick={toggleExpandAll}
            title={allExpanded ? 'Collapse all AGO lists' : 'Show every AGO of every case'}
          >
            <Users className="w-[15px] h-[15px] text-brass" />
            {allExpanded ? 'Collapse All' : 'Expand All'}
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={resetFilters} title="Reset filters">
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
          <section className="bg-[#FFFDF7] border border-rule rounded-m overflow-hidden shadow-soft">
            <div ref={tableRef} className="overflow-x-auto">
              <table className="data-table cc-table w-full min-w-[1560px]">
                <thead>
                  <tr>
                    <th className="w-[54px] text-center">Case #</th>
                    <th className="w-[50px] text-center">Action</th>
                    <th className="w-[120px]">District</th>
                    <th className="min-w-[160px]">Cr. No.</th>
                    <th className="min-w-[160px]">Complainant</th>
                    <th className="min-w-[250px]">AGOs</th>
                    <th className="min-w-[140px] text-center">AGO Status</th>
                    <th className="min-w-[200px]">High Court Stay</th>
                    <th className="w-[160px]">Act &amp; Section</th>
                    <th className="w-[160px]">Stage &amp; Trial Court</th>
                    <th className="w-[140px]">I.O</th>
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
                      <div className="min-h-[34px] px-3 py-1.5 flex items-center text-[11.5px] text-ink-text-faint italic font-mono">—</div>
                    );

                    return (
                      <tr key={c.id} onClick={() => navigate(`/court-cases/${c.id}`)} className="cursor-pointer">
                        {/* Case number */}
                        <td className="text-center align-middle px-2 py-2">
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1 rounded-md bg-[#000E89] text-white font-mono font-bold text-[11px] shadow-xs">
                              {(page - 1) * PAGE_SIZE + idx + 1}
                            </span>
                            <span className="text-[8.5px] font-bold tracking-wider text-[#7C88A2] uppercase">Case</span>
                          </div>
                        </td>

                        {/* Actions: edit and summary PDF */}
                        <td onClick={e => e.stopPropagation()} className="text-center px-1 py-1.5 align-middle">
                          <div className="flex flex-col items-center gap-1">
                            {canEdit ? (
                              <button
                                type="button"
                                className="w-7 h-7 rounded-lg inline-flex items-center justify-center border bg-[#F4F7FC] hover:bg-[#000E89] text-[#000E89] hover:text-white border-[#CBD8EF] transition-all"
                                title="Edit case"
                                onClick={() => navigate(`/court-cases/${c.id}/edit`)}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="w-7 h-7 rounded-lg inline-flex items-center justify-center border bg-[#F4F7FC] hover:bg-[#000E89] text-[#000E89] hover:text-white border-[#CBD8EF] transition-all"
                                title="View case"
                                onClick={() => navigate(`/court-cases/${c.id}`)}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              className="w-7 h-7 rounded-lg inline-flex items-center justify-center border border-emerald-300 hover:border-emerald-600 bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white shadow-2xs active:scale-90 transition-all"
                              title={`Summary Download (PDF) - ${c.crimeNo}`}
                              aria-label={`Summary PDF ${c.crimeNo}`}
                              onClick={() => downloadSummary(c)}
                            >
                              <FileDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>

                        {/* District */}
                        <td className="align-middle py-2 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-semibold text-ink-text text-[12.5px]">
                            <MapPin className="w-3.5 h-3.5 text-brass flex-shrink-0" />
                            <span className="truncate">{c.district?.name || '—'}</span>
                          </div>
                        </td>

                        {/* Cr. No. */}
                        <td className="align-middle py-2 px-3">
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-2 py-0.5 rounded shadow-xs whitespace-nowrap" title={c.crimeNo}>
                              <FileText className="w-3.5 h-3.5 text-[#000E89]/70 flex-shrink-0" />
                              {c.crimeNo}
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {c.caseType && (
                                <span className="inline-flex items-center text-[9.5px] font-semibold px-1.5 py-0.2 rounded border bg-slate-50 text-slate-600 border-slate-200">{c.caseType}</span>
                              )}
                              {c.firRegDate && (
                                <span className="text-[10px] text-ink-text-soft font-mono whitespace-nowrap" title="Date of registration of FIR">FIR {formatCaseDate(c.firRegDate)}</span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Complainant */}
                        <td className="align-middle py-2 px-3 max-w-[200px]">
                          {c.complainantName ? (
                            <div className="font-bold text-ink-text text-[13px] leading-snug line-clamp-2 break-words" title={c.complainantName}>{c.complainantName}</div>
                          ) : (
                            <span className="text-ink-text-faint">—</span>
                          )}
                        </td>

                        {/* AGOs, one line each */}
                        <td className="p-0 align-top">
                          <div className="divide-y divide-[#E2D9C2]">
                            {shownAgos.length ? shownAgos.map((a, i) => (
                              <div
                                key={a.id || i}
                                data-ago-row={`${c.id}:${i}`}
                                className="min-h-[34px] px-3 py-1.5 text-[12px] flex items-start gap-1.5 leading-snug"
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
                            {shownAgos.length ? shownAgos.map((a, i) => (
                              <div key={a.id || i} data-ago-align={`${c.id}:${i}`} className="min-h-[34px] px-2 py-1.5 flex items-center justify-center">
                                {a.status ? (
                                  <span className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-bold whitespace-nowrap ${agoTone(a.status)}`}>{a.status}</span>
                                ) : (
                                  <span className="text-[11.5px] text-ink-text-faint font-mono">—</span>
                                )}
                              </div>
                            )) : noAgo}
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
                                        <span className={`inline-block px-1.5 py-0.2 rounded border text-[10px] font-bold whitespace-nowrap ${stayTone(s.status)}`}>
                                          {STATUS_META[s.status].label}
                                        </span>
                                        <span className="font-mono text-[11px] font-semibold text-ink-text truncate" title={`${petitionLabel(p) || 'No. not entered'}${p.hcBench ? ` · ${p.hcBench}` : ''}${p.hcStayType ? ` · ${p.hcStayType}` : ''}`}>
                                          {petitionLabel(p) || 'No. not entered'}
                                        </span>
                                      </div>
                                      {(p.hcStayDate || p.hcNextHearingDate) && (
                                        <div className="text-[10px] text-ink-text-soft whitespace-nowrap">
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
                          {(coverage || scPetitions.length > 0) && (
                            <div className="px-2.5 py-1 border-t border-[#E2D9C2] bg-[#FAF6EC]/50">
                              {coverage && <div className="text-[10.5px] font-bold text-[#9A6700] whitespace-nowrap" title="AGOs not covered by a stay remain under investigation">{coverage}</div>}
                              {scPetitions.length > 0 && (
                                <div className="text-[10.5px] font-mono font-semibold text-[#000E89] truncate" title={scPetitions.map(p => `${p.scPetitionNo} (${p.scCourtOrders || 'Pending'})`).join('\n')}>
                                  SC: {scPetitions[0].scPetitionNo}{scPetitions.length > 1 ? ` +${scPetitions.length - 1}` : ''}
                                </div>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Act & Section */}
                        <td className="align-middle py-2 px-3 max-w-[180px]" title={actList.map(a => `${a.act || ''}${a.section ? ` (${a.section})` : ''}`).join('\n')}>
                          {actList.length ? (
                            <>
                              <div className="text-[12px] font-medium text-ink-text truncate">{actList[0].act || '—'}</div>
                              <div className="text-[11.5px] font-mono text-ink-text-soft truncate mt-0.5">
                                {actList[0].section ? `Sec: ${actList[0].section}` : '—'}
                                {actList.length > 1 && <span className="text-[#000E89] font-sans font-bold ml-1.5">+{actList.length - 1} more</span>}
                              </div>
                            </>
                          ) : (
                            <span className="text-ink-text-faint">—</span>
                          )}
                        </td>

                        {/* Stage & trial court */}
                        <td className="align-middle py-2 px-3 max-w-[180px]">
                          {c.caseStage ? (
                            <div className="font-semibold text-[12.5px] text-[#000E89]">{c.caseStage}</div>
                          ) : (
                            <span className="text-ink-text-faint">—</span>
                          )}
                          {c.caseStage === 'PT' && c.ptStage && (
                            <div className="text-[11px] text-ink-text-soft mt-0.5">
                              {c.ptStage}
                              {c.judgementResult && (
                                <span className={`font-bold ${c.judgementResult === 'Conviction' ? 'text-brick' : 'text-[#17683F]'}`}> · {c.judgementResult}</span>
                              )}
                            </div>
                          )}
                          {(c.courtName || c.ccNo) && (
                            <div className="text-[11px] text-ink-text-soft truncate mt-0.5" title={c.courtName || ''}>
                              {c.courtName || ''}{c.courtName && c.ccNo ? ' · ' : ''}{c.ccNo ? `CC ${c.ccNo}` : ''}
                            </div>
                          )}
                        </td>

                        {/* I.O */}
                        <td className="align-middle py-2 px-3 max-w-[150px]">
                          {c.ioName ? (
                            <>
                              <div className="text-[12.5px] font-medium text-ink-text truncate" title={c.ioName}>{c.ioName}</div>
                              {c.ioDesignation && <div className="text-[10.5px] text-ink-text-soft truncate" title={c.ioDesignation}>{c.ioDesignation}</div>}
                            </>
                          ) : (
                            <span className="text-ink-text-faint">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex items-center justify-between mt-4 flex-wrap gap-3">
            <p className="text-[12.5px] text-ink-text-soft">
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </p>
            <div className="flex items-center gap-1.5">
              <button type="button" className="btn btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Prev</button>
              <span className="text-[12.5px] text-ink-text-soft px-2">Page {page} of {totalPages}</span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
