/* The districts the signed-in user works in, as stored at login (and refreshed from /auth/me).
 *
 * Admins and Head Office users cover every district. A district user has a main district and may
 * have additional ones the administrator assigned — e.g. the Mysuru SP who also looks after
 * Chamarajanagar and Kodagu. Such a user picks among just those districts in filters and forms;
 * a user with a single district keeps the fixed district chip. */

const STORAGE_KEY = 'districts';

export const isGlobalSession = () =>
  localStorage.getItem('role') === 'admin' || localStorage.getItem('isHeadOffice') === '1';

// [{ id, name }] — main district first; [] for admin / Head Office
export function myDistricts() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (Array.isArray(list) && list.length) return list.filter(d => d && d.id);
  } catch { /* fall through */ }
  const id = localStorage.getItem('districtId');
  return id ? [{ id, name: localStorage.getItem('districtName') || '' }] : [];
}

export const myDistrictIds = () => myDistricts().map(d => d.id);
export const myDistrictNames = () => myDistricts().map(d => d.name);

// A district user with more than one district — gets a dropdown instead of a fixed chip
export const hasSeveralDistricts = () => !isGlobalSession() && myDistricts().length > 1;

// A district user with exactly one district — filters are fixed to it
export const isSingleDistrictUser = () => !isGlobalSession() && myDistricts().length <= 1;

export const canUseDistrictId = (id) => isGlobalSession() || myDistrictIds().includes(id);

const sameName = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
export const canUseDistrictName = (name) => isGlobalSession() || myDistrictNames().some(n => sameName(n, name));

// Short label for headers: "Mysuru", "Mysuru +2" …
export function districtsLabel() {
  const names = myDistrictNames().filter(Boolean);
  if (names.length <= 1) return names[0] || '';
  return `${names[0]} +${names.length - 1}`;
}

// Save what /auth/login or /auth/me returned
export function saveUserDistricts(data) {
  const ids = Array.isArray(data?.districtIds) ? data.districtIds : (data?.districtId ? [data.districtId] : []);
  const names = Array.isArray(data?.districtNames) ? data.districtNames : (data?.districtName ? [data.districtName] : []);
  const list = ids.map((id, i) => ({ id, name: names[i] || '' })).filter(d => d.id);
  if (list.length) {
    localStorage.setItem('districtId', list[0].id);
    localStorage.setItem('districtName', list[0].name);
  } else {
    localStorage.removeItem('districtId');
    localStorage.removeItem('districtName');
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export const clearUserDistricts = () => localStorage.removeItem(STORAGE_KEY);

// The districts to offer in a filter or form: all of them for admin / Head Office, else the user's own
export function visibleDistricts(all = []) {
  if (isGlobalSession()) return all;
  const ids = myDistrictIds();
  const own = all.filter(d => ids.includes(d.id));
  return own.length ? own : myDistricts();
}
