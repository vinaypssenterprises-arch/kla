import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  MapPin, Landmark, Users, Hourglass, FileSpreadsheet, RefreshCw, Printer, Filter, AlertCircle,
  Search, Gavel, Scale, Download, Layers, ClipboardList, CalendarClock, Search as SearchIcon
} from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, visibleDistricts, myDistrictNames } from '../lib/userDistricts';
import { exportTabularReportExcel, exportCourtCasesToExcel } from '../lib/exports';
import {
  STATUS_META, AGING_COLORS, PENDING, fetchCourtCaseAnalytics, formatCaseDate, formatDuration,
  STAGE_META, TYPE_META, INV_AGE_COLORS
} from '../lib/courtCases';

const BANNER = 'KARNATAKA LOKAYUKTA · CASE DETAILS REGISTER';

// Case Status first: every case has a stage, while only some have High Court petitions
const TABS = [
  { id: 'status', label: 'Case Status', icon: Layers },
  { id: 'pendency', label: 'Investigation & Trial', icon: Gavel },
  { id: 'district', label: 'HC Stays', icon: MapPin },
  { id: 'bench', label: 'Bench-wise', icon: Landmark },
  { id: 'spp', label: 'SPP-wise', icon: Users },
  { id: 'aging', label: 'Stay Aging', icon: Hourglass },
  { id: 'followup', label: 'Follow-up', icon: ClipboardList }
];
const DEFAULT_TAB = 'status';
// Tabs with one row per district (the "Only districts with cases" switch applies)
const DISTRICT_TABS = ['status', 'pendency', 'district', 'aging'];

const thClass = 'py-3 px-3 text-[10.5px] uppercase tracking-[0.06em] text-ink-text-soft font-bold bg-[#F5F2E9] border-b border-[#D8CEB2] whitespace-nowrap';
const tdClass = 'py-2.5 px-3 text-[12.5px] border-b border-[#EFEAD9] text-center tabular-nums';
const tdLeft = 'py-2.5 px-3 text-[12.5px] border-b border-[#EFEAD9] text-left';
const footTd = `${tdClass} font-bold text-ink-text border-t-2 border-t-[#D8CEB2]`;
const groupTh = 'pt-2.5 pb-1 px-3 text-[10px] uppercase tracking-[0.08em] text-[#000E89] font-bold bg-[#F5F2E9] text-center border-b border-[#D8CEB2] border-l border-l-[#E3DAC4]';

function StageLegend() {
  return (
    <div className="flex items-center gap-3 flex-wrap text-[11px] text-ink-text-soft">
      {STAGE_META.map(st => (
        <span key={st.key} className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: st.color }} />
          {st.label}
        </span>
      ))}
    </div>
  );
}

// Cases of a row split by stage, as one thin bar
function StageBar({ stages, total, thick = false }) {
  if (!total) return null;
  return (
    <div
      className={`flex w-full max-w-[220px] rounded-full overflow-hidden bg-parchment-2 gap-[1px] ${thick ? 'h-2.5' : 'h-1.5 mt-1'}`}
      role="img"
      aria-label={STAGE_META.filter(st => stages[st.key]).map(st => `${st.label}: ${stages[st.key]}`).join(', ')}
    >
      {STAGE_META.filter(st => stages[st.key] > 0).map(st => (
        <div key={st.key} style={{ flex: stages[st.key], backgroundColor: st.color }} title={`${st.label}: ${stages[st.key]}`} />
      ))}
    </div>
  );
}

// Hearings coming up, or past hearing dates with the stay still in force
function HearingTable({ title, subtitle, rows, kind, navigate, onExport }) {
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = rows.filter(c => !needle || [c.crimeNo, c.wpCrlpNo, c.district, c.sppName, c.hcBench, c.petitioners].some(v => (v || '').toLowerCase().includes(needle)));
  return (
    <ReportSection
      title={title}
      subtitle={`${subtitle} · ${rows.length} petition${rows.length === 1 ? '' : 's'}`}
      actions={rows.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap no-print">
          <div className="relative w-full sm:w-[240px]">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-text-faint pointer-events-none" />
            <input type="text" className="app-input !py-2 pl-9 text-[13px]" placeholder="Search crime no, petition, district…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <button type="button" className="btn btn-excel btn-sm" onClick={onExport}><FileSpreadsheet className="w-3.5 h-3.5" /> Export</button>
        </div>
      )}
    >
      {shown.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13px] text-ink-text-soft">
          {needle ? 'No petitions match this search.' : kind === 'overdue' ? 'No past hearing dates — every stay has a current hearing date or none recorded.' : 'No hearings recorded in this period.'}
        </p>
      ) : (
        <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={`${thClass} w-12 text-center`}>Sl</th>
                <th className={`${thClass} text-left`}>{kind === 'overdue' ? 'Hearing Was' : 'Hearing On'}</th>
                <th className={`${thClass} text-left`}>Crime No</th>
                <th className={`${thClass} text-left`}>Petition No · Bench · Petitioners</th>
                <th className={`${thClass} text-left`}>District</th>
                <th className={`${thClass} text-left`}>SPP</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c, idx) => (
                <tr key={c.petitionId || c.id} onClick={() => navigate(`/court-cases/${c.id}`)} className={`${idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'} hover:bg-[#F4EEDF] cursor-pointer transition-colors`}>
                  <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                  <td className={`${tdLeft} whitespace-nowrap`}>
                    <div className="font-semibold text-ink-text">{formatCaseDate(c.hearingDate)}</div>
                    {kind === 'overdue'
                      ? <span className={`stamp ${c.daysAgo > 90 ? 'stamp-danger' : 'stamp-warning'}`}>{formatDuration(c.daysAgo)} ago</span>
                      : <span className={`stamp ${c.inDays <= 7 ? 'stamp-warning' : 'stamp-info'}`}>{c.inDays === 0 ? 'Today' : c.inDays === 1 ? 'Tomorrow' : `in ${c.inDays} days`}</span>}
                  </td>
                  <td className={`${tdLeft} font-mono font-bold text-maroon`}>{c.crimeNo}</td>
                  <td className={tdLeft}>
                    <span className="font-mono font-semibold text-ink-text">{c.wpCrlpNo || '—'}</span>
                    {c.hcBench && <span className="text-ink-text-soft"> · {c.hcBench}</span>}
                    {c.petitioners && <div className="text-[11.5px] text-ink-text-faint">{c.petitioners}</div>}
                  </td>
                  <td className={`${tdLeft} font-medium text-ink-text`}>{c.district}</td>
                  <td className={`${tdLeft} text-ink-text-soft`}>{c.sppName || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ReportSection>
  );
}

function MiniKpi({ icon: Icon, label, value, color, to }) {
  const Box = to ? Link : 'div';
  return (
    <Box {...(to ? { to } : {})} className={`block bg-[#FFFDF7] border border-rule/80 rounded-lg px-3.5 py-2.5 shadow-2xs ${to ? 'hover:border-brass transition-colors' : ''}`}>
      <div className="text-[10.5px] font-semibold text-ink-text-soft uppercase tracking-wider flex items-center gap-1.5">
        <Icon className="w-3.5 h-3.5" style={{ color: color || '#A97B33' }} />
        {label}
      </div>
      <div className="text-[22px] font-serif font-bold text-ink-text mt-0.5 tabular-nums leading-tight">{Number(value || 0).toLocaleString('en-IN')}</div>
    </Box>
  );
}

// Count cell that drills into the register; zero renders as a quiet dot
function CountLink({ value, to, tone }) {
  if (!value) return <span className="text-ink-text-faint">·</span>;
  return <Link to={to} className={`font-semibold hover:underline ${tone || 'text-ink-text hover:text-maroon'}`}>{value}</Link>;
}

function ReportSection({ title, subtitle, actions, children }) {
  return (
    <section className="bg-[#FFFDF7] border border-rule rounded-xl shadow-soft overflow-hidden">
      <div className="px-5 py-3.5 border-b border-rule/50 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-[15px] font-serif font-bold text-ink-text">{title}</h3>
          {subtitle && <p className="text-[11.5px] text-ink-text-soft">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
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

  const [activeTab, setActiveTab] = useState(TABS.some(t => t.id === searchParams.get('tab')) ? searchParams.get('tab') : DEFAULT_TAB);
  const [districtId, setDistrictId] = useState('');
  const [districts, setDistricts] = useState([]);
  const [hideEmpty, setHideEmpty] = useState(true);
  const [registerSearch, setRegisterSearch] = useState('');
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
      setData(await fetchCourtCaseAnalytics(districtId));
    } catch (err) {
      setError(err.message || 'Could not load court case reports.');
    } finally {
      setLoading(false);
    }
  }, [districtId]);

  useEffect(() => { load(); }, [load]);

  const switchTab = (id) => {
    setActiveTab(id);
    setSearchParams(id === DEFAULT_TAB ? {} : { tab: id }, { replace: true });
  };

  const t = data?.totals || {};
  const scopeLabel = !canPick
    ? `${userDistrictName} District`
    : districtId ? (districts.find(d => d.id === districtId)?.name || 'Selected District') : (isGlobalUser ? 'State-wide (All Districts)' : myDistrictNames().join(', '));

  const listLink = (params = {}) => {
    const qs = new URLSearchParams();
    if (canPick && districtId && !params.districtId) qs.set('districtId', districtId);
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return `/court-cases${qs.toString() ? `?${qs}` : ''}`;
  };

  const districtRows = useMemo(() => (data?.byDistrict || []).filter(d => !hideEmpty || d.total > 0), [data, hideEmpty]);
  // Case Status counts every case; the stay tables only districts that have them
  const caseRows = districtRows;
  const invBuckets = data?.investigationAgeBuckets || [];
  const ptStageList = data?.ptStageList || [];
  const invRows = useMemo(() => districtRows.filter(d => !hideEmpty || d.stages?.ui > 0), [districtRows, hideEmpty]);
  const ptRows = useMemo(() => districtRows.filter(d => !hideEmpty || d.stages?.pt > 0), [districtRows, hideEmpty]);
  const followUps = [
    { key: 'overdue', label: 'Hearing date passed', value: t.hearingsOverdue, params: { attention: 'hearingOverdue' }, hint: 'Stay in force, hearing date in the past', tone: 'bg-rose-50 border-rose-200' },
    { key: 'upcoming', label: `Hearings · next ${data?.hearingWindowDays || 30} days`, value: t.hearingsUpcoming, params: { attention: 'hearingUpcoming' }, hint: 'Prepare counsel and IO', tone: 'bg-[#EEF2FB] border-[#CBD8EF]' },
    { key: 'spp', label: 'SPP not informed', value: t.sppNotInformed, params: { attention: 'sppNotInformed' }, hint: 'Stays without an information date', tone: 'bg-amber-50 border-amber-200' },
    { key: 'inv2y', label: 'Investigation > 2 years', value: t.investigationOver2y, params: { attention: 'investigationOver2y' }, hint: 'Under investigation since the FIR', tone: 'bg-amber-50 border-amber-200' },
    { key: 'pt', label: 'PT stage not recorded', value: t.gaps?.ptStageMissing, params: { attention: 'ptStageMissing' }, hint: 'Cases in trial without the PT stage', tone: 'bg-amber-50 border-amber-200' },
    { key: 'court', label: 'Court / CC No missing', value: t.gaps?.courtMissing, params: { attention: 'courtMissing' }, hint: 'Cases in trial without court or CC No', tone: 'bg-amber-50 border-amber-200' },
    { key: 'stage', label: 'Stage not recorded', value: t.gaps?.noStage, params: { attention: 'noStage' }, hint: 'Cases without a stage of the case', tone: 'bg-amber-50 border-amber-200' },
    { key: 'fir', label: 'FIR date missing', value: t.gaps?.firDateMissing, params: { attention: 'firDateMissing' }, hint: 'Cases without the FIR registration date', tone: 'bg-amber-50 border-amber-200' }
  ];
  const agingBuckets = data?.agingBuckets || [];
  const agingTotals = useMemo(() => Object.fromEntries((data?.aging || []).map(a => [a.key, a.count])), [data]);
  // SPP rows cover cases with an SPP assigned or a High Court petition, not every case
  const sppCaseTotal = (data?.bySpp || []).reduce((n, r) => n + r.total, 0);
  const needle = registerSearch.trim().toLowerCase();
  const pendingRegister = useMemo(
    () => (data?.watchlist || []).filter(c => !needle || [c.crimeNo, c.wpCrlpNo, c.district, c.sppName, c.hcBench, c.petitioners].some(v => (v || '').toLowerCase().includes(needle))),
    [data, needle]
  );

  const exportTab = async () => {
    try {
      // Stay in Force / Vacated / Quashed count High Court petitions (a case can have several);
      // the first column counts cases for districts and SPPs, petitions for benches
      const statusCols = (totalHeader) => [
        { header: totalHeader, key: 'total', width: 11, bold: true },
        { header: 'Stay (Petitions)', key: 'pending', width: 13 },
        { header: 'Vacated (Petitions)', key: 'vacated', width: 12 },
        { header: 'Quashed (Petitions)', key: 'quash', width: 12 }
      ];
      const statusTotals = { total: t.total || 0, pending: t.pending || 0, vacated: t.vacated || 0, quash: t.quash || 0 };

      if (activeTab === 'status') {
        await exportTabularReportExcel({
          bannerTitle: BANNER,
          reportTitle: 'District-wise Case Status — Type, Stage and AGOs',
          sheetName: 'Case Status',
          scopeLabel,
          columns: [
            { header: 'Sl No', key: 'sl', width: 7 },
            { header: 'District', key: 'district', width: 22, align: 'left', bold: true },
            { header: 'Total Cases', key: 'total', width: 10, bold: true },
            ...TYPE_META.map(ty => ({ header: ty.label, key: `type_${ty.key}`, width: 11 })),
            ...STAGE_META.map(st => ({ header: st.label, key: `stage_${st.key}`, width: 13 })),
            { header: 'AGOs', key: 'agoCount', width: 8, bold: true },
            { header: 'AGOs Under Investigation', key: 'ago_ui', width: 13 },
            { header: 'AGOs Charge Sheeted', key: 'ago_cs', width: 12 },
            { header: 'AGOs on Stay', key: 'ago_stay', width: 10 }
          ],
          rows: caseRows.map((r, i) => ({
            sl: i + 1, district: r.district, total: r.total, agoCount: r.agoCount,
            ...Object.fromEntries(TYPE_META.map(ty => [`type_${ty.key}`, r.types[ty.key]])),
            ...Object.fromEntries(STAGE_META.map(st => [`stage_${st.key}`, r.stages[st.key]])),
            ago_ui: r.agoStatus.ui, ago_cs: r.agoStatus.cs, ago_stay: r.agoStatus.stay
          })),
          totalsRow: {
            sl: '', district: 'TOTAL', total: t.total || 0, agoCount: t.agos || 0,
            ...Object.fromEntries(TYPE_META.map(ty => [`type_${ty.key}`, t.types?.[ty.key] || 0])),
            ...Object.fromEntries(STAGE_META.map(st => [`stage_${st.key}`, t.stages?.[st.key] || 0])),
            ago_ui: t.agoStatus?.ui || 0, ago_cs: t.agoStatus?.cs || 0, ago_stay: t.agoStatus?.stay || 0
          },
          fileSlug: 'Case_Details_Case_Status'
        });
      } else if (activeTab === 'pendency') {
        await exportTabularReportExcel({
          bannerTitle: BANNER,
          reportTitle: 'Under Investigation — Time Since FIR',
          sheetName: 'Investigation Age',
          scopeLabel,
          columns: [
            { header: 'Sl No', key: 'sl', width: 7 },
            { header: 'District', key: 'district', width: 22, align: 'left', bold: true },
            ...invBuckets.map(b => ({ header: b.label, key: b.key, width: 13 })),
            { header: 'Under Investigation', key: 'ui', width: 13, bold: true }
          ],
          rows: invRows.map((r, i) => ({ sl: i + 1, district: r.district, ...r.invAging, ui: r.stages.ui })),
          totalsRow: { sl: '', district: 'TOTAL', ...(t.invAging || {}), ui: t.stages?.ui || 0 },
          extraSheets: [{
            sheetName: 'Trial (PT)',
            reportTitle: 'In Trial (PT) — Stage of the PT and Judgement',
            columns: [
              { header: 'Sl No', key: 'sl', width: 7 },
              { header: 'District', key: 'district', width: 22, align: 'left', bold: true },
              ...ptStageList.map((st, i) => ({ header: st, key: `p${i}`, width: 14 })),
              { header: 'Not Recorded', key: 'none', width: 11 },
              { header: 'In Trial', key: 'pt', width: 10, bold: true },
              { header: 'Acquittal', key: 'acquittal', width: 10 },
              { header: 'Conviction', key: 'conviction', width: 10 }
            ],
            rows: ptRows.map((r, i) => ({
              sl: i + 1, district: r.district, none: r.ptStages.none, pt: r.stages.pt, acquittal: r.acquittal, conviction: r.conviction,
              ...Object.fromEntries(ptStageList.map((st, j) => [`p${j}`, r.ptStages[st]]))
            })),
            totalsRow: {
              sl: '', district: 'TOTAL', none: t.ptStages?.none || 0, pt: t.stages?.pt || 0,
              acquittal: t.judgements?.acquittal || 0, conviction: t.judgements?.conviction || 0,
              ...Object.fromEntries(ptStageList.map((st, j) => [`p${j}`, t.ptStages?.[st] || 0]))
            }
          }, {
            sheetName: 'By FIR Year',
            reportTitle: 'Cases by Year of FIR',
            columns: [
              { header: 'FIR Year', key: 'year', width: 10, bold: true },
              { header: 'Cases', key: 'total', width: 9, bold: true },
              ...STAGE_META.map(st => ({ header: st.label, key: st.key, width: 13 }))
            ],
            rows: [...(data.byFirYear || [])].reverse()
          }],
          fileSlug: 'Case_Details_Investigation_Trial'
        });
      } else if (activeTab === 'followup') {
        await exportHearings('both');
      } else if (activeTab === 'district') {
        await exportTabularReportExcel({
          bannerTitle: BANNER,
          reportTitle: 'District-wise High Court Stays',
          sheetName: 'HC Stays',
          scopeLabel,
          columns: [
            { header: 'Sl No', key: 'sl', width: 7 },
            { header: 'District', key: 'district', width: 22, align: 'left', bold: true },
            ...statusCols('Total Cases'),
            { header: 'HC Petitions', key: 'petitions', width: 11 },
            { header: 'Partial Stay Cases', key: 'partialStay', width: 12 },
            { header: 'SLPs Filed', key: 'slp', width: 10 },
            { header: 'SPP Not Informed', key: 'sppNotInformed', width: 13 }
          ],
          rows: districtRows.map((r, i) => ({ sl: i + 1, ...r })),
          totalsRow: {
            sl: '', district: 'TOTAL', ...statusTotals, petitions: t.petitions || 0, partialStay: t.partialStayCases || 0,
            slp: t.slpFiled || 0, sppNotInformed: t.sppNotInformed || 0
          },
          fileSlug: 'Court_Cases_District_Wise'
        });
      } else if (activeTab === 'bench') {
        await exportTabularReportExcel({
          bannerTitle: BANNER,
          reportTitle: "Hon'ble High Court Bench-wise Status",
          sheetName: 'Bench-wise',
          scopeLabel,
          columns: [
            { header: 'Sl No', key: 'sl', width: 7 },
            { header: 'High Court Bench', key: 'bench', width: 22, align: 'left', bold: true },
            ...statusCols('Petitions')
          ],
          rows: (data.byBench || []).map((r, i) => ({ sl: i + 1, ...r })),
          totalsRow: { sl: '', bench: 'TOTAL', ...statusTotals, total: t.petitions || 0 },
          fileSlug: 'Court_Cases_Bench_Wise'
        });
      } else if (activeTab === 'spp') {
        await exportTabularReportExcel({
          bannerTitle: BANNER,
          reportTitle: 'SPP-wise Court Case Status',
          sheetName: 'SPP-wise',
          scopeLabel,
          columns: [
            { header: 'Sl No', key: 'sl', width: 7 },
            { header: 'Name of the SPP', key: 'spp', width: 26, align: 'left', bold: true },
            ...statusCols('Total Cases'),
            { header: 'SPP Not Informed', key: 'notInformed', width: 13 },
            { header: 'Avg Days: Stay → SPP Informed', key: 'avgLag', width: 16 }
          ],
          rows: (data.bySpp || []).map((r, i) => ({ sl: i + 1, ...r, avgLag: r.avgLagDays ?? '' })),
          totalsRow: { sl: '', spp: 'TOTAL', ...statusTotals, total: sppCaseTotal, notInformed: t.sppNotInformed || 0, avgLag: t.avgSppLagDays ?? '' },
          fileSlug: 'Court_Cases_SPP_Wise'
        });
      } else {
        await exportTabularReportExcel({
          bannerTitle: BANNER,
          reportTitle: 'Age of Stays — District-wise',
          sheetName: 'Stay Aging',
          scopeLabel,
          columns: [
            { header: 'Sl No', key: 'sl', width: 7 },
            { header: 'District', key: 'district', width: 22, align: 'left', bold: true },
            ...agingBuckets.map(b => ({ header: b.label, key: b.key, width: 14 })),
            { header: 'Stays', key: 'pending', width: 12, bold: true }
          ],
          rows: districtRows.map((r, i) => ({ sl: i + 1, district: r.district, ...r.aging, pending: r.pending })),
          totalsRow: { sl: '', district: 'TOTAL', ...agingTotals, pending: t.pending || 0 },
          fileSlug: 'Court_Cases_Stay_Aging'
        });
      }
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export report to Excel.');
    }
  };

  // Hearing lists (Follow-up tab): 'overdue', 'upcoming' or both as two sheets
  const exportHearings = async (which) => {
    const sheet = (kind) => ({
      sheetName: kind === 'overdue' ? 'Hearing Date Passed' : 'Upcoming Hearings',
      reportTitle: kind === 'overdue' ? 'Hearing Date Passed — Stay Still in Force' : `Hearings in the Next ${data?.hearingWindowDays || 30} Days`,
      columns: [
        { header: 'Sl No', key: 'sl', width: 7 },
        { header: kind === 'overdue' ? 'Hearing Was' : 'Hearing On', key: 'hearing', width: 13, bold: true },
        { header: kind === 'overdue' ? 'Days Ago' : 'In Days', key: 'days', width: 9 },
        { header: 'District', key: 'district', width: 18, align: 'left' },
        { header: 'Crime No', key: 'crimeNo', width: 18, bold: true },
        { header: 'WP/Crl.P No', key: 'wpCrlpNo', width: 18 },
        { header: 'Bench', key: 'hcBench', width: 12 },
        { header: 'Petitioners', key: 'petitioners', width: 30, align: 'left', wrap: true },
        { header: 'Name of the SPP', key: 'sppName', width: 22, align: 'left' }
      ],
      rows: (kind === 'overdue' ? data?.hearingsOverdue : data?.hearingsUpcoming || []).map((c, i) => ({
        sl: i + 1, ...c, hearing: formatCaseDate(c.hearingDate), days: kind === 'overdue' ? c.daysAgo : c.inDays
      }))
    });
    try {
      const first = sheet(which === 'upcoming' ? 'upcoming' : 'overdue');
      await exportTabularReportExcel({
        bannerTitle: BANNER,
        scopeLabel,
        ...first,
        extraSheets: which === 'both' ? [sheet('upcoming')] : [],
        fileSlug: which === 'upcoming' ? 'Case_Details_Upcoming_Hearings' : which === 'overdue' ? 'Case_Details_Hearing_Date_Passed' : 'Case_Details_Follow_Up'
      });
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export hearings to Excel.');
    }
  };

  const exportPendingRegister = async () => {
    try {
      await exportTabularReportExcel({
        bannerTitle: BANNER,
        reportTitle: 'Stays — Oldest First',
        sheetName: 'Stays',
        scopeLabel,
        columns: [
          { header: 'Sl No', key: 'sl', width: 7 },
          { header: 'District', key: 'district', width: 18, align: 'left' },
          { header: 'Crime No', key: 'crimeNo', width: 10, bold: true },
          { header: 'WP/Crl.P No', key: 'wpCrlpNo', width: 18 },
          { header: 'Bench', key: 'hcBench', width: 12 },
          { header: 'Petitioners', key: 'petitioners', width: 30, align: 'left', wrap: true },
          { header: 'Name of the SPP', key: 'sppName', width: 22, align: 'left' },
          { header: 'Stay Date', key: 'stayDate', width: 13 },
          { header: 'Stay Type', key: 'stayType', width: 20, align: 'left' },
          { header: 'Days on Stay', key: 'days', width: 11, bold: true }
        ],
        rows: pendingRegister.map((c, i) => ({ sl: i + 1, ...c, stayDate: formatCaseDate(c.stayDate) })),
        fileSlug: 'Court_Cases_Stays_In_Force'
      });
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export register to Excel.');
    }
  };

  const exportFullRegister = async () => {
    try {
      await exportCourtCasesToExcel({ districtId }, scopeLabel);
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export court cases to Excel.');
    }
  };

  // The first column counts cases (districts, SPPs) or petitions (benches). Stay in Force /
  // Vacated / Quashed always count High Court petitions, since a case can have several.
  const statusHeaders = (totalLabel, withPetitions = false) => (
    <>
      <th className={`${thClass} text-center bg-[#ECE6D3] text-ink-text`}>{totalLabel}</th>
      {withPetitions && <th className={`${thClass} text-center`}>HC Petitions</th>}
      {['Pending', 'Vacated', 'Quash'].map(s => (
        <th key={s} className={`${thClass} text-center`}>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: STATUS_META[s].color }} />
            {STATUS_META[s].label}
          </span>
        </th>
      ))}
    </>
  );
  const statusCells = (r, base, withPetitions = false) => (
    <>
      <td className={`${tdClass} font-bold text-ink-text bg-[#F5F2E9]/70`}><CountLink value={r.total} to={listLink(base)} /></td>
      {withPetitions && (
        <td className={`${tdClass} font-semibold text-ink-text tabular-nums`}>
          {r.petitions || <span className="text-ink-text-faint font-normal">·</span>}
        </td>
      )}
      <td className={tdClass}><CountLink value={r.pending} to={listLink({ ...base, hcStatus: PENDING })} tone="text-rust" /></td>
      <td className={tdClass}><CountLink value={r.vacated} to={listLink({ ...base, hcStatus: 'Vacated' })} tone="text-[#1D6FA8]" /></td>
      <td className={tdClass}><CountLink value={r.quash} to={listLink({ ...base, hcStatus: 'Quash' })} tone="text-brick" /></td>
    </>
  );
  const statusFoot = (total, petitions) => (
    <>
      <td className={`${footTd} text-[#000E89] text-[13.5px]`}>{total || 0}</td>
      {petitions !== undefined && <td className={footTd}>{petitions || 0}</td>}
      <td className={footTd}>{t.pending || 0}</td>
      <td className={footTd}>{t.vacated || 0}</td>
      <td className={footTd}>{t.quash || 0}</td>
    </>
  );

  return (
    <div style={{ animation: 'fadeSlideIn 0.3s ease-out' }} className="pb-16 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div>
            <h2 className="text-[20px] font-serif font-bold text-ink-text tracking-tight leading-tight">Case Details Reports</h2>
            <p className="text-[11.5px] text-ink-text-soft">ನ್ಯಾಯಾಲಯ ಪ್ರಕರಣಗಳ ವರದಿಗಳು · {scopeLabel}</p>
          </div>
          <div className="flex items-center flex-wrap p-0.5 rounded-lg bg-stone-200/70 border border-rule/70 no-print">
            {TABS.map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold text-[12px] transition-all ${
                  activeTab === tab.id ? 'bg-[#000E89] text-white shadow-xs' : 'text-ink-text hover:text-black hover:bg-white/60'
                }`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap no-print">
          <button type="button" className="btn btn-excel btn-sm" onClick={exportTab} disabled={loading || !t.total}>
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportFullRegister} disabled={loading || !t.total}>
            <Download className="w-3.5 h-3.5" /> Full Register
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()} disabled={loading || !data}>
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button type="button" className="p-2 rounded-lg border border-rule/70 bg-white text-ink-text-soft hover:text-ink-text transition shadow-2xs" onClick={load} title="Refresh report data">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#A97B33]' : ''}`} />
          </button>
        </div>
      </div>

      <div className="bg-[#FFFDF7] border border-rule/70 rounded-xl px-4 py-3 shadow-soft flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-text mr-1">
            <Filter className="w-3.5 h-3.5 text-brass" />
            <span>Jurisdiction:</span>
          </div>
          {!canPick ? (
            <span className="font-mono text-xs font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-brass" />
              {userDistrictName}
            </span>
          ) : (
            <SearchableSelect
              className="w-auto min-w-[220px]"
              value={districtId}
              onChange={setDistrictId}
              options={[{ value: '', label: isGlobalUser ? 'All Districts (State-wide)' : 'All My Districts' }, ...districts.map(d => ({ value: d.id, label: d.name }))]}
              label="Filter by District"
            />
          )}
        </div>
        {canPick && !districtId && DISTRICT_TABS.includes(activeTab) && (
          <label className="inline-flex items-center gap-2 text-[12px] font-semibold text-ink-text-soft cursor-pointer select-none">
            <input type="checkbox" checked={hideEmpty} onChange={e => setHideEmpty(e.target.checked)} className="w-3.5 h-3.5 accent-[#000E89]" />
            Only districts with cases
          </label>
        )}
      </div>

      {data && !error && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <MiniKpi icon={Gavel} label="Total Cases" value={t.total} to={listLink()} />
          <MiniKpi icon={Search} label="Under Investigation" value={t.stages?.ui} color={STAGE_META[0].color} to={listLink({ caseStage: 'Under investigation' })} />
          <MiniKpi icon={Scale} label="In Trial (PT)" value={t.stages?.pt} color="#000E89" to={listLink({ caseStage: 'PT' })} />
          <MiniKpi icon={Users} label="AGOs" value={t.agos} />
          <MiniKpi icon={Hourglass} label="Stays in Force" value={t.pending} color={STATUS_META.Pending.color} to={listLink({ hcStatus: PENDING })} />
          <MiniKpi icon={CalendarClock} label="Hearing Date Passed" value={t.hearingsOverdue} color="#B3261E" to={listLink({ attention: 'hearingOverdue' })} />
        </div>
      )}

      {loading && !data ? (
        <div className="h-96 skeleton-card rounded-xl" />
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center text-rose-800">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-rose-600" />
          <h3 className="font-serif font-bold text-base">{error}</h3>
          <button type="button" onClick={load} className="mt-3 px-4 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700">Retry</button>
        </div>
      ) : !t.total ? (
        <div className="bg-[#FFFDF7] border border-rule rounded-xl py-16 text-center shadow-soft">
          <Landmark className="w-10 h-10 mx-auto text-ink-text-faint mb-3" strokeWidth={1.5} />
          <h3 className="font-serif text-[17px] text-ink-text">No cases on record</h3>
          <p className="text-[12.5px] text-ink-text-soft mt-1">Reports appear once cases are registered.</p>
          <button type="button" className="btn btn-primary btn-sm mt-4" onClick={() => navigate('/court-cases/new')}>Add Case</button>
        </div>
      ) : (
        <>
          {activeTab === 'status' && (
            <ReportSection
              title="District-wise Case Status"
              subtitle="Every case by type and stage, and its AGOs by status. Click a number to open those cases."
              actions={<StageLegend />}
            >
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={`${thClass} border-b-0`} colSpan={3} />
                      <th className={`${groupTh}`} colSpan={TYPE_META.length}>Type of Case</th>
                      <th className={`${groupTh}`} colSpan={STAGE_META.length}>Stage of the Case</th>
                      <th className={`${groupTh}`} colSpan={4}>AGOs</th>
                    </tr>
                    <tr>
                      <th className={`${thClass} w-12 text-center`}>Sl</th>
                      <th className={`${thClass} text-left min-w-[190px]`}>District</th>
                      <th className={`${thClass} text-center bg-[#ECE6D3] text-ink-text`}>Total Cases</th>
                      {TYPE_META.map(ty => <th key={ty.key} className={`${thClass} text-center`}>{ty.key === 'cm' ? 'Crl. Misconduct' : ty.label}</th>)}
                      {STAGE_META.map(st => (
                        <th key={st.key} className={`${thClass} text-center`}>
                          <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: st.color }} />{st.short}</span>
                        </th>
                      ))}
                      <th className={`${thClass} text-center bg-[#ECE6D3] text-ink-text`}>Total</th>
                      <th className={`${thClass} text-center`}>Under Inv.</th>
                      <th className={`${thClass} text-center`}>Charge Sheeted</th>
                      <th className={`${thClass} text-center`}>Stay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {caseRows.map((r, idx) => {
                      const base = { districtId: r.districtId };
                      return (
                        <tr key={r.districtId} className={idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'}>
                          <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                          <td className={`${tdLeft} font-semibold text-ink-text`}>
                            {r.district}
                            <StageBar stages={r.stages} total={r.total} />
                          </td>
                          <td className={`${tdClass} font-bold text-ink-text bg-[#F5F2E9]/70`}><CountLink value={r.total} to={listLink(base)} /></td>
                          {TYPE_META.map(ty => <td key={ty.key} className={tdClass}><CountLink value={r.types[ty.key]} to={listLink({ ...base, caseType: ty.value })} /></td>)}
                          {STAGE_META.map(st => (
                            <td key={st.key} className={tdClass}>
                              <CountLink value={r.stages[st.key]} to={listLink({ ...base, caseStage: st.value })} tone={st.key === 'none' ? 'text-rust hover:underline' : undefined} />
                            </td>
                          ))}
                          <td className={`${tdClass} font-bold text-ink-text bg-[#F5F2E9]/70`}>{r.agoCount || <span className="text-ink-text-faint">·</span>}</td>
                          <td className={tdClass}><CountLink value={r.agoStatus.ui} to={listLink({ ...base, agoStatus: 'Under investigation' })} /></td>
                          <td className={tdClass}><CountLink value={r.agoStatus.cs} to={listLink({ ...base, agoStatus: 'Charge Sheeted' })} /></td>
                          <td className={tdClass}><CountLink value={r.agoStatus.stay} to={listLink({ ...base, agoStatus: 'Stay' })} tone="text-rust hover:underline" /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#FFF6DA]">
                      <td className={footTd} />
                      <td className={`${footTd} !text-left uppercase tracking-wide text-[11.5px]`}>Total</td>
                      <td className={`${footTd} text-[#000E89] text-[13.5px]`}>{t.total || 0}</td>
                      {TYPE_META.map(ty => <td key={ty.key} className={footTd}>{t.types?.[ty.key] || 0}</td>)}
                      {STAGE_META.map(st => <td key={st.key} className={footTd}>{t.stages?.[st.key] || 0}</td>)}
                      <td className={`${footTd} text-[#000E89]`}>{t.agos || 0}</td>
                      <td className={footTd}>{t.agoStatus?.ui || 0}</td>
                      <td className={footTd}>{t.agoStatus?.cs || 0}</td>
                      <td className={footTd}>{t.agoStatus?.stay || 0}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {(t.types?.other > 0 || t.agoStatus?.none > 0) && (
                <p className="px-5 py-2.5 text-[11.5px] text-ink-text-soft border-t border-rule/50">
                  {t.types?.other > 0 && <>{t.types.other} case{t.types.other === 1 ? '' : 's'} without a type of case. </>}
                  {t.agoStatus?.none > 0 && <>{t.agoStatus.none} AGO{t.agoStatus.none === 1 ? '' : 's'} without a status.</>}
                </p>
              )}
            </ReportSection>
          )}

          {activeTab === 'pendency' && (
            <>
              <ReportSection
                title="Under Investigation — Time Since FIR"
                subtitle={`${t.stages?.ui || 0} cases are under investigation; ${t.investigationOver2y || 0} of them were registered more than 2 years ago.`}
                actions={
                  <div className="flex items-center gap-3 flex-wrap text-[11px] text-ink-text-soft">
                    {invBuckets.map(b => (
                      <span key={b.key} className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: INV_AGE_COLORS[b.key] }} />
                        {b.label}
                      </span>
                    ))}
                  </div>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={`${thClass} w-12 text-center`}>Sl</th>
                        <th className={`${thClass} text-left min-w-[170px]`}>District</th>
                        {invBuckets.map(b => <th key={b.key} className={`${thClass} text-center`}>{b.label}</th>)}
                        <th className={`${thClass} text-center bg-[#ECE6D3] text-ink-text`}>Under Investigation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invRows.map((r, idx) => (
                        <tr key={r.districtId} className={idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'}>
                          <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                          <td className={`${tdLeft} font-semibold text-ink-text`}>{r.district}</td>
                          {invBuckets.map(b => (
                            <td key={b.key} className={tdClass}>
                              <CountLink
                                value={r.invAging[b.key]}
                                to={listLink({ districtId: r.districtId, invAge: b.key })}
                                tone={b.key === '2to5y' || b.key === '5plus' ? 'font-bold text-brick hover:underline' : undefined}
                              />
                            </td>
                          ))}
                          <td className={`${tdClass} font-bold text-ink-text bg-[#F5F2E9]/70`}>
                            <CountLink value={r.stages.ui} to={listLink({ districtId: r.districtId, caseStage: 'Under investigation' })} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#FFF6DA]">
                        <td className={footTd} />
                        <td className={`${footTd} !text-left uppercase tracking-wide text-[11.5px]`}>Total</td>
                        {invBuckets.map(b => <td key={b.key} className={footTd}>{t.invAging?.[b.key] || 0}</td>)}
                        <td className={`${footTd} text-[#000E89] text-[13.5px]`}>{t.stages?.ui || 0}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </ReportSection>

              <ReportSection
                title="In Trial (PT) — Stage of the PT and Judgement"
                subtitle={t.ptStages?.none
                  ? `${t.ptStages.none} of ${t.stages?.pt || 0} cases in trial have no Stage of the PT recorded — update them so this report is complete.`
                  : `${t.stages?.pt || 0} cases in trial.`}
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={`${thClass} w-12 text-center`}>Sl</th>
                        <th className={`${thClass} text-left min-w-[170px]`}>District</th>
                        {ptStageList.map(s => <th key={s} className={`${thClass} text-center !whitespace-normal min-w-[92px]`}>{s}</th>)}
                        <th className={`${thClass} text-center`}>Not Recorded</th>
                        <th className={`${thClass} text-center bg-[#ECE6D3] text-ink-text`}>In Trial</th>
                        <th className={`${thClass} text-center`}>Acquittal</th>
                        <th className={`${thClass} text-center`}>Conviction</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ptRows.map((r, idx) => (
                        <tr key={r.districtId} className={idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'}>
                          <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                          <td className={`${tdLeft} font-semibold text-ink-text`}>{r.district}</td>
                          {ptStageList.map(s => <td key={s} className={tdClass}><CountLink value={r.ptStages[s]} to={listLink({ districtId: r.districtId, ptStage: s })} /></td>)}
                          <td className={tdClass}><CountLink value={r.ptStages.none} to={listLink({ districtId: r.districtId, ptStage: '__none' })} tone="text-rust hover:underline" /></td>
                          <td className={`${tdClass} font-bold text-ink-text bg-[#F5F2E9]/70`}><CountLink value={r.stages.pt} to={listLink({ districtId: r.districtId, caseStage: 'PT' })} /></td>
                          <td className={tdClass}><CountLink value={r.acquittal} to={listLink({ districtId: r.districtId, judgementResult: 'Acquittal' })} tone="text-[#17683F] font-semibold hover:underline" /></td>
                          <td className={tdClass}><CountLink value={r.conviction} to={listLink({ districtId: r.districtId, judgementResult: 'Conviction' })} tone="text-brick font-semibold hover:underline" /></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#FFF6DA]">
                        <td className={footTd} />
                        <td className={`${footTd} !text-left uppercase tracking-wide text-[11.5px]`}>Total</td>
                        {ptStageList.map(s => <td key={s} className={footTd}>{t.ptStages?.[s] || 0}</td>)}
                        <td className={footTd}>{t.ptStages?.none || 0}</td>
                        <td className={`${footTd} text-[#000E89] text-[13.5px]`}>{t.stages?.pt || 0}</td>
                        <td className={footTd}>{t.judgements?.acquittal || 0}</td>
                        <td className={footTd}>{t.judgements?.conviction || 0}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </ReportSection>

              <ReportSection title="Cases by Year of FIR" subtitle="When the cases were registered, and the stage each has reached.">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={`${thClass} text-left w-24`}>FIR Year</th>
                        <th className={`${thClass} text-center bg-[#ECE6D3] text-ink-text`}>Cases</th>
                        {STAGE_META.map(st => (
                          <th key={st.key} className={`${thClass} text-center`}>
                            <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: st.color }} />{st.short}</span>
                          </th>
                        ))}
                        <th className={`${thClass} text-left min-w-[220px]`}>Stage Mix</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...(data.byFirYear || [])].reverse().map((y, idx) => (
                        <tr key={y.year} className={idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'}>
                          <td className={`${tdLeft} font-mono font-bold text-ink-text`}>{y.year}</td>
                          <td className={`${tdClass} font-bold text-ink-text bg-[#F5F2E9]/70`}>{y.total}</td>
                          {STAGE_META.map(st => <td key={st.key} className={tdClass}>{y[st.key] || <span className="text-ink-text-faint">·</span>}</td>)}
                          <td className={tdLeft}><StageBar stages={y} total={y.total} thick /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {t.gaps?.firDateMissing > 0 && (
                  <p className="px-5 py-2.5 text-[11.5px] text-ink-text-soft border-t border-rule/50">
                    <Link to={listLink({ attention: 'firDateMissing' })} className="text-maroon font-semibold hover:underline">{t.gaps.firDateMissing} case{t.gaps.firDateMissing === 1 ? '' : 's'}</Link> without a FIR date are not counted here.
                  </p>
                )}
              </ReportSection>
            </>
          )}

          {activeTab === 'followup' && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                {followUps.map(f => (
                  <Link
                    key={f.key}
                    to={listLink(f.params)}
                    className={`rounded-lg border px-3.5 py-2.5 shadow-2xs transition-colors hover:border-brass ${f.value ? f.tone : 'bg-[#FFFDF7] border-rule/80'}`}
                    title={f.hint}
                  >
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-ink-text-soft">{f.label}</div>
                    <div className="text-[22px] font-serif font-bold text-ink-text tabular-nums leading-tight">{f.value || 0}</div>
                    <div className="text-[10.5px] text-ink-text-soft">{f.hint}</div>
                  </Link>
                ))}
              </div>

              <HearingTable
                title="Hearing Date Passed — Stay Still in Force"
                subtitle="The next hearing date recorded for these petitions is in the past. Enter the outcome or the new hearing date."
                rows={data.hearingsOverdue || []}
                kind="overdue"
                navigate={navigate}
                onExport={() => exportHearings('overdue')}
              />
              <HearingTable
                title={`Hearings in the Next ${data.hearingWindowDays || 30} Days`}
                subtitle="Brief the counsel and the IO before these dates."
                rows={data.hearingsUpcoming || []}
                kind="upcoming"
                navigate={navigate}
                onExport={() => exportHearings('upcoming')}
              />
            </>
          )}

          {activeTab === 'district' && (
            <ReportSection title="District-wise High Court Stays" subtitle="Stay, Vacated and Quashed count High Court petitions — a case can have more than one. Click a number to open those cases.">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={`${thClass} w-12 text-center`}>Sl</th>
                      <th className={`${thClass} text-left min-w-[170px]`}>District</th>
                      {statusHeaders('Total Cases', true)}
                      <th className={`${thClass} text-center`} title="Cases where some AGOs are on stay and investigation continues for the others">Partial Stay Cases</th>
                      <th className={`${thClass} text-center`}>SLPs Filed</th>
                      <th className={`${thClass} text-center`}>SPP Not Informed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {districtRows.map((r, idx) => (
                      <tr key={r.districtId} className={idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'}>
                        <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                        <td className={`${tdLeft} font-semibold text-ink-text`}>{r.district}</td>
                        {statusCells(r, { districtId: r.districtId }, true)}
                        <td className={`${tdClass} tabular-nums`}>{r.partialStay || <span className="text-ink-text-faint">·</span>}</td>
                        <td className={tdClass}><CountLink value={r.slp} to={listLink({ districtId: r.districtId, scStatus: 'filed' })} /></td>
                        <td className={tdClass}>
                          {r.sppNotInformed ? (
                            <Link to={listLink({ districtId: r.districtId, attention: 'sppNotInformed' })} className="text-[11px] font-bold px-2 py-0.5 rounded border bg-amber-50 text-amber-900 border-amber-200 hover:underline">{r.sppNotInformed}</Link>
                          ) : <span className="text-ink-text-faint">·</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#FFF6DA]">
                      <td className={footTd} />
                      <td className={`${footTd} !text-left uppercase tracking-wide text-[11.5px]`}>Total</td>
                      {statusFoot(t.total, t.petitions)}
                      <td className={footTd}>{t.partialStayCases || 0}</td>
                      <td className={footTd}>{t.slpFiled || 0}</td>
                      <td className={footTd}>{t.sppNotInformed || 0}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </ReportSection>
          )}

          {activeTab === 'bench' && (
            <ReportSection title="Hon'ble High Court Bench-wise Status" subtitle="Petitions before the Bengaluru (Principal), Dharwad and Kalaburagi benches.">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={`${thClass} w-12 text-center`}>Sl</th>
                      <th className={`${thClass} text-left min-w-[170px]`}>High Court Bench</th>
                      {statusHeaders('Petitions')}
                      <th className={`${thClass} text-left min-w-[220px]`}>Distribution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.byBench || []).map((r, idx) => (
                      <tr key={r.bench} className={idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'}>
                        <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                        <td className={`${tdLeft} font-semibold text-ink-text`}>{r.bench === 'Not recorded' ? 'Bench not recorded' : `${r.bench} Bench`}</td>
                        {statusCells(r, r.bench === 'Not recorded' ? {} : { hcBench: r.bench })}
                        <td className={tdLeft}>
                          {r.total ? (
                            <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-parchment-2 gap-[2px]">
                              {['Pending', 'Vacated', 'Quash'].map(s => {
                                const v = r[s === 'Pending' ? 'pending' : s.toLowerCase()];
                                return v ? <div key={s} style={{ flex: v, backgroundColor: STATUS_META[s].color }} title={`${STATUS_META[s].label}: ${v}`} /> : null;
                              })}
                            </div>
                          ) : <span className="text-ink-text-faint">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#FFF6DA]">
                      <td className={footTd} />
                      <td className={`${footTd} !text-left uppercase tracking-wide text-[11.5px]`}>Total</td>
                      {statusFoot(t.petitions)}
                      <td className={footTd} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </ReportSection>
          )}

          {activeTab === 'spp' && (
            <ReportSection title="SPP-wise Court Case Status" subtitle="Workload and follow-up for each Special Public Prosecutor.">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={`${thClass} w-12 text-center`}>Sl</th>
                      <th className={`${thClass} text-left min-w-[200px]`}>Name of the SPP</th>
                      {statusHeaders('Total Cases')}
                      <th className={`${thClass} text-center`}>SPP Not Informed</th>
                      <th className={`${thClass} text-center`}>Avg Days: Stay → SPP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.bySpp || []).map((r, idx) => {
                      const base = { sppName: r.assigned ? r.spp : '__none' };
                      return (
                        <tr key={r.spp} className={idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'}>
                          <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                          <td className={`${tdLeft} font-semibold ${r.assigned ? 'text-ink-text' : 'text-ink-text-faint italic'}`}>{r.spp}</td>
                          {statusCells(r, base)}
                          <td className={tdClass}>
                            {r.notInformed ? (
                              <Link to={listLink({ ...base, attention: 'sppNotInformed' })} className="text-[11px] font-bold px-2 py-0.5 rounded border bg-amber-50 text-amber-900 border-amber-200 hover:underline">{r.notInformed}</Link>
                            ) : <span className="text-ink-text-faint">·</span>}
                          </td>
                          <td className={tdClass}>{r.avgLagDays !== null ? `${r.avgLagDays} days` : <span className="text-ink-text-faint">—</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#FFF6DA]">
                      <td className={footTd} />
                      <td className={`${footTd} !text-left uppercase tracking-wide text-[11.5px]`}>Total</td>
                      {statusFoot(sppCaseTotal)}
                      <td className={footTd}>{t.sppNotInformed || 0}</td>
                      <td className={footTd}>{t.avgSppLagDays !== null && t.avgSppLagDays !== undefined ? `${t.avgSppLagDays} days` : '—'}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </ReportSection>
          )}

          {activeTab === 'aging' && (
            <>
              <ReportSection
                title="Age of Stays — District-wise"
                subtitle="Pending stays grouped by time since the stay was granted."
                actions={
                  <div className="flex items-center gap-3 flex-wrap text-[11px] text-ink-text-soft">
                    {agingBuckets.map(b => (
                      <span key={b.key} className="inline-flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: AGING_COLORS[b.key] }} />
                        {b.label}
                      </span>
                    ))}
                  </div>
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={`${thClass} w-12 text-center`}>Sl</th>
                        <th className={`${thClass} text-left min-w-[170px]`}>District</th>
                        {agingBuckets.map(b => <th key={b.key} className={`${thClass} text-center`}>{b.label}</th>)}
                        <th className={`${thClass} text-center bg-[#ECE6D3] text-ink-text`}>Stays</th>
                      </tr>
                    </thead>
                    <tbody>
                      {districtRows.map((r, idx) => (
                        <tr key={r.districtId} className={idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'}>
                          <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                          <td className={`${tdLeft} font-semibold text-ink-text`}>{r.district}</td>
                          {agingBuckets.map(b => (
                            <td key={b.key} className={`${tdClass} ${(b.key === '1to2y' || b.key === '2plus') && r.aging[b.key] ? 'font-bold text-brick' : 'text-ink-text'}`}>
                              {r.aging[b.key] || <span className="text-ink-text-faint">·</span>}
                            </td>
                          ))}
                          <td className={`${tdClass} font-bold text-ink-text bg-[#F5F2E9]/70`}>
                            <CountLink value={r.pending} to={listLink({ districtId: r.districtId, hcStatus: PENDING })} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#FFF6DA]">
                        <td className={footTd} />
                        <td className={`${footTd} !text-left uppercase tracking-wide text-[11.5px]`}>Total</td>
                        {agingBuckets.map(b => <td key={b.key} className={footTd}>{agingTotals[b.key] || 0}</td>)}
                        <td className={`${footTd} text-[#000E89] text-[13.5px]`}>{t.pending || 0}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </ReportSection>

              <ReportSection
                title="Stays — Oldest First"
                subtitle={`${(data.watchlist || []).length} pending stays with a recorded stay date.`}
                actions={
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative w-full sm:w-[260px] no-print">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-text-faint pointer-events-none" />
                      <input
                        type="text"
                        className="app-input !py-2 pl-9 text-[13px]"
                        placeholder="Search crime no, petition, petitioner, district, SPP…"
                        value={registerSearch}
                        onChange={e => setRegisterSearch(e.target.value)}
                      />
                    </div>
                    <button type="button" className="btn btn-excel btn-sm no-print" onClick={exportPendingRegister} disabled={pendingRegister.length === 0}>
                      <FileSpreadsheet className="w-3.5 h-3.5" /> Export
                    </button>
                  </div>
                }
              >
                {pendingRegister.length === 0 ? (
                  <p className="px-5 py-10 text-center text-[13px] text-ink-text-soft">{needle ? 'No stays match this search.' : 'No stays with a recorded stay date.'}</p>
                ) : (
                  <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                    <table className="w-full border-collapse">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th className={`${thClass} w-12 text-center`}>Sl</th>
                          <th className={`${thClass} text-left`}>Crime No</th>
                          <th className={`${thClass} text-left`}>Petition No · Bench · Petitioners</th>
                          <th className={`${thClass} text-left`}>District</th>
                          <th className={`${thClass} text-left`}>SPP</th>
                          <th className={`${thClass} text-left`}>Stay Date · Type</th>
                          <th className={`${thClass} text-center`}>Stay Since</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pendingRegister.map((c, idx) => (
                          <tr key={c.petitionId || c.id} onClick={() => navigate(`/court-cases/${c.id}`)} className={`${idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'} hover:bg-[#F4EEDF] cursor-pointer transition-colors`}>
                            <td className={`${tdClass} text-ink-text-faint font-mono`}>{idx + 1}</td>
                            <td className={`${tdLeft} font-mono font-bold text-maroon`}>{c.crimeNo}</td>
                            <td className={tdLeft}>
                              <span className="font-mono font-semibold text-ink-text">{c.wpCrlpNo || '—'}</span>
                              {c.hcBench && <span className="text-ink-text-soft"> · {c.hcBench}</span>}
                              {c.petitioners && <div className="text-[11.5px] text-ink-text-faint">{c.petitioners}</div>}
                            </td>
                            <td className={`${tdLeft} font-medium text-ink-text`}>{c.district}</td>
                            <td className={`${tdLeft} text-ink-text-soft`}>{c.sppName || '—'}</td>
                            <td className={`${tdLeft} text-ink-text-soft whitespace-nowrap`}>{formatCaseDate(c.stayDate)}{c.stayType ? ` · ${c.stayType}` : ''}</td>
                            <td className={tdClass}><span className={`stamp ${c.days >= 365 ? 'stamp-danger' : 'stamp-warning'}`}>{formatDuration(c.days)}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </ReportSection>
            </>
          )}
        </>
      )}
    </div>
  );
}
