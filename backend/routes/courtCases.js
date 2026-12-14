const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');
const redisClient = require('../redisClient');
const { authMiddleware } = require('./auth');
const { requireModule } = require('../modulePermissions');

// Benches of the Hon'ble High Court of Karnataka, spelt as the form saves them
const HC_BENCHES = ['Bengaluru', 'Dharwad', 'Kalburgi'];
// Older records may carry another spelling of the same bench
const BENCH_ALIASES = { Kalburgi: ['Kalburgi', 'Kalaburagi', 'Kalaburgi'] };
const canonicalBench = (bench) => {
  if (!bench) return null;
  const hit = Object.entries(BENCH_ALIASES).find(([, list]) => list.some(b => b.toLowerCase() === bench.toLowerCase()));
  return hit ? hit[0] : bench;
};
const benchFilterValues = (bench) => BENCH_ALIASES[canonicalBench(bench)] || [bench];

// Outcome of a petition (Vacated / Quashed); no order yet means it is pending — stay in force
const QUASH_VALUES = ['Quash', 'Quashed'];
const PENDING = 'Pending';
// Where each AGO stands. An AGO on "Stay" or "Quashed" keeps its High Court petition link.
const AGO_STAY = 'Stay';
const AGO_QUASHED = 'Quashed';
const AGO_STATUSES = ['Under investigation', 'Charge Sheeted', AGO_STAY, AGO_QUASHED];
const hasPetitionStatus = (status) => status === AGO_STAY || status === AGO_QUASHED;
// Every AGO (max 50) can be on Stay with a petition of their own
const MAX_PETITIONS = 50;

/* The petitioners of a High Court petition are the AGOs whose status is "Stay". AGOs may file
 * together (one shared petition), separately, or not at all, so a case can have several
 * petitions, each with its own outcome. */
const petitionStatus = (p) => {
  if (p.hcCourtOrders === 'Vacated') return 'vacated';
  if (QUASH_VALUES.includes(p.hcCourtOrders)) return 'quash';
  return 'pending';
};

// An AGO's stay position is that of the petition they filed
const agoStayStatus = (ago, petitions) => {
  const petition = ago.petitionId ? petitions.find(p => p.id === ago.petitionId) : null;
  return petition ? { status: petitionStatus(petition), petition } : { status: 'none', petition: null };
};

// How much of the case is under a stay in force: none, some AGOs (partial) or all of them (full)
const stayCoverage = (c) => {
  const petitions = c.petitions || [];
  const agos = c.agos || [];
  const hasStayInForce = petitions.some(p => petitionStatus(p) === 'pending');
  const agoUnderStay = agos.filter(a => agoStayStatus(a, petitions).status === 'pending').length;
  let level = 'none';
  if (hasStayInForce) level = agos.length === 0 || agoUnderStay === agos.length ? 'full' : 'partial';
  return { agoTotal: agos.length, agoUnderStay, level };
};

// "WP 1250/2024" — numbers typed with their own prefix ("Crl.P 1234/2023") are left as they are
const petitionLabel = (p) => {
  if (!p || !p.hcPetitionNo) return null;
  return /^[A-Za-z]/.test(p.hcPetitionNo) || !p.hcPetitionType ? p.hcPetitionNo : `${p.hcPetitionType} ${p.hcPetitionNo}`;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Stage of the case, in the order a case moves through them
const CASE_STAGES = ['Under investigation', 'Final Report Submitted', 'Charge Sheeted', 'PT'];
const STAGE_KEYS = { 'Under investigation': 'ui', 'Final Report Submitted': 'fr', 'Charge Sheeted': 'cs', PT: 'pt' };
const CASE_TYPES = ['Trap', 'DA', 'Criminal Misconduct'];
const TYPE_KEYS = { Trap: 'trap', DA: 'da', 'Criminal Misconduct': 'cm' };
// How long cases still under investigation have been open, counted from the FIR date
// A year typed as "25" is stored as the year 0025: such an FIR date cannot be used for a year or an age.
const FIR_DATE_MIN = new Date('1950-01-01T00:00:00.000Z');
const usableFirDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) || d < FIR_DATE_MIN ? null : d;
};

const INVESTIGATION_AGE_BUCKETS = [
  { key: 'lt1y', label: 'Under 1 year', maxDays: 365 },
  { key: '1to2y', label: '1–2 years', maxDays: 730 },
  { key: '2to5y', label: '2–5 years', maxDays: 1826 },
  { key: '5plus', label: '5+ years', maxDays: Infinity },
  { key: 'na', label: 'FIR date missing / wrong' }
];
const HEARING_WINDOW_DAYS = 30;
// Follow-up fields of a High Court petition that reports drill into: query param → column
const PETITION_DRILL_FIELDS = {
  counselInfo: 'hcCounselInfoStatus',
  parawise: 'hcParawiseStatus',
  hearing: 'hcHearingStatus',
  clcOpinion: 'hcClcOpinion',
  appealToSc: 'petitionerAppealToSc',
  petitionType: 'hcPetitionType'
};
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const STAY_AGING_BUCKETS = [
  { key: 'lt6m', label: 'Under 6 months', maxDays: 182 },
  { key: '6to12m', label: '6–12 months', maxDays: 365 },
  { key: '1to2y', label: '1–2 years', maxDays: 730 },
  { key: '2plus', label: '2+ years', maxDays: Infinity },
  { key: 'na', label: 'Stay date not recorded' }
];

router.use(authMiddleware);
router.use(requireModule('courtCases'));

// Admin and regular "user" roles can create/edit; "viewer" is read-only
const canWrite = (req, res, next) => {
  if (!['admin', 'user'].includes(req.user.role)) {
    return res.status(403).json({ error: 'You do not have permission to modify court case records' });
  }
  next();
};

const {
  isGlobalUser, canAccessDistrictId, resolveDistrictIds, districtIdWhere, pickWritableDistrictId, userDistrictIds, scopeKey
} = require('../districtScope');

const invalidateCourtCaseCaches = async () => {
  try {
    await redisClient.delPattern('courtcases:');
  } catch (e) {
    // ignore
  }
};

const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

const parseDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? undefined : d;
};

// Stage of the PT (trial), entered with the court details when the case is at PT
const PT_STAGES = ['Appearance', 'Hearing before charge', 'Framing of charge', 'Examination of witness', 'CrPC 313 / BNSS 351 statement', 'Argument', 'Judgement'];
const PT_JUDGEMENT = 'Judgement';
const JUDGEMENT_RESULTS = ['Acquittal', 'Conviction'];

// Stage of the PT and, at Judgement, the result and its date. Cleared when the case is not at PT.
const readTrialStage = (body) => {
  if (body.caseStage !== 'PT') return { data: { ptStage: null, judgementResult: null, judgementDate: null } };
  const ptStage = clean(body.ptStage);
  if (ptStage && !PT_STAGES.includes(ptStage)) return { error: 'Select a valid Stage of the PT' };
  if (ptStage !== PT_JUDGEMENT) return { data: { ptStage, judgementResult: null, judgementDate: null } };
  const judgementResult = clean(body.judgementResult);
  if (!JUDGEMENT_RESULTS.includes(judgementResult)) return { error: 'Judgement Result is required (Acquittal or Conviction)' };
  const judgementDate = parseDate(body.judgementDate);
  const label = judgementResult === 'Acquittal' ? 'Acquittal Date' : 'Conviction Date';
  if (!judgementDate) return { error: `${label} is required` };
  if (judgementDate.getTime() > Date.now()) return { error: `${label} cannot be in the future` };
  return { data: { ptStage, judgementResult, judgementDate } };
};

const COUNSEL_INFO_STATUSES = ['Given', 'Not Given'];
const PARAWISE_STATUSES = ['Submitted', 'Not Submitted'];
const HEARING_STATUSES = ['Listed', 'Not Listed'];

const PETITION_TEXT_FIELDS = [
  'hcBench', 'hcCourtHall', 'hcPetitionType', 'hcPetitionNo', 'hcStayType', 'hcRespondents',
  'hcCounselInfoStatus', 'hcParawiseStatus', 'hcHearingStatus',
  'hcCourtOrders', 'hcCounselName', 'hcClcOpinion', 'petitionerAppealToSc',
  'scPetitionType', 'scPetitionNo', 'scPetitionerName', 'scRespondents', 'scCourtOrders', 'scCounselName'
];
const PETITION_DATE_FIELDS = [
  ['hcPetitionDate', 'Date of Petition'],
  ['hcStayDate', 'Date of Stay'],
  ['hcCounselInformedDate', 'Info Given to IO by Counsel'],
  ['hcParawiseRemarksDate', 'Submitted Date (Parawise Remarks)'],
  ['hcNextHearingDate', 'Next Hearing Date'],
  ['hcClcIntimationDate', 'Intimation to CLC by Counsel'],
  ['hcClcOpinionDate', 'Opinion Date of CLC'],
  ['scPetitionDate', 'Date of Petition (Supreme Court)'],
  ['scHearingDate', 'Hearing Date (Supreme Court)']
];

// Required in every High Court petition (same list as the form)
const HC_REQUIRED_FIELDS = [
  ['hcBench', 'High Court Bench'],
  ['hcPetitionType', 'Petition Type'],
  ['hcPetitionNo', 'Petition No.'],
  ['hcPetitionDate', 'Date of Petition'],
  ['hcRespondents', 'Respondents'],
  ['hcStayDate', 'Date of Stay'],
  ['hcStayType', 'Stay Type']
];

const parseAgos = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 50)
    .map(a => ({
      name: clean(a?.name) || '',
      designation: clean(a?.designation),
      department: clean(a?.department),
      subDepartment: clean(a?.subDepartment),
      status: clean(a?.status),
      // Only an AGO on Stay or Quashed belongs to a High Court petition
      petitionKey: hasPetitionStatus(clean(a?.status)) ? clean(a?.petitionKey) : null
    }))
    .filter(a => a.name || a.designation || a.department || a.subDepartment);
};

const parseActSections = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 30)
    .map(a => ({
      act: clean(a?.act) || '',
      section: clean(a?.section)
    }))
    .filter(a => a.act || a.section);
};

// Each petition keeps the client's key so AGOs can point at it before it has a database id
const parsePetitions = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw.map((p, i) => {
    const data = {};
    PETITION_TEXT_FIELDS.forEach(field => { data[field] = clean(p?.[field]); });
    PETITION_DATE_FIELDS.forEach(([field]) => { data[field] = parseDate(p?.[field]) || null; });
    if (data.hcCounselInfoStatus === 'Not Given') data.hcCounselInformedDate = null;
    else if (!data.hcCounselInfoStatus && data.hcCounselInformedDate) data.hcCounselInfoStatus = 'Given';
    if (data.hcParawiseStatus === 'Not Submitted') data.hcParawiseRemarksDate = null;
    else if (!data.hcParawiseStatus && data.hcParawiseRemarksDate) data.hcParawiseStatus = 'Submitted';
    if (data.hcHearingStatus === 'Not Listed') data.hcNextHearingDate = null;
    else if (!data.hcHearingStatus && data.hcNextHearingDate) data.hcHearingStatus = 'Listed';
    return { key: clean(p?.key) || `petition-${i}`, raw: p || {}, data };
  });
};

const samePetition = (a, b) =>
  Boolean(a.hcBench && b.hcBench && a.hcPetitionNo && b.hcPetitionNo) &&
  canonicalBench(a.hcBench) === canonicalBench(b.hcBench) &&
  a.hcPetitionNo.toLowerCase() === b.hcPetitionNo.toLowerCase() &&
  // WP 100/2025 and Crl.P 100/2025 are different petitions
  (!a.hcPetitionType || !b.hcPetitionType || a.hcPetitionType === b.hcPetitionType);

// `petitions` are the ones at least one AGO on Stay points at (see readCasePayload)
const validatePayload = (body, agos, petitions) => {
  if (!clean(body.districtId)) return 'District is required';
  if (!clean(body.crimeNo)) return 'Crime No is required';

  if (body.firRegDate && parseDate(body.firRegDate) === undefined) return 'Date of Registration FIR is not a valid date';
  const missing = [
    [body.firRegDate, 'Date of FIR Registration'],
    [body.caseType, 'Type of Case'],
    [body.complainantName, 'Complainant Name'],
    [body.ioName, 'IO / Holding IO (Officer Name)'],
    [body.caseStage, 'Stage of the Case']
  ].filter(([v]) => !clean(v)).map(([, label]) => label);
  if (missing.length) return `Please fill the required fields: ${missing.join(', ')}`;
  if (!CASE_TYPES.includes(clean(body.caseType))) return `Type of Case must be ${CASE_TYPES.join(' / ')}`;
  if (clean(body.caseStage) === 'Stay') return 'Select a valid Stage of the Case';

  for (let i = 0; i < agos.length; i++) {
    const ago = agos[i];
    const who = `AGO ${i + 1}${ago.name ? ` (${ago.name})` : ''}`;
    if (!AGO_STATUSES.includes(ago.status)) return `${who}: select the status (${AGO_STATUSES.join(' / ')})`;
    if (hasPetitionStatus(ago.status)) {
      if (!ago.name) return `${who}: enter the name of the AGO whose status is ${ago.status}`;
      if (!petitions.some(p => p.key === ago.petitionKey)) return `${who}: the High Court petition details are missing. Please refresh the page and try again.`;
    }
  }

  if (petitions.length > MAX_PETITIONS) return `A court case can have at most ${MAX_PETITIONS} High Court petitions`;

  for (let i = 0; i < petitions.length; i++) {
    const p = petitions[i];
    const name = `Petition ${i + 1}`;

    const gaps = HC_REQUIRED_FIELDS.filter(([field]) => !p.data[field]).map(([, label]) => label);
    if (gaps.length) return `${name}: please fill the required fields — ${gaps.join(', ')}`;

    if (p.data.hcCounselInfoStatus && !COUNSEL_INFO_STATUSES.includes(p.data.hcCounselInfoStatus)) {
      return `${name}: select a valid Information about Counsel status`;
    }
    if (p.data.hcParawiseStatus && !PARAWISE_STATUSES.includes(p.data.hcParawiseStatus)) {
      return `${name}: select a valid Parawise Remarks Status`;
    }
    if (p.data.hcHearingStatus && !HEARING_STATUSES.includes(p.data.hcHearingStatus)) {
      return `${name}: select a valid Hearing Status`;
    }

    for (const [field, label] of PETITION_DATE_FIELDS) {
      if (p.raw[field] && parseDate(p.raw[field]) === undefined) return `${name}: ${label} is not a valid date`;
    }

    const twin = petitions.findIndex((other, j) => j < i && samePetition(other.data, p.data));
    if (twin >= 0) {
      return `${name} has the same bench and petition number as Petition ${twin + 1}. ` +
        'If these AGOs filed one petition together, choose "Same petition as…" under the AGO\'s status.';
    }
  }

  return null;
};

// Case-level columns only. The legacy hc*/sc* columns are deliberately not written;
// isCaseStay is derived from the AGO statuses by the caller.
const buildData = (data) => {
  const sectionVal = clean(data.section || data.sectionOfLaw);
  return {
    crimeNo: clean(data.crimeNo),
    complainantName: clean(data.complainantName),
    firRegDate: parseDate(data.firRegDate) || null,
    act: clean(data.act),
    section: sectionVal,
    sectionOfLaw: sectionVal,
    caseType: clean(data.caseType),
    courtName: clean(data.courtName),
    sppName: clean(data.sppName),
    caseStage: clean(data.caseStage),
    ccNo: clean(data.ccNo),
    ioName: clean(data.ioName),
    ioDesignation: clean(data.ioDesignation)
  };
};

// A petition number is unique within a High Court bench across all active court cases
const findDuplicatePetition = async (petitions, excludeCaseId) => {
  for (const p of petitions) {
    const { hcBench, hcPetitionNo, hcPetitionType } = p.data;
    if (!hcBench || !hcPetitionNo) continue;
    const matches = await prisma.courtCasePetition.findMany({
      where: {
        hcBench: { in: benchFilterValues(hcBench) },
        hcPetitionNo: { equals: hcPetitionNo, mode: 'insensitive' },
        courtCase: { isActive: true, ...(excludeCaseId ? { NOT: { id: excludeCaseId } } : {}) }
      },
      select: { hcPetitionType: true, courtCase: { select: { crimeNo: true, district: { select: { name: true } } } } }
    });
    const hit = matches.find(m => !m.hcPetitionType || !hcPetitionType || m.hcPetitionType === hcPetitionType);
    if (hit) {
      return `${petitionLabel(p.data)} (${hcBench} bench) is already registered against Crime No ${hit.courtCase.crimeNo}, ${hit.courtCase.district?.name}`;
    }
  }
  return null;
};

const listOrder = [{ sortOrder: 'asc' }, { createdAt: 'asc' }];
const caseInclude = {
  district: { select: { id: true, name: true, shortName: true } },
  createdBy: { select: { id: true, fullName: true, email: true } },
  agos: { orderBy: listOrder },
  actSections: { orderBy: { createdAt: 'asc' } },
  petitions: { orderBy: listOrder }
};

// Replaces the case's petitions and AGOs in one go, then links each AGO to its petition
const savePetitionsAndAgos = async (tx, caseId, petitions, agos) => {
  await tx.courtCaseAgo.deleteMany({ where: { caseId } });
  await tx.courtCasePetition.deleteMany({ where: { caseId } });

  const petitionIds = new Map();
  for (let i = 0; i < petitions.length; i++) {
    const created = await tx.courtCasePetition.create({ data: { ...petitions[i].data, caseId, sortOrder: i } });
    petitionIds.set(petitions[i].key, created.id);
  }

  if (agos.length > 0) {
    await tx.courtCaseAgo.createMany({
      data: agos.map(({ petitionKey, ...ago }, i) => ({
        ...ago,
        caseId,
        sortOrder: i,
        petitionId: (petitionKey && petitionIds.get(petitionKey)) || null
      }))
    });
  }
};

// The form always sends both lists; an older cached copy of the page does not
const OUTDATED_PAGE = 'This page is out of date. Please refresh it (Ctrl + F5) and try again.';

// List — search, filters, server-side pagination; ?all=true returns every match for export
router.get('/', async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(parseInt(req.query.pageSize) || 10, 1), 100);
    const search = (req.query.search || '').trim();

    // A district user sees their own district(s); ?districtId= narrows to one of them
    const scope = resolveDistrictIds(req.user, req.query.districtId || '');
    if (scope.error) return res.status(scope.status).json({ error: scope.error });

    const hcStatus = req.query.hcStatus || undefined;
    const stage = req.query.caseStage || undefined;
    const caseType = req.query.caseType || undefined;

    // Petition-level filters must all hold for the same petition of the case
    const petitionWhere = [];
    // 'any' = the case has at least one High Court petition, whatever its outcome
    if (hcStatus === 'any') petitionWhere.push({ id: { not: '' } });
    else if (hcStatus === PENDING) petitionWhere.push({ hcCourtOrders: null });
    else if (QUASH_VALUES.includes(hcStatus)) petitionWhere.push({ hcCourtOrders: { in: QUASH_VALUES } });
    else if (hcStatus) petitionWhere.push({ hcCourtOrders: hcStatus });

    if (req.query.scStatus === 'filed') petitionWhere.push({ scPetitionNo: { not: null } });
    else if (QUASH_VALUES.includes(req.query.scStatus)) petitionWhere.push({ scCourtOrders: { in: QUASH_VALUES } });
    else if (req.query.scStatus) petitionWhere.push({ scCourtOrders: req.query.scStatus });

    if (req.query.stayType) petitionWhere.push({ hcStayType: req.query.stayType });
    // Follow-up of a petition (reports drill-down): the value as saved, or __none for not recorded
    Object.entries(PETITION_DRILL_FIELDS).forEach(([param, field]) => {
      const v = req.query[param];
      if (v) petitionWhere.push({ [field]: v === '__none' ? null : v });
    });
    if (req.query.hcBench) petitionWhere.push({ hcBench: { in: benchFilterValues(req.query.hcBench) } });
    const attention = req.query.attention || '';
    const today = startOfToday();
    if (attention === 'sppNotInformed') petitionWhere.push({ hcCourtOrders: null, hcCounselInformedDate: null });
    // Next hearing date already passed while the stay is in force — the date needs updating
    if (attention === 'hearingOverdue') petitionWhere.push({ hcCourtOrders: null, hcNextHearingDate: { lt: today } });
    if (attention === 'hearingUpcoming') {
      petitionWhere.push({ hcNextHearingDate: { gte: today, lt: new Date(today.getTime() + (HEARING_WINDOW_DAYS + 1) * MS_PER_DAY) } });
    }

    const andClauses = [];
    if (petitionWhere.length) andClauses.push({ petitions: { some: { AND: petitionWhere } } });

    if (search) {
      const has = { contains: search, mode: 'insensitive' };
      andClauses.push({
        OR: [
          { crimeNo: has },
          { complainantName: has },
          { act: has },
          { section: has },
          { sectionOfLaw: has },
          { caseType: has },
          { courtName: has },
          { caseStage: has },
          { ccNo: has },
          { sppName: has },
          { ioName: has },
          { district: { name: has } },
          { actSections: { some: { OR: [{ act: has }, { section: has }] } } },
          { agos: { some: { OR: [{ name: has }, { designation: has }, { department: has }, { subDepartment: has }] } } },
          { petitions: { some: { OR: [
            { hcPetitionNo: has },
            { hcRespondents: has },
            { hcCounselName: has },
            { scPetitionNo: has },
            { scPetitionerName: has },
            { scRespondents: has }
          ] } } }
        ]
      });
    }

    // Case-level drill-downs from the dashboard and reports
    const caseAttention = {
      noStage: { caseStage: null },
      ptStageMissing: { caseStage: 'PT', ptStage: null },
      courtMissing: { caseStage: 'PT', OR: [{ courtName: null }, { ccNo: null }] },
      firDateMissing: { firRegDate: null },
      firDateWrong: { firRegDate: { lt: FIR_DATE_MIN } },
      firDateIssue: { OR: [{ firRegDate: null }, { firRegDate: { lt: FIR_DATE_MIN } }] },
      investigationOver2y: { caseStage: 'Under investigation', firRegDate: { gte: FIR_DATE_MIN, lt: new Date(today.getTime() - 730 * MS_PER_DAY) } }
    }[attention];
    if (caseAttention) andClauses.push(caseAttention);
    const invAge = INVESTIGATION_AGE_BUCKETS.find(b => b.key === req.query.invAge);
    if (invAge) {
      const idx = INVESTIGATION_AGE_BUCKETS.indexOf(invAge);
      const since = (days) => new Date(today.getTime() - days * MS_PER_DAY);
      if (invAge.key === 'na') {
        andClauses.push({ caseStage: 'Under investigation', OR: [{ firRegDate: null }, { firRegDate: { lt: FIR_DATE_MIN } }] });
      } else {
        const fir = { gte: FIR_DATE_MIN, ...(idx > 0 ? { lte: since(INVESTIGATION_AGE_BUCKETS[idx - 1].maxDays) } : {}), ...(Number.isFinite(invAge.maxDays) ? { gt: since(invAge.maxDays) } : {}) };
        andClauses.push({ caseStage: 'Under investigation', firRegDate: fir });
      }
    }
    if (req.query.ptStage) andClauses.push({ caseStage: 'PT', ptStage: req.query.ptStage === '__none' ? null : req.query.ptStage });
    if (req.query.judgementResult) andClauses.push({ judgementResult: req.query.judgementResult });
    // AGO filters must hold for the same AGO of the case
    const agoClauses = [];
    if (req.query.agoStatus === AGO_QUASHED) {
      agoClauses.push({ OR: [{ status: AGO_QUASHED }, { petition: { is: { hcCourtOrders: { in: QUASH_VALUES } } } }] });
    } else if (req.query.agoStatus === AGO_STAY) {
      agoClauses.push({
        status: AGO_STAY,
        OR: [
          { petitionId: null },
          { petition: { is: { hcCourtOrders: null } } },
          { petition: { is: { hcCourtOrders: { notIn: QUASH_VALUES } } } }
        ]
      });
    } else if (req.query.agoStatus) {
      agoClauses.push({ status: req.query.agoStatus });
    }
    if (req.query.department === '__none') agoClauses.push({ OR: [{ department: null }, { department: '' }] });
    else if (req.query.department) agoClauses.push({ department: req.query.department });
    if (req.query.subDepartment) agoClauses.push({ subDepartment: req.query.subDepartment });
    if (agoClauses.length === 1) andClauses.push({ agos: { some: agoClauses[0] } });
    else if (agoClauses.length > 1) andClauses.push({ agos: { some: { AND: agoClauses } } });

    const where = {
      isActive: true,
      ...districtIdWhere(scope.ids),
      ...(stage === '__none' ? { caseStage: null } : stage ? { caseStage: stage } : {}),
      ...(caseType === '__none' ? { caseType: null } : caseType ? { caseType } : {}),
      ...(req.query.act ? { act: req.query.act } : {}),
      ...(req.query.courtName === '__none' ? { courtName: null } : req.query.courtName ? { courtName: req.query.courtName } : {}),
      ...(req.query.ioName === '__none' ? { ioName: null } : req.query.ioName ? { ioName: req.query.ioName } : {}),
      ...(req.query.sppName === '__none' ? { sppName: null } : req.query.sppName ? { sppName: req.query.sppName } : {}),
      ...(andClauses.length ? { AND: andClauses } : {})
    };

    const sortable = ['createdAt', 'crimeNo', 'firRegDate'];
    const sortBy = sortable.includes(req.query.sortBy) ? req.query.sortBy : 'createdAt';
    const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';
    const exportAll = req.query.all === 'true';
    const EXPORT_CAP = 5000;

    const [total, cases] = await Promise.all([
      prisma.courtCase.count({ where }),
      prisma.courtCase.findMany({
        where,
        include: caseInclude,
        // Cases without an FIR date go last either way; ties keep the newest entry first
        orderBy: sortBy === 'firRegDate'
          ? [{ firRegDate: { sort: sortDir, nulls: 'last' } }, { createdAt: 'desc' }]
          : { [sortBy]: sortDir },
        ...(exportAll ? { take: EXPORT_CAP } : { skip: (page - 1) * pageSize, take: pageSize })
      })
    ]);

    res.json({ data: cases, total, page, pageSize, totalPages: Math.max(Math.ceil(total / pageSize), 1) });
  } catch (error) {
    console.error('Fetch court cases error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// IO names on record (for the list filter), with their rank and case count, in the user's districts
router.get('/meta/io-names', async (req, res) => {
  try {
    const scope = resolveDistrictIds(req.user, req.query.districtId || '');
    if (scope.error) return res.status(scope.status).json({ error: scope.error });
    const rows = await prisma.courtCase.groupBy({
      by: ['ioName', 'ioDesignation'],
      where: { isActive: true, ioName: { not: null }, ...districtIdWhere(scope.ids) },
      _count: { _all: true }
    });
    // One entry per name; the most used rank labels it
    const byName = new Map();
    rows.forEach(r => {
      const name = (r.ioName || '').trim();
      if (!name) return;
      const e = byName.get(r.ioName) || { name: r.ioName, designation: null, count: 0, best: 0 };
      e.count += r._count._all;
      if (r.ioDesignation && r._count._all > e.best) { e.designation = r.ioDesignation; e.best = r._count._all; }
      byName.set(r.ioName, e);
    });
    res.json([...byName.values()].map(({ best, ...e }) => e).sort((a, b) => a.name.localeCompare(b.name)));
  } catch (error) {
    console.error('Fetch IO names error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Dashboard / reports analytics.
// `total` counts court cases; pending / vacated / quash count High Court petitions, because each
// petition is its own matter before the court. The cases* totals count cases having such a petition.
router.get('/meta/analytics', async (req, res) => {
  try {
    const scope = resolveDistrictIds(req.user, req.query.districtId || '');
    if (scope.error) return res.status(scope.status).json({ error: scope.error });

    // Reports can be narrowed to one type of case (Trap / DA / Criminal Misconduct)
    const typeFilter = CASE_TYPES.includes(req.query.caseType) ? req.query.caseType : '';
    const cacheKey = `courtcases:analytics:v4:${scopeKey(scope.ids)}:${typeFilter || 'all'}`;
    const cached = await redisClient.get(cacheKey);
    if (cached) return res.json(JSON.parse(cached));

    const [cases, districts] = await Promise.all([
      prisma.courtCase.findMany({
        where: { isActive: true, ...districtIdWhere(scope.ids), ...(typeFilter ? { caseType: typeFilter } : {}) },
        include: {
          district: { select: { id: true, name: true } },
          petitions: { orderBy: listOrder },
          agos: { select: { id: true, name: true, status: true, petitionId: true, department: true, subDepartment: true }, orderBy: listOrder }
        },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.district.findMany({
        where: { isActive: true, ...districtIdWhere(scope.ids, 'id') },
        select: { id: true, name: true },
        orderBy: { name: 'asc' }
      })
    ]);

    const nowMs = Date.now();
    const emptyStatus = () => ({ total: 0, pending: 0, vacated: 0, quash: 0 });
    const emptyAging = () => Object.fromEntries(STAY_AGING_BUCKETS.map(b => [b.key, 0]));
    const emptyStages = () => ({ ui: 0, fr: 0, cs: 0, pt: 0, none: 0 });
    const emptyTypes = () => ({ trap: 0, da: 0, cm: 0, other: 0 });
    const emptyAgoStatus = () => ({ ui: 0, cs: 0, stay: 0, quash: 0, none: 0 });
    const emptyInvAging = () => Object.fromEntries(INVESTIGATION_AGE_BUCKETS.map(b => [b.key, 0]));
    const emptyPtStages = () => ({ ...Object.fromEntries(PT_STAGES.map(s => [s, 0])), none: 0 });
    const todayMs = startOfToday().getTime();
    const upcomingLimitMs = todayMs + (HEARING_WINDOW_DAYS + 1) * MS_PER_DAY;

    const districtMap = new Map();
    const ensureDistrict = (id, name) => {
      if (!districtMap.has(id)) {
        districtMap.set(id, {
          districtId: id, district: name || 'Unassigned', ...emptyStatus(),
          petitions: 0, stayCases: 0, partialStay: 0, slp: 0, sppNotInformed: 0, aging: emptyAging(),
          stages: emptyStages(), types: emptyTypes(), agoCount: 0, agoStatus: emptyAgoStatus(),
          invAging: emptyInvAging(), ptStages: emptyPtStages(), acquittal: 0, conviction: 0,
          hearingsOverdue: 0, hearingsUpcoming: 0, casesPending: 0, scCases: 0
        });
      }
      return districtMap.get(id);
    };
    districts.forEach(d => ensureDistrict(d.id, d.name));

    // Bench rows count petitions; unknown spellings get their own row rather than vanishing
    const NO_BENCH = 'Not recorded';
    const benchMap = new Map(HC_BENCHES.map(b => [b, { bench: b, ...emptyStatus() }]));
    const ensureBench = (bench) => {
      const label = bench || NO_BENCH;
      if (!benchMap.has(label)) benchMap.set(label, { bench: label, ...emptyStatus() });
      return benchMap.get(label);
    };

    const sppMap = new Map();
    const stayTypeCounts = {};
    const agingTotals = emptyAging();
    const totals = {
      ...emptyStatus(),
      petitions: 0, stayCases: 0, casesPending: 0, casesVacated: 0, casesQuash: 0,
      fullStayCases: 0, partialStayCases: 0, agosUnderStay: 0, agosOutsideStay: 0,
      // AGOs by the status recorded against them
      agos: 0, agosUnderInvestigation: 0, agosChargeSheeted: 0, agosOnStay: 0, agosQuashed: 0,
      slpFiled: 0, scPending: 0, scVacated: 0, scQuash: 0, sppNotInformed: 0, scCases: 0
    };
    const stages = emptyStages();
    const types = emptyTypes();
    const agoStatusTotals = emptyAgoStatus();
    const invAgingTotals = emptyInvAging();
    const ptStageTotals = emptyPtStages();
    const judgements = { acquittal: 0, conviction: 0 };
    const gaps = { noStage: 0, ptStageMissing: 0, courtMissing: 0, firDateMissing: 0, firDateWrong: 0, stayDateMissing: 0, petitionNoMissing: 0 };
    const firYearMap = new Map();

    // Type of case × stage of the case, with the cases that have a stay / High Court / Supreme Court matter
    const typeStage = Object.fromEntries(['trap', 'da', 'cm', 'other'].map(k => [k, { total: 0, ...emptyStages(), stay: 0, hc: 0, sc: 0, agos: 0 }]));

    // I.O-wise: every case of the investigating officer, by type and stage
    const ioMap = new Map();
    const ensureIo = (c) => {
      const key = c.ioName || '';
      if (!ioMap.has(key)) {
        ioMap.set(key, {
          io: (c.ioName || '').trim() || 'I.O not recorded', value: c.ioName || '__none', assigned: !!c.ioName,
          ranks: new Map(), districts: new Map(), total: 0, types: emptyTypes(), stages: emptyStages(),
          invAging: emptyInvAging(), over2y: 0, stay: 0, agos: 0, oldestUiDays: null
        });
      }
      return ioMap.get(key);
    };

    // Department-wise: AGOs by their status; a case counts once for each department it involves
    const deptShape = () => ({ agos: 0, cases: 0, types: emptyTypes(), stages: emptyStages(), agoStatus: emptyAgoStatus(), stay: 0 });
    const deptMap = new Map();
    const ensureDept = (name) => {
      const key = (name || '').trim();
      if (!deptMap.has(key)) deptMap.set(key, { department: key || 'Department not recorded', value: key ? name : '__none', recorded: !!key, ...deptShape(), subs: new Map() });
      return deptMap.get(key);
    };
    let agoCases = 0;

    // Trial court-wise and Spl PP-wise: cases at PT by the stage of the PT
    const trialShape = () => ({ total: 0, ptStages: emptyPtStages(), acquittal: 0, conviction: 0, ccMissing: 0 });
    const courtMap = new Map();
    const ppMap = new Map();
    const ensureTrial = (map, raw, missingLabel, field) => {
      const key = raw || '';
      if (!map.has(key)) map.set(key, { [field]: (raw || '').trim() || missingLabel, value: raw || '__none', recorded: !!raw, ...trialShape(), others: new Set(), districts: new Set() });
      return map.get(key);
    };

    // Follow-up recorded against each High Court petition, as the form saves it
    const tally = (keys) => ({ ...Object.fromEntries(keys.map(k => [k, 0])), none: 0 });
    const process = {
      counselInfo: tally(['Given', 'Not Given']),
      parawise: tally(['Submitted', 'Not Submitted']),
      hearing: tally(['Listed', 'Not Listed']),
      clcOpinion: tally(['Fit', 'Not Fit']),
      appealToSc: tally(['Yes', 'No'])
    };
    const bump = (group, value) => { if (value in group && value !== 'none') group[value]++; else group.none++; };
    const petitionTypeCounts = {};
    const scMatters = [];
    const hearingsOverdue = [];
    const hearingsUpcoming = [];
    const lagDays = [];
    const watchlist = [];
    const sppNotInformedList = [];

    // Stays granted per month, last 12 calendar months
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const now = new Date(nowMs);
    const monthly = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthly.push({ key: `${d.getFullYear()}-${d.getMonth()}`, month: `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, count: 0 });
    }
    const monthIndex = Object.fromEntries(monthly.map((m, i) => [m.key, i]));

    const petitionerNames = (c, p) => c.agos.filter(a => a.petitionId === p.id).map(a => a.name).filter(Boolean).join(', ');
    const summarize = (c, p, extra = {}) => ({
      id: c.id,
      petitionId: p.id,
      crimeNo: c.crimeNo,
      wpCrlpNo: petitionLabel(p),
      hcBench: canonicalBench(p.hcBench),
      district: c.district?.name || '—',
      sppName: c.sppName,
      stayDate: p.hcStayDate,
      stayType: p.hcStayType,
      petitioners: petitionerNames(c, p),
      ...extra
    });

    cases.forEach(c => {
      const row = ensureDistrict(c.districtId, c.district?.name);
      row.total++;
      totals.total++;

      const petitions = c.petitions;

      // Stage and type of the case
      const stageKey = STAGE_KEYS[c.caseStage] || 'none';
      stages[stageKey]++; row.stages[stageKey]++;
      const typeKey = TYPE_KEYS[c.caseType] || 'other';
      types[typeKey]++; row.types[typeKey]++;
      if (stageKey === 'none') gaps.noStage++;
      const firDate = usableFirDate(c.firRegDate);
      if (!c.firRegDate) gaps.firDateMissing++;
      else if (!firDate) gaps.firDateWrong++;

      const hasStay = petitions.some(p => petitionStatus(p) === 'pending');
      const hasSc = petitions.some(p => p.scPetitionNo);
      const ts = typeStage[typeKey];
      ts.total++; ts[stageKey]++; ts.agos += c.agos.length;
      if (hasStay) { ts.stay++; row.casesPending++; }
      if (petitions.length) ts.hc++;
      if (hasSc) { ts.sc++; row.scCases++; }
      const uiAgeDays = stageKey === 'ui' && firDate ? Math.floor((nowMs - firDate.getTime()) / MS_PER_DAY) : null;

      const io = ensureIo(c);
      io.total++; io.types[typeKey]++; io.stages[stageKey]++; io.agos += c.agos.length;
      if (hasStay) io.stay++;
      if (c.ioDesignation) io.ranks.set(c.ioDesignation, (io.ranks.get(c.ioDesignation) || 0) + 1);
      if (c.district?.name) io.districts.set(c.district.name, (io.districts.get(c.district.name) || 0) + 1);
      if (stageKey === 'ui') {
        const bucket = uiAgeDays === null ? 'na' : INVESTIGATION_AGE_BUCKETS.find(b => b.maxDays && uiAgeDays < b.maxDays).key;
        io.invAging[bucket]++;
        if (uiAgeDays !== null && uiAgeDays >= 730) io.over2y++;
        if (uiAgeDays !== null && (io.oldestUiDays === null || uiAgeDays > io.oldestUiDays)) io.oldestUiDays = uiAgeDays;
      }

      if (c.agos.length) agoCases++;
      const petitionById = new Map(petitions.map(p => [p.id, p]));
      const agoStatusKey = (a) => {
        const linked = a.petitionId ? petitionById.get(a.petitionId) : null;
        if (a.status === AGO_QUASHED || (linked && QUASH_VALUES.includes(linked.hcCourtOrders))) return 'quash';
        if (a.status === AGO_STAY) return 'stay';
        if (a.status === 'Charge Sheeted') return 'cs';
        if (a.status === 'Under investigation') return 'ui';
        return 'none';
      };
      const seenDept = new Set();
      const seenSub = new Set();
      c.agos.forEach(a => {
        const dept = ensureDept(a.department);
        const statusKey = agoStatusKey(a);
        const subName = (a.subDepartment || '').trim();
        if (!dept.subs.has(subName)) dept.subs.set(subName, { subDepartment: subName || 'Sub department not recorded', value: subName ? a.subDepartment : '', recorded: !!subName, ...deptShape() });
        const sub = dept.subs.get(subName);
        [[dept, seenDept, dept.department], [sub, seenSub, `${dept.department}\u0000${subName}`]].forEach(([node, seen, id]) => {
          node.agos++; node.agoStatus[statusKey]++;
          if (seen.has(id)) return;
          seen.add(id);
          node.cases++; node.types[typeKey]++; node.stages[stageKey]++;
          if (hasStay) node.stay++;
        });
      });

      if (stageKey === 'pt') {
        const ptKey = PT_STAGES.includes(c.ptStage) ? c.ptStage : 'none';
        [[ensureTrial(courtMap, c.courtName, 'Court not recorded', 'court'), c.sppName], [ensureTrial(ppMap, c.sppName, 'Spl PP not recorded', 'spp'), c.courtName]].forEach(([node, other]) => {
          node.total++; node.ptStages[ptKey]++;
          if (c.judgementResult === 'Acquittal') node.acquittal++;
          if (c.judgementResult === 'Conviction') node.conviction++;
          if (!c.ccNo) node.ccMissing++;
          if (other) node.others.add(other.trim());
          if (c.district?.name) node.districts.add(c.district.name);
        });
      }

      // FIR year — when cases were registered, and how many of them are still under investigation
      const firYear = firDate ? firDate.getFullYear() : null;
      if (firYear) {
        if (!firYearMap.has(firYear)) firYearMap.set(firYear, { year: firYear, total: 0, ...emptyStages(), ...emptyTypes() });
        const y = firYearMap.get(firYear);
        y.total++; y[stageKey]++; y[typeKey]++;
      }

      // Cases still under investigation, by time since the FIR
      if (stageKey === 'ui') {
        const bucket = uiAgeDays === null ? 'na' : INVESTIGATION_AGE_BUCKETS.find(b => b.maxDays && uiAgeDays < b.maxDays).key;
        invAgingTotals[bucket]++; row.invAging[bucket]++;
      }

      // Cases in trial: the stage of the PT and the judgement
      if (stageKey === 'pt') {
        const ptKey = PT_STAGES.includes(c.ptStage) ? c.ptStage : 'none';
        ptStageTotals[ptKey]++; row.ptStages[ptKey]++;
        if (ptKey === 'none') gaps.ptStageMissing++;
        if (!c.courtName || !c.ccNo) gaps.courtMissing++;
      }
      if (c.judgementResult === 'Acquittal') { judgements.acquittal++; row.acquittal++; }
      if (c.judgementResult === 'Conviction') { judgements.conviction++; row.conviction++; }

      c.agos.forEach(a => {
        totals.agos++; row.agoCount++;
        const k = agoStatusKey(a);
        agoStatusTotals[k]++; row.agoStatus[k]++;
        if (k === 'quash') totals.agosQuashed++;
        else if (k === 'stay') totals.agosOnStay++;
        else if (k === 'cs') totals.agosChargeSheeted++;
        else if (k === 'ui') totals.agosUnderInvestigation++;
      });

      // SPP rows count cases; their status columns count the petitions in those cases
      let spp = null;
      if (petitions.length > 0 || c.sppName) {
        const sppLabel = c.sppName || 'Not assigned';
        if (!sppMap.has(sppLabel)) sppMap.set(sppLabel, { spp: sppLabel, assigned: !!c.sppName, ...emptyStatus(), notInformed: 0, lagTotal: 0, lagCount: 0 });
        spp = sppMap.get(sppLabel);
        spp.total++;
      }

      if (petitions.length > 0) {
        totals.stayCases++;
        if (petitions.some(p => p.scPetitionNo)) totals.scCases++;
        row.stayCases++;
        const coverage = stayCoverage(c);
        totals.agosUnderStay += coverage.agoUnderStay;
        if (coverage.level === 'full') totals.fullStayCases++;
        if (coverage.level === 'partial') {
          totals.partialStayCases++;
          row.partialStay++;
          totals.agosOutsideStay += coverage.agoTotal - coverage.agoUnderStay;
        }
      }

      const statusesInCase = new Set();
      petitions.forEach(p => {
        const key = petitionStatus(p);
        statusesInCase.add(key);
        totals.petitions++; row.petitions++;
        totals[key]++; row[key]++;
        if (spp) spp[key]++;

        const bench = ensureBench(canonicalBench(p.hcBench));
        bench.total++; bench[key]++;

        if (p.hcStayType) stayTypeCounts[p.hcStayType] = (stayTypeCounts[p.hcStayType] || 0) + 1;
        const pType = p.hcPetitionType || 'Not recorded';
        petitionTypeCounts[pType] = (petitionTypeCounts[pType] || 0) + 1;
        bump(process.counselInfo, p.hcCounselInfoStatus);
        bump(process.parawise, p.hcParawiseStatus);
        bump(process.hearing, p.hcHearingStatus);
        bump(process.clcOpinion, p.hcClcOpinion);
        bump(process.appealToSc, p.petitionerAppealToSc);
        if (!p.hcStayDate) gaps.stayDateMissing++;
        if (!p.hcPetitionNo) gaps.petitionNoMissing++;

        // Hearings: coming up in the next 30 days, or a date already past while the stay is in force
        if (p.hcNextHearingDate) {
          const hMs = new Date(p.hcNextHearingDate).getTime();
          if (hMs >= todayMs && hMs < upcomingLimitMs) {
            row.hearingsUpcoming++;
            hearingsUpcoming.push(summarize(c, p, { hearingDate: p.hcNextHearingDate, inDays: Math.round((hMs - todayMs) / MS_PER_DAY), order: p.hcCourtOrders || null }));
          } else if (hMs < todayMs && key === 'pending') {
            row.hearingsOverdue++;
            hearingsOverdue.push(summarize(c, p, { hearingDate: p.hcNextHearingDate, daysAgo: Math.round((todayMs - hMs) / MS_PER_DAY) }));
          }
        }

        if (p.scPetitionNo) {
          scMatters.push({
            id: c.id, petitionId: p.id, crimeNo: c.crimeNo, district: c.district?.name || '—', caseType: c.caseType,
            hcPetition: petitionLabel(p), hcBench: canonicalBench(p.hcBench), hcOrder: p.hcCourtOrders || null, clcOpinion: p.hcClcOpinion || null,
            scPetitionType: p.scPetitionType, scPetitionNo: p.scPetitionNo, scPetitionDate: p.scPetitionDate,
            scPetitionerName: p.scPetitionerName, scHearingDate: p.scHearingDate, scCounselName: p.scCounselName,
            scCourtOrders: p.scCourtOrders, petitioners: petitionerNames(c, p)
          });
          totals.slpFiled++; row.slp++;
          if (p.scCourtOrders === 'Vacated') totals.scVacated++;
          else if (QUASH_VALUES.includes(p.scCourtOrders)) totals.scQuash++;
          else totals.scPending++;
        }

        const stayMs = p.hcStayDate ? new Date(p.hcStayDate).getTime() : null;
        if (stayMs !== null && p.hcCounselInformedDate) {
          const lag = Math.round((new Date(p.hcCounselInformedDate).getTime() - stayMs) / MS_PER_DAY);
          lagDays.push(lag);
          if (spp) { spp.lagTotal += lag; spp.lagCount++; }
        }
        if (stayMs !== null) {
          const d = new Date(stayMs);
          const idx = monthIndex[`${d.getFullYear()}-${d.getMonth()}`];
          if (idx !== undefined) monthly[idx].count++;
        }

        if (key === 'pending') {
          const days = stayMs !== null ? Math.max(0, Math.floor((nowMs - stayMs) / MS_PER_DAY)) : null;
          const bucket = days === null ? 'na' : STAY_AGING_BUCKETS.find(b => b.maxDays && days < b.maxDays).key;
          row.aging[bucket]++; agingTotals[bucket]++;
          if (days !== null) watchlist.push(summarize(c, p, { days }));
          if (!p.hcCounselInformedDate) {
            totals.sppNotInformed++; row.sppNotInformed++;
            if (spp) spp.notInformed++;
            sppNotInformedList.push(summarize(c, p, { days }));
          }
        }
      });

      if (statusesInCase.has('pending')) totals.casesPending++;
      if (statusesInCase.has('vacated')) totals.casesVacated++;
      if (statusesInCase.has('quash')) totals.casesQuash++;
    });

    watchlist.sort((a, b) => b.days - a.days);
    hearingsUpcoming.sort((a, b) => a.inDays - b.inDays);
    hearingsOverdue.sort((a, b) => b.daysAgo - a.daysAgo);
    sppNotInformedList.sort((a, b) => (b.days ?? -1) - (a.days ?? -1));

    const byDistrict = Array.from(districtMap.values()).sort((a, b) => a.district.localeCompare(b.district));
    const bySpp = Array.from(sppMap.values())
      .map(({ lagTotal, lagCount, ...s }) => ({ ...s, avgLagDays: lagCount ? Math.round(lagTotal / lagCount) : null }))
      .sort((a, b) => (a.assigned === b.assigned ? b.total - a.total : a.assigned ? -1 : 1));
    // Known benches first, then any other spelling found, then "Not recorded" last
    const byBench = Array.from(benchMap.values())
      .filter(b => HC_BENCHES.includes(b.bench) || b.total > 0)
      .sort((a, b) => (a.bench === NO_BENCH) - (b.bench === NO_BENCH));

    const topOf = (map) => [...map.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const byIo = Array.from(ioMap.values())
      .map(({ ranks, districts: ioDistricts, ...r }) => ({ ...r, designation: topOf(ranks), district: topOf(ioDistricts), districtCount: ioDistricts.size }))
      .sort((a, b) => (a.assigned === b.assigned ? b.total - a.total || a.io.localeCompare(b.io) : a.assigned ? -1 : 1));
    const byDepartment = Array.from(deptMap.values())
      .map(({ subs, ...d }) => ({ ...d, subs: Array.from(subs.values()).sort((a, b) => (a.recorded === b.recorded ? b.agos - a.agos : a.recorded ? -1 : 1)) }))
      .sort((a, b) => (a.recorded === b.recorded ? b.agos - a.agos || a.department.localeCompare(b.department) : a.recorded ? -1 : 1));
    const trialRows = (map) => Array.from(map.values())
      .map(({ others, districts: trialDistricts, ...r }) => ({ ...r, others: [...others].sort(), districts: [...trialDistricts].sort() }))
      .sort((a, b) => (a.recorded === b.recorded ? b.total - a.total : a.recorded ? -1 : 1));
    scMatters.sort((a, b) => (new Date(b.scPetitionDate || 0)) - (new Date(a.scPetitionDate || 0)));

    const result = {
      generatedAt: new Date(nowMs).toISOString(),
      caseTypeFilter: typeFilter || null,
      typeStage,
      byIo,
      byDepartment,
      byCourt: trialRows(courtMap),
      byPp: trialRows(ppMap),
      process,
      byPetitionType: Object.entries(petitionTypeCounts).map(([petitionType, count]) => ({ petitionType, count })).sort((a, b) => b.count - a.count),
      scMatters,
      agingBuckets: STAY_AGING_BUCKETS.map(({ key, label }) => ({ key, label })),
      totals: {
        ...totals,
        totalDistricts: districts.length,
        districtsWithCases: byDistrict.filter(d => d.total > 0).length,
        agoCases,
        ioCount: byIo.filter(r => r.assigned).length,
        departmentCount: byDepartment.filter(r => r.recorded).length,
        scWithOrder: scMatters.filter(m => m.scCourtOrders).length,
        longPending: agingTotals['1to2y'] + agingTotals['2plus'],
        avgSppLagDays: lagDays.length ? Math.round(lagDays.reduce((s, v) => s + v, 0) / lagDays.length) : null,
        stages,
        types,
        agoStatus: agoStatusTotals,
        invAging: invAgingTotals,
        ptStages: ptStageTotals,
        judgements,
        gaps,
        investigationOver2y: invAgingTotals['2to5y'] + invAgingTotals['5plus'],
        hearingsUpcoming: hearingsUpcoming.length,
        hearingsOverdue: hearingsOverdue.length
      },
      caseStages: CASE_STAGES.map(label => ({ key: STAGE_KEYS[label], label })),
      ptStageList: PT_STAGES,
      investigationAgeBuckets: INVESTIGATION_AGE_BUCKETS.map(({ key, label }) => ({ key, label })),
      hearingWindowDays: HEARING_WINDOW_DAYS,
      byFirYear: Array.from(firYearMap.values()).sort((a, b) => a.year - b.year),
      hearingsUpcoming,
      hearingsOverdue,
      byDistrict,
      byBench,
      bySpp,
      byStayType: Object.entries(stayTypeCounts).map(([stayType, count]) => ({ stayType, count })).sort((a, b) => b.count - a.count),
      aging: STAY_AGING_BUCKETS.map(b => ({ key: b.key, label: b.label, count: agingTotals[b.key] })),
      monthlyStays: monthly.map(({ month, count }) => ({ month, count })),
      watchlist,
      sppNotInformed: sppNotInformedList
    };

    await redisClient.setEx(cacheKey, 60, JSON.stringify(result));
    res.json(result);
  } catch (error) {
    console.error('Court case analytics error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const courtCase = await prisma.courtCase.findFirst({
      where: {
        id: req.params.id,
        isActive: true,
        ...(isGlobalUser(req.user) ? {} : districtIdWhere(userDistrictIds(req.user)))
      },
      include: {
        ...caseInclude,
        updatedBy: { select: { id: true, fullName: true, email: true } }
      }
    });
    if (!courtCase) return res.status(404).json({ error: 'Court case not found' });
    res.json(courtCase);
  } catch (error) {
    console.error('Fetch court case error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Reads the AGO and petition lists from a create / update request and validates them together
const readCasePayload = async (body, excludeCaseId) => {
  if (!Array.isArray(body.agos) || !Array.isArray(body.petitions)) return { status: 400, error: OUTDATED_PAGE };

  const agos = parseAgos(body.agos);
  // A petition exists only through its petitioners — the AGOs on Stay or Quashed who point at it
  const petitions = parsePetitions(body.petitions).filter(p => agos.some(a => a.petitionKey === p.key));

  // Keep Orders of the Court === Quashed and linked AGO Status === Quashed in sync
  petitions.forEach(p => {
    const linked = agos.filter(a => a.petitionKey === p.key);
    if (QUASH_VALUES.includes(p.data.hcCourtOrders)) {
      linked.forEach(a => { a.status = AGO_QUASHED; });
    } else if (linked.length > 0 && linked.every(a => a.status === AGO_QUASHED) && !p.data.hcCourtOrders) {
      p.data.hcCourtOrders = AGO_QUASHED;
    }
  });

  const validationError = validatePayload(body, agos, petitions);
  if (validationError) return { status: 400, error: validationError };
  const trial = readTrialStage(body);
  if (trial.error) return { status: 400, error: trial.error };

  const duplicate = await findDuplicatePetition(petitions, excludeCaseId);
  if (duplicate) return { status: 409, error: duplicate };

  // The case counts as stayed while any of its AGOs is on Stay
  return { agos, petitions, trial: trial.data, isCaseStay: agos.some(a => a.status === AGO_STAY) ? 'Yes' : 'No' };
};

router.post('/', canWrite, async (req, res) => {
  try {
    const payload = await readCasePayload(req.body);
    if (payload.error) return res.status(payload.status).json({ error: payload.error });

    // Admin & Head Office can file for any district; district users stay locked to theirs
    // District users file only in their own district(s)
    const target = pickWritableDistrictId(req.user, req.body.districtId);
    if (target.error) return res.status(target.status).json({ error: target.error });
    const districtId = target.id;
    const data = { ...buildData(req.body), ...payload.trial, isCaseStay: payload.isCaseStay };
    const actSectionsList = parseActSections(req.body.actSections);

    if (actSectionsList.length > 0) {
      if (!data.act) data.act = actSectionsList.map(a => a.act).filter(Boolean).join(', ');
      if (!data.section) data.section = actSectionsList.map(a => a.section).filter(Boolean).join(', ');
      data.sectionOfLaw = data.section;
    }

    const courtCase = await prisma.$transaction(async (tx) => {
      const created = await tx.courtCase.create({
        data: {
          ...data,
          districtId,
          createdById: req.user.userId,
          updatedById: req.user.userId,
          ...(actSectionsList.length > 0 ? { actSections: { create: actSectionsList } } : {})
        }
      });
      await savePetitionsAndAgos(tx, created.id, payload.petitions, payload.agos);
      return tx.courtCase.findUnique({ where: { id: created.id }, include: caseInclude });
    });

    await invalidateCourtCaseCaches();
    res.status(201).json(courtCase);
  } catch (error) {
    if (error.code === 'P2003') return res.status(400).json({ error: 'Selected district does not exist' });
    console.error('Create court case error:', error);
    res.status(500).json({ error: 'Failed to create court case' });
  }
});

router.put('/:id', canWrite, async (req, res) => {
  try {
    const existing = await prisma.courtCase.findFirst({ where: { id: req.params.id, isActive: true } });
    if (!existing) return res.status(404).json({ error: 'Court case not found' });
    if (!canAccessDistrictId(req.user, existing.districtId)) {
      return res.status(403).json({ error: 'Access denied: You can only edit court cases in your assigned district' });
    }

    const payload = await readCasePayload(req.body, existing.id);
    if (payload.error) return res.status(payload.status).json({ error: payload.error });

    // A district user may move the case only between their own districts
    const target = pickWritableDistrictId(req.user, req.body.districtId || existing.districtId);
    if (target.error) return res.status(target.status).json({ error: target.error });
    const districtId = target.id;
    const data = { ...buildData(req.body), ...payload.trial, isCaseStay: payload.isCaseStay };

    const shouldUpdateActSections = req.body.actSections !== undefined;
    const actSectionsList = shouldUpdateActSections ? parseActSections(req.body.actSections) : [];

    if (shouldUpdateActSections && actSectionsList.length > 0) {
      data.act = actSectionsList.map(a => a.act).filter(Boolean).join(', ');
      data.section = actSectionsList.map(a => a.section).filter(Boolean).join(', ');
      data.sectionOfLaw = data.section;
    }

    const courtCase = await prisma.$transaction(async (tx) => {
      await savePetitionsAndAgos(tx, existing.id, payload.petitions, payload.agos);
      if (shouldUpdateActSections) {
        await tx.courtCaseActSection.deleteMany({ where: { caseId: existing.id } });
        if (actSectionsList.length > 0) {
          await tx.courtCaseActSection.createMany({
            data: actSectionsList.map(a => ({ ...a, caseId: existing.id }))
          });
        }
      }
      return tx.courtCase.update({
        where: { id: existing.id },
        data: { ...data, districtId, updatedById: req.user.userId },
        include: caseInclude
      });
    });

    await invalidateCourtCaseCaches();
    res.json(courtCase);
  } catch (error) {
    if (error.code === 'P2003') return res.status(400).json({ error: 'Selected district does not exist' });
    console.error('Update court case error:', error);
    res.status(500).json({ error: 'Failed to update court case' });
  }
});

// Soft delete — record is preserved with isActive = false
router.delete('/:id', canWrite, async (req, res) => {
  try {
    const existing = await prisma.courtCase.findFirst({ where: { id: req.params.id, isActive: true } });
    if (!existing) return res.status(404).json({ error: 'Court case not found' });
    if (!canAccessDistrictId(req.user, existing.districtId)) {
      return res.status(403).json({ error: 'Access denied: You can only delete court cases in your assigned district' });
    }

    await prisma.courtCase.update({
      where: { id: existing.id },
      data: { isActive: false, updatedById: req.user.userId }
    });
    await invalidateCourtCaseCaches();
    res.status(204).send();
  } catch (error) {
    console.error('Delete court case error:', error);
    res.status(500).json({ error: 'Failed to delete court case' });
  }
});

module.exports = router;
