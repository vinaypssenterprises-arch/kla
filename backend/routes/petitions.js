const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');
const redisClient = require('../redisClient');
const { authMiddleware } = require('./auth');
const { requireModule } = require('../modulePermissions');

// Middleware to apply auth to all petition routes
router.use(authMiddleware);
router.use(requireModule('petitions'));

const getListIncludeOpts = () => ({
  respondents: true,
  remarks: true,
  createdBy: { select: { id: true, supervisorUserId: true } }
});

const getDetailIncludeOpts = () => ({
  respondents: true,
  remarks: true,
  history: {
    include: { actionBy: { select: { fullName: true, email: true } } },
    orderBy: { createdAt: 'desc' }
  },
  createdBy: { select: { id: true, supervisorUserId: true } }
});

const invalidateCaches = async () => {
  try {
    await Promise.all([
      redisClient.delPattern('petitions:'),
      redisClient.delPattern('analytics:'),
      redisClient.del('meta:departments')
    ]);
  } catch (e) {
    // ignore
  }
};

// Get all petitions — server-side pagination + rich filters + search
router.get('/', async (req, res) => {
  try {
    const isAll = req.query.all === 'true';
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const pageSize = isAll ? undefined : Math.min(Math.max(parseInt(req.query.pageSize) || 25, 1), 100);
    const search = (req.query.search || '').trim();
    const districtFilter = req.query.district || '';
    const statusFilter = req.query.status || '';
    const proposalStatusFilter = req.query.proposalStatus || '';
    const permissionStatusFilter = req.query.permissionStatus || '';
    const typeFilter = req.query.type || '';
    const sortBy = req.query.sortBy || 'createdAt';
    const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';
    const dateFrom = req.query.dateFrom || '';
    const dateTo = req.query.dateTo || '';
    const dateField = req.query.dateField || 'createdAt';
    const officerFilter = (req.query.officer || '').trim();
    const officerRole = (req.query.officerRole || 'all').trim();
    const departmentFilter = (req.query.department || '').trim();
    const subDepartmentFilter = (req.query.subDepartment || '').trim();

    const isGlobalUser = req.user.role === 'admin' || req.user.isHeadOffice === true;
    const userDistrictName = req.user.districtName;

    // Enforce district boundary:
    // If not admin and not head office, user MUST ONLY see petitions of their assigned district
    let effectiveDistrict = districtFilter;
    if (!isGlobalUser) {
      if (!userDistrictName) {
        return res.status(403).json({ error: 'Access denied: User is not assigned to any district or Head Office' });
      }
      effectiveDistrict = userDistrictName;
    }

    const where = {
      ...(effectiveDistrict ? { district: { equals: effectiveDistrict, mode: 'insensitive' } } : {}),
      ...(statusFilter ? { peStatus: { equals: statusFilter, mode: 'insensitive' } } : {}),
      ...(proposalStatusFilter ? { proposalStatus: { equals: proposalStatusFilter, mode: 'insensitive' } } : {}),
      ...(typeFilter ? { type: { equals: typeFilter, mode: 'insensitive' } } : {}),
      ...(permissionStatusFilter ? {
        respondents: {
          some: {
            permissionStatus: {
              contains: permissionStatusFilter,
              mode: 'insensitive'
            }
          }
        }
      } : {}),
      ...(dateFrom || dateTo ? {
        [dateField]: {
          ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
          ...(dateTo ? { lte: new Date(new Date(dateTo).setHours(23, 59, 59, 999)) } : {})
        }
      } : {})
    };

    const andConditions = [];
    if (officerFilter) {
      if (officerRole === 'investigating') {
        andConditions.push({
          OR: [
            { sirOfficerName: { contains: officerFilter, mode: 'insensitive' } },
            { sirEo: { contains: officerFilter, mode: 'insensitive' } }
          ]
        });
      } else if (officerRole === 'respondent') {
        andConditions.push({
          respondents: {
            some: {
              name: { contains: officerFilter, mode: 'insensitive' }
            }
          }
        });
      } else {
        andConditions.push({
          OR: [
            { sirOfficerName: { contains: officerFilter, mode: 'insensitive' } },
            { sirEo: { contains: officerFilter, mode: 'insensitive' } },
            { respondents: { some: { name: { contains: officerFilter, mode: 'insensitive' } } } }
          ]
        });
      }
    }

    // Respondent department / sub-department (both must match on the same respondent)
    if (departmentFilter || subDepartmentFilter) {
      andConditions.push({
        respondents: {
          some: {
            ...(departmentFilter ? { department: { equals: departmentFilter, mode: 'insensitive' } } : {}),
            ...(subDepartmentFilter ? { subDepartment: { equals: subDepartmentFilter, mode: 'insensitive' } } : {})
          }
        }
      });
    }

    if (search) {
      andConditions.push({
        OR: [
          { petitionNo: { contains: search, mode: 'insensitive' } },
          { peNo: { contains: search, mode: 'insensitive' } },
          { petitionerName: { contains: search, mode: 'insensitive' } },
          { district: { contains: search, mode: 'insensitive' } },
          { sirOfficerName: { contains: search, mode: 'insensitive' } },
          { officerRank: { contains: search, mode: 'insensitive' } },
          { respondents: { some: { name: { contains: search, mode: 'insensitive' } } } }
        ]
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    let orderBy = { createdAt: 'desc' };
    if (sortBy === 'petitionNo') orderBy = { petitionNo: sortOrder };
    else if (sortBy === 'peNo') orderBy = { peNo: sortOrder };
    else if (sortBy === 'district') orderBy = { district: sortOrder };
    else if (sortBy === 'peRegDate') orderBy = { peRegDate: sortOrder };
    else if (sortBy === 'proposalSentDate') orderBy = { proposalSentDate: sortOrder };
    else if (sortBy === 'createdAt') orderBy = { createdAt: sortOrder };

    // Try cache only for global user with no filters
    const isUnfiltered = isGlobalUser && !search && !districtFilter && !statusFilter &&
      !proposalStatusFilter && !permissionStatusFilter && !typeFilter && !dateFrom && !dateTo &&
      !officerFilter && !departmentFilter && !subDepartmentFilter && sortBy === 'createdAt' && sortOrder === 'desc' && page === 1 && !isAll;

    const cacheKey = `petitions:${isGlobalUser ? 'all' : effectiveDistrict}:p${page}:ps${pageSize}`;
    if (isUnfiltered) {
      const cached = await redisClient.get(cacheKey);
      if (cached) return res.json(JSON.parse(cached));
    }

    const baseWhere = effectiveDistrict ? { district: { equals: effectiveDistrict, mode: 'insensitive' } } : {};

    const [petitions, total, peGroups] = await Promise.all([
      prisma.petition.findMany({
        where,
        include: getListIncludeOpts(),
        orderBy,
        ...(isAll ? {} : {
          skip: (page - 1) * pageSize,
          take: pageSize
        })
      }),
      prisma.petition.count({ where }),
      prisma.petition.groupBy({
        by: ['peStatus'],
        where: baseWhere,
        _count: { _all: true }
      })
    ]);

    let pePendingCount = 0;
    let firCount = 0;
    let deCount = 0;
    let closeCount = 0;

    peGroups.forEach(g => {
      const status = (g.peStatus || '').toLowerCase();
      const count = g._count._all || 0;
      if (status.includes('pending')) pePendingCount += count;
      if (status.includes('fir')) firCount += count;
      if (status.includes('de')) deCount += count;
      if (status.includes('close')) closeCount += count;
    });

    const result = {
      data: petitions,
      total,
      page: isAll ? 1 : page,
      pageSize: isAll ? total : pageSize,
      totalPages: isAll ? 1 : Math.ceil(total / (pageSize || 25)),
      counts: {
        total,
        pePending: pePendingCount,
        fir: firCount,
        de: deCount,
        close: closeCount
      }
    };

    if (isUnfiltered) {
      await redisClient.setEx(cacheKey, 30, JSON.stringify(result));
    }

    res.json(result);
  } catch (error) {
    console.error('Fetch petitions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Distinct officers for filter autocomplete & select (cached for 2 minutes)
// Distinct respondent departments with their sub-departments (for the register filters)
router.get('/meta/departments', async (req, res) => {
  try {
    const cached = await redisClient.get('meta:departments');
    if (cached) return res.json(JSON.parse(cached));
    const rows = await prisma.respondent.groupBy({
      by: ['department', 'subDepartment'],
      where: { department: { not: '' } },
      _count: { _all: true }
    });
    const map = new Map();
    rows.forEach((r) => {
      const name = (r.department || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { name, count: 0, subs: new Map() });
      const d = map.get(key);
      d.count += r._count._all;
      const sub = (r.subDepartment || '').trim();
      if (sub) d.subs.set(sub.toLowerCase(), { name: sub, count: (d.subs.get(sub.toLowerCase())?.count || 0) + r._count._all });
    });
    const result = [...map.values()]
      .map((d) => ({
        name: d.name,
        count: d.count,
        subDepartments: [...d.subs.values()].sort((a, b) => a.name.localeCompare(b.name))
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    await redisClient.setEx('meta:departments', 300, JSON.stringify(result));
    res.json(result);
  } catch (error) {
    console.error('Departments meta error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/meta/officers', async (req, res) => {
  try {
    const cached = await redisClient.get('meta:officers');
    if (cached) return res.json(JSON.parse(cached));
    const [sirOfficers, respondents, registeredOfficers] = await Promise.all([
      prisma.petition.findMany({
        where: { sirOfficerName: { not: null } },
        select: { sirOfficerName: true, officerRank: true },
        distinct: ['sirOfficerName']
      }),
      prisma.respondent.findMany({
        where: { name: { not: '' } },
        select: { name: true, designation: true, department: true },
        distinct: ['name']
      }),
      prisma.officer.findMany({
        where: { isActive: true, isStaff: false },
        select: { name: true, designation: true },
        orderBy: { name: 'asc' }
      })
    ]);

    const officersMap = new Map();

    // 1. Registered Police / Investigating Officers
    registeredOfficers.forEach(o => {
      const name = (o.name || '').trim();
      if (name && !officersMap.has(name.toLowerCase())) {
        officersMap.set(name.toLowerCase(), {
          name,
          role: 'Investigating Officer / Police',
          designation: o.designation || 'Officer'
        });
      }
    });

    // 2. SIR Officers from petitions
    sirOfficers.forEach(p => {
      const name = (p.sirOfficerName || '').trim();
      if (name && !officersMap.has(name.toLowerCase())) {
        officersMap.set(name.toLowerCase(), {
          name,
          role: 'SIR Investigating Officer',
          designation: p.officerRank || 'SIR Officer'
        });
      }
    });

    // 3. Respondents / Accused Officers
    respondents.forEach(r => {
      const name = (r.name || '').trim();
      if (name && !officersMap.has(name.toLowerCase())) {
        officersMap.set(name.toLowerCase(), {
          name,
          role: 'Accused / Respondent Officer',
          designation: r.designation || r.department || 'Respondent'
        });
      }
    });

    const officers = Array.from(officersMap.values()).sort((a, b) => a.name.localeCompare(b.name));
    await redisClient.setEx('meta:officers', 120, JSON.stringify(officers));
    res.json(officers);
  } catch (err) {
    console.error('Fetch officers meta error:', err);
    res.status(500).json({ error: 'Failed to fetch officers metadata' });
  }
});

// Create a new petition
router.post('/', async (req, res) => {
  try {
    const data = req.body;
    const respondentsData = data.respondents || [];
    const isAdminFullCreate = data.adminFullCreate === true && req.user.role === 'admin';

    // --- Determine status for admin full-create based on filled data ---
    const isReturned = (data.proposalStatus || '').trim().toLowerCase().includes('returned');
    let status = isReturned ? '17A_RETURNED' : 'SUBMITTED_TO_SUPERVISOR';
    if (isAdminFullCreate) {
      if (isReturned) {
        status = '17A_RETURNED';
      } else {
        const hasPE = !!(data.peNo || data.peStatus || data.peRegDate);
        const allHaveCA = respondentsData.length > 0 &&
          respondentsData.every(r => r.caDesignation && r.caDepartment && r.caSubDepartment && r.caPlace);
        const allPermsResolved = respondentsData.length > 0 &&
          respondentsData.every(r => r.permissionStatus && r.permissionStatus !== 'Pending');
        const somePerms = respondentsData.some(r => r.permissionStatus && r.permissionStatus !== '');
        const hasProposalAccepted = data.proposalStatus === 'Accept';

        if (hasPE)                          status = 'PRELIMINARY_ENQUIRY_SUBMITTED';
        else if (allHaveCA && allPermsResolved) status = '17A_PERMISSION_COMPLETED';
        else if (allHaveCA && somePerms)    status = '17A_PERMISSION_PENDING';
        else if (allHaveCA)                 status = 'CA_SUBMITTED';
        else if (hasProposalAccepted)       status = '17A_ACCEPTED';
        // else stays 'SUBMITTED_TO_SUPERVISOR'
      }
    }

    const isGlobalUser = req.user.role === 'admin' || req.user.isHeadOffice === true;
    const userDistrictName = req.user.districtName;

    // District users can ONLY create petitions for their assigned district
    let targetDistrict = data.district;
    if (!isGlobalUser) {
      if (!userDistrictName) {
        return res.status(403).json({ error: 'Access denied: User is not assigned to any district' });
      }
      targetDistrict = userDistrictName;
    }

    const newPetition = await prisma.petition.create({
      data: {
        district: targetDistrict,
        petitionNo: data.petitionNo,
        petitionerName: data.petitionerName,
        petitionerAddress: data.petitionerAddress || null,
        type: data.type || 'Complaint',
        sirOfficerName: data.sirOfficerName || null,
        officerRank: data.officerRank || null,
        status,
        createdById: req.user.userId,
        updatedById: req.user.userId,

        // Admin full-create: save proposal + PE fields directly
        ...(isAdminFullCreate ? {
          proposalStatus: data.proposalStatus || null,
          proposalSentDate: isReturned ? null : (data.proposalSentDate ? new Date(data.proposalSentDate) : null),
          peNo: isReturned ? null : (data.peNo || null),
          peStatus: isReturned ? null : (data.peStatus || null),
          peRegDate: isReturned ? null : (data.peRegDate ? new Date(data.peRegDate) : null),
          peReportSentDate: isReturned ? null : (data.peReportSentDate ? new Date(data.peReportSentDate) : null),
          sirEo: isReturned ? null : (data.sirEo || null),
          sirEoDesignation: isReturned ? null : (data.sirEoDesignation || null),
        } : {}),

        ...((isAdminFullCreate && (data.returnRemarks || data.remarks)?.trim()) ? {
          remarks: {
            create: {
              date: new Date(),
              text: (data.returnRemarks || data.remarks).trim()
            }
          }
        } : {}),

        respondents: {
          create: respondentsData.map(r => ({
            name: r.name,
            designation: r.designation,
            office: r.office,
            department: r.department,
            subDepartment: r.subDepartment,
            // Admin full-create: include CA and permission fields per respondent (unless returned)
            ...(isAdminFullCreate && !isReturned ? {
              caDesignation: r.caDesignation || null,
              caDepartment: r.caDepartment || null,
              caSubDepartment: r.caSubDepartment || null,
              caPlace: r.caPlace || null,
              permissionStatus: r.permissionStatus || null,
              permissionSentDate: r.permissionSentDate ? new Date(r.permissionSentDate) : null,
              permissionReceivedFromCA: r.permissionReceivedFromCA ? new Date(r.permissionReceivedFromCA) : null,
              caSentToUnit: r.caSentToUnit ? new Date(r.caSentToUnit) : null,
            } : {})
          }))
        },
        history: {
          create: {
            fromStatus: 'DRAFT',
            toStatus: status,
            action: isAdminFullCreate ? (isReturned ? 'RETURN_17A' : 'ADMIN_CREATE_FULL') : 'CREATE_SUBMIT',
            actionById: req.user.userId,
            remarks: (data.returnRemarks || data.remarks)?.trim() || (
              isAdminFullCreate
                ? (isReturned ? 'Proposal created and returned with remarks by admin' : 'Petition created by admin with full details')
                : 'Petition initially submitted to supervisor'
            )
          }
        }
      },
      include: getDetailIncludeOpts()
    });

    await invalidateCaches();

    res.status(201).json(newPetition);
  } catch (error) {
    console.error('Create petition error:', error);
    res.status(500).json({ error: 'Failed to create petition' });
  }
});

// Get a single petition
router.get('/:id', async (req, res) => {
  try {
    const petition = await prisma.petition.findUnique({
      where: { id: req.params.id },
      include: getDetailIncludeOpts()
    });

    if (!petition) return res.status(404).json({ error: 'Petition not found' });

    const isGlobalUser = req.user.role === 'admin' || req.user.isHeadOffice === true;
    if (!isGlobalUser && req.user.districtName) {
      if (petition.district?.toLowerCase() !== req.user.districtName.toLowerCase()) {
        return res.status(403).json({ error: 'Access denied: This petition belongs to another district' });
      }
    }

    res.json(petition);
  } catch (error) {
    console.error('Fetch petition error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// State Transition Action Endpoint
router.post('/:id/action', async (req, res) => {
  try {
    const { id } = req.params;
    const { action, payload, remarks } = req.body;
    
    const petition = await prisma.petition.findUnique({ 
      where: { id },
      include: getDetailIncludeOpts()
    });
    
    if (!petition) return res.status(404).json({ error: 'Petition not found' });

    const isGlobalUser = req.user.role === 'admin' || req.user.isHeadOffice === true;
    if (!isGlobalUser && req.user.districtName) {
      if (petition.district?.toLowerCase() !== req.user.districtName.toLowerCase()) {
        return res.status(403).json({ error: 'Access denied: You cannot take action on petitions from another district' });
      }
    }

    const isCreator = petition.createdById === req.user.userId;
    const isSupervisor = petition.createdBy?.supervisorUserId === req.user.userId;
    const isAdmin = req.user.role === 'admin';

    let nextStatus = petition.status;
    let updateData = { updatedById: req.user.userId };

    // Transaction array for executing updates
    let txOperations = [];

    if (action === 'RETURN_17A') {
      if (!isSupervisor && !isAdmin) return res.status(403).json({ error: 'Only supervisor can return' });
      if (petition.status !== 'SUBMITTED_TO_SUPERVISOR') return res.status(400).json({ error: 'Invalid state for RETURN_17A' });
      if (!remarks) return res.status(400).json({ error: 'Remarks are required to return' });

      nextStatus = '17A_RETURNED';
      updateData.proposalStatus = 'Returned with remarks';
      
      txOperations.push(prisma.petition.update({
        where: { id },
        data: { ...updateData, status: nextStatus }
      }));

    } else if (action === 'RESUBMIT') {
      if (!isCreator && !isAdmin) return res.status(403).json({ error: 'Only creator can resubmit' });
      if (petition.status !== '17A_RETURNED') return res.status(400).json({ error: 'Invalid state for RESUBMIT' });
      
      nextStatus = 'SUBMITTED_TO_SUPERVISOR';
      const respondentsData = payload.respondents || [];
      
      txOperations.push(prisma.respondent.deleteMany({ where: { petitionId: id } }));
      txOperations.push(prisma.petition.update({
        where: { id },
        data: {
          district: payload.district,
          petitionNo: payload.petitionNo,
          petitionerName: payload.petitionerName,
          petitionerAddress: payload.petitionerAddress || null,
          sirOfficerName: payload.sirOfficerName || null,
          officerRank: payload.officerRank || null,
          status: nextStatus,
          updatedById: req.user.userId,
          proposalStatus: null, // clear previous return status
          respondents: {
            create: respondentsData.map(r => ({
              name: r.name,
              designation: r.designation,
              office: r.office,
              department: r.department,
              subDepartment: r.subDepartment
            }))
          }
        }
      }));

    } else if (action === 'ACCEPT_17A') {
      if (!isSupervisor && !isAdmin) return res.status(403).json({ error: 'Only supervisor can accept 17-A' });
      if (petition.status !== 'SUBMITTED_TO_SUPERVISOR') return res.status(400).json({ error: 'Invalid state for ACCEPT_17A' });

      nextStatus = '17A_ACCEPTED';
      txOperations.push(prisma.petition.update({
        where: { id },
        data: {
          proposalStatus: 'Accept',
          proposalSentDate: payload.proposalSentDate ? new Date(payload.proposalSentDate) : new Date(),
          status: nextStatus,
          updatedById: req.user.userId
        }
      }));

    } else if (action === 'SUBMIT_CA') {
      if (!isSupervisor && !isAdmin) return res.status(403).json({ error: 'Only supervisor can submit CA' });
      if (petition.status !== '17A_ACCEPTED') return res.status(400).json({ error: 'Invalid state for SUBMIT_CA' });

      const respondentsData = payload.respondents || [];
      if (respondentsData.length !== petition.respondents.length) {
        return res.status(400).json({ error: 'Mismatch in respondents count' });
      }

      // Check required fields
      for (const r of respondentsData) {
        if (!r.caDesignation || !r.caDepartment || !r.caSubDepartment || !r.caPlace) {
          return res.status(400).json({ error: 'All CA fields must be filled for all respondents' });
        }
      }

      nextStatus = 'CA_SUBMITTED';

      // Update each respondent
      for (const r of respondentsData) {
        if (r.id) {
          txOperations.push(prisma.respondent.update({
            where: { id: r.id },
            data: { caDesignation: r.caDesignation, caDepartment: r.caDepartment, caSubDepartment: r.caSubDepartment, caPlace: r.caPlace }
          }));
        }
      }
      txOperations.push(prisma.petition.update({
        where: { id },
        data: { status: nextStatus, updatedById: req.user.userId }
      }));

    } else if (action === 'SUBMIT_PERMISSION') {
      if (!isSupervisor && !isAdmin) return res.status(403).json({ error: 'Only supervisor can submit permissions' });
      if (petition.status !== 'CA_SUBMITTED' && petition.status !== '17A_PERMISSION_PENDING') {
        return res.status(400).json({ error: 'Invalid state for SUBMIT_PERMISSION' });
      }

      const respondentsData = payload.respondents || [];
      let allResolved = true;

      for (const r of respondentsData) {
        if (!r.permissionStatus || r.permissionStatus === 'Pending') {
          allResolved = false;
        }
        if (r.id) {
          txOperations.push(prisma.respondent.update({
            where: { id: r.id },
            data: { 
              permissionStatus: r.permissionStatus,
              permissionSentDate: r.permissionSentDate ? new Date(r.permissionSentDate) : null,
              permissionReceivedFromCA: r.permissionReceivedFromCA ? new Date(r.permissionReceivedFromCA) : null,
              caSentToUnit: r.caSentToUnit ? new Date(r.caSentToUnit) : null
            }
          }));
        }
      }

      nextStatus = allResolved ? '17A_PERMISSION_COMPLETED' : '17A_PERMISSION_PENDING';
      
      txOperations.push(prisma.petition.update({
        where: { id },
        data: { status: nextStatus, updatedById: req.user.userId }
      }));

    } else if (action === 'SUBMIT_PE') {
      if (!isCreator && !isAdmin) return res.status(403).json({ error: 'Only creator can submit PE' });
      if (petition.status !== '17A_PERMISSION_COMPLETED') return res.status(400).json({ error: 'Invalid state for SUBMIT_PE' });

      nextStatus = 'PRELIMINARY_ENQUIRY_SUBMITTED';
      txOperations.push(prisma.petition.update({
        where: { id },
        data: {
          peNo: payload.peNo,
          peStatus: payload.peStatus,
          peRegDate: payload.peRegDate ? new Date(payload.peRegDate) : null,
          peReportSentDate: payload.peReportSentDate ? new Date(payload.peReportSentDate) : null,
          sirEo: payload.sirEo,
          sirEoDesignation: payload.sirEoDesignation || null,
          status: nextStatus,
          updatedById: req.user.userId
        }
      }));

    } else {
      return res.status(400).json({ error: 'Invalid action' });
    }

    // Add History record
    txOperations.push(prisma.petitionHistory.create({
      data: {
        petitionId: id,
        fromStatus: petition.status,
        toStatus: nextStatus,
        action: action,
        actionById: req.user.userId,
        remarks: remarks || null
      }
    }));

    await prisma.$transaction(txOperations);

    const updatedPetition = await prisma.petition.findUnique({
      where: { id },
      include: getDetailIncludeOpts()
    });

    await invalidateCaches();

    res.json(updatedPetition);
  } catch (error) {
    console.error('Petition action error:', error);
    res.status(500).json({ error: 'Failed to process action' });
  }
});

// Admin full edit of an existing petition — update all fields across all sections
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only admins can perform full edit' });
    }

    const petition = await prisma.petition.findUnique({
      where: { id },
      include: { respondents: true }
    });
    if (!petition) {
      return res.status(404).json({ error: 'Petition not found' });
    }

    const data = req.body;
    const respondentsData = data.respondents || [];

    if (!data.district || !data.petitionNo || !data.petitionerName) {
      return res.status(400).json({ error: 'District, Petition No, and Petitioner Name are required' });
    }
    if (respondentsData.length === 0) {
      return res.status(400).json({ error: 'At least one respondent is required' });
    }

    // Check if petitionNo is duplicate with another petition
    if (data.petitionNo !== petition.petitionNo) {
      const duplicate = await prisma.petition.findUnique({
        where: { petitionNo: data.petitionNo }
      });
      if (duplicate && duplicate.id !== id) {
        return res.status(400).json({ error: `Petition No "${data.petitionNo}" already exists` });
      }
    }

    const isReturned = (data.proposalStatus || '').trim().toLowerCase().includes('returned');
    let nextStatus = data.status || petition.status;
    if (isReturned) {
      nextStatus = '17A_RETURNED';
    } else if (data.proposalStatus === 'Accept' && (petition.status === '17A_RETURNED' || petition.status === 'DRAFT' || petition.status === 'SUBMITTED_TO_SUPERVISOR')) {
      nextStatus = '17A_ACCEPTED';
    }

    const remarkText = (data.returnRemarks || data.remarks)?.trim();

    await prisma.$transaction(async (tx) => {
      // 1. Delete respondents that are no longer in submitted list
      const submittedIds = respondentsData.filter(r => r.id).map(r => r.id);
      await tx.respondent.deleteMany({
        where: {
          petitionId: id,
          id: { notIn: submittedIds }
        }
      });

      // 2. Update or create respondents
      for (const r of respondentsData) {
        const respondentPayload = {
          name: r.name,
          designation: r.designation || null,
          office: r.office || null,
          department: r.department || null,
          subDepartment: r.subDepartment || null,
          caDesignation: isReturned ? null : (r.caDesignation || null),
          caDepartment: isReturned ? null : (r.caDepartment || null),
          caSubDepartment: isReturned ? null : (r.caSubDepartment || null),
          caPlace: isReturned ? null : (r.caPlace || null),
          permissionStatus: isReturned ? null : (r.permissionStatus || null),
          permissionSentDate: isReturned ? null : (r.permissionSentDate ? new Date(r.permissionSentDate) : null),
          permissionReceivedFromCA: isReturned ? null : (r.permissionReceivedFromCA ? new Date(r.permissionReceivedFromCA) : null),
          caSentToUnit: isReturned ? null : (r.caSentToUnit ? new Date(r.caSentToUnit) : null)
        };

        if (r.id && petition.respondents.some(pr => pr.id === r.id)) {
          await tx.respondent.update({
            where: { id: r.id },
            data: respondentPayload
          });
        } else {
          await tx.respondent.create({
            data: {
              ...respondentPayload,
              petitionId: id
            }
          });
        }
      }

      // 3. Update the petition record
      await tx.petition.update({
        where: { id },
        data: {
          district: data.district,
          petitionNo: data.petitionNo,
          petitionerName: data.petitionerName,
          petitionerAddress: data.petitionerAddress || null,
          type: data.type !== undefined ? data.type : undefined,
          sirOfficerName: data.sirOfficerName || null,
          officerRank: data.officerRank || null,
          proposalStatus: data.proposalStatus || null,
          proposalSentDate: isReturned ? null : (data.proposalSentDate ? new Date(data.proposalSentDate) : null),
          peNo: isReturned ? null : (data.peNo || null),
          peStatus: isReturned ? null : (data.peStatus || null),
          peRegDate: isReturned ? null : (data.peRegDate ? new Date(data.peRegDate) : null),
          peReportSentDate: isReturned ? null : (data.peReportSentDate ? new Date(data.peReportSentDate) : null),
          sirEo: isReturned ? null : (data.sirEo || null),
          sirEoDesignation: isReturned ? null : (data.sirEoDesignation || null),
          status: nextStatus,
          updatedById: req.user.userId
        }
      });

      // 4. Record Remark if provided
      if (remarkText) {
        await tx.remark.create({
          data: {
            date: new Date(),
            text: remarkText,
            petitionId: id
          }
        });
      }

      // 5. Record History
      await tx.petitionHistory.create({
        data: {
          petitionId: id,
          fromStatus: petition.status,
          toStatus: nextStatus,
          action: isReturned ? 'RETURN_17A' : 'ADMIN_UPDATE',
          actionById: req.user.userId,
          remarks: remarkText || (isReturned ? 'Proposal returned with remarks by administrator' : 'Petition updated by administrator')
        }
      });
    });

    await invalidateCaches();

    const updated = await prisma.petition.findUnique({
      where: { id },
      include: getDetailIncludeOpts()
    });

    res.json(updated);
  } catch (error) {
    console.error('Admin edit petition error:', error);
    res.status(500).json({ error: error.message || 'Failed to update petition' });
  }
});

// Delete a petition
router.delete('/:id', async (req, res) => {
  try {
    const existingPetition = await prisma.petition.findUnique({ where: { id: req.params.id } });
    if (!existingPetition) {
      return res.status(404).json({ error: 'Petition not found' });
    }
    if (req.user.role !== 'admin' && existingPetition.createdById !== req.user.userId) {
      return res.status(403).json({ error: 'You can only delete petitions you created' });
    }

    await prisma.petition.delete({ where: { id: req.params.id } });

    await invalidateCaches();

    res.status(204).send();
  } catch (error) {
    console.error('Delete petition error:', error);
    res.status(500).json({ error: 'Failed to delete petition' });
  }
});

// Get stats for the dashboard
router.get('/stats', async (req, res) => {
  try {
    let allowedCreatorIds = null;
    if (req.user.role !== 'admin') {
      const supervisees = await prisma.user.findMany({
        where: { supervisorUserId: req.user.userId },
        select: { id: true }
      });
      allowedCreatorIds = [req.user.userId, ...supervisees.map(s => s.id)];
    }

    if (req.user.role === 'admin') {
      const cachedStats = await redisClient.get('petitions:stats');
      if (cachedStats) return res.json(JSON.parse(cachedStats));
    }

    const where = allowedCreatorIds ? { createdById: { in: allowedCreatorIds } } : {};

    const totalPetitions = await prisma.petition.count({ where });
    const acceptedProposals = await prisma.petition.count({
      where: { ...where, proposalStatus: 'Accept' }
    });
    
    const permissionsObtained = await prisma.respondent.count({
      where: { 
        permissionStatus: 'Obtain',
        ...(allowedCreatorIds ? { petition: { createdById: { in: allowedCreatorIds } } } : {})
      }
    });
    
    const firRegistered = await prisma.petition.count({
      where: { ...where, peStatus: 'Register FIR' }
    });

    const stats = { totalPetitions, acceptedProposals, permissionsObtained, firRegistered };

    if (req.user.role === 'admin') {
      await redisClient.setEx('petitions:stats', 60, JSON.stringify(stats));
    }

    res.json(stats);
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

module.exports = router;
