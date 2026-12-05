import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Plus, ShieldOff, Eye, Pencil, Trash2, Download, RotateCcw, MapPin, AlertTriangle, UserCheck, UserX, FileClock, ArrowRightLeft, ArrowLeft, ChevronRight } from 'lucide-react';
import { exportOfficersToExcel } from '../lib/exports';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Modal from '../components/ui/Modal';
import SearchableSelect from '../components/ui/SearchableSelect';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import { OFFICER_RANK_OPTIONS, getOfficerRank } from '../lib/officerAnalytics';
import { canWriteStaff, fetchStaffStrength } from '../lib/staff';
import { isSingleDistrictUser, canUseDistrictId, visibleDistricts } from '../lib/userDistricts';
import OfficerLifecycleModal from '../components/officers/OfficerLifecycleModal';
import OfficerLifecycleRequestsModal from '../components/officers/OfficerLifecycleRequestsModal';

const PAGE_SIZE = 10;

const formatDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const summarizePlaces = (places) => {
  if (!places || places.length === 0) return '—';
  return places.slice(0, 2).map(p => {
    const parts = [p.designation, p.policeStation, p.district].filter(Boolean);
    const label = parts.length > 0 ? parts.join(', ') : (p.place || '—');
    const fromStr = p.fromDate ? formatDate(p.fromDate) : p.fromYear;
    const toStr = p.toDate ? formatDate(p.toDate) : p.toYear;
    const duration = fromStr || toStr ? ` (${fromStr || ''}${toStr ? '–' + toStr : ''})` : '';
    return `${label}${duration}`;
  }).join('; ') + (places.length > 2 ? `; +${places.length - 2} more` : '');
};

const isVacantPost = (o) => {
  const name = (o.name || '').trim().toLowerCase();
  return (o.workingStatus || 'Working') === 'Vacant' || !name || name.startsWith('vacant');
};

// "Civil Head Constable (CHC)" → "CHC"
const shortOf = (name) => /\(([^)]+)\)\s*$/.exec(name || '')?.[1]?.trim() || name;

// Where a record sits in the district hierarchy: officers by the rank read from the post name
// (SP, DySP, PI…), staff by their designation from Masters (PSI, ASI, CHC, CPC…)
const groupOf = (o) => {
  const rank = getOfficerRank(o.designation);
  if (o.isStaff) {
    return { key: `staff:${o.designation}`, label: o.designation, short: shortOf(o.designation), weight: rank.weight, staff: true };
  }
  return {
    key: `rank:${rank.key}`,
    label: rank.key === 'OTHER' ? rank.label : `${rank.label} (${rank.short})`,
    short: rank.short,
    weight: rank.weight,
    staff: false
  };
};

export default function OfficersList() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [officers, setOfficers] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const currentUserId = localStorage.getItem('userId');
  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  const userDistrictId = localStorage.getItem('districtId') || '';
  const userDistrictName = localStorage.getItem('districtName') || '';
  const isGlobalUser = role === 'admin' || isHeadOffice;
  // One district → fixed to it; several (e.g. an SP covering a neighbouring district) → pick among them
  const pinned = isSingleDistrictUser();
  const canAddStaff = canWriteStaff();

  const [search, setSearch] = useState(searchParams.get('search') || '');
  // Dashboard / report drilldowns land here with ?districtId=, ?designation= and ?rank= pre-applied
  const [districtId, setDistrictId] = useState(() => {
    if (pinned) return userDistrictId;
    const asked = searchParams.get('districtId') || '';
    return asked && canUseDistrictId(asked) ? asked : '';
  });
  const [designation, setDesignation] = useState(searchParams.get('designation') || '');
  const [rank, setRank] = useState(searchParams.get('rank') || '');
  const [postStatus, setPostStatus] = useState(searchParams.get('postStatus') || '');

  const [districts, setDistricts] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [strength, setStrength] = useState(null);
  const [strengthTick, setStrengthTick] = useState(0);

  // One district open: its officers and staff on one page in order of rank.
  // All districts: a paged list, district by district.
  const districtView = !!districtId;
  const narrowed = !!(search || designation || rank || postStatus);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Status Change Modal State (Working <-> Vacant with confirmation & validation)
  const [statusModal, setStatusModal] = useState(null); // { type: 'BLOCKED_VACANT' | 'CONFIRM_VACANT' | 'CONFIRM_WORKING', officer }
  const [statusOfficerName, setStatusOfficerName] = useState('');
  const [statusError, setStatusError] = useState('');
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  // Lifecycle Modals State
  const [lifecycleOfficer, setLifecycleOfficer] = useState(null);
  const [requestsModalOpen, setRequestsModalOpen] = useState(false);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const { showError, showSuccess } = useToast();

  const handleInitiateStatusChange = (officer) => {
    if (role !== 'admin') return;
    const currentStatus = officer.workingStatus || 'Working';
    const officerName = (officer.name || '').trim();

    if (currentStatus === 'Working') {
      // Trying to switch to Vacant
      // User rule: "officer name idhre adhu vacant agbardhu error barbeku officer name empty idhre mathra vacant agbeku"
      if (officerName !== '' && officerName.toLowerCase() !== 'vacant') {
        setStatusModal({
          type: 'BLOCKED_VACANT',
          officer
        });
        return;
      }
      // Officer name is empty -> allowed to mark as Vacant with confirmation
      setStatusModal({
        type: 'CONFIRM_VACANT',
        officer
      });
    } else {
      // Current is Vacant -> prompt for confirmation and officer name to mark as Working
      setStatusOfficerName('');
      setStatusError('');
      setStatusModal({
        type: 'CONFIRM_WORKING',
        officer
      });
    }
  };

  const handleConfirmVacant = async () => {
    if (!statusModal || !statusModal.officer) return;
    setStatusSubmitting(true);
    const { officer } = statusModal;
    try {
      const res = await apiFetch(`/officers/${officer.id}/working-status`, {
        method: 'PATCH',
        body: JSON.stringify({ workingStatus: 'Vacant', name: '' })
      });
      if (res.ok) {
        setOfficers(prev => prev.map(o => o.id === officer.id ? { ...o, workingStatus: 'Vacant', name: '' } : o));
        showSuccess?.(`Status successfully changed to Vacant.`);
        setStatusModal(null);
      } else {
        const err = await res.json().catch(() => ({}));
        showError(err.error || 'Failed to update working status.');
      }
    } catch (err) {
      console.error('Update status error', err);
      showError('Error updating status.');
    } finally {
      setStatusSubmitting(false);
    }
  };

  const handleConfirmWorking = async (e) => {
    if (e) e.preventDefault();
    if (!statusModal || !statusModal.officer) return;
    const trimmed = (statusOfficerName || '').trim();
    if (!trimmed || trimmed.toLowerCase() === 'vacant') {
      setStatusError('Officer name is required to mark this post as Working.');
      return;
    }

    setStatusSubmitting(true);
    const { officer } = statusModal;
    try {
      const res = await apiFetch(`/officers/${officer.id}/working-status`, {
        method: 'PATCH',
        body: JSON.stringify({ workingStatus: 'Working', name: trimmed })
      });
      if (res.ok) {
        setOfficers(prev => prev.map(o => o.id === officer.id ? { ...o, workingStatus: 'Working', name: trimmed } : o));
        showSuccess?.(`Status changed to Working with officer "${trimmed}".`);
        setStatusModal(null);
      } else {
        const err = await res.json().catch(() => ({}));
        setStatusError(err.error || 'Failed to update working status.');
      }
    } catch (err) {
      console.error('Update status error', err);
      setStatusError('Error updating status.');
    } finally {
      setStatusSubmitting(false);
    }
  };

  useEffect(() => {
    apiFetch('/districts')
      .then(res => res.ok ? res.json() : [])
      .then(data => setDistricts(data.filter(d => d.isActive)))
      .catch(err => console.error('Failed to load districts', err));
    // Officer designations on record plus the staff designations from Masters, in order of rank
    apiFetch('/officers/meta/designations?type=all')
      .then(res => res.ok ? res.json() : [])
      .then(setDesignations)
      .catch(err => console.error('Failed to load designations', err));
  }, []);

  // Filters live in the URL, so Back from a profile returns to the same district and filters
  useEffect(() => {
    const next = new URLSearchParams();
    if (search) next.set('search', search);
    if (!pinned && districtId) next.set('districtId', districtId);
    if (designation) next.set('designation', designation);
    if (rank) next.set('rank', rank);
    if (postStatus) next.set('postStatus', postStatus);
    if (next.toString() !== new URLSearchParams(window.location.search).toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [search, districtId, designation, rank, postStatus, pinned, setSearchParams]);

  const fetchOfficers = useCallback(() => {
    setLoading(true);
    // type=all: officers and staff together, district by district in order of rank
    const params = new URLSearchParams({ type: 'all' });
    if (districtView) {
      params.set('all', 'true');
    } else {
      params.set('page', String(page));
      params.set('pageSize', String(PAGE_SIZE));
    }
    if (search) params.set('search', search);
    if (districtId) params.set('districtId', districtId);
    if (designation) params.set('designation', designation);
    if (rank) params.set('rank', rank);
    if (postStatus) params.set('postStatus', postStatus);

    apiFetch(`/officers?${params.toString()}`)
      .then(res => res.ok ? res.json() : Promise.reject())
      .then(data => {
        setOfficers(data.data);
        setTotal(data.total);
        setTotalPages(data.totalPages);
      })
      .catch(err => console.error('Failed to load officers', err))
      .finally(() => setLoading(false));
  }, [districtView, page, search, districtId, designation, rank, postStatus]);

  // Show Loading as soon as a filter changes, so rows of the previous district or page are
  // never shown under the new heading while the debounced request is on its way
  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(fetchOfficers, 250);
    return () => clearTimeout(timer);
  }, [fetchOfficers]);

  useEffect(() => { setPage(1); }, [search, districtId, designation, rank, postStatus]);

  // The open district's staff strength: sanctioned, working and vacant per staff designation
  useEffect(() => {
    if (!districtId) {
      setStrength(null);
      return undefined;
    }
    let alive = true;
    fetchStaffStrength(districtId)
      .then(data => { if (alive) setStrength(data); })
      .catch(() => { if (alive) setStrength(null); });
    return () => { alive = false; };
  }, [districtId, strengthTick]);

  const fetchPendingCount = useCallback(() => {
    apiFetch('/officers/lifecycle/pending-count')
      .then(res => res.json())
      .then(data => setPendingRequestsCount(data.count || 0))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchPendingCount();
  }, [fetchPendingCount]);

  const refreshAll = () => {
    fetchOfficers();
    fetchPendingCount();
    setStrengthTick(t => t + 1);
  };

  // The open district grouped by rank: SP → DySP → PI → PSI → ASI → CHC → CPC
  const hierarchy = useMemo(() => {
    if (!districtView) return [];
    const groups = new Map();
    officers.forEach(o => {
      const g = groupOf(o);
      if (!groups.has(g.key)) groups.set(g.key, { ...g, rows: [] });
      groups.get(g.key).rows.push(o);
    });
    // Staff groups carry the sanctioned strength. A sanctioned designation with nobody on record
    // still gets its heading, so its vacancies show (not while other filters narrow the list).
    (strength?.designations || []).forEach((d, i) => {
      const key = `staff:${d.name}`;
      const cell = strength.byDesignation?.[d.id];
      if (groups.has(key)) {
        Object.assign(groups.get(key), { cell, order: i, short: d.short });
      } else if (!narrowed && cell?.sanctioned > 0) {
        groups.set(key, { key, label: d.name, short: d.short, weight: getOfficerRank(d.name).weight, staff: true, rows: [], cell, order: i });
      }
    });
    return [...groups.values()].sort((a, b) =>
      a.weight - b.weight ||
      Number(a.staff) - Number(b.staff) ||
      (a.order ?? 1e6) - (b.order ?? 1e6) ||
      a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  }, [districtView, officers, strength, narrowed]);

  const resetFilters = () => {
    setSearch('');
    setDistrictId(pinned ? userDistrictId : '');
    setDesignation('');
    setRank('');
    setPostStatus('');
  };

  const handleExport = async () => {
    try {
      await exportOfficersToExcel({ type: 'all', search, districtId, designation, rank, postStatus });
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export officers to Excel.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/officers/${deleteTarget.id}`, { method: 'DELETE' });
      if (res.ok) {
        setDeleteTarget(null);
        refreshAll();
      } else {
        const data = await res.json().catch(() => ({}));
        showError(data.error || 'Failed to delete the record.');
      }
    } catch (err) {
      console.error('Delete officer error', err);
      showError('Error deleting the record.');
    } finally {
      setDeleting(false);
    }
  };

  // Officers are added by the administrator; staff by anyone who may edit records
  const addStaffPath = (forDesignation = '') => {
    const qs = new URLSearchParams();
    if (!pinned && districtId) qs.set('districtId', districtId);
    if (forDesignation) qs.set('designation', forDesignation);
    return `/officers/new-staff${qs.toString() ? `?${qs}` : ''}`;
  };
  const canTouch = (o) =>
    (!o.isStaff || canAddStaff) &&
    (role === 'admin' || isHeadOffice || canUseDistrictId(o.districtId) || o.createdById === currentUserId);
  const canDelete = (o) => (o.isStaff
    ? role === 'admin' || isHeadOffice || (canAddStaff && canUseDistrictId(o.districtId))
    : role === 'admin');

  const districtOptions = visibleDistricts(districts);
  const districtName = pinned
    ? userDistrictName
    : (districtOptions.find(d => d.id === districtId)?.name || '');
  const staffCount = officers.filter(o => o.isStaff).length;
  const officerCount = officers.length - staffCount;
  const colCount = districtView ? 9 : 10;

  const scrollToGroup = (i) => {
    document.getElementById(`rank-group-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const renderStatus = (o) => {
    const working = (o.workingStatus || 'Working') === 'Working';
    // Staff are recorded person by person and are always Working; only officer posts toggle
    if (role === 'admin' && !o.isStaff) {
      return (
        <button
          type="button"
          onClick={() => handleInitiateStatusChange(o)}
          disabled={statusSubmitting}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-bold border tracking-wide transition-all duration-200 cursor-pointer shadow-xs hover:scale-105 active:scale-95 ${
            working
              ? 'bg-[#EBF7EE] text-[#1E6935] border-[#BBE5C6] hover:bg-[#DDF3E3]'
              : 'bg-[#FEF6E7] text-[#9A6700] border-[#F2C94C] hover:bg-[#FDECC8]'
          }`}
          title={`Admin: Click to change status (${working ? 'Mark as Vacant' : 'Mark as Working'})`}
        >
          <span className={`w-2 h-2 rounded-full ${working ? 'bg-[#1E6935]' : 'bg-[#E68A00]'}`} />
          <span>{o.workingStatus || 'Working'}</span>
          <span className="text-[10px] text-ink-text-faint ml-0.5">⇄</span>
        </button>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold border tracking-wide select-none ${
          working ? 'bg-[#EBF7EE] text-[#1E6935] border-[#BBE5C6]' : 'bg-[#FEF6E7] text-[#9A6700] border-[#F2C94C]'
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${working ? 'bg-[#1E6935]' : 'bg-[#E68A00]'}`} />
        {o.workingStatus || 'Working'}
      </span>
    );
  };

  const renderRow = (o, sl) => (
    <tr key={o.id} onClick={() => navigate(`/officers/${o.id}`)}>
      <td className="font-mono font-bold text-ink-text">{sl}</td>
      {!districtView && (
        <td onClick={e => e.stopPropagation()}>
          <button
            type="button"
            className="font-bold text-ink-text hover:text-[#000E89] hover:underline text-left"
            title={`Open ${o.district?.name}: its officers and staff in order of rank`}
            onClick={() => setDistrictId(o.districtId)}
          >
            {o.district?.name}
          </button>
        </td>
      )}
      <td className="font-bold text-maroon text-[13.5px]">
        <div>
          {o.name && o.name.trim() && o.name.trim().toLowerCase() !== 'vacant' ? (
            o.name
          ) : (
            <span className="text-ink-text-faint font-normal italic text-[12.5px]">—</span>
          )}
        </div>
        {o.kgidNumber && <div className="text-[11px] font-mono text-ink-text-soft font-semibold">KGID: {o.kgidNumber}</div>}
      </td>
      <td>
        <span
          className={`inline-flex items-center px-2.5 py-1 rounded text-[11px] font-bold tracking-wide uppercase border font-mono shadow-2xs ${
            o.isStaff ? 'bg-[#ECF6EF] text-[#17683F] border-[#C3E0CC]' : 'bg-[#E8EEF9] text-[#000E89] border-[#CBD8EF]'
          }`}
        >
          {o.designation}
        </span>
      </td>
      <td onClick={e => e.stopPropagation()}>{renderStatus(o)}</td>
      <td className="max-w-[260px]"><span className="text-[12px] text-ink-text font-medium">{summarizePlaces(o.previousPlaces)}</span></td>
      <td className="font-semibold text-ink-text whitespace-nowrap">{formatDate(o.reportingDate)}</td>
      <td className="max-w-[220px]"><span className="text-[12px] text-ink-text-soft truncate block">{o.presentAddress}</span></td>
      <td className="font-mono text-xs font-bold text-ink-text">
        <div>{o.mobile || '—'}</div>
        {o.personalMobile && <div className="text-[11px] text-ink-text-soft font-normal">Personal: {o.personalMobile}</div>}
      </td>
      <td onClick={e => e.stopPropagation()}>
        <div className="flex gap-1">
          <button type="button" className="icon-btn" title="View" onClick={() => navigate(`/officers/${o.id}`)}>
            <Eye className="w-4 h-4" />
          </button>
          {canTouch(o) && (
            <button type="button" className="icon-btn hover:!text-maroon" title="Edit" onClick={() => navigate(`/officers/${o.id}/edit`)}>
              <Pencil className="w-4 h-4" />
            </button>
          )}
          {canTouch(o) && !isVacantPost(o) && (
            <button
              type="button"
              className="icon-btn hover:!text-[#000E89]"
              title="Internal Transfer / Retire / Relieve"
              onClick={() => setLifecycleOfficer(o)}
            >
              <ArrowRightLeft className="w-4 h-4 text-brass" />
            </button>
          )}
          {canDelete(o) && (
            <button type="button" className="icon-btn hover:!bg-brick-bg hover:!text-brick" title="Delete" onClick={() => setDeleteTarget(o)}>
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );

  // Heading row for one rank: how many are in position, and for staff the sanctioned strength
  const renderGroupHeading = (g, i) => {
    const vacantPosts = g.staff ? 0 : g.rows.filter(isVacantPost).length;
    const cell = g.cell;
    let detail;
    if (!g.staff) {
      detail = `${g.rows.length - vacantPosts} in position of ${g.rows.length} post${g.rows.length === 1 ? '' : 's'}`;
    } else if (cell && cell.sanctioned > 0) {
      detail = `${cell.working} working of ${cell.sanctioned} sanctioned`;
    } else if (cell) {
      detail = `${cell.working} working · sanctioned strength not set`;
    } else {
      detail = `${g.rows.length} on record`;
    }
    return (
      <tr key={`group-${g.key}`} id={`rank-group-${i}`} className="rank-row">
        <td colSpan={colCount}>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-serif font-bold text-[14.5px] text-ink-text">{g.label}</span>
            <span className="text-[12px] text-ink-text-soft">{detail}</span>
            {vacantPosts > 0 && <span className="stamp stamp-warning">{vacantPosts} vacant</span>}
            {cell?.vacant > 0 && <span className="stamp stamp-warning">{cell.vacant} vacant</span>}
            {cell?.excess > 0 && <span className="stamp stamp-info">+{cell.excess} over sanctioned</span>}
            {cell && cell.sanctioned > 0 && cell.vacant === 0 && cell.excess === 0 && <span className="stamp stamp-success">Full</span>}
          </div>
        </td>
      </tr>
    );
  };

  const renderHierarchy = () => {
    let sl = 0;
    return hierarchy.flatMap((g, i) => [
      renderGroupHeading(g, i),
      ...(g.rows.length === 0
        ? [(
          <tr key={`empty-${g.key}`} className="rank-empty-row">
            <td colSpan={colCount}>
              <span className="text-[12.5px] italic text-ink-text-soft">No {g.short || g.label} on record — all {g.cell?.sanctioned} sanctioned posts are vacant.</span>
              {canAddStaff && (
                <button type="button" className="ml-3 text-[12.5px] font-semibold text-maroon hover:underline" onClick={() => navigate(addStaffPath(g.label))}>
                  Add {g.short || 'staff'}
                </button>
              )}
            </td>
          </tr>
        )]
        : g.rows.map(o => renderRow(o, ++sl)))
    ]);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          {districtView && !pinned && (
            <button
              type="button"
              onClick={() => setDistrictId('')}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-text-soft hover:text-ink-text mb-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> All districts
            </button>
          )}
          <h2 className="text-[21px] font-serif font-semibold text-ink-text">
            {districtView ? `All Officers — ${districtName || 'District'}` : 'Officers — All Officers'}
          </h2>
          <p className="text-[13.5px] text-ink-text-soft mt-1">
            {districtView
              ? `${officerCount} officer${officerCount === 1 ? '' : 's'} · ${staffCount} staff${narrowed ? ' match the filters' : ''} — in order of rank: SP → DySP → PI → PSI → ASI → CHC → CPC.`
              : `${total} on record (officers and staff). Click a district to see its officers and staff in order of rank.`}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            className="btn btn-secondary relative"
            onClick={() => setRequestsModalOpen(true)}
          >
            <FileClock className="w-[15px] h-[15px] text-brass" />
            <span>Lifecycle Requests</span>
            {pendingRequestsCount > 0 && (
              <span className="bg-amber-600 text-white text-[10.5px] font-bold px-1.5 py-0.2 rounded-full shadow-2xs">
                {pendingRequestsCount}
              </span>
            )}
          </button>
          <button type="button" className="btn btn-excel" onClick={handleExport}>
            <Download className="w-[15px] h-[15px]" />
            Export
          </button>
        </div>
      </div>

      <section className="flex flex-col md:flex-row md:flex-wrap gap-3 mb-[22px] items-stretch md:items-center">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-text-faint pointer-events-none" />
          <input
            type="text"
            className="app-input pl-[38px]"
            placeholder="Search by name, district, designation, mobile, KGID, native district…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {pinned && userDistrictName ? (
          <span className="font-mono text-xs font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-3 py-2 rounded-lg shadow-2xs inline-flex items-center gap-1.5 flex-shrink-0">
            <MapPin className="w-3.5 h-3.5 text-brass" />
            {userDistrictName}
          </span>
        ) : (
          <SearchableSelect
            className="w-auto min-w-[170px]"
            value={districtId}
            onChange={setDistrictId}
            options={[{ value: '', label: isGlobalUser ? 'All Districts' : 'All My Districts' }, ...districtOptions.map(d => ({ value: d.id, label: d.name }))]}
            label="Filter by District"
          />
        )}
        <SearchableSelect
          className="w-auto min-w-[150px]"
          value={rank}
          onChange={setRank}
          options={[{ value: '', label: 'All Ranks' }, ...OFFICER_RANK_OPTIONS]}
          label="Filter by Rank"
        />
        <SearchableSelect
          className="w-auto min-w-[140px]"
          value={postStatus}
          onChange={setPostStatus}
          options={[
            { value: '', label: 'All Posts' },
            { value: 'filled', label: 'In Position' },
            { value: 'vacant', label: 'Vacant Posts' }
          ]}
          label="Filter by Post Status"
        />
        <SearchableSelect
          className="w-auto min-w-[170px]"
          value={designation}
          onChange={setDesignation}
          options={[{ value: '', label: 'All Designations' }, ...designations.map(d => ({ value: d, label: d }))]}
          label="Filter by Designation"
        />
        <button type="button" className="btn btn-secondary" onClick={resetFilters} title="Reset filters">
          <RotateCcw className="w-[15px] h-[15px]" />
          Reset
        </button>
        {(canAddStaff || role === 'admin') && (
          <div className="flex items-center gap-2.5 md:ml-auto">
            {canAddStaff && (
              <button type="button" className="btn btn-secondary" onClick={() => navigate(addStaffPath())}>
                <Plus className="w-[18px] h-[18px]" strokeWidth={2.3} />
                Add Staff
              </button>
            )}
            {role === 'admin' && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/officers/new')}>
                <Plus className="w-[18px] h-[18px]" strokeWidth={2.3} />
                Add Officer
              </button>
            )}
          </div>
        )}
      </section>

      {/* Hierarchy at a glance for the open district; click a rank to jump to it */}
      {districtView && !loading && hierarchy.length > 0 && (
        <nav className="mb-4 bg-[#FFFDF7] border border-rule rounded-xl shadow-soft px-4 py-3 flex items-center gap-1.5 flex-wrap" aria-label="Ranks in this district">
          {hierarchy.map((g, i) => {
            const vacant = g.staff ? (g.cell?.vacant || 0) : g.rows.filter(isVacantPost).length;
            let count;
            if (!g.staff) count = `${g.rows.length - vacant}/${g.rows.length}`;
            else if (g.cell?.sanctioned > 0) count = `${g.cell.working}/${g.cell.sanctioned}`;
            else count = String(g.cell?.working ?? g.rows.length);
            return (
              <React.Fragment key={g.key}>
                {i > 0 && <ChevronRight className="w-3.5 h-3.5 text-ink-text-faint" />}
                <button
                  type="button"
                  onClick={() => scrollToGroup(i)}
                  title={`${g.label} — click to jump`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[12.5px] transition-colors hover:border-[#000E89]/50 ${
                    vacant > 0 ? 'border-[#F2C94C] bg-[#FFF9EC]' : 'border-rule bg-white'
                  }`}
                >
                  <span className="font-bold text-ink-text">{g.short}</span>
                  <span className="font-mono tabular-nums text-ink-text-soft">{count}</span>
                  {vacant > 0 && <span className="text-[11px] font-semibold text-[#9A6700]">−{vacant}</span>}
                </button>
              </React.Fragment>
            );
          })}
          <span className="ml-auto text-[11.5px] text-ink-text-soft">
            in position / sanctioned posts · <span className="text-[#9A6700] font-semibold">−n</span> vacant
          </span>
        </nav>
      )}

      {loading ? (
        <div className="flex justify-center items-center py-20 text-ink-text-soft">Loading...</div>
      ) : officers.length === 0 && hierarchy.length === 0 ? (
        <div className="flex flex-col items-center text-center py-20 px-5">
          <ShieldOff className="w-[52px] h-[52px] text-ink-text-faint mb-[18px]" strokeWidth={1.5} />
          <h3 className="text-[19px] text-ink-text mb-2 font-serif">No officers or staff found</h3>
          <p className="text-[13.5px] text-ink-text-soft mb-6 max-w-[340px]">
            {narrowed || districtView ? 'No officers or staff match these filters.' : 'Add the first officer to begin the roster.'}
          </p>
          <div className="flex items-center gap-2.5">
            {canAddStaff && (
              <button type="button" className="btn btn-secondary" onClick={() => navigate(addStaffPath())}>
                <Plus className="w-[18px] h-[18px]" strokeWidth={2.3} />
                Add Staff
              </button>
            )}
            {role === 'admin' && (
              <button type="button" className="btn btn-primary" onClick={() => navigate('/officers/new')}>
                <Plus className="w-[18px] h-[18px]" strokeWidth={2.3} />
                Add Officer
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <section className="bg-[#FFFDF7] border border-rule rounded-m overflow-hidden shadow-soft">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Sl No</th>
                    {!districtView && <th>District</th>}
                    <th>Name</th>
                    <th>Designation</th>
                    <th>Status</th>
                    <th>Previous Working Places</th>
                    <th>Reporting Date</th>
                    <th>Present Address</th>
                    <th>Govt (CUG) Mobile</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {districtView
                    ? renderHierarchy()
                    : officers.map((o, idx) => renderRow(o, (page - 1) * PAGE_SIZE + idx + 1))}
                </tbody>
              </table>
            </div>
          </section>

          {!districtView && (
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
          )}
        </>
      )}

      {/* Confirmation & Validation Dialog for Status Toggle */}
      {statusModal && (
        <Modal
          open={!!statusModal}
          onClose={statusSubmitting ? undefined : () => setStatusModal(null)}
          overlayClassName="bg-black/60 backdrop-blur-[6px]"
        >
          <div className="relative w-full max-w-[440px] overflow-hidden rounded-2xl shadow-[0_32px_64px_rgba(0,0,0,0.55)] border border-white/10">
            {/* Accent top bar */}
            <div
              className={`absolute top-0 left-0 right-0 h-[3px] ${
                statusModal.type === 'BLOCKED_VACANT'
                  ? 'bg-gradient-to-r from-rose-600 to-red-500'
                  : statusModal.type === 'CONFIRM_VACANT'
                  ? 'bg-gradient-to-r from-amber-600 to-yellow-500'
                  : 'bg-gradient-to-r from-emerald-600 to-green-500'
              }`}
            />

            <div className="bg-[#12192B]/95 backdrop-blur-xl px-7 py-7 text-center">
              {/* Type 1: BLOCKED_VACANT — Error when officer name is present */}
              {statusModal.type === 'BLOCKED_VACANT' && (
                <>
                  <div className="w-16 h-16 rounded-2xl bg-rose-500/15 ring-2 ring-rose-500/25 flex items-center justify-center mx-auto mb-4 shadow-lg">
                    <AlertTriangle className="w-7 h-7 text-rose-400" strokeWidth={1.8} />
                  </div>
                  <h3 className="text-[19px] font-serif font-bold text-[#F5EFE1] mb-2 leading-tight">
                    Cannot Mark as Vacant
                  </h3>
                  <div className="text-[13px] text-[#A6B2C8] leading-relaxed mb-6 max-w-[340px] mx-auto text-left bg-rose-950/30 border border-rose-500/20 rounded-lg p-3">
                    <p className="mb-2">
                      <span className="font-semibold text-rose-300">Validation Error:</span> Officer Name <strong className="text-white">"{statusModal.officer.name}"</strong> is currently assigned to this post.
                    </p>
                    <p className="text-[12px] text-[#C4D0E5]">
                      As per validation rules, a post can only be marked as <strong className="text-amber-300">Vacant</strong> when the Officer Name field is completely empty. Please clear or reassign the officer name in Edit first.
                    </p>
                  </div>
                  <div className="flex justify-center gap-3">
                    <button
                      type="button"
                      className="btn btn-secondary min-w-[100px]"
                      onClick={() => setStatusModal(null)}
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary min-w-[120px] bg-maroon hover:bg-maroon-dark text-white border-0"
                      onClick={() => {
                        const targetId = statusModal.officer.id;
                        setStatusModal(null);
                        navigate(`/officers/${targetId}/edit`);
                      }}
                    >
                      <Pencil className="w-4 h-4 mr-1 inline" />
                      Edit Officer
                    </button>
                  </div>
                </>
              )}

              {/* Type 2: CONFIRM_VACANT — Confirmation when officer name is empty */}
              {statusModal.type === 'CONFIRM_VACANT' && (
                <>
                  <div className="w-16 h-16 rounded-2xl bg-amber-500/15 ring-2 ring-amber-500/25 flex items-center justify-center mx-auto mb-4 shadow-lg">
                    <UserX className="w-7 h-7 text-amber-400" strokeWidth={1.8} />
                  </div>
                  <h3 className="text-[19px] font-serif font-bold text-[#F5EFE1] mb-2 leading-tight">
                    Confirm Post as Vacant
                  </h3>
                  <p className="text-[13.5px] text-[#8590A8] leading-relaxed mb-4 max-w-[320px] mx-auto">
                    Are you sure you want to mark this post as <strong className="text-amber-400">Vacant</strong>?
                  </p>
                  <div className="text-[12px] text-ink-text-soft bg-white/5 border border-white/10 rounded-lg p-3 mb-6 text-left space-y-1">
                    <div><span className="text-[#8590A8]">Designation:</span> <strong className="text-[#F5EFE1]">{statusModal.officer.designation}</strong></div>
                    <div><span className="text-[#8590A8]">District:</span> <span className="text-[#F5EFE1]">{statusModal.officer.district?.name || '—'}</span></div>
                    <div><span className="text-[#8590A8]">Officer Name:</span> <span className="text-emerald-400 italic">Empty (Valid for Vacant)</span></div>
                  </div>
                  <div className="flex justify-center gap-3">
                    <button
                      type="button"
                      className="btn btn-secondary min-w-[100px]"
                      onClick={() => setStatusModal(null)}
                      disabled={statusSubmitting}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn min-w-[130px] bg-amber-600 hover:bg-amber-700 text-white font-semibold border-0"
                      onClick={handleConfirmVacant}
                      disabled={statusSubmitting}
                    >
                      {statusSubmitting ? 'Updating...' : 'Yes, Mark as Vacant'}
                    </button>
                  </div>
                </>
              )}

              {/* Type 3: CONFIRM_WORKING — Confirmation & prompt for Officer Name */}
              {statusModal.type === 'CONFIRM_WORKING' && (
                <form onSubmit={handleConfirmWorking}>
                  <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 ring-2 ring-emerald-500/25 flex items-center justify-center mx-auto mb-4 shadow-lg">
                    <UserCheck className="w-7 h-7 text-emerald-400" strokeWidth={1.8} />
                  </div>
                  <h3 className="text-[19px] font-serif font-bold text-[#F5EFE1] mb-2 leading-tight">
                    Mark Post as Working
                  </h3>
                  <p className="text-[13px] text-[#8590A8] leading-relaxed mb-4 max-w-[340px] mx-auto">
                    Are you sure you want to mark <strong className="text-white">{statusModal.officer.designation}</strong> as <strong className="text-emerald-400">Working</strong>? Enter the officer's name below:
                  </p>
                  
                  <div className="text-left mb-5">
                    <label className="text-[12px] font-semibold text-[#C4D0E5] mb-1.5 block">
                      Officer Name <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      autoFocus
                      className="w-full px-3.5 py-2.5 rounded-lg bg-black/40 border border-white/20 text-[#F5EFE1] placeholder-[#5A6680] text-[13.5px] focus:outline-none focus:border-emerald-400 focus:ring-1 focus:ring-emerald-400 transition-colors"
                      placeholder="Enter officer full name"
                      value={statusOfficerName}
                      onChange={(e) => {
                        setStatusOfficerName(e.target.value);
                        if (statusError) setStatusError('');
                      }}
                      disabled={statusSubmitting}
                    />
                    {statusError && (
                      <p className="text-rose-400 text-xs mt-1.5 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {statusError}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-center gap-3">
                    <button
                      type="button"
                      className="btn btn-secondary min-w-[100px]"
                      onClick={() => setStatusModal(null)}
                      disabled={statusSubmitting}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn min-w-[140px] bg-emerald-600 hover:bg-emerald-700 text-white font-semibold border-0"
                      disabled={statusSubmitting}
                    >
                      {statusSubmitting ? 'Saving...' : 'Confirm & Mark Working'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </Modal>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title={deleteTarget?.isStaff ? 'Delete Staff Record?' : 'Delete Officer Record?'}
        message={deleteTarget
          ? (deleteTarget.isStaff
            ? `Delete ${deleteTarget.name} (${deleteTarget.designation})? Use this only for a record entered by mistake — for a transfer or retirement use Internal Transfer / Retire instead.`
            : `Are you sure you want to delete ${deleteTarget.name || deleteTarget.designation}'s record? This action cannot be undone.`)
          : ''}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Lifecycle Action Modal */}
      {lifecycleOfficer && (
        <OfficerLifecycleModal
          open={!!lifecycleOfficer}
          onClose={() => setLifecycleOfficer(null)}
          officer={lifecycleOfficer}
          districts={districts}
          onSuccess={refreshAll}
        />
      )}

      {/* Lifecycle Requests Queue Modal */}
      {requestsModalOpen && (
        <OfficerLifecycleRequestsModal
          open={requestsModalOpen}
          onClose={() => setRequestsModalOpen(false)}
          onActionCompleted={refreshAll}
        />
      )}
    </div>
  );
}
