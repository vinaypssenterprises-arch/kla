import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, AlertCircle, Landmark, Plus, Trash2, Scale, Gavel } from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { useToast } from '../components/ui/ToastProvider';
import { apiFetch } from '../lib/api';
import {
  HC_BENCHES,
  CASE_TYPES,
  CASE_STAGES,
  HC_PETITION_TYPES,
  HC_COURT_ORDERS,
  CLC_OPINIONS,
  SC_PETITION_TYPES,
  parseCrimeNo,
  formatCrimeNo
} from '../lib/courtCases';

// Case numbers like 1250/2024 or 101887-2023: letters, digits and / - . ( ) only
const onlyCaseNo = (v) => v.replace(/[^A-Za-z0-9/\-.() ]/g, '').slice(0, 20);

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
  const [officers, setOfficers] = useState([]);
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
      apiFetch('/officers?all=true&forSelect=true')
        .then(r => r.json())
        .then(d => {
          const list = Array.isArray(d?.data) ? d.data : (Array.isArray(d) ? d : []);
          setOfficers(list.filter(o => o.isActive));
        }),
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
      officers={officers}
    />
  );
}

// Numbered card for each part of the form (I–IV)
function Section({ id, step, title, subtitle, icon: Icon, children }) {
  return (
    <section id={id} className="scroll-mt-24 bg-[#FFFDF7] border border-rule rounded-xl shadow-soft">
      <header className="flex items-center gap-3.5 px-5 lg:px-7 py-4 border-b border-rule/70 bg-[#FAF6ED] rounded-t-xl">
        <span className="w-9 h-9 rounded-lg bg-[#000E89] text-white flex items-center justify-center font-serif font-semibold text-[14px] shadow-sm flex-shrink-0">
          {step}
        </span>
        <div className="min-w-0">
          <h3 className="text-[17px] font-serif font-semibold text-ink-text leading-tight">{title}</h3>
          {subtitle && <p className="text-[12.5px] text-ink-text-soft mt-0.5">{subtitle}</p>}
        </div>
        {Icon && <Icon className="ml-auto w-5 h-5 text-ink-text-faint flex-shrink-0 hidden sm:block" />}
      </header>
      <div className="px-5 lg:px-7 py-6 space-y-7">{children}</div>
    </section>
  );
}

// Small labelled group of related fields inside a section
function Group({ title, hint, action, children }) {
  return (
    <div>
      <div className="flex items-end justify-between gap-3 mb-3 pb-2 border-b border-dashed border-rule/80 flex-wrap">
        <div>
          <h4 className="font-sans text-[11.5px] font-semibold uppercase tracking-[0.09em] text-brass">{title}</h4>
          {hint && <p className="text-[12px] text-ink-text-soft mt-0.5">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function Field({ label, required, hint, help, className = '', labelClassName = '', children }) {
  return (
    <div className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
      <div className="flex items-baseline justify-between gap-2">
        <label className={`text-[13px] font-semibold text-ink-text ${labelClassName}`}>
          {label}
          {required && <span className="text-brick ml-0.5" title="Required">*</span>}
        </label>
        {hint && <span className="text-[11px] text-ink-text-faint whitespace-nowrap">{hint}</span>}
      </div>
      {children}
      {help && <p className="text-[11.5px] text-ink-text-faint leading-snug">{help}</p>}
    </div>
  );
}

const RowNumber = ({ n }) => (
  <span className="inline-flex w-6 h-6 rounded-full bg-[#F2EDE2] text-[11px] font-semibold text-ink-text-soft items-center justify-center">{n}</span>
);

const RemoveRowButton = ({ onClick, label }) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className="p-1.5 rounded-lg text-ink-text-faint hover:text-brick hover:bg-brick-bg transition-colors"
  >
    <Trash2 className="w-4 h-4" />
  </button>
);

const AddRowButton = ({ onClick, disabled, label }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="mt-2.5 w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-dashed border-[#B7A876] text-[13px] font-medium text-[#000E89] bg-white/60
      hover:bg-[#EEF2FB] hover:border-[#000E89]/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
  >
    <Plus className="w-4 h-4" /> {label}
  </button>
);

function CourtCaseFormInner({
  initialData,
  districts,
  acts,
  actSections,
  courtNames,
  sppList,
  stayTypes,
  departments,
  subDepartments,
  officers = []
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
  const [caseStage, setCaseStage] = useState(
    initialData?.caseStage === 'Stay' ? '' : (initialData?.caseStage || '')
  );
  const [isCaseStay, setIsCaseStay] = useState(() => {
    if (initialData?.isCaseStay === 'Yes' || initialData?.isCaseStay === 'No') {
      return initialData.isCaseStay;
    }
    if (isEdit) {
      const hasHcData = !!(
        initialData?.hcBench ||
        initialData?.hcPetitionNo ||
        initialData?.wpCrlpNo ||
        initialData?.hcStayDate ||
        initialData?.stayDate ||
        initialData?.hcStayType ||
        initialData?.stayType ||
        initialData?.caseStage === 'Stay'
      );
      return hasHcData ? 'Yes' : 'No';
    }
    return '';
  });
  const [ccNo, setCcNo] = useState(initialData?.ccNo || '');
  const [ioName, setIoName] = useState(initialData?.ioName || '');
  const [ioDesignation, setIoDesignation] = useState(initialData?.ioDesignation || '');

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
  const [petitionerAppealToSc, setPetitionerAppealToSc] = useState(() => {
    if (initialData?.petitionerAppealToSc === 'Yes' || initialData?.petitionerAppealToSc === 'No') {
      return initialData.petitionerAppealToSc;
    }
    if (isEdit) {
      const hasScData = !!(
        initialData?.scPetitionType ||
        initialData?.scPetitionNo ||
        initialData?.slpNo ||
        initialData?.scPetitionDate ||
        initialData?.scPetitionerName
      );
      if (hasScData && initialData?.hcClcOpinion !== 'Fit') {
        return 'Yes';
      }
    }
    return '';
  });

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
    setIoName('');
    setIoDesignation('');
  };

  // Options for IO / Holding IO Name based on selected District (without Old Officer)
  const ioOfficerOptions = useMemo(() => {
    if (!districtId) return [];
    const matching = officers.filter(o => o.districtId === districtId && o.isActive);
    const opts = matching.map(o => {
      const isVacant = !o.name || o.workingStatus === 'Vacant' || o.name.trim().toLowerCase() === 'vacant';
      return {
        value: isVacant ? `Vacant (${o.designation})` : o.name,
        label: isVacant ? `Vacant (${o.designation})` : `${o.name} (${o.designation})`,
        designation: o.designation
      };
    });
    if (ioName && !opts.some(o => o.value === ioName)) {
      opts.unshift({ value: ioName, label: ioName, designation: ioDesignation || '' });
    }
    return opts;
  }, [officers, districtId, ioName, ioDesignation]);

  const handleIoOfficerChange = (selectedName) => {
    setIoName(selectedName);
    if (!selectedName) {
      setIoDesignation('');
      return;
    }
    const matched = ioOfficerOptions.find(o => o.value === selectedName);
    setIoDesignation(matched?.designation || '');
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

  // Conditional section visibility rules
  const showCourtDetails = caseStage === 'PT';
  const showHighCourt = isCaseStay === 'Yes';
  const showSupremeCourt = showHighCourt && (hcClcOpinion === 'Fit' || petitionerAppealToSc === 'Yes');

  const sectionSteps = useMemo(() => {
    const numerals = ['I', 'II', 'III', 'IV'];
    let idx = 1; // Section I is always Case & FIR Details
    const court = showCourtDetails ? numerals[idx++] : null;
    const hc = showHighCourt ? numerals[idx++] : null;
    const sc = showSupremeCourt ? numerals[idx++] : null;
    return { fir: 'I', court, hc, sc };
  }, [showCourtDetails, showHighCourt, showSupremeCourt]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!districtId) {
      setErrorMsg('District is required.');
      return;
    }
    if (!crimeNumber || !crimeNumber.trim()) {
      setErrorMsg('3-digit Crime Number is required (e.g. 001).');
      return;
    }
    if (!crimeYear || crimeYear.trim().length !== 4) {
      setErrorMsg('4-digit Year is required in YYYY format (e.g. 2026).');
      return;
    }
    if (!isCaseStay) {
      setErrorMsg('Please select whether the case is Stay (YES / NO).');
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
      courtName: showCourtDetails ? (courtName || null) : null,
      sppName: showCourtDetails ? (sppName || null) : null,
      caseStage: caseStage || null,
      isCaseStay,
      ccNo: showCourtDetails ? (ccNo.trim() || null) : null,
      ioName: ioName.trim() || null,
      ioDesignation: ioDesignation.trim() || null,

      // Act & Sections
      actSections: validActSections,

      // AGOs
      agos: validAgos,

      // High Court (only when Is the Case is Stay === YES)
      hcBench: showHighCourt ? (hcBench || null) : null,
      hcCourtHall: showHighCourt ? (hcCourtHall.trim() || null) : null,
      hcPetitionType: showHighCourt ? (hcPetitionType || null) : null,
      hcPetitionNo: showHighCourt ? (hcPetitionNo.trim() || null) : null,
      hcPetitionDate: showHighCourt ? (hcPetitionDate || null) : null,
      hcStayDate: showHighCourt ? (hcStayDate || null) : null,
      hcStayType: showHighCourt ? (hcStayType || null) : null,
      hcCounselInformedDate: showHighCourt ? (hcCounselInformedDate || null) : null,
      hcPetitionerName: showHighCourt ? (hcPetitionerName.trim() || null) : null,
      hcRespondents: showHighCourt ? (hcRespondents || null) : null,
      hcParawiseRemarksDate: showHighCourt ? (hcParawiseRemarksDate || null) : null,
      hcNextHearingDate: showHighCourt ? (hcNextHearingDate || null) : null,
      hcCourtOrders: showHighCourt ? (hcCourtOrders || null) : null,
      hcCounselName: showHighCourt ? (hcCounselName.trim() || null) : null,
      hcClcIntimationDate: showHighCourt ? (hcClcIntimationDate || null) : null,
      hcClcOpinion: showHighCourt ? (hcClcOpinion || null) : null,
      hcClcOpinionDate: showHighCourt ? (hcClcOpinionDate || null) : null,
      petitionerAppealToSc: showHighCourt ? (petitionerAppealToSc || null) : null,

      // Supreme Court (only when High Court is shown AND (CLC Opinion === Fit OR Petitioner Appeal === YES))
      scPetitionType: showSupremeCourt ? (scPetitionType || null) : null,
      scPetitionNo: showSupremeCourt ? (scPetitionNo.trim() || null) : null,
      scPetitionDate: showSupremeCourt ? (scPetitionDate || null) : null,
      scPetitionerName: showSupremeCourt ? (scPetitionerName.trim() || null) : null,
      scRespondents: showSupremeCourt ? (scRespondents.trim() || null) : null,
      scHearingDate: showSupremeCourt ? (scHearingDate || null) : null,
      scCourtOrders: showSupremeCourt ? (scCourtOrders.trim() || null) : null,
      scCounselName: showSupremeCourt ? (scCounselName.trim() || null) : null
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

  const today = new Date().toISOString().slice(0, 10);
  const filledActs = caseActSections.filter(as => as.act || as.section).length;
  const filledAgos = agos.filter(a => a.name || a.designation || a.department).length;

  const thClass = 'py-2.5 px-3 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-text-soft';

  return (
    <form onSubmit={handleSubmit} className="space-y-5 w-full pb-2">
      {/* Page header */}
      <div className="bg-[#FFFDF7] border border-rule rounded-xl shadow-soft">
        <div className="flex items-start justify-between flex-wrap gap-4 p-5 lg:px-7">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => navigate('/court-cases')}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-text-soft hover:text-ink-text mb-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Court Cases
            </button>
            <h2 className="text-[22px] font-serif font-semibold text-ink-text leading-tight">
              {isEdit ? 'Edit Court Case' : 'Register New Court Case'}
            </h2>
            <p className="text-[13px] text-ink-text-soft mt-1">
              {isEdit
                ? <>Updating <span className="font-mono font-semibold text-[#000E89]">{initialData.crimeNo}</span></>
                : 'Fill the sections in order. Only fields marked * are required — everything else can be added later.'}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={() => navigate('/court-cases')} className="btn btn-secondary" disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Save className="w-4 h-4" />
              {submitting ? 'Saving…' : (isEdit ? 'Save Changes' : 'Register Court Case')}
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-brick-bg border border-brick-soft text-brick flex items-start gap-2.5" role="alert">
          <AlertCircle className="w-[18px] h-[18px] flex-shrink-0 mt-0.5" />
          <div className="text-[13px] font-medium">{errorMsg}</div>
        </div>
      )}

      {/* ── I. Case & FIR Details ── */}
      <Section id="cc-fir" step="I" title="Case & FIR Details" subtitle="Crime registration, acts & sections, accused officials and investigation status." icon={Landmark}>
        <Group title="Crime Registration">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <Field label="District" required hint={districtCode ? `Code: ${districtCode}` : undefined}>
              <SearchableSelect
                value={districtId}
                onChange={handleDistrictChange}
                options={districts.map(d => ({ value: d.id, label: d.shortName ? `${d.name} (${d.shortName})` : d.name }))}
                label="Select District"
                placeholder="Select district"
                disabled={!canSelectAnyDistrict}
              />
            </Field>

            <Field label="Crime Number" required hint="3 digits · 001–999">
              <input
                type="text"
                inputMode="numeric"
                maxLength={3}
                placeholder="001"
                className="app-input font-mono tracking-[0.2em] text-center"
                value={crimeNumber}
                onChange={e => setCrimeNumber(e.target.value.replace(/\D/g, '').slice(0, 3))}
                onBlur={() => { if (crimeNumber) setCrimeNumber(crimeNumber.padStart(3, '0')); }}
              />
            </Field>

            <Field label="Crime Year" required hint="YYYY">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder={new Date().getFullYear().toString()}
                className="app-input font-mono tracking-[0.2em] text-center"
                value={crimeYear}
                onChange={e => setCrimeYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
            </Field>

            {/* Generated Cr. No. */}
            <div className="flex flex-col gap-1.5 min-w-0">
              <span className="text-[13px] font-semibold text-ink-text">Generated Cr. No.</span>
              <div className="h-full min-h-[46px] rounded-lg border border-[#CBD8EF] bg-[#EEF2FB] px-3.5 flex items-center" title="Format: KLA / District Code / Number / Year">
                <span className="font-mono text-[14.5px] font-semibold text-[#000E89] tracking-wide truncate">{previewCrimeNo}</span>
              </div>
            </div>
          </div>
        </Group>

        <Group title="FIR Details">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <Field label="Date of FIR Registration">
              <input type="date" max={today} className="app-input" value={firRegDate} onChange={e => setFirRegDate(e.target.value)} />
            </Field>
            <Field label="Type of Case">
              <select className="app-input" value={caseType} onChange={e => setCaseType(e.target.value)}>
                <option value="">Select case type</option>
                {CASE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Complainant Name" className="sm:col-span-2">
              <input type="text" className="app-input" placeholder="Full name of the complainant" value={complainantName} onChange={e => setComplainantName(e.target.value)} />
            </Field>
          </div>
        </Group>

        <Group
          title="Acts & Sections"
          hint="Each Act invoked in the FIR with its section. Pick the Act first — its sections load automatically."
          action={<span className="text-[11.5px] text-ink-text-faint">{filledActs} added · max 30</span>}
        >
          <div className="overflow-x-auto rounded-lg border border-rule/80">
            <table className="w-full min-w-[640px] border-collapse bg-white table-fixed">
              <thead>
                <tr className="bg-[#F8F5EE] border-b border-rule/70">
                  <th className={`${thClass} w-12 !text-center`}>#</th>
                  <th className={`${thClass} w-[52%]`}>Act</th>
                  <th className={thClass}>Section</th>
                  <th className={`${thClass} w-14`}><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAD9]">
                {caseActSections.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 px-3 text-center"><RowNumber n={idx + 1} /></td>
                    <td className="py-2.5 px-3">
                      <SearchableSelect
                        className="w-full"
                        value={item.act}
                        onChange={val => handleActSectionChange(idx, 'act', val)}
                        options={[{ value: '', label: 'Select Act' }, ...acts.map(a => ({ value: a.name, label: a.name }))]}
                        label="Select Act"
                        placeholder="Select act"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <SearchableSelect
                        className="w-full"
                        value={item.section}
                        onChange={val => handleActSectionChange(idx, 'section', val)}
                        options={[{ value: '', label: 'Select Section' }, ...getSectionsForAct(item.act)]}
                        label="Select Section"
                        placeholder={item.act ? 'Select section' : 'Select act first'}
                        disabled={!item.act}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <RemoveRowButton onClick={() => handleRemoveActSection(idx)} label={`Remove act & section row ${idx + 1}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <AddRowButton onClick={handleAddActSection} disabled={caseActSections.length >= 30} label="Add another Act & Section" />
        </Group>

        <Group
          title="Accused Government Officials (AGO)"
          hint="Public servants named in the FIR. Department and sub-department come from the masters."
          action={<span className="text-[11.5px] text-ink-text-faint">{filledAgos} added · max 50</span>}
        >
          <div className="overflow-x-auto rounded-lg border border-rule/80">
            <table className="w-full min-w-[920px] border-collapse bg-white table-fixed">
              <thead>
                <tr className="bg-[#F8F5EE] border-b border-rule/70">
                  <th className={`${thClass} w-12 !text-center`}>#</th>
                  <th className={`${thClass} w-[24%]`}>Name of the AGO</th>
                  <th className={`${thClass} w-[20%]`}>Designation</th>
                  <th className={`${thClass} w-[25%]`}>Department</th>
                  <th className={thClass}>Sub Department</th>
                  <th className={`${thClass} w-14`}><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAD9]">
                {agos.map((ago, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 px-3 text-center"><RowNumber n={idx + 1} /></td>
                    <td className="py-2.5 px-3">
                      <input type="text" className="app-input" placeholder="Full name" value={ago.name} onChange={e => handleAgoChange(idx, 'name', e.target.value)} />
                    </td>
                    <td className="py-2.5 px-3">
                      <input type="text" className="app-input" placeholder="e.g. Village Accountant" value={ago.designation} onChange={e => handleAgoChange(idx, 'designation', e.target.value)} />
                    </td>
                    <td className="py-2.5 px-3">
                      <SearchableSelect
                        className="w-full"
                        value={ago.department}
                        onChange={val => handleAgoChange(idx, 'department', val)}
                        options={[{ value: '', label: 'Select Department' }, ...departments.map(d => ({ value: d.name, label: d.name }))]}
                        label="Department"
                        placeholder="Select department"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <SearchableSelect
                        className="w-full"
                        value={ago.subDepartment}
                        onChange={val => handleAgoChange(idx, 'subDepartment', val)}
                        options={[{ value: '', label: 'Select Sub Department' }, ...getSubDeptOptions(ago.department)]}
                        label="Sub Department"
                        placeholder={ago.department ? 'Select sub department' : 'Select department first'}
                        disabled={!ago.department}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <RemoveRowButton onClick={() => handleRemoveAgo(idx)} label={`Remove AGO row ${idx + 1}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <AddRowButton onClick={handleAddAgo} disabled={agos.length >= 50} label="Add another official" />
        </Group>

        <Group title="Investigation Status" hint="Investigating officer, current stage of the case, and stay status.">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <Field
              label="IO / Holding IO (Officer Name)"
              help={!districtId ? 'Select district above to list officers.' : 'Selecting an officer auto-fills their rank.'}
            >
              <SearchableSelect
                value={ioName}
                onChange={handleIoOfficerChange}
                options={ioOfficerOptions}
                label="Select IO / Holding IO"
                placeholder={!districtId ? 'Select district first' : (ioOfficerOptions.length === 0 ? 'No officers in district' : 'Select officer name')}
                disabled={!districtId}
              />
            </Field>
            <Field
              label="IO / Holding IO (Officer Rank)"
              help="Auto-filled from selected officer (read-only)."
            >
              <input
                type="text"
                readOnly
                tabIndex={-1}
                value={ioDesignation}
                placeholder={!districtId ? 'Select district first' : 'Select officer name first'}
                title={ioDesignation || 'Auto-filled when officer name is selected'}
                className="app-input bg-[#F3EFE6] text-ink-text font-semibold cursor-not-allowed select-none border-rule/80"
              />
            </Field>
            <Field label="Stage of the Case" help="Select PT to enter trial court details.">
              <select className="app-input" value={caseStage} onChange={e => setCaseStage(e.target.value)}>
                <option value="">Select stage</option>
                {CASE_STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                {caseStage && caseStage !== 'Stay' && !CASE_STAGES.includes(caseStage) && (
                  <option value={caseStage}>{caseStage} (current)</option>
                )}
              </select>
            </Field>
            <Field
              label="Is the Case is Stay"
              required
              labelClassName="!font-extrabold text-[13.5px] text-ink-text"
              help="Select YES to enter Stay & Hon'ble High Court details."
            >
              <select
                className="app-input font-bold"
                value={isCaseStay}
                onChange={e => setIsCaseStay(e.target.value)}
                required
              >
                <option value="">Select YES / NO</option>
                <option value="Yes">YES</option>
                <option value="No">NO</option>
              </select>
            </Field>
          </div>

          {showHighCourt && (
            <div className="mt-5 p-4 lg:p-5 rounded-xl border border-[#DFCE9F] bg-[#FAF6ED]/80">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-brass mb-3 pb-1.5 border-b border-dashed border-rule/80">
                Stay Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 gap-y-4">
                <Field label="Date of Stay">
                  <input type="date" max={today} className="app-input bg-white" value={hcStayDate} onChange={e => setHcStayDate(e.target.value)} />
                </Field>
                <Field label="Stay Type">
                  <SearchableSelect
                    value={hcStayType}
                    onChange={setHcStayType}
                    options={[{ value: '', label: 'Select Stay Type' }, ...stayTypes.map(s => ({ value: s.name, label: s.name }))]}
                    label="Select Stay Type"
                    placeholder="Select Stay Type"
                  />
                </Field>
                <Field label="Info Given to IO by Counsel" help="Date the counsel informed the IO about the stay.">
                  <input type="date" max={today} className="app-input bg-white" value={hcCounselInformedDate} onChange={e => setHcCounselInformedDate(e.target.value)} />
                </Field>
              </div>
            </div>
          )}
        </Group>
      </Section>

      {/* ── Court Details (Visible only when Stage of the Case === PT) ── */}
      {showCourtDetails && (
        <Section id="cc-court" step={sectionSteps.court} title="Court Details" subtitle="Trial court, Special Public Prosecutor and CC number." icon={Landmark}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <Field
              label="Court Name"
              className="sm:col-span-2"
              hint={districtId && filteredCourts.length > 0 ? `${filteredCourts.length} court${filteredCourts.length === 1 ? '' : 's'} in district` : undefined}
              help={!districtId ? 'Select the district in Section I to see its courts.' : undefined}
            >
              <SearchableSelect
                value={courtName}
                onChange={handleCourtChange}
                options={courtOptions}
                label="Select Court Name"
                placeholder={!districtId ? 'Select district first' : 'Select court'}
                disabled={!districtId}
              />
            </Field>
            <Field
              label="Name of the Spl PP"
              hint={filteredSppList.length > 1 ? `${filteredSppList.length} prosecutors` : undefined}
              help={courtName && filteredSppList.length === 1 ? 'Filled automatically — only one Spl PP for this court.' : undefined}
            >
              <SearchableSelect
                value={sppName}
                onChange={setSppName}
                options={sppOptions}
                label="Select Spl PP"
                placeholder={!courtName ? 'Select court first' : 'Select Spl PP'}
                disabled={!courtName}
              />
            </Field>
            <Field label="CC No." hint="e.g. 1250/2024">
              <input
                type="text"
                maxLength={20}
                placeholder="1250/2024"
                className="app-input font-mono tracking-wider"
                value={ccNo}
                onChange={e => setCcNo(onlyCaseNo(e.target.value))}
              />
            </Field>
          </div>
        </Section>
      )}

      {/* ── Hon'ble High Court (Visible only when Is the Case is Stay === YES) ── */}
      {showHighCourt && (
        <Section id="cc-hc" step={sectionSteps.hc} title="Hon'ble High Court — Stay Details" subtitle="Petition, hearings and orders, and the CLC opinion." icon={Scale}>
          <Group title="Petition">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
              <Field label="High Court Bench">
                <select className="app-input" value={hcBench} onChange={e => setHcBench(e.target.value)}>
                  <option value="">Select bench</option>
                  {HC_BENCHES.map(b => <option key={b} value={b}>{b}</option>)}
                </select>
              </Field>
              <Field label="Court Hall" hint="Up to 6 digits">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="e.g. 4"
                  className="app-input font-mono tracking-wider"
                  value={hcCourtHall}
                  onChange={e => setHcCourtHall(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </Field>
              <Field label="Petition Type">
                <select className="app-input" value={hcPetitionType} onChange={e => setHcPetitionType(e.target.value)}>
                  <option value="">Select petition type</option>
                  {HC_PETITION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Petition No." hint="e.g. 1250/2024">
                <input
                  type="text"
                  maxLength={20}
                  placeholder="1250/2024"
                  className="app-input font-mono tracking-wider"
                  value={hcPetitionNo}
                  onChange={e => setHcPetitionNo(onlyCaseNo(e.target.value))}
                />
              </Field>
              <Field label="Date of Petition">
                <input type="date" max={today} className="app-input" value={hcPetitionDate} onChange={e => setHcPetitionDate(e.target.value)} />
              </Field>
              <Field label="Petitioner Name" className="sm:col-span-1 lg:col-span-2">
                <input type="text" className="app-input" placeholder="Name of the petitioner" value={hcPetitionerName} onChange={e => setHcPetitionerName(e.target.value)} />
              </Field>
              <Field label="Respondents">
                <input type="text" className="app-input" placeholder="e.g. State by Lokayukta Police" value={hcRespondents} onChange={e => setHcRespondents(e.target.value)} />
              </Field>
            </div>
          </Group>

          <Group title="Hearings & Orders">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
              <Field label="Parawise Remarks Submitted by IO" help="Date submitted.">
                <input type="date" max={today} className="app-input" value={hcParawiseRemarksDate} onChange={e => setHcParawiseRemarksDate(e.target.value)} />
              </Field>
              <Field label="Next Hearing Date">
                <input type="date" className="app-input" value={hcNextHearingDate} onChange={e => setHcNextHearingDate(e.target.value)} />
              </Field>
              <Field label="Orders of the Court">
                <select className="app-input" value={hcCourtOrders} onChange={e => setHcCourtOrders(e.target.value)}>
                  <option value="">Pending / stay in force</option>
                  {HC_COURT_ORDERS.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              </Field>
              <Field label="Name of the Counsel">
                <input type="text" className="app-input" placeholder="Advocate / counsel" value={hcCounselName} onChange={e => setHcCounselName(e.target.value)} />
              </Field>
            </div>
          </Group>

          <Group title="CLC Opinion & Supreme Court Appeal">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
              <Field label="Intimation to CLC by Counsel" help="Date intimated.">
                <input type="date" max={today} className="app-input" value={hcClcIntimationDate} onChange={e => setHcClcIntimationDate(e.target.value)} />
              </Field>
              <Field label="Opinion of CLC" help="Select Fit to open Supreme Court details.">
                <select className="app-input" value={hcClcOpinion} onChange={e => setHcClcOpinion(e.target.value)}>
                  <option value="">Select opinion</option>
                  {CLC_OPINIONS.map(op => <option key={op} value={op}>{op}</option>)}
                </select>
              </Field>
              <Field label="Opinion Date">
                <input type="date" max={today} className="app-input" value={hcClcOpinionDate} onChange={e => setHcClcOpinionDate(e.target.value)} />
              </Field>
              <Field label="Petitioner Appeal to Supreme Court" help="Select YES to open Supreme Court details.">
                <select
                  className="app-input font-semibold"
                  value={petitionerAppealToSc}
                  onChange={e => setPetitionerAppealToSc(e.target.value)}
                >
                  <option value="">Select YES / NO</option>
                  <option value="Yes">YES</option>
                  <option value="No">NO</option>
                </select>
              </Field>
            </div>
          </Group>
        </Section>
      )}

      {/* ── Hon'ble Supreme Court (Visible only when HC is open AND (CLC Opinion === Fit OR Petitioner Appeal === YES)) ── */}
      {showSupremeCourt && (
        <Section id="cc-sc" step={sectionSteps.sc} title="Hon'ble Supreme Court" subtitle="Special Leave Petition or diary details." icon={Gavel}>
          <Group title="Petition">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
              <Field label="Petition Type">
                <select className="app-input" value={scPetitionType} onChange={e => setScPetitionType(e.target.value)}>
                  <option value="">Select type</option>
                  {SC_PETITION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Petition No. / Diary No.">
                <input type="text" className="app-input font-mono" placeholder="e.g. SLP (Crl) 1234/2026" value={scPetitionNo} onChange={e => setScPetitionNo(e.target.value)} />
              </Field>
              <Field label="Date of Petition">
                <input type="date" max={today} className="app-input" value={scPetitionDate} onChange={e => setScPetitionDate(e.target.value)} />
              </Field>
              <Field label="Petitioner Name">
                <input type="text" className="app-input" placeholder="Name of the petitioner" value={scPetitionerName} onChange={e => setScPetitionerName(e.target.value)} />
              </Field>
              <Field label="Respondents" className="sm:col-span-2">
                <input type="text" className="app-input" placeholder="Respondents" value={scRespondents} onChange={e => setScRespondents(e.target.value)} />
              </Field>
            </div>
          </Group>

          <Group title="Hearing & Orders">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
              <Field label="Hearing Date">
                <input type="date" className="app-input" value={scHearingDate} onChange={e => setScHearingDate(e.target.value)} />
              </Field>
              <Field label="Orders of the Court" className="sm:col-span-1 lg:col-span-2">
                <input type="text" className="app-input" placeholder="e.g. Notice issued, Dismissed" value={scCourtOrders} onChange={e => setScCourtOrders(e.target.value)} />
              </Field>
              <Field label="Name of the Counsel">
                <input type="text" className="app-input" placeholder="SC advocate / counsel" value={scCounselName} onChange={e => setScCounselName(e.target.value)} />
              </Field>
            </div>
          </Group>
        </Section>
      )}

      {/* Sticky action bar */}
      <div className="sticky bottom-0 z-30 flex items-center justify-between gap-3 flex-wrap px-5 py-3.5 bg-[#FFFDF7]/95 backdrop-blur-md border border-rule rounded-xl shadow-[0_-4px_16px_rgba(36,30,20,0.06)]">
        <div className="min-w-0 text-[12.5px] text-ink-text-soft">
          <span className="text-ink-text-faint">Cr. No.</span>{' '}
          <span className="font-mono font-semibold text-[#000E89]">{previewCrimeNo}</span>
          <span className="hidden md:inline text-ink-text-faint"> · Fields marked <span className="text-brick">*</span> are required</span>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => navigate('/court-cases')} className="btn btn-secondary" disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Save className="w-4 h-4" />
            {submitting ? 'Saving…' : (isEdit ? 'Save Changes' : 'Register Court Case')}
          </button>
        </div>
      </div>
    </form>
  );
}
