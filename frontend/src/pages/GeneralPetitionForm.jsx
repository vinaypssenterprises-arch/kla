import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, AlertCircle, Inbox, User, Users, ClipboardList, BadgeCheck, MessageSquareText } from 'lucide-react';
import SearchableSelect from '../components/ui/SearchableSelect';
import { useToast } from '../components/ui/ToastProvider';
import { Section, Group, RowNumber, RemoveRowButton, AddRowButton, thClass } from '../components/courtCases/FormParts';
import { apiFetch } from '../lib/api';
import { isSingleDistrictUser, visibleDistricts, myDistrictIds } from '../lib/userDistricts';
import {
  RECEIVED_FROM, STATUSES, statusNeedsDate, statusDateLabel, MAX, MAX_RESPONDENTS, PROCESS_DATES,
  districtCodeOf, formatPetitionNo, todayIST, dayOf, blankRespondent
} from '../lib/generalPetitions';

// Client-side keys for respondent rows
let keySeq = 0;
const withKey = (r) => ({ ...r, key: `r-${Date.now().toString(36)}-${++keySeq}` });

// Digits only; a pasted number with +91 or a leading 0 keeps its last 10 digits
const mobileDigits = (v) => {
  const digits = String(v || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

const isVacantOfficer = (o) => !o.name || o.workingStatus === 'Vacant' || o.name.trim().toLowerCase() === 'vacant';

const blankForm = (districtId = '') => ({
  districtId,
  number: '',
  year: String(new Date().getFullYear()),
  petitionDate: '',
  receivedFrom: '',
  petitionerName: '',
  petitionerAddress: '',
  petitionerMobile: '',
  receiptDate: '',
  allegation: '',
  putUpDate: '',
  adgpApprovalDate: '',
  memoToUnitDate: '',
  reportReceivedDate: '',
  status: '',
  statusDate: '',
  verificationOfficerName: '',
  verificationOfficerDesignation: '',
  remarks: ''
});

const fromRecord = (p) => ({
  districtId: p.districtId,
  number: String(p.number).padStart(4, '0'),
  year: String(p.year),
  petitionDate: dayOf(p.petitionDate),
  receivedFrom: p.receivedFrom || '',
  petitionerName: p.petitionerName || '',
  petitionerAddress: p.petitionerAddress || '',
  petitionerMobile: p.petitionerMobile || '',
  receiptDate: dayOf(p.receiptDate),
  allegation: p.allegation || '',
  putUpDate: dayOf(p.putUpDate),
  adgpApprovalDate: dayOf(p.adgpApprovalDate),
  memoToUnitDate: dayOf(p.memoToUnitDate),
  reportReceivedDate: dayOf(p.reportReceivedDate),
  status: p.status || '',
  statusDate: dayOf(p.statusDate),
  verificationOfficerName: p.verificationOfficerName || '',
  verificationOfficerDesignation: p.verificationOfficerDesignation || '',
  remarks: p.remarks || ''
});

/* Every field is required except Remarks and the four processing dates after the receipt.
 * Returns { fieldKey: message }; respondent fields are keyed "r.<rowKey>.<field>". */
function validate(form, respondents, { today, subDepartmentsOf }) {
  const e = {};
  const need = (key, label) => { if (!String(form[key] || '').trim()) e[key] = `${label} is required`; };
  const day = (key, label, required = true) => {
    if (!form[key]) { if (required) e[key] = `${label} is required`; }
    else if (form[key] > today) e[key] = 'Cannot be a future date';
  };

  need('districtId', 'District');
  if (!form.number) e.number = 'Petition No is required';
  else if (!/^\d{1,4}$/.test(form.number) || Number(form.number) < 1) e.number = 'Enter 0001 to 9999';
  const currentYear = Number(today.slice(0, 4));
  if (!form.year) e.year = 'Year is required';
  else if (!/^\d{4}$/.test(form.year)) e.year = 'Enter a 4 digit year';
  else if (Number(form.year) < 1950 || Number(form.year) > currentYear) e.year = `Between 1950 and ${currentYear}`;
  day('petitionDate', 'Date of Petition');
  need('receivedFrom', 'Received From');

  need('petitionerName', 'Name of Petitioner');
  need('petitionerAddress', 'Address');
  if (!form.petitionerMobile) e.petitionerMobile = 'Mobile No. is required';
  else if (!/^\d{10}$/.test(form.petitionerMobile)) e.petitionerMobile = 'Enter a 10 digit number';

  if (respondents.length === 0) e.respondents = 'Add at least one respondent';
  respondents.forEach(r => {
    [['name', 'Name'], ['designation', 'Designation'], ['office', 'Office'], ['department', 'Department']].forEach(([k, label]) => {
      if (!r[k].trim()) e[`r.${r.key}.${k}`] = `${label} is required`;
    });
    if (r.department && !r.subDepartment && subDepartmentsOf(r.department).length > 0) e[`r.${r.key}.subDepartment`] = 'Sub Department is required';
  });

  PROCESS_DATES.forEach(d => day(d.key, d.label, d.required));
  need('allegation', 'Allegation');

  need('status', 'Status');
  if (statusNeedsDate(form.status)) day('statusDate', statusDateLabel(form.status));
  need('verificationOfficerName', 'Verification Officer Name');
  need('verificationOfficerDesignation', 'Verification Officer Designation');
  return e;
}

// Labelled field with its own error message; required unless told otherwise
function F({ label, required = true, error, hint, className = '', children }) {
  return (
    <div className={`flex flex-col gap-1.5 min-w-0 ${className}`} data-invalid={error ? 'true' : undefined}>
      <div className="flex items-baseline justify-between gap-2">
        <label className={`text-[13px] font-semibold ${error ? 'text-brick' : 'text-ink-text'}`}>
          {label}
          {required && <span className="text-brick ml-0.5" title="Required">*</span>}
        </label>
        {hint && <span className="text-[11px] text-ink-text-faint whitespace-nowrap">{hint}</span>}
      </div>
      {children}
      {error && <p className="text-[11.5px] font-semibold text-brick leading-snug">{error}</p>}
    </div>
  );
}

const inputCls = (error) => `app-input ${error ? 'input-error' : ''}`;

export default function GeneralPetitionForm() {
  const { id } = useParams();
  const isEdit = !!id;
  const [record, setRecord] = useState(null);
  const [lists, setLists] = useState({ districts: [], allegations: [], departments: [], subDepartments: [], officers: [] });
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const activeOnly = (data) => (Array.isArray(data) ? data.filter(d => d.isActive) : []);
    const got = {};
    const requests = [
      apiFetch('/districts').then(r => r.json()).then(d => { got.districts = activeOnly(d); }),
      apiFetch('/master-items/allegation').then(r => r.json()).then(d => { got.allegations = activeOnly(d); }),
      apiFetch('/master-items/department').then(r => r.json()).then(d => { got.departments = activeOnly(d); }),
      apiFetch('/master-items/subDepartment').then(r => r.json()).then(d => { got.subDepartments = activeOnly(d); }),
      apiFetch('/officers?all=true&forSelect=true').then(r => r.json()).then(d => {
        const list = Array.isArray(d?.data) ? d.data : (Array.isArray(d) ? d : []);
        got.officers = list.filter(o => o.isActive);
      }),
      isEdit
        ? apiFetch(`/general-petitions/${id}`).then(r => (r.ok ? r.json() : Promise.reject())).then(setRecord).catch(() => setNotFound(true))
        : Promise.resolve()
    ];
    Promise.all(requests.map(p => p.catch(err => console.error('General petition form load failed', err))))
      .finally(() => {
        setLists(prev => ({ ...prev, ...got }));
        setLoading(false);
      });
  }, [id, isEdit]);

  if (loading) return (
    <div className="space-y-5 animate-pulse p-1">
      <div className="h-7 skeleton-line w-48 rounded-lg" />
      <div className="h-4 skeleton-line w-72 rounded-lg" />
      <div className="h-[400px] skeleton-card rounded-xl mt-6" />
    </div>
  );
  if (isEdit && notFound) return <div className="min-h-[300px] flex items-center justify-center text-ink-text-soft">General petition not found.</div>;

  return <GeneralPetitionFormInner record={record} {...lists} />;
}

function GeneralPetitionFormInner({ record, districts, allegations, departments, subDepartments, officers }) {
  const navigate = useNavigate();
  const { showSuccess, showError } = useToast();
  const isEdit = !!record;
  const today = todayIST();

  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';
  // Admin / Head Office pick any district; a user with several districts picks among their own
  const canSelectAnyDistrict = role === 'admin' || isHeadOffice || !isSingleDistrictUser();
  const ownDistrictId = myDistrictIds()[0] || localStorage.getItem('districtId') || '';

  const [form, setForm] = useState(() => (record ? fromRecord(record) : blankForm(canSelectAnyDistrict ? '' : ownDistrictId)));
  const [respondents, setRespondents] = useState(() =>
    record?.respondents?.length
      ? record.respondents.map(r => withKey({ name: r.name, designation: r.designation, office: r.office, department: r.department, subDepartment: r.subDepartment || '' }))
      : [withKey(blankRespondent())]
  );
  const [triedSave, setTriedSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');
  const serverErrorRef = useRef(null);

  const set = (key, value) => setForm(prev => ({ ...prev, [key]: value }));

  const districtOptions = useMemo(
    () => visibleDistricts(districts).map(d => ({ value: d.id, label: d.shortName ? `${d.name} (${d.shortName})` : d.name })),
    [districts]
  );
  const selectedDistrict = districts.find(d => d.id === form.districtId);
  const districtCode = districtCodeOf(selectedDistrict);
  const previewNo = formatPetitionNo({ districtCode, number: form.number, year: form.year.length === 4 ? form.year : '' });

  const allegationOptions = useMemo(() => {
    const names = allegations.map(a => a.name);
    if (form.allegation && !names.includes(form.allegation)) names.unshift(form.allegation);
    return names;
  }, [allegations, form.allegation]);

  const departmentOptions = useMemo(() => departments.map(d => ({ value: d.name, label: d.name })), [departments]);
  const subDepartmentsOf = useMemo(() => {
    const byName = new Map(departments.map(d => [d.name, d.id]));
    return (deptName) => {
      const deptId = byName.get(deptName);
      return deptId ? subDepartments.filter(s => s.parentId === deptId).map(s => s.name) : [];
    };
  }, [departments, subDepartments]);

  // Verification officers of the petition's district, as the IO list of the court case form
  const officerOptions = useMemo(() => {
    if (!form.districtId) return [];
    const opts = officers
      .filter(o => o.districtId === form.districtId && !isVacantOfficer(o))
      .map(o => ({ value: o.name, label: `${o.name} (${o.designation})`, designation: o.designation }));
    if (form.verificationOfficerName && !opts.some(o => o.value === form.verificationOfficerName)) {
      opts.unshift({ value: form.verificationOfficerName, label: form.verificationOfficerName, designation: form.verificationOfficerDesignation });
    }
    return opts;
  }, [officers, form.districtId, form.verificationOfficerName, form.verificationOfficerDesignation]);

  const errors = useMemo(
    () => (triedSave ? validate(form, respondents, { today, subDepartmentsOf }) : {}),
    [triedSave, form, respondents, today, subDepartmentsOf]
  );
  const err = (key) => errors[key];

  const handleDistrictChange = (districtId) => {
    setForm(prev => ({ ...prev, districtId, verificationOfficerName: '', verificationOfficerDesignation: '' }));
  };

  const handleOfficerChange = (name) => {
    const match = officerOptions.find(o => o.value === name);
    setForm(prev => ({ ...prev, verificationOfficerName: name || '', verificationOfficerDesignation: name ? (match?.designation || '') : '' }));
  };

  const handleStatusChange = (status) => {
    setForm(prev => ({ ...prev, status, statusDate: statusNeedsDate(status) ? prev.statusDate : '' }));
  };

  const setRespondent = (key, field, value) => {
    setRespondents(prev => prev.map(r => {
      if (r.key !== key) return r;
      // A new department clears the sub department chosen for the old one
      return field === 'department' ? { ...r, department: value || '', subDepartment: '' } : { ...r, [field]: value };
    }));
  };
  const addRespondent = () => {
    if (respondents.length >= MAX_RESPONDENTS) return;
    setRespondents(prev => [...prev, withKey(blankRespondent())]);
  };
  const removeRespondent = (key) => setRespondents(prev => prev.filter(r => r.key !== key));

  const scrollToFirstError = () => {
    requestAnimationFrame(() => {
      const el = document.querySelector('[data-invalid="true"]');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTriedSave(true);
    setServerError('');
    const found = validate(form, respondents, { today, subDepartmentsOf });
    const count = Object.keys(found).length;
    if (count > 0) {
      showError(`Fill all mandatory fields marked * — ${count} field${count === 1 ? ' is' : 's are'} missing or not valid.`);
      scrollToFirstError();
      return;
    }

    const payload = {
      ...form,
      number: Number(form.number),
      year: Number(form.year),
      statusDate: statusNeedsDate(form.status) ? form.statusDate : null,
      ...Object.fromEntries(PROCESS_DATES.filter(d => !d.required).map(d => [d.key, form[d.key] || null])),
      respondents: respondents.map(r => ({
        name: r.name, designation: r.designation, office: r.office, department: r.department, subDepartment: r.subDepartment || null
      }))
    };

    setSaving(true);
    try {
      const res = await apiFetch(isEdit ? `/general-petitions/${record.id}` : '/general-petitions', {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = json.error || 'Could not save the petition. Please try again.';
        setServerError(message);
        showError(message);
        requestAnimationFrame(() => serverErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        return;
      }
      showSuccess(isEdit ? `Petition ${json.petitionNo} updated.` : `Petition ${json.petitionNo} registered.`);
      navigate('/general-petitions');
    } catch (error) {
      console.error('Save general petition failed', error);
      showError('Could not save the petition. Please check the connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const respondentCell = (r, field, placeholder) => {
    const error = err(`r.${r.key}.${field}`);
    return (
      <td className="py-2.5 px-3" data-invalid={error ? 'true' : undefined}>
        <input
          type="text"
          maxLength={MAX.respondentField}
          className={inputCls(error)}
          placeholder={placeholder}
          value={r[field]}
          onChange={e => setRespondent(r.key, field, e.target.value)}
        />
        {error && <p className="mt-1 text-[11px] font-semibold text-brick">{error}</p>}
      </td>
    );
  };

  const saveLabel = saving ? 'Saving…' : (isEdit ? 'Save Changes' : 'Create Petition');

  return (
    <form onSubmit={handleSubmit} className="space-y-5 w-full pb-2" noValidate>
      {/* Page header */}
      <div className="bg-[#FFFDF7] border border-rule rounded-xl shadow-soft">
        <div className="flex items-start justify-between flex-wrap gap-4 p-5 lg:px-7">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => navigate('/general-petitions')}
              className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-text-soft hover:text-ink-text mb-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to General Petitions
            </button>
            <h2 className="text-[22px] font-serif font-semibold text-ink-text leading-tight">
              {isEdit ? 'Edit General Petition' : 'Register General Petition'}
            </h2>
            <p className="text-[13px] text-ink-text-soft mt-1">
              {isEdit
                ? <>Updating <span className="font-mono font-semibold text-[#000E89]">{record.petitionNo}</span></>
                : 'ಸಾಮಾನ್ಯ ಅರ್ಜಿ ನೋಂದಣಿ · Every field marked * is required.'}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={() => navigate('/general-petitions')} className="btn btn-secondary" disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save className="w-4 h-4" /> {saveLabel}
            </button>
          </div>
        </div>
      </div>

      {serverError && (
        <div ref={serverErrorRef} className="scroll-mt-28 p-3.5 rounded-xl bg-brick-bg border border-brick-soft text-brick flex items-start gap-2.5" role="alert">
          <AlertCircle className="w-[18px] h-[18px] flex-shrink-0 mt-0.5" />
          <div className="text-[13px] font-medium">{serverError}</div>
        </div>
      )}

      {/* I. Petition */}
      <Section id="gp-petition" step="I" title="Petition Details" subtitle="District, number and year make the petition number." icon={Inbox}>
        <Group title="Petition Number">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <F label="District" error={err('districtId')} hint={districtCode ? `Code: ${districtCode}` : undefined}>
              <SearchableSelect
                value={form.districtId}
                onChange={handleDistrictChange}
                options={districtOptions}
                label="Select District"
                placeholder="Select district"
                disabled={!canSelectAnyDistrict}
                error={!!err('districtId')}
              />
            </F>
            <F label="Petition No" error={err('number')} hint="4 digits · 0001–9999">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="0001"
                className={`${inputCls(err('number'))} font-mono tracking-[0.2em] text-center`}
                value={form.number}
                onChange={e => set('number', e.target.value.replace(/\D/g, '').slice(0, 4))}
                onBlur={() => { if (form.number && Number(form.number) > 0) set('number', form.number.padStart(4, '0')); }}
              />
            </F>
            <F label="Year" error={err('year')} hint="YYYY">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder={String(new Date().getFullYear())}
                className={`${inputCls(err('year'))} font-mono tracking-[0.2em] text-center`}
                value={form.year}
                onChange={e => set('year', e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
            </F>
            <div className="flex flex-col gap-1.5 min-w-0">
              <span className="text-[13px] font-semibold text-ink-text">Generated Petition No.</span>
              <div className="h-full min-h-[46px] rounded-lg border border-[#CBD8EF] bg-[#EEF2FB] px-3.5 flex items-center" title="Format: KLA / C&T / PET / District Code / Number / Year">
                <span className="font-mono text-[14.5px] font-semibold text-[#000E89] tracking-wide truncate">{previewNo}</span>
              </div>
            </div>
          </div>
        </Group>
        <Group title="Receipt">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <F label="Date of Petition" error={err('petitionDate')}>
              <input type="date" max={today} className={inputCls(err('petitionDate'))} value={form.petitionDate} onChange={e => set('petitionDate', e.target.value)} />
            </F>
            <F label="Received From" error={err('receivedFrom')}>
              <select className={inputCls(err('receivedFrom'))} value={form.receivedFrom} onChange={e => set('receivedFrom', e.target.value)}>
                <option value="">Select</option>
                {RECEIVED_FROM.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </F>
          </div>
        </Group>
      </Section>

      {/* II. Petitioner */}
      <Section id="gp-petitioner" step="II" title="Petitioner Details" subtitle="The person who sent the petition." icon={User}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
          <F label="Name of Petitioner" error={err('petitionerName')} hint={`${form.petitionerName.length}/${MAX.petitionerName}`} className="lg:col-span-2">
            <input type="text" maxLength={MAX.petitionerName} className={inputCls(err('petitionerName'))} placeholder="Full name" value={form.petitionerName} onChange={e => set('petitionerName', e.target.value)} />
          </F>
          <F label="Mobile No." error={err('petitionerMobile')} hint="10 digits">
            <input
              type="text"
              inputMode="numeric"
              className={`${inputCls(err('petitionerMobile'))} font-mono tracking-wider`}
              placeholder="9876543210"
              value={form.petitionerMobile}
              onChange={e => set('petitionerMobile', mobileDigits(e.target.value))}
            />
          </F>
          <F label="Address" error={err('petitionerAddress')} hint={`${form.petitionerAddress.length}/${MAX.petitionerAddress}`} className="sm:col-span-2 lg:col-span-4">
            <textarea rows={2} maxLength={MAX.petitionerAddress} className={`${inputCls(err('petitionerAddress'))} resize-y`} placeholder="House / street, place, taluk, district, PIN" value={form.petitionerAddress} onChange={e => set('petitionerAddress', e.target.value)} />
          </F>
        </div>
      </Section>

      {/* III. Respondents */}
      <Section id="gp-respondents" step="III" title="Respondent Details" subtitle={`The public servants complained against · up to ${MAX_RESPONDENTS}.`} icon={Users}>
        <div data-invalid={err('respondents') ? 'true' : undefined}>
          <div className="overflow-x-auto rounded-lg border border-rule/70 bg-white">
            <table className="w-full min-w-[980px]">
              <thead className="bg-[#FAF6ED] border-b border-rule/70">
                <tr>
                  <th className={`${thClass} w-[52px] text-center`}>#</th>
                  <th className={thClass}>Respondent Name <span className="text-brick">*</span></th>
                  <th className={thClass}>Designation <span className="text-brick">*</span></th>
                  <th className={thClass}>Office <span className="text-brick">*</span></th>
                  <th className={`${thClass} w-[220px]`}>Department <span className="text-brick">*</span></th>
                  <th className={`${thClass} w-[220px]`}>Sub Department <span className="text-brick">*</span></th>
                  <th className={`${thClass} w-[52px]`} />
                </tr>
              </thead>
              <tbody className="divide-y divide-rule/50">
                {respondents.map((r, idx) => {
                  const subs = r.department ? subDepartmentsOf(r.department) : [];
                  const deptError = err(`r.${r.key}.department`);
                  const subError = err(`r.${r.key}.subDepartment`);
                  return (
                    <tr key={r.key} className="[&>td]:align-top">
                      <td className="py-2.5 px-3 text-center !align-middle"><RowNumber n={idx + 1} /></td>
                      {respondentCell(r, 'name', 'Full name')}
                      {respondentCell(r, 'designation', 'e.g. Village Accountant')}
                      {respondentCell(r, 'office', 'e.g. Taluk Office, Hunsur')}
                      <td className="py-2.5 px-3" data-invalid={deptError ? 'true' : undefined}>
                        <SearchableSelect
                          className="w-full"
                          value={r.department}
                          onChange={val => setRespondent(r.key, 'department', val)}
                          options={departmentOptions}
                          label="Department"
                          placeholder="Select department"
                          error={!!deptError}
                        />
                        {deptError && <p className="mt-1 text-[11px] font-semibold text-brick">{deptError}</p>}
                      </td>
                      <td className="py-2.5 px-3" data-invalid={subError ? 'true' : undefined}>
                        <SearchableSelect
                          className="w-full"
                          value={r.subDepartment}
                          onChange={val => setRespondent(r.key, 'subDepartment', val || '')}
                          options={subs}
                          label="Sub Department"
                          placeholder={!r.department ? 'Select department first' : subs.length ? 'Select sub department' : 'No sub departments'}
                          disabled={!r.department || subs.length === 0}
                          error={!!subError}
                        />
                        {subError && <p className="mt-1 text-[11px] font-semibold text-brick">{subError}</p>}
                      </td>
                      <td className="py-2.5 px-2 text-center !align-middle">
                        {respondents.length > 1 && <RemoveRowButton onClick={() => removeRespondent(r.key)} label={`Remove respondent ${idx + 1}`} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {err('respondents') && <p className="mt-1.5 text-[11.5px] font-semibold text-brick">{err('respondents')}</p>}
          <AddRowButton onClick={addRespondent} disabled={respondents.length >= MAX_RESPONDENTS} label="Add Respondent" />
        </div>
      </Section>

      {/* IV. Processing */}
      <Section id="gp-processing" step="IV" title="Processing" subtitle="Receipt in C&T, allegation, and the steps up to the report from the unit." icon={ClipboardList}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-4">
          <F label="Date of Receipt in C&T" error={err('receiptDate')}>
            <input type="date" max={today} className={inputCls(err('receiptDate'))} value={form.receiptDate} onChange={e => set('receiptDate', e.target.value)} />
          </F>
          <F label="Allegation" error={err('allegation')}>
            <select className={inputCls(err('allegation'))} value={form.allegation} onChange={e => set('allegation', e.target.value)}>
              <option value="">Select</option>
              {allegationOptions.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </F>
          <div className="hidden lg:block" />
          {PROCESS_DATES.filter(d => d.key !== 'receiptDate').map(d => (
            <F key={d.key} label={d.label} required={d.required} error={err(d.key)}>
              <input type="date" max={today} className={inputCls(err(d.key))} value={form[d.key]} onChange={e => set(d.key, e.target.value)} />
            </F>
          ))}
        </div>
      </Section>

      {/* V. Status & verification */}
      <Section id="gp-status" step="V" title="Status & Verification" subtitle="Where the petition stands, and the officer who verified it." icon={BadgeCheck}>
        <Group title="Status">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <F label="Status" error={err('status')}>
              <select className={inputCls(err('status'))} value={form.status} onChange={e => handleStatusChange(e.target.value)}>
                <option value="">Select</option>
                {STATUSES.map(v => <option key={v} value={v}>{v}</option>)}
              </select>
            </F>
            {statusNeedsDate(form.status) && (
              <F label={statusDateLabel(form.status)} error={err('statusDate')}>
                <input type="date" max={today} className={inputCls(err('statusDate'))} value={form.statusDate} onChange={e => set('statusDate', e.target.value)} />
              </F>
            )}
          </div>
        </Group>
        <Group title="Verification Officer" hint="Officers of the selected district, from the officers roster.">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <F label="Verification Officer Name" error={err('verificationOfficerName')} className="lg:col-span-2">
              <SearchableSelect
                value={form.verificationOfficerName}
                onChange={handleOfficerChange}
                options={officerOptions}
                label="Verification Officer"
                placeholder={form.districtId ? (officerOptions.length ? 'Select officer' : 'No officers in this district') : 'Select the district first'}
                disabled={!form.districtId}
                error={!!err('verificationOfficerName')}
              />
            </F>
            <F label="Verification Officer Designation" error={err('verificationOfficerDesignation')} className="lg:col-span-2">
              <input type="text" readOnly className={`${inputCls(err('verificationOfficerDesignation'))} bg-[#FAF6ED] cursor-default`} placeholder="Filled from the officer" value={form.verificationOfficerDesignation} />
            </F>
          </div>
        </Group>
      </Section>

      {/* VI. Remarks */}
      <Section id="gp-remarks" step="VI" title="Remarks" subtitle="Optional." icon={MessageSquareText}>
        <F label="Remarks" required={false} hint={`${form.remarks.length}/${MAX.remarks}`}>
          <textarea rows={4} maxLength={MAX.remarks} className="app-input resize-y" placeholder="Any other details" value={form.remarks} onChange={e => set('remarks', e.target.value)} />
        </F>
      </Section>

      <div className="flex items-center justify-end gap-2.5 pt-1">
        <button type="button" onClick={() => navigate('/general-petitions')} className="btn btn-secondary" disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Save className="w-4 h-4" /> {saveLabel}
        </button>
      </div>
    </form>
  );
}
