/* Counting rules of the 17-A petitions reports.
 * The Reports page (Unit Proposals) and the Enforcement Dashboard both count with these
 * functions, so the two always show the same numbers. */

// Standard Karnataka Lokayukta Police Divisions / SP Units Order
export const PREFERRED_DISTRICT_ORDER = [
  'Bengaluru City 1', 'Bengaluru City 2', 'Bengaluru Rural', 'Bengaluru South',
  'Bagalkote', 'Ballari', 'Belagavi', 'Bidar', 'Chamarajanagar',
  'Chikkaballapura', 'Chikkamagaluru', 'Chitradurga', 'Davanagere', 'Dharwad',
  'Gadag', 'Hassan', 'Haveri', 'Kalaburagi', 'Karwar', 'Kodagu', 'Kolar',
  'Koppal', 'Mandya', 'Mangalore', 'Mysuru', 'Raichur', 'Shivamogga',
  'Tumakuru', 'Udupi', 'Vijayanagara', 'Vijayapura', 'Yadgir'
];

export function normalizeDistrictName(rawName) {
  if (!rawName) return 'OTHER';
  const clean = rawName.trim().toUpperCase();
  if (clean.includes('SP-1') || clean.includes('SP 1') || clean === 'SP1 BNG CITY' || clean === 'BENGALURU CITY 1' || clean === 'BANGALORE CITY 1') return 'Bengaluru City 1';
  if (clean.includes('SP-2') || clean.includes('SP 2') || clean === 'SP2 BNG CITY' || clean === 'BENGALURU CITY 2' || clean === 'BANGALORE CITY 2') return 'Bengaluru City 2';
  if (clean === 'BENGALURU URBAN' || clean === 'BANGALORE URBAN') return 'Bengaluru City 1';
  if (clean === 'BENGALURU RURAL' || clean === 'BANGALORE RURAL') return 'Bengaluru Rural';
  if (clean === 'BENGALURU SOUTH' || clean === 'BANGALORE SOUTH') return 'Bengaluru South';
  if (clean === 'BAGALKOTE' || clean === 'BAGALKOT') return 'Bagalkote';
  if (clean === 'BELAGAVI' || clean === 'BELGAVI') return 'Belagavi';
  if (clean === 'BALLARI' || clean === 'BELLARY') return 'Ballari';
  if (clean === 'BIDAR') return 'Bidar';
  if (clean === 'CHAMARAJANAGAR' || clean === 'CHAMRAJNAGAR') return 'Chamarajanagar';
  if (clean === 'CHIKKABALLAPURA' || clean === 'CHIKKABALLAPUR') return 'Chikkaballapura';
  if (clean === 'CHIKKAMAGALURU' || clean === 'CHIKKAMAGALUR') return 'Chikkamagaluru';
  if (clean === 'CHITRADURGA') return 'Chitradurga';
  if (clean === 'DAVANAGERE' || clean === 'DAVANGERE') return 'Davanagere';
  if (clean === 'DHARWAD') return 'Dharwad';
  if (clean === 'GADAG') return 'Gadag';
  if (clean === 'HASSAN') return 'Hassan';
  if (clean === 'HAVERI') return 'Haveri';
  if (clean === 'HOSPET' || clean === 'VIJAYANAGARA') return 'Vijayanagara';
  if (clean === 'KALABURAGI' || clean === 'KALBURGI') return 'Kalaburagi';
  if (clean === 'KARWAR' || clean === 'UTTARA KANNADA') return 'Karwar';
  if (clean === 'KODAGU') return 'Kodagu';
  if (clean === 'KOLAR') return 'Kolar';
  if (clean === 'KOPPAL') return 'Koppal';
  if (clean === 'MANDYA') return 'Mandya';
  if (clean === 'MANGALORE' || clean === 'DAKSHINA KANNADA') return 'Mangalore';
  if (clean === 'MYSURU' || clean === 'MYSORE') return 'Mysuru';
  if (clean === 'RAICHUR') return 'Raichur';
  if (clean === 'RAMANAGARA') return 'Bengaluru South'; // Ramanagara district was renamed Bengaluru South
  if (clean === 'SHIVAMOGGA') return 'Shivamogga';
  if (clean === 'TUMAKURU' || clean === 'TUMKUR') return 'Tumakuru';
  if (clean === 'UDUPI') return 'Udupi';
  if (clean === 'VIJAYAPURA' || clean === 'BIJAPUR') return 'Vijayapura';
  if (clean === 'YADGIR') return 'Yadgir';
  if (clean === 'HEAD OFFICE') return 'Head Office';
  return rawName.trim();
}

export function getLocalDateString(d) {
  if (!d) return '';
  const dateObj = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dateObj.getTime())) return '';
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPetitionDateStr(p) {
  if (p.proposalSentDate) {
    const s = getLocalDateString(p.proposalSentDate);
    if (s) return s;
  }
  if (p.createdAt) {
    const s = getLocalDateString(p.createdAt);
    if (s) return s;
  }
  return getLocalDateString(new Date());
}

export function getPetitionYear(p) {
  if (p.petitionNo && typeof p.petitionNo === 'string') {
    const m = p.petitionNo.match(/\/(\d{4})$/);
    if (m) {
      const y = parseInt(m[1], 10);
      if (y >= 2000 && y <= 2099) return y;
    }
  }
  if (p.proposalSentDate) {
    const d = new Date(p.proposalSentDate);
    if (!isNaN(d.getTime())) return d.getFullYear();
  }
  if (p.createdAt) {
    const d = new Date(p.createdAt);
    if (!isNaN(d.getTime())) return d.getFullYear();
  }
  return new Date().getFullYear();
}

// "Register FIR" was the same status as "Registered FIR"; it is counted as Registered FIR
export const PE_STATUS_COLUMNS = [
  'Registered FIR',
  'PE Pending',
  'Recommended to DE',
  'Close',
  'High Court Stay'
];

export function normalizePeStatus(status) {
  if (!status) return '';
  const s = String(status).trim().toLowerCase();
  if (s === 'registered fir' || s === 'fir registered' || s === 'register fir') return 'Registered FIR';
  if (s === 'pe pending' || s === 'pending pe' || s === 'pe') return 'PE Pending';
  if (s === 'recommended to de' || s.includes('recommend') || s.includes('de')) return 'Recommended to DE';
  if (s === 'close' || s === 'closed') return 'Close';
  if (s === 'high court stay' || s.includes('stay')) return 'High Court Stay';
  return status.trim();
}

export function hasDateSentToCA(p) {
  if (!p) return false;
  if (p.proposalSentDate != null && String(p.proposalSentDate).trim() !== '') return true;
  if (p.respondents && p.respondents.some(r => r.permissionSentDate != null && String(r.permissionSentDate).trim() !== '')) return true;
  return false;
}

export function isPetitionSentBackToDist(p) {
  if (!p) return false;
  const propStatus = (p.proposalStatus || '').trim().toLowerCase();
  const pStatus = (p.status || '').trim();
  return (
    propStatus.includes('returned') ||
    pStatus === '17A_RETURNED'
  );
}

export function isPetitionSentToCA(p) {
  if (!p) return false;
  // If returned to district, it is not sent to CA
  if (isPetitionSentBackToDist(p)) return false;
  // Only if Date Sent to CA is updated/present:
  return hasDateSentToCA(p);
}

export function isPetitionNotSentToCA(p) {
  if (!p) return false;
  // If returned to district with remarks, do not count under Not Sent to CA
  if (isPetitionSentBackToDist(p)) return false;
  return !isPetitionSentToCA(p);
}

export function isPetitionObtained(p) {
  if (!p || !p.respondents) return false;
  return p.respondents.some(r => 
    (r.permissionStatus || '').trim().toLowerCase() === 'obtain'
  );
}

export function isPetitionRejected(p) {
  if (!p || !p.respondents) return false;
  return p.respondents.some(r => 
    (r.permissionStatus || '').trim().toLowerCase() === 'reject'
  );
}

export function isPetitionPendingWithCA(p) {
  if (!p) return false;
  // Must be sent to CA
  if (!isPetitionSentToCA(p)) return false;
  // Pending until PE Status is updated:
  const peStat = (p.peStatus || '').trim();
  return peStat === '';
}

/* ---------------------------------------------------------------------------
 * District-wise report on the dashboard — the client's list: Total Sent to CA,
 * Department Wise, PE Pending, FIR Registered, Stay, Obtained, Rejected, Pending,
 * Partial Pending, with Pending split at 4 months.
 * Counted petition-wise: a petition is counted once, however many accused it has.
 * Every count is taken from the proposals Sent to CA (the Reports page rule above).
 * ------------------------------------------------------------------------- */

// Districts in the Reports page order: the user's own districts, or every active district
export function orderDistrictNames(dbDistricts, ownDistricts = null) {
  if (ownDistricts && ownDistricts.length) return [...new Set(ownDistricts.filter(Boolean).map(normalizeDistrictName))];
  const active = (Array.isArray(dbDistricts) ? dbDistricts : [])
    .filter(d => d && d.isActive !== false)
    .map(d => normalizeDistrictName(typeof d === 'string' ? d : d.name));
  if (active.length === 0) return [...PREFERRED_DISTRICT_ORDER];
  return [...new Set(active)].sort((a, b) => {
    const ia = PREFERRED_DISTRICT_ORDER.indexOf(a);
    const ib = PREFERRED_DISTRICT_ORDER.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

const permissionOf = (r) => {
  const s = (r.permissionStatus || '').trim().toLowerCase();
  return s === 'obtain' ? 'obtained' : s === 'reject' ? 'rejected' : 'pending';
};

/* The CA's decision on a group of accused, as one status:
 *   pending  – no accused has a decision yet
 *   partial  – some accused decided, the others still pending
 *   obtained – every accused decided, permission obtained for at least one
 *   rejected – every accused decided, every one rejected
 * So Obtained + Rejected + Pending + Partial Pending = the proposals sent to CA. */
export function caDecisionOf(respondents) {
  const list = respondents || [];
  let obtained = 0;
  let rejected = 0;
  let pending = 0;
  list.forEach(r => {
    const k = permissionOf(r);
    if (k === 'obtained') obtained++;
    else if (k === 'rejected') rejected++;
    else pending++;
  });
  let status;
  if (list.length === 0 || pending === list.length) status = 'pending';
  else if (pending > 0) status = 'partial';
  else if (obtained > 0) status = 'obtained';
  else status = 'rejected';
  return { status, accused: list.length, obtained, rejected, pending };
}

export const CA_STATUS_LABELS = { obtained: 'Obtained', rejected: 'Rejected', pending: 'Pending', partial: 'Partial Pending' };

const validDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

// Date the proposal went to the CA: the petition's date, else the earliest accused's date
export function sentToCaDate(p) {
  const own = validDate(p.proposalSentDate);
  if (own) return own;
  const dates = (p.respondents || []).map(r => validDate(r.permissionSentDate)).filter(Boolean);
  return dates.length ? new Date(Math.min(...dates)) : null;
}

// Since when a CA decision is awaited: the oldest sent date among the accused still pending
export function pendingSinceDate(p, respondents = p.respondents) {
  const fallback = sentToCaDate(p);
  const dates = (respondents || [])
    .filter(r => permissionOf(r) === 'pending')
    .map(r => validDate(r.permissionSentDate) || validDate(p.proposalSentDate) || fallback)
    .filter(Boolean);
  return dates.length ? new Date(Math.min(...dates)) : fallback;
}

// The same day n calendar months later (31 Oct + 4 months = 28/29 Feb)
export function addMonths(date, n) {
  const d = new Date(date.getFullYear(), date.getMonth(), 1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(date.getDate(), last));
  return d;
}

// Sec. 17-A: the CA decides in 3 months, extendable by 1 month — pending is split at 4 months.
// Exactly 4 months counts as "less than 4 months"; the day after is "more than 4 months".
export const PENDING_LIMIT_MONTHS = 4;
export function isPendingOverLimit(since, today = new Date()) {
  if (!since) return false;
  return getLocalDateString(today) > getLocalDateString(addMonths(since, PENDING_LIMIT_MONTHS));
}

/* How long the CA decision has been awaited, in bands, with the same rule as above:
 *   lt4   – up to 4 months (the "Less than 4 months" column)
 *   4to6  – more than 4, up to 6 months
 *   6to12 – more than 6, up to 12 months
 *   gt12  – more than 1 year
 * 4to6 + 6to12 + gt12 = the "More than 4 months" column. */
export function pendingAgeBand(since, today = new Date()) {
  if (!since) return null;
  const t = getLocalDateString(today);
  const past = (months) => t > getLocalDateString(addMonths(since, months));
  if (!past(PENDING_LIMIT_MONTHS)) return 'lt4';
  if (!past(6)) return '4to6';
  if (!past(12)) return '6to12';
  return 'gt12';
}

export function daysBetween(from, to = new Date()) {
  if (!from) return null;
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86400000);
}

export const DEPT_NOT_RECORDED = 'Department not recorded';
const cleanName = (s) => (s || '').trim().replace(/\s+/g, ' ');

/* Everything the dashboard needs about one petition. Sent / not sent / back to district /
 * Pending CA / PE status follow the Reports page; the CA decision comes from the accused. */
export function classifyPetition(p, today = new Date()) {
  const sent = isPetitionSentToCA(p);
  const awaiting = (ca) => sent && (ca.status === 'pending' || ca.status === 'partial');
  const ca = caDecisionOf(p.respondents);
  const since = awaiting(ca) ? pendingSinceDate(p) : null;

  // Departments of the accused, each with the CA decision on that department's accused
  const groups = new Map();
  const resps = p.respondents || [];
  if (resps.length === 0) groups.set(DEPT_NOT_RECORDED.toLowerCase(), { name: DEPT_NOT_RECORDED, list: [] });
  resps.forEach(r => {
    const name = cleanName(r.department) || DEPT_NOT_RECORDED;
    const key = name.toLowerCase();
    if (!groups.has(key)) groups.set(key, { name, list: [] });
    groups.get(key).list.push(r);
  });
  const departments = [...groups.entries()].map(([key, { name, list }]) => {
    const dca = caDecisionOf(list);
    const dSince = awaiting(dca) ? pendingSinceDate(p, list) : null;
    return { key, name, ca: dca, since: dSince, over: isPendingOverLimit(dSince, today), band: pendingAgeBand(dSince, today) };
  });

  const pe = sent ? normalizePeStatus(p.peStatus) : '';
  return {
    p,
    id: p.id,
    district: normalizeDistrictName(p.district),
    dateStr: getPetitionDateStr(p),
    sentDate: sentToCaDate(p),
    sent,
    notSent: isPetitionNotSentToCA(p),
    back: isPetitionSentBackToDist(p),
    pendingCA: isPetitionPendingWithCA(p),
    pe,
    peAction: sent && PE_STATUS_COLUMNS.includes(pe),
    ca,
    since,
    over: isPendingOverLimit(since, today),
    band: pendingAgeBand(since, today),
    departments
  };
}

// Same date rule as the Reports page From/To filter
export const inDateRange = (rec, from, to) => !((from && rec.dateStr < from) || (to && rec.dateStr > to));

// The Reports page summary cards (Unit Proposals), from classified petitions
export function summarizeProposals(records) {
  const pe = Object.fromEntries(PE_STATUS_COLUMNS.map(k => [k, 0]));
  const s = { received: 0, notSent: 0, sent: 0, back: 0, pendingCA: 0, peAction: 0, pe };
  records.forEach(r => {
    s.received++;
    if (r.notSent) s.notSent++;
    if (r.back) s.back++;
    if (r.sent) {
      s.sent++;
      if (r.pendingCA) s.pendingCA++;
      else if (pe[r.pe] !== undefined) pe[r.pe]++;
    }
  });
  s.peAction = PE_STATUS_COLUMNS.reduce((n, k) => n + pe[k], 0);
  return s;
}

/* A count column: which petitions (or a department's accused, in Department Wise) it counts.
 * `s` is one counted subject: { rec, ca, since, over, band, pe, department }.
 * Every CA / PE column counts only proposals Sent to CA. */
const awaitingCA = (s) => s.ca.status === 'pending' || s.ca.status === 'partial';
const sentAnd = (test) => (s) => s.rec.sent && test(s);
const COLUMN_RULES = {
  // Proposals (all petitions received at HQ, as in the Reports page)
  received: { header: 'Received at HQ', test: () => true },
  notSent: { header: 'Not Sent to CA', test: s => s.rec.notSent },
  back: { header: 'Back to District', test: s => s.rec.back },
  sentToCa: { header: 'Sent to CA', test: sentAnd(() => true) },
  // CA decision
  obtained: { header: 'Obtained', test: sentAnd(s => s.ca.status === 'obtained') },
  rejected: { header: 'Rejected', test: sentAnd(s => s.ca.status === 'rejected') },
  pending: { header: 'Pending', test: sentAnd(s => s.ca.status === 'pending') },
  partial: { header: 'Partial Pending', test: sentAnd(s => s.ca.status === 'partial') },
  pendingLt: { header: 'Less than 4 months', aged: true, test: sentAnd(s => s.ca.status === 'pending' && !s.over) },
  pendingGt: { header: 'More than 4 months', aged: true, test: sentAnd(s => s.ca.status === 'pending' && s.over) },
  partialLt: { header: 'Less than 4 months', aged: true, test: sentAnd(s => s.ca.status === 'partial' && !s.over) },
  partialGt: { header: 'More than 4 months', aged: true, test: sentAnd(s => s.ca.status === 'partial' && s.over) },
  // CA decision still awaited (Pending + Partial Pending), by how long
  awaitingGt: { header: 'More than 4 months', aged: true, test: sentAnd(s => awaitingCA(s) && s.over) },
  awaitingLt: { header: 'Less than 4 months', aged: true, test: sentAnd(s => awaitingCA(s) && !s.over) },
  awaiting: { header: 'Total', aged: true, test: sentAnd(awaitingCA) },
  age4to6: { header: '4 to 6 months', aged: true, test: sentAnd(s => awaitingCA(s) && s.band === '4to6') },
  age6to12: { header: '6 to 12 months', aged: true, test: sentAnd(s => awaitingCA(s) && s.band === '6to12') },
  ageOver12: { header: 'More than 1 year', aged: true, test: sentAnd(s => awaitingCA(s) && s.band === 'gt12') },
  // PE status (Pending CA = PE status not entered yet, as in Reports)
  peNotEntered: { header: 'Pending CA (PE not entered)', test: s => s.rec.pendingCA },
  pePending: { header: 'PE Pending', test: sentAnd(s => s.pe === 'PE Pending') },
  fir: { header: 'FIR Registered', test: sentAnd(s => s.pe === 'Registered FIR') },
  recommended: { header: 'Recommended to DE', test: sentAnd(s => s.pe === 'Recommended to DE') },
  close: { header: 'Close', test: sentAnd(s => s.pe === 'Close') },
  stay: { header: 'Stay', test: sentAnd(s => s.pe === 'High Court Stay') },
  peOther: { header: 'Other PE status', test: sentAnd(s => !s.rec.pendingCA && !PE_STATUS_COLUMNS.includes(s.pe)) },
  peAction: { header: 'PE Action Taken', test: sentAnd(s => PE_STATUS_COLUMNS.includes(s.pe)) }
};

// Pending + Partial Pending split at 4 months, next to them in the table (client's note)
export const AWAITING_GROUP = 'Pending + Partial Pending';
const CA_COLUMNS = [
  'sentToCa', 'obtained', 'rejected', 'pending', 'partial',
  { key: 'awaitingGt', group: AWAITING_GROUP }, { key: 'awaitingLt', group: AWAITING_GROUP }
];

// The report dropdown, in the client's order. `main` is the column the report is about.
export const REPORT_TYPES = [
  { key: 'sent', label: 'Total Sent to CA', columns: CA_COLUMNS, main: 'sentToCa',
    note: 'Proposals sent to the Competent Authority, with the CA decision so far. More / Less than 4 months: Pending + Partial Pending by how long the CA decision is awaited (3 months + 1 month extension).' },
  { key: 'dept', label: 'Department Wise', columns: CA_COLUMNS, main: 'sentToCa', byDepartment: true,
    note: 'Proposals sent to CA, by the department of the accused. A proposal with accused from two departments is shown under both; the Total counts it once.' },
  { key: 'pePending', label: 'PE Pending', columns: ['sentToCa', 'pePending'], main: 'pePending',
    note: 'Proposals sent to CA whose PE status is PE Pending.' },
  { key: 'fir', label: 'FIR Registered', columns: ['sentToCa', 'fir'], main: 'fir',
    note: 'Proposals sent to CA whose PE status is Registered FIR.' },
  { key: 'stay', label: 'Stay', columns: ['sentToCa', 'stay'], main: 'stay',
    note: 'Proposals sent to CA whose PE status is High Court Stay.' },
  { key: 'obtained', label: 'Obtained', columns: ['sentToCa', 'obtained'], main: 'obtained',
    note: 'The CA has decided for every accused, and permission is obtained for at least one.' },
  { key: 'rejected', label: 'Rejected', columns: ['sentToCa', 'rejected'], main: 'rejected',
    note: 'The CA has decided for every accused, and rejected every one.' },
  { key: 'pending', label: 'Pending', columns: ['sentToCa', 'pendingGt', 'pendingLt', { key: 'pending', header: 'Total Pending' }], main: 'pending',
    note: 'No accused has a CA decision yet. Counted from the oldest date sent to CA; the CA has 3 months + 1 month extension (4 months).' },
  { key: 'partial', label: 'Partial Pending', columns: ['sentToCa', 'partialGt', 'partialLt', { key: 'partial', header: 'Total Partial Pending' }], main: 'partial',
    note: 'The CA has decided for some accused, the others are still pending. Counted from the oldest date sent to CA of the accused still pending.' }
];

/* The full tables of the Excel workbook (not in the dropdown): every count of the
 * dashboard side by side, the CA pending age, and the department view. */
export const CA_DECISION_GROUP = 'CA Decision (of Sent to CA)';
export const PE_GROUP = 'PE Status (of Sent to CA)';
const PE_GROUP_COLUMNS = [
  { key: 'peNotEntered', group: PE_GROUP }, { key: 'fir', header: 'Registered FIR', group: PE_GROUP },
  { key: 'pePending', group: PE_GROUP }, { key: 'recommended', group: PE_GROUP },
  { key: 'close', group: PE_GROUP }, { key: 'stay', header: 'High Court Stay', group: PE_GROUP },
  { key: 'peOther', group: PE_GROUP, hideIfZero: true }
];
const CA_GROUP_COLUMNS = ['obtained', 'rejected', 'pending', 'partial'].map(key => ({ key, group: CA_DECISION_GROUP }));
export const WORKBOOK_TYPES = {
  overview: {
    key: 'overview', label: 'All counts', allProposals: true, main: 'sentToCa',
    columns: [
      ...['received', 'notSent', 'back', 'sentToCa'].map(key => ({ key, group: 'Proposals' })),
      ...CA_GROUP_COLUMNS,
      { key: 'awaitingGt', group: AWAITING_GROUP }, { key: 'awaitingLt', group: AWAITING_GROUP },
      ...PE_GROUP_COLUMNS
    ],
    note: 'Received at HQ = Not Sent to CA + Back to District + Sent to CA. The CA Decision and PE Status groups each add up to Sent to CA.'
  },
  ageing: {
    key: 'ageing', label: 'CA Pending Age', main: 'awaitingGt',
    columns: [
      'sentToCa',
      { key: 'pendingGt', group: 'Pending' }, { key: 'pendingLt', group: 'Pending' }, { key: 'pending', header: 'Total', group: 'Pending' },
      { key: 'partialGt', group: 'Partial Pending' }, { key: 'partialLt', group: 'Partial Pending' }, { key: 'partial', header: 'Total', group: 'Partial Pending' },
      { key: 'awaitingGt', group: AWAITING_GROUP }, { key: 'awaitingLt', group: AWAITING_GROUP }, { key: 'awaiting', group: AWAITING_GROUP },
      ...['age4to6', 'age6to12', 'ageOver12'].map(key => ({ key, group: 'More than 4 months, by how long' }))
    ],
    note: 'Pending: no accused has a CA decision. Partial Pending: some accused decided, others pending. Age is counted from the oldest date sent to CA of the accused still pending; the CA has 3 months + 1 month extension (4 months).'
  },
  departments: {
    key: 'departments', label: 'Department-wise', byDepartment: true, main: 'sentToCa',
    columns: [
      'sentToCa', ...CA_GROUP_COLUMNS,
      { key: 'awaitingGt', group: AWAITING_GROUP }, { key: 'awaitingLt', group: AWAITING_GROUP },
      ...PE_GROUP_COLUMNS
    ],
    note: 'By the department of the accused. The CA decision is that of the department\'s accused in the proposal. A proposal with accused from two departments is shown under both; the Total counts each proposal once.'
  }
};

/* Builds the report table from classified petitions that are already filtered to the
 * jurisdiction and the date range. Each cell keeps the petitions it counts, for the drill-down.
 * Rows: districts in Reports order (any other district found is added, so nothing is lost),
 * or departments for Department Wise. Total: every proposal once.
 * `typeKey` is a key of REPORT_TYPES, or a type object such as WORKBOOK_TYPES.overview. */
export function buildDistrictWiseReport(records, typeKey, districtOrder = []) {
  const type = (typeKey && typeof typeKey === 'object') ? typeKey : (REPORT_TYPES.find(t => t.key === typeKey) || REPORT_TYPES[0]);
  const columns = type.columns.map(c => {
    const key = typeof c === 'string' ? c : c.key;
    const rule = COLUMN_RULES[key];
    const opts = typeof c === 'object' ? c : {};
    return { key, header: opts.header || rule.header, group: opts.group, hideIfZero: !!opts.hideIfZero, aged: !!rule.aged, test: rule.test };
  });
  const newRow = (label) => ({ label, cells: Object.fromEntries(columns.map(c => [c.key, []])) });
  const add = (row, subject) => columns.forEach(c => { if (c.test(subject)) row.cells[c.key].push(subject); });
  const petitionSubject = (rec) => ({ rec, ca: rec.ca, since: rec.since, over: rec.over, band: rec.band, pe: rec.pe, department: null });

  const counted = type.allProposals ? records : records.filter(r => r.sent);
  let rows;
  if (type.byDepartment) {
    const map = new Map();
    counted.forEach(rec => rec.departments.forEach(d => {
      if (!map.has(d.key)) map.set(d.key, { spellings: new Map(), row: newRow(d.name) });
      const g = map.get(d.key);
      g.spellings.set(d.name, (g.spellings.get(d.name) || 0) + 1);
      add(g.row, { rec, ca: d.ca, since: d.since, over: d.over, band: d.band, pe: rec.pe, department: d.name });
    }));
    rows = [...map.values()].map(g => {
      // Most used spelling of the department name
      g.row.label = [...g.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      return g.row;
    }).sort((a, b) => {
      if (a.label === DEPT_NOT_RECORDED) return 1;
      if (b.label === DEPT_NOT_RECORDED) return -1;
      const main = type.main || columns[0].key;
      return b.cells[main].length - a.cells[main].length || a.label.localeCompare(b.label);
    });
  } else {
    const map = new Map(districtOrder.map(d => [d, newRow(d)]));
    counted.forEach(rec => {
      if (!map.has(rec.district)) map.set(rec.district, newRow(rec.district));
      add(map.get(rec.district), petitionSubject(rec));
    });
    rows = [...map.values()];
  }

  const total = newRow('Total');
  counted.forEach(rec => add(total, petitionSubject(rec)));
  // A column kept only when it has something (e.g. a PE status outside the five)
  const shown = columns.filter(c => !c.hideIfZero || total.cells[c.key].length > 0);
  return { type, columns: shown, rows, total, mainColumn: type.main };
}
