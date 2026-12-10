import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  MapPin, Landmark, Hourglass, FileSpreadsheet, RefreshCw, Printer, AlertCircle, Search, Gavel, Scale,
  Download, Layers, ClipboardList, Building2, UserCheck, LayoutGrid, Users
} from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { Panel, SegBar, Legend, Segmented, CountLink, DataTable, excelSheet, fmt } from '../components/courtCases/ReportParts';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, visibleDistricts, myDistrictNames } from '../lib/userDistricts';
import { exportTabularReportExcel, exportCourtCasesToExcel } from '../lib/exports';
import {
  STATUS_META, AGING_COLORS, PENDING, fetchCourtCaseAnalytics, formatCaseDate, formatDuration, pct,
  STAGE_META, TYPE_META, TYPE_NOT_RECORDED, AGO_STATUS_META, INV_AGE_COLORS, PT_STAGE_SHORT, CASE_TYPES
} from '../lib/courtCases';

const BANNER = 'KARNATAKA LOKAYUKTA · CASE DETAILS REGISTER';

// In the order of the entry form: the case and its FIR, the AGOs, the investigation, the PT,
// the High Court stay and the Supreme Court
const TABS = [
  { id: 'abstract', label: 'Abstract', icon: LayoutGrid },
  { id: 'district', label: 'District-wise', icon: MapPin },
  { id: 'io', label: 'I.O-wise', icon: UserCheck },
  { id: 'dept', label: 'Department-wise', icon: Building2 },
  { id: 'investigation', label: 'Investigation', icon: Search },
  { id: 'pt', label: 'PT', icon: Scale },
  { id: 'stay', label: 'Stay', icon: Landmark },
  { id: 'stayage', label: 'Stay Age', icon: Hourglass },
  { id: 'sc', label: 'Supreme Court', icon: Gavel },
  { id: 'followup', label: 'Follow-up', icon: ClipboardList }
];
const DEFAULT_TAB = 'abstract';
// Links saved from the earlier layout of this page
const TAB_ALIASES = { status: 'district', pendency: 'investigation', bench: 'stay', spp: 'pt', aging: 'stayage' };
const resolveTab = (id) => {
  const tab = TAB_ALIASES[id] || id;
  return TABS.some(t => t.id === tab) ? tab : DEFAULT_TAB;
};

const STAGES = STAGE_META.filter(st => st.key !== 'none');
const STAY_TONE = 'text-[#8A5A00] hover:text-[#5C3B00]';
const WARN_TONE = 'text-[#B42318] hover:text-[#7A1810]';
// The table fills the screen below the page header; the page itself does not scroll
const TABLE_H = 'max-h-[calc(100vh-258px)]';

const matches = (needle, ...values) => !needle || values.some(v => (v || '').toLowerCase().includes(needle));

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="relative w-[230px] no-print">
      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-text-faint pointer-events-none" />
      <input type="text" className="app-input !py-[5px] !pl-8 !text-[12.5px] !bg-white" placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

// Small two- or three-column summary table used beside the main report
function MiniTable({ headers, rows }) {
  return (
    <table className="w-full text-[12.5px] tabular-nums">
      <thead>
        <tr className="text-[10px] uppercase tracking-[0.05em] text-[#13266F]">
          {headers.map((h, i) => <th key={h} className={`px-3 py-1.5 font-bold bg-[#EAF0FB] border-b border-[#C9D6F0] ${i === 0 ? 'text-left' : 'text-center'}`}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, idx) => (
          <tr key={r.key || idx} className={r.total ? 'font-bold bg-[#DCE6F8] text-[#0B1B63]' : 'hover:bg-[#F3F6FE]'}>
            {r.cells.map((c, i) => (
              <td key={i} className={`px-3 py-[6px] border-b border-[#E4EAF6] ${i === 0 ? 'text-left font-semibold text-ink-text' : 'text-center'}`}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function CourtCaseReports() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showError } = useToast();

  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  const isGlobalUser = role === 'admin' || isHeadOffice;
  // Admin / Head Office, or a district user with several districts, choose a district
  const canPick = !isSingleDistrictUser();
  const userDistrictName = localStorage.getItem('districtName') || '';

  const [activeTab, setActiveTab] = useState(() => resolveTab(searchParams.get('tab')));
  const [districtId, setDistrictId] = useState('');
  const [caseType, setCaseType] = useState('');
  const [districts, setDistricts] = useState([]);
  const [hideEmpty, setHideEmpty] = useState(true);
  const [views, setViews] = useState({ investigation: 'district', pt: 'district', stayage: 'district', followup: 'overdue' });
  const [query, setQuery] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!canPick) return;
    apiFetch('/districts')
      .then(res => (res.ok ? res.json() : []))
      .then(list => setDistricts(visibleDistricts(list.filter(d => d.isActive))))
      .catch(err => console.error('Failed to load districts', err));
  }, [canPick]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchCourtCaseAnalytics(districtId, caseType));
    } catch (err) {
      setError(err.message || 'Could not load court case reports.');
    } finally {
      setLoading(false);
    }
  }, [districtId, caseType]);

  useEffect(() => { load(); }, [load]);

  const switchTab = (id) => {
    setActiveTab(id);
    setQuery('');
    setSearchParams(id === DEFAULT_TAB ? {} : { tab: id }, { replace: true });
  };
  const view = views[activeTab];
  const setView = (v) => { setViews(prev => ({ ...prev, [activeTab]: v })); setQuery(''); };

  const t = data?.totals || {};
  const districtLabel = !canPick
    ? `${userDistrictName} District`
    : districtId ? (districts.find(d => d.id === districtId)?.name || 'Selected District') : (isGlobalUser ? 'State-wide (All Districts)' : myDistrictNames().join(', '));
  const scopeLabel = caseType ? `${districtLabel} · ${caseType} cases` : districtLabel;

  // Opens the register with the page's district and type of case, plus the filters of the number clicked
  const listLink = useCallback((params = {}) => {
    const qs = new URLSearchParams();
    if (canPick && districtId && !params.districtId) qs.set('districtId', districtId);
    if (caseType && !params.caseType) qs.set('caseType', caseType);
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return `/court-cases${qs.toString() ? `?${qs}` : ''}`;
  }, [canPick, districtId, caseType]);

  const needle = query.trim().toLowerCase();
  const ptStageList = data?.ptStageList || [];
  const invBuckets = data?.investigationAgeBuckets || [];
  const agingBuckets = data?.agingBuckets || [];
  const hearingDays = data?.hearingWindowDays || 30;

  /* ── Column sets shared by several reports ─────────────────────────────────────── */
  const typeCols = (base, get = r => r.types) => TYPE_META.map(ty => ({
    key: `type_${ty.key}`, header: ty.short, excelHeader: ty.label, group: 'Type of Case', dot: ty.color, title: ty.label,
    value: r => get(r)?.[ty.key] || 0, to: (r, ctx) => listLink({ ...base(r, ctx), caseType: ty.value }), total: 'sum'
  }));
  const stageCols = (base, get = r => r.stages, withNone = true) => STAGE_META.filter(st => st.key !== 'none' || (withNone && t.stages?.none > 0)).map(st => ({
    key: `stage_${st.key}`, header: st.short, excelHeader: st.label, group: 'Stage of the Case', dot: st.color, title: st.label,
    value: r => get(r)?.[st.key] || 0, to: (r, ctx) => listLink({ ...base(r, ctx), caseStage: st.value }), total: 'sum',
    ...(st.key === 'none' ? { tone: WARN_TONE } : {})
  }));
  const ptCols = (base) => [
    { key: 'pt_total', header: 'In PT', strong: true, value: r => r.ptTotal, to: r => listLink({ ...base(r), caseStage: 'PT' }), total: 'sum' },
    ...ptStageList.map((s, i) => ({
      key: `pt_${i}`, header: PT_STAGE_SHORT[s] || s, excelHeader: s, title: s, group: 'Stage of the PT',
      value: r => r.ptStages?.[s] || 0, to: r => listLink({ ...base(r), ptStage: s }), total: 'sum'
    })),
    { key: 'pt_none', header: 'Not Recorded', group: 'Stage of the PT', tone: WARN_TONE, value: r => r.ptStages?.none || 0, to: r => listLink({ ...base(r), ptStage: '__none' }), total: 'sum' },
    { key: 'acquittal', header: 'Acquittal', group: 'Judgement', value: r => r.acquittal || 0, to: r => listLink({ ...base(r), judgementResult: 'Acquittal' }), total: 'sum' },
    { key: 'conviction', header: 'Conviction', group: 'Judgement', value: r => r.conviction || 0, to: r => listLink({ ...base(r), judgementResult: 'Conviction' }), total: 'sum' }
  ];
  const invCols = (base) => [
    ...invBuckets.map(b => ({
      key: `inv_${b.key}`, header: b.label, group: 'Time Since FIR', dot: INV_AGE_COLORS[b.key],
      tone: b.key === '2to5y' || b.key === '5plus' ? WARN_TONE : undefined,
      value: r => r.invAging?.[b.key] || 0, to: r => listLink({ ...base(r), invAge: b.key }), total: 'sum'
    })),
    { key: 'inv_total', header: 'Under Investigation', strong: true, value: r => r.stages?.ui || 0, to: r => listLink({ ...base(r), caseStage: 'Under investigation' }), total: 'sum' }
  ];

  /* ── Rows ──────────────────────────────────────────────────────────────────────── */
  const districtRows = useMemo(() => (data?.byDistrict || []).filter(d => !hideEmpty || d.total > 0), [data, hideEmpty]);
  const byDistrict = (r) => ({ districtId: r.districtId });
  const districtName = { key: 'district', header: 'District', align: 'left', thClass: 'min-w-[150px]', excelWidth: 22, value: r => r.district, render: r => <span className="font-semibold text-ink-text">{r.district}</span> };

  const typeStageRows = useMemo(() => {
    const ts = data?.typeStage || {};
    return [...TYPE_META, TYPE_NOT_RECORDED].filter(ty => ts[ty.key]?.total > 0).map(ty => ({ ...ty, ...ts[ty.key], stages: ts[ty.key] }));
  }, [data]);

  const ioRows = useMemo(() => (data?.byIo || []).filter(r => matches(needle, r.io, r.designation, r.district)), [data, needle]);
  const byIoRow = (r) => ({ ioName: r.value });
  const ioName = {
    key: 'io', header: 'I.O / Holding I.O', align: 'left', thClass: 'min-w-[230px]', excelWidth: 26, value: r => r.io,
    render: r => (
      <div>
        <div className={`font-semibold leading-snug ${r.assigned ? 'text-ink-text' : 'text-ink-text-faint italic'}`}>{r.io}</div>
        {r.designation && <div className="text-[11px] text-ink-text-soft leading-snug">{r.designation}</div>}
      </div>
    )
  };
  const ioRank = { key: 'rank', header: 'Rank', align: 'left', excelWidth: 34, value: r => r.designation || '', screen: false };

  const deptRows = useMemo(() => (data?.byDepartment || []).filter(r => matches(needle, r.department, ...r.subs.map(s => s.subDepartment))), [data, needle]);
  const deptBase = (r, ctx) => (ctx?.child ? { department: ctx.parent.value, subDepartment: r.value } : { department: r.value });

  const trialRows = (rows) => rows.map(r => ({ ...r, ptTotal: r.total })).filter(r => matches(needle, r.court, r.spp, ...(r.others || []), ...(r.districts || [])));

  /* ── Reports ───────────────────────────────────────────────────────────────────── */
  const abstractColumns = [
    { key: 'type', header: 'Type of Case', align: 'left', sortable: false, excelWidth: 22, tdClass: 'whitespace-nowrap', value: r => r.label, render: r => <span className="inline-flex items-center gap-2 font-semibold text-ink-text"><span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: r.color }} />{r.label}</span> },
    { key: 'total', header: 'Total Cases', strong: true, value: r => r.total, to: r => listLink({ caseType: r.value }), total: 'sum' },
    ...stageCols(r => ({ caseType: r.value })),
    { key: 'stay', header: 'Stay', group: 'Higher Courts (Cases)', dot: STATUS_META.Pending.color, tone: STAY_TONE, title: 'Cases with a stay', value: r => r.stay, to: r => listLink({ caseType: r.value, hcStatus: PENDING }), total: 'sum' },
    { key: 'hc', header: 'High Court', group: 'Higher Courts (Cases)', title: 'Cases with a High Court petition', value: r => r.hc, to: r => listLink({ caseType: r.value, hcStatus: 'any' }), total: 'sum' },
    { key: 'sc', header: 'Supreme Court', group: 'Higher Courts (Cases)', title: 'Cases before the Supreme Court', value: r => r.sc, to: r => listLink({ caseType: r.value, scStatus: 'filed' }), total: 'sum' },
    { key: 'agos', header: 'AGOs', value: r => r.agos, total: 'sum' }
  ];
  const yearRows = useMemo(() => [...(data?.byFirYear || [])].reverse().map(y => ({ ...y, types: y, stages: y })), [data]);
  const yearColumns = [
    { key: 'year', header: 'Year of FIR', align: 'left', value: r => String(r.year), sortValue: r => r.year, render: r => <span className="font-mono font-bold text-ink-text">{r.year}</span>, excelWidth: 12 },
    { key: 'total', header: 'Cases', strong: true, value: r => r.total, total: 'sum' },
    ...TYPE_META.map(ty => ({ key: `type_${ty.key}`, header: ty.short, excelHeader: ty.label, title: ty.label, group: 'Type of Case', dot: ty.color, value: r => r[ty.key] || 0, total: 'sum' })),
    ...STAGE_META.filter(st => st.key !== 'none' || t.stages?.none > 0).map(st => ({ key: `stage_${st.key}`, header: st.short, excelHeader: st.label, title: st.label, group: 'Stage of the Case', dot: st.color, value: r => r[st.key] || 0, total: 'sum' })),
    { key: 'mix', header: 'Stage Mix', align: 'left', sortable: false, excel: false, thClass: 'min-w-[150px]', value: () => '', render: r => <SegBar height={9} segments={STAGE_META.map(st => ({ key: st.key, label: st.label, value: r[st.key] || 0, color: st.color }))} />, total: '' }
  ];

  const districtColumns = [
    districtName,
    { key: 'total', header: 'Total Cases', strong: true, value: r => r.total, to: r => listLink(byDistrict(r)), total: 'sum' },
    ...typeCols(byDistrict),
    ...stageCols(byDistrict),
    { key: 'stay', header: 'Stay', group: 'Higher Courts (Cases)', dot: STATUS_META.Pending.color, tone: STAY_TONE, title: 'Cases with a stay', value: r => r.casesPending || 0, to: r => listLink({ ...byDistrict(r), hcStatus: PENDING }), total: 'sum' },
    { key: 'sc', header: 'Supreme Court', group: 'Higher Courts (Cases)', value: r => r.scCases || 0, to: r => listLink({ ...byDistrict(r), scStatus: 'filed' }), total: 'sum' },
    { key: 'agos', header: 'Total', excelHeader: 'AGOs', group: 'AGOs', strong: true, value: r => r.agoCount || 0, total: 'sum' },
    ...AGO_STATUS_META.map(st => ({ key: `ago_${st.key}`, header: st.short, excelHeader: `AGOs ${st.label}`, group: 'AGOs', dot: st.color, value: r => r.agoStatus?.[st.key] || 0, to: r => listLink({ ...byDistrict(r), agoStatus: st.value }), total: 'sum' }))
  ];

  const ioColumns = [
    ioName, ioRank,
    { key: 'district', header: 'District', align: 'left', excelWidth: 18, value: r => r.district || '', render: r => <span className="text-ink-text-soft">{r.district || '—'}{r.districtCount > 1 ? ` +${r.districtCount - 1}` : ''}</span> },
    { key: 'total', header: 'Total Cases', strong: true, value: r => r.total, to: r => listLink(byIoRow(r)), total: 'sum' },
    ...typeCols(byIoRow),
    ...stageCols(byIoRow),
    { key: 'over2y', header: 'Under Inv. > 2 Yrs', title: 'Under investigation for more than 2 years since the FIR', tone: WARN_TONE, value: r => r.over2y || 0, to: r => listLink({ ...byIoRow(r), attention: 'investigationOver2y' }), total: 'sum' },
    { key: 'stay', header: 'Stay', dot: STATUS_META.Pending.color, tone: STAY_TONE, title: 'Cases with a stay', value: r => r.stay || 0, to: r => listLink({ ...byIoRow(r), hcStatus: PENDING }), total: 'sum' },
    { key: 'agos', header: 'AGOs', value: r => r.agos || 0, total: 'sum' }
  ];

  const deptColumns = [
    {
      key: 'department', header: 'Department / Sub Department', align: 'left', thClass: 'min-w-[260px]', excelWidth: 44,
      value: (r, ctx) => (ctx?.child ? r.subDepartment : r.department),
      render: (r, ctx) => (ctx?.child
        ? <span className={r.recorded ? 'text-ink-text' : 'text-ink-text-faint italic'}>{r.subDepartment}</span>
        : <span className={`font-semibold ${r.recorded ? 'text-ink-text' : 'text-ink-text-faint italic'}`}>{r.department}</span>)
    },
    { key: 'agos', header: 'AGOs', strong: true, value: r => r.agos, total: 'sum' },
    ...AGO_STATUS_META.map(st => ({
      key: `ago_${st.key}`, header: st.short, excelHeader: `AGOs ${st.label}`, group: 'Status of the AGOs', dot: st.color, title: `AGOs whose status is ${st.label} · opens their cases`,
      tone: st.key === 'stay' ? STAY_TONE : undefined, value: r => r.agoStatus?.[st.key] || 0, to: (r, ctx) => listLink({ ...deptBase(r, ctx), agoStatus: st.value }), total: 'sum'
    })),
    { key: 'cases', header: 'Cases', strong: true, title: 'Cases with an AGO of this department', value: r => r.cases, to: (r, ctx) => listLink(deptBase(r, ctx)), total: t.agoCases },
    ...TYPE_META.map(ty => ({ key: `type_${ty.key}`, header: ty.short, excelHeader: `${ty.label} cases`, group: 'Type of Case (Cases)', dot: ty.color, title: ty.label, value: r => r.types?.[ty.key] || 0, to: (r, ctx) => listLink({ ...deptBase(r, ctx), caseType: ty.value }), total: '' })),
    ...STAGES.map(st => ({ key: `stage_${st.key}`, header: st.short, excelHeader: `${st.label} cases`, group: 'Stage of the Case (Cases)', dot: st.color, title: st.label, value: r => r.stages?.[st.key] || 0, to: (r, ctx) => listLink({ ...deptBase(r, ctx), caseStage: st.value }), total: '' }))
  ];

  const invDistrictRows = districtRows.filter(d => !hideEmpty || d.stages?.ui > 0);
  const invIoRows = ioRows.filter(r => r.stages?.ui > 0);
  const invDistrictColumns = [districtName, ...invCols(byDistrict)];
  const invIoColumns = [
    ioName, ioRank,
    { key: 'district', header: 'District', align: 'left', excelWidth: 18, value: r => r.district || '', render: r => <span className="text-ink-text-soft">{r.district || '—'}</span> },
    ...invCols(byIoRow),
    { key: 'oldest', header: 'Oldest FIR', title: 'Time since the oldest FIR still under investigation', value: r => (r.oldestUiDays == null ? '' : formatDuration(r.oldestUiDays)), sortValue: r => r.oldestUiDays, total: '' }
  ];

  const ptDistrictRows = districtRows.map(r => ({ ...r, ptTotal: r.stages?.pt || 0 })).filter(r => !hideEmpty || r.ptTotal > 0);
  const ptDistrictColumns = [districtName, ...ptCols(byDistrict)];
  const courtRows = trialRows(data?.byCourt || []);
  const courtColumns = [
    {
      key: 'court', header: 'Court Name', align: 'left', thClass: 'min-w-[280px]', excelWidth: 50, value: r => r.court,
      render: r => (
        <div>
          <div className={`font-semibold leading-snug ${r.recorded ? 'text-ink-text' : 'text-ink-text-faint italic'}`}>{r.court}</div>
          {r.others.length > 0 && <div className="text-[11px] text-ink-text-soft leading-snug">Spl PP: {r.others.join(', ')}</div>}
        </div>
      )
    },
    { key: 'pp', header: 'Spl PP', align: 'left', excelWidth: 28, value: r => r.others.join(', '), screen: false },
    ...ptCols(r => ({ courtName: r.value })),
    { key: 'cc', header: 'CC No Missing', tone: WARN_TONE, value: r => r.ccMissing || 0, total: 'sum' }
  ];
  const ppRows = trialRows(data?.byPp || []);
  const ppColumns = [
    {
      key: 'spp', header: 'Name of the Spl PP', align: 'left', thClass: 'min-w-[240px]', excelWidth: 28, value: r => r.spp,
      render: r => (
        <div>
          <div className={`font-semibold leading-snug ${r.recorded ? 'text-ink-text' : 'text-ink-text-faint italic'}`}>{r.spp}</div>
          {r.others.length > 0 && <div className="text-[11px] text-ink-text-soft leading-snug">{r.others.join(' · ')}</div>}
        </div>
      )
    },
    { key: 'courts', header: 'Court Name', align: 'left', excelWidth: 50, value: r => r.others.join('; '), screen: false },
    ...ptCols(r => ({ sppName: r.value }))
  ];

  const stayRows = districtRows.filter(d => !hideEmpty || d.petitions > 0);
  const stayColumns = [
    districtName,
    { key: 'cases', header: 'Cases', group: 'High Court', strong: true, title: 'Cases with a High Court petition', value: r => r.stayCases || 0, to: r => listLink({ ...byDistrict(r), hcStatus: 'any' }), total: 'sum' },
    { key: 'petitions', header: 'Petitions', group: 'High Court', value: r => r.petitions || 0, total: 'sum' },
    { key: 'pending', header: 'Stay', group: 'Petitions by Order', dot: STATUS_META.Pending.color, tone: STAY_TONE, value: r => r.pending || 0, to: r => listLink({ ...byDistrict(r), hcStatus: PENDING }), total: 'sum' },
    { key: 'vacated', header: 'Vacated', group: 'Petitions by Order', dot: STATUS_META.Vacated.color, value: r => r.vacated || 0, to: r => listLink({ ...byDistrict(r), hcStatus: 'Vacated' }), total: 'sum' },
    { key: 'quash', header: 'Quashed', group: 'Petitions by Order', dot: STATUS_META.Quash.color, value: r => r.quash || 0, to: r => listLink({ ...byDistrict(r), hcStatus: 'Quash' }), total: 'sum' },
    { key: 'stayCases', header: 'Cases with Stay', strong: true, value: r => r.casesPending || 0, to: r => listLink({ ...byDistrict(r), hcStatus: PENDING }), total: 'sum' },
    { key: 'partial', header: 'Partial Stay', title: 'Cases where some AGOs are on stay and the others are not', value: r => r.partialStay || 0, total: 'sum' },
    { key: 'agoStay', header: 'AGOs on Stay', value: r => r.agoStatus?.stay || 0, to: r => listLink({ ...byDistrict(r), agoStatus: 'Stay' }), total: 'sum' },
    { key: 'info', header: 'Info to I.O Pending', title: 'Stays without the date the counsel informed the I.O', tone: WARN_TONE, value: r => r.sppNotInformed || 0, to: r => listLink({ ...byDistrict(r), attention: 'sppNotInformed' }), total: 'sum' },
    { key: 'hearing', header: 'Hearing Date Passed', tone: WARN_TONE, value: r => r.hearingsOverdue || 0, to: r => listLink({ ...byDistrict(r), attention: 'hearingOverdue' }), total: 'sum' },
    { key: 'sc', header: 'Supreme Court', title: 'Cases before the Supreme Court', value: r => r.scCases || 0, to: r => listLink({ ...byDistrict(r), scStatus: 'filed' }), total: 'sum' }
  ];
  const processRows = [
    { key: 'counselInfo', label: 'Information about Counsel', yes: 'Given', no: 'Not Given' },
    { key: 'parawise', label: 'Parawise Remarks by I.O', yes: 'Submitted', no: 'Not Submitted' },
    { key: 'hearing', label: 'Hearing', yes: 'Listed', no: 'Not Listed' },
    { key: 'clcOpinion', label: 'Opinion of CLC', yes: 'Fit', no: 'Not Fit' },
    { key: 'appealToSc', label: 'Petitioner Appeal to Supreme Court', yes: 'Yes', no: 'No' }
  ];

  const ageRows = districtRows.filter(d => !hideEmpty || d.pending > 0);
  const ageColumns = [
    districtName,
    ...agingBuckets.map(b => ({
      key: `age_${b.key}`, header: b.label, group: 'Time Since the Stay', dot: AGING_COLORS[b.key],
      tone: b.key === '1to2y' || b.key === '2plus' ? WARN_TONE : undefined, value: r => r.aging?.[b.key] || 0, total: 'sum'
    })),
    { key: 'pending', header: 'Stays', strong: true, value: r => r.pending || 0, to: r => listLink({ ...byDistrict(r), hcStatus: PENDING }), total: 'sum' }
  ];
  const caseCell = (c) => <span className="font-mono font-bold text-[#000E89]">{c.crimeNo}</span>;
  const petitionCell = (c) => (
    <div>
      <span className="font-mono font-semibold text-ink-text">{c.wpCrlpNo || '—'}</span>
      {c.hcBench && <span className="text-ink-text-soft"> · {c.hcBench}</span>}
      {c.petitioners && <div className="text-[11px] text-ink-text-faint leading-snug">{c.petitioners}</div>}
    </div>
  );
  const registerCols = [
    { key: 'crimeNo', header: 'Crime No', align: 'left', excelWidth: 20, value: c => c.crimeNo, render: caseCell },
    { key: 'district', header: 'District', align: 'left', excelWidth: 18, value: c => c.district },
    { key: 'petition', header: 'Petition No · Bench · Petitioners', excelHeader: 'Petition No', align: 'left', excelWidth: 20, value: c => c.wpCrlpNo || '', render: petitionCell },
    { key: 'bench', header: 'Bench', align: 'left', excelWidth: 12, value: c => c.hcBench || '', screen: false },
    { key: 'petitioners', header: 'Petitioners (AGOs)', align: 'left', excelWidth: 32, value: c => c.petitioners || '', screen: false }
  ];
  const oldestRows = (data?.watchlist || []).filter(c => matches(needle, c.crimeNo, c.wpCrlpNo, c.district, c.hcBench, c.petitioners, c.stayType));
  const oldestColumns = [
    ...registerCols,
    { key: 'stayDate', header: 'Date of Stay', align: 'left', excelWidth: 14, value: c => formatCaseDate(c.stayDate), sortValue: c => (c.stayDate ? new Date(c.stayDate).getTime() : null) },
    { key: 'stayType', header: 'Stay Type', align: 'left', excelWidth: 24, value: c => c.stayType || '' },
    { key: 'days', header: 'Stay Since', excelHeader: 'Days on Stay', value: c => c.days, excelValue: c => c.days, render: c => <span className={`stamp ${c.days >= 365 ? 'stamp-danger' : 'stamp-warning'}`}>{formatDuration(c.days)}</span> }
  ];

  const scRows = (data?.scMatters || []).filter(c => matches(needle, c.crimeNo, c.district, c.scPetitionNo, c.scCounselName, c.scPetitionerName, c.petitioners, c.hcPetition));
  const scColumns = [
    { key: 'crimeNo', header: 'Crime No', align: 'left', excelWidth: 20, value: c => c.crimeNo, render: caseCell },
    { key: 'district', header: 'District', align: 'left', excelWidth: 16, tdClass: 'whitespace-nowrap', value: c => c.district },
    { key: 'caseType', header: 'Type of Case', align: 'left', excelWidth: 14, value: c => c.caseType || '' },
    {
      key: 'hc', header: 'High Court Petition', align: 'left', excelWidth: 22, thClass: 'min-w-[190px]', value: c => c.hcPetition || '',
      render: c => (
        <div>
          <span className="font-mono font-semibold text-ink-text">{c.hcPetition || '—'}</span>{c.hcBench && <span className="text-ink-text-soft"> · {c.hcBench}</span>}
          <div className="text-[11px] text-ink-text-soft leading-snug">{c.hcOrder ? `Order: ${c.hcOrder}` : 'Stay'}{c.clcOpinion ? ` · CLC: ${c.clcOpinion}` : ''}</div>
        </div>
      )
    },
    { key: 'hcOrder', header: 'Orders of the High Court', align: 'left', excelWidth: 16, value: c => c.hcOrder || 'Stay', screen: false },
    { key: 'clc', header: 'Opinion of CLC', align: 'left', excelWidth: 12, value: c => c.clcOpinion || '', screen: false },
    {
      key: 'sc', header: 'Supreme Court Petition', align: 'left', excelWidth: 24, value: c => `${c.scPetitionType || ''} ${c.scPetitionNo || ''}`.trim(),
      render: c => (
        <div>
          <span className="font-mono font-semibold text-ink-text">{c.scPetitionNo}</span>
          <div className="text-[11px] text-ink-text-soft leading-snug">{c.scPetitionType || 'Type not recorded'}</div>
        </div>
      )
    },
    { key: 'petitioner', header: 'Petitioner', align: 'left', excelWidth: 24, value: c => c.scPetitionerName || '' },
    { key: 'filed', header: 'Date of Petition', align: 'left', excelWidth: 14, tdClass: 'whitespace-nowrap', value: c => (c.scPetitionDate ? formatCaseDate(c.scPetitionDate) : ''), sortValue: c => (c.scPetitionDate ? new Date(c.scPetitionDate).getTime() : null) },
    { key: 'hearing', header: 'Hearing Date', align: 'left', excelWidth: 14, tdClass: 'whitespace-nowrap', value: c => (c.scHearingDate ? formatCaseDate(c.scHearingDate) : ''), sortValue: c => (c.scHearingDate ? new Date(c.scHearingDate).getTime() : null) },
    { key: 'counsel', header: 'Name of the Counsel', align: 'left', excelWidth: 22, value: c => c.scCounselName || '' },
    { key: 'orders', header: 'Orders of the Court', align: 'left', excelWidth: 50, tdClass: 'max-w-[300px]', value: c => c.scCourtOrders || '', render: c => (c.scCourtOrders ? <span className="text-[12px] leading-snug">{c.scCourtOrders}</span> : <span className="text-ink-text-faint italic">Awaited</span>) }
  ];

  const followUps = [
    { key: 'overdue', label: 'Hearing date passed', value: t.hearingsOverdue, params: { attention: 'hearingOverdue' }, hint: 'Stay with the next hearing date in the past', danger: true },
    { key: 'upcoming', label: `Hearings in next ${hearingDays} days`, value: t.hearingsUpcoming, params: { attention: 'hearingUpcoming' }, hint: 'Prepare the counsel and the I.O' },
    { key: 'info', label: 'Info to I.O by Counsel pending', value: t.sppNotInformed, params: { attention: 'sppNotInformed' }, hint: 'Stays without the date the counsel informed the I.O' },
    { key: 'inv2y', label: 'Investigation over 2 years', value: t.investigationOver2y, params: { attention: 'investigationOver2y' }, hint: 'Under investigation since the FIR' },
    { key: 'pt', label: 'Stage of the PT not recorded', value: t.gaps?.ptStageMissing, params: { attention: 'ptStageMissing' }, hint: 'Cases in PT without the stage of the PT' },
    { key: 'court', label: 'Court / CC No missing', value: t.gaps?.courtMissing, params: { attention: 'courtMissing' }, hint: 'Cases in PT without the court or the CC No' },
    { key: 'stage', label: 'Stage of the case not recorded', value: t.gaps?.noStage, params: { attention: 'noStage' }, hint: 'Cases without a stage of the case' },
    t.gaps?.firDateWrong > 0
      ? { key: 'fir', label: 'FIR date missing / wrong', value: (t.gaps?.firDateMissing || 0) + t.gaps.firDateWrong, params: { attention: 'firDateIssue' }, hint: `${fmt(t.gaps?.firDateMissing)} without the date · ${fmt(t.gaps.firDateWrong)} with a wrong year` }
      : { key: 'fir', label: 'FIR date missing', value: t.gaps?.firDateMissing, params: { attention: 'firDateMissing' }, hint: 'Cases without the FIR registration date' }
  ];
  const hearingKind = view === 'upcoming' ? 'upcoming' : view === 'info' ? 'info' : 'overdue';
  const hearingSource = hearingKind === 'upcoming' ? data?.hearingsUpcoming : hearingKind === 'info' ? data?.sppNotInformed : data?.hearingsOverdue;
  const hearingRows = (hearingSource || []).filter(c => matches(needle, c.crimeNo, c.wpCrlpNo, c.district, c.hcBench, c.petitioners));
  const hearingColumns = (kind) => [
    ...(kind === 'info' ? [] : [{
      key: 'hearing', header: kind === 'overdue' ? 'Hearing Was' : 'Hearing On', align: 'left', excelWidth: 14, value: c => formatCaseDate(c.hearingDate), sortValue: c => new Date(c.hearingDate).getTime(),
      render: c => (
        <div className="whitespace-nowrap">
          <span className="font-semibold text-ink-text mr-2">{formatCaseDate(c.hearingDate)}</span>
          {kind === 'overdue'
            ? <span className={`stamp ${c.daysAgo > 90 ? 'stamp-danger' : 'stamp-warning'}`}>{formatDuration(c.daysAgo)} ago</span>
            : <span className={`stamp ${c.inDays <= 7 ? 'stamp-warning' : 'stamp-info'}`}>{c.inDays === 0 ? 'Today' : c.inDays === 1 ? 'Tomorrow' : `in ${c.inDays} days`}</span>}
        </div>
      )
    }, { key: 'days', header: kind === 'overdue' ? 'Days Ago' : 'In Days', excelWidth: 10, value: c => (kind === 'overdue' ? c.daysAgo : c.inDays), screen: false }]),
    ...registerCols,
    ...(kind === 'info' ? [
      { key: 'stayDate', header: 'Date of Stay', align: 'left', excelWidth: 14, value: c => formatCaseDate(c.stayDate), sortValue: c => (c.stayDate ? new Date(c.stayDate).getTime() : null) },
      { key: 'days', header: 'Stay Since', excelHeader: 'Days on Stay', value: c => c.days, render: c => (c.days == null ? <span className="text-ink-text-faint">—</span> : <span className={`stamp ${c.days >= 365 ? 'stamp-danger' : 'stamp-warning'}`}>{formatDuration(c.days)}</span>) }
    ] : []),
    { key: 'spp', header: 'Spl PP', align: 'left', excelWidth: 24, value: c => c.sppName || '' }
  ];

  /* ── Excel: the sheets of the tab on screen ────────────────────────────────────── */
  const tabSheets = () => {
    const sheet = (sheetName, reportTitle, columns, rows, extra = {}) => excelSheet({ sheetName, reportTitle, columns, rows, ...extra });
    switch (activeTab) {
      case 'abstract': return { slug: 'Abstract', sheets: [
        sheet('Abstract', 'Abstract — Type of Case and Stage of the Case', abstractColumns, typeStageRows),
        sheet('By Year of FIR', 'Cases by Year of FIR', yearColumns, yearRows)
      ] };
      case 'district': return { slug: 'District_Wise', sheets: [sheet('District-wise', 'District-wise Case Status', districtColumns, districtRows)] };
      case 'io': return { slug: 'IO_Wise', sheets: [sheet('I.O-wise', 'I.O-wise Case Status', ioColumns, ioRows)] };
      case 'dept': return { slug: 'Department_Wise', sheets: [
        sheet('Department-wise', 'Department-wise AGOs and Cases', deptColumns, deptRows),
        sheet('Sub Departments', 'Department-wise AGOs and Cases — with Sub Departments', deptColumns, deptRows, { getChildren: r => r.subs })
      ] };
      case 'investigation': return { slug: 'Investigation', sheets: [
        sheet('District-wise', 'Under Investigation — Time Since FIR (District-wise)', invDistrictColumns, invDistrictRows),
        sheet('I.O-wise', 'Under Investigation — Time Since FIR (I.O-wise)', invIoColumns, invIoRows)
      ] };
      case 'pt': return { slug: 'PT', sheets: [
        sheet('District-wise', 'PT — Stage of the PT (District-wise)', ptDistrictColumns, ptDistrictRows),
        sheet('Court-wise', 'PT — Stage of the PT (Court-wise)', courtColumns, courtRows),
        sheet('Spl PP-wise', 'PT — Stage of the PT (Spl PP-wise)', ppColumns, ppRows)
      ] };
      case 'stay': return { slug: 'Stay', sheets: [sheet('Stay', 'High Court Stay — District-wise', stayColumns, stayRows)] };
      case 'stayage': return { slug: 'Stay_Age', sheets: [
        sheet('District-wise', 'Stay — Time Since the Stay (District-wise)', ageColumns, ageRows),
        sheet('Oldest Stays', 'Stays — Oldest First', oldestColumns, oldestRows, { showTotals: false })
      ] };
      case 'sc': return { slug: 'Supreme_Court', sheets: [sheet('Supreme Court', "Hon'ble Supreme Court — Petitions", scColumns, scRows, { showTotals: false })] };
      default: return { slug: 'Follow_Up', sheets: [
        sheet('Hearing Date Passed', 'Hearing Date Passed — Stay', hearingColumns('overdue'), data?.hearingsOverdue || [], { showTotals: false }),
        sheet('Upcoming Hearings', `Hearings in the Next ${hearingDays} Days`, hearingColumns('upcoming'), data?.hearingsUpcoming || [], { showTotals: false }),
        sheet('Info to IO Pending', 'Stays — Info to I.O by Counsel Pending', hearingColumns('info'), data?.sppNotInformed || [], { showTotals: false })
      ] };
    }
  };

  const exportTab = async () => {
    try {
      const { slug, sheets } = tabSheets();
      const [first, ...rest] = sheets;
      await exportTabularReportExcel({ bannerTitle: BANNER, scopeLabel, ...first, extraSheets: rest, fileSlug: `Case_Details_${slug}`, freezeColumns: 2 });
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export the report to Excel.');
    }
  };

  const exportFullRegister = async () => {
    try {
      await exportCourtCasesToExcel({ districtId, ...(caseType ? { caseType } : {}) }, scopeLabel);
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export court cases to Excel.');
    }
  };

  const stageLegend = <Legend items={STAGES.map(st => ({ key: st.key, color: st.color, label: st.label }))} />;
  // Only on the district-wise tables, and only when every district is in view
  const districtToggle = canPick && !districtId && (view === undefined || view === 'district') && (
    <label className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-ink-text-soft cursor-pointer select-none whitespace-nowrap no-print">
      <input type="checkbox" checked={hideEmpty} onChange={e => setHideEmpty(e.target.checked)} className="w-3.5 h-3.5 accent-[#000E89]" />
      Only districts with cases
    </label>
  );
  const summary = [
    { label: 'Total Cases', value: t.total, to: listLink() },
    ...TYPE_META.map(ty => ({ label: ty.short, value: t.types?.[ty.key], color: ty.color, to: listLink({ caseType: ty.value }) })),
    { label: 'Under Inv.', value: t.stages?.ui, color: STAGE_META[0].color, to: listLink({ caseStage: 'Under investigation' }) },
    { label: 'PT', value: t.stages?.pt, color: '#000E89', to: listLink({ caseStage: 'PT' }) },
    { label: 'Stay', value: t.casesPending, color: STATUS_META.Pending.color, to: listLink({ hcStatus: PENDING }) },
    { label: 'Supreme Court', value: t.scCases, to: listLink({ scStatus: 'filed' }) },
    { label: 'AGOs', value: t.agos }
  ];

  return (
    <div style={{ animation: 'fadeSlideIn 0.3s ease-out' }} className="report-print space-y-2.5 pb-2">
      {/* Title, filters and actions */}
      <div className="flex items-center justify-between flex-wrap gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-[19px] font-serif font-bold text-ink-text leading-tight">
            Case Details Reports<span className="hidden print:inline"> — {TABS.find(tab => tab.id === activeTab)?.label}</span>
          </h2>
          <p className="text-[11.5px] text-ink-text-soft">
            <span className="font-semibold text-ink-text">{scopeLabel}</span>
            <span className="hidden print:inline"> · as on {formatCaseDate(new Date())}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap no-print">
          {canPick ? (
            <SearchableSelect
              className="!w-auto min-w-[220px] !py-[7px] !bg-white"
              value={districtId}
              onChange={setDistrictId}
              options={[{ value: '', label: isGlobalUser ? 'All Districts (State-wide)' : 'All My Districts' }, ...districts.map(d => ({ value: d.id, label: d.name }))]}
              label="Filter by District"
            />
          ) : (
            <span className="font-mono text-xs font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" /> {userDistrictName}
            </span>
          )}
          <Segmented
            value={caseType}
            onChange={setCaseType}
            options={[{ value: '', label: 'All Types' }, ...CASE_TYPES.map(ty => ({ value: ty, label: ty === 'Criminal Misconduct' ? 'Crl. Misconduct' : ty }))]}
          />
          <button type="button" className="btn btn-excel btn-sm" onClick={exportTab} disabled={loading || !t.total}>
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button type="button" className="btn btn-secondary btn-sm !bg-white" onClick={exportFullRegister} disabled={loading || !t.total} title="Every case with all its fields">
            <Download className="w-3.5 h-3.5" /> Full Register
          </button>
          <button type="button" className="btn btn-secondary btn-sm !bg-white" onClick={() => window.print()} disabled={loading || !data}>
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button type="button" className="btn btn-secondary btn-sm !bg-white !px-2.5" onClick={load} title="Refresh the figures" aria-label="Refresh">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Report tabs, with the headline numbers beside them */}
      <div className="flex items-center justify-between gap-x-4 gap-y-2 flex-wrap">
        <div className="flex items-center flex-wrap p-0.5 rounded-lg bg-[#E9EEF8] border border-[#D5DEF0] no-print">
          {TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchTab(tab.id)}
              className={`flex items-center gap-1.5 px-2.5 py-[5px] rounded-md font-bold text-[12px] whitespace-nowrap transition-colors ${
                activeTab === tab.id ? 'bg-[#000E89] text-white shadow-[0_1px_3px_rgba(0,14,137,0.35)]' : 'text-ink-text hover:bg-white/70'
              }`}
            >
              <tab.icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
        {data && !error && (
          <div className="flex items-center gap-x-3.5 gap-y-1 flex-wrap text-[12px]">
            {summary.map(s => {
              const body = (
                <>
                  {s.color && <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />}
                  <span className="text-ink-text-soft">{s.label}</span>
                  <span className="font-bold text-ink-text tabular-nums">{fmt(s.value)}</span>
                </>
              );
              return s.to
                ? <Link key={s.label} to={s.to} className="inline-flex items-center gap-1.5 whitespace-nowrap hover:underline">{body}</Link>
                : <span key={s.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">{body}</span>;
            })}
          </div>
        )}
      </div>

      {loading && !data ? (
        <div className="h-96 skeleton-card rounded-xl" />
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center text-rose-800">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-rose-600" />
          <h3 className="font-serif font-bold text-base">{error}</h3>
          <button type="button" onClick={load} className="mt-3 px-4 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700">Retry</button>
        </div>
      ) : !t.total ? (
        <div className="bg-white border border-[#D5DEF0] rounded-xl py-16 text-center">
          <Landmark className="w-10 h-10 mx-auto text-ink-text-faint mb-3" strokeWidth={1.5} />
          <h3 className="font-serif text-[17px] text-ink-text">No cases on record{caseType ? ` for ${caseType}` : ''}</h3>
          <p className="text-[12.5px] text-ink-text-soft mt-1">Reports appear once cases are registered.</p>
          <button type="button" className="btn btn-primary btn-sm mt-4" onClick={() => navigate('/court-cases/new')}>Add Case</button>
        </div>
      ) : (
        <>
          {activeTab === 'abstract' && (
            <div className="space-y-3">
              <Panel icon={Layers} title="Type of Case and Stage of the Case" subtitle="Every case by its type and where it stands · click a number to open the cases" bodyClass="p-0">
                  <DataTable columns={abstractColumns} rows={typeStageRows} rowKey={r => r.key} />
                  <div className="px-3.5 py-2.5 border-t border-[#E4EAF6]">
                    <SegBar height={12} segments={STAGE_META.map(st => ({ key: st.key, label: st.label, value: t.stages?.[st.key] || 0, color: st.color }))} />
                    <Legend className="mt-2" items={STAGE_META.filter(st => t.stages?.[st.key] > 0).map(st => ({ key: st.key, color: st.color, label: `${st.label} ${fmt(t.stages[st.key])} (${pct(t.stages[st.key], t.total)}%)` }))} />
                  </div>
              </Panel>
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
                <div className="xl:col-span-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 print:grid-cols-3 gap-3 min-w-0">
                  <Panel icon={Users} title="AGOs — Status of the AGO" subtitle={`${fmt(t.agos)} AGOs in ${fmt(t.agoCases)} cases`} bodyClass="p-0">
                    <MiniTable
                      headers={['Status of the AGO', 'AGOs', '%']}
                      rows={[
                        ...AGO_STATUS_META.map(st => ({
                          key: st.key,
                          cells: [
                            <span key="l" className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-[2px] shrink-0" style={{ background: st.color }} />{st.label}</span>,
                            <CountLink key="v" value={t.agoStatus?.[st.key]} to={listLink({ agoStatus: st.value })} tone={st.key === 'stay' ? STAY_TONE : undefined} />,
                            `${pct(t.agoStatus?.[st.key], t.agos)}%`
                          ]
                        })),
                        ...(t.agoStatus?.none > 0 ? [{ key: 'none', cells: [<span key="l" className="italic font-normal text-ink-text-soft">Not recorded</span>, <CountLink key="v" value={t.agoStatus.none} tone={WARN_TONE} />, `${pct(t.agoStatus.none, t.agos)}%`] }] : []),
                        { key: 'dept', cells: ['Departments', <CountLink key="v" value={t.departmentCount} to="/court-cases/reports?tab=dept" />, ''] }
                      ]}
                    />
                  </Panel>
                  <Panel icon={Scale} title="PT — Stage of the PT" subtitle={`${fmt(t.stages?.pt)} cases in PT`} bodyClass="p-0">
                    <MiniTable
                      headers={['Stage of the PT', 'Cases', '%']}
                      rows={[
                        ...ptStageList.map(s => ({ key: s, cells: [s, <CountLink key="v" value={t.ptStages?.[s]} to={listLink({ ptStage: s })} />, `${pct(t.ptStages?.[s], t.stages?.pt)}%`] })),
                        { key: 'none', cells: [<span key="l" className="italic font-normal text-ink-text-soft">Not recorded</span>, <CountLink key="v" value={t.ptStages?.none} to={listLink({ ptStage: '__none' })} tone={WARN_TONE} />, `${pct(t.ptStages?.none, t.stages?.pt)}%`] },
                        { key: 'ja', cells: ['Judgement — Acquittal', <CountLink key="v" value={t.judgements?.acquittal} to={listLink({ judgementResult: 'Acquittal' })} />, ''] },
                        { key: 'jc', cells: ['Judgement — Conviction', <CountLink key="v" value={t.judgements?.conviction} to={listLink({ judgementResult: 'Conviction' })} />, ''] }
                      ]}
                    />
                  </Panel>
                  <Panel icon={Landmark} title="Stay and Supreme Court" subtitle={`${fmt(t.petitions)} High Court petitions in ${fmt(t.stayCases)} cases`} bodyClass="p-0">
                    <MiniTable
                      headers={['High Court / Supreme Court', 'Count']}
                      rows={[
                        { cells: ['Cases with stay', <CountLink key="v" value={t.casesPending} to={listLink({ hcStatus: PENDING })} tone={STAY_TONE} />] },
                        { cells: ['Petitions — Stay', <CountLink key="v" value={t.pending} to={listLink({ hcStatus: PENDING })} />] },
                        { cells: ['Petitions — Vacated', <CountLink key="v" value={t.vacated} to={listLink({ hcStatus: 'Vacated' })} />] },
                        { cells: ['Petitions — Quashed', <CountLink key="v" value={t.quash} to={listLink({ hcStatus: 'Quash' })} />] },
                        { cells: ['Partial stay cases', <CountLink key="v" value={t.partialStayCases} />] },
                        { cells: ['Supreme Court — cases', <CountLink key="v" value={t.scCases} to={listLink({ scStatus: 'filed' })} />] },
                        { cells: ['Supreme Court — orders received', <CountLink key="v" value={t.scWithOrder} />] }
                      ]}
                    />
                  </Panel>
                </div>
                <Panel icon={Layers} title="Cases by Year of FIR" subtitle="When the cases were registered, by type and by the stage reached" className="xl:col-span-8 print:break-before-page" bodyClass="p-0" action={stageLegend}>
                <DataTable columns={yearColumns} rows={yearRows} rowKey={r => r.year} />
                {(t.gaps?.firDateMissing > 0 || t.gaps?.firDateWrong > 0) && (
                  <p className="px-3.5 py-2 text-[11.5px] text-ink-text-soft border-t border-[#E4EAF6]">
                    Not counted here:{' '}
                    {t.gaps?.firDateMissing > 0 && <><Link to={listLink({ attention: 'firDateMissing' })} className="text-[#000E89] font-bold hover:underline">{fmt(t.gaps.firDateMissing)} cases</Link> without an FIR date</>}
                    {t.gaps?.firDateMissing > 0 && t.gaps?.firDateWrong > 0 && ' · '}
                    {t.gaps?.firDateWrong > 0 && <><Link to={listLink({ attention: 'firDateWrong' })} className="text-[#B42318] font-bold hover:underline">{fmt(t.gaps.firDateWrong)} cases</Link> with a wrong year in the FIR date</>}
                  </p>
                )}
                </Panel>
              </div>
            </div>
          )}

          {activeTab === 'district' && (
            <Panel icon={MapPin} title="District-wise Case Status" subtitle="Cases of each district by type and stage, stay and its AGOs · click a number to open the cases, a heading to sort" bodyClass="p-0" action={<>{stageLegend}{districtToggle}</>}>
              <DataTable columns={districtColumns} rows={districtRows} rowKey={r => r.districtId} maxHeightClass={TABLE_H} minWidthClass="min-w-[1180px]" />
            </Panel>
          )}

          {activeTab === 'io' && (
            <Panel
              icon={UserCheck} title="I.O-wise Case Status" subtitle={`${fmt(t.ioCount)} investigating officers · every case of the I.O / Holding I.O by type and stage`} bodyClass="p-0"
              action={<SearchBox value={query} onChange={setQuery} placeholder="Search I.O name, rank, district…" />}
            >
              <DataTable columns={ioColumns} rows={ioRows} rowKey={r => r.value} maxHeightClass={TABLE_H} minWidthClass="min-w-[1180px]" empty="No I.O matches this search." />
            </Panel>
          )}

          {activeTab === 'dept' && (
            <Panel
              icon={Building2} title="Department-wise AGOs and Cases" bodyClass="p-0"
              subtitle={`${fmt(t.agos)} AGOs of ${fmt(t.departmentCount)} departments · a case with AGOs of two departments counts under both · open a row for its sub departments`}
              action={<SearchBox value={query} onChange={setQuery} placeholder="Search department…" />}
            >
              <DataTable columns={deptColumns} rows={deptRows} rowKey={r => r.value} getChildren={r => (r.subs.length > 1 || r.subs[0]?.recorded ? r.subs : [])} maxHeightClass={TABLE_H} minWidthClass="min-w-[1240px]" empty="No department matches this search." />
            </Panel>
          )}

          {activeTab === 'investigation' && (
            <Panel
              icon={Search} title="Under Investigation — Time Since FIR" bodyClass="p-0"
              subtitle={`${fmt(t.stages?.ui)} cases under investigation · ${fmt(t.investigationOver2y)} of them registered more than 2 years ago`}
              action={<>
                {districtToggle}
                {view === 'io' && <SearchBox value={query} onChange={setQuery} placeholder="Search I.O name, district…" />}
                <Segmented value={view} onChange={setView} options={[{ value: 'district', label: 'District-wise' }, { value: 'io', label: 'I.O-wise' }]} />
              </>}
            >
              {view === 'io'
                ? <DataTable key="io" columns={invIoColumns} rows={invIoRows} rowKey={r => r.value} defaultSort={{ key: 'inv_total', dir: 'desc' }} maxHeightClass={TABLE_H} empty="No I.O matches this search." />
                : <DataTable key="district" columns={invDistrictColumns} rows={invDistrictRows} rowKey={r => r.districtId} maxHeightClass={TABLE_H} />}
            </Panel>
          )}

          {activeTab === 'pt' && (
            <Panel
              icon={Scale} title="PT — Stage of the PT and Judgement" bodyClass="p-0"
              subtitle={t.ptStages?.none
                ? `${fmt(t.stages?.pt)} cases in PT · ${fmt(t.ptStages.none)} of them have no stage of the PT recorded`
                : `${fmt(t.stages?.pt)} cases in PT`}
              action={<>
                {districtToggle}
                {view !== 'district' && <SearchBox value={query} onChange={setQuery} placeholder={view === 'court' ? 'Search court, Spl PP…' : 'Search Spl PP, court…'} />}
                <Segmented value={view} onChange={setView} options={[{ value: 'district', label: 'District-wise' }, { value: 'court', label: 'Court-wise' }, { value: 'pp', label: 'Spl PP-wise' }]} />
              </>}
            >
              {view === 'court'
                ? <DataTable key="court" columns={courtColumns} rows={courtRows} rowKey={r => r.value} maxHeightClass={TABLE_H} minWidthClass="min-w-[1180px]" empty="No court matches this search." />
                : view === 'pp'
                  ? <DataTable key="pp" columns={ppColumns} rows={ppRows} rowKey={r => r.value} maxHeightClass={TABLE_H} minWidthClass="min-w-[1180px]" empty="No Spl PP matches this search." />
                  : <DataTable key="district" columns={ptDistrictColumns} rows={ptDistrictRows} rowKey={r => r.districtId} maxHeightClass={TABLE_H} minWidthClass="min-w-[1080px]" />}
            </Panel>
          )}

          {activeTab === 'stay' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
              <Panel
                icon={Landmark} title="High Court Stay — District-wise" className="xl:col-span-8" bodyClass="p-0"
                subtitle="Stay, Vacated and Quashed count petitions — a case can have more than one"
                action={districtToggle}
              >
                <DataTable columns={stayColumns} rows={stayRows} rowKey={r => r.districtId} maxHeightClass={TABLE_H} minWidthClass="min-w-[900px]" empty="No High Court petitions." />
              </Panel>
              {/* The side tables scroll on their own, so the page stays in one screen */}
              <div className="xl:col-span-4 space-y-3 min-w-0 xl:max-h-[calc(100vh-214px)] xl:overflow-y-auto xl:pr-1 print:max-h-none print:overflow-visible">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
                  <Panel icon={Landmark} title="Bench-wise" subtitle="Petitions before each bench" bodyClass="p-0">
                    <MiniTable
                      headers={['High Court Bench', 'Petitions', 'Stay', 'Vacated', 'Quashed']}
                      rows={(data.byBench || []).map(b => {
                        const base = b.bench === 'Not recorded' ? {} : { hcBench: b.bench };
                        return { key: b.bench, cells: [
                          b.bench === 'Not recorded' ? <span key="l" className="italic font-normal text-ink-text-soft">Bench not recorded</span> : b.bench,
                          <CountLink key="t" strong value={b.total} to={b.bench === 'Not recorded' ? null : listLink(base)} />,
                          <CountLink key="p" value={b.pending} to={b.bench === 'Not recorded' ? null : listLink({ ...base, hcStatus: PENDING })} tone={STAY_TONE} />,
                          <CountLink key="v" value={b.vacated} to={b.bench === 'Not recorded' ? null : listLink({ ...base, hcStatus: 'Vacated' })} />,
                          <CountLink key="q" value={b.quash} to={b.bench === 'Not recorded' ? null : listLink({ ...base, hcStatus: 'Quash' })} />
                        ] };
                      })}
                    />
                  </Panel>
                  <Panel icon={ClipboardList} title="Follow-up of the Petitions" subtitle="As recorded against each petition · opens the cases" bodyClass="p-0">
                    <MiniTable
                      headers={['Step', 'Done', 'Not Done', 'Not Recorded']}
                      rows={processRows.map(p => {
                        const g = data.process?.[p.key] || {};
                        return { key: p.key, cells: [
                          <div key="l"><div>{p.label}</div><div className="text-[10.5px] font-normal text-ink-text-faint">{p.yes} / {p.no}</div></div>,
                          <CountLink key="y" value={g[p.yes]} to={listLink({ [p.key]: p.yes })} />,
                          <CountLink key="n" value={g[p.no]} to={listLink({ [p.key]: p.no })} tone={p.key === 'appealToSc' || p.key === 'clcOpinion' ? undefined : WARN_TONE} />,
                          <CountLink key="x" value={g.none} to={listLink({ [p.key]: '__none' })} tone="text-ink-text-soft hover:text-ink-text" />
                        ] };
                      })}
                    />
                  </Panel>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Panel icon={Gavel} title="Stay Type" bodyClass="p-0">
                    <MiniTable
                      headers={['Stay Type', 'Petitions']}
                      rows={(data.byStayType || []).map(s => ({ key: s.stayType, cells: [s.stayType, <CountLink key="v" value={s.count} to={listLink({ stayType: s.stayType })} />] }))}
                    />
                  </Panel>
                  <Panel icon={Layers} title="Petition Type" bodyClass="p-0">
                    <MiniTable
                      headers={['Petition Type', 'Petitions']}
                      rows={(data.byPetitionType || []).map(s => ({ key: s.petitionType, cells: [
                        s.petitionType === 'Not recorded' ? <span key="l" className="italic font-normal text-ink-text-soft">Not recorded</span> : s.petitionType,
                        <CountLink key="v" value={s.count} to={listLink({ petitionType: s.petitionType === 'Not recorded' ? '__none' : s.petitionType })} />
                      ] }))}
                    />
                  </Panel>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'stayage' && (
            <Panel
              icon={Hourglass} title="Stay — Time Since the Stay" bodyClass="p-0"
              subtitle={`${fmt(t.pending)} stays · ${fmt(t.longPending)} of them older than 1 year`}
              action={<>
                {districtToggle}
                {view === 'oldest' && <SearchBox value={query} onChange={setQuery} placeholder="Search crime no, petition, district…" />}
                <Segmented value={view} onChange={setView} options={[{ value: 'district', label: 'District-wise' }, { value: 'oldest', label: 'Oldest stays', count: (data.watchlist || []).length }]} />
              </>}
            >
              {view === 'oldest'
                ? <DataTable key="oldest" columns={oldestColumns} rows={oldestRows} rowKey={c => c.petitionId || c.id} showTotals={false} maxHeightClass={TABLE_H} onRowClick={c => navigate(`/court-cases/${c.id}`)} empty="No stays match this search." />
                : <DataTable key="district" columns={ageColumns} rows={ageRows} rowKey={r => r.districtId} maxHeightClass={TABLE_H} empty="No stays." />}
            </Panel>
          )}

          {activeTab === 'sc' && (
            <Panel
              icon={Gavel} title="Hon'ble Supreme Court — Petitions" bodyClass="p-0"
              subtitle={`${fmt((data.scMatters || []).length)} petitions in ${fmt(t.scCases)} cases · orders received in ${fmt(t.scWithOrder)} · click a row to open the case`}
              action={<SearchBox value={query} onChange={setQuery} placeholder="Search crime no, petition, counsel…" />}
            >
              <DataTable columns={scColumns} rows={scRows} rowKey={c => c.petitionId} showTotals={false} maxHeightClass={TABLE_H} minWidthClass="min-w-[1240px]" onRowClick={c => navigate(`/court-cases/${c.id}`)} empty="No Supreme Court petitions." />
            </Panel>
          )}

          {activeTab === 'followup' && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2">
                {followUps.map(f => (
                  <Link
                    key={f.key}
                    to={listLink(f.params)}
                    title={f.hint}
                    className={`rounded-lg border px-2.5 py-1.5 transition-colors ${!f.value ? 'bg-white border-[#D5DEF0]' : f.danger ? 'bg-rose-50 border-rose-200 hover:border-rose-400' : 'bg-amber-50/70 border-amber-200 hover:border-amber-400'}`}
                  >
                    <div className="font-serif text-[20px] font-bold text-ink-text tabular-nums leading-tight">{fmt(f.value)}</div>
                    <div className="text-[11px] font-semibold text-ink-text-soft leading-snug">{f.label}</div>
                  </Link>
                ))}
              </div>
              <Panel
                icon={ClipboardList} bodyClass="p-0"
                title={hearingKind === 'overdue' ? 'Hearing Date Passed' : hearingKind === 'upcoming' ? `Hearings in the Next ${hearingDays} Days` : 'Info to I.O by Counsel Pending'}
                subtitle={hearingKind === 'overdue'
                  ? 'The next hearing date of these stays is in the past · enter the outcome or the new hearing date'
                  : hearingKind === 'upcoming' ? 'Brief the counsel and the I.O before these dates' : 'Stays without the date the counsel informed the I.O'}
                action={<>
                  <SearchBox value={query} onChange={setQuery} placeholder="Search crime no, petition, district…" />
                  <Segmented value={hearingKind} onChange={setView} options={[
                    { value: 'overdue', label: 'Hearing date passed', count: (data.hearingsOverdue || []).length },
                    { value: 'upcoming', label: 'Upcoming hearings', count: (data.hearingsUpcoming || []).length },
                    { value: 'info', label: 'Info to I.O pending', count: (data.sppNotInformed || []).length }
                  ]} />
                </>}
              >
                <DataTable
                  key={hearingKind} columns={hearingColumns(hearingKind)} rows={hearingRows} rowKey={c => c.petitionId || c.id} showTotals={false}
                  maxHeightClass="max-h-[calc(100vh-337px)]" onRowClick={c => navigate(`/court-cases/${c.id}`)}
                  empty={needle ? 'No petitions match this search.' : hearingKind === 'upcoming' ? 'No hearings recorded in this period.' : 'Nothing pending.'}
                />
              </Panel>
            </>
          )}

        </>
      )}
    </div>
  );
}
