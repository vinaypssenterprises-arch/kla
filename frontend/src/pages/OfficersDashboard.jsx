import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RotateCw, Filter, MapPin, Users, UserCheck, UserX, Plus, Download, AlertCircle, ArrowRight } from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, visibleDistricts, myDistrictNames } from '../lib/userDistricts';
import { exportOfficersToExcel } from '../lib/exports';
import { fetchOfficerAnalytics, pct } from '../lib/officerAnalytics';
import { addStaffLink, canWriteStaff, fetchStaffStrength, staffListLink } from '../lib/staff';

// One staff designation: working against sanctioned, with the vacancy; opens those staff
function StaffTile({ label, name, cell, to }) {
  const filled = cell.sanctioned ? Math.min(100, Math.round((cell.working / cell.sanctioned) * 100)) : 0;
  return (
    <Link to={to} className="group block rounded-xl border border-rule bg-white px-4 py-3.5 hover:border-[#000E89]/50 hover:shadow-sm transition-all">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[15px] font-bold text-ink-text">{label}</div>
          <div className="text-[11.5px] text-ink-text-soft truncate" title={name}>{name}</div>
        </div>
        {cell.vacant > 0
          ? <span className="stamp stamp-warning flex-shrink-0">{cell.vacant} vacant</span>
          : cell.excess > 0
            ? <span className="stamp stamp-info flex-shrink-0">+{cell.excess}</span>
            : cell.sanctioned > 0 && <span className="stamp stamp-success flex-shrink-0">Full</span>}
      </div>
      <div className="mt-3 flex items-baseline gap-1.5 tabular-nums">
        <span className="font-serif text-[26px] font-bold text-ink-text leading-none">{cell.working}</span>
        <span className="text-[13px] text-ink-text-soft">/ {cell.sanctioned} sanctioned</span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-parchment-2 overflow-hidden">
        <div className="h-full rounded-full bg-[#17683F]" style={{ width: `${filled}%` }} />
      </div>
    </Link>
  );
}

// Headline post count; opens the roster filtered to the same posts
function CountCard({ icon: Icon, label, kannada, value, accent, note, to }) {
  return (
    <Link
      to={to}
      className="group relative overflow-hidden rounded-xl bg-gradient-to-br from-[#0000FE] via-[#0000E6] to-[#0000C8] px-5 py-4 border border-blue-300/40
        shadow-[0_8px_20px_rgba(0,0,254,0.25)] hover:border-yellow-300 hover:shadow-[0_12px_28px_rgba(0,0,254,0.38)] hover:-translate-y-1
        transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A15E]"
    >
      <div className="absolute top-0 left-0 right-0 h-1 transition-all duration-300 group-hover:h-1.5" style={{ backgroundColor: accent }} />
      <div className="absolute -right-12 -bottom-12 w-32 h-32 rounded-full opacity-20 blur-xl pointer-events-none transition-opacity duration-300 group-hover:opacity-40" style={{ backgroundColor: accent }} />

      <div className="relative flex items-center gap-4">
        <div className="w-10 h-10 rounded-lg flex items-center justify-center border border-white/25 bg-white/20 text-white shadow-sm flex-shrink-0">
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-bold uppercase tracking-wider text-[#E0F2FE] leading-tight">{label}</div>
          <div className="text-[12px] font-semibold text-yellow-300 leading-tight">{kannada}</div>
        </div>
        <div className="font-serif text-[32px] font-bold text-white leading-none tabular-nums">
          {Number(value || 0).toLocaleString('en-IN')}
        </div>
        <ArrowRight className="w-4 h-4 text-white/50 group-hover:text-yellow-300 group-hover:translate-x-0.5 transition-all flex-shrink-0" />
      </div>
      {note && <div className="relative mt-3 pt-2 border-t border-white/20 text-[11.5px] text-blue-100/85">{note}</div>}
    </Link>
  );
}

export default function OfficersDashboard() {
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
  const [staff, setStaff] = useState(null);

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
    // Staff strength is a separate count; the dashboard still shows officers if it fails
    fetchStaffStrength(districtId).then(setStaff).catch(() => setStaff(null));
    try {
      setData(await fetchOfficerAnalytics(districtId));
    } catch (err) {
      console.error('Officer analytics load failure:', err);
      setError(err.message || 'Could not load officer counts.');
    } finally {
      setLoading(false);
      if (manual) setTimeout(() => setRefreshing(false), 400);
    }
  }, [districtId]);

  useEffect(() => { load(); }, [load]);

  const handleExport = async () => {
    try {
      await exportOfficersToExcel({ type: 'all', districtId });
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export officers to Excel.');
    }
  };

  // Every roster record is a sanctioned post; a post named "Vacant" has no officer working in it
  const totals = data?.totals || {};
  const sanctioned = totals.totalOfficers || 0;
  const working = totals.filledPosts ?? sanctioned;
  const vacant = totals.vacantPosts || 0;

  const scopeLabel = !canPick
    ? `${userDistrictName} District`
    : districtId
      ? (districts.find(d => d.id === districtId)?.name || 'Selected District')
      : (isGlobalUser ? 'State-wide' : myDistrictNames().join(', '));

  const districtRows = (data?.byDistrict || []).filter(d => d.count > 0);

  const rosterLink = (postStatus, forDistrictId = districtId) => {
    const qs = new URLSearchParams();
    if (forDistrictId && canPick) qs.set('districtId', forDistrictId);
    if (postStatus) qs.set('postStatus', postStatus);
    return `/officers${qs.toString() ? `?${qs}` : ''}`;
  };

  return (
    <div className="space-y-6 pb-12" style={{ animation: 'fadeSlideIn 0.3s ease-out' }}>
      {/* Header banner */}
      <div className="bg-[#FFFDF7] border border-rule/70 rounded-xl p-5 shadow-soft">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-white p-1 flex-shrink-0 flex items-center justify-center shadow-md border-2 border-[#C9A15E]/60 ring-1 ring-[#000E89]/10">
              <img
                src="/lokayukta-emblem.png"
                alt="Karnataka Lokayukta"
                className="w-10 h-10 object-contain select-none pointer-events-none"
              />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] uppercase tracking-widest font-semibold px-2 py-0.5 rounded bg-maroon/10 text-maroon border border-maroon/20">
                  Karnataka Lokayukta
                </span>
                <span className="text-[10px] uppercase tracking-wider font-mono text-ink-text-soft bg-parchment-2 px-2 py-0.5 rounded border border-rule/40">
                  Officers Module · ಅಧಿಕಾರಿಗಳು
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-serif font-bold text-ink-text mt-1 leading-tight">
                Officers Dashboard
              </h1>
              <p className="text-[12.5px] text-ink-text-soft mt-0.5">
                Sanctioned, working and vacant posts · <span className="font-semibold text-ink-text">{scopeLabel}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => load(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-rule/80 text-ink-text hover:bg-parchment-2 transition-all shadow-xs disabled:opacity-50"
            >
              <RotateCw className={`w-3.5 h-3.5 text-brass ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>
            <button type="button" className="btn btn-excel btn-sm" onClick={handleExport}>
              <Download className="w-3.5 h-3.5" />
              Export Roster
            </button>
            {canWriteStaff() && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate(addStaffLink(canPick ? districtId : ''))}>
                <Plus className="w-4 h-4" strokeWidth={2.3} />
                Add Staff
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/officers/new')}>
              <Plus className="w-4 h-4" strokeWidth={2.3} />
              Add Officer
            </button>
          </div>
        </div>

        <div className="mt-4 pt-3.5 border-t border-rule/40 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-parchment-2/30 -mx-5 -mb-5 p-4 rounded-b-xl">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-text mr-1">
              <Filter className="w-3.5 h-3.5 text-brass" />
              <span>Jurisdiction:</span>
            </div>
            {!canPick ? (
              <span className="font-mono text-xs font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-brass" />
                {userDistrictName} District Jurisdiction
              </span>
            ) : (
              <>
                <SearchableSelect
                  className="w-auto min-w-[220px]"
                  value={districtId}
                  onChange={setDistrictId}
                  options={[{ value: '', label: isGlobalUser ? 'All Districts (State-wide)' : 'All My Districts' }, ...districts.map(d => ({ value: d.id, label: d.name }))]}
                  label="Filter by District"
                />
                {districtId && (
                  <button type="button" onClick={() => setDistrictId('')} className="text-[11px] text-maroon hover:underline font-semibold ml-1">
                    Reset to State-wide
                  </button>
                )}
              </>
            )}
          </div>
          {data?.generatedAt && (
            <span className="text-[11px] text-ink-text-faint font-mono">
              Updated {new Date(data.generatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 animate-pulse">
          {[1, 2, 3].map(i => <div key={i} className="h-56 skeleton-card rounded-xl" />)}
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center text-rose-800">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-rose-600" />
          <h3 className="font-serif font-bold text-base">{error}</h3>
          <button type="button" onClick={() => load()} className="mt-3 px-4 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition-colors">
            Retry Loading
          </button>
        </div>
      ) : (
        <>
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <CountCard
            icon={Users}
            label="Sanctioned Posts"
            kannada="ಮಂಜೂರಾದ ಹುದ್ದೆಗಳು"
            value={sanctioned}
            accent="#60A5FA"
            note="Total posts on the roster"
            to={rosterLink('')}
          />
          <CountCard
            icon={UserCheck}
            label="Working"
            kannada="ಕಾರ್ಯನಿರತ"
            value={working}
            accent="#34D399"
            note={`${pct(working, sanctioned)}% of sanctioned posts`}
            to={rosterLink('filled')}
          />
          <CountCard
            icon={UserX}
            label="Vacant"
            kannada="ಖಾಲಿ ಹುದ್ದೆಗಳು"
            value={vacant}
            accent="#FBBF24"
            note={vacant ? `${pct(vacant, sanctioned)}% of sanctioned posts` : 'Every post is filled'}
            to={rosterLink('vacant')}
          />
        </section>

        {/* District-wise counts */}
        <section className="bg-[#FFFDF7] border border-rule rounded-xl shadow-soft overflow-hidden">
          <div className="px-5 py-3.5 border-b border-rule/60 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-[16px] font-serif font-semibold text-ink-text">District-wise Posts</h3>
              <p className="text-[12px] text-ink-text-soft">ಜಿಲ್ಲಾವಾರು ಹುದ್ದೆಗಳು · click a number to open those officers</p>
            </div>
            <span className="text-[12px] text-ink-text-faint">{districtRows.length} district{districtRows.length === 1 ? '' : 's'}</span>
          </div>
          {districtRows.length === 0 ? (
            <p className="px-5 py-10 text-center text-[13px] text-ink-text-soft">No posts on record.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-[#F5F2E9] border-b border-[#D8CEB2] text-[11px] uppercase tracking-[0.06em] text-ink-text-soft">
                    <th className="py-3 px-4 w-14 text-center font-semibold">Sl</th>
                    <th className="py-3 px-4 text-left font-semibold">District</th>
                    <th className="py-3 px-4 text-center font-semibold">Sanctioned</th>
                    <th className="py-3 px-4 text-center font-semibold">Working</th>
                    <th className="py-3 px-4 text-center font-semibold">Vacant</th>
                  </tr>
                </thead>
                <tbody>
                  {districtRows.map((d, idx) => (
                    <tr key={d.districtId} className={`${idx % 2 ? 'bg-[#FCFAF6]' : 'bg-white'} border-b border-[#EFEAD9] hover:bg-[#F4EEDF] transition-colors`}>
                      <td className="py-2.5 px-4 text-center text-[12.5px] font-mono text-ink-text-faint">{idx + 1}</td>
                      <td className="py-2.5 px-4 text-[13.5px] font-medium text-ink-text">{d.district}</td>
                      <td className="py-2.5 px-4 text-center text-[13.5px] tabular-nums">
                        <Link to={rosterLink('', d.districtId)} className="font-semibold text-ink-text hover:text-maroon hover:underline">{d.count}</Link>
                      </td>
                      <td className="py-2.5 px-4 text-center text-[13.5px] tabular-nums">
                        <Link to={rosterLink('filled', d.districtId)} className="font-semibold text-forest hover:underline">{d.filled}</Link>
                      </td>
                      <td className="py-2.5 px-4 text-center text-[13.5px] tabular-nums">
                        {d.vacant ? (
                          <Link to={rosterLink('vacant', d.districtId)} className="inline-block min-w-[28px] px-2 py-0.5 rounded font-semibold bg-rust-bg text-rust hover:underline">{d.vacant}</Link>
                        ) : <span className="text-ink-text-faint">0</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#FFF6DA] border-t-2 border-[#D8CEB2] text-[13.5px] font-bold tabular-nums">
                    <td className="py-3 px-4" />
                    <td className="py-3 px-4 text-left uppercase tracking-wide text-[12px] text-ink-text">Total</td>
                    <td className="py-3 px-4 text-center text-[#000E89]">{sanctioned}</td>
                    <td className="py-3 px-4 text-center text-forest">{working}</td>
                    <td className="py-3 px-4 text-center text-rust">{vacant}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        {/* Staff (PSI, ASI, CHC, CPC…): sanctioned strength against staff on record */}
        {staff && staff.designations.length > 0 && (
          <section className="bg-[#FFFDF7] border border-rule rounded-xl shadow-soft overflow-hidden">
            <div className="px-5 py-3.5 border-b border-rule/60 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-[16px] font-serif font-semibold text-ink-text">Staff Strength</h3>
                <p className="text-[12px] text-ink-text-soft">
                  ಸಿಬ್ಬಂದಿ ಬಲ · {staff.totals.working} working of {staff.totals.sanctioned} sanctioned
                  {staff.totals.vacant ? ` · ${staff.totals.vacant} vacant` : ''} · click a tile to open those staff
                </p>
              </div>
              <Link to="/staff/strength" className="text-[12.5px] font-semibold text-maroon hover:underline inline-flex items-center gap-1">
                District-wise strength <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {staff.totals.sanctioned === 0 && (
              <p className="px-5 pt-3 text-[12.5px] text-amber-800">
                Sanctioned strength is not set yet{role === 'admin' ? ' — set it in Staff Strength.' : '; the administrator sets it.'}
              </p>
            )}
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {staff.designations.map(d => (
                <StaffTile
                  key={d.id}
                  label={d.short}
                  name={d.name}
                  cell={staff.byDesignation[d.id]}
                  to={staffListLink({ districtId: canPick ? districtId : '', designation: d.name })}
                />
              ))}
            </div>
          </section>
        )}
        </>
      )}
    </div>
  );
}
