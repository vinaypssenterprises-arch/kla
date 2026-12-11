import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import {
  Landmark, RotateCw, MapPin, Gavel, Hourglass, Plus, Download, AlertCircle, ArrowUpRight, Scale,
  CalendarClock, Layers, FilePlus2, Search, ClipboardList, BarChart3, Building2, UserCheck, Coins, ShieldAlert, Crosshair
} from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { ChartTooltip } from '../components/dashboard/ModuleCards';
import { Panel, StatTile, SegBar, Legend, CountLink, DataTable, fmt } from '../components/courtCases/ReportParts';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, visibleDistricts, myDistrictNames } from '../lib/userDistricts';
import { exportCourtCasesToExcel } from '../lib/exports';
import {
  STATUS_META, AGING_COLORS, PENDING, fetchCourtCaseAnalytics, formatCaseDate, pct,
  STAGE_META, TYPE_META, TYPE_NOT_RECORDED, AGO_STATUS_META, INV_AGE_COLORS
} from '../lib/courtCases';

const STATUS_KEYS = [
  { key: 'pending', status: 'Pending' },
  { key: 'vacated', status: 'Vacated' },
  { key: 'quash', status: 'Quash' }
];
const TYPE_ICONS = { trap: Crosshair, da: Coins, cm: ShieldAlert };
const STAGES = STAGE_META.filter(st => st.key !== 'none');

const stageSegments = (stages = {}) => STAGE_META.map(st => ({ key: st.key, label: st.label, value: stages[st.key] || 0, color: st.color }));
const moreLink = 'text-[11.5px] text-[#000E89] font-bold hover:underline inline-flex items-center gap-0.5 whitespace-nowrap';

// One line of a ranked list: name, a bar scaled to the longest row, and the count
function RankRow({ to, title, sub, count, unit, segments, scale }) {
  return (
    <Link to={to} className="group block px-2 py-[5px] -mx-2 rounded-lg hover:bg-[#EEF3FF] transition-colors">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[12.5px] font-semibold text-ink-text group-hover:text-[#000E89]" title={title}>{title}</span>
        <span className="flex-shrink-0 text-[12.5px] font-bold text-ink-text tabular-nums">
          {fmt(count)}{unit && <span className="ml-1 text-[10.5px] font-medium text-ink-text-faint">{unit}</span>}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <div className="flex-1 min-w-0"><SegBar segments={segments} scale={scale} height={7} /></div>
      </div>
      {sub && <div className="mt-0.5 text-[10.5px] text-ink-text-soft truncate">{sub}</div>}
    </Link>
  );
}

// A part-to-whole bar with its rows listed underneath
function Breakdown({ rows, total, to }) {
  return (
    <>
      <SegBar segments={rows} height={12} />
      <div className="mt-2.5 divide-y divide-[#EEF1F7]">
        {rows.map(r => (
          <Link key={r.key} to={to(r)} className="group flex items-center justify-between gap-3 py-[6px] text-[12.5px]">
            <span className="flex items-center gap-2 min-w-0 text-ink-text group-hover:text-[#000E89]">
              <span className="w-2.5 h-2.5 rounded-[3px] flex-shrink-0" style={{ backgroundColor: r.color }} />
              <span className={`truncate ${r.bold ? 'font-bold' : 'font-medium'}`}>{r.label}</span>
            </span>
            <span className="flex items-center gap-2 flex-shrink-0">
              <span className="font-bold text-ink-text tabular-nums">{fmt(r.value)}</span>
              <span className="text-[10.5px] text-ink-text-faint w-8 text-right tabular-nums">{pct(r.value, total)}%</span>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}

export default function CourtCasesDashboard() {
  const navigate = useNavigate();
  const { showError } = useToast();

  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  const isGlobalUser = role === 'admin' || isHeadOffice;
  // Admin / Head Office, or a district user with several districts, choose a district
  const canPick = !isSingleDistrictUser();
  const userDistrictName = localStorage.getItem('districtName') || '';

  const [districtId, setDistrictId] = useState('');
  const [districts, setDistricts] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!canPick) return;
    apiFetch('/districts')
      .then(res => (res.ok ? res.json() : []))
      .then(list => setDistricts(visibleDistricts(list.filter(d => d.isActive))))
      .catch(err => console.error('Failed to load districts', err));
  }, [canPick]);

  const load = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    setError(null);
    try {
      setData(await fetchCourtCaseAnalytics(districtId));
    } catch (err) {
      console.error('Court case analytics load failure:', err);
      setError(err.message || 'Could not load court case analytics.');
    } finally {
      setLoading(false);
      if (manual) setTimeout(() => setRefreshing(false), 400);
    }
  }, [districtId]);

  useEffect(() => { load(); }, [load]);

  const scopeLabel = !canPick
    ? `${userDistrictName} District`
    : districtId ? (districts.find(d => d.id === districtId)?.name || 'Selected District') : (isGlobalUser ? 'State-wide' : myDistrictNames().join(', '));

  const handleExport = async () => {
    try {
      await exportCourtCasesToExcel({ districtId }, scopeLabel);
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export court cases to Excel.');
    }
  };

  // Drill into the register with filters pre-applied
  const listLink = useCallback((params = {}) => {
    const qs = new URLSearchParams();
    if (districtId && canPick && !params.districtId) qs.set('districtId', districtId);
    Object.entries(params).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return `/court-cases${qs.toString() ? `?${qs}` : ''}`;
  }, [districtId, canPick]);

  const t = data?.totals || {};
  const total = t.total || 0;
  const stages = t.stages || {};
  const types = t.types || {};
  const gaps = t.gaps || {};
  const ts = data?.typeStage || {};
  const petitionTotal = t.petitions || 0;
  const hearingDays = data?.hearingWindowDays || 30;

  const typeRows = [...TYPE_META, ...(ts.other?.total ? [TYPE_NOT_RECORDED] : [])];
  const stageCols = STAGE_META.filter(st => st.key !== 'none' || stages.none > 0);
  const typeSegments = (field) => typeRows.map(ty => ({ key: ty.key, label: ty.label, value: ts[ty.key]?.[field] || 0, color: ty.color }));

  const ptStageList = data?.ptStageList || [];
  const ptRows = [
    ...ptStageList.map((s, i) => ({ key: s, step: i + 1, label: s, value: t.ptStages?.[s] || 0, params: { ptStage: s } })),
    { key: 'none', label: 'Stage of the PT not recorded', value: t.ptStages?.none || 0, params: { ptStage: '__none' }, muted: true }
  ];
  const ptMax = Math.max(1, ...ptRows.map(r => r.value));

  const districtRows = useMemo(() => (data?.byDistrict || []).filter(d => d.total > 0).sort((a, b) => b.total - a.total), [data]);
  const districtColumns = [
    { key: 'district', header: 'District', align: 'left', value: r => r.district, render: r => <Link to={listLink({ districtId: r.districtId })} className="font-semibold text-ink-text hover:text-[#000E89] hover:underline">{r.district}</Link> },
    { key: 'total', header: 'Total', strong: true, value: r => r.total, to: r => listLink({ districtId: r.districtId }), total: 'sum' },
    ...TYPE_META.map(ty => ({ key: ty.key, header: ty.short, title: ty.label, dot: ty.color, value: r => r.types[ty.key] || 0, to: r => listLink({ districtId: r.districtId, caseType: ty.value }), total: 'sum' })),
    ...STAGES.map(st => ({ key: st.key, header: st.key === 'ui' ? 'Under Inv.' : st.key === 'fr' ? 'FR' : st.key === 'cs' ? 'CS' : 'PT', title: st.label, dot: st.color, value: r => r.stages[st.key] || 0, to: r => listLink({ districtId: r.districtId, caseStage: st.value }), total: 'sum' })),
    { key: 'stay', header: 'Stay', title: 'Cases with a stay', dot: STATUS_META.Pending.color, tone: 'text-[#8A5A00] hover:text-[#5C3B00]', value: r => r.casesPending || 0, to: r => listLink({ districtId: r.districtId, hcStatus: PENDING }), total: 'sum' }
  ];

  const actions = [
    { label: 'Hearing date passed', hint: 'Stay with the next hearing date in the past', value: t.hearingsOverdue, params: { attention: 'hearingOverdue' }, danger: true },
    { label: `Hearings in next ${hearingDays} days`, hint: 'Prepare the counsel and the I.O', value: t.hearingsUpcoming, params: { attention: 'hearingUpcoming' } },
    { label: 'Info to I.O by Counsel pending', hint: 'Stays without the date the counsel informed the I.O', value: t.sppNotInformed, params: { attention: 'sppNotInformed' } },
    { label: 'Investigation over 2 years', hint: 'Under investigation, FIR older than 2 years', value: t.investigationOver2y, params: { attention: 'investigationOver2y' } },
    { label: 'Stage of the PT not recorded', hint: 'Cases in PT without the stage of the PT', value: gaps.ptStageMissing, params: { attention: 'ptStageMissing' } },
    { label: 'Court / CC No missing', hint: 'Cases in PT without the court or the CC No', value: gaps.courtMissing, params: { attention: 'courtMissing' } },
    { label: 'Stage of the case not recorded', hint: 'Cases without a stage', value: gaps.noStage, params: { attention: 'noStage' } },
    gaps.firDateWrong > 0
      ? { label: 'FIR date missing / wrong', hint: `${fmt(gaps.firDateMissing)} without the date · ${fmt(gaps.firDateWrong)} with a wrong year`, value: (gaps.firDateMissing || 0) + gaps.firDateWrong, params: { attention: 'firDateIssue' } }
      : { label: 'FIR date missing', hint: 'Cases without the FIR registration date', value: gaps.firDateMissing, params: { attention: 'firDateMissing' } }
  ];
  const upcomingTop = (data?.hearingsUpcoming || []).slice(0, 4);

  const ioTop = (data?.byIo || []).filter(r => r.assigned).slice(0, 8);
  const ioMax = Math.max(1, ...ioTop.map(r => r.total));
  const deptTop = (data?.byDepartment || []).filter(r => r.recorded).slice(0, 8);
  const deptMax = Math.max(1, ...deptTop.map(r => r.agos));
  const deptMissing = (data?.byDepartment || []).find(r => !r.recorded);

  const firYears = useMemo(() => {
    const rows = data?.byFirYear || [];
    // Older years folded into one bar so the chart stays readable
    if (rows.length <= 12) return rows;
    const cut = rows.length - 11;
    const old = rows.slice(0, cut).reduce((acc, r) => {
      STAGE_META.forEach(st => { acc[st.key] += r[st.key] || 0; });
      acc.total += r.total;
      return acc;
    }, { year: `≤${rows[cut - 1].year}`, total: 0, ui: 0, fr: 0, cs: 0, pt: 0, none: 0 });
    return [old, ...rows.slice(cut)];
  }, [data]);

  const invTotal = stages.ui || 0;
  const invRows = (data?.investigationAgeBuckets || []).map(b => ({
    key: b.key, label: b.label, value: t.invAging?.[b.key] || 0, color: INV_AGE_COLORS[b.key], bold: b.key === '2to5y' || b.key === '5plus'
  }));
  const stayAgeRows = (data?.aging || []).map(a => ({
    key: a.key, label: a.label, value: a.count, color: AGING_COLORS[a.key], bold: a.key === '1to2y' || a.key === '2plus'
  }));
  const stayTypes = data?.byStayType || [];
  const stayTypeMax = Math.max(1, ...stayTypes.map(s => s.count));

  return (
    <div className="space-y-3 pb-6" style={{ animation: 'fadeSlideIn 0.3s ease-out' }}>
      {/* Title, jurisdiction and actions on one line */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-[19px] font-serif font-bold text-ink-text leading-tight">Case Details Dashboard</h1>
          <p className="text-[11.5px] text-ink-text-soft">
            <span className="font-semibold text-ink-text">{scopeLabel}</span>
            {data?.generatedAt && <> · updated {new Date(data.generatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</>}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canPick ? (
            <SearchableSelect
              className="!w-auto min-w-[230px] !py-[7px] !bg-white"
              value={districtId}
              onChange={setDistrictId}
              options={[{ value: '', label: isGlobalUser ? 'All Districts (State-wide)' : 'All My Districts' }, ...districts.map(d => ({ value: d.id, label: d.name }))]}
              label="Filter by District"
            />
          ) : (
            <span className="font-mono text-xs font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" /> {userDistrictName} District
            </span>
          )}
          <button type="button" onClick={() => load(true)} disabled={refreshing} className="btn btn-secondary btn-sm !bg-white" title="Refresh the figures">
            <RotateCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" className="btn btn-excel btn-sm" onClick={handleExport} disabled={!total}>
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/court-cases/new')}>
            <Plus className="w-4 h-4" strokeWidth={2.3} /> Add Case
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="h-[104px] skeleton-card rounded-xl" />)}
          </div>
          <div className="h-72 skeleton-card rounded-xl" />
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center text-rose-800">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-rose-600" />
          <h3 className="font-serif font-bold text-base">{error}</h3>
          <button type="button" onClick={() => load()} className="mt-3 px-4 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition-colors">
            Retry Loading
          </button>
        </div>
      ) : total === 0 ? (
        <div className="bg-white border border-[#D5DEF0] rounded-xl py-16 px-6 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#EEF2FB] border border-[#CBD8EF] flex items-center justify-center mb-4">
            <Landmark className="w-7 h-7 text-[#000E89]" />
          </div>
          <h3 className="font-serif text-[19px] font-bold text-ink-text">No cases registered yet</h3>
          <p className="text-[13px] text-ink-text-soft mt-1.5 max-w-md mx-auto">
            Register cases to see them here by type, stage, PT and stay.
          </p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => navigate('/court-cases/new')}>
            <FilePlus2 className="w-4 h-4" /> Add the First Case
          </button>
        </div>
      ) : (
        <>
          {/* Tiles: total, the three types of case, PT and stay */}
          <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
            <StatTile
              solid icon={Layers} label="Total Cases" value={total} to={listLink()}
              caption={`${fmt(t.districtsWithCases)} districts · ${fmt(t.agos)} AGOs · ${fmt(stages.ui)} under investigation`}
            >
              <SegBar segments={typeSegments('total')} height={6} />
            </StatTile>
            {TYPE_META.map(ty => (
              <StatTile
                key={ty.key} icon={TYPE_ICONS[ty.key]} label={ty.label} value={types[ty.key]} color={ty.color}
                share={`${pct(types[ty.key], total)}%`} to={listLink({ caseType: ty.value })}
                caption={`${fmt(ts[ty.key]?.ui)} under inv. · ${fmt(ts[ty.key]?.pt)} PT · ${fmt(ts[ty.key]?.stay)} stay`}
              >
                <SegBar segments={stageSegments(ts[ty.key])} height={6} />
              </StatTile>
            ))}
            <StatTile
              icon={Scale} label="PT" value={stages.pt} color="#000E89" share={`${pct(stages.pt, total)}%`} to={listLink({ caseStage: 'PT' })}
              caption={`${fmt(ts.trap?.pt)} Trap · ${fmt(ts.da?.pt)} DA · ${fmt(ts.cm?.pt)} Crl. Misconduct`}
            >
              <SegBar segments={typeSegments('pt')} height={6} />
            </StatTile>
            <StatTile
              icon={Hourglass} label="Stay" value={t.casesPending} color={STATUS_META.Pending.color} share={`${pct(t.casesPending, total)}%`} to={listLink({ hcStatus: PENDING })}
              caption={`${fmt(ts.trap?.stay)} Trap · ${fmt(ts.da?.stay)} DA · ${fmt(ts.cm?.stay)} Crl. Misconduct`}
            >
              <SegBar segments={typeSegments('stay')} height={6} />
            </StatTile>
          </section>

          {/* Type × stage · PT · Stay */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <Panel
              icon={Layers} title="Type of Case and Stage of the Case" subtitle="Every case by its type and where it stands · click a number to open the cases"
              className="lg:col-span-5" bodyClass="p-0"
            >
              <table className="w-full border-separate border-spacing-0 text-[12.5px] tabular-nums">
                <thead>
                  <tr className="text-[10px] uppercase tracking-[0.05em] text-[#13266F]">
                    <th className="px-3 py-2 text-left font-bold bg-[#EAF0FB] border-b border-[#C9D6F0]">Type of Case</th>
                    {stageCols.map(st => (
                      <th key={st.key} className="px-1.5 py-2 text-center font-bold bg-[#EAF0FB] border-b border-[#C9D6F0]" title={st.label}>
                        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: st.color }} />{st.short}</span>
                      </th>
                    ))}
                    <th className="px-1.5 py-2 text-center font-bold bg-[#DCE6F8] border-b border-[#C9D6F0]">Total</th>
                    <th className="px-1.5 py-2 text-center font-bold bg-[#EAF0FB] border-b border-[#C9D6F0]" title="Cases with a stay">
                      <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full" style={{ backgroundColor: STATUS_META.Pending.color }} />Stay</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {typeRows.map(ty => {
                    const r = ts[ty.key] || {};
                    return (
                      <tr key={ty.key} className="hover:bg-[#F3F6FE]">
                        <td className="px-3 py-[9px] border-b border-[#E4EAF6] whitespace-nowrap">
                          <span className="inline-flex items-center gap-2 font-semibold text-ink-text">
                            <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: ty.color }} />{ty.label}
                          </span>
                        </td>
                        {stageCols.map(st => (
                          <td
                            key={st.key}
                            className="px-1.5 py-[9px] text-center border-b border-[#E4EAF6]"
                            style={{ backgroundColor: r[st.key] ? `rgba(0,14,137,${((r[st.key] / (r.total || 1)) * 0.17).toFixed(3)})` : undefined }}
                          >
                            <CountLink value={r[st.key]} to={listLink({ caseType: ty.value, caseStage: st.value })} />
                          </td>
                        ))}
                        <td className="px-1.5 py-[9px] text-center border-b border-[#E4EAF6] bg-[#F1F5FD]"><CountLink strong value={r.total} to={listLink({ caseType: ty.value })} /></td>
                        <td className="px-1.5 py-[9px] text-center border-b border-[#E4EAF6]"><CountLink value={r.stay} to={listLink({ caseType: ty.value, hcStatus: PENDING })} tone="text-[#8A5A00] hover:text-[#5C3B00]" /></td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-bold text-[#0B1B63]">
                    <td className="px-3 py-2 bg-[#DCE6F8] border-t-2 border-t-[#9FB3E0] uppercase tracking-wide text-[11px]">Total</td>
                    {stageCols.map(st => (
                      <td key={st.key} className="px-1.5 py-2 text-center bg-[#DCE6F8] border-t-2 border-t-[#9FB3E0]">
                        <Link to={listLink({ caseStage: st.value })} className="hover:underline">{fmt(stages[st.key])}</Link>
                      </td>
                    ))}
                    <td className="px-1.5 py-2 text-center bg-[#DCE6F8] border-t-2 border-t-[#9FB3E0]">{fmt(total)}</td>
                    <td className="px-1.5 py-2 text-center bg-[#DCE6F8] border-t-2 border-t-[#9FB3E0]">{fmt(t.casesPending)}</td>
                  </tr>
                </tfoot>
              </table>
              <div className="px-3.5 py-2.5">
                <SegBar segments={stageSegments(stages)} height={12} />
                <Legend className="mt-2" items={stageCols.map(st => ({ key: st.key, color: st.color, label: `${st.label} ${pct(stages[st.key], total)}%` }))} />
              </div>
            </Panel>

            <Panel
              icon={Scale} title="PT — Stage of the PT" subtitle={`${fmt(stages.pt)} cases in PT, in the order a trial moves`}
              className="lg:col-span-4"
              action={<Link to="/court-cases/reports?tab=pt" className={moreLink}>PT report <ArrowUpRight className="w-3 h-3" /></Link>}
            >
              <div className="space-y-[3px]">
                {ptRows.map(r => (
                  <Link key={r.key} to={listLink(r.params)} className="group flex items-center gap-2.5 px-2 py-[5px] -mx-2 rounded-lg hover:bg-[#EEF3FF] transition-colors">
                    <span className={`w-[18px] h-[18px] rounded-full text-[10px] font-bold flex items-center justify-center flex-shrink-0 ${r.muted ? 'bg-[#EEF1F7] text-ink-text-faint' : 'bg-[#E3EAFA] text-[#000E89]'}`}>{r.step || '–'}</span>
                    <span className={`w-[42%] min-w-0 truncate text-[12.5px] group-hover:text-[#000E89] ${r.muted ? 'text-ink-text-soft italic' : 'font-semibold text-ink-text'}`} title={r.label}>{r.label}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block h-[9px] rounded-[3px]" style={{ width: `${Math.max(r.value ? 2 : 0, (r.value / ptMax) * 100)}%`, backgroundColor: r.muted ? '#C9CFDC' : '#000E89' }} />
                    </span>
                    <span className="w-9 text-right text-[12.5px] font-bold text-ink-text tabular-nums">{fmt(r.value)}</span>
                    <span className="w-8 text-right text-[10.5px] text-ink-text-faint tabular-nums">{pct(r.value, stages.pt)}%</span>
                  </Link>
                ))}
              </div>
              <div className="mt-2.5 pt-2.5 border-t border-[#E4EAF6] grid grid-cols-3 gap-2 text-center">
                {[
                  { label: 'Acquittal', value: t.judgements?.acquittal, params: { judgementResult: 'Acquittal' } },
                  { label: 'Conviction', value: t.judgements?.conviction, params: { judgementResult: 'Conviction' } },
                  { label: 'Court / CC No missing', value: gaps.courtMissing, params: { attention: 'courtMissing' } }
                ].map(j => (
                  <Link key={j.label} to={listLink(j.params)} className="rounded-lg border border-[#E4EAF6] bg-[#F9FAFE] py-1.5 hover:border-[#9FB3E0] transition-colors">
                    <div className="font-serif text-[17px] font-bold text-ink-text leading-tight tabular-nums">{fmt(j.value)}</div>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-ink-text-soft px-1 truncate">{j.label}</div>
                  </Link>
                ))}
              </div>
            </Panel>

            <Panel
              icon={Landmark} title="Stay — High Court" subtitle={`${fmt(petitionTotal)} petitions in ${fmt(t.stayCases)} cases`}
              className="lg:col-span-3"
              action={<Link to="/court-cases/reports?tab=stay" className={moreLink}>Stay report <ArrowUpRight className="w-3 h-3" /></Link>}
            >
              <div className="grid grid-cols-3 gap-2 text-center">
                {STATUS_KEYS.map(s => (
                  <Link key={s.key} to={listLink({ hcStatus: s.status === 'Pending' ? PENDING : s.status })} className="rounded-lg border border-[#E4EAF6] bg-[#F9FAFE] py-1.5 hover:border-[#9FB3E0] transition-colors">
                    <div className="font-serif text-[19px] font-bold text-ink-text leading-tight tabular-nums">{fmt(t[s.key])}</div>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-ink-text-soft inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: STATUS_META[s.status].color }} />{STATUS_META[s.status].label}
                    </div>
                  </Link>
                ))}
              </div>
              <SegBar className="mt-2.5" height={10} segments={STATUS_KEYS.map(s => ({ key: s.key, label: STATUS_META[s.status].label, value: t[s.key] || 0, color: STATUS_META[s.status].color }))} />
              <div className="mt-2 divide-y divide-[#EEF1F7] text-[12.5px]">
                {[
                  { label: 'Cases with stay', value: t.casesPending, to: listLink({ hcStatus: PENDING }) },
                  { label: 'AGOs on stay', value: t.agosOnStay, to: listLink({ agoStatus: 'Stay' }) },
                  { label: 'Partial stay cases', value: t.partialStayCases, hint: 'Some AGOs of the case are on stay, the others are not' },
                  { label: 'Supreme Court cases', value: t.scCases, to: listLink({ scStatus: 'filed' }) }
                ].map(r => (
                  <div key={r.label} className="flex items-center justify-between gap-3 py-[5px]" title={r.hint}>
                    <span className="text-ink-text-soft">{r.label}</span>
                    <CountLink strong value={r.value} to={r.to} />
                  </div>
                ))}
              </div>
              <div className="mt-2 pt-2 border-t border-[#E4EAF6] flex items-center gap-x-3 gap-y-1 flex-wrap text-[11.5px] text-ink-text-soft">
                <span className="text-[10px] font-bold uppercase tracking-wide">Bench</span>
                {(data.byBench || []).filter(b => b.total > 0).map(b => (
                  <Link key={b.bench} to={listLink(b.bench === 'Not recorded' ? { hcStatus: 'any' } : { hcBench: b.bench })} className="hover:text-[#000E89] hover:underline whitespace-nowrap">
                    {b.bench} <span className="font-bold text-ink-text tabular-nums">{fmt(b.total)}</span>
                  </Link>
                ))}
              </div>
            </Panel>
          </section>

          {/* Districts · action needed */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <Panel
              icon={MapPin} title="District-wise" subtitle="Type of case, stage and stay in each district · click a heading to sort"
              className="lg:col-span-7" bodyClass="p-0"
              action={<Link to="/court-cases/reports?tab=district" className={moreLink}>Full report <ArrowUpRight className="w-3 h-3" /></Link>}
            >
              <DataTable columns={districtColumns} rows={districtRows} rowKey={r => r.districtId} maxHeightClass="max-h-[372px]" />
            </Panel>

            <Panel
              icon={ClipboardList} title="Action Needed" subtitle="Follow-up and records to complete · click to open the cases"
              className="lg:col-span-5"
              action={<Link to="/court-cases/reports?tab=followup" className={moreLink}>Follow-up <ArrowUpRight className="w-3 h-3" /></Link>}
            >
              <div className="grid grid-cols-2 gap-1.5">
                {actions.map(a => (
                  <Link
                    key={a.label}
                    to={listLink(a.params)}
                    title={a.hint}
                    className={`group flex items-center justify-between gap-2 rounded-lg border px-2.5 py-[7px] transition-colors ${
                      !a.value ? 'border-[#E4EAF6] bg-[#FAFBFE]' : a.danger ? 'border-rose-200 bg-rose-50/70 hover:border-rose-400' : 'border-amber-200 bg-amber-50/60 hover:border-amber-400'
                    }`}
                  >
                    <span className={`min-w-0 text-[12px] font-semibold leading-tight ${a.value ? 'text-ink-text' : 'text-ink-text-faint'}`}>{a.label}</span>
                    <span className={`font-serif text-[18px] font-bold tabular-nums leading-none ${!a.value ? 'text-ink-text-faint' : a.danger ? 'text-rose-700' : 'text-amber-800'}`}>{fmt(a.value)}</span>
                  </Link>
                ))}
              </div>
              <div className="mt-3 pt-2.5 border-t border-[#E4EAF6]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-ink-text-soft inline-flex items-center gap-1.5"><CalendarClock className="w-3.5 h-3.5 text-[#000E89]" /> Upcoming Hearings</span>
                  {(data?.hearingsUpcoming || []).length > upcomingTop.length && (
                    <Link to="/court-cases/reports?tab=followup" className={moreLink}>All {data.hearingsUpcoming.length}</Link>
                  )}
                </div>
                {upcomingTop.length === 0 ? (
                  <p className="text-[12px] text-ink-text-faint py-2">No hearings recorded in the next {hearingDays} days.</p>
                ) : (
                  <div className="divide-y divide-[#EEF1F7]">
                    {upcomingTop.map(c => (
                      <Link key={c.petitionId || c.id} to={`/court-cases/${c.id}`} className="flex items-center gap-2.5 py-[5px] group">
                        <span className={`stamp ${c.inDays <= 7 ? 'stamp-warning' : 'stamp-info'} flex-shrink-0 min-w-[92px]`}>{formatCaseDate(c.hearingDate)}</span>
                        <span className="min-w-0 flex-1 truncate text-[12px] text-ink-text group-hover:text-[#000E89]">
                          <span className="font-mono font-bold">{c.crimeNo}</span>
                          <span className="text-ink-text-soft">{c.wpCrlpNo ? ` · ${c.wpCrlpNo}` : ''}{c.hcBench ? ` · ${c.hcBench}` : ''}</span>
                        </span>
                        <span className="text-[11px] text-ink-text-faint whitespace-nowrap">{c.inDays === 0 ? 'Today' : c.inDays === 1 ? 'Tomorrow' : `in ${c.inDays}d`}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </Panel>
          </section>

          {/* I.O-wise · department-wise · year of FIR */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <Panel
              icon={UserCheck} title="I.O-wise" subtitle={`${fmt(t.ioCount)} investigating officers · most cases first`}
              className="lg:col-span-4"
              action={<Link to="/court-cases/reports?tab=io" className={moreLink}>All I.Os <ArrowUpRight className="w-3 h-3" /></Link>}
            >
              <div className="space-y-0.5">
                {ioTop.map(r => (
                  <RankRow
                    key={r.value}
                    to={listLink({ ioName: r.value })}
                    title={`${r.io}${r.designation ? ` · ${r.designation}` : ''}`}
                    count={r.total}
                    segments={stageSegments(r.stages)}
                    scale={r.total / ioMax}
                    sub={`${fmt(r.stages.ui)} under inv. · ${fmt(r.stages.pt)} PT${r.over2y ? ` · ${fmt(r.over2y)} under inv. over 2 years` : ''}`}
                  />
                ))}
              </div>
              <Legend className="mt-2 pt-2 border-t border-[#E4EAF6]" items={STAGES.map(st => ({ key: st.key, color: st.color, label: st.short }))} />
            </Panel>

            <Panel
              icon={Building2} title="Department-wise" subtitle={`AGOs of ${fmt(t.departmentCount)} departments by their status`}
              className="lg:col-span-4"
              action={<Link to="/court-cases/reports?tab=dept" className={moreLink}>All departments <ArrowUpRight className="w-3 h-3" /></Link>}
            >
              <div className="space-y-0.5">
                {deptTop.map(r => (
                  <RankRow
                    key={r.value}
                    to={listLink({ department: r.value })}
                    title={r.department}
                    count={r.agos}
                    unit="AGOs"
                    segments={AGO_STATUS_META.map(st => ({ key: st.key, label: st.label, value: r.agoStatus[st.key] || 0, color: st.color }))}
                    scale={r.agos / deptMax}
                    sub={`${fmt(r.cases)} cases · ${fmt(r.agoStatus.cs)} charge sheeted · ${fmt(r.agoStatus.stay)} on stay${r.agoStatus.quash ? ` · ${fmt(r.agoStatus.quash)} quashed` : ''}`}
                  />
                ))}
              </div>
              <div className="mt-2 pt-2 border-t border-[#E4EAF6] flex items-center justify-between gap-2 flex-wrap">
                <Legend items={AGO_STATUS_META.map(st => ({ key: st.key, color: st.color, label: st.short }))} />
                {deptMissing && (
                  <Link to={listLink({ department: '__none' })} className="text-[11px] text-ink-text-soft hover:text-[#000E89] hover:underline">
                    {fmt(deptMissing.agos)} AGOs without a department
                  </Link>
                )}
              </div>
            </Panel>

            <Panel icon={BarChart3} title="Cases by Year of FIR" subtitle="Cases registered each year, by the stage they have reached" className="lg:col-span-4" bodyClass="p-3.5 flex flex-col">
              {firYears.length === 0 ? <p className="py-10 text-center text-[12.5px] text-ink-text-soft">No FIR dates recorded.</p> : (
                <>
                  <div className="relative flex-1 min-h-[330px]">
                    <div className="absolute inset-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={firYears} margin={{ top: 6, right: 4, left: -22, bottom: 0 }}>
                        <CartesianGrid stroke="rgba(16,24,38,0.07)" vertical={false} />
                        <XAxis dataKey="year" tick={{ fontSize: 10.5, fill: '#5B6478' }} axisLine={false} tickLine={false} interval={0} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10.5, fill: '#5B6478' }} axisLine={false} tickLine={false} />
                        <Tooltip content={<ChartTooltip totalLabel="Cases" />} cursor={{ fill: 'rgba(0,14,137,0.05)' }} />
                        {STAGE_META.map(st => (
                          <Bar key={st.key} dataKey={st.key} name={st.label} stackId="s" fill={st.color} stroke="#FFFFFF" strokeWidth={1} maxBarSize={26} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 flex-wrap">
                    <Legend items={STAGES.map(st => ({ key: st.key, color: st.color, label: st.short }))} />
                    {(gaps.firDateMissing > 0 || gaps.firDateWrong > 0) && (
                      <Link to={listLink({ attention: gaps.firDateWrong > 0 ? 'firDateIssue' : 'firDateMissing' })} className="text-[11px] text-ink-text-soft hover:text-[#000E89] hover:underline">
                        {fmt((gaps.firDateMissing || 0) + (gaps.firDateWrong || 0))} without a usable FIR date
                      </Link>
                    )}
                  </div>
                </>
              )}
            </Panel>
          </section>

          {/* Investigation age · age of stays · stay types */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <Panel
              icon={Search} title="Investigation — Time Since FIR" subtitle={`${fmt(invTotal)} cases under investigation`} className="lg:col-span-4"
              action={<Link to="/court-cases/reports?tab=investigation" className={moreLink}>Report <ArrowUpRight className="w-3 h-3" /></Link>}
            >
              {invTotal === 0 ? <p className="py-8 text-center text-[12.5px] text-ink-text-soft">No cases under investigation.</p> : (
                <Breakdown rows={invRows} total={invTotal} to={r => listLink({ invAge: r.key })} />
              )}
            </Panel>

            <Panel
              icon={Hourglass} title="Stay — Time Since the Stay" subtitle={`${fmt(t.pending)} stays · ${fmt(t.longPending)} over 1 year`} className="lg:col-span-4"
              action={<Link to="/court-cases/reports?tab=stayage" className={moreLink}>Report <ArrowUpRight className="w-3 h-3" /></Link>}
            >
              {!t.pending ? <p className="py-8 text-center text-[12.5px] text-ink-text-soft">No stays.</p> : (
                <Breakdown rows={stayAgeRows} total={t.pending} to={() => '/court-cases/reports?tab=stayage'} />
              )}
            </Panel>

            <Panel icon={Gavel} title="Stay Types" subtitle="Nature of the stay granted by the High Court" className="lg:col-span-4">
              {stayTypes.length === 0 ? <p className="py-8 text-center text-[12.5px] text-ink-text-soft">No stay types recorded.</p> : (
                <div className="space-y-[3px]">
                  {stayTypes.map(s => (
                    <Link key={s.stayType} to={listLink({ stayType: s.stayType })} className="group flex items-center gap-2.5 px-2 py-[6px] -mx-2 rounded-lg hover:bg-[#EEF3FF] transition-colors">
                      <span className="w-[44%] min-w-0 truncate text-[12.5px] font-semibold text-ink-text group-hover:text-[#000E89]" title={s.stayType}>{s.stayType}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block h-[9px] rounded-[3px]" style={{ width: `${Math.max(2, (s.count / stayTypeMax) * 100)}%`, backgroundColor: STATUS_META.Pending.color }} />
                      </span>
                      <span className="w-9 text-right text-[12.5px] font-bold text-ink-text tabular-nums">{fmt(s.count)}</span>
                      <span className="w-8 text-right text-[10.5px] text-ink-text-faint tabular-nums">{pct(s.count, petitionTotal)}%</span>
                    </Link>
                  ))}
                </div>
              )}
            </Panel>
          </section>
        </>
      )}
    </div>
  );
}
