/* Movement history of officers and staff: Internal Transfer (to a vacant post, or a mutual
 * swap), Retirement and Relieving from Lokayukta. Each event comes from the backend
 * (/officers/lifecycle/history, /officers/:id/history) with the details as they were then. */
import { exportTabularReportExcel } from './exports';

export const MOVEMENT_KINDS = [
  { key: 'TRANSFER', label: 'Internal Transfer', kannada: 'ಆಂತರಿಕ ವರ್ಗಾವಣೆ' },
  { key: 'RETIREMENT', label: 'Retirement', kannada: 'ನಿವೃತ್ತಿ' },
  { key: 'OUT_FROM_LOKAYUKTA', label: 'Relieved from Lokayukta', kannada: 'ಲೋಕಾಯುಕ್ತದಿಂದ ನಿರ್ಗಮನ' }
];

export const MOVEMENT_STATUS = {
  APPROVED: { label: 'Executed', tone: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  PENDING: { label: 'Pending approval', tone: 'bg-amber-50 text-amber-800 border-amber-300' },
  REJECTED: { label: 'Rejected', tone: 'bg-rose-50 text-rose-800 border-rose-300' }
};

// Label of one event's action: a transfer is either to a vacant post or a mutual swap
export const actionLabel = (e) => {
  if (e.kind === 'TRANSFER') return e.isSwap ? 'Mutual Swap' : 'Internal Transfer';
  return MOVEMENT_KINDS.find(k => k.key === e.kind)?.label || e.kind;
};

export const ACTION_TONE = {
  TRANSFER: 'bg-[#EBF1FA] text-[#000E89] border-[#CBD8EF]',
  SWAP: 'bg-[#FEF6E7] text-[#9A6700] border-[#F2C94C]',
  RETIREMENT: 'bg-amber-50 text-amber-800 border-amber-300',
  OUT_FROM_LOKAYUKTA: 'bg-rose-50 text-rose-800 border-rose-300'
};
export const actionTone = (e) => (e.isSwap ? ACTION_TONE.SWAP : ACTION_TONE[e.kind] || ACTION_TONE.TRANSFER);

// Dates are kept as 'YYYY-MM-DD' (from the form) or as ISO timestamps
export const dayOf = (v) => {
  if (!v) return '';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDay = (v) => {
  const d = dayOf(v);
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return `${day} ${MONTHS[Number(m) - 1]} ${y}`;
};
export const fmtDateTime = (v) => (v
  ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '');

// Where the officer went: the district (transfer), the department (relieved) or nothing (retired)
export const destinationOf = (e) => (e.kind === 'TRANSFER' ? e.toDistrict : e.kind === 'OUT_FROM_LOKAYUKTA' ? e.relievedTo : '');
// The second line of "where": new post, swap partner or the kind of retirement
export const detailOf = (e) => {
  if (e.kind === 'TRANSFER') return e.isSwap ? `Swap with ${e.swapWith || '—'}${e.toPost ? ` · ${e.toPost}` : ''}` : e.toPost;
  if (e.kind === 'RETIREMENT') return e.retirementType;
  return '';
};

// Approved by: the reviewer, or the administrator who executed it directly
export const approvedByOf = (e) => (e.status === 'PENDING' ? '' : e.reviewedByName || '');

export const searchText = (e) => [
  e.officerName, e.kgidNumber, e.mobile, e.designation, e.fromDistrict, e.toDistrict, e.toPost, e.swapWith,
  e.relievedTo, e.retirementType, e.orderNumber, e.remarks, e.requestedByName, e.reviewedByName
].join(' ').toLowerCase();

const dmy = (v) => {
  const d = dayOf(v);
  if (!d) return '';
  const [y, m, day] = d.split('-');
  return `${day}-${m}-${y}`;
};

/* Excel: the register (one row per movement, every detail in its own column) and a
 * district-wise count (out of / into each district). */
export async function exportMovementHistoryExcel(events, { scopeLabel = 'State-wide', filterLabel = '' } = {}) {
  const G_MOVE = 'Movement';
  const G_PERSON = 'Officer / Staff';
  const G_FROM = 'From';
  const G_TO = 'To';
  const G_ORDER = 'Order';
  const G_REC = 'Recorded';
  const columns = [
    { key: 'sl', header: 'Sl No', width: 7, group: G_MOVE },
    { key: 'effective', header: 'Effective Date', width: 13, group: G_MOVE },
    { key: 'action', header: 'Action', width: 22, group: G_MOVE },
    { key: 'status', header: 'Status', width: 16, group: G_MOVE },
    { key: 'name', header: 'Name', width: 26, align: 'left', wrap: true, bold: true, group: G_PERSON },
    { key: 'type', header: 'Officer / Staff', width: 11, group: G_PERSON },
    { key: 'kgid', header: 'KGID No.', width: 13, group: G_PERSON },
    { key: 'mobile', header: 'Mobile', width: 13, group: G_PERSON },
    { key: 'designation', header: 'Designation', width: 30, align: 'left', wrap: true, group: G_PERSON },
    { key: 'fromDistrict', header: 'District', width: 18, align: 'left', group: G_FROM },
    { key: 'servedFrom', header: 'Working There From', width: 13, group: G_FROM },
    { key: 'toDistrict', header: 'District', width: 18, align: 'left', group: G_TO },
    { key: 'toPost', header: 'New Post', width: 30, align: 'left', wrap: true, group: G_TO },
    { key: 'reporting', header: 'Reporting Date at New Post', width: 14, group: G_TO },
    { key: 'swapWith', header: 'Mutual Swap With', width: 24, align: 'left', wrap: true, group: G_TO },
    { key: 'retirement', header: 'Retirement Type', width: 24, align: 'left', wrap: true, group: G_TO },
    { key: 'relievedTo', header: 'Relieved To (Department)', width: 26, align: 'left', wrap: true, group: G_TO },
    { key: 'orderNo', header: 'Order No.', width: 34, align: 'left', wrap: true, group: G_ORDER },
    { key: 'orderDate', header: 'Order Date', width: 13, group: G_ORDER },
    { key: 'remarks', header: 'Remarks', width: 30, align: 'left', wrap: true, group: G_REC },
    { key: 'requestedBy', header: 'Recorded By', width: 20, align: 'left', wrap: true, group: G_REC },
    { key: 'requestedOn', header: 'Recorded On', width: 19, group: G_REC },
    { key: 'approvedBy', header: 'Approved By', width: 20, align: 'left', wrap: true, group: G_REC },
    { key: 'approvedOn', header: 'Approved On', width: 19, group: G_REC }
  ];
  const rows = events.map((e, i) => ({
    sl: i + 1,
    effective: dmy(e.effectiveDate),
    action: actionLabel(e),
    status: MOVEMENT_STATUS[e.status]?.label || e.status,
    name: e.officerName,
    type: e.isStaff ? 'Staff' : 'Officer',
    kgid: e.kgidNumber,
    mobile: e.mobile,
    designation: e.designation,
    fromDistrict: e.fromDistrict,
    servedFrom: dmy(e.servedFrom),
    toDistrict: e.toDistrict,
    toPost: e.toPost,
    reporting: dmy(e.reportingDate),
    swapWith: e.swapWith,
    retirement: e.retirementType,
    relievedTo: e.relievedTo,
    orderNo: e.orderNumber,
    orderDate: dmy(e.orderDate),
    remarks: e.remarks,
    requestedBy: e.requestedByName,
    requestedOn: fmtDateTime(e.requestedAt),
    approvedBy: approvedByOf(e),
    approvedOn: e.status === 'PENDING' ? '' : fmtDateTime(e.reviewedAt)
  }));

  // District-wise: a transfer counts out of the old district and into the new one (a swap both ways)
  const byDistrict = new Map();
  const bump = (district, key) => {
    if (!district) return;
    if (!byDistrict.has(district)) byDistrict.set(district, { district, out: 0, in: 0, swaps: 0, retired: 0, relieved: 0 });
    byDistrict.get(district)[key]++;
  };
  events.forEach(e => {
    if (e.kind === 'TRANSFER') {
      bump(e.fromDistrict, 'out');
      bump(e.toDistrict, 'in');
      if (e.isSwap) {
        bump(e.toDistrict, 'out');
        bump(e.fromDistrict, 'in');
        bump(e.fromDistrict, 'swaps');
        if (e.toDistrict !== e.fromDistrict) bump(e.toDistrict, 'swaps');
      }
    } else if (e.kind === 'RETIREMENT') bump(e.fromDistrict, 'retired');
    else bump(e.fromDistrict, 'relieved');
  });
  const districtRows = [...byDistrict.values()]
    .sort((a, b) => a.district.localeCompare(b.district))
    .map((d, i) => ({ sl: i + 1, ...d, total: d.out + d.retired + d.relieved }));
  const sum = (k) => districtRows.reduce((n, r) => n + r[k], 0);
  const districtColumns = [
    { key: 'sl', header: 'Sl No', width: 7 },
    { key: 'district', header: 'District', width: 24, align: 'left', bold: true },
    { key: 'out', header: 'Transferred Out', width: 13 },
    { key: 'in', header: 'Transferred In', width: 13 },
    { key: 'swaps', header: 'of which Mutual Swaps', width: 13 },
    { key: 'retired', header: 'Retired', width: 11 },
    { key: 'relieved', header: 'Relieved from Lokayukta', width: 14 },
    { key: 'total', header: 'Left the District (Out + Retired + Relieved)', width: 18 }
  ];

  const title = `Movement History — Internal Transfers, Retirements & Relieving${filterLabel ? ` (${filterLabel})` : ''}`;
  await exportTabularReportExcel({
    reportTitle: title,
    sheetName: 'Movement History',
    scopeLabel,
    columns,
    rows,
    freezeColumns: 5,
    fileSlug: 'Officer_Movement_History',
    extraSheets: [{
      sheetName: 'District-wise',
      reportTitle: `District-wise Movements${filterLabel ? ` (${filterLabel})` : ''}`,
      columns: districtColumns,
      rows: districtRows,
      totalsRow: districtRows.length ? {
        sl: '', district: 'Total', out: sum('out'), in: sum('in'), swaps: sum('swaps'),
        retired: sum('retired'), relieved: sum('relieved'), total: sum('total')
      } : null,
      freezeColumns: 2
    }]
  });
}
