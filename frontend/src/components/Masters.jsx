import { apiFetch } from '../lib/api';
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  MapPin, Shield, Building2, Network, Award, Activity, FileCheck, Plus, Pencil, Trash2, X, Search,
  AlertCircle, Sparkles, Check, UserCheck, PauseCircle, Scale, BookOpen, Landmark, Gavel, Inbox
} from 'lucide-react';
import Modal from './ui/Modal';
import ConfirmDialog from './ui/ConfirmDialog';
import SearchableSelect from './ui/SearchableSelect';
import { useToast } from './ui/ToastProvider';
import { compareDesignationsByRank } from '../lib/officerAnalytics';

const HC_BENCH_OPTIONS = [
  { id: 'Bengaluru', name: 'Bengaluru Bench' },
  { id: 'Dharwad', name: 'Dharwad Bench' },
  { id: 'Kalburgi', name: 'Kalaburgi Bench' }
];

const CATEGORIES = [
  {
    key: 'districts',
    label: 'Districts',
    singular: 'District',
    isDistrict: true,
    icon: MapPin,
    description: 'Administrative districts across Karnataka. Used in 17A SIR jurisdiction, SP unit assignment, and officer postings.'
  },
  {
    key: 'police-stations',
    label: 'Police Stations',
    singular: 'Police Station',
    apiCategory: 'policeStation',
    icon: Shield,
    description: 'Lokayukta and state police station jurisdictions handling preliminary enquiries and FIR registrations.'
  },
  {
    key: 'departments',
    label: 'Departments',
    singular: 'Department',
    apiCategory: 'department',
    icon: Building2,
    description: 'Karnataka State Government ministries, departments, and apex secretariats.'
  },
  {
    key: 'sub-departments',
    label: 'Sub Departments',
    singular: 'Sub Department',
    apiCategory: 'subDepartment',
    icon: Network,
    description: 'Directorates, boards, corporations, and subordinate offices mapped to parent departments.'
  },
  {
    key: 'designations',
    label: 'Designations',
    singular: 'Designation',
    apiCategory: 'designations',
    isCustom: true,
    hasDistrict: true,
    icon: Award,
    description: 'Official government cadres, ranks, and designations of public servants and respondent officers mapped to districts.'
  },
  {
    key: 'pe-status',
    label: 'PE Status',
    singular: 'PE Status',
    apiCategory: 'peStatus',
    icon: Activity,
    description: 'Preliminary Enquiry outcome statuses (PE Pending, Registered FIR, Recommended to DE, Close, High Court Stay) used in Stage 6.'
  },
  {
    key: 'proposal-status',
    label: 'Proposal Status',
    singular: 'Proposal Status',
    apiCategory: 'proposalStatus',
    icon: FileCheck,
    description: 'Competent Authority 17-A proposal decision statuses (Pending, Accept, Returned with remarks).'
  },
  {
    key: 'spp',
    label: 'SPP',
    singular: 'SPP',
    apiCategory: 'spp',
    icon: UserCheck,
    description: 'Special Public Prosecutors (Spl PP / PP) mapped to parent Special Courts representing the Lokayukta.'
  },
  {
    key: 'high-court-spp',
    label: 'High Court SPP',
    singular: 'High Court SPP',
    apiCategory: 'highCourtSpp',
    icon: Gavel,
    description: 'High Court Special Public Prosecutors (Name of the Counsel) mapped to Bengaluru, Dharwad, and Kalaburgi Benches.'
  },
  {
    key: 'stay-type',
    label: 'Stay Type',
    singular: 'Stay Type',
    apiCategory: 'stayType',
    icon: PauseCircle,
    description: 'Nature of the stay granted by the Hon\'ble High Court (interim stay, stay of investigation, etc.). Used in the Court Case form.'
  },
  {
    key: 'working-designations',
    label: 'Working Designations',
    singular: 'Working Designation',
    apiCategory: 'workingDesignation',
    icon: Award,
    description: 'Designations / ranks held by officers during previous postings from joining to present (e.g. Constable, ASI, PSI, PI, DySP, SP).'
  },
  {
    key: 'staff-designations',
    label: 'Staff Designations',
    singular: 'Staff Designation',
    apiCategory: 'staffDesignation',
    icon: UserCheck,
    description: 'Ranks of the staff recorded in the Officers module (PSI, ASI, CHC, CPC…). Staff Strength lists them in the order they were added; renaming one updates its staff.'
  },
  {
    key: 'working-districts',
    label: 'Working Districts',
    singular: 'Working District',
    apiCategory: 'workingDistrict',
    icon: MapPin,
    description: 'Districts, commissionerates, and units for officer native district, training district, and previous working places across Karnataka.'
  },
  {
    key: 'acts',
    label: 'Acts',
    singular: 'Act',
    apiCategory: 'act',
    icon: BookOpen,
    description: 'Acts of law applicable to Lokayukta court cases (e.g. Prevention of Corruption Act 1988, IPC, BNS, KLA).'
  },
  {
    key: 'act-sections',
    label: 'Sections',
    singular: 'Section',
    apiCategory: 'actSection',
    icon: Scale,
    description: 'Sections of law grouped under parent Acts for court case registration.'
  },
  {
    key: 'court-names',
    label: 'Court Names',
    singular: 'Court Name',
    apiCategory: 'courtName',
    icon: Landmark,
    description: 'Special Lokayukta and Sessions Courts mapped to parent districts across Karnataka hearing Lokayukta cases.'
  },
  {
    key: 'allegations',
    label: 'Allegations',
    singular: 'Allegation',
    apiCategory: 'allegation',
    icon: Inbox,
    description: 'Allegations of a General Petition (e.g. Corruption, Misuse of Power, Demand), picked in the General Petition form.'
  }
];

export default function Masters() {
  const { category } = useParams();
  const navigate = useNavigate();
  const active = CATEGORIES.find(c => c.key === category) || CATEGORIES[0];
  const ActiveIcon = active.icon;

  const [items, setItems] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [acts, setActs] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [courtNames, setCourtNames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // ALL, ACTIVE, INACTIVE
  const [districtFilter, setDistrictFilter] = useState('');
  const [courtFilter, setCourtFilter] = useState('');
  const [benchFilter, setBenchFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [form, setForm] = useState({ name: '', shortName: '', isActive: true, parentId: '', districtId: '', isAllDistricts: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const { showError, showSuccess } = useToast();

  const baseUrl = active.isDistrict
    ? '/districts'
    : active.isCustom
    ? `/${active.apiCategory}`
    : `/master-items/${active.apiCategory}`;

  useEffect(() => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setDistrictFilter('');
    setCourtFilter('');
    setBenchFilter('');
    fetchItems();
  }, [active.key]);

  const fetchItems = async () => {
    setLoading(true);
    // Never keep the previous tab's rows (e.g. districts) under a new category's heading
    setItems([]);
    try {
      const res = await apiFetch(baseUrl);
      if (res.ok) {
        const data = await res.json();
        setItems(Array.isArray(data) ? data : []);
      } else {
        const body = await res.json().catch(() => ({}));
        showError(body.error || `Could not load ${active.label}. Please try again.`);
      }

      if (active.apiCategory === 'subDepartment') {
        const deptRes = await apiFetch('/master-items/department');
        if (deptRes.ok) {
          const deptData = await deptRes.json();
          setDepartments(Array.isArray(deptData) ? deptData : []);
        }
      }

      if (active.apiCategory === 'actSection') {
        const actRes = await apiFetch('/master-items/act');
        if (actRes.ok) {
          const actData = await actRes.json();
          setActs(Array.isArray(actData) ? actData : []);
        }
      }

      if (active.hasDistrict || active.apiCategory === 'courtName') {
        const distRes = await apiFetch('/districts');
        if (distRes.ok) {
          const distData = await distRes.json();
          setDistricts(Array.isArray(distData) ? distData.filter(d => d.isActive) : []);
        }
      }

      if (active.apiCategory === 'spp') {
        const courtRes = await apiFetch('/master-items/courtName');
        if (courtRes.ok) {
          const courtData = await courtRes.json();
          setCourtNames(Array.isArray(courtData) ? courtData.filter(c => c.isActive) : []);
        }
      }
    } catch (err) {
      console.error('Failed to fetch master items', err);
      showError(`Could not load ${active.label}. Please try again.`);
    } finally {
      setLoading(false);
    }
  };

  const openCreate = () => {
    setEditingItem(null);
    setForm({
      name: '',
      shortName: '',
      isActive: true,
      parentId: (active.apiCategory === 'courtName' && districtFilter) ? districtFilter :
                (active.apiCategory === 'spp' && courtFilter) ? courtFilter :
                (active.apiCategory === 'highCourtSpp' && benchFilter) ? benchFilter : '',
      districtId: districtFilter && districtFilter !== '__STATE_WIDE__' ? districtFilter : '',
      isAllDistricts: districtFilter === '__STATE_WIDE__'
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    const isStateWide = !item.districtId && !item.district?.id;
    setForm({
      name: item.name,
      shortName: item.shortName || '',
      isActive: item.isActive !== false,
      parentId: item.parentId || '',
      districtId: item.districtId || item.district?.id || '',
      isAllDistricts: isStateWide
    });
    setError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingItem(null);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanName = form.name.trim();
    if (!cleanName) {
      setError(`${active.singular} name is required.`);
      return;
    }

    if (active.key === 'designations') {
      const isDuplicate = items.some(item => 
        (!editingItem || item.id !== editingItem.id) &&
        item.name.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (isDuplicate) {
        setError(`Designation "${cleanName}" already exists. Designation name must be unique.`);
        return;
      }
    }

    if (active.isDistrict && form.shortName?.trim()) {
      const cleanShort = form.shortName.trim().toUpperCase();
      if (!/^[A-Z0-9]{1,4}$/.test(cleanShort)) {
        setError('Short Name must be maximum 4 letters or numbers only (e.g. BLR, BLC1, MYS).');
        return;
      }
    }

    if (active.apiCategory === 'subDepartment' && !form.parentId) {
      setError(`Parent Department is required.`);
      return;
    }

    if (active.apiCategory === 'actSection' && !form.parentId) {
      setError(`Parent Act is required.`);
      return;
    }

    if (active.apiCategory === 'courtName' && !form.parentId) {
      setError(`Parent District is required.`);
      return;
    }

    if (active.apiCategory === 'spp' && !form.parentId) {
      setError(`Parent Court is required.`);
      return;
    }

    if (active.apiCategory === 'highCourtSpp' && !form.parentId) {
      setError(`Parent High Court Bench is required.`);
      return;
    }

    if (active.hasDistrict && !form.isAllDistricts && !form.districtId) {
      setError(`Please select a district or check "All Districts / Head Office".`);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: cleanName,
        isActive: form.isActive !== false,
        ...(active.isDistrict ? { shortName: form.shortName ? form.shortName.trim().toUpperCase() : null } : {}),
        ...(active.apiCategory === 'subDepartment' ||
            active.apiCategory === 'actSection' ||
            active.apiCategory === 'courtName' ||
            active.apiCategory === 'spp' ||
            active.apiCategory === 'highCourtSpp'
          ? { parentId: form.parentId || null }
          : {}),
        ...(active.hasDistrict ? {
          districtId: form.isAllDistricts ? null : (form.districtId || null),
          isAllDistricts: form.isAllDistricts
        } : {})
      };

      const url = editingItem ? `${baseUrl}/${editingItem.id}` : baseUrl;
      const res = await apiFetch(url, {
        method: editingItem ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        showSuccess?.(`${active.singular} ${editingItem ? 'updated' : 'added'} successfully`);
        closeModal();
        fetchItems();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Failed to save entry.');
      }
    } catch (err) {
      console.error('Save master item error', err);
      setError('Error saving entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`${baseUrl}/${deleteTarget.id}`, { method: 'DELETE' });
      if (res.ok) {
        showSuccess?.(`${active.singular} "${deleteTarget.name}" deleted successfully.`);
        setDeleteTarget(null);
        fetchItems();
      } else {
        const data = await res.json().catch(() => ({}));
        showError(data.error || 'Failed to delete entry.');
      }
    } catch (err) {
      console.error('Delete master item error', err);
      showError('Error deleting entry.');
    } finally {
      setDeleting(false);
    }
  };

  // Filtered items based on search, status, district, and court
  const filteredItems = useMemo(() => {
    const list = items.filter(item => {
      // Status filter
      if (statusFilter === 'ACTIVE' && !item.isActive) return false;
      if (statusFilter === 'INACTIVE' && item.isActive) return false;

      // District filter for designations
      if (active.hasDistrict && districtFilter) {
        const itemDistId = item.districtId || item.district?.id;
        if (districtFilter === '__STATE_WIDE__') {
          if (itemDistId) return false;
        } else if (itemDistId !== districtFilter) {
          return false;
        }
      }

      // District filter for Court Names
      if (active.apiCategory === 'courtName' && districtFilter) {
        if (item.parentId !== districtFilter) return false;
      }

      // Court filter for SPPs
      if (active.apiCategory === 'spp' && courtFilter) {
        if (item.parentId !== courtFilter) return false;
      }

      // Bench filter for High Court SPPs
      if (active.apiCategory === 'highCourtSpp' && benchFilter) {
        if (item.parentId !== benchFilter) return false;
      }

      // Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();

      const nameMatch = item.name?.toLowerCase().includes(q);
      const shortMatch = item.shortName?.toLowerCase().includes(q);
      const parentMatch = active.apiCategory === 'subDepartment'
        ? departments.find(d => d.id === item.parentId)?.name?.toLowerCase().includes(q)
        : active.apiCategory === 'actSection'
        ? acts.find(a => a.id === item.parentId)?.name?.toLowerCase().includes(q)
        : active.apiCategory === 'courtName'
        ? districts.find(d => d.id === item.parentId)?.name?.toLowerCase().includes(q)
        : active.apiCategory === 'spp'
        ? courtNames.find(c => c.id === item.parentId)?.name?.toLowerCase().includes(q)
        : active.apiCategory === 'highCourtSpp'
        ? HC_BENCH_OPTIONS.find(b => b.id === item.parentId)?.name?.toLowerCase().includes(q)
        : false;
      const districtMatch = active.hasDistrict
        ? (item.district?.name?.toLowerCase().includes(q) || item.district?.shortName?.toLowerCase().includes(q) || (!item.district && ('all districts head office state-wide').includes(q)))
        : false;

      return nameMatch || shortMatch || parentMatch || districtMatch;
    });

    if (active.apiCategory === 'designations') {
      return [...list].sort((a, b) => {
        const distA = a.district?.name || '';
        const distB = b.district?.name || '';
        const distDiff = distA.localeCompare(distB, undefined, { sensitivity: 'base' });
        if (distDiff !== 0) return distDiff;
        return compareDesignationsByRank(a.name, b.name);
      });
    }

    return list;
  }, [items, searchQuery, statusFilter, districtFilter, courtFilter, benchFilter, active.apiCategory, active.hasDistrict, departments, acts, districts, courtNames]);

  const activeCount = useMemo(() => items.filter(i => i.isActive).length, [items]);
  const inactiveCount = useMemo(() => items.filter(i => !i.isActive).length, [items]);

  // Badge preview renderer for PE Status & Proposal Status
  const renderStatusPreview = (itemName, categoryKey) => {
    if (!itemName) return null;
    const s = itemName.toLowerCase().trim();

    if (categoryKey === 'pe-status') {
      if (s.includes('pending')) {
        return <span className="stamp stamp-warning">PE PENDING</span>;
      }
      if (s.includes('fir')) {
        return <span className="stamp stamp-danger">REGISTER FIR</span>;
      }
      if (s === 'close') {
        return <span className="stamp stamp-neutral">CLOSE</span>;
      }
      if (s.includes('de')) {
        return <span className="stamp stamp-info">RECOMMENDED TO DE</span>;
      }
      return <span className="stamp stamp-info">{itemName.toUpperCase()}</span>;
    }

    if (categoryKey === 'proposal-status') {
      if (s === 'accept') {
        return <span className="stamp stamp-success">ACCEPT</span>;
      }
      if (s.includes('return') || s.includes('remark')) {
        return <span className="stamp stamp-danger">RETURNED WITH REMARKS</span>;
      }
      if (s.includes('pending')) {
        return <span className="stamp stamp-warning">PENDING</span>;
      }
      return <span className="stamp stamp-neutral">{itemName.toUpperCase()}</span>;
    }

    return null;
  };

  return (
    <div className="space-y-6 pb-12 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-parchment-3 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wider uppercase bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF]">
              System Configuration
            </span>
            <span className="text-[12px] text-ink-text-faint">• Master Lookup Tables</span>
          </div>
          <h2 className="text-[26px] font-serif font-semibold text-ink-text tracking-tight">
            Master Data Records
          </h2>
          <p className="text-[13.5px] text-ink-text-soft mt-1">
            Manage standard drop-down entries used across 17A SIR registration, officer profiles, and status workflows.
          </p>
        </div>

        {/* Global Summary Stats */}
        <div className="flex items-center gap-3">
          <div className="bg-[#FFFDF7] border border-rule/80 px-4 py-2.5 rounded-xl shadow-xs text-right">
            <div className="text-[11px] font-semibold text-ink-text-soft uppercase tracking-wider">Total in Master</div>
            <div className="text-[20px] font-bold text-ink-text leading-tight">{items.length}</div>
          </div>
          <div className="bg-[#FFFDF7] border border-rule/80 px-4 py-2.5 rounded-xl shadow-xs text-right">
            <div className="text-[11px] font-semibold text-forest uppercase tracking-wider">Active Entries</div>
            <div className="text-[20px] font-bold text-forest leading-tight">{activeCount}</div>
          </div>
        </div>
      </div>

      {/* Top Category Tab Navigation */}
      <div>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          {CATEGORIES.map(c => {
            const Icon = c.icon;
            const isCurrent = active.key === c.key;
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => navigate(`/masters/${c.key}`)}
                className={`group flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-200 whitespace-nowrap flex-shrink-0 cursor-pointer ${
                  isCurrent
                    ? 'bg-gradient-to-r from-maroon to-maroon-dark text-[#FDF9F0] shadow-md shadow-maroon/20 -translate-y-0.5 ring-2 ring-brass/40'
                    : 'bg-[#FFFDF7] text-ink-text-soft border border-rule/80 hover:bg-[#F7F2E6] hover:text-ink-text hover:border-rule shadow-xs'
                }`}
              >
                <Icon
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isCurrent ? 'text-brass-light scale-110' : 'text-ink-text-faint group-hover:text-ink-text group-hover:scale-110'
                  }`}
                  strokeWidth={isCurrent ? 2.5 : 2}
                />
                <span>{c.label}</span>
                {isCurrent && (
                  <span className="ml-1 bg-white/20 text-[#FFFDF7] text-[11px] px-2 py-0.5 rounded-full font-mono font-bold">
                    {items.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Workspace Card */}
      <div className="bg-[#FFFDF7] border border-rule rounded-xl shadow-soft overflow-hidden">
        {/* Card Header & Controls */}
        <div className="p-6 border-b border-parchment-3 bg-gradient-to-b from-[#FFFDF7] to-[#FAF6ED]">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#EBF1FA] to-[#DCE4FA] border border-[#CBD8EF] text-[#000E89] flex items-center justify-center shadow-xs flex-shrink-0 mt-0.5">
                <ActiveIcon className="w-5 h-5" strokeWidth={2.2} />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-[18px] font-serif font-bold text-ink-text">
                    {active.label} Master
                  </h3>
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-parchment-2 text-ink-text-soft border border-rule/60">
                    {filteredItems.length} {filteredItems.length === 1 ? 'Record' : 'Records'}
                  </span>
                </div>
                <p className="text-[13px] text-ink-text-soft mt-0.5 leading-relaxed max-w-2xl">
                  {active.description}
                </p>
              </div>
            </div>

            {/* Primary Action Button */}
            <div className="flex items-center gap-2.5 self-start lg:self-auto">
              <button
                type="button"
                className="btn btn-primary btn-sm flex items-center gap-2 shadow-sm font-semibold text-[13px]"
                onClick={openCreate}
              >
                <Plus className="w-4 h-4" strokeWidth={2.5} />
                <span>Add {active.singular}</span>
              </button>
            </div>
          </div>

          {/* Search & Status Filter Row */}
          <div className="mt-5 pt-4 border-t border-parchment-2/80 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 max-w-2xl">
              {/* Live Search */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-ink-text-faint absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  className="app-input pl-10 pr-9 py-2 text-[13.5px] rounded-lg bg-white"
                  placeholder={`Search ${active.label.toLowerCase()} by name${
                    active.isDistrict
                      ? ', short code'
                      : active.hasDistrict
                      ? ', district'
                      : active.apiCategory === 'subDepartment'
                      ? ', department'
                      : active.apiCategory === 'actSection'
                      ? ', act'
                      : active.apiCategory === 'courtName'
                      ? ', district'
                      : active.apiCategory === 'spp'
                      ? ', court'
                      : active.apiCategory === 'highCourtSpp'
                      ? ', bench'
                      : ''
                  }...`}
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-text-faint hover:text-ink-text p-1"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* District Filter Dropdown for Designations */}
              {active.hasDistrict && districts.length > 0 && (
                <div className="w-full sm:w-[240px]">
                  <SearchableSelect
                    value={districtFilter}
                    onChange={setDistrictFilter}
                    options={[
                      { value: '', label: 'All Jurisdictions' },
                      { value: '__STATE_WIDE__', label: '★ All Districts / Head Office' },
                      ...districts.map(d => ({
                        value: d.id,
                        label: d.shortName ? `${d.name} (${d.shortName})` : d.name
                      }))
                    ]}
                    label="Filter by District"
                    placeholder="All Jurisdictions"
                  />
                </div>
              )}

              {/* District Filter Dropdown for Court Names */}
              {active.apiCategory === 'courtName' && districts.length > 0 && (
                <div className="w-full sm:w-[240px]">
                  <SearchableSelect
                    value={districtFilter}
                    onChange={setDistrictFilter}
                    options={[
                      { value: '', label: 'All Districts' },
                      ...districts.map(d => ({
                        value: d.id,
                        label: d.shortName ? `${d.name} (${d.shortName})` : d.name
                      }))
                    ]}
                    label="Filter by District"
                    placeholder="All Districts"
                  />
                </div>
              )}

              {/* Court Filter Dropdown for SPPs */}
              {active.apiCategory === 'spp' && courtNames.length > 0 && (
                <div className="w-full sm:w-[280px]">
                  <SearchableSelect
                    value={courtFilter}
                    onChange={setCourtFilter}
                    options={[
                      { value: '', label: 'All Courts' },
                      ...courtNames.map(c => ({
                        value: c.id,
                        label: c.name
                      }))
                    ]}
                    label="Filter by Court"
                    placeholder="All Courts"
                  />
                </div>
              )}

              {/* Bench Filter Dropdown for High Court SPPs */}
              {active.apiCategory === 'highCourtSpp' && (
                <div className="w-full sm:w-[240px]">
                  <SearchableSelect
                    value={benchFilter}
                    onChange={setBenchFilter}
                    options={[
                      { value: '', label: 'All High Court Benches' },
                      ...HC_BENCH_OPTIONS.map(b => ({ value: b.id, label: b.name }))
                    ]}
                    label="Filter by High Court Bench"
                    placeholder="All High Court Benches"
                  />
                </div>
              )}
            </div>

            {/* Status Segmented Filter */}
            <div className="flex items-center gap-1 bg-[#F2EDE2] p-1 rounded-lg border border-rule/80 self-start lg:self-auto">
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition-all ${
                  statusFilter === 'ALL'
                    ? 'bg-white text-ink-text shadow-xs font-bold'
                    : 'text-ink-text-soft hover:text-ink-text'
                }`}
              >
                All ({items.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('ACTIVE')}
                className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition-all ${
                  statusFilter === 'ACTIVE'
                    ? 'bg-white text-forest shadow-xs font-bold'
                    : 'text-ink-text-soft hover:text-forest'
                }`}
              >
                Active ({activeCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('INACTIVE')}
                className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition-all ${
                  statusFilter === 'INACTIVE'
                    ? 'bg-white text-brick shadow-xs font-bold'
                    : 'text-ink-text-soft hover:text-brick'
                }`}
              >
                Inactive ({inactiveCount})
              </button>
            </div>
          </div>
        </div>

        {/* Content Table / Loading / Empty States */}
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="h-12 skeleton-line rounded-lg w-full animate-pulse" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-16 px-6">
            <div className="w-14 h-14 rounded-full bg-parchment-2 border border-rule/80 flex items-center justify-center text-ink-text-faint mb-3.5">
              <ActiveIcon className="w-7 h-7" strokeWidth={1.5} />
            </div>
            <h4 className="text-[16px] font-serif font-semibold text-ink-text">
              {searchQuery ? 'No matching entries found' : `No ${active.label.toLowerCase()} registered yet`}
            </h4>
            <p className="text-[13px] text-ink-text-soft mt-1 max-w-sm">
              {searchQuery
                ? `No entries match "${searchQuery}". Clear your search query or check the status filter.`
                : `Click "Add ${active.singular}" above to record your first entry for this master.`}
            </p>
            {searchQuery ? (
              <button
                type="button"
                onClick={() => { setSearchQuery(''); setStatusFilter('ALL'); }}
                className="btn btn-secondary btn-sm mt-4 text-[12.5px]"
              >
                Clear Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreate}
                className="btn btn-primary btn-sm mt-4 text-[12.5px]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First {active.singular}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[#F8F5EE] border-b border-[#E3DAC4]">
                  <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-12 text-center">
                    #
                  </th>
                  <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                    {active.singular} Name
                  </th>
                  {active.isDistrict && (
                    <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                      Short Code
                    </th>
                  )}
                  {active.hasDistrict && (
                    <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                      District
                    </th>
                  )}
                  {active.apiCategory === 'subDepartment' && (
                    <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                      Parent Department
                    </th>
                  )}
                  {active.apiCategory === 'actSection' && (
                    <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                      Parent Act
                    </th>
                  )}
                  {active.apiCategory === 'courtName' && (
                    <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                      Parent District
                    </th>
                  )}
                  {active.apiCategory === 'spp' && (
                    <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                      Parent Court
                    </th>
                  )}
                  {active.apiCategory === 'highCourtSpp' && (
                    <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                      Parent High Court Bench
                    </th>
                  )}
                  {(active.key === 'pe-status' || active.key === 'proposal-status') && (
                    <th className="py-3 px-4 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                      Register Badge Preview
                    </th>
                  )}
                  <th className="py-3 px-4 text-center text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-32">
                    Status
                  </th>
                  <th className="py-3 px-4 text-right text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-28">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAD9]">
                {filteredItems.map((item, idx) => (
                  <tr
                    key={item.id}
                    className="hover:bg-[#F9F6EE] transition-colors duration-150 group"
                  >
                    {/* Index */}
                    <td className="py-3 px-4 text-[12px] font-mono text-ink-text-faint text-center">
                      {idx + 1}
                    </td>

                    {/* Name */}
                    <td className="py-3 px-4">
                      <div className="font-semibold text-ink-text text-[13.5px]">
                        {item.name}
                      </div>
                    </td>

                    {/* District Short Code */}
                    {active.isDistrict && (
                      <td className="py-3 px-4">
                        {item.shortName ? (
                          <span className="font-mono text-[12px] font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-2.5 py-0.5 rounded tracking-wider inline-flex items-center gap-1 shadow-2xs">
                            {item.shortName}
                          </span>
                        ) : (
                          <span className="text-[12px] text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded italic">
                            Not assigned
                          </span>
                        )}
                      </td>
                    )}

                    {/* Linked District for Designations */}
                    {active.hasDistrict && (
                      <td className="py-3 px-4">
                        {item.district ? (
                          <div className="flex items-center gap-1.5 text-[13px] text-ink-text font-medium">
                            <MapPin className="w-3.5 h-3.5 text-brass flex-shrink-0" />
                            <span>{item.district.name}</span>
                            {item.district.shortName && (
                              <span className="font-mono text-[10.5px] font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-1.5 py-0.2 rounded">
                                {item.district.shortName}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-bold bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF] shadow-2xs">
                            <Building2 className="w-3.5 h-3.5 text-[#000E89]" />
                            All Districts (Head Office)
                          </span>
                        )}
                      </td>
                    )}

                    {/* SubDepartment Parent Dept */}
                    {active.apiCategory === 'subDepartment' && (
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-[13px] text-ink-text-soft">
                          <Building2 className="w-3.5 h-3.5 text-ink-text-faint flex-shrink-0" />
                          <span>{departments.find(d => d.id === item.parentId)?.name || '—'}</span>
                        </div>
                      </td>
                    )}

                    {/* ActSection Parent Act */}
                    {active.apiCategory === 'actSection' && (
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-[13px] text-ink-text-soft">
                          <BookOpen className="w-3.5 h-3.5 text-ink-text-faint flex-shrink-0" />
                          <span>{acts.find(a => a.id === item.parentId)?.name || '—'}</span>
                        </div>
                      </td>
                    )}

                    {/* CourtName Parent District */}
                    {active.apiCategory === 'courtName' && (
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-[13px] text-ink-text font-medium">
                          <MapPin className="w-3.5 h-3.5 text-brass flex-shrink-0" />
                          <span>{districts.find(d => d.id === item.parentId)?.name || '—'}</span>
                          {districts.find(d => d.id === item.parentId)?.shortName && (
                            <span className="font-mono text-[10.5px] font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-1.5 py-0.2 rounded">
                              {districts.find(d => d.id === item.parentId)?.shortName}
                            </span>
                          )}
                        </div>
                      </td>
                    )}

                    {/* SPP Parent Court */}
                    {active.apiCategory === 'spp' && (
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-[13px] text-ink-text-soft">
                          <Landmark className="w-3.5 h-3.5 text-[#000E89] flex-shrink-0" />
                          <span className="line-clamp-2 max-w-md">{courtNames.find(c => c.id === item.parentId)?.name || '—'}</span>
                        </div>
                      </td>
                    )}

                    {/* High Court SPP Parent Bench */}
                    {active.apiCategory === 'highCourtSpp' && (
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink-text">
                          <Gavel className="w-3.5 h-3.5 text-[#000E89] flex-shrink-0" />
                          <span>{HC_BENCH_OPTIONS.find(b => b.id === item.parentId)?.name || item.parentId || '—'}</span>
                        </div>
                      </td>
                    )}

                    {/* Register Badge Preview for PE Status / Proposal Status */}
                    {(active.key === 'pe-status' || active.key === 'proposal-status') && (
                      <td className="py-3 px-4">
                        <div className="inline-block scale-95 origin-left">
                          {renderStatusPreview(item.name, active.key)}
                        </div>
                      </td>
                    )}

                    {/* Status Pill */}
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide border ${
                          item.isActive
                            ? 'bg-[#EBF7EE] text-[#1E6935] border-[#BBE5C6]'
                            : 'bg-[#F5F5F3] text-[#737373] border-[#D6D6D4]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.isActive ? 'bg-[#1E6935]' : 'bg-[#999999]'
                          }`}
                        />
                        {item.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-text-soft hover:bg-parchment-2 hover:text-ink-text transition-colors"
                          title={`Edit ${item.name}`}
                          onClick={() => openEdit(item)}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-text-faint hover:bg-brick-bg hover:text-brick transition-colors"
                          title={`Delete ${item.name}`}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer info strip */}
        <div className="px-6 py-3.5 bg-[#FAF6ED] border-t border-[#EAE3D0] flex flex-col sm:flex-row items-center justify-between text-[12px] text-ink-text-soft gap-2">
          <div>
            Showing <strong className="text-ink-text font-bold">{filteredItems.length}</strong> of{' '}
            <strong className="text-ink-text font-bold">{items.length}</strong> total {active.label.toLowerCase()}
          </div>
          <div className="text-ink-text-faint text-[11.5px]">
            Changes take effect immediately across all 17A SIR and officer forms.
          </div>
        </div>
      </div>

      {/* Add / Edit Entry Modal */}
      <Modal open={modalOpen} onClose={closeModal}>
        <div className="bg-[#FFFDF7] border border-rule rounded-xl shadow-deep w-full max-w-[460px] p-7 relative">
          <button
            type="button"
            className="absolute top-4 right-4 text-ink-text-faint hover:text-ink-text p-1 rounded-lg hover:bg-parchment-2 transition-colors"
            onClick={closeModal}
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Modal Header */}
          <div className="flex items-center gap-3 mb-5 border-b border-parchment-3 pb-4">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#EBF1FA] to-[#DCE4FA] border border-[#CBD8EF] text-[#000E89] flex items-center justify-center flex-shrink-0 shadow-2xs">
              <ActiveIcon className="w-5 h-5" strokeWidth={2.2} />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-brass">
                {editingItem ? 'Edit Entry' : 'Create Entry'}
              </span>
              <h3 className="text-[18px] font-serif font-bold text-ink-text leading-tight">
                {editingItem ? `Edit ${active.singular}` : `Add New ${active.singular}`}
              </h3>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {/* Name Input */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[12.5px] font-semibold text-ink-text">
                {active.singular} Name <span className="text-brick">*</span>
              </label>
              <input
                type="text"
                className="app-input"
                autoFocus
                placeholder={`Enter ${active.singular.toLowerCase()} name`}
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
              />
            </div>

            {/* District Short Name Field */}
            {active.isDistrict && (
              <div className="flex flex-col gap-1.5 bg-[#FAF6ED] p-3.5 rounded-lg border border-rule/70">
                <div className="flex items-center justify-between">
                  <label className="text-[12.5px] font-semibold text-ink-text">
                    District Short Code
                  </label>
                  <span className="text-[11px] text-ink-text-faint font-mono">Max 4 alphanumeric</span>
                </div>
                <input
                  type="text"
                  className="app-input uppercase font-mono tracking-wider font-bold text-[#000E89]"
                  placeholder="e.g. BLR, BLC1, MYS"
                  maxLength={4}
                  value={form.shortName}
                  onChange={e => {
                    const clean = e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase();
                    setForm({ ...form, shortName: clean });
                  }}
                />
                {/* Live Preview of the Badge */}
                <div className="flex items-center gap-2 mt-1 pt-1.5 border-t border-rule/40 text-[12px] text-ink-text-soft">
                  <span>Badge Preview:</span>
                  {form.shortName ? (
                    <span className="font-mono text-[11.5px] font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-2 py-0.5 rounded shadow-2xs">
                      {form.shortName}
                    </span>
                  ) : (
                    <span className="text-ink-text-faint italic text-[11px]">(Type to preview code)</span>
                  )}
                </div>
              </div>
            )}

            {/* SubDepartment Parent Department Selector */}
            {active.apiCategory === 'subDepartment' && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-semibold text-ink-text">
                  Parent Department <span className="text-brick">*</span>
                </label>
                <SearchableSelect
                  value={form.parentId}
                  onChange={v => setForm({ ...form, parentId: v })}
                  options={departments.map(d => ({ value: d.id, label: d.name }))}
                  label="Select Parent Department"
                  placeholder="Search and select department..."
                />
              </div>
            )}

            {/* ActSection Parent Act Selector */}
            {active.apiCategory === 'actSection' && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-semibold text-ink-text">
                  Parent Act <span className="text-brick">*</span>
                </label>
                <SearchableSelect
                  value={form.parentId}
                  onChange={v => setForm({ ...form, parentId: v })}
                  options={acts.map(a => ({ value: a.id, label: a.name }))}
                  label="Select Parent Act"
                  placeholder="Search and select act..."
                />
              </div>
            )}

            {/* CourtName Parent District Selector */}
            {active.apiCategory === 'courtName' && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-semibold text-ink-text">
                  Parent District <span className="text-brick">*</span>
                </label>
                <SearchableSelect
                  value={form.parentId}
                  onChange={v => setForm({ ...form, parentId: v })}
                  options={districts.map(d => ({
                    value: d.id,
                    label: d.shortName ? `${d.name} (${d.shortName})` : d.name
                  }))}
                  label="Select Parent District"
                  placeholder="Search and select district..."
                />
              </div>
            )}

            {/* SPP Parent Court Selector */}
            {active.apiCategory === 'spp' && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-semibold text-ink-text">
                  Parent Court <span className="text-brick">*</span>
                </label>
                <SearchableSelect
                  value={form.parentId}
                  onChange={v => setForm({ ...form, parentId: v })}
                  options={courtNames.map(c => ({ value: c.id, label: c.name }))}
                  label="Select Parent Court"
                  placeholder="Search and select court..."
                />
              </div>
            )}

            {/* High Court SPP Parent Bench Selector */}
            {active.apiCategory === 'highCourtSpp' && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-semibold text-ink-text">
                  Parent High Court Bench <span className="text-brick">*</span>
                </label>
                <SearchableSelect
                  value={form.parentId}
                  onChange={v => setForm({ ...form, parentId: v })}
                  options={HC_BENCH_OPTIONS.map(b => ({ value: b.id, label: b.name }))}
                  label="Select High Court Bench"
                  placeholder="Select High Court Bench..."
                />
              </div>
            )}

            {/* District Selector for Designations */}
            {active.hasDistrict && (
              <div className="flex flex-col gap-2.5 bg-[#FAF6ED] p-3.5 rounded-lg border border-rule/70">
                {/* Checkbox: All Districts / Head Office (State-wide) */}
                <label className="flex items-start gap-2.5 cursor-pointer bg-white p-2.5 rounded-lg border border-rule/70 hover:border-rule transition-colors">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-rule mt-0.5 accent-maroon"
                    checked={form.isAllDistricts}
                    onChange={e => {
                      const checked = e.target.checked;
                      setForm({
                        ...form,
                        isAllDistricts: checked,
                        districtId: checked ? '' : form.districtId
                      });
                    }}
                  />
                  <div>
                    <span className="text-[12.5px] font-semibold text-ink-text block">
                      All Districts / Head Office (State-wide)
                    </span>
                    <span className="text-[11px] text-ink-text-faint block mt-0.5">
                      Check this for state-wide cadres, C&amp;T, ADGP, DIG, SP Headquarters, or posts not restricted to a single district.
                    </span>
                  </div>
                </label>

                {/* District dropdown if not All Districts */}
                {!form.isAllDistricts ? (
                  <div className="flex flex-col gap-1.5 mt-1">
                    <label className="text-[12px] font-semibold text-ink-text">
                      District <span className="text-brick">*</span>
                    </label>
                    <SearchableSelect
                      value={form.districtId}
                      onChange={v => setForm({ ...form, districtId: v })}
                      options={districts.map(d => ({
                        value: d.id,
                        label: d.shortName ? `${d.name} (${d.shortName})` : d.name
                      }))}
                      label="Select District"
                      placeholder="Search and select district..."
                    />
                    <span className="text-[11px] text-ink-text-faint">
                      Select the specific district jurisdiction for this designation.
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 p-2 rounded bg-[#E8EEF9]/70 border border-[#CBD8EF] text-[12px] text-[#000E89] font-medium">
                    <Sparkles className="w-4 h-4 flex-shrink-0 text-brass" />
                    <span>This designation will apply across all 36 districts and Head Office units.</span>
                  </div>
                )}
              </div>
            )}

            {/* Status Switch for Edit */}
            {editingItem && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-semibold text-ink-text">Status</label>
                <select
                  className="app-input"
                  value={form.isActive ? '1' : '0'}
                  onChange={e => setForm({ ...form, isActive: e.target.value === '1' })}
                >
                  <option value="1">Active (Available across all forms)</option>
                  <option value="0">Inactive (Hidden from new dropdown selections)</option>
                </select>
              </div>
            )}

            {/* Error banner */}
            {error && (
              <div className="p-3 rounded-lg bg-brick-bg text-brick border border-brick-soft text-[12.5px] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-parchment-3 mt-1">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={closeModal}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary btn-sm flex items-center gap-2"
                disabled={saving}
              >
                {saving ? (
                  <span>Saving...</span>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{editingItem ? 'Update Entry' : 'Create Entry'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        open={!!deleteTarget}
        title={`Delete ${active.singular}?`}
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? This removes it from future dropdown selections. Existing records keep their stored values.`
            : ''
        }
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
