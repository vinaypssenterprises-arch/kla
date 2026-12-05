const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const prisma = require('../prismaClient');
const { modulesForRole, getUserAccess } = require('../modulePermissions');

// Login endpoint
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        district: true,
        designation: { include: { district: true } },
        extraDistricts: { include: { district: true }, orderBy: { createdAt: 'asc' } }
      }
    });

    if (!user || !user.isActive || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const effectiveDistrictId = user.districtId || user.designation?.districtId || null;
    const effectiveDistrictName = user.district?.name || user.designation?.district?.name || null;
    const isHeadOffice = user.isHeadOffice === true;
    // Main district first, then any additional districts this user handles
    const districtIds = [effectiveDistrictId, ...user.extraDistricts.map(x => x.districtId)]
      .filter((id, i, all) => id && all.indexOf(id) === i);
    const districtNames = [effectiveDistrictName, ...user.extraDistricts.map(x => x.district?.name)]
      .filter((n, i, all) => n && all.indexOf(n) === i);

    const token = jwt.sign(
      { 
        userId: user.id, 
        email: user.email, 
        role: user.role,
        districtId: effectiveDistrictId,
        isHeadOffice,
        districtName: effectiveDistrictName,
        districtIds,
        districtNames
      },
      process.env.JWT_SECRET || 'supersecret17a',
      { expiresIn: '12h' }
    );

    res.json({ 
      token, 
      email: user.email, 
      role: user.role, 
      fullName: user.fullName, 
      userId: user.id,
      districtId: effectiveDistrictId,
      isHeadOffice,
      districtName: effectiveDistrictName,
      districtIds,
      districtNames,
      modules: modulesForRole(user.role, user.modules)
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Middleware to protect routes
const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'supersecret17a');
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid token' });
  }
};

// Middleware to restrict routes to admins only (must run after authMiddleware)
const adminMiddleware = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

// Current account state for the signed-in user — the UI refreshes module access from here so an
// admin's permission change shows up without signing out. 401 makes the client end a session
// whose account was deactivated or removed.
router.get('/me', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: { id: true, email: true, fullName: true, role: true, isActive: true, modules: true }
    });
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Your account is no longer active. Please sign in again.' });
    }
    // Districts as they are now (an admin may have added or removed one since sign-in)
    const access = await getUserAccess(user.id);
    res.json({
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      modules: modulesForRole(user.role, user.modules),
      isHeadOffice: access?.isHeadOffice === true,
      districtIds: access?.districtIds || [],
      districtNames: access?.districtNames || []
    });
  } catch (error) {
    console.error('Fetch current user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Self-service password change — any authenticated user may change their own password
router.post('/change-password', authMiddleware, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new password are required' });
    }
    if (newPassword.length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters' });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.userId } });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({ where: { id: user.id }, data: { password: hashedPassword } });

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = {
  authRouter: router,
  authMiddleware,
  adminMiddleware
};
