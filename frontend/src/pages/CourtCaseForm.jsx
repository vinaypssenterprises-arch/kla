import React, { memo, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, AlertCircle, Landmark } from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/ToastProvider';
import StayDetailsEditor from '../components/courtCases/StayDetailsEditor';
import { Section, Group, Field, RowNumber, RemoveRowButton, AddRowButton, thClass } from '../components/courtCases/FormParts';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, visibleDistricts } from '../lib/userDistricts';
import {
  CASE_TYPES,
  CASE_STAGES,
  PT_STAGES,
  PT_JUDGEMENT,
  JUDGEMENT_RESULTS,
  judgementDateLabel,
  AGO_STATUSES,
  AGO_STAY,
  AGO_QUASHED,
  QUASH_VALUES,
  hasPetitionStatus,
  isPetitionQuashed,
  PETITION_TEXT_FIELDS,
  PETITION_DATE_FIELDS,
  blankPetition,
  petitionLabel,
  onlyCaseNo,
  parseCrimeNo,
  formatCrimeNo,
  missingPetitionFields,
  canonicalBench
} from '../lib/courtCases';

// Client-side keys for AGO and petition rows, so an AGO can point at a petition before either
// is saved. (crypto.randomUUID is not available when the app is opened over plain http.)
let keySeq = 0;
const newKey = (prefix) => `${prefix}-${Date.now().toString(36)}-${++keySeq}`;
const blankAgo = () => ({ key: newKey('a'), name: '', designation: '', department: '', subDepartment: '', status: '', petitionKey: null });
// Value of the "Separate petition" choice in an AGO's petition picker
const NEW_PETITION = '__new';

const SELECT_SECTION = { value: '', label: 'Select Section' };
const SELECT_SUB_DEPARTMENT = { value: '', label: 'Select Sub Department' };
const NO_SECTIONS = [SELECT_SECTION];
const NO_SUB_DEPARTMENTS = [SELECT_SUB_DEPARTMENT];
const SUB_PICK_SEP = '\u0001';

const petitionHasData = (p) => [...PETITION_TEXT_FIELDS, ...PETITION_DATE_FIELDS].some(f => p[f]);

/* Table rows are memoised and get stable props, so typing in one field re-renders that row
 * only — not every dropdown in the form. This keeps a case with many AGOs quick to type in. */
const ActSectionRow = memo(function ActSectionRow({ item, idx, actOptions, sectionOptions, onChange, onRemove }) {
  return (
    <tr>
      <td className="py-2.5 px-3 text-center"><RowNumber n={idx + 1} /></td>
      <td className="py-2.5 px-3">
        <SearchableSelect
          className="w-full"
          value={item.act}
          onChange={val => onChange(idx, 'act', val)}
          options={actOptions}
          label="Select Act"
          placeholder="Select act"
        />
      </td>
      <td className="py-2.5 px-3">
        <SearchableSelect
          className="w-full"
          value={item.section}
          onChange={val => onChange(idx, 'section', val)}
          options={sectionOptions}
          label="Select Section"
          placeholder={item.act ? 'Select section' : 'Select act first'}
          disabled={!item.act}
        />
      </td>
      <td className="py-2.5 px-3 text-center">
        <RemoveRowButton onClick={() => onRemove(idx)} label={`Remove act & section row ${idx + 1}`} />
      </td>
    </tr>
  );
});

// `petitionChoices` is the AGO's petition picker (null unless more than one AGO is on Stay)
const AgoRow = memo(function AgoRow({
  ago, idx, departmentOptions, subDepartmentOptions, allSubDepartmentOptions, petitionChoices,
  onFieldChange, onStatusChange, onPetitionChange, onRemove
}) {
  return (
    <tr className="[&>td]:align-top">
      <td className="py-2.5 px-3 text-center !align-middle"><RowNumber n={idx + 1} /></td>
      <td className="py-2.5 px-3">
        <input type="text" className="app-input" placeholder="Full name" value={ago.name} onChange={e => onFieldChange(ago.key, 'name', e.target.value)} />
      </td>
      <td className="py-2.5 px-3">
        <input type="text" className="app-input" placeholder="e.g. Village Accountant" value={ago.designation} onChange={e => onFieldChange(ago.key, 'designation', e.target.value)} />
      </td>
      <td className="py-2.5 px-3">
        <SearchableSelect
          className="w-full"
          value={ago.department}
          onChange={val => onFieldChange(ago.key, 'department', val)}
          options={departmentOptions}
          label="Department"
          placeholder="Select department"
        />
      </td>
      <td className="py-2.5 px-3">
        <SearchableSelect
          className="w-full"
          value={ago.subDepartment}
          onChange={val => onFieldChange(ago.key, ago.department ? 'subDepartment' : 'pickSubDepartment', val)}
          options={ago.department ? subDepartmentOptions : allSubDepartmentOptions}
          label="Sub Department"
          placeholder="Select sub department"
        />
      </td>
      <td className="py-2.5 px-3">
        <select
          className={`app-input ${
            ago.status === AGO_QUASHED
              ? 'font-semibold text-[#B3261E]'
              : ago.status === AGO_STAY
                ? 'font-semibold text-[#9A6700]'
                : ago.status
                  ? 'font-semibold'
                  : ''
          }`}
          value={ago.status}
          onChange={e => onStatusChange(ago.key, e.target.value)}
          aria-label={`Status of AGO ${idx + 1}`}
        >
          <option value="">Select status</option>
          {AGO_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          {ago.status && !AGO_STATUSES.includes(ago.status) && <option value={ago.status}>{ago.status} (current)</option>}
        </select>
        {/* With more than one AGO on Stay: did they file together or separately? */}
        {petitionChoices && (
          <select
            className="app-input !py-1.5 !text-[12px] mt-1.5"
            value={ago.petitionKey || ''}
            onChange={e => onPetitionChange(ago.key, e.target.value)}
            aria-label={`Petition of AGO ${idx + 1}`}
            title="Which petition this AGO filed"
          >
            {petitionChoices.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        )}
      </td>
      <td className="py-2.5 px-3 text-center !align-middle">
        <RemoveRowButton onClick={() => onRemove(ago.key)} label={`Remove AGO row ${idx + 1}`} />
      </td>
    </tr>
  );
});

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
  const [highCourtSpps, setHighCourtSpps] = useState([]);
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
      apiFetch('/master-items/highCourtSpp').then(r => r.json()).then(d => setHighCourtSpps(activeOnly(d))),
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
      highCourtSpps={highCourtSpps}
      stayTypes={stayTypes}
      departments={departments}
      subDepartments={subDepartments}
      officers={officers}
    />
  );
}

function CourtCaseFormInner({
  initialData,
  districts,
  acts,
  actSections,
  courtNames,
  sppList,
  highCourtSpps = [],
  stayTypes,
  departments,
  subDepartments,
  officers = []
}) {
  const navigate = useNavigate();
  const { showError, showSuccess } = useToast();
  const isEdit = !!initialData;
  const [submitting, setSubmitting] = useState(false);
  // Set once a save is tried, so the empty required fields show in red until they are filled
  const [triedSave, setTriedSave] = useState(false);
  const [revealNonce, setRevealNonce] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');

  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  // Admin / Head Office pick any district; a user with several districts picks among their own
  const canSelectAnyDistrict = role === 'admin' || isHeadOffice || !isSingleDistrictUser();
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
  const [ccNo, setCcNo] = useState(initialData?.ccNo || '');
  const [ptStage, setPtStage] = useState(initialData?.ptStage || '');
  const [judgementResult, setJudgementResult] = useState(initialData?.judgementResult || '');
  const [judgementDate, setJudgementDate] = useState(toDateInput(initialData?.judgementDate));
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

  /* III. Accused Government Officials (max 50) and their stay details.
   * Every AGO has a status; an AGO on Stay points (petitionKey) at the High Court petition they
   * filed. AGOs who filed together share one petition. Both lists are loaded together so the
   * links stay consistent. */
  const [initialRows] = useState(() => {
    const petitionRows = (initialData?.petitions || []).map(p => {
      const row = blankPetition(p.id);
      PETITION_TEXT_FIELDS.forEach(f => { row[f] = p[f] || ''; });
      PETITION_DATE_FIELDS.forEach(f => { row[f] = toDateInput(p[f]); });
      // Older records hold Supreme Court details without the YES answer that reveals them
      const hasScData = !!(p.scPetitionType || p.scPetitionNo || p.scPetitionDate || p.scPetitionerName);
      if (!row.petitionerAppealToSc && hasScData && p.hcClcOpinion !== 'Fit') row.petitionerAppealToSc = 'Yes';
      // Older records may hold dates without the new status dropdowns
      if (!row.hcCounselInfoStatus && row.hcCounselInformedDate) row.hcCounselInfoStatus = 'Given';
      if (!row.hcParawiseStatus && row.hcParawiseRemarksDate) row.hcParawiseStatus = 'Submitted';
      if (!row.hcHearingStatus && row.hcNextHearingDate) row.hcHearingStatus = 'Listed';
      return row;
    });
    const agoRows = (initialData?.agos || []).map(a => {
      const row = {
        key: a.id,
        name: a.name || '',
        designation: a.designation || '',
        department: a.department || '',
        subDepartment: a.subDepartment || '',
        status: a.status || '',
        petitionKey: null
      };
      const linkedPetition = petitionRows.find(p => p.key === a.petitionId);
      if (hasPetitionStatus(row.status) || linkedPetition) {
        if (linkedPetition) {
          row.petitionKey = linkedPetition.key;
          if (isPetitionQuashed(linkedPetition)) {
            row.status = AGO_QUASHED;
          } else if (!row.status) {
            row.status = AGO_STAY;
          }
        } else {
          // On Stay / Quashed but no petition row saved yet — give them a block to fill
          const fresh = blankPetition(newKey('p'));
          if (row.status === AGO_QUASHED) fresh.hcCourtOrders = AGO_QUASHED;
          petitionRows.push(fresh);
          row.petitionKey = fresh.key;
        }
      }
      return row;
    });
    return {
      agos: agoRows.length > 0 ? agoRows : [blankAgo()],
      petitions: petitionRows.filter(p => agoRows.some(a => a.petitionKey === p.key))
    };
  });
  const [agos, setAgos] = useState(initialRows.agos);
  const [petitions, setPetitions] = useState(initialRows.petitions);

  const [confirm, setConfirm] = useState(null); // { title, message, confirmLabel, onConfirm }
  const errorRef = useRef(null);

  // Validation messages appear at the top of a long form — bring them into view
  useEffect(() => {
    if (errorMsg) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [errorMsg]);

  // Dropdown option lists are built once per master list, not on every keystroke
  const districtOptions = useMemo(
    () => visibleDistricts(districts).map(d => ({ value: d.id, label: d.shortName ? `${d.name} (${d.shortName})` : d.name })),
    [districts]
  );
  const actOptions = useMemo(() => [{ value: '', label: 'Select Act' }, ...acts.map(a => ({ value: a.name, label: a.name }))], [acts]);
  const departmentOptions = useMemo(
    () => [{ value: '', label: 'Select Department' }, ...departments.map(d => ({ value: d.name, label: d.name }))],
    [departments]
  );
  // Sections of each Act / sub-departments of each department, keyed by the parent's name
  const childOptionsByParent = (parents, children, first) => {
    const byParentId = new Map();
    children.forEach(c => {
      if (!byParentId.has(c.parentId)) byParentId.set(c.parentId, [first]);
      byParentId.get(c.parentId).push({ value: c.name, label: c.name });
    });
    const byName = new Map();
    parents.forEach(p => { if (!byName.has(p.name)) byName.set(p.name, byParentId.get(p.id) || [first]); });
    return byName;
  };
  const sectionsByAct = useMemo(() => childOptionsByParent(acts, actSections, SELECT_SECTION), [acts, actSections]);
  const subDepartmentsByDepartment = useMemo(
    () => childOptionsByParent(departments, subDepartments, SELECT_SUB_DEPARTMENT),
    [departments, subDepartments]
  );
  // With no department chosen yet: every sub department, with its department shown under it.
  // The value carries both, so picking one fills the department too.
  const allSubDepartmentOptions = useMemo(() => {
    const deptName = new Map(departments.map(d => [d.id, d.name]));
    const list = subDepartments
      .filter(sd => deptName.has(sd.parentId))
      .map(sd => ({ value: `${deptName.get(sd.parentId)}${SUB_PICK_SEP}${sd.name}`, label: sd.name, sublabel: deptName.get(sd.parentId) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return [SELECT_SUB_DEPARTMENT, ...list];
  }, [departments, subDepartments]);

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

  const handleRemoveActSection = useCallback((index) => {
    setCaseActSections(prev => (prev.length <= 1 ? [{ act: '', section: '' }] : prev.filter((_, i) => i !== index)));
  }, []);

  const handleActSectionChange = useCallback((index, field, value) => {
    // Changing the Act resets its section
    setCaseActSections(prev => prev.map((row, i) => (
      i !== index ? row : { ...row, [field]: value, ...(field === 'act' ? { section: '' } : {}) }
    )));
  }, []);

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
    setAgos([...agos, blankAgo()]);
  };

  /* The handlers below are created once (so memoised rows keep the same props) and read the
   * current rows from this ref when they run. */
  const rowsRef = useRef({ agos, petitions });
  rowsRef.current = { agos, petitions };

  const handleAgoFieldChange = useCallback((key, field, value) => {
    // Changing the department clears its sub-department
    setAgos(prev => prev.map(a => {
      if (a.key !== key) return a;
      if (field === 'pickSubDepartment') {
        // A sub department picked before the department: fill both
        const [department, subDepartment] = value ? value.split(SUB_PICK_SEP) : ['', ''];
        return { ...a, department: department || '', subDepartment: subDepartment || '' };
      }
      return { ...a, [field]: value, ...(field === 'department' ? { subDepartment: '' } : {}) };
    }));
  }, []);

  /* Changes one AGO's status / petition (change.patch always carries petitionKey unless
   * change.newPetition is set), or removes the row (change.remove), and keeps the stay
   * petitions in step: a petition lives only while an AGO on Stay points at it. Asks first
   * when that would discard stay details already typed in. */
  const updateAgoRow = useCallback((agoKey, change) => {
    const apply = () => {
      const { agos: rows, petitions: current } = rowsRef.current;
      let nextPetitions = current;
      let nextAgos;
      if (change.remove) {
        nextAgos = rows.filter(a => a.key !== agoKey);
        if (nextAgos.length === 0) nextAgos = [blankAgo()];
      } else {
        let patch = change.patch;
        if (change.newPetition) {
          const fresh = blankPetition(newKey('p'));
          if (change.newPetitionOrder) fresh.hcCourtOrders = change.newPetitionOrder;
          nextPetitions = [...current, fresh];
          patch = { ...patch, petitionKey: fresh.key };
        } else if (change.petitionPatch) {
          nextPetitions = nextPetitions.map(p => (p.key === change.petitionPatch.key ? { ...p, ...change.petitionPatch.fields } : p));
        }
        nextAgos = rows.map(a => (a.key === agoKey ? { ...a, ...patch } : a));
      }
      setAgos(nextAgos);
      setPetitions(nextPetitions.filter(p => nextAgos.some(a => a.petitionKey === p.key)));
    };

    const { agos: rows, petitions: current } = rowsRef.current;
    const ago = rows.find(a => a.key === agoKey);
    if (!ago) return;
    const own = current.find(p => p.key === ago.petitionKey);
    const leaves = own && (change.remove || change.newPetition || change.patch.petitionKey !== own.key);
    const lastPetitioner = leaves && !rows.some(a => a.key !== agoKey && a.petitionKey === own.key);
    if (lastPetitioner && petitionHasData(own)) {
      setConfirm({
        title: change.remove ? 'Remove this AGO?' : 'Remove the stay details?',
        message: `${ago.name.trim() || 'This AGO'} is the only petitioner in ${petitionLabel(own) || 'this petition'}. The stay details entered for it will be removed.`,
        confirmLabel: change.remove ? 'Remove AGO' : 'Remove Stay Details',
        onConfirm: apply
      });
    } else {
      apply();
    }
  }, []);

  const handleRemoveAgo = useCallback((agoKey) => updateAgoRow(agoKey, { remove: true }), [updateAgoRow]);

  // Choosing Stay or Quashed keeps/opens High Court details for the AGO; other statuses close them
  const handleAgoStatusChange = useCallback((agoKey, status) => {
    const { agos: rows, petitions: current } = rowsRef.current;
    const ago = rows.find(a => a.key === agoKey);
    const own = ago?.petitionKey ? current.find(p => p.key === ago.petitionKey) : null;

    if (status === AGO_STAY) {
      if (own) {
        const sharedWithQuashed = rows.some(a => a.key !== agoKey && a.petitionKey === own.key && a.status === AGO_QUASHED);
        if (sharedWithQuashed && isPetitionQuashed(own)) {
          updateAgoRow(agoKey, { patch: { status }, newPetition: true });
        } else {
          updateAgoRow(agoKey, {
            patch: { status, petitionKey: own.key },
            ...(isPetitionQuashed(own) ? { petitionPatch: { key: own.key, fields: { hcCourtOrders: '' } } } : {})
          });
        }
      } else {
        updateAgoRow(agoKey, { patch: { status }, newPetition: true });
      }
    } else if (status === AGO_QUASHED) {
      if (own) {
        const hasStayCoPetitioner = rows.some(a => a.key !== agoKey && a.petitionKey === own.key && a.status === AGO_STAY);
        updateAgoRow(agoKey, {
          patch: { status, petitionKey: own.key },
          ...(!hasStayCoPetitioner ? { petitionPatch: { key: own.key, fields: { hcCourtOrders: AGO_QUASHED } } } : {})
        });
      } else {
        updateAgoRow(agoKey, { patch: { status }, newPetition: true, newPetitionOrder: AGO_QUASHED });
      }
    } else {
      updateAgoRow(agoKey, { patch: { status, petitionKey: null } });
    }
  }, [updateAgoRow]);

  // "Same petition as …" joins another AGO's petition; "Separate petition" starts a new one
  const handleAgoPetitionChange = useCallback((agoKey, value) => {
    if (value === NEW_PETITION) {
      const ago = rowsRef.current.agos.find(a => a.key === agoKey);
      updateAgoRow(agoKey, { patch: {}, newPetition: true, ...(ago?.status === AGO_QUASHED ? { newPetitionOrder: AGO_QUASHED } : {}) });
    } else {
      const target = rowsRef.current.petitions.find(p => p.key === value);
      const patch = target && isPetitionQuashed(target)
        ? { petitionKey: value, status: AGO_QUASHED }
        : { petitionKey: value };
      updateAgoRow(agoKey, { patch });
    }
  }, [updateAgoRow]);

  const handlePetitionChange = useCallback((key, field, value) => {
    setPetitions(prev => prev.map(p => {
      if (p.key !== key) return p;
      const next = { ...p, [field]: value };
      if (field === 'hcBench') {
        const benchKey = canonicalBench(value);
        const validForBench = highCourtSpps.some(
          s => canonicalBench(s.parentId) === benchKey && s.name === next.hcCounselName
        );
        if (!validForBench) next.hcCounselName = '';
      }
      if (field === 'hcCounselInfoStatus' && value !== 'Given') next.hcCounselInformedDate = '';
      if (field === 'hcParawiseStatus' && value !== 'Submitted') next.hcParawiseRemarksDate = '';
      if (field === 'hcHearingStatus' && value !== 'Listed') next.hcNextHearingDate = '';
      return next;
    }));
    // Sync High Court Orders === Quashed -> linked AGO status === Quashed
    if (field === 'hcCourtOrders') {
      if (QUASH_VALUES.includes(value)) {
        setAgos(prev => prev.map(a => (a.petitionKey === key ? { ...a, status: AGO_QUASHED } : a)));
      } else {
        setAgos(prev => prev.map(a => (a.petitionKey === key && a.status === AGO_QUASHED ? { ...a, status: AGO_STAY } : a)));
      }
    }
  }, [highCourtSpps]);

  // Petitions are numbered in the order their first petitioner appears in the AGO table
  const orderedPetitions = useMemo(() => {
    const firstRow = (p) => agos.findIndex(a => a.petitionKey === p.key);
    return [...petitions].sort((a, b) => firstRow(a) - firstRow(b));
  }, [agos, petitions]);

  /* Petition picker of each AGO on Stay / Quashed — "Same petition as …" / "Separate petition" — offered
   * once more than one AGO has a High Court petition. */
  const staySignature = agos.map(a => (hasPetitionStatus(a.status) ? `${a.key}\u0001${a.petitionKey}\u0001${a.name.trim()}` : '')).join('\u0002');
  const petitionChoices = useMemo(() => {
    const withPetition = agos.filter(a => hasPetitionStatus(a.status));
    const choices = new Map();
    if (withPetition.length < 2) return choices;
    withPetition.forEach(ago => {
      const list = orderedPetitions.map((p, i) => {
        const others = withPetition.filter(o => o.key !== ago.key && o.petitionKey === p.key).map(o => o.name.trim() || 'another AGO');
        const label = p.key === ago.petitionKey
          ? (others.length ? `Petition ${i + 1} · with ${others.join(', ')}` : `Petition ${i + 1} · separate petition`)
          : `Same petition as ${others.join(', ')}`;
        return { value: p.key, label };
      });
      if (withPetition.some(o => o.key !== ago.key && o.petitionKey === ago.petitionKey)) list.push({ value: NEW_PETITION, label: 'Separate petition' });
      choices.set(ago.key, list);
    });
    return choices;
  }, [staySignature]); // the signature covers every input the list is built from

  // Conditional section visibility rules
  const showCourtDetails = caseStage === 'PT';
  const showHighCourt = orderedPetitions.length > 0; // some AGO is on Stay

  const sectionSteps = useMemo(() => {
    const numerals = ['I', 'II', 'III'];
    let idx = 1; // Section I is always Case & FIR Details
    const court = showCourtDetails ? numerals[idx++] : null;
    const hc = showHighCourt ? numerals[idx++] : null;
    return { fir: 'I', court, hc };
  }, [showCourtDetails, showHighCourt]);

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

    // Required fields, in the order they appear in the form
    const missing = [
      [firRegDate, 'Date of FIR Registration'],
      [caseType, 'Type of Case'],
      [complainantName.trim(), 'Complainant Name'],
      [ioName.trim(), 'IO / Holding IO (Officer Name)'],
      [caseStage, 'Stage of the Case']
    ].filter(([v]) => !v).map(([, label]) => label);
    orderedPetitions.forEach((p, i) => {
      const gaps = missingPetitionFields(p).map(([, label]) => label);
      if (gaps.length) missing.push(`${orderedPetitions.length > 1 ? `Petition ${i + 1}` : 'Stay Details'} — ${gaps.join(', ')}`);
    });
    if (missing.length) {
      setTriedSave(true);
      setRevealNonce(n => n + 1);
      setErrorMsg(`Please fill the required fields: ${missing.join('; ')}.`);
      // after the banner, bring the first empty field into view
      setTimeout(() => {
        const el = document.querySelector('[data-invalid="true"]');
        if (!el) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.querySelector('input, select, button')?.focus({ preventScroll: true });
      }, 350);
      return;
    }

    // At Judgement the result and its date are mandatory
    const atJudgement = showCourtDetails && ptStage === PT_JUDGEMENT;
    if (atJudgement && !judgementResult) {
      setErrorMsg('Judgement Result is required — select Acquittal or Conviction.');
      return;
    }
    if (atJudgement && !judgementDate) {
      setErrorMsg(`${judgementDateLabel(judgementResult)} is required.`);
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

    // AGO rows: status is mandatory, and an AGO on Stay must be named (they are the petitioner)
    const validAgos = [];
    for (let i = 0; i < agos.length; i++) {
      const a = agos[i];
      const name = a.name.trim();
      const designation = a.designation.trim();
      if (!name && !designation && !a.department && !a.status) continue; // untouched row
      if (!name && !designation && !a.department) {
        setErrorMsg(`AGO ${i + 1}: enter the name of the AGO.`);
        return;
      }
      if (!a.status) {
        setErrorMsg(`AGO ${i + 1}${name ? ` (${name})` : ''}: select the status — ${AGO_STATUSES.join(', ')}.`);
        return;
      }
      if (hasPetitionStatus(a.status) && !name) {
        setErrorMsg(`AGO ${i + 1}: enter the name of the AGO whose status is ${a.status}.`);
        return;
      }
      validAgos.push({
        key: a.key,
        name,
        designation,
        department: (a.department || '').trim(),
        subDepartment: (a.subDepartment || '').trim(),
        status: a.status,
        petitionKey: hasPetitionStatus(a.status) ? a.petitionKey : null
      });
    }

    for (let i = 0; i < orderedPetitions.length; i++) {
      const p = orderedPetitions[i];
      const no = p.hcPetitionNo.trim().toLowerCase();
      const twin = orderedPetitions.findIndex((o, j) =>
        j < i && no && p.hcBench && o.hcBench === p.hcBench && o.hcPetitionNo.trim().toLowerCase() === no &&
        (!o.hcPetitionType || !p.hcPetitionType || o.hcPetitionType === p.hcPetitionType));
      if (twin >= 0) {
        setErrorMsg(`Petition ${i + 1} has the same bench and petition number as Petition ${twin + 1}. If these AGOs filed one petition together, choose "Same petition as…" under the AGO's status.`);
        return;
      }
    }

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
      ccNo: showCourtDetails ? (ccNo.trim() || null) : null,
      ptStage: showCourtDetails ? (ptStage || null) : null,
      judgementResult: atJudgement ? judgementResult : null,
      judgementDate: atJudgement ? judgementDate : null,
      ioName: ioName.trim() || null,
      ioDesignation: ioDesignation.trim() || null,

      // Act & Sections
      actSections: validActSections,

      // AGOs with their status; an AGO on Stay points at the petition they filed
      agos: validAgos,

      // Stay details — one entry per High Court petition. A petition's Supreme Court details
      // are kept only while its CLC opinion is Fit or the petitioner has appealed.
      petitions: orderedPetitions.map(p => {
        const showSc = p.hcClcOpinion === 'Fit' || p.petitionerAppealToSc === 'Yes';
        const row = { key: p.key };
        [...PETITION_TEXT_FIELDS, ...PETITION_DATE_FIELDS].forEach(f => {
          if (f.startsWith('sc') && !showSc) {
            row[f] = null;
          } else if (f === 'hcCounselInformedDate' && p.hcCounselInfoStatus !== 'Given') {
            row[f] = null;
          } else if (f === 'hcParawiseRemarksDate' && p.hcParawiseStatus !== 'Submitted') {
            row[f] = null;
          } else if (f === 'hcNextHearingDate' && p.hcHearingStatus !== 'Listed') {
            row[f] = null;
          } else {
            row[f] = p[f].trim() || null;
          }
        });
        return row;
      })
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
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Case Details
            </button>
            <h2 className="text-[22px] font-serif font-semibold text-ink-text leading-tight">
              {isEdit ? 'Edit Case Details' : 'Register New Case'}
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
              {submitting ? 'Saving…' : (isEdit ? 'Save Changes' : 'Register Case')}
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div ref={errorRef} className="scroll-mt-28 p-3.5 rounded-xl bg-brick-bg border border-brick-soft text-brick flex items-start gap-2.5" role="alert">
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
                options={districtOptions}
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
            <Field label="Date of FIR Registration" required invalid={triedSave && !firRegDate}>
              <input type="date" max={today} className="app-input" value={firRegDate} onChange={e => setFirRegDate(e.target.value)} />
            </Field>
            <Field label="Type of Case" required invalid={triedSave && !caseType}>
              <select className="app-input" value={caseType} onChange={e => setCaseType(e.target.value)}>
                <option value="">Select case type</option>
                {CASE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Complainant Name" className="sm:col-span-2" required invalid={triedSave && !complainantName.trim()}>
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
                  <ActSectionRow
                    key={idx}
                    item={item}
                    idx={idx}
                    actOptions={actOptions}
                    sectionOptions={sectionsByAct.get(item.act) || NO_SECTIONS}
                    onChange={handleActSectionChange}
                    onRemove={handleRemoveActSection}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <AddRowButton onClick={handleAddActSection} disabled={caseActSections.length >= 30} label="Add another Act & Section" />
        </Group>

        <Group
          title="Accused Government Officials (AGO)"
          hint="Public servants named in the FIR, each with their status. Selecting Stay or Quashed opens the High Court petition details below."
          action={<span className="text-[11.5px] text-ink-text-faint">{filledAgos} added · max 50</span>}
        >
          <div className="overflow-x-auto rounded-lg border border-rule/80">
            <table className="w-full min-w-[1120px] border-collapse bg-white table-fixed">
              <thead>
                <tr className="bg-[#F8F5EE] border-b border-rule/70">
                  <th className={`${thClass} w-12 !text-center`}>#</th>
                  <th className={`${thClass} w-[18%]`}>Name of the AGO</th>
                  <th className={`${thClass} w-[17%]`}>Designation</th>
                  <th className={`${thClass} w-[20%]`}>Department</th>
                  <th className={thClass}>Sub Department</th>
                  <th className={`${thClass} w-[17%]`}>Status <span className="text-brick" title="Required">*</span></th>
                  <th className={`${thClass} w-14`}><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEAD9]">
                {agos.map((ago, idx) => (
                  <AgoRow
                    key={ago.key}
                    ago={ago}
                    idx={idx}
                    departmentOptions={departmentOptions}
                    subDepartmentOptions={subDepartmentsByDepartment.get(ago.department) || NO_SUB_DEPARTMENTS}
                    allSubDepartmentOptions={allSubDepartmentOptions}
                    petitionChoices={petitionChoices.get(ago.key) || null}
                    onFieldChange={handleAgoFieldChange}
                    onStatusChange={handleAgoStatusChange}
                    onPetitionChange={handleAgoPetitionChange}
                    onRemove={handleRemoveAgo}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <AddRowButton onClick={handleAddAgo} disabled={agos.length >= 50} label="Add another official" />
        </Group>

        <Group title="Investigation Status" hint="Investigating officer and the current stage of the case.">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-4">
            <Field
              label="IO / Holding IO (Officer Name)"
              required
              invalid={triedSave && !ioName.trim()}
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
            <Field
              label="Stage of the Case"
              required
              invalid={triedSave && !caseStage}
              help="Select PT to enter trial court details."
            >
              <select className="app-input" value={caseStage} onChange={e => setCaseStage(e.target.value)}>
                <option value="">Select stage</option>
                {CASE_STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                {caseStage && caseStage !== 'Stay' && !CASE_STAGES.includes(caseStage) && (
                  <option value={caseStage}>{caseStage} (current)</option>
                )}
              </select>
            </Field>
          </div>
        </Group>
      </Section>

      {/* ── Court Details (Visible only when Stage of the Case === PT) ── */}
      {showCourtDetails && (
        <Section id="cc-court" step={sectionSteps.court} title="Court Details" subtitle="Trial court, Special Public Prosecutor, CC number and the stage of the PT." icon={Landmark}>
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
            <Field label="Stage of the PT">
              <select className="app-input" value={ptStage} onChange={e => setPtStage(e.target.value)}>
                <option value="">Select stage</option>
                {PT_STAGES.map(st => <option key={st} value={st}>{st}</option>)}
                {ptStage && !PT_STAGES.includes(ptStage) && <option value={ptStage}>{ptStage} (current)</option>}
              </select>
            </Field>
            {ptStage === PT_JUDGEMENT && (
              <Field label="Judgement Result" required>
                <select className="app-input" value={judgementResult} onChange={e => setJudgementResult(e.target.value)}>
                  <option value="">Select result</option>
                  {JUDGEMENT_RESULTS.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </Field>
            )}
            {ptStage === PT_JUDGEMENT && judgementResult && (
              <Field label={judgementDateLabel(judgementResult)} required>
                <input type="date" max={today} className="app-input" value={judgementDate} onChange={e => setJudgementDate(e.target.value)} />
              </Field>
            )}
          </div>
        </Section>
      )}

      {/* ── Hon'ble High Court — Stay Details (visible only while an AGO's status is Stay) ── */}
      {showHighCourt && (
        <StayDetailsEditor
          step={sectionSteps.hc}
          agos={agos}
          petitions={orderedPetitions}
          stayTypes={stayTypes}
          highCourtSpps={highCourtSpps}
          today={today}
          onChange={handlePetitionChange}
          showMissing={triedSave}
          revealNonce={revealNonce}
        />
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

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel}
        onConfirm={() => { confirm.onConfirm(); setConfirm(null); }}
        onCancel={() => setConfirm(null)}
      />
    </form>
  );
}
