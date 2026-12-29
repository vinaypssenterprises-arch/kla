const express = require('express');
const router = express.Router();
const prisma = require('../prismaClient');
const redisClient = require('../redisClient');
const { authMiddleware, adminMiddleware } = require('./auth');

const CATEGORIES = [
  'taluk',
  'policeStation',
  'department',
  'subDepartment',
  'peStatus',
  'proposalStatus',
  'spp',
  'highCourtSpp',
  'stayType',
  'workingDesignation',
  'workingDistrict',
  'act',
  'actSection',
  'courtName',
  'staffDesignation',
  // General Petition form
  'allegation'
];

// Staff records store their designation by name, and Staff Strength counts them by it
const STAFF_DESIGNATION = 'staffDesignation';
const clearStaffCaches = async () => {
  try { await redisClient.delPattern('officers:'); } catch (e) { /* ignore */ }
};

router.use(authMiddleware);

const checkCategory = (req, res, next) => {
  if (!CATEGORIES.includes(req.params.category)) {
    return res.status(404).json({ error: `Unknown master category. Expected one of: ${CATEGORIES.join(', ')}` });
  }
  next();
};

// List items for a category (cached for fast response)
router.get('/:category', checkCategory, async (req, res) => {
  try {
    const cacheKey = `master-items:${req.params.category}`;
    const cached = await redisClient.get(cacheKey);
    if (cached) return res.json(JSON.parse(cached));

    const items = await prisma.masterItem.findMany({
      where: { category: req.params.category },
      orderBy: { name: 'asc' }
    });

    await redisClient.setEx(cacheKey, 300, JSON.stringify(items));
    res.json(items);
  } catch (error) {
    console.error('Fetch master items error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create an item (admin only)
router.post('/:category', checkCategory, adminMiddleware, async (req, res) => {
  try {
    const { name, parentId } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const existing = await prisma.masterItem.findFirst({
      where: {
        category: req.params.category,
        name: { equals: name.trim(), mode: 'insensitive' },
        ...(parentId !== undefined ? { parentId: parentId || null } : {})
      }
    });
    if (existing) return res.status(409).json({ error: 'This entry already exists' });

    const item = await prisma.masterItem.create({
      data: { category: req.params.category, name: name.trim(), parentId: parentId || null }
    });

    if (req.params.category === STAFF_DESIGNATION) await clearStaffCaches();
    await redisClient.del(`master-items:${req.params.category}`);
    res.status(201).json(item);
  } catch (error) {
    console.error('Create master item error:', error);
    res.status(500).json({ error: 'Failed to create item' });
  }
});

// Update an item (admin only)
router.put('/:category/:id', checkCategory, adminMiddleware, async (req, res) => {
  try {
    const { name, isActive, parentId } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const data = { name: name.trim(), isActive: isActive !== false, parentId: parentId !== undefined ? parentId : undefined };
    let item;
    if (req.params.category === STAFF_DESIGNATION) {
      // A renamed staff designation carries its staff along with it
      item = await prisma.$transaction(async (tx) => {
        const before = await tx.masterItem.findUnique({ where: { id: req.params.id } });
        const updated = await tx.masterItem.update({ where: { id: req.params.id }, data });
        if (before && before.name !== updated.name) {
          await tx.officer.updateMany({ where: { isStaff: true, designation: before.name }, data: { designation: updated.name } });
        }
        return updated;
      });
      await clearStaffCaches();
    } else {
      item = await prisma.masterItem.update({ where: { id: req.params.id }, data });
    }

    await redisClient.del(`master-items:${req.params.category}`);
    res.json(item);
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Item not found' });
    if (error.code === 'P2002') return res.status(409).json({ error: 'This entry already exists' });
    console.error('Update master item error:', error);
    res.status(500).json({ error: 'Failed to update item' });
  }
});

// Delete an item (admin only)
router.delete('/:category/:id', checkCategory, adminMiddleware, async (req, res) => {
  try {
    if (req.params.category === STAFF_DESIGNATION) {
      const item = await prisma.masterItem.findUnique({ where: { id: req.params.id } });
      if (!item) return res.status(404).json({ error: 'Item not found' });
      const inUse = await prisma.officer.count({ where: { isStaff: true, isActive: true, designation: item.name } });
      if (inUse > 0) {
        return res.status(409).json({
          error: `${inUse} staff member${inUse === 1 ? ' has' : 's have'} the designation "${item.name}". Change their designation first, or mark this entry inactive instead of deleting it.`
        });
      }
      await prisma.$transaction([
        prisma.staffSanction.deleteMany({ where: { designationId: item.id } }),
        prisma.masterItem.delete({ where: { id: item.id } })
      ]);
      await clearStaffCaches();
    } else {
      await prisma.masterItem.delete({ where: { id: req.params.id } });
    }
    await redisClient.del(`master-items:${req.params.category}`);
    res.status(204).send();
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Item not found' });
    console.error('Delete master item error:', error);
    res.status(500).json({ error: 'Failed to delete item' });
  }
});

module.exports = router;
