import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TableProperties, FileSpreadsheet, Loader2, X, Info, CalendarRange } from 'lucide-react';
import { exportTabularReportExcel } from '../../lib/exports';
import { useToast } from '../ui/ToastProvider';
import {
  REPORT_TYPES, CA_STATUS_LABELS, buildDistrictWiseReport, inDateRange
} from '../../lib/petitionStats';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDate = (d) => {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  return isNaN(dt.getTime()) ? '' : `${String(dt.getDate()).padStart(2, '0')}-${MONTHS[dt.getMonth()]}-${dt.getFullYear()}`;
};
const fmtIso = (s) => (s ? fmtDate(new Date(`${s}T00:00:00`)) : '');
const daysSince = (d) => {
  if (!d) return '';
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const now = new Date();
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - a) / 86400000);
};

const yearRange = (y) => ({ from: `${y}-01-01`, to: `${y}-12-31` });

/* District-wise report as the client asked: From / To dates and a report dropdown.
 * Counted petition-wise. `records` are the classified petitions of the jurisdiction. */
export default function DistrictWiseReport({ records = [], districtOrder = [], scopeLabel = 'State-wide', loading = false }) {
  const thisYear = new Date().getFullYear();
  // Opens on All Years, as the Reports page does; From / To narrow it by Date Sent to CA
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [typeKey, setTypeKey] = useState('sent');
  const [drill, setDrill] = useState(null);
  const [exporting, setExporting] = useState(false);
  const { showError, showSuccess } = useToast();

  const badRange = !!(from && to && from > to);
  const report = useMemo(() => {
    const scoped = badRange ? [] : records.filter(r => inDateRange(r, from, to));
    return buildDistrictWiseReport(scoped, typeKey, districtOrder);
  }, [records, from, to, typeKey, districtOrder, badRange]);

  const byDept = !!report.type.byDepartment;
  const rowHeader = byDept ? 'Department' : 'District';
  const periodLabel = from || to
    ? `${from ? fmtIso(from) : 'Beginning'} to ${to ? fmtIso(to) : 'Today'}`
    : 'All years';
  // A 4-month column in the table: the petition list then shows Pending Since / Days
  const aged = report.columns.some(c => c.aged);
  const grouped = report.columns.some(c => c.group);

  useEffect(() => {
    if (!drill) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setDrill(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drill]);

  // Petitions listed in the district order of the table, then by date sent to CA
  const inTableOrder = (subjects) => {
    const pos = (d) => { const i = districtOrder.indexOf(d); return i === -1 ? districtOrder.length : i; };
    return [...subjects].sort((a, b) => pos(a.rec.district) - pos(b.rec.district)
      || (a.rec.sentDate?.getTime() || 0) - (b.rec.sentDate?.getTime() || 0)
      || String(a.rec.p.petitionNo || '').localeCompare(String(b.rec.p.petitionNo || '')));
  };

  const openDrill = (rowLabel, col, subjects) => {
    if (!subjects.length) return;
    setDrill({
      title: `${rowLabel} · ${col.group ? `${col.group} — ` : ''}${col.header}`,
      subjects: inTableOrder(subjects),
      department: byDept && rowLabel !== 'Total' ? rowLabel : null,
      aged: col.aged,
      showAge: subjects.some(s => s.since)
    });
  };

  // One line per petition for the Excel and the drill-down
  const petitionLine = (s, i) => {
    const p = s.rec.p;
    return {
      sl: i + 1,
      district: s.rec.district,
      petitionNo: p.petitionNo || '',
      petitioner: p.petitionerName || '',
      departments: s.department || s.rec.departments.map(d => d.name).join('\n'),
      sentDate: fmtDate(s.rec.sentDate),
      accused: s.ca.accused,
      obtained: s.ca.obtained,
      rejected: s.ca.rejected,
      pending: s.ca.pending,
      decision: CA_STATUS_LABELS[s.ca.status],
      pe: s.rec.pe || '',
      since: s.since ? fmtDate(s.since) : '',
      days: s.since ? daysSince(s.since) : '',
      over: s.since ? (s.over ? 'More than 4 months' : 'Less than 4 months') : ''
    };
  };

  const handleExcel = async () => {
    setExporting(true);
    try {
      const countCols = report.columns.map(c => ({ key: c.key, header: c.header, width: 14, group: c.group }));
      const rows = report.rows.map((r, i) => ({
        sl: i + 1,
        label: r.label,
        ...Object.fromEntries(report.columns.map(c => [c.key, r.cells[c.key].length]))
      }));
      const totalsRow = {
        sl: '',
        label: byDept ? 'Total (each petition once)' : 'Total',
        ...Object.fromEntries(report.columns.map(c => [c.key, report.total.cells[c.key].length]))
      };
      const listed = inTableOrder(report.total.cells[report.mainColumn]);
      const petitionCols = [
        { key: 'sl', header: 'Sl. No.', width: 7 },
        { key: 'district', header: 'District', width: 18, align: 'left' },
        { key: 'petitionNo', header: 'Petition No.', width: 20, align: 'left', bold: true },
        { key: 'petitioner', header: 'Petitioner', width: 26, align: 'left', wrap: true },
        ...(byDept ? [{ key: 'departments', header: 'Department(s) of the Accused', width: 32, align: 'left', wrap: true }] : []),
        { key: 'sentDate', header: 'Date Sent to CA', width: 14 },
        { key: 'accused', header: 'No. of Accused', width: 10 },
        { key: 'obtained', header: 'Obtained', width: 10 },
        { key: 'rejected', header: 'Rejected', width: 10 },
        { key: 'pending', header: 'Pending', width: 10 },
        { key: 'decision', header: 'CA Decision', width: 16 },
        { key: 'pe', header: 'PE Status', width: 16 },
        ...(aged ? [
          { key: 'since', header: 'Pending Since', width: 14 },
          { key: 'days', header: 'Days Pending', width: 10 },
          { key: 'over', header: 'Pending Period', width: 18 }
        ] : [])
      ];
      await exportTabularReportExcel({
        bannerTitle: 'KARNATAKA LOKAYUKTA · SECTION 17-A PROPOSALS',
        reportTitle: `${byDept ? 'Department' : 'District'}-wise Report — ${report.type.label} (count petition-wise)`,
        sheetName: byDept ? 'Department-wise' : 'District-wise',
        scopeLabel: `${scopeLabel}   ·   Period: ${periodLabel}`,
        columns: [
          { key: 'sl', header: 'Sl. No.', width: 7 },
          { key: 'label', header: rowHeader, width: byDept ? 40 : 22, align: 'left', bold: true, wrap: byDept },
          ...countCols
        ],
        rows,
        totalsRow,
        extraSheets: [{
          sheetName: 'Petitions',
          reportTitle: `Petitions counted — ${report.type.label} (${listed.length})`,
          columns: petitionCols,
          rows: listed.map((s, i) => petitionLine({ ...s, department: null }, i)),
          freezeColumns: 3
        }],
        fileSlug: byDept ? 'Department_wise_Report' : `District_wise_${report.type.label.replace(/[^A-Za-z0-9]+/g, '_')}`,
        freezeColumns: 2
      });
      showSuccess(`Excel downloaded — ${report.type.label}, ${listed.length} petitions.`);
    } catch (err) {
      console.error('District-wise export failed:', err);
      showError('Failed to export the report.');
    } finally {
      setExporting(false);
    }
  };

  const cellButton = (count, onClick, strong) => (count === 0 ? (
    <span className="text-stone-400">0</span>
  ) : (
    <button
      type="button"
      onClick={onClick}
      className={`px-2 py-0.5 rounded hover:bg-[#E8EEF9] hover:underline underline-offset-2 text-[#000E89] ${strong ? 'font-bold' : 'font-semibold'}`}
      title="Click to see the petitions"
    >
      {count.toLocaleString('en-IN')}
    </button>
  ));

  return (
    <div id="district-wise-report" className="bg-[#FFFDF7] border border-rule/60 rounded-xl shadow-soft">
      {/* Header */}
      <div className="px-5 pt-4 pb-3 border-b border-rule/40 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <TableProperties className="w-5 h-5 text-maroon mt-0.5" />
          <div>
            <h3 className="text-[15.5px] font-serif font-bold text-ink-text leading-tight">
              {rowHeader}-wise Report
            </h3>
            <p className="text-[11.5px] text-ink-text-soft mt-0.5">
              Count petition-wise (a petition is counted once, however many accused) · {scopeLabel} · {periodLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleExcel}
          disabled={exporting || loading || badRange}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1F7A45] border border-[#1F7A45] text-white hover:bg-[#186438] transition-all shadow-xs disabled:opacity-60 self-start lg:self-auto"
        >
          {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSpreadsheet className="w-3.5 h-3.5" />}
          <span>{exporting ? 'Preparing...' : 'Excel'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="px-5 py-3 bg-parchment-2/30 border-b border-rule/40 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-ink-text">Date From</span>
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
            className="text-xs bg-white border border-rule/80 rounded-lg px-2.5 py-1.5 text-ink-text focus:ring-1 focus:ring-brass focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-ink-text">To</span>
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
            className="text-xs bg-white border border-rule/80 rounded-lg px-2.5 py-1.5 text-ink-text focus:ring-1 focus:ring-brass focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-ink-text">Report</span>
          <select
            value={typeKey}
            onChange={(e) => setTypeKey(e.target.value)}
            className="text-xs bg-white border border-rule/80 rounded-lg px-2.5 py-1.5 text-ink-text font-medium focus:ring-1 focus:ring-brass focus:outline-none min-w-[190px]"
          >
            {REPORT_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-1.5 pb-0.5">
          <CalendarRange className="w-3.5 h-3.5 text-brass" />
          <button
            type="button"
            onClick={() => { const r = yearRange(thisYear); setFrom(r.from); setTo(r.to); }}
            className="text-[11px] px-2 py-1 rounded border border-rule/70 bg-white hover:bg-parchment-2 text-ink-text"
          >
            This Year ({thisYear})
          </button>
          <button
            type="button"
            onClick={() => { setFrom(''); setTo(''); }}
            className="text-[11px] px-2 py-1 rounded border border-rule/70 bg-white hover:bg-parchment-2 text-ink-text"
          >
            All Years
          </button>
        </div>
      </div>

      {/* What is counted */}
      <div className="px-5 py-2 text-[11.5px] text-ink-text-soft flex items-start gap-1.5 border-b border-rule/30">
        <Info className="w-3.5 h-3.5 text-brass mt-0.5 flex-shrink-0" />
        <span>
          {report.type.note} Date basis: Date Sent to CA (as in Reports).
        </span>
      </div>

      {badRange ? (
        <div className="px-5 py-8 text-center text-sm text-rose-700">“Date From” is after “To”. Please correct the dates.</div>
      ) : loading ? (
        <div className="px-5 py-10 flex items-center justify-center gap-2 text-sm text-ink-text-soft">
          <Loader2 className="w-4 h-4 animate-spin text-brass" /> Loading petitions…
        </div>
      ) : (
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-[12.5px] border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#1F4E78] text-white">
                <th rowSpan={grouped ? 2 : 1} className="py-2 px-2 border border-[#2c5d8a] w-12 text-center font-semibold">Sl. No.</th>
                <th rowSpan={grouped ? 2 : 1} className="py-2 px-3 border border-[#2c5d8a] text-left font-semibold">{rowHeader}</th>
                {report.columns.map((c, i) => {
                  if (c.group) {
                    if (report.columns[i - 1]?.group === c.group) return null;
                    const span = report.columns.filter(x => x.group === c.group).length;
                    return (
                      <th key={`g-${c.key}`} colSpan={span} className="py-1.5 px-2 border border-[#2c5d8a] text-center font-semibold bg-[#7E2A34]">
                        {c.group}
                      </th>
                    );
                  }
                  return (
                    <th key={c.key} rowSpan={grouped ? 2 : 1} className={`py-2 px-2 border border-[#2c5d8a] text-center font-semibold ${c.key === report.mainColumn ? 'bg-[#163d60]' : ''}`}>
                      {c.header}
                    </th>
                  );
                })}
              </tr>
              {grouped && (
                <tr className="bg-[#1F4E78] text-white">
                  {report.columns.filter(c => c.group).map(c => (
                    <th key={c.key} className="py-1.5 px-2 border border-[#2c5d8a] text-center font-semibold bg-[#93404b]">
                      {c.header}
                    </th>
                  ))}
                </tr>
              )}
            </thead>
            <tbody>
              {report.rows.length === 0 ? (
                <tr>
                  <td colSpan={report.columns.length + 2} className="py-8 text-center text-ink-text-soft">
                    No proposals sent to CA in this period.
                  </td>
                </tr>
              ) : report.rows.map((r, i) => (
                <tr key={r.label} className={i % 2 ? 'bg-stone-50/70' : 'bg-white'}>
                  <td className="py-1 px-2 border border-stone-200 text-center text-ink-text-soft font-mono">{i + 1}</td>
                  <td className="py-1 px-3 border border-stone-200 text-ink-text font-medium">{r.label}</td>
                  {report.columns.map(c => (
                    <td key={c.key} className={`py-1 px-2 border border-stone-200 text-center font-mono ${c.key === report.mainColumn ? 'bg-[#F3F6FC]' : ''}`}>
                      {cellButton(r.cells[c.key].length, () => openDrill(r.label, c, r.cells[c.key]), c.key === report.mainColumn)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0">
              <tr className="bg-[#FFF2CC] font-bold">
                <td className="py-1.5 px-2 border border-stone-300" />
                <td className="py-1.5 px-3 border border-stone-300 text-ink-text">
                  {byDept ? 'Total (each petition once)' : 'Total'}
                </td>
                {report.columns.map(c => (
                  <td key={c.key} className="py-1.5 px-2 border border-stone-300 text-center font-mono">
                    {cellButton(report.total.cells[c.key].length, () => openDrill('Total', c, report.total.cells[c.key]), true)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {drill && <DrillDown drill={drill} petitionLine={petitionLine} onClose={() => setDrill(null)} />}
    </div>
  );
}

function DrillDown({ drill, petitionLine, onClose }) {
  const lines = drill.subjects.map(petitionLine);
  // 4-month columns: longest waiting first
  const sorted = drill.aged ? [...lines].sort((a, b) => (b.days || 0) - (a.days || 0)).map((l, i) => ({ ...l, sl: i + 1 })) : lines;
  const aged = drill.showAge;
  const accusedLabel = drill.department ? 'Accused of this dept.' : 'Accused';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-[#FFFDF7] rounded-xl shadow-2xl border border-rule w-full max-w-6xl max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-5 py-3 border-b border-rule/50 flex items-center justify-between gap-3">
          <div>
            <h4 className="font-serif font-bold text-ink-text text-[15px]">{drill.title}</h4>
            <p className="text-[11.5px] text-ink-text-soft">{lines.length} petition{lines.length === 1 ? '' : 's'}</p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-parchment-2" title="Close (Esc)">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-auto">
          <table className="w-full text-[12px] border-collapse">
            <thead className="sticky top-0 bg-[#E8EEF9] text-[#000E89]">
              <tr>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold">Sl.</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold text-left">Petition No.</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold text-left">District</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold text-left">Petitioner</th>
                {drill.department && <th className="py-1.5 px-2 border border-stone-200 font-semibold text-left">Department</th>}
                <th className="py-1.5 px-2 border border-stone-200 font-semibold">Date Sent to CA</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold">{accusedLabel}</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold">Obtained</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold">Rejected</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold">Pending</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold">CA Decision</th>
                <th className="py-1.5 px-2 border border-stone-200 font-semibold">PE Status</th>
                {aged && <th className="py-1.5 px-2 border border-stone-200 font-semibold">Pending Since</th>}
                {aged && <th className="py-1.5 px-2 border border-stone-200 font-semibold">Days</th>}
              </tr>
            </thead>
            <tbody>
              {sorted.map((l, i) => (
                <tr key={`${l.petitionNo}-${i}`} className={i % 2 ? 'bg-stone-50/70' : 'bg-white'}>
                  <td className="py-1 px-2 border border-stone-200 text-center font-mono text-ink-text-soft">{l.sl}</td>
                  <td className="py-1 px-2 border border-stone-200 font-mono whitespace-nowrap">
                    <Link to={`/register?search=${encodeURIComponent(l.petitionNo)}`} className="text-[#000E89] font-semibold hover:underline">
                      {l.petitionNo}
                    </Link>
                  </td>
                  <td className="py-1 px-2 border border-stone-200">{l.district}</td>
                  <td className="py-1 px-2 border border-stone-200">{l.petitioner}</td>
                  {drill.department && <td className="py-1 px-2 border border-stone-200">{l.departments}</td>}
                  <td className="py-1 px-2 border border-stone-200 text-center font-mono whitespace-nowrap">{l.sentDate}</td>
                  <td className="py-1 px-2 border border-stone-200 text-center font-mono">{l.accused}</td>
                  <td className="py-1 px-2 border border-stone-200 text-center font-mono">{l.obtained}</td>
                  <td className="py-1 px-2 border border-stone-200 text-center font-mono">{l.rejected}</td>
                  <td className="py-1 px-2 border border-stone-200 text-center font-mono">{l.pending}</td>
                  <td className="py-1 px-2 border border-stone-200 text-center">{l.decision}</td>
                  <td className="py-1 px-2 border border-stone-200 text-center">{l.pe || <span className="text-stone-400">Not entered</span>}</td>
                  {aged && <td className="py-1 px-2 border border-stone-200 text-center font-mono whitespace-nowrap">{l.since}</td>}
                  {aged && <td className={`py-1 px-2 border border-stone-200 text-center font-mono ${l.over === 'More than 4 months' ? 'text-rose-700 font-semibold' : ''}`}>{l.days}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
