import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Save, AlertCircle, Landmark, Plus, Trash2, Scale, Users, Gavel, BookOpen,
  Calendar, Clock, FileText, UserCheck, Shield, CheckCircle2, Hash, Building2, MapPin,
  Briefcase, Info, User
} from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import {
  HC_BENCHES,
  CASE_TYPES,
  CASE_STAGES,
  HC_PETITION_TYPES,
  HC_RESPONDENTS,
  HC_COURT_ORDERS,
  CLC_OPINIONS,
  SC_PETITION_TYPES,
  parseCrimeNo,
  formatCrimeNo
} from '../lib/courtCases';

const toDateInput = (d) => {
  if (!d) return '';
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
};

export default function CourtCaseForm() {
  const { id } = useParams();
  const isEdit = !!id;
  const [initialData, setInitialData] = useState(null);
  const [districts, setDistricts] = useState([]);
  const [acts, setActs] = useState([]);
  const [actSections, setActSections] = useState([]);
  const [courtNames, setCourtNames] = useState([]);
  const [sppList, setSppList] = useState([]);
  const [stayTypes, setStayTypes] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [subDepartments, setSubDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const activeOnly = (data) => (Array.isArray(data) ? data.filter(d => d.isActive) : []);
    const requests = [
      apiFetch('/districts').then(r => r.json()).then(d => setDistricts(activeOnly(d))),
      apiFetch('/master-items/act').then(r => r.json()).then(d => setActs(activeOnly(d))),
      apiFetch('/master-items/actSection').then(r => r.json()).then(d => setActSections(activeOnly(d))),
      apiFetch('/master-items/courtName').then(r => r.json()).then(d => setCourtNames(activeOnly(d))),
      apiFetch('/master-items/spp').then(r => r.json()).then(d => setSppList(activeOnly(d))),
      apiFetch('/master-items/stayType').then(r => r.json()).then(d => setStayTypes(activeOnly(d))),
      apiFetch('/master-items/department').then(r => r.json()).then(d => setDepartments(activeOnly(d))),
      apiFetch('/master-items/subDepartment').then(r => r.json()).then(d => setSubDepartments(activeOnly(d))),
      isEdit
        ? apiFetch(`/court-cases/${id}`).then(r => (r.ok ? r.json() : Promise.reject())).then(setInitialData).catch(() => setNotFound(true))
        : Promise.resolve()
    ];
    Promise.all(requests.map(p => p.catch(err => console.error('Court case form load failed', err)))).finally(() => setLoading(false));
  }, [id, isEdit]);

  if (loading) return (
    <div className="space-y-5 animate-pulse p-1">
      <div className="h-7 skeleton-line w-48 rounded-lg" />
      <div className="h-4 skeleton-line w-72 rounded-lg" />
      <div className="h-[400px] skeleton-card rounded-xl mt-6" />
    </div>
  );
  if (isEdit && notFound) return <div className="min-h-[300px] flex items-center justify-center text-ink-text-soft">Court case not found.</div>;

  return (
    <CourtCaseFormInner
      initialData={initialData}
      districts={districts}
      acts={acts}
      actSections={actSections}
      courtNames={courtNames}
      sppList={sppList}
      stayTypes={stayTypes}
      departments={departments}
      subDepartments={subDepartments}
    />
  );
}

function Section({ id, numeral, title, subtitle, icon: Icon, aside, children, badge }) {
  return (
    <div id={id} className="scroll-mt-28 bg-[#FFFDF7] border border-rule/80 rounded-xl p-6 lg:p-7 shadow-soft w-full transition-all duration-200">
      <div className="flex items-start justify-between mb-6 flex-wrap gap-3 pb-4 border-b border-rule/60">
        <div className="flex items-start gap-3.5">
          {Icon && (
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#E8EEF9] to-[#D5E2F7] border border-[#CBD8EF] flex items-center justify-center text-[#000E89] flex-shrink-0 mt-0.5 shadow-2xs">
              <Icon className="w-5 h-5" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-[17px] text-ink-text font-serif font-bold flex items-baseline gap-2">
                <span className="font-mono text-[13px] text-brass font-bold bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200/70">{numeral}.</span> {title}
              </h4>
              {badge && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF]">
                  {badge}
                </span>
              )}
            </div>
            {subtitle && <p className="text-[12.5px] text-ink-text-faint mt-1 font-medium">{subtitle}</p>}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </div>
  );
}

function SubSectionCard({ title, icon: Icon, badge, children, className = '' }) {
  return (
    <div className={`bg-[#FCFAF3] border border-[#E9E2D0] rounded-xl p-4 sm:p-5 shadow-2xs ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-2 mb-4 pb-2.5 border-b border-[#EBE4D2]">
          <h5 className="text-[13.5px] font-serif font-bold text-ink-text flex items-center gap-2">
            {Icon && <Icon className="w-4 h-4 text-[#000E89]" />}
            <span>{title}</span>
          </h5>
          {badge && (
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF]">
              {badge}
            </span>
          )}
        </div>
      )}
      {children}
    </div>
  );
}

function FormField({ label, required, hint, icon: Icon, tooltip, children, className = '' }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-1">
        <label className="text-[12.5px] font-bold text-ink-text flex items-center gap-1.5">
          {Icon && <Icon className="w-3.5 h-3.5 text-ink-text-soft flex-shrink-0" />}
          <span>{label}</span>
          {required && <span className="text-brick font-bold" title="Required field">*</span>}
        </label>
        {hint && (
          <span className="text-[11px] text-ink-text-faint font-medium">
            {hint}
          </span>
        )}
      </div>
      {children}
      {tooltip && (
        <p className="text-[11px] text-ink-text-faint leading-tight mt-0.5">
          {tooltip}
        </p>
      )}
    </div>
  );
}

function CourtCaseFormInner({
  initialData,
  districts,
  acts,
  actSections,
  courtNames,
  sppList,
  stayTypes,
  departments,
  subDepartments
}) {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();
  const isEdit = !!initialData;
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  const canSelectAnyDistrict = role === 'admin' || isHeadOffice;
  const userDistrictId = localStorage.getItem('districtId') || '';

  // Form State
  const [districtId, setDistrictId] = useState(
    isEdit ? initialData.districtId : (canSelectAnyDistrict ? '' : userDistrictId)
  );

  // Crime Number Segmented inputs
  const parsedInitCrime = parseCrimeNo(initialData?.crimeNo);
  const [crimeNumber, setCrimeNumber] = useState(parsedInitCrime.number || '');
  const [crimeYear, setCrimeYear] = useState(parsedInitCrime.year || new Date().getFullYear().toString());

  // Other I. Case & FIR Details
  const [complainantName, setComplainantName] = useState(initialData?.complainantName || '');
  const [firRegDate, setFirRegDate] = useState(toDateInput(initialData?.firRegDate));
  const [caseType, setCaseType] = useState(initialData?.caseType || '');
  const [courtName, setCourtName] = useState(initialData?.courtName || '');
  const [sppName, setSppName] = useState(initialData?.sppName || '');
  const [caseStage, setCaseStage] = useState(initialData?.caseStage || '');
  const [ccNo, setCcNo] = useState(initialData?.ccNo || '');
  const [ioName, setIoName] = useState(initialData?.ioName || '');

  // II. Act & Section Details (Max 30)
  const [caseActSections, setCaseActSections] = useState(() => {
    if (initialData?.actSections && initialData.actSections.length > 0) {
      return initialData.actSections.map(as => ({
        act: as.act || '',
        section: as.section || ''
      }));
    }
    if (initialData?.act || initialData?.section) {
      return [{ act: initialData.act || '', section: initialData.section || initialData.sectionOfLaw || '' }];
    }
    return [{ act: '', section: '' }];
  });

  // III. Accused Government Officials (AGO Details - Max 50)
  const [agos, setAgos] = useState(() => {
    if (initialData?.agos && initialData.agos.length > 0) {
      return initialData.agos.map(a => ({
        name: a.name || '',
        designation: a.designation || '',
        department: a.department || '',
        subDepartment: a.subDepartment || ''
      }));
    }
    return [{ name: '', designation: '', department: '', subDepartment: '' }];
  });

  // III. Hon'ble High Court — Stay Details
  const [hcBench, setHcBench] = useState(initialData?.hcBench || '');
  const [hcCourtHall, setHcCourtHall] = useState(initialData?.hcCourtHall || '');
  const [hcPetitionType, setHcPetitionType] = useState(initialData?.hcPetitionType || '');
  const [hcPetitionNo, setHcPetitionNo] = useState(initialData?.hcPetitionNo || initialData?.wpCrlpNo || '');
  const [hcPetitionDate, setHcPetitionDate] = useState(toDateInput(initialData?.hcPetitionDate));
  const [hcStayDate, setHcStayDate] = useState(toDateInput(initialData?.hcStayDate || initialData?.stayDate));
  const [hcStayType, setHcStayType] = useState(initialData?.hcStayType || initialData?.stayType || '');
  const [hcCounselInformedDate, setHcCounselInformedDate] = useState(toDateInput(initialData?.hcCounselInformedDate || initialData?.sppInformedDate));
  const [hcPetitionerName, setHcPetitionerName] = useState(initialData?.hcPetitionerName || '');
  const [hcRespondents, setHcRespondents] = useState(initialData?.hcRespondents || '');
  const [hcParawiseRemarksDate, setHcParawiseRemarksDate] = useState(toDateInput(initialData?.hcParawiseRemarksDate));
  const [hcNextHearingDate, setHcNextHearingDate] = useState(toDateInput(initialData?.hcNextHearingDate));
  const [hcCourtOrders, setHcCourtOrders] = useState(initialData?.hcCourtOrders || initialData?.hcCaseStatus || '');
  const [hcCounselName, setHcCounselName] = useState(initialData?.hcCounselName || '');
  const [hcClcIntimationDate, setHcClcIntimationDate] = useState(toDateInput(initialData?.hcClcIntimationDate));
  const [hcClcOpinion, setHcClcOpinion] = useState(initialData?.hcClcOpinion || '');
  const [hcClcOpinionDate, setHcClcOpinionDate] = useState(toDateInput(initialData?.hcClcOpinionDate));

  // IV. Hon'ble Supreme Court Details
  const [scPetitionType, setScPetitionType] = useState(initialData?.scPetitionType || '');
  const [scPetitionNo, setScPetitionNo] = useState(initialData?.scPetitionNo || initialData?.slpNo || '');
  const [scPetitionDate, setScPetitionDate] = useState(toDateInput(initialData?.scPetitionDate));
  const [scPetitionerName, setScPetitionerName] = useState(initialData?.scPetitionerName || '');
  const [scRespondents, setScRespondents] = useState(initialData?.scRespondents || '');
  const [scHearingDate, setScHearingDate] = useState(toDateInput(initialData?.scHearingDate));
  const [scCourtOrders, setScCourtOrders] = useState(initialData?.scCourtOrders || initialData?.scCaseStatus || '');
  const [scCounselName, setScCounselName] = useState(initialData?.scCounselName || '');

  // Derived district code
  const selectedDistrict = useMemo(() => districts.find(d => d.id === districtId), [districts, districtId]);
  const districtCode = useMemo(() => {
    if (!selectedDistrict) return '';
    return selectedDistrict.shortName
      ? selectedDistrict.shortName.toUpperCase()
      : selectedDistrict.name.slice(0, 3).toUpperCase();
  }, [selectedDistrict]);

  // Formatted crime number live preview
  const previewCrimeNo = useMemo(() => {
    return formatCrimeNo({
      districtCode,
      number: crimeNumber,
      year: crimeYear
    });
  }, [districtCode, crimeNumber, crimeYear]);

  // Act & Section handlers (Max 30)
  const handleAddActSection = () => {
    if (caseActSections.length >= 30) {
      showError('Maximum 30 Act & Section entries allowed.');
      return;
    }
    setCaseActSections([...caseActSections, { act: '', section: '' }]);
  };

  const handleRemoveActSection = (index) => {
    if (caseActSections.length <= 1) {
      setCaseActSections([{ act: '', section: '' }]);
      return;
    }
    setCaseActSections(caseActSections.filter((_, i) => i !== index));
  };

  const handleActSectionChange = (index, field, value) => {
    const updated = [...caseActSections];
    updated[index] = { ...updated[index], [field]: value };
    if (field === 'act') {
      updated[index].section = ''; // reset section when act changes
    }
    setCaseActSections(updated);
  };

  const getSectionsForAct = (actName) => {
    if (!actName) return [];
    const actObj = acts.find(a => a.name === actName);
    if (!actObj) return [];
    return actSections.filter(s => s.parentId === actObj.id).map(s => ({ value: s.name, label: s.name }));
  };

  // Cascading Courts based on selected District
  const filteredCourts = useMemo(() => {
    if (!districtId) return [];
    return courtNames.filter(c => c.parentId === districtId);
  }, [courtNames, districtId]);

  // Selected Court object
  const selectedCourtObj = useMemo(() => {
    if (!courtName) return null;
    return (
      filteredCourts.find(c => c.name === courtName) ||
      courtNames.find(c => c.name === courtName && (!districtId || c.parentId === districtId)) ||
      courtNames.find(c => c.name === courtName) ||
      null
    );
  }, [courtName, filteredCourts, courtNames, districtId]);

  // Cascading SPPs based on selected Court
  const filteredSppList = useMemo(() => {
    if (!selectedCourtObj) return [];
    return sppList.filter(s => s.parentId === selectedCourtObj.id);
  }, [sppList, selectedCourtObj]);

  const handleDistrictChange = (newDistrictId) => {
    setDistrictId(newDistrictId);
    setCourtName('');
    setSppName('');
  };

  const handleCourtChange = (newCourtName) => {
    setCourtName(newCourtName);
    if (!newCourtName) {
      setSppName('');
      return;
    }
    const courtObj =
      filteredCourts.find(c => c.name === newCourtName) ||
      courtNames.find(c => c.name === newCourtName && (!districtId || c.parentId === districtId)) ||
      courtNames.find(c => c.name === newCourtName);

    if (courtObj) {
      const matchingSpps = sppList.filter(s => s.parentId === courtObj.id);
      if (matchingSpps.length === 1) {
        setSppName(matchingSpps[0].name);
      } else if (!matchingSpps.some(s => s.name === sppName)) {
        setSppName('');
      }
    } else {
      setSppName('');
    }
  };

  const courtOptions = useMemo(() => {
    const opts = filteredCourts.map(c => ({ value: c.name, label: c.name }));
    if (courtName && !filteredCourts.some(c => c.name === courtName)) {
      opts.unshift({ value: courtName, label: `${courtName} (Current)` });
    }
    return [
      {
        value: '',
        label: !districtId
          ? 'Select District first'
          : filteredCourts.length === 0
          ? 'No courts registered for this district'
          : 'Select Court'
      },
      ...opts
    ];
  }, [filteredCourts, courtName, districtId]);

  const sppOptions = useMemo(() => {
    const opts = filteredSppList.map(s => ({ value: s.name, label: s.name }));
    if (sppName && !filteredSppList.some(s => s.name === sppName)) {
      opts.unshift({ value: sppName, label: `${sppName} (Current)` });
    }
    return [
      {
        value: '',
        label: !courtName
          ? 'Select Court first'
          : filteredSppList.length === 0
          ? 'No Spl PP registered for this court'
          : 'Select Spl PP'
      },
      ...opts
    ];
  }, [filteredSppList, sppName, courtName]);

  // Handle AGO table row management
  const handleAddAgo = () => {
    if (agos.length >= 50) {
      showError('Maximum 50 Accused Government Officials allowed.');
      return;
    }
    setAgos([...agos, { name: '', designation: '', department: '', subDepartment: '' }]);
  };

  const handleRemoveAgo = (index) => {
    if (agos.length <= 1) {
      setAgos([{ name: '', designation: '', department: '', subDepartment: '' }]);
      return;
    }
    setAgos(agos.filter((_, i) => i !== index));
  };

  const handleAgoChange = (index, field, value) => {
    const updated = [...agos];
    updated[index] = { ...updated[index], [field]: value };
    // If department changes, clear subDepartment
    if (field === 'department') {
      updated[index].subDepartment = '';
    }
    setAgos(updated);
  };

  const getSubDeptOptions = (deptName) => {
    if (!deptName) return [];
    const deptObj = departments.find(d => d.name === deptName);
    if (!deptObj) return [];
    return subDepartments.filter(sd => sd.parentId === deptObj.id).map(sd => ({ value: sd.name, label: sd.name }));
  };

  const scrollToSection = (secId) => {
    const el = document.getElementById(secId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!districtId) {
      setErrorMsg('District is required.');
      scrollToSection('sec-fir');
      return;
    }
    if (!crimeNumber || !crimeNumber.trim()) {
      setErrorMsg('3-digit Crime Number is required (e.g. 001).');
      scrollToSection('sec-fir');
      return;
    }
    if (!crimeYear || crimeYear.trim().length !== 4) {
      setErrorMsg('4-digit Year is required in YYYY format (e.g. 2026).');
      scrollToSection('sec-fir');
      return;
    }

    const fullCrimeNo = `KLA/${districtCode}/${crimeNumber.padStart(3, '0')}/${crimeYear}`;

    // Filter valid Act & Section rows
    const validActSections = caseActSections
      .filter(as => (as.act && as.act.trim()) || (as.section && as.section.trim()))
      .map(as => ({
        act: (as.act || '').trim(),
        section: (as.section || '').trim()
      }));

    // Filter valid AGO rows
    const validAgos = agos
      .filter(a => (a.name && a.name.trim()) || (a.designation && a.designation.trim()) || (a.department && a.department.trim()))
      .map(a => ({
        name: (a.name || '').trim(),
        designation: (a.designation || '').trim(),
        department: (a.department || '').trim(),
        subDepartment: (a.subDepartment || '').trim()
      }));

    const primaryAct = validActSections.map(a => a.act).filter(Boolean).join(', ') || null;
    const allSections = validActSections.map(a => a.section).filter(Boolean).join(', ') || null;

    const payload = {
      districtId,
      crimeNo: fullCrimeNo,
      complainantName: complainantName.trim() || null,
      firRegDate: firRegDate || null,
      act: primaryAct,
      section: allSections,
      caseType: caseType || null,
      courtName: courtName || null,
      sppName: sppName || null,
      caseStage: caseStage || null,
      ccNo: ccNo.trim() || null,
      ioName: ioName.trim() || null,

      // Act & Sections
      actSections: validActSections,

      // AGOs
      agos: validAgos,

      // High Court
      hcBench: hcBench || null,
      hcCourtHall: hcCourtHall.trim() || null,
      hcPetitionType: hcPetitionType || null,
      hcPetitionNo: hcPetitionNo.trim() || null,
      hcPetitionDate: hcPetitionDate || null,
      hcStayDate: hcStayDate || null,
      hcStayType: hcStayType || null,
      hcCounselInformedDate: hcCounselInformedDate || null,
      hcPetitionerName: hcPetitionerName.trim() || null,
      hcRespondents: hcRespondents || null,
      hcParawiseRemarksDate: hcParawiseRemarksDate || null,
      hcNextHearingDate: hcNextHearingDate || null,
      hcCourtOrders: hcCourtOrders || null,
      hcCounselName: hcCounselName.trim() || null,
      hcClcIntimationDate: hcClcIntimationDate || null,
      hcClcOpinion: hcClcOpinion || null,
      hcClcOpinionDate: hcClcOpinionDate || null,

      // Supreme Court
      scPetitionType: scPetitionType || null,
      scPetitionNo: scPetitionNo.trim() || null,
      scPetitionDate: scPetitionDate || null,
      scPetitionerName: scPetitionerName.trim() || null,
      scRespondents: scRespondents.trim() || null,
      scHearingDate: scHearingDate || null,
      scCourtOrders: scCourtOrders.trim() || null,
      scCounselName: scCounselName.trim() || null
    };

    setSubmitting(true);
    try {
      const url = isEdit ? `/court-cases/${initialData.id}` : '/court-cases';
      const res = await apiFetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        showSuccess(`Court case ${isEdit ? 'updated' : 'created'} successfully.`);
        navigate('/court-cases');
      } else {
        const body = await res.json().catch(() => ({}));
        setErrorMsg(body.error || `Failed to ${isEdit ? 'update' : 'create'} court case.`);
      }
    } catch (err) {
      console.error('Court case submit error', err);
      setErrorMsg('An unexpected error occurred while saving the court case.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 w-full pb-10">
      {/* Top Banner */}
      <div className="flex items-center justify-between flex-wrap gap-4 w-full bg-[#FFFDF7] border border-rule/80 rounded-xl p-5 shadow-soft">
        <div>
          <button
            type="button"
            onClick={() => navigate('/court-cases')}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-text-soft hover:text-ink-text mb-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Court Cases
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-[22px] font-serif font-bold text-ink-text">
              {isEdit ? `Edit Court Case — ${initialData.crimeNo}` : 'Register New Court Case'}
            </h2>
            <span className="font-mono text-[13px] font-bold text-[#000E89] bg-[#E8EEF9] border border-[#CBD8EF] px-2.5 py-0.5 rounded-md">
              {previewCrimeNo}
            </span>
          </div>
          <p className="text-[13px] text-ink-text-soft mt-1">
            Official Karnataka Lokayukta case registration: FIR info, accused public officials, trial court, High Court stay, and Supreme Court tracking.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/court-cases')}
            className="btn btn-secondary px-5"
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary px-6 shadow-sm flex items-center gap-2"
            disabled={submitting}
          >
            <Save className="w-4 h-4" />
            {submitting ? 'Saving...' : (isEdit ? 'Save Changes' : 'Register Case')}
          </button>
        </div>
      </div>

      {/* Sticky Quick-Navigation Sub-bar */}
      <div className="sticky top-2 z-20 bg-[#FFFDF7]/95 backdrop-blur-md border border-rule/80 rounded-xl p-2.5 shadow-soft flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-max text-[12.5px]">
          <span className="text-[11px] uppercase font-bold text-ink-text-faint tracking-wider px-2">
            Sections:
          </span>
          <button
            type="button"
            onClick={() => scrollToSection('sec-fir')}
            className="px-3 py-1.5 rounded-lg border border-rule/60 hover:bg-[#FAF6ED] text-ink-text font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span className="font-mono text-brass font-bold">I.</span> FIR & Accused
            <span className="text-[11px] px-1.5 py-0.2 rounded bg-[#E8EEF9] text-[#000E89] font-mono font-bold">
              {caseActSections.filter(a => a.act).length} Acts · {agos.filter(a => a.name).length} AGOs
            </span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('sec-court')}
            className="px-3 py-1.5 rounded-lg border border-rule/60 hover:bg-[#FAF6ED] text-ink-text font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span className="font-mono text-brass font-bold">II.</span> Trial Court
            {courtName && (
              <span className="w-2 h-2 rounded-full bg-forest" title="Court assigned" />
            )}
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('sec-hc')}
            className="px-3 py-1.5 rounded-lg border border-rule/60 hover:bg-[#FAF6ED] text-ink-text font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span className="font-mono text-brass font-bold">III.</span> High Court Stay
            {hcBench ? (
              <span className="text-[10.5px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 font-mono font-bold">
                {hcBench}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('sec-sc')}
            className="px-3 py-1.5 rounded-lg border border-rule/60 hover:bg-[#FAF6ED] text-ink-text font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span className="font-mono text-brass font-bold">IV.</span> Supreme Court
            {scPetitionType && (
              <span className="w-2 h-2 rounded-full bg-forest" title="SC details entered" />
            )}
          </button>
        </div>
        <div className="hidden lg:flex items-center gap-2 min-w-max pr-1">
          <span className="text-[11.5px] text-ink-text-faint font-medium">
            Generated:
          </span>
          <span className="font-mono text-[12px] font-bold text-[#000E89] bg-[#E8EEF9] px-2 py-0.5 rounded border border-[#CBD8EF]">
            {previewCrimeNo}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-brick-bg border border-brick-soft text-brick flex items-start gap-3 shadow-2xs">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          <div className="text-[13px] font-semibold">{errorMsg}</div>
        </div>
      )}

      {/* SECTION I: Case & FIR Details */}
      <Section
        id="sec-fir"
        numeral="I"
        title="Case & FIR Details"
        subtitle="Police wing jurisdiction, crime number generation, FIR particulars, applicable acts/sections, and accused public officials."
        icon={Landmark}
        badge="Core Registration"
      >
        {/* Crime Number Generator Composite Card */}
        <div className="rounded-xl p-4 sm:p-5 bg-gradient-to-br from-[#FAF6EE] via-[#F6F0DF] to-[#EFE7D0] border border-rule shadow-2xs mb-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 mb-4 border-b border-[#E4DCBF]">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#000E89] text-white flex items-center justify-center font-serif font-black text-[18px] shadow-sm flex-shrink-0">
                №
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-ink-text-soft">
                  Official Assigned Crime Number (Cr. No.)
                </div>
                <div className="font-mono text-[19px] sm:text-[21px] font-extrabold text-[#000E89] tracking-wider">
                  {previewCrimeNo}
                </div>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 text-[12px] text-ink-text-soft bg-white/80 backdrop-blur-xs px-3.5 py-2 rounded-lg border border-[#DCD3B8] shadow-2xs">
              <Info className="w-4 h-4 text-brass flex-shrink-0" />
              <span>Format: <strong className="font-mono text-ink-text font-bold">KLA / [District] / [3-digit No] / [Year]</strong></span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. District */}
            <FormField
              label="District Jurisdiction"
              required
              icon={MapPin}
              hint={districtCode ? `Code: ${districtCode}` : undefined}
              tooltip="Police wing district jurisdiction"
            >
              <SearchableSelect
                value={districtId}
                onChange={handleDistrictChange}
                options={districts.map(d => ({
                  value: d.id,
                  label: d.shortName ? `${d.name} (${d.shortName})` : d.name
                }))}
                label="Select District"
                placeholder="Select district..."
                disabled={!canSelectAnyDistrict}
              />
            </FormField>

            {/* 2. Crime Number (3 digits) */}
            <FormField
              label="Cr. No. (3 Digits)"
              required
              icon={Hash}
              hint="001 – 999"
              tooltip="3-digit case serial number"
            >
              <input
                type="text"
                inputMode="numeric"
                maxLength={3}
                placeholder="001"
                className="app-input font-mono font-bold text-center tracking-widest text-[15px]"
                value={crimeNumber}
                onChange={e => {
                  const clean = e.target.value.replace(/\D/g, '').slice(0, 3);
                  setCrimeNumber(clean);
                }}
                onBlur={() => {
                  if (crimeNumber && crimeNumber.length > 0) {
                    setCrimeNumber(crimeNumber.padStart(3, '0'));
                  }
                }}
              />
            </FormField>

            {/* 3. Crime Year (4 digits) */}
            <FormField
              label="Registration Year"
              required
              icon={Calendar}
              hint="YYYY"
              tooltip="4-digit year of FIR registration"
            >
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder={new Date().getFullYear().toString()}
                className="app-input font-mono font-bold text-center tracking-widest text-[15px]"
                value={crimeYear}
                onChange={e => {
                  const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
                  setCrimeYear(clean);
                }}
              />
            </FormField>

            {/* 4. Complainant Name */}
            <FormField
              label="Complainant Name"
              icon={UserCheck}
              hint="Informant"
              tooltip="Person or officer who lodged the complaint"
            >
              <input
                type="text"
                className="app-input"
                placeholder="Name of complainant..."
                value={complainantName}
                onChange={e => setComplainantName(e.target.value)}
              />
            </FormField>
          </div>
        </div>

        {/* FIR Specifics Panel */}
        <SubSectionCard title="FIR Particulars & Investigating Officer" icon={FileText} className="mb-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 5. Date of Registration FIR */}
            <FormField
              label="Date of Registration FIR"
              icon={Calendar}
              tooltip="Date registered in Police Station diary"
            >
              <input
                type="date"
                className="app-input"
                value={firRegDate}
                onChange={e => setFirRegDate(e.target.value)}
              />
            </FormField>

            {/* 6. Type of Case */}
            <FormField
              label="Type of Case"
              icon={Briefcase}
              tooltip="Trap / Disproportionate Assets / Raid / etc."
            >
              <select
                className="app-input"
                value={caseType}
                onChange={e => setCaseType(e.target.value)}
              >
                <option value="">Select Case Type...</option>
                {CASE_TYPES.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </FormField>

            {/* 7. Stage of the Case */}
            <FormField
              label="Stage of the Case"
              icon={Clock}
              tooltip="Investigation / Chargesheet Filed / etc."
            >
              <select
                className="app-input"
                value={caseStage}
                onChange={e => setCaseStage(e.target.value)}
              >
                <option value="">Select Stage...</option>
                {CASE_STAGES.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </FormField>

            {/* 8. IO / Holding IO */}
            <FormField
              label="IO / Holding IO"
              icon={Shield}
              tooltip="Investigating Officer name and rank"
            >
              <input
                type="text"
                className="app-input"
                placeholder="e.g. DySP Manjunath, Lokayukta..."
                value={ioName}
                onChange={e => setIoName(e.target.value)}
              />
            </FormField>
          </div>
        </SubSectionCard>

        {/* Sub-block A: Act & Section Details */}
        <div className="rounded-xl border border-[#DFD5BE] bg-[#FCFAF5] p-4 sm:p-5 shadow-2xs mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-[#E8DFCA]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100/90 border border-amber-300/70 text-amber-900 flex items-center justify-center flex-shrink-0 mt-0.5 shadow-2xs">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h5 className="text-[14.5px] font-serif font-bold text-ink-text">
                    Act & Section Details
                  </h5>
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300/70">
                    {caseActSections.length}/30 entries
                  </span>
                </div>
                <p className="text-[12px] text-ink-text-faint mt-0.5">
                  Select the Act first to automatically filter its corresponding Sections.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddActSection}
              disabled={caseActSections.length >= 30}
              className="btn btn-secondary btn-sm shadow-xs self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-brass" /> Add Act & Section
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#DFD5BE] shadow-2xs bg-white">
            <table className="w-full border-collapse table-fixed">
              <thead>
                <tr className="bg-[#F8F5EE] border-b border-[#E3DAC4]">
                  <th className="py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-12">
                    #
                  </th>
                  <th className="py-3 px-3 text-left text-[11.5px] font-bold uppercase tracking-wider text-ink-text w-[50%]">
                    Act (Master) <span className="text-brick">*</span>
                  </th>
                  <th className="py-3 px-3 text-left text-[11.5px] font-bold uppercase tracking-wider text-ink-text w-[42%]">
                    Section (Master)
                  </th>
                  <th className="py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-14">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAD9]">
                {caseActSections.map((item, idx) => (
                  <tr key={idx} className="hover:bg-[#FDFBF7] transition-colors">
                    <td className="py-3 px-3 text-[12px] font-mono font-bold text-ink-text-soft text-center">
                      <span className="w-6 h-6 rounded-full bg-[#FAF6EE] border border-rule/60 inline-flex items-center justify-center">
                        {idx + 1}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <SearchableSelect
                        className="w-full"
                        value={item.act}
                        onChange={val => handleActSectionChange(idx, 'act', val)}
                        options={[{ value: '', label: 'Select Act...' }, ...acts.map(a => ({ value: a.name, label: a.name }))]}
                        label="Select Act"
                        placeholder="Choose Act (e.g. Prevention of Corruption Act)..."
                      />
                    </td>
                    <td className="py-3 px-3">
                      <SearchableSelect
                        className="w-full"
                        value={item.section}
                        onChange={val => handleActSectionChange(idx, 'section', val)}
                        options={[{ value: '', label: item.act ? 'Select Section...' : 'Select Act first' }, ...getSectionsForAct(item.act)]}
                        label="Select Section"
                        placeholder={item.act ? 'Choose Section (e.g. 7, 13(1)(b))...' : '← Select Act first'}
                      />
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveActSection(idx)}
                        title="Remove this Act & Section entry"
                        className="p-1.5 rounded-lg text-ink-text-faint hover:text-brick hover:bg-brick-bg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Sub-block B: Accused Government Officials (AGO Details) */}
        <div className="rounded-xl border border-[#DFD5BE] bg-[#FCFAF5] p-4 sm:p-5 shadow-2xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-[#E8DFCA]">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-100/90 border border-blue-300/70 text-[#000E89] flex items-center justify-center flex-shrink-0 mt-0.5 shadow-2xs">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h5 className="text-[14.5px] font-serif font-bold text-ink-text">
                    AGO Details (Accused Government Officials)
                  </h5>
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#E8EEF9] text-[#000E89] border border-[#CBD8EF]">
                    {agos.length}/50 officials
                  </span>
                </div>
                <p className="text-[12px] text-ink-text-faint mt-0.5">
                  Enter public servants accused in this case. Selecting Department dynamically filters available Sub-Departments.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddAgo}
              disabled={agos.length >= 50}
              className="btn btn-secondary btn-sm shadow-xs self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#000E89]" /> Add Accused Official
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#DFD5BE] shadow-2xs bg-white">
            <table className="w-full border-collapse table-fixed">
              <thead>
                <tr className="bg-[#F8F5EE] border-b border-[#E3DAC4]">
                  <th className="py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-12">
                    #
                  </th>
                  <th className="py-3 px-3 text-left text-[11.5px] font-bold uppercase tracking-wider text-ink-text w-[25%]">
                    Name of the AGO
                  </th>
                  <th className="py-3 px-3 text-left text-[11.5px] font-bold uppercase tracking-wider text-ink-text w-[22%]">
                    AGO Designation
                  </th>
                  <th className="py-3 px-3 text-left text-[11.5px] font-bold uppercase tracking-wider text-ink-text w-[25%]">
                    Department (Master)
                  </th>
                  <th className="py-3 px-3 text-left text-[11.5px] font-bold uppercase tracking-wider text-ink-text w-[23%]">
                    Sub Department
                  </th>
                  <th className="py-3 px-3 text-center text-[11px] font-bold uppercase tracking-wider text-ink-text-soft w-14">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAD9]">
                {agos.map((ago, idx) => (
                  <tr key={idx} className="hover:bg-[#FDFBF7] transition-colors">
                    <td className="py-3 px-3 text-[12px] font-mono font-bold text-ink-text-soft text-center">
                      <span className="w-6 h-6 rounded-full bg-[#FAF6EE] border border-rule/60 inline-flex items-center justify-center">
                        {idx + 1}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="text"
                        className="app-input py-2 px-3 text-[13px] w-full"
                        placeholder="e.g. Sri Ramesh Kumar..."
                        value={ago.name}
                        onChange={e => handleAgoChange(idx, 'name', e.target.value)}
                      />
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="text"
                        className="app-input py-2 px-3 text-[13px] w-full"
                        placeholder="e.g. Village Accountant / AEE..."
                        value={ago.designation}
                        onChange={e => handleAgoChange(idx, 'designation', e.target.value)}
                      />
                    </td>
                    <td className="py-3 px-3">
                      <SearchableSelect
                        className="w-full"
                        value={ago.department}
                        onChange={val => handleAgoChange(idx, 'department', val)}
                        options={[{ value: '', label: 'Select Department...' }, ...departments.map(d => ({ value: d.name, label: d.name }))]}
                        label="Department"
                        placeholder="Select department..."
                      />
                    </td>
                    <td className="py-3 px-3">
                      <SearchableSelect
                        className="w-full"
                        value={ago.subDepartment}
                        onChange={val => handleAgoChange(idx, 'subDepartment', val)}
                        options={[{ value: '', label: ago.department ? 'Select Sub Dept...' : 'Select department first' }, ...getSubDeptOptions(ago.department)]}
                        label="Sub Department"
                        placeholder={ago.department ? 'Select sub department...' : '← Select dept first'}
                      />
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveAgo(idx)}
                        title="Remove this Accused Official"
                        className="p-1.5 rounded-lg text-ink-text-faint hover:text-brick hover:bg-brick-bg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      {/* SECTION II: Court Details */}
      <Section
        id="sec-court"
        numeral="II"
        title="Court Details (Designated Trial Court)"
        subtitle="Special Court for Lokayukta cases, designated Special Public Prosecutor (Spl PP), and CC Number."
        icon={Landmark}
        badge={courtName ? "Court Assigned" : "Trial Stage"}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Court Name (Master - Cascading by District) */}
          <div className="sm:col-span-2 lg:col-span-2">
            <FormField
              label="Court Name (Master)"
              icon={Building2}
              hint={districtId ? `${filteredCourts.length} courts in district` : "Select district first"}
              tooltip="Designated Lokayukta Special Court for trial"
            >
              <SearchableSelect
                value={courtName}
                onChange={handleCourtChange}
                options={courtOptions}
                label="Select Court Name"
                placeholder={!districtId ? "← Please select district in Section I first..." : "Select Court..."}
                disabled={!districtId}
              />
            </FormField>
          </div>

          {/* 2. Name of the Spl PP (Master - Cascading by Court) */}
          <div className="sm:col-span-2 lg:col-span-2">
            <FormField
              label="Name of the Spl PP (Master)"
              icon={UserCheck}
              hint={courtName ? `${filteredSppList.length} prosecutors linked` : "Select court first"}
              tooltip="Special Public Prosecutor appointed for this court"
            >
              <SearchableSelect
                value={sppName}
                onChange={setSppName}
                options={sppOptions}
                label="Select Spl PP"
                placeholder={!courtName ? "← Please select court first..." : "Select Spl PP..."}
                disabled={!courtName}
              />
            </FormField>
          </div>

          {/* 3. CC No (6 digits) */}
          <div className="sm:col-span-2 lg:col-span-2">
            <FormField
              label="CC No. (Calendar Case Number)"
              icon={Hash}
              hint="Max 6 digits"
              tooltip="Official trial court calendar case number"
            >
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="e.g. 123456"
                className="app-input font-mono font-bold tracking-wider"
                value={ccNo}
                onChange={e => setCcNo(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </FormField>
          </div>
        </div>
      </Section>

      {/* SECTION III: Hon'ble High Court — Stay Details */}
      <Section
        id="sec-hc"
        numeral="III"
        title="Hon'ble High Court — Stay Details"
        subtitle="High Court writ/criminal petitions, stay orders, hearing schedules, counsel details, and CLC legal opinion."
        icon={Scale}
        badge={hcBench ? `Bench: ${hcBench}` : undefined}
      >
        <div className="space-y-5">
          {/* Sub-card 1: Bench & Petition */}
          <SubSectionCard title="1. High Court Bench & Petition Filing" icon={Landmark}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <FormField label="High Court Bench" icon={Building2} tooltip="Jurisdictional High Court bench">
                <select
                  className="app-input"
                  value={hcBench}
                  onChange={e => setHcBench(e.target.value)}
                >
                  <option value="">Select Bench...</option>
                  {HC_BENCHES.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Court Hall" icon={Hash} hint="6 digits" tooltip="Hearing courtroom number">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="e.g. 000004"
                  className="app-input font-mono"
                  value={hcCourtHall}
                  onChange={e => setHcCourtHall(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </FormField>

              <FormField label="Petition Type" tooltip="CRLP / WP / etc.">
                <select
                  className="app-input"
                  value={hcPetitionType}
                  onChange={e => setHcPetitionType(e.target.value)}
                >
                  <option value="">Select Type...</option>
                  {HC_PETITION_TYPES.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Petition No." icon={Hash} hint="6 digits" tooltip="High court filing number">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="e.g. 012345"
                  className="app-input font-mono font-bold"
                  value={hcPetitionNo}
                  onChange={e => setHcPetitionNo(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </FormField>

              <FormField label="Date of Petition" icon={Calendar} tooltip="Date petition was instituted">
                <input
                  type="date"
                  className="app-input"
                  value={hcPetitionDate}
                  onChange={e => setHcPetitionDate(e.target.value)}
                />
              </FormField>
            </div>
          </SubSectionCard>

          {/* Sub-card 2: Stay Orders & Proceedings */}
          <SubSectionCard title="2. Stay Orders & Proceedings Tracking" icon={Clock}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <FormField label="Date of Stay" icon={Calendar} tooltip="Date stay order was granted">
                <input
                  type="date"
                  className="app-input"
                  value={hcStayDate}
                  onChange={e => setHcStayDate(e.target.value)}
                />
              </FormField>

              <FormField label="Stay Type (Master)" tooltip="Scope of the stay order">
                <SearchableSelect
                  value={hcStayType}
                  onChange={setHcStayType}
                  options={[{ value: '', label: 'Select Stay Type...' }, ...stayTypes.map(s => ({ value: s.name, label: s.name }))]}
                  label="Select Stay Type"
                  placeholder="Select stay type..."
                />
              </FormField>

              <FormField label="Orders of the Court" tooltip="Current status of stay">
                <select
                  className="app-input"
                  value={hcCourtOrders}
                  onChange={e => setHcCourtOrders(e.target.value)}
                >
                  <option value="">Pending / In Force</option>
                  {HC_COURT_ORDERS.map(o => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Next Hearing Date" icon={Calendar} tooltip="Upcoming date listed before court">
                <input
                  type="date"
                  className="app-input"
                  value={hcNextHearingDate}
                  onChange={e => setHcNextHearingDate(e.target.value)}
                />
              </FormField>

              <FormField label="Info Given to IO by Counsel" icon={Calendar} tooltip="Date advocate communicated stay order">
                <input
                  type="date"
                  className="app-input"
                  value={hcCounselInformedDate}
                  onChange={e => setHcCounselInformedDate(e.target.value)}
                />
              </FormField>

              <FormField label="Date of Parawise Remarks by IO" icon={Calendar} tooltip="Date IO submitted factual remarks">
                <input
                  type="date"
                  className="app-input"
                  value={hcParawiseRemarksDate}
                  onChange={e => setHcParawiseRemarksDate(e.target.value)}
                />
              </FormField>
            </div>
          </SubSectionCard>

          {/* Sub-card 3: Parties, Counsel & Central Legal Cell */}
          <SubSectionCard title="3. Parties, Counsel Representation & Central Legal Cell (CLC)" icon={Users}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <FormField label="Petitioner Name" icon={User} tooltip="Name of petitioner seeking stay">
                <input
                  type="text"
                  className="app-input"
                  placeholder="Petitioner name..."
                  value={hcPetitionerName}
                  onChange={e => setHcPetitionerName(e.target.value)}
                />
              </FormField>

              <FormField label="Respondents" tooltip="Opposing parties">
                <select
                  className="app-input"
                  value={hcRespondents}
                  onChange={e => setHcRespondents(e.target.value)}
                >
                  <option value="">Select Respondent...</option>
                  {HC_RESPONDENTS.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Name of the Counsel" icon={Shield} tooltip="Special counsel appearing for Lokayukta">
                <input
                  type="text"
                  className="app-input"
                  placeholder="Advocate / Counsel name..."
                  value={hcCounselName}
                  onChange={e => setHcCounselName(e.target.value)}
                />
              </FormField>

              <FormField label="Intimation to CLC by Counsel" icon={Calendar} tooltip="Date matter was reported to CLC">
                <input
                  type="date"
                  className="app-input"
                  value={hcClcIntimationDate}
                  onChange={e => setHcClcIntimationDate(e.target.value)}
                />
              </FormField>

              <FormField label="Opinion of CLC" tooltip="CLC legal opinion on the case">
                <select
                  className="app-input"
                  value={hcClcOpinion}
                  onChange={e => setHcClcOpinion(e.target.value)}
                >
                  <option value="">Select Opinion...</option>
                  {CLC_OPINIONS.map(op => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Opinion Date" icon={Calendar} tooltip="Date CLC rendered opinion">
                <input
                  type="date"
                  className="app-input"
                  value={hcClcOpinionDate}
                  onChange={e => setHcClcOpinionDate(e.target.value)}
                />
              </FormField>
            </div>
          </SubSectionCard>
        </div>
      </Section>

      {/* SECTION IV: Hon'ble Supreme Court Detail */}
      <Section
        id="sec-sc"
        numeral="IV"
        title="Hon'ble Supreme Court Detail"
        subtitle="Special Leave Petition (SLP) or Criminal Diary details, hearings, court orders, and counsel representation."
        icon={Gavel}
        badge={scPetitionType ? `SC: ${scPetitionType}` : undefined}
      >
        <div className="space-y-5">
          {/* Sub-card 1: Petition & Hearing Details */}
          <SubSectionCard title="1. Supreme Court Petition & Hearing Details" icon={FileText}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <FormField label="Petition Type" tooltip="SLP (Crl) / Criminal Appeal / Diary No">
                <select
                  className="app-input"
                  value={scPetitionType}
                  onChange={e => setScPetitionType(e.target.value)}
                >
                  <option value="">Select Type...</option>
                  {SC_PETITION_TYPES.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </FormField>

              <FormField label="Petition No. / Diary No." icon={Hash} tooltip="Apex court diary or petition number">
                <input
                  type="text"
                  className="app-input font-mono font-bold"
                  placeholder="e.g. SLP (Crl) 1234/2026"
                  value={scPetitionNo}
                  onChange={e => setScPetitionNo(e.target.value)}
                />
              </FormField>

              <FormField label="Date of Petition" icon={Calendar} tooltip="Date filed in Supreme Court">
                <input
                  type="date"
                  className="app-input"
                  value={scPetitionDate}
                  onChange={e => setScPetitionDate(e.target.value)}
                />
              </FormField>

              <FormField label="Hearing Date" icon={Calendar} tooltip="Scheduled hearing date before SC Bench">
                <input
                  type="date"
                  className="app-input"
                  value={scHearingDate}
                  onChange={e => setScHearingDate(e.target.value)}
                />
              </FormField>

              <div className="sm:col-span-2 lg:col-span-4">
                <FormField label="Orders of the Court" tooltip="Directives, notice issuance, stay grant or disposal orders">
                  <input
                    type="text"
                    className="app-input"
                    placeholder="e.g. Notice issued, Interim relief granted, Dismissed..."
                    value={scCourtOrders}
                    onChange={e => setScCourtOrders(e.target.value)}
                  />
                </FormField>
              </div>
            </div>
          </SubSectionCard>

          {/* Sub-card 2: Parties & Counsel */}
          <SubSectionCard title="2. Parties & Counsel Representation" icon={Users}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <FormField label="Petitioner Name" icon={User} tooltip="Name of petitioner before Supreme Court">
                <input
                  type="text"
                  className="app-input"
                  placeholder="Petitioner name..."
                  value={scPetitionerName}
                  onChange={e => setScPetitionerName(e.target.value)}
                />
              </FormField>

              <FormField label="Respondents" tooltip="Opposing parties before Supreme Court">
                <input
                  type="text"
                  className="app-input"
                  placeholder="e.g. State of Karnataka / Lokayukta Police..."
                  value={scRespondents}
                  onChange={e => setScRespondents(e.target.value)}
                />
              </FormField>

              <FormField label="Name of the Counsel" icon={Shield} tooltip="Advocate-on-Record / Senior Counsel appearing">
                <input
                  type="text"
                  className="app-input"
                  placeholder="SC Advocate / AOR name..."
                  value={scCounselName}
                  onChange={e => setScCounselName(e.target.value)}
                />
              </FormField>
            </div>
          </SubSectionCard>
        </div>
      </Section>

      {/* Bottom Sticky Action Footer */}
      <div className="sticky bottom-3 z-30 flex items-center justify-between p-4 bg-[#FFFDF7]/95 backdrop-blur-md border border-rule/80 rounded-xl shadow-card">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/court-cases')}
            className="btn btn-secondary px-5 cursor-pointer"
            disabled={submitting}
          >
            Cancel
          </button>
          <span className="hidden sm:inline-block text-[12px] text-ink-text-faint font-medium">
            All fields are verified and validated before submission.
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden md:inline-block font-mono text-[13px] text-[#000E89] font-bold bg-[#E8EEF9] border border-[#CBD8EF] px-2.5 py-1 rounded-lg">
            {previewCrimeNo}
          </span>
          <button
            type="submit"
            className="btn btn-primary px-6 shadow-sm flex items-center gap-2 cursor-pointer"
            disabled={submitting}
          >
            <Save className="w-4 h-4" />
            {submitting ? 'Saving...' : (isEdit ? 'Save Changes' : 'Register Court Case')}
          </button>
        </div>
      </div>
    </form>
  );
}
