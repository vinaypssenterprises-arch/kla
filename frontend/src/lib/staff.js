import { apiFetch } from './api';

/* Staff (PSI, ASI, CHC, CPC…) are recorded person by person in the Officers module. A district's
 * staff vacancies are its sanctioned strength (set by the administrator) minus the staff on
 * record — see GET /officers/meta/staff-strength. */

export const canWriteStaff = () => ['admin', 'user'].includes(localStorage.getItem('role'));

// Staff designations from Masters, in rank order (the order they were added)
export const sortStaffDesignations = (items = []) =>
  [...items].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt) || a.name.localeCompare(b.name));

export async function fetchStaffDesignations() {
  const res = await apiFetch('/master-items/staffDesignation');
  if (!res.ok) throw new Error('Failed to load staff designations');
  const items = await res.json();
  return sortStaffDesignations(Array.isArray(items) ? items.filter(d => d.isActive) : []);
}

export async function fetchStaffStrength(districtId = '') {
  const qs = districtId ? `?districtId=${encodeURIComponent(districtId)}` : '';
  const res = await apiFetch(`/officers/meta/staff-strength${qs}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Failed to load staff strength (${res.status})`);
  }
  return res.json();
}

export async function saveSanctionedStrength(entries) {
  const res = await apiFetch('/officers/meta/staff-strength', { method: 'PUT', body: JSON.stringify({ entries }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Failed to save sanctioned strength');
  return body;
}

// Link to All Officers (where staff are listed with the officers), optionally opened at a
// district and filtered to one designation
export const staffListLink = ({ districtId, designation } = {}) => {
  const qs = new URLSearchParams();
  if (districtId) qs.set('districtId', districtId);
  if (designation) qs.set('designation', designation);
  return `/officers${qs.toString() ? `?${qs}` : ''}`;
};

// The Add Staff form, optionally with the district filled in
export const addStaffLink = (districtId = '') =>
  `/officers/new-staff${districtId ? `?districtId=${encodeURIComponent(districtId)}` : ''}`;
