import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Users, UserCheck, UserX, Plus, Download, Pencil, Save, X, AlertTriangle, AlertCircle, RotateCw, Wand2
} from 'lucide-react';
import { useToast } from '../components/ui/ToastProvider';
import { exportTabularReportExcel } from '../lib/exports';
import { myDistrictNames } from '../lib/userDistricts';
import { addStaffLink, canWriteStaff, fetchStaffStrength, saveSanctionedStrength, staffListLink } from '../lib/staff';

const cellKey = (districtId, designationId) => `${districtId}|${designationId}`;
const th = 'py-2 px-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-text-soft';
const td = 'py-2 px-2 text-center text-[13px] tabular-nums';

function Kpi({ icon: Icon, label, kannada, value, tone, note }) {
  return (
    <div className="rounded-xl bg-[#FFFDF7] border border-rule shadow-soft px-5 py-4 flex items-center gap-4">
      <div className={`w-11 h-11 rounded-lg flex items-center justify-center ${tone}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11.5px] font-bold uppercase tracking-wider text-ink-text-soft">{label}</div>
        <div className="text-[11.5px] font-semibold text-brass">{kannada}</div>
        {note && <div className="text-[11.5px] text-ink-text-faint mt-0.5">{note}</div>}
      </div>
      <div className="font-serif text-[30px] font-bold text-ink-text tabular-nums leading-none">{Number(value || 0).toLocaleString('en-IN')}</div>
    </div>
  );
}

export default function StaffStrength() {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();
  const isAdmin = localStorage.getItem('role') === 'admin';
  const isGlobalUser = isAdmin || localStorage.getItem('isHeadOffice') === '1';
  // "Mysuru District", or "Mysuru, Chamarajanagar, Kodagu" for a user with several districts
  const myNames = myDistrictNames().filter(Boolean);
  const myScope = myNames.length > 1 ? myNames.join(', ') : `${myNames[0] || localStorage.getItem('districtName') || ''} District`;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});        // cellKey -> text in the input
  const [fillAll, setFillAll] = useState({});    // designationId -> text for "every district"
  const [saving, setSaving] = useState(false);
  const [showAll, setShowAll] = useState(false); // include districts that are not Lokayukta units

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await fetchStaffStrength());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const designations = data?.designations || [];
  const allRows = data?.districts || [];
  // Revenue districts without a Lokayukta unit (no officer posts, staff or sanctioned strength)
  // stay out of the table — and out of "apply to all" — unless the user asks for them
  const rows = showAll ? allRows : allRows.filter(r => r.isUnit);
  const hiddenCount = allRows.length - rows.length;
  const totals = data?.totals || { sanctioned: 0, working: 0, vacant: 0, excess: 0 };

  const startEditing = () => {
    const next = {};
    allRows.forEach(r => designations.forEach(d => { next[cellKey(r.districtId, d.id)] = String(r.cells[d.id]?.sanctioned ?? 0); }));
    setDraft(next);
    setFillAll({});
    setEditing(true);
  };

  const applyToAll = (designationId) => {
    const value = (fillAll[designationId] || '').trim();
    if (!/^\d+$/.test(value)) {
      showError('Enter a whole number to apply to every district.');
      return;
    }
    setDraft(prev => {
      const next = { ...prev };
      rows.forEach(r => { next[cellKey(r.districtId, designationId)] = value; });
      return next;
    });
  };

  const changed = useMemo(() => {
    if (!editing) return [];
    const list = [];
    allRows.forEach(r => designations.forEach(d => {
      const text = draft[cellKey(r.districtId, d.id)];
      if (text !== undefined && text !== String(r.cells[d.id]?.sanctioned ?? 0)) list.push({ districtId: r.districtId, designationId: d.id, text });
    }));
    return list;
  }, [editing, draft, allRows, designations]);

  const save = async () => {
    const bad = changed.find(c => !/^\d+$/.test(c.text.trim()) || Number(c.text) > 9999);
    if (bad) {
      showError('Sanctioned strength must be a whole number from 0 to 9999.');
      return;
    }
    if (changed.length === 0) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await saveSanctionedStrength(changed.map(c => ({ districtId: c.districtId, designationId: c.designationId, sanctioned: Number(c.text) })));
      showSuccess(`Sanctioned strength saved (${changed.length} value${changed.length === 1 ? '' : 's'}).`);
      setEditing(false);
      await load();
    } catch (err) {
      showError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    try {
      const columns = [
        { header: 'Sl No', key: 'sl', width: 7 },
        { header: 'District', key: 'district', width: 22, align: 'left', bold: true },
        ...designations.flatMap(d => [
          { header: `${d.short} Sanctioned`, key: `${d.id}_s`, width: 11 },
          { header: `${d.short} Working`, key: `${d.id}_w`, width: 10 },
          { header: `${d.short} Vacant`, key: `${d.id}_v`, width: 10, bold: true }
        ]),
        { header: 'Total Sanctioned', key: 'ts', width: 12, bold: true },
        { header: 'Total Working', key: 'tw', width: 11, bold: true },
        { header: 'Total Vacant', key: 'tv', width: 11, bold: true }
      ];
      const line = (label, cellsFor, total, sl = '') => ({
        sl,
        district: label,
        ...Object.fromEntries(designations.flatMap(d => {
          const c = cellsFor(d.id);
          return [[`${d.id}_s`, c.sanctioned], [`${d.id}_w`, c.working], [`${d.id}_v`, c.excess ? `${c.vacant} (+${c.excess} excess)` : c.vacant]];
        })),
        ts: total.sanctioned,
        tw: total.working,
        tv: total.vacant
      });
      await exportTabularReportExcel({
        bannerTitle: 'KARNATAKA LOKAYUKTA · STAFF STRENGTH',
        reportTitle: 'Staff Strength — Sanctioned, Working and Vacant (District-wise)',
        sheetName: 'Staff Strength',
        scopeLabel: isGlobalUser ? 'State-wide (All Districts)' : myScope,
        columns,
        rows: rows.map((r, i) => line(r.district, id => r.cells[id], r.total, i + 1)),
        totalsRow: line('TOTAL', id => data.byDesignation[id], totals),
        fileSlug: 'Staff_Strength'
      });
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export staff strength to Excel.');
    }
  };

  if (loading) return <div className="h-72 skeleton-card rounded-xl" />;
  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center text-rose-800">
        <AlertCircle className="w-8 h-8 mx-auto mb-2 text-rose-600" />
        <h3 className="font-serif font-bold text-base">{error}</h3>
        <button type="button" onClick={load} className="mt-3 btn btn-secondary btn-sm"><RotateCw className="w-3.5 h-3.5" /> Retry</button>
      </div>
    );
  }

  const notSetYet = totals.sanctioned === 0;

  return (
    <div className="space-y-5 pb-12">
      <div className="bg-[#FFFDF7] border border-rule/70 rounded-xl p-5 shadow-soft flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-serif font-bold text-ink-text leading-tight">Staff Strength</h1>
          <p className="text-[12.5px] text-ink-text-soft mt-1">
            ಸಿಬ್ಬಂದಿ ಬಲ · Sanctioned strength set by the administrator; working = staff on record; vacant = sanctioned − working ·{' '}
            <span className="font-semibold text-ink-text">{isGlobalUser ? 'State-wide' : myScope}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {editing ? (
            <>
              <span className="text-[12px] text-ink-text-soft">{changed.length} change{changed.length === 1 ? '' : 's'}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(false)} disabled={saving}>
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={saving}>
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Sanctioned Strength'}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-excel btn-sm" onClick={handleExport} disabled={rows.length === 0}>
                <Download className="w-3.5 h-3.5" /> Export Excel
              </button>
              {isAdmin && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={startEditing} disabled={designations.length === 0}>
                  <Pencil className="w-3.5 h-3.5" /> Edit Sanctioned Strength
                </button>
              )}
              {canWriteStaff() && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate(addStaffLink())}>
                  <Plus className="w-4 h-4" strokeWidth={2.3} /> Add Staff
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Kpi icon={Users} label="Sanctioned" kannada="ಮಂಜೂರಾದ ಹುದ್ದೆಗಳು" value={totals.sanctioned} tone="bg-[#E7EDFB] text-[#1E3A8A]" />
        <Kpi icon={UserCheck} label="Working" kannada="ಕಾರ್ಯನಿರತ" value={totals.working} tone="bg-[#E5F4EB] text-[#17683F]"
          note={totals.excess ? `${totals.excess} beyond sanctioned strength` : undefined} />
        <Kpi icon={UserX} label="Vacant" kannada="ಖಾಲಿ ಹುದ್ದೆಗಳು" value={totals.vacant} tone="bg-[#FDF0DF] text-[#A04A0C]" />
      </section>

      {notSetYet && !editing && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-[13px] text-amber-900 flex items-center gap-3 flex-wrap">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          <span className="flex-1">Sanctioned strength has not been set yet, so no vacancies can be shown.{!isAdmin && ' The administrator sets it.'}</span>
          {isAdmin && <button type="button" className="btn btn-primary btn-sm" onClick={startEditing}>Set Sanctioned Strength</button>}
        </div>
      )}

      {(data?.unlisted || []).length > 0 && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-[12.5px] text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>
            Not counted — designation is not an active staff designation in Masters:{' '}
            {data.unlisted.map(u => `${u.designation} (${u.count})`).join(', ')}.
          </span>
        </div>
      )}

      {editing && (
        <div className="p-4 rounded-xl bg-[#F4F7FD] border border-[#CBD8EF]">
          <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#000E89] mb-2.5 flex items-center gap-2">
            <Wand2 className="w-3.5 h-3.5" /> Same strength for every district
          </div>
          <div className="flex flex-wrap gap-3">
            {designations.map(d => (
              <div key={d.id} className="flex items-center gap-1.5 bg-white border border-rule rounded-lg pl-3 pr-1.5 py-1.5">
                <span className="text-[12.5px] font-bold text-ink-text w-11" title={d.name}>{d.short}</span>
                <input
                  type="number"
                  min={0}
                  max={9999}
                  inputMode="numeric"
                  className="app-input !w-[72px] !py-1 text-center font-mono"
                  value={fillAll[d.id] ?? ''}
                  placeholder="e.g. 3"
                  onChange={e => setFillAll(prev => ({ ...prev, [d.id]: e.target.value }))}
                  aria-label={`${d.name} for every district`}
                />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyToAll(d.id)}>Apply to all</button>
              </div>
            ))}
          </div>
          <p className="text-[11.5px] text-ink-text-soft mt-2">Fills the column below for every district shown ({rows.length}). Change any district that differs, then save.</p>
        </div>
      )}

      {(hiddenCount > 0 || showAll) && isGlobalUser && (
        <div className="flex items-center justify-between gap-3 flex-wrap text-[12px] text-ink-text-soft">
          <span>
            {showAll
              ? 'Showing every district, including those without a Lokayukta unit.'
              : `${hiddenCount} district${hiddenCount === 1 ? '' : 's'} without a Lokayukta unit (no officer posts or staff) ${hiddenCount === 1 ? 'is' : 'are'} not shown.`}
          </span>
          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-ink-text">
            <input type="checkbox" className="w-4 h-4 accent-[#000E89]" checked={showAll} onChange={e => setShowAll(e.target.checked)} />
            Show all districts
          </label>
        </div>
      )}

      <section className="bg-[#FFFDF7] border border-rule rounded-xl shadow-soft overflow-hidden">
        {designations.length === 0 ? (
          <p className="px-5 py-10 text-center text-[13px] text-ink-text-soft">
            No staff designations yet. Add them in Masters → Staff Designations.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[860px]">
              <thead>
                <tr className="bg-[#F5F2E9] border-b border-[#E3DAC4]">
                  <th rowSpan={2} className={`${th} w-12 text-center`}>Sl</th>
                  <th rowSpan={2} className={`${th} text-left min-w-[150px]`}>District</th>
                  {designations.map(d => (
                    <th key={d.id} colSpan={3} className={`${th} text-center border-l border-[#E3DAC4] !text-ink-text`} title={d.name}>{d.short}</th>
                  ))}
                  <th colSpan={3} className={`${th} text-center border-l-2 border-[#D8CEB2] bg-[#ECE6D3] !text-ink-text`}>Total</th>
                </tr>
                <tr className="bg-[#F5F2E9] border-b-2 border-[#D8CEB2]">
                  {[...designations, { id: 'total' }].map(d => (
                    <React.Fragment key={d.id}>
                      <th className={`${th} text-center border-l ${d.id === 'total' ? 'border-l-2 border-[#D8CEB2] bg-[#ECE6D3]' : 'border-[#E3DAC4]'}`} title="Sanctioned">S</th>
                      <th className={`${th} text-center ${d.id === 'total' ? 'bg-[#ECE6D3]' : ''}`} title="Working">W</th>
                      <th className={`${th} text-center ${d.id === 'total' ? 'bg-[#ECE6D3]' : ''}`} title="Vacant">V</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, idx) => (
                  <tr key={r.districtId} className={`${idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'} border-b border-[#EFEAD9] hover:bg-[#F4EEDF]/60`}>
                    <td className={`${td} text-ink-text-faint font-mono`}>{idx + 1}</td>
                    <td className="py-2 px-2 text-[13px] font-semibold text-ink-text">{r.district}</td>
                    {designations.map(d => {
                      const c = r.cells[d.id];
                      const k = cellKey(r.districtId, d.id);
                      const isChanged = editing && draft[k] !== String(c.sanctioned);
                      return (
                        <React.Fragment key={d.id}>
                          <td className={`${td} border-l border-[#EFEAD9]`}>
                            {editing ? (
                              <input
                                type="number"
                                min={0}
                                max={9999}
                                inputMode="numeric"
                                className={`w-[52px] px-1 py-1 rounded border text-center font-mono text-[13px] ${isChanged ? 'border-[#000E89] bg-[#EEF2FB] font-bold' : 'border-rule bg-white'}`}
                                value={draft[k] ?? ''}
                                onChange={e => setDraft(prev => ({ ...prev, [k]: e.target.value }))}
                                aria-label={`${d.name} sanctioned, ${r.district}`}
                              />
                            ) : (
                              <span className="text-ink-text">{c.sanctioned}</span>
                            )}
                          </td>
                          <td className={td}>
                            {c.working ? (
                              <Link to={staffListLink({ districtId: r.districtId, designation: d.name })} className="font-semibold text-forest hover:underline">{c.working}</Link>
                            ) : <span className="text-ink-text-faint">0</span>}
                          </td>
                          <td className={td}>
                            {c.vacant > 0 && <span className="inline-block min-w-[26px] px-1.5 py-0.5 rounded font-bold bg-[#FDF0DF] text-[#A04A0C]">{c.vacant}</span>}
                            {c.excess > 0 && <span className="inline-block px-1.5 py-0.5 rounded font-bold bg-[#E7EDFB] text-[#1E3A8A]" title={`${c.excess} more than sanctioned`}>+{c.excess}</span>}
                            {!c.vacant && !c.excess && <span className="text-ink-text-faint">0</span>}
                          </td>
                        </React.Fragment>
                      );
                    })}
                    <td className={`${td} border-l-2 border-[#D8CEB2] bg-[#F5F2E9]/70 font-bold`}>{r.total.sanctioned}</td>
                    <td className={`${td} bg-[#F5F2E9]/70 font-bold text-forest`}>{r.total.working}</td>
                    <td className={`${td} bg-[#F5F2E9]/70 font-bold ${r.total.vacant ? 'text-[#A04A0C]' : 'text-ink-text-faint'}`}>{r.total.vacant}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[#FFF6DA] border-t-2 border-[#D8CEB2] font-bold">
                  <td className={td} />
                  <td className="py-2.5 px-2 text-[12px] uppercase tracking-wide text-ink-text">Total</td>
                  {designations.map(d => {
                    const c = data.byDesignation[d.id];
                    return (
                      <React.Fragment key={d.id}>
                        <td className={`${td} border-l border-[#E3DAC4] text-[#000E89]`}>{c.sanctioned}</td>
                        <td className={`${td} text-forest`}>{c.working}</td>
                        <td className={`${td} text-[#A04A0C]`}>{c.vacant}{c.excess ? <span className="text-[#1E3A8A]"> +{c.excess}</span> : null}</td>
                      </React.Fragment>
                    );
                  })}
                  <td className={`${td} border-l-2 border-[#D8CEB2] text-[#000E89]`}>{totals.sanctioned}</td>
                  <td className={`${td} text-forest`}>{totals.working}</td>
                  <td className={`${td} text-[#A04A0C]`}>{totals.vacant}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <p className="text-[11.5px] text-ink-text-faint">
        S = sanctioned · W = working (staff on record — click to list them) · V = vacant. A blue +n means more staff than sanctioned.
        {designations.map(d => ` ${d.short} = ${d.name}.`).join('')}
      </p>
    </div>
  );
}
