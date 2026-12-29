const prisma = require('./prismaClient');
const redisClient = require('./redisClient');

// The workspaces of the portal. Admins always get all of them; every other user
// gets the modules an admin enabled on their account (User.modules).
const MODULE_KEYS = ['generalPetitions', 'petitions', 'officers', 'courtCases'];
const MODULE_LABELS = { generalPetitions: 'General Petition', petitions: '17A SIR', officers: 'Officers', courtCases: 'Case Details' };
// Keep in sync with the User.modules default in prisma/schema.prisma
const DEFAULT_USER_MODULES = ['petitions', 'officers'];

const ACCESS_CACHE_TTL_SECONDS = 60;
// v2: the cached value also carries the user's districts
const accessCacheKey = (userId) => `user-access:v2:${userId}`;

const sanitizeModules = (modules) =>
  MODULE_KEYS.filter(key => Array.isArray(modules) && modules.includes(key));

const modulesForRole = (role, modules) => (role === 'admin' ? [...MODULE_KEYS] : sanitizeModules(modules));

// Current role / active flag / modules / districts straight from the database (briefly cached),
// so an admin's change applies within a minute instead of waiting for the user's 12h token to expire.
// districtIds / districtNames: the main district first, then the additional ones (see districtScope.js).
async function getUserAccess(userId) {
  const cached = await redisClient.get(accessCacheKey(userId));
  if (cached) return JSON.parse(cached);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true, isActive: true, modules: true, isHeadOffice: true,
      district: { select: { id: true, name: true } },
      designation: { select: { district: { select: { id: true, name: true } } } },
      extraDistricts: { select: { district: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' } }
    }
  });
  let access = null;
  if (user) {
    const main = user.district || user.designation?.district || null;
    const districts = [main, ...user.extraDistricts.map(x => x.district)]
      .filter((d, i, all) => d && all.findIndex(o => o?.id === d.id) === i);
    access = {
      role: user.role,
      isActive: user.isActive,
      modules: modulesForRole(user.role, user.modules),
      isHeadOffice: user.isHeadOffice === true,
      districtIds: districts.map(d => d.id),
      districtNames: districts.map(d => d.name)
    };
  }

  await redisClient.setEx(accessCacheKey(userId), ACCESS_CACHE_TTL_SECONDS, JSON.stringify(access));
  return access;
}

async function invalidateUserAccess(userId) {
  try {
    if (userId) await redisClient.del(accessCacheKey(userId));
    else await redisClient.delPattern('user-access:');
  } catch (e) {
    // ignore
  }
}

// Express middleware (after authMiddleware): the user needs at least one of `keys`.
const requireModule = (...keys) => async (req, res, next) => {
  try {
    const access = await getUserAccess(req.user.userId);
    if (!access || !access.isActive) {
      return res.status(403).json({ error: 'Your account is inactive. Please contact the administrator.', code: 'ACCOUNT_INACTIVE' });
    }
    if (access.role === 'admin' || keys.some(k => access.modules.includes(k))) {
      req.userModules = access.modules;
      // District scope as it is now, not as it was when the token was issued
      req.user.isHeadOffice = access.isHeadOffice;
      req.user.districtIds = access.districtIds;
      req.user.districtNames = access.districtNames;
      req.user.districtId = access.districtIds[0] || null;
      req.user.districtName = access.districtNames[0] || null;
      return next();
    }
    return res.status(403).json({
      error: `You do not have access to the ${MODULE_LABELS[keys[0]]} module. Please contact the administrator.`,
      code: 'MODULE_FORBIDDEN',
      module: keys[0]
    });
  } catch (error) {
    console.error('Module permission check failed:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = {
  MODULE_KEYS,
  MODULE_LABELS,
  DEFAULT_USER_MODULES,
  sanitizeModules,
  modulesForRole,
  getUserAccess,
  invalidateUserAccess,
  requireModule
};
