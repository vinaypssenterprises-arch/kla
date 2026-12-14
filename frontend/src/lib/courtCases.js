import { apiFetch } from './api';

// Must match backend/routes/courtCases.js
export const HC_BENCHES = ['Bengaluru', 'Dharwad', 'Kalburgi'];
export const canonicalBench = (value) => {
  const s = String(value || '').trim().toLowerCase();
  if (!s) return '';
  if (s.startsWith('kal')) return 'Kalburgi';
  if (s.startsWith('beng') || s.startsWith('bang')) return 'Bengaluru';
  if (s.startsWith('dhar')) return 'Dharwad';
  return String(value || '').trim();
};
export const CASE_STATUSES = ['Vacated', 'Quashed', 'Quash'];
export const PENDING = 'Pending';

export const CASE_TYPES = ['Trap', 'DA', 'Criminal Misconduct'];
export const CASE_STAGES = [
  'Under investigation',
  'Final Report Submitted',
  'Charge Sheeted',
  'PT'
];
// Stage of the PT (trial); at Judgement the result and its date are required
export const PT_STAGES = ['Appearance', 'Hearing before charge', 'Framing of charge', 'Examination of witness', 'CrPC 313 / BNSS 351 statement', 'Argument', 'Judgement'];
export const PT_JUDGEMENT = 'Judgement';
export const JUDGEMENT_RESULTS = ['Acquittal', 'Conviction'];
export const judgementDateLabel = (result) => (result === 'Conviction' ? 'Conviction Date' : 'Acquittal Date');

export const HC_PETITION_TYPES = ['WP', 'Crl.Pet', 'Appeal', 'Others'];

// Required in every High Court petition block, in the order they appear in the form
export const HC_REQUIRED_FIELDS = [
  ['hcBench', 'High Court Bench'],
  ['hcPetitionType', 'Petition Type'],
  ['hcPetitionNo', 'Petition No.'],
  ['hcPetitionDate', 'Date of Petition'],
  ['hcRespondents', 'Respondents'],
  ['hcStayDate', 'Date of Stay'],
  ['hcStayType', 'Stay Type']
];
export const QUASH_VALUES = ['Quash', 'Quashed'];
export const isPetitionQuashed = (p) => QUASH_VALUES.includes(p?.hcCourtOrders);
export const missingPetitionFields = (p) => HC_REQUIRED_FIELDS.filter(([f]) => !String(p?.[f] ?? '').trim());
export const HC_COURT_ORDERS = ['Vacated', 'Quashed'];
export const COUNSEL_INFO_STATUSES = ['Given', 'Not Given'];
export const PARAWISE_STATUSES = ['Submitted', 'Not Submitted'];
export const HEARING_STATUSES = ['Listed', 'Not Listed'];
export const CLC_OPINIONS = ['Fit', 'Not Fit'];
export const SC_PETITION_TYPES = ['Slp No', 'Crl. Diary No'];

export const parseCrimeNo = (crimeNo) => {
  const defaultYear = new Date().getFullYear().toString();
  if (!crimeNo) return { districtCode: '', number: '', year: defaultYear };
  const parts = crimeNo.split('/');
  if (parts.length >= 4 && parts[0]?.toUpperCase() === 'KLA') {
    return {
      districtCode: parts[1] || '',
      number: parts[2] ? parts[2].padStart(3, '0') : '',
      year: parts[3] || defaultYear
    };
  }
  const m = crimeNo.match(/KLA\/([A-Z0-9]+)\/(\d{1,3})\/(\d{4})/i);
  if (m) {
    return {
      districtCode: m[1],
      number: m[2].padStart(3, '0'),
      year: m[3]
    };
  }
  return { districtCode: '', number: '', year: defaultYear };
};

// Case numbers like 1250/2024 or 101887-2023: letters, digits and / - . ( ) only
export const onlyCaseNo = (v) => v.replace(/[^A-Za-z0-9/\-.() ]/g, '').slice(0, 20);

export const formatCrimeNo = ({ districtCode, number, year }) => {
  const numPadded = number ? String(number).padStart(3, '0') : '';
  return `KLA/${districtCode || '___'}/${numPadded || '___'}/${year || '____'}`;
};

/* ── AGO status and High Court stay details ───────────────────────────────────────────
 * Every AGO has a status. AGOs on "Stay" or "Quashed" have High Court petition details
 * (ago.petitionId). AGOs who filed together share one petition, so a case can have
 * several petitions; Supreme Court details belong to the petition they arise from.
 * Must match backend/routes/courtCases.js. */
export const AGO_STAY = 'Stay';
export const AGO_QUASHED = 'Quashed';
export const AGO_STATUSES = ['Under investigation', 'Charge Sheeted', AGO_STAY, AGO_QUASHED];
export const hasPetitionStatus = (status) => status === AGO_STAY || status === AGO_QUASHED;

export const PETITION_TEXT_FIELDS = [
  'hcBench', 'hcCourtHall', 'hcPetitionType', 'hcPetitionNo', 'hcStayType', 'hcRespondents',
  'hcCounselInfoStatus', 'hcParawiseStatus', 'hcHearingStatus',
  'hcCourtOrders', 'hcCounselName', 'hcClcOpinion', 'petitionerAppealToSc',
  'scPetitionType', 'scPetitionNo', 'scPetitionerName', 'scRespondents', 'scCourtOrders', 'scCounselName'
];
export const PETITION_DATE_FIELDS = [
  'hcPetitionDate', 'hcStayDate', 'hcCounselInformedDate', 'hcParawiseRemarksDate', 'hcNextHearingDate',
  'hcClcIntimationDate', 'hcClcOpinionDate', 'scPetitionDate', 'scHearingDate'
];

export const blankPetition = (key) => ({
  key,
  ...Object.fromEntries([...PETITION_TEXT_FIELDS, ...PETITION_DATE_FIELDS].map(f => [f, '']))
});

// Status of the stay in the High Court. Amber / blue / red was validated for colour-blind
// separation (a red-green pair failed), and every use also carries the text label.
export const STATUS_META = {
  Pending: { label: 'Stay', stamp: 'stamp-warning', color: '#C98A10' },
  Vacated: { label: 'Vacated', stamp: 'stamp-info', color: '#1D6FA8' },
  Quash: { label: 'Quashed', stamp: 'stamp-danger', color: '#B3261E' },
  Quashed: { label: 'Quashed', stamp: 'stamp-danger', color: '#B3261E' }
};

export const statusOf = (value) => {
  if (value === 'Quashed') return 'Quash';
  return CASE_STATUSES.includes(value) ? value : PENDING;
};

// 'Pending' (no order yet — stay in force) | 'Vacated' | 'Quash'
export const petitionStatus = (p) => statusOf(p?.hcCourtOrders);

// "WP 1250/2024" — numbers typed with their own prefix ("Crl.P 1234/2023") are left as they are
export const petitionLabel = (p) => {
  if (!p?.hcPetitionNo) return '';
  return /^[A-Za-z]/.test(p.hcPetitionNo) || !p.hcPetitionType ? p.hcPetitionNo : `${p.hcPetitionType} ${p.hcPetitionNo}`;
};

export const petitionersOf = (petition, agos = []) => agos.filter(a => a.petitionId === petition.id);

export const petitionerNames = (petition, agos = []) =>
  petitionersOf(petition, agos).map(a => a.name).filter(Boolean).join(', ');

/* Stay position of one AGO — that of the petition they filed. `status` is 'Pending' (stay in
 * force) | 'Vacated' | 'Quash', or null when the AGO is not on stay. */
export const agoStayStatus = (ago, petitions = []) => {
  const petition = ago.petitionId ? petitions.find(p => p.id === ago.petitionId) : null;
  return { status: petition ? petitionStatus(petition) : null, petition: petition || null };
};

/* Stay position of a whole case: per-petition counts, one row per AGO, and how much of the
 * case a stay in force covers — 'none', 'partial' (some AGOs) or 'full' (all of them). */
export const caseStaySummary = (c) => {
  const petitions = c?.petitions || [];
  const agos = c?.agos || [];
  const counts = { Pending: 0, Vacated: 0, Quash: 0 };
  petitions.forEach(p => { counts[petitionStatus(p)]++; });
  const agoRows = agos.map(ago => ({ ago, ...agoStayStatus(ago, petitions) }));
  const agoUnderStay = agoRows.filter(r => r.status === PENDING).length;
  let level = 'none';
  if (counts.Pending > 0) level = agos.length === 0 || agoUnderStay === agos.length ? 'full' : 'partial';
  // Headline status: a stay in force outranks a vacated one, which outranks a quashed one
  const overall = counts.Pending ? PENDING : counts.Vacated ? 'Vacated' : counts.Quash ? 'Quash' : null;
  return { petitions, counts, agoRows, agoTotal: agos.length, agoUnderStay, level, overall };
};

// "Stay: 2 of 4 AGOs" — only worth saying when the stay does not cover everyone
export const stayCoverageLabel = (summary) =>
  summary.level === 'partial' ? `Stay: ${summary.agoUnderStay} of ${summary.agoTotal} AGOs` : '';

// One-hue ramp for stay aging (light → dark = older stay); "not recorded" stays neutral
export const AGING_COLORS = {
  lt6m: '#F2D9A6',
  '6to12m': '#E0AE4C',
  '1to2y': '#B07A12',
  '2plus': '#6E4A08',
  na: '#D9D2B4'
};

export async function fetchCourtCaseAnalytics(districtId = '', caseType = '') {
  const params = new URLSearchParams();
  if (districtId) params.set('districtId', districtId);
  if (caseType) params.set('caseType', caseType);
  const qs = params.toString() ? `?${params}` : '';
  const res = await apiFetch(`/court-cases/meta/analytics${qs}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Failed to load court case analytics (${res.status})`);
  }
  return res.json();
}

// "24 Sep 2026" — a fixed three-letter month (some browsers write "Sept")
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const formatCaseDate = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return `${String(dt.getDate()).padStart(2, '0')} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
};

export const daysBetween = (from, to = new Date()) =>
  from ? Math.max(0, Math.floor((new Date(to).getTime() - new Date(from).getTime()) / (24 * 60 * 60 * 1000))) : null;

export const formatDuration = (days) => {
  if (days === null || days === undefined) return '—';
  if (days < 31) return `${days} day${days === 1 ? '' : 's'}`;
  if (days < 365) return `${Math.floor(days / 30)} mo`;
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  return `${years} yr${years === 1 ? '' : 's'}${months ? ` ${months} mo` : ''}`;
};

export const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

/* ── Stage of the case (reports and dashboard) ───────────────────────────────────────
 * One-hue navy ramp: light = early (under investigation) → dark = in trial. "Not recorded"
 * stays neutral. Keys match totals.stages from /court-cases/meta/analytics. */
export const STAGE_META = [
  { key: 'ui', label: 'Under investigation', short: 'Under Inv.', value: 'Under investigation', color: '#AFC0EE' },
  { key: 'fr', label: 'Final Report Submitted', short: 'FR Submitted', value: 'Final Report Submitted', color: '#6F86D6' },
  { key: 'cs', label: 'Charge Sheeted', short: 'Charge Sheeted', value: 'Charge Sheeted', color: '#2F49B8' },
  { key: 'pt', label: 'PT', short: 'PT', value: 'PT', color: '#000E89' },
  { key: 'none', label: 'Stage not recorded', short: 'Not set', value: '__none', color: '#D9D2B4' }
];
// Type of case. Cyan / violet / pink were checked for colour-blind separation from each other
// and from the amber used for Stay; every use also carries the text label.
export const TYPE_META = [
  { key: 'trap', label: 'Trap', short: 'Trap', value: 'Trap', color: '#0891B2' },
  { key: 'da', label: 'DA', short: 'DA', value: 'DA', color: '#7C3AED' },
  { key: 'cm', label: 'Criminal Misconduct', short: 'Crl. Misconduct', value: 'Criminal Misconduct', color: '#DB2777' }
];
export const TYPE_NOT_RECORDED = { key: 'other', label: 'Type not recorded', short: 'Not set', value: '__none', color: '#C9CFDC' };

// Status recorded against each AGO — the stage colours, with the amber of Stay and brick-red of Quashed
export const AGO_STATUS_META = [
  { key: 'ui', label: 'Under investigation', short: 'Under Inv.', value: 'Under investigation', color: '#AFC0EE' },
  { key: 'cs', label: 'Charge Sheeted', short: 'Charge Sheeted', value: 'Charge Sheeted', color: '#2F49B8' },
  { key: 'stay', label: 'Stay', short: 'Stay', value: 'Stay', color: '#C98A10' },
  { key: 'quash', label: 'Quashed', short: 'Quashed', value: 'Quashed', color: '#B3261E' }
];

// Short column headings for the stage of the PT
export const PT_STAGE_SHORT = {
  Appearance: 'Appearance',
  'Hearing before charge': 'Hearing Before Charge',
  'Framing of charge': 'Framing of Charge',
  'Examination of witness': 'Exam. of Witness',
  'CrPC 313 / BNSS 351 statement': 'CrPC 313 / BNSS 351',
  Argument: 'Argument',
  Judgement: 'Judgement'
};
// Investigation age (time since FIR), light → dark = older
export const INV_AGE_COLORS = { lt1y: '#E7D9B0', '1to2y': '#D2AE5A', '2to5y': '#A8721A', '5plus': '#6E4A08', na: '#D9D2B4' };
