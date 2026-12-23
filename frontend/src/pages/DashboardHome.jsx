import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, myDistrictNames } from '../lib/userDistricts';
import { Shield, RotateCw, Filter, AlertCircle, MapPin, FileSpreadsheet, Loader2 } from 'lucide-react';
import { exportPetitionsDepartmentWise } from '../lib/exports';
import { useToast } from '../components/ui/ToastProvider';
import StatCards from '../components/dashboard/StatCards';
import DistrictWiseReport from '../components/dashboard/DistrictWiseReport';
import AnalyticsCharts from '../components/dashboard/AnalyticsCharts';
import StatutoryAgingWatchlist from '../components/dashboard/StatutoryAgingWatchlist';
import {
  normalizeDistrictName, orderDistrictNames, classifyPetition, summarizeProposals, PE_STATUS_COLUMNS
} from '../lib/petitionStats';

export default function DashboardHome() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  const isGlobalUser = role === 'admin' || isHeadOffice;
  const userDistrict = localStorage.getItem('districtName');

  // Interactive filters
  // One district → fixed to it; several → all of them by default, or pick one
  const pinned = isSingleDistrictUser() && !!userDistrict;
  const [selectedDistrict, setSelectedDistrict] = useState(pinned ? userDistrict : 'ALL');
  const [currentTime, setCurrentTime] = useState(new Date());
  const [exportingDept, setExportingDept] = useState(false);
  const { showError, showSuccess } = useToast();

  // Petitions for the cards and the district-wise report: the same data and rules as Reports
  const [petitions, setPetitions] = useState([]);
  const [dbDistricts, setDbDistricts] = useState([]);
  const [petLoading, setPetLoading] = useState(true);
  const [petError, setPetError] = useState(null);

  const fetchPetitions = useCallback(async () => {
    setPetError(null);
    try {
      const [petRes, distRes] = await Promise.all([apiFetch('/petitions?all=true'), apiFetch('/districts')]);
      if (!petRes.ok) throw new Error(`Failed to load petitions: ${petRes.status}`);
      const petJson = await petRes.json();
      const distJson = distRes.ok ? await distRes.json() : [];
      setPetitions(Array.isArray(petJson) ? petJson : (petJson.data || []));
      setDbDistricts(Array.isArray(distJson) ? distJson : []);
    } catch (err) {
      console.error('Petitions load failure:', err);
      setPetError('Could not load the petitions for the counts. Please refresh.');
    } finally {
      setPetLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPetitions();
  }, [fetchPetitions]);

  const allRecords = useMemo(() => {
    const today = new Date();
    return petitions.map(p => classifyPetition(p, today));
  }, [petitions]);

  const scopedRecords = useMemo(() => {
    if (!selectedDistrict || selectedDistrict === 'ALL') return allRecords;
    const target = normalizeDistrictName(selectedDistrict);
    return allRecords.filter(r => r.district === target);
  }, [allRecords, selectedDistrict]);

  // Rows of the district-wise report, in the Reports page order
  const districtOrder = useMemo(() => {
    if (selectedDistrict && selectedDistrict !== 'ALL') return [normalizeDistrictName(selectedDistrict)];
    return isGlobalUser ? orderDistrictNames(dbDistricts) : orderDistrictNames(null, myDistrictNames());
  }, [selectedDistrict, isGlobalUser, dbDistricts]);

  const summary = useMemo(() => summarizeProposals(scopedRecords), [scopedRecords]);
  const peChartData = useMemo(() => PE_STATUS_COLUMNS.map(name => ({ name, value: summary.pe[name] })), [summary]);

  const scopeLabel = selectedDistrict && selectedDistrict !== 'ALL'
    ? `${selectedDistrict} District`
    : (isGlobalUser ? 'All Districts (State-wide)' : 'All My Districts');

  // Clock update
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const fetchAnalytics = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (selectedDistrict && selectedDistrict !== 'ALL') {
        params.append('district', selectedDistrict);
      }

      const queryStr = params.toString() ? `?${params.toString()}` : '';
      const res = await apiFetch(`/dashboard/analytics${queryStr}`);
      
      if (!res.ok) {
        throw new Error(`Failed to load analytics: ${res.status}`);
      }

      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error('Analytics load failure:', err);
      setError('Could not retrieve dashboard intelligence. Please try again.');
    } finally {
      setLoading(false);
      if (isManualRefresh) {
        setTimeout(() => setRefreshing(false), 400);
      }
    }
  }, [selectedDistrict]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const handleDepartmentExport = async () => {
    setExportingDept(true);
    try {
      const { petitions } = await exportPetitionsDepartmentWise({
        district: selectedDistrict && selectedDistrict !== 'ALL' ? selectedDistrict : ''
      });
      showSuccess(`Department-wise Excel downloaded (${petitions} petitions).`);
    } catch (err) {
      console.error('Department-wise export failed:', err);
      showError('Failed to export department-wise Excel.');
    } finally {
      setExportingDept(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Executive Portal Header Banner */}
      <div className="bg-[#FFFDF7] border border-rule/70 rounded-xl p-5 shadow-soft">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          
          {/* Title & Organization Info */}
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
                  Sec. 17-A Vigilance Wing
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-serif font-bold text-ink-text mt-1 leading-tight">
                Enforcement Dashboard
              </h1>
            </div>
          </div>

          {/* Clock & action buttons */}
          <div className="flex flex-wrap items-center gap-2.5 pt-2 lg:pt-0 border-t lg:border-t-0 border-rule/30">
            <div className="hidden sm:flex flex-col text-right px-2 border-l border-rule/40">
              <span className="text-[10px] text-ink-text-faint font-mono uppercase tracking-wider">Live Time</span>
              <span className="text-xs font-mono font-semibold text-ink-text">
                {currentTime.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • {currentTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>

            <button
              onClick={() => { fetchAnalytics(true); fetchPetitions(); }}
              disabled={refreshing}
              title="Refresh intelligence feed"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-rule/80 text-ink-text hover:bg-parchment-2 hover:border-rule transition-all shadow-xs disabled:opacity-50"
            >
              <RotateCw className={`w-3.5 h-3.5 text-brass ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </button>

            <button
              onClick={handleDepartmentExport}
              disabled={exportingDept}
              title="Download all petitions grouped department-wise (follows the district filter)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1F7A45] border border-[#1F7A45] text-white hover:bg-[#186438] transition-all shadow-xs disabled:opacity-60"
            >
              {exportingDept
                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : <FileSpreadsheet className="w-3.5 h-3.5" />}
              <span>{exportingDept ? 'Preparing...' : 'Department-wise Excel'}</span>
            </button>

          </div>
        </div>

        {/* District filter */}
        <div className="mt-4 pt-3.5 border-t border-rule/40 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-parchment-2/30 -mx-5 -mb-5 p-4 rounded-b-xl">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-text mr-1">
              <Filter className="w-3.5 h-3.5 text-brass" />
              <span>Jurisdiction:</span>
            </div>

            {/* District dropdown */}
            {pinned ? (
              <span className="font-mono text-xs font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-3 py-1.5 rounded-lg shadow-2xs inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-brass" />
                {userDistrict} District Jurisdiction
              </span>
            ) : (
              <select
                value={selectedDistrict}
                onChange={(e) => setSelectedDistrict(e.target.value)}
                className="text-xs bg-white border border-rule/80 rounded-lg px-2.5 py-1.5 text-ink-text font-medium focus:ring-1 focus:ring-brass focus:outline-none shadow-xs min-w-[190px]"
              >
                <option value="ALL">{isGlobalUser ? 'All Districts (State-wide)' : 'All My Districts'}</option>
                {(isGlobalUser ? (data?.districts || []) : myDistrictNames()).map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
            )}

            {!pinned && selectedDistrict !== 'ALL' && (
              <button
                onClick={() => setSelectedDistrict('ALL')}
                className="text-[11px] text-maroon hover:underline font-semibold ml-1"
              >
                {isGlobalUser ? 'Reset to State-wide' : 'Show all my districts'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 bg-[#FFFDF7] border border-rule/60 rounded-xl shadow-soft">
          <div className="seal animate-pulse mb-4">
            <Shield className="w-8 h-8 text-ink" />
          </div>
          <h3 className="font-serif font-bold text-ink-text text-base">
            Loading Vigilance Intelligence...
          </h3>
          <p className="text-xs text-ink-text-soft mt-1">
            Aggregating Section 17-A proposals, CA sanction statuses, and district metrics.
          </p>
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center text-rose-800">
          <AlertCircle className="w-8 h-8 mx-auto mb-2 text-rose-600" />
          <h3 className="font-serif font-bold text-base">{error}</h3>
          <button
            onClick={() => fetchAnalytics()}
            className="mt-3 px-4 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 transition-colors"
          >
            Retry Loading
          </button>
        </div>
      ) : (
        <>
          {petError && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-sm text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600" />
              <span>{petError}</span>
            </div>
          )}

          {/* Section 1: Counts — same as the Reports page (Unit Proposals) */}
          <section>
            <StatCards summary={summary} loading={petLoading} />
          </section>

          {/* Section 2: District-wise report (From / To, report dropdown, petition-wise Excel) */}
          <section>
            <DistrictWiseReport
              records={scopedRecords}
              districtOrder={districtOrder}
              scopeLabel={scopeLabel}
              loading={petLoading}
            />
          </section>

          {/* Section 3: Charts */}
          <section>
            <AnalyticsCharts
              districtBreakdown={data?.districtBreakdown || []}
              monthlyTrends={data?.monthlyTrends || []}
              permissionChartData={data?.permissionChartData || []}
              peChartData={peChartData}
              topDepartments={data?.topDepartments || []}
              onSelectDistrict={setSelectedDistrict}
            />
          </section>

          {/* Section 4: Statutory CA Sanction Watchlist */}
          <section>
            <StatutoryAgingWatchlist watchlist={data?.statutoryAgingWatchlist || []} />
          </section>
        </>
      )}
    </div>
  );
}
