// General Petition module: the fixed lists and limits of the form (kept in step with
// backend/routes/generalPetitions.js) and small display helpers.

export const RECEIVED_FROM = ['LOKAYUKTA', 'ADGP', 'IGP', 'DIGP', 'SP ADMIN', 'Post', 'Received from UNIT'];

export const STATUSES = ['Pending', 'DE Recommended', 'Closed', '17A', 'DA', 'Registrar'];
// Every status except Pending asks for its date
export const STATUS_WITHOUT_DATE = 'Pending';
export const statusNeedsDate = (status) => !!status && status !== STATUS_WITHOUT_DATE;
export const statusDateLabel = (status) => (statusNeedsDate(status) ? `${status} Date` : 'Status Date');

export const MAX = { petitionerName: 50, petitionerAddress: 200, respondentField: 50, remarks: 1000 };
export const MAX_RESPONDENTS = 50;

// The processing dates of a petition, in the order of the form
export const PROCESS_DATES = [
  { key: 'receiptDate', label: 'Date of Receipt in C&T', required: true },
  { key: 'putUpDate', label: 'Put up to IGP/DIGP', required: false },
  { key: 'adgpApprovalDate', label: 'Approval by ADGP', required: false },
  { key: 'memoToUnitDate', label: 'Memo to UNIT', required: false },
  { key: 'reportReceivedDate', label: 'Report Received from UNIT', required: false }
];

export const STATUS_TONE = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  'DE Recommended': 'bg-[#EEF1FB] text-[#000E89] border-[#C9D3F2]',
  Closed: 'bg-stone-100 text-stone-700 border-stone-300',
  '17A': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  DA: 'bg-violet-50 text-violet-800 border-violet-200',
  Registrar: 'bg-sky-50 text-sky-800 border-sky-200'
};

export const districtCodeOf = (district) =>
  district ? (district.shortName || district.name.slice(0, 3)).toUpperCase() : '';

// KLA/C&T/PET/[DIST]/[NUM]/[YEAR]
export const formatPetitionNo = ({ districtCode, number, year }) =>
  `KLA/C&T/PET/${districtCode || '___'}/${number ? String(number).padStart(4, '0') : '____'}/${year || '____'}`;

// Today in India, as YYYY-MM-DD (the latest date a field may take)
export const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

// Stored dates are midnight UTC of the day
export const dayOf = (v) => (v ? String(v).slice(0, 10) : '');

export const fmtDay = (v) => {
  const d = dayOf(v);
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return `${day}-${m}-${y}`;
};

export const blankRespondent = () => ({ name: '', designation: '', office: '', department: '', subDepartment: '' });
