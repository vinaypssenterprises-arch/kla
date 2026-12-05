/* Which districts a signed-in user may see and change.
 *
 * Admins and Head Office users see every district. Everyone else works in their main district
 * (from their account or designation) plus any additional districts the administrator assigned —
 * e.g. the Mysuru SP who also looks after Chamarajanagar and Kodagu. requireModule() fills
 * req.user.districtIds / districtNames from the database, so a change applies without signing in
 * again; the fallbacks below cover a request that did not pass through it. */

const NO_DISTRICT = 'Access denied: User is not assigned to any district or Head Office';
const OTHER_DISTRICT = 'Access denied: That district is not assigned to you';

const isGlobalUser = (user) => !!user && (user.role === 'admin' || user.isHeadOffice === true);

const userDistrictIds = (user) =>
  Array.isArray(user?.districtIds) ? user.districtIds : (user?.districtId ? [user.districtId] : []);

const userDistrictNames = (user) =>
  Array.isArray(user?.districtNames) ? user.districtNames : (user?.districtName ? [user.districtName] : []);

const sameName = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

const canAccessDistrictId = (user, districtId) => isGlobalUser(user) || userDistrictIds(user).includes(districtId);

const canAccessDistrictName = (user, name) =>
  isGlobalUser(user) || userDistrictNames(user).some(n => sameName(n, name));

/* District ids a list or count should cover, given an optional ?districtId= filter.
 *   { ids: null }        → every district (global user, no filter)
 *   { ids: [...] }       → just these
 *   { status, error }    → refuse the request */
const resolveDistrictIds = (user, requestedId) => {
  if (isGlobalUser(user)) return { ids: requestedId ? [requestedId] : null };
  const mine = userDistrictIds(user);
  if (mine.length === 0) return { status: 403, error: NO_DISTRICT };
  if (requestedId) return mine.includes(requestedId) ? { ids: [requestedId] } : { status: 403, error: OTHER_DISTRICT };
  return { ids: mine };
};

// Same, for records that store the district by name (petitions)
const resolveDistrictNames = (user, requestedName) => {
  if (isGlobalUser(user)) return { names: requestedName ? [requestedName] : null };
  const mine = userDistrictNames(user);
  if (mine.length === 0) return { status: 403, error: NO_DISTRICT };
  if (requestedName) {
    const match = mine.find(n => sameName(n, requestedName));
    return match ? { names: [match] } : { status: 403, error: OTHER_DISTRICT };
  }
  return { names: mine };
};

// Prisma conditions for the resolved scope ({} = no restriction)
const districtIdWhere = (ids, field = 'districtId') => {
  if (!ids) return {};
  return { [field]: ids.length === 1 ? ids[0] : { in: ids } };
};

const districtNameWhere = (names, field = 'district') => {
  if (!names) return {};
  return names.length === 1
    ? { [field]: { equals: names[0], mode: 'insensitive' } }
    : { [field]: { in: names, mode: 'insensitive' } };
};

// The district a new record goes to: the one asked for if allowed, else the user's main district
const pickWritableDistrictId = (user, requestedId) => {
  if (isGlobalUser(user)) return { id: requestedId || null };
  const mine = userDistrictIds(user);
  if (mine.length === 0) return { status: 403, error: NO_DISTRICT };
  if (!requestedId) return { id: mine[0] };
  return mine.includes(requestedId) ? { id: requestedId } : { status: 403, error: OTHER_DISTRICT };
};

const pickWritableDistrictName = (user, requestedName) => {
  if (isGlobalUser(user)) return { name: requestedName || null };
  const mine = userDistrictNames(user);
  if (mine.length === 0) return { status: 403, error: NO_DISTRICT };
  if (!requestedName) return { name: mine[0] };
  const match = mine.find(n => sameName(n, requestedName));
  return match ? { name: match } : { status: 403, error: OTHER_DISTRICT };
};

// A short key for caches that differ by scope
const scopeKey = (ids) => (ids ? [...ids].sort().join(',') : 'ALL');

module.exports = {
  NO_DISTRICT,
  OTHER_DISTRICT,
  isGlobalUser,
  userDistrictIds,
  userDistrictNames,
  canAccessDistrictId,
  canAccessDistrictName,
  resolveDistrictIds,
  resolveDistrictNames,
  districtIdWhere,
  districtNameWhere,
  pickWritableDistrictId,
  pickWritableDistrictName,
  scopeKey
};
