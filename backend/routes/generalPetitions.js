const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');
const { authMiddleware } = require('./auth');
const { requireModule } = require('../modulePermissions');
const {
  isGlobalUser, canAccessDistrictId, resolveDistrictIds, districtIdWhere, pickWritableDistrictId, userDistrictIds
} = require('../districtScope');

/* General Petition register. Every field of the form is required except Remarks and the
 * four processing dates after the receipt (Put up to IGP/DIGP, Approval by ADGP, Memo to UNIT,
 * Report Received from UNIT); the Status date is asked for every status except Pending.
 * The petition number is built from the district, the number and the year:
 * KLA/C&T/PET/[DIST]/[NUM]/[YEAR]. */

const RECEIVED_FROM = ['LOKAYUKTA', 'ADGP', 'IGP', 'DIGP', 'SP ADMIN', 'Post', 'Received from UNIT'];
const STATUSES = ['Pending', 'DE Recommended', 'Closed', '17A', 'DA', 'Registrar'];
const STATUS_WITHOUT_DATE = 'Pending';
const MAX_RESPONDENTS = 50;
const MAX = { petitionerName: 50, petitionerAddress: 200, respondentField: 50, officerField: 100, remarks: 1000 };
const FIRST_YEAR = 1950;

router.use(authMiddleware);
router.use(requireModule('generalPetitions'));

// Admin and regular "user" roles can create/edit; "viewer" is read-only
const canWrite = (req, res, next) => {
  if (!['admin', 'user'].includes(req.user.role)) {
    return res.status(403).json({ error: 'You do not have permission to modify general petitions' });
  }
  next();
};

const text = (v) => (typeof v === 'string' ? v.trim() : '');

// Today in India, as YYYY-MM-DD
const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(`${s}T00:00:00.000Z`).getTime());
const toDate = (s) => new Date(`${s}T00:00:00.000Z`);

const districtCode = (district) =>
  (district.shortName ? district.shortName : district.name.slice(0, 3)).toUpperCase();

const formatPetitionNo = (district, number, year) =>
  `KLA/C&T/PET/${districtCode(district)}/${String(number).padStart(4, '0')}/${year}`;

// [key, label, required]
const DATE_FIELDS = [
  ['petitionDate', 'Date of Petition', true],
  ['receiptDate', 'Date of Receipt in C&T', true],
  ['putUpDate', 'Put up to IGP/DIGP', false],
  ['adgpApprovalDate', 'Approval by ADGP', false],
  ['memoToUnitDate', 'Memo to UNIT', false],
  ['reportReceivedDate', 'Report Received from UNIT', false]
];

const readDay = (body, key, label, today, required = true) => {
  const value = text(body[key]);
  if (!value) return required ? { error: `${label} is required` } : { value: null };
  if (!isDay(value)) return { error: `${label} is not a valid date` };
  if (value > today) return { error: `${label} cannot be a future date` };
  return { value: toDate(value) };
};

/* Reads and checks a create / update request. Returns { data, respondents } or { status, error }. */
async function readPayload(body, existing) {
  const today = todayIST();
  const data = {};

  const number = text(String(body.number ?? ''));
  if (!/^\d{1,4}$/.test(number) || Number(number) < 1) return { status: 400, error: 'Petition No must be a number from 1 to 9999' };
  data.number = Number(number);

  const year = text(String(body.year ?? ''));
  const currentYear = Number(today.slice(0, 4));
  if (!/^\d{4}$/.test(year)) return { status: 400, error: 'Year must be a 4 digit year' };
  if (Number(year) < FIRST_YEAR || Number(year) > currentYear) return { status: 400, error: `Year must be between ${FIRST_YEAR} and ${currentYear}` };
  data.year = Number(year);

  for (const [key, label, required] of DATE_FIELDS) {
    const d = readDay(body, key, label, today, required);
    if (d.error) return { status: 400, error: d.error };
    data[key] = d.value;
  }

  data.receivedFrom = text(body.receivedFrom);
  if (!RECEIVED_FROM.includes(data.receivedFrom)) return { status: 400, error: 'Received From is required' };

  data.petitionerName = text(body.petitionerName);
  if (!data.petitionerName) return { status: 400, error: 'Name of Petitioner is required' };
  if (data.petitionerName.length > MAX.petitionerName) return { status: 400, error: `Name of Petitioner can have at most ${MAX.petitionerName} characters` };

  data.petitionerAddress = text(body.petitionerAddress);
  if (!data.petitionerAddress) return { status: 400, error: 'Address of Petitioner is required' };
  if (data.petitionerAddress.length > MAX.petitionerAddress) return { status: 400, error: `Address can have at most ${MAX.petitionerAddress} characters` };

  data.petitionerMobile = text(body.petitionerMobile);
  if (!/^\d{10}$/.test(data.petitionerMobile)) return { status: 400, error: 'Mobile No. must be a 10 digit number' };

  data.allegation = text(body.allegation);
  if (!data.allegation) return { status: 400, error: 'Allegation is required' };
  if (data.allegation !== existing?.allegation) {
    const known = await prisma.masterItem.findFirst({ where: { category: 'allegation', name: data.allegation, isActive: true } });
    if (!known) return { status: 400, error: 'Select an Allegation from the list' };
  }

  data.status = text(body.status);
  if (!STATUSES.includes(data.status)) return { status: 400, error: 'Status is required' };
  if (data.status === STATUS_WITHOUT_DATE) {
    data.statusDate = null;
  } else {
    const d = readDay(body, 'statusDate', `${data.status} Date`, today);
    if (d.error) return { status: 400, error: d.error };
    data.statusDate = d.value;
  }

  data.verificationOfficerName = text(body.verificationOfficerName);
  data.verificationOfficerDesignation = text(body.verificationOfficerDesignation);
  if (!data.verificationOfficerName) return { status: 400, error: 'Verification Officer Name is required' };
  if (!data.verificationOfficerDesignation) return { status: 400, error: 'Verification Officer Designation is required' };
  if (data.verificationOfficerName.length > MAX.officerField || data.verificationOfficerDesignation.length > MAX.officerField) {
    return { status: 400, error: 'Verification Officer details are too long' };
  }

  data.remarks = text(body.remarks) || null;
  if (data.remarks && data.remarks.length > MAX.remarks) return { status: 400, error: `Remarks can have at most ${MAX.remarks} characters` };

  // Respondents: at least one, every field filled; Sub Department when the department has any
  if (!Array.isArray(body.respondents) || body.respondents.length === 0) return { status: 400, error: 'Add at least one respondent' };
  if (body.respondents.length > MAX_RESPONDENTS) return { status: 400, error: `At most ${MAX_RESPONDENTS} respondents can be added` };

  const departments = await prisma.masterItem.findMany({ where: { category: 'department' }, select: { id: true, name: true } });
  const subDepartments = await prisma.masterItem.findMany({ where: { category: 'subDepartment', isActive: true }, select: { parentId: true } });
  const deptWithSubs = new Set(subDepartments.map(s => s.parentId).filter(Boolean));

  const respondents = [];
  for (let i = 0; i < body.respondents.length; i++) {
    const r = body.respondents[i] || {};
    const row = {
      name: text(r.name), designation: text(r.designation), office: text(r.office),
      department: text(r.department), subDepartment: text(r.subDepartment) || null, sortOrder: i
    };
    const n = i + 1;
    for (const [key, label] of [['name', 'Name'], ['designation', 'Designation'], ['office', 'Office'], ['department', 'Department']]) {
      if (!row[key]) return { status: 400, error: `Respondent ${n}: ${label} is required` };
      if (key !== 'department' && row[key].length > MAX.respondentField) {
        return { status: 400, error: `Respondent ${n}: ${label} can have at most ${MAX.respondentField} characters` };
      }
    }
    if (!row.subDepartment) {
      const dept = departments.find(d => d.name.toLowerCase() === row.department.toLowerCase());
      if (dept && deptWithSubs.has(dept.id)) return { status: 400, error: `Respondent ${n}: Sub Department is required` };
    }
    respondents.push(row);
  }

  return { data, respondents };
}

// Same district + number + year may be used only once among the active petitions
async function findDuplicate(districtId, number, year, excludeId) {
  return prisma.generalPetition.findFirst({
    where: { isActive: true, districtId, number, year, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    select: { id: true, petitionNo: true }
  });
}

const petitionInclude = {
  district: { select: { id: true, name: true, shortName: true } },
  respondents: { orderBy: { sortOrder: 'asc' } }
};

const scopeWhere = (req, res) => {
  const scope = resolveDistrictIds(req.user, text(req.query.districtId) || null);
  if (scope.error) {
    res.status(scope.status).json({ error: scope.error });
    return null;
  }
  return { isActive: true, ...districtIdWhere(scope.ids) };
};

// Register: filters, search and pages
router.get('/', async (req, res) => {
  try {
    const where = scopeWhere(req, res);
    if (!where) return;

    const status = text(req.query.status);
    const receivedFrom = text(req.query.receivedFrom);
    const allegation = text(req.query.allegation);
    const year = text(req.query.year);
    const search = text(req.query.search);
    if (status) where.status = status;
    if (receivedFrom) where.receivedFrom = receivedFrom;
    if (allegation) where.allegation = allegation;
    if (/^\d{4}$/.test(year)) where.year = Number(year);
    if (search) {
      const contains = { contains: search, mode: 'insensitive' };
      where.OR = [
        { petitionNo: contains },
        { petitionerName: contains },
        { petitionerMobile: contains },
        { petitionerAddress: contains },
        { verificationOfficerName: contains },
        { respondents: { some: { OR: [{ name: contains }, { designation: contains }, { office: contains }, { department: contains }] } } }
      ];
    }

    const pageSize = Math.min(Math.max(parseInt(req.query.pageSize, 10) || 25, 1), 200);
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);

    const [total, data] = await Promise.all([
      prisma.generalPetition.count({ where }),
      prisma.generalPetition.findMany({
        where,
        include: petitionInclude,
        orderBy: [{ year: 'desc' }, { number: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize
      })
    ]);
    res.json({ data, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
  } catch (error) {
    console.error('List general petitions error:', error);
    res.status(500).json({ error: 'Failed to load general petitions' });
  }
});

// Counts for the home tile
router.get('/meta/summary', async (req, res) => {
  try {
    const where = scopeWhere(req, res);
    if (!where) return;
    const groups = await prisma.generalPetition.groupBy({ by: ['status'], where, _count: { _all: true } });
    const byStatus = Object.fromEntries(STATUSES.map(s => [s, 0]));
    groups.forEach(g => { byStatus[g.status] = g._count._all; });
    const total = groups.reduce((n, g) => n + g._count._all, 0);
    res.json({ totals: { total, pending: byStatus.Pending, closed: byStatus.Closed, byStatus } });
  } catch (error) {
    console.error('General petition summary error:', error);
    res.status(500).json({ error: 'Failed to load the summary' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const petition = await prisma.generalPetition.findFirst({
      where: {
        id: req.params.id,
        isActive: true,
        ...(isGlobalUser(req.user) ? {} : districtIdWhere(userDistrictIds(req.user)))
      },
      include: {
        ...petitionInclude,
        createdBy: { select: { id: true, fullName: true, email: true } },
        updatedBy: { select: { id: true, fullName: true, email: true } }
      }
    });
    if (!petition) return res.status(404).json({ error: 'General petition not found' });
    res.json(petition);
  } catch (error) {
    console.error('Fetch general petition error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', canWrite, async (req, res) => {
  try {
    const target = pickWritableDistrictId(req.user, text(req.body.districtId) || null);
    if (target.error) return res.status(target.status).json({ error: target.error });
    if (!target.id) return res.status(400).json({ error: 'District is required' });
    const district = await prisma.district.findUnique({ where: { id: target.id } });
    if (!district) return res.status(400).json({ error: 'Selected district does not exist' });

    const payload = await readPayload(req.body);
    if (payload.error) return res.status(payload.status).json({ error: payload.error });

    const petitionNo = formatPetitionNo(district, payload.data.number, payload.data.year);
    const duplicate = await findDuplicate(district.id, payload.data.number, payload.data.year);
    if (duplicate) return res.status(409).json({ error: `Petition No ${petitionNo} already exists` });

    const created = await prisma.generalPetition.create({
      data: {
        ...payload.data,
        petitionNo,
        districtId: district.id,
        createdById: req.user.userId,
        updatedById: req.user.userId,
        respondents: { create: payload.respondents }
      },
      include: petitionInclude
    });
    res.status(201).json(created);
  } catch (error) {
    console.error('Create general petition error:', error);
    res.status(500).json({ error: 'Failed to create the general petition' });
  }
});

router.put('/:id', canWrite, async (req, res) => {
  try {
    const existing = await prisma.generalPetition.findFirst({ where: { id: req.params.id, isActive: true } });
    if (!existing) return res.status(404).json({ error: 'General petition not found' });
    if (!canAccessDistrictId(req.user, existing.districtId)) {
      return res.status(403).json({ error: 'Access denied: You can only edit general petitions of your districts' });
    }

    const target = pickWritableDistrictId(req.user, text(req.body.districtId) || existing.districtId);
    if (target.error) return res.status(target.status).json({ error: target.error });
    const district = await prisma.district.findUnique({ where: { id: target.id } });
    if (!district) return res.status(400).json({ error: 'Selected district does not exist' });

    const payload = await readPayload(req.body, existing);
    if (payload.error) return res.status(payload.status).json({ error: payload.error });

    const petitionNo = formatPetitionNo(district, payload.data.number, payload.data.year);
    const duplicate = await findDuplicate(district.id, payload.data.number, payload.data.year, existing.id);
    if (duplicate) return res.status(409).json({ error: `Petition No ${petitionNo} already exists` });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.generalPetitionRespondent.deleteMany({ where: { petitionId: existing.id } });
      return tx.generalPetition.update({
        where: { id: existing.id },
        data: {
          ...payload.data,
          petitionNo,
          districtId: district.id,
          updatedById: req.user.userId,
          respondents: { create: payload.respondents }
        },
        include: petitionInclude
      });
    });
    res.json(updated);
  } catch (error) {
    console.error('Update general petition error:', error);
    res.status(500).json({ error: 'Failed to update the general petition' });
  }
});

// Soft delete — the record is kept with isActive = false
router.delete('/:id', canWrite, async (req, res) => {
  try {
    const existing = await prisma.generalPetition.findFirst({ where: { id: req.params.id, isActive: true } });
    if (!existing) return res.status(404).json({ error: 'General petition not found' });
    if (!canAccessDistrictId(req.user, existing.districtId)) {
      return res.status(403).json({ error: 'Access denied: You can only delete general petitions of your districts' });
    }
    await prisma.generalPetition.update({ where: { id: existing.id }, data: { isActive: false, updatedById: req.user.userId } });
    res.status(204).send();
  } catch (error) {
    console.error('Delete general petition error:', error);
    res.status(500).json({ error: 'Failed to delete the general petition' });
  }
});

module.exports = router;
