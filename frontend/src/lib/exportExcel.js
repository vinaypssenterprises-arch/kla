import { apiFetch } from '../lib/api';
import { caseStaySummary, petitionLabel, petitionerNames, STATUS_META, PENDING } from '../lib/courtCases';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';

/* ===========================================================================
 *  Petition register export
 *
 *  Workbook layout
 *   1. Petition Register      – printable report. One block per petition; the petition-level
 *                               cells are merged down across that petition's respondents so every
 *                               respondent / CA / permission line sits on its own aligned row.
 *   2. Respondents (Filterable) – same columns, flat (every petition value repeated on each row)
 *                               with Excel filters, for sorting / filtering / pivot tables.
 *   3. Workflow History       – the full audit trail (stage-by-stage) of every petition.
 *   4. Summary                – KPI cards, stage-wise and district-wise counts.
 * ======================================================================== */

const PX = {
  font: 'Calibri',
  ink: 'FF1F2937',
  soft: 'FF4B5563',
  muted: 'FF9CA3AF',
  navy: 'FF1F4E78',
  grid: 'FFD6DCE5',
  edge: 'FF8497B0',
  zebra: 'FFF5F8FC',
  white: 'FFFFFFFF'
};

// One colour family per stage of the petition workflow (I–VI), matching the order of the form.
const PX_SECTIONS = {
  petition:   { label: 'I.  PETITION DETAILS',     solid: 'FF1F4E78', tint: 'FFD9E5F3' },
  respondent: { label: 'II.  RESPONDENT',          solid: 'FF2E6F8E', tint: 'FFD8EAF2' },
  proposal:   { label: 'III.  17-A PROPOSAL',      solid: 'FF3B7D4F', tint: 'FFDDEDE2' },
  authority:  { label: 'IV.  COMPETENT AUTHORITY', solid: 'FF8A6D1D', tint: 'FFF3EAD0' },
  permission: { label: 'V.  17-A PERMISSION',      solid: 'FFB35C1E', tint: 'FFF8E3D3' },
  enquiry:    { label: 'VI.  PRELIMINARY ENQUIRY', solid: 'FF6B4A9A', tint: 'FFE6DEF1' }
};

const PX_TONES = {
  success: { bg: 'FFE2EFDA', fg: 'FF2F5E1E' },
  warning: { bg: 'FFFFF2CC', fg: 'FF7A4B00' },
  danger:  { bg: 'FFFCE4D6', fg: 'FFA61B1B' },
  info:    { bg: 'FFDDEBF7', fg: 'FF1F4E78' },
  neutral: { bg: 'FFEDEDED', fg: 'FF4B5563' }
};

const PX_STAGES = [
  { code: 'DRAFT',                        label: 'Draft',                       tone: 'neutral' },
  { code: 'SUBMITTED_TO_SUPERVISOR',      label: 'Submitted to Supervisor',     tone: 'warning' },
  { code: '17A_RETURNED',                 label: 'Returned with Remarks',       tone: 'danger'  },
  { code: '17A_ACCEPTED',                 label: '17-A Accepted',               tone: 'info'    },
  { code: 'CA_SUBMITTED',                 label: 'Competent Authority Submitted', tone: 'info'  },
  { code: '17A_PERMISSION_PENDING',       label: 'Permission Pending',          tone: 'warning' },
  { code: '17A_PERMISSION_COMPLETED',     label: 'Permission Completed',        tone: 'success' },
  { code: 'PRELIMINARY_ENQUIRY_SUBMITTED', label: 'Preliminary Enquiry Submitted', tone: 'success' }
];

const PX_ACTIONS = {
  CREATE_SUBMIT: 'Petition Created & Submitted',
  RETURN_17A: 'Returned with Remarks',
  RESUBMIT: 'Resubmitted',
  ACCEPT_17A: '17-A Proposal Accepted',
  SUBMIT_CA: 'Competent Authority Submitted',
  SUBMIT_PERMISSION: 'Permission Updated',
  SUBMIT_PE: 'Preliminary Enquiry Submitted',
  ADMIN_UPDATE: 'Updated by Admin'
};

const pxFill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const pxEdge = (style, argb) => ({ style, color: { argb } });
const pxTxt = (v) => (v === null || v === undefined ? '' : String(v).trim());
const pxLower = (v) => pxTxt(v).toLowerCase();

const pxHumanize = (code) =>
  pxTxt(code).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

const pxStage = (code) => PX_STAGES.find((s) => s.code === code);
const pxStageLabel = (code) => (pxStage(code) ? pxStage(code).label : pxHumanize(code));
const pxStageTone = (code) => (pxStage(code) ? pxStage(code).tone : 'neutral');
const pxActionLabel = (code) => PX_ACTIONS[code] || pxHumanize(code);

// Date-only values are stored as UTC midnight (the app reads them with toISOString().slice(0,10)),
// so keep the UTC calendar date – otherwise Excel would show the previous day in IST.
const pxDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};
// Timestamps are shown in the user's local time.
const pxDateTime = (v) => {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000);
};

const pxPermission = (v) => {
  const s = pxLower(v);
  if (!s) return '';
  if (s.includes('obtain')) return 'Obtained';
  if (s.includes('reject')) return 'Rejected';
  if (s.includes('pend')) return 'Pending';
  return pxTxt(v);
};
const pxPermissionTone = (v) => {
  const s = pxLower(v);
  if (s.includes('obtain')) return 'success';
  if (s.includes('reject')) return 'danger';
  return 'warning';
};
const pxProposalTone = (v) => {
  const s = pxLower(v);
  if (s.includes('accept')) return 'success';
  if (s.includes('reject') || s.includes('return')) return 'danger';
  return 'warning';
};
const pxPeTone = (v) => {
  const s = pxLower(v);
  if (s.includes('fir')) return 'danger';
  if (s.includes('recommend')) return 'info';
  if (s.includes('close')) return 'neutral';
  return 'warning';
};

// Estimate how many lines a wrapped cell needs so row heights fit the text (Excel can't
// auto-fit merged cells, and ExcelJS doesn't auto-fit at all).
const PX_LINE = 13;
const pxLines = (text, width) => {
  const cap = Math.max(4, Math.floor((width - 2) * 1.1));
  let lines = 0;
  for (const para of String(text ?? '').split('\n')) {
    let cur = 0;
    let n = 1;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const w = word.length;
      if (cur === 0 && w <= cap) { cur = w; continue; }
      if (cur > 0 && cur + 1 + w <= cap) { cur += 1 + w; continue; }
      if (cur > 0) n += 1;
      if (w > cap) { n += Math.floor((w - 1) / cap); cur = w % cap || cap; } else { cur = w; }
    }
    lines += n;
  }
  return Math.max(1, lines);
};

/* ----- column definitions: ordered to follow the petition workflow I → VI ----- */
const pxR = (fn) => (p, r) => (r ? fn(r) : '');

const PX_COLUMNS = [
  // I. Petition details (petition level)
  { header: 'Sl No', width: 6, section: 'petition', level: 'petition', align: 'center', get: (p, r, c) => c.index },
  { header: 'District', width: 16, section: 'petition', level: 'petition', get: (p) => pxTxt(p.district) },
  { header: 'Petition No', width: 22, section: 'petition', level: 'petition', align: 'center', bold: true, get: (p) => pxTxt(p.petitionNo) },
  { header: 'Type', width: 12, section: 'petition', level: 'petition', align: 'center', get: (p) => pxTxt(p.type) || 'Complaint' },
  { header: 'Petitioner', width: 24, section: 'petition', level: 'petition', get: (p) => pxTxt(p.petitionerName) },
  { header: 'Petitioner Address', width: 30, section: 'petition', level: 'petition', get: (p) => pxTxt(p.petitionerAddress) },
  { header: 'Investigating (SIR) Officer', width: 24, section: 'petition', level: 'petition', get: (p) => pxTxt(p.sirOfficerName) },
  { header: 'Officer Rank', width: 16, section: 'petition', level: 'petition', get: (p) => pxTxt(p.officerRank) },
  { header: 'Current Stage', width: 24, section: 'petition', level: 'petition', align: 'center', bold: true,
    get: (p) => pxStageLabel(p.status), tone: (p) => pxStageTone(p.status) },
  { header: 'Registered On', width: 13, section: 'petition', level: 'petition', align: 'center', kind: 'date', get: (p) => pxDate(p.createdAt) },

  // II. Respondent (respondent level)
  { header: '#', width: 5, section: 'respondent', level: 'respondent', align: 'center', get: (p, r, c) => (r ? c.respIndex + 1 : '') },
  { header: 'Respondent Name', width: 26, section: 'respondent', level: 'respondent', bold: true,
    get: (p, r, c) => (r ? pxTxt(r.name) : (c.blankDash ? 'No respondents added' : '')) },
  { header: 'Designation', width: 22, section: 'respondent', level: 'respondent', get: pxR((r) => pxTxt(r.designation)) },
  { header: 'Office', width: 24, section: 'respondent', level: 'respondent', get: pxR((r) => pxTxt(r.office)) },
  { header: 'Department', width: 28, section: 'respondent', level: 'respondent', get: pxR((r) => pxTxt(r.department)) },
  { header: 'Sub Department', width: 42, section: 'respondent', level: 'respondent', get: pxR((r) => pxTxt(r.subDepartment)) },

  // III. 17-A proposal (petition level)
  { header: 'Proposal Status', width: 16, section: 'proposal', level: 'petition', align: 'center', bold: true,
    get: (p) => pxTxt(p.proposalStatus), tone: (p) => pxProposalTone(p.proposalStatus) },
  { header: 'Sent to CA On', width: 13, section: 'proposal', level: 'petition', align: 'center', kind: 'date', get: (p) => pxDate(p.proposalSentDate) },

  // IV. Competent authority (respondent level)
  { header: 'CA Designation', width: 24, section: 'authority', level: 'respondent', get: pxR((r) => pxTxt(r.caDesignation)) },
  { header: 'CA Department', width: 28, section: 'authority', level: 'respondent', get: pxR((r) => pxTxt(r.caDepartment)) },
  { header: 'CA Sub Department', width: 42, section: 'authority', level: 'respondent', get: pxR((r) => pxTxt(r.caSubDepartment)) },
  { header: 'CA Office', width: 24, section: 'authority', level: 'respondent', get: pxR((r) => pxTxt(r.caPlace)) },

  // V. 17-A permission (respondent level)
  { header: 'Permission Status', width: 14, section: 'permission', level: 'respondent', align: 'center', bold: true,
    get: pxR((r) => pxPermission(r.permissionStatus)), tone: (p, r) => pxPermissionTone(r && r.permissionStatus) },
  { header: 'Sent Date', width: 13, section: 'permission', level: 'respondent', align: 'center', kind: 'date', get: pxR((r) => pxDate(r.permissionSentDate)) },
  { header: 'Received from CA', width: 14, section: 'permission', level: 'respondent', align: 'center', kind: 'date', get: pxR((r) => pxDate(r.permissionReceivedFromCA)) },
  { header: 'CA Sent to Unit', width: 14, section: 'permission', level: 'respondent', align: 'center', kind: 'date', get: pxR((r) => pxDate(r.caSentToUnit)) },

  // VI. Preliminary enquiry (petition level)
  { header: 'PE No', width: 16, section: 'enquiry', level: 'petition', align: 'center', bold: true, get: (p) => pxTxt(p.peNo) },
  { header: 'PE Status', width: 20, section: 'enquiry', level: 'petition', align: 'center', bold: true,
    get: (p) => pxTxt(p.peStatus), tone: (p) => pxPeTone(p.peStatus) },
  { header: 'PE Reg. Date', width: 13, section: 'enquiry', level: 'petition', align: 'center', kind: 'date', get: (p) => pxDate(p.peRegDate) },
  { header: 'PE Report Sent to HQ', width: 15, section: 'enquiry', level: 'petition', align: 'center', kind: 'date', get: (p) => pxDate(p.peReportSentDate) },
  { header: 'PE EO', width: 26, section: 'enquiry', level: 'petition',
    get: (p) => (p.sirEo ? (p.sirEoDesignation ? `${pxTxt(p.sirEo)} (${pxTxt(p.sirEoDesignation)})` : pxTxt(p.sirEo)) : '') }
];
PX_COLUMNS.forEach((c, i) => {
  c.index = i + 1;
  c.sectionStart = i === 0 || PX_COLUMNS[i - 1].section !== c.section;
});

const pxFilterText = (f) => {
  const parts = [];
  const dateLabels = { createdAt: 'Registered On', proposalSentDate: 'Proposal Sent', peRegDate: 'PE Reg. Date' };
  if (f.search) parts.push(`Search "${f.search}"`);
  if (f.district) parts.push(`District: ${f.district}`);
  if (f.status) parts.push(`PE Status: ${f.status}`);
  if (f.proposalStatus) parts.push(`Proposal: ${f.proposalStatus}`);
  if (f.permissionStatus) parts.push(`Permission: ${f.permissionStatus}`);
  if (f.type) parts.push(`Type: ${f.type}`);
  if (f.dateFrom || f.dateTo) {
    parts.push(`${dateLabels[f.dateField] || 'Registered On'}: ${f.dateFrom || '…'} to ${f.dateTo || '…'}`);
  }
  if (f.officer) parts.push(`Officer (${f.officerRole || 'all'}): ${f.officer}`);
  if (f.department) parts.push(`Department: ${f.department}`);
  if (f.subDepartment) parts.push(`Sub Department: ${f.subDepartment}`);
  return parts.length ? `Filters: ${parts.join('  |  ')}` : 'All petitions (no filters applied)';
};

/* ----- shared sheet pieces ----- */
function pxApplyWidths(ws, columns) {
  columns.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
}

function pxBanner(ws, row, lastCol, text, { size, height, solid, color, bold = true, italic = false, wrap = false }) {
  ws.mergeCells(row, 1, row, lastCol);
  const cell = ws.getCell(row, 1);
  cell.value = text;
  cell.font = { name: PX.font, size, bold, italic, color: { argb: color } };
  cell.fill = pxFill(solid);
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: wrap };
  ws.getRow(row).height = height;
}

// Coloured stage bands (I – VI) above the column headers.
function pxSectionBand(ws, row) {
  let start = 1;
  PX_COLUMNS.forEach((c, i) => {
    const next = PX_COLUMNS[i + 1];
    if (next && next.section === c.section) return;
    if (i + 1 > start) ws.mergeCells(row, start, row, i + 1);
    const cell = ws.getCell(row, start);
    const sec = PX_SECTIONS[c.section];
    cell.value = sec.label;
    cell.font = { name: PX.font, size: 10, bold: true, color: { argb: PX.white } };
    cell.fill = pxFill(sec.solid);
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = { left: pxEdge('medium', PX.white), right: pxEdge('medium', PX.white) };
    start = i + 2;
  });
  ws.getRow(row).height = 20;
}

function pxColumnHeaders(ws, row) {
  PX_COLUMNS.forEach((c) => {
    const cell = ws.getCell(row, c.index);
    cell.value = c.header;
    cell.font = { name: PX.font, size: 10, bold: true, color: { argb: PX.ink } };
    cell.fill = pxFill(PX_SECTIONS[c.section].tint);
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      left: pxEdge('thin', c.sectionStart ? PX.edge : PX.grid),
      right: pxEdge('thin', PX.grid),
      top: pxEdge('thin', PX.edge),
      bottom: pxEdge('medium', PX.edge)
    };
  });
  ws.getRow(row).height = 36;
}

// ExcelJS re-checks every existing merge for overlap on each mergeCells() call, which makes a long
// register quadratic. Our merged ranges are disjoint by construction, so check against a scratch
// set instead and fold it back afterwards (falls back to plain merging if the internals change).
function pxMergeBatch(ws, fn) {
  const real = ws._merges;
  if (!real || typeof real !== 'object') { fn(); return; }
  ws._merges = {};
  try { fn(); } finally { Object.assign(real, ws._merges); ws._merges = real; }
}

/* Writes one petition (1 row per respondent). With `merge`, petition-level cells are merged
 * down the respondent rows; without it they are repeated on every row (filterable sheet). */
function pxWritePetition(ws, startRow, p, petIndex, { merge, blankDash }) {
  const respondents = p.respondents && p.respondents.length ? p.respondents : [null];
  const n = respondents.length;
  const endRow = startRow + n - 1;
  const zebra = petIndex % 2 === 1 ? PX.zebra : PX.white;
  const heights = respondents.map(() => 22);
  let petitionNeed = 0;

  if (merge && n > 1) {
    pxMergeBatch(ws, () => {
      PX_COLUMNS.forEach((c) => {
        if (c.level === 'petition') ws.mergeCells(startRow, c.index, endRow, c.index);
      });
    });
  }

  respondents.forEach((r, j) => {
    const rowNo = startRow + j;
    const ctx = { index: petIndex + 1, respIndex: j, blankDash };
    const isFirst = j === 0;
    const isLast = j === n - 1;

    PX_COLUMNS.forEach((c) => {
      const cell = ws.getCell(rowNo, c.index);
      const petLevel = c.level === 'petition';
      const raw = c.get(p, r, ctx);
      const empty = raw === null || raw === undefined || raw === '';
      const toneKey = !empty && c.tone ? c.tone(p, r) : null;
      const tone = toneKey ? PX_TONES[toneKey] : null;
      const masterOnly = petLevel && merge && n > 1;

      if (!masterOnly || isFirst) {
        if (empty) cell.value = blankDash ? '—' : null;
        else cell.value = raw;
        if (c.kind === 'date' && !empty) cell.numFmt = 'dd-mmm-yyyy';
      }

      cell.font = {
        name: PX.font,
        size: 10,
        bold: !!c.bold && !empty,
        italic: empty && blankDash,
        color: { argb: tone ? tone.fg : (empty ? PX.muted : PX.ink) }
      };
      cell.fill = pxFill(tone ? tone.bg : zebra);
      cell.alignment = {
        vertical: 'middle',
        horizontal: c.align || 'left',
        wrapText: true,
        ...((c.align || 'left') === 'left' ? { indent: 1 } : {})
      };
      cell.border = {
        left: pxEdge('thin', c.sectionStart ? PX.edge : PX.grid),
        right: pxEdge('thin', PX.grid),
        top: isFirst ? pxEdge('medium', PX.edge) : (masterOnly ? undefined : pxEdge('hair', PX.grid)),
        bottom: isLast ? pxEdge('medium', PX.edge) : (masterOnly ? undefined : pxEdge('hair', PX.grid))
      };

      if (!masterOnly || isFirst) {
        const text = empty ? '' : (c.kind === 'date' ? '00-Mmm-0000' : String(raw));
        const need = pxLines(text, c.width) * PX_LINE + 9;
        if (masterOnly) petitionNeed = Math.max(petitionNeed, need);
        else heights[j] = Math.max(heights[j], need);
      }
    });
  });

  // A merged cell can't auto-fit: if its text needs more room than the respondent rows give
  // it, share the extra height across the rows.
  const total = heights.reduce((a, b) => a + b, 0);
  if (petitionNeed > total) {
    const extra = (petitionNeed - total) / n;
    for (let j = 0; j < n; j += 1) heights[j] += extra;
  }
  heights.forEach((h, j) => { ws.getRow(startRow + j).height = Math.min(409, Math.round(h * 4) / 4); });

  return endRow + 1;
}

function pxPageSetup(paperSize, orientation, extra = {}) {
  return {
    paperSize,
    orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.25, footer: 0.25 },
    horizontalCentered: true,
    ...extra
  };
}
const PX_FOOTER = {
  oddFooter: '&L&8 17-A Proposals && Status Register&C&8 Page &P of &N&R&8 Printed &D'
};

/* ----- Sheet 1: Petition Register ----- */
function pxBuildRegisterSheet(workbook, petitions, info) {
  const lastCol = PX_COLUMNS.length;
  const ws = workbook.addWorksheet('Petition Register', {
    properties: { tabColor: { argb: PX.navy } },
    views: [{ state: 'frozen', xSplit: 3, ySplit: 4, topLeftCell: 'D5', activeCell: 'A1' }],
    pageSetup: pxPageSetup(8, 'landscape', { printTitlesRow: '3:4' }),
    headerFooter: PX_FOOTER
  });
  pxApplyWidths(ws, PX_COLUMNS);

  pxBanner(ws, 1, lastCol, '17-A PROPOSALS & STATUS REGISTER', { size: 18, height: 34, solid: PX.navy, color: PX.white });
  pxBanner(ws, 2, lastCol, info.subtitle, { size: 10, height: 22, solid: 'FFE8EEF7', color: PX.navy, bold: false });
  pxSectionBand(ws, 3);
  pxColumnHeaders(ws, 4);

  if (petitions.length === 0) {
    ws.mergeCells(5, 1, 5, lastCol);
    const cell = ws.getCell(5, 1);
    cell.value = 'No petition records match the selected filters.';
    cell.font = { name: PX.font, size: 12, italic: true, color: { argb: PX.soft } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(5).height = 40;
    return ws;
  }

  let row = 5;
  petitions.forEach((p, i) => { row = pxWritePetition(ws, row, p, i, { merge: true, blankDash: true }); });
  return ws;
}

/* ----- Sheet 2: Respondents (flat, filterable) ----- */
function pxBuildFlatSheet(workbook, petitions) {
  const lastCol = PX_COLUMNS.length;
  const ws = workbook.addWorksheet('Respondents (Filterable)', {
    properties: { tabColor: { argb: 'FF2E6F8E' } },
    views: [{ state: 'frozen', xSplit: 3, ySplit: 2, topLeftCell: 'D3', activeCell: 'A3' }],
    pageSetup: pxPageSetup(8, 'landscape', { printTitlesRow: '1:2' }),
    headerFooter: PX_FOOTER
  });
  pxApplyWidths(ws, PX_COLUMNS);
  pxSectionBand(ws, 1);
  pxColumnHeaders(ws, 2);

  let row = 3;
  petitions.forEach((p, i) => { row = pxWritePetition(ws, row, p, i, { merge: false, blankDash: false }); });
  if (petitions.length > 0) {
    ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: lastCol } };
  }
  return ws;
}

/* ----- Sheet 3: Workflow History ----- */
const PX_HISTORY_COLUMNS = [
  { header: 'Sl No', width: 6, align: 'center' },
  { header: 'Petition No', width: 22, align: 'center', bold: true },
  { header: 'District', width: 16 },
  { header: 'Petitioner', width: 26 },
  { header: 'Step', width: 6, align: 'center' },
  { header: 'Date & Time', width: 21, align: 'center', kind: 'datetime' },
  { header: 'Action', width: 30, bold: true },
  { header: 'From Stage', width: 28, align: 'center' },
  { header: 'To Stage', width: 28, align: 'center', bold: true },
  { header: 'Action By', width: 24 },
  { header: 'Designation', width: 24 },
  { header: 'Remarks', width: 56 }
];

function pxBuildHistorySheet(workbook, petitions) {
  const cols = PX_HISTORY_COLUMNS;
  const ws = workbook.addWorksheet('Workflow History', {
    properties: { tabColor: { argb: 'FF8A6D1D' } },
    views: [{ state: 'frozen', xSplit: 0, ySplit: 2, topLeftCell: 'A3', activeCell: 'A3' }],
    pageSetup: pxPageSetup(8, 'landscape', { printTitlesRow: '1:2' }),
    headerFooter: PX_FOOTER
  });
  pxApplyWidths(ws, cols);
  pxBanner(ws, 1, cols.length, 'PETITION WORKFLOW HISTORY — every step, in order', { size: 14, height: 28, solid: PX.navy, color: PX.white });

  cols.forEach((c, i) => {
    const cell = ws.getCell(2, i + 1);
    cell.value = c.header;
    cell.font = { name: PX.font, size: 10, bold: true, color: { argb: PX.ink } };
    cell.fill = pxFill('FFD9E5F3');
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { left: pxEdge('thin', PX.grid), right: pxEdge('thin', PX.grid), top: pxEdge('thin', PX.edge), bottom: pxEdge('medium', PX.edge) };
  });
  ws.getRow(2).height = 28;

  let row = 3;
  let petNo = 0;
  petitions.forEach((p) => {
    const history = (p.history || []).slice().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    if (history.length === 0) return;
    const zebra = petNo % 2 === 1 ? PX.zebra : PX.white;
    petNo += 1;

    history.forEach((h, k) => {
      const isLast = k === history.length - 1;
      const values = [
        petNo,
        pxTxt(p.petitionNo),
        pxTxt(p.district),
        pxTxt(p.petitionerName),
        k + 1,
        pxDateTime(h.createdAt),
        pxActionLabel(h.action),
        h.fromStatus ? pxStageLabel(h.fromStatus) : '—',
        pxStageLabel(h.toStatus),
        pxTxt(h.actionBy && (h.actionBy.fullName || h.actionBy.email)) || 'System',
        pxTxt(h.actionByDesignation),
        pxTxt(h.remarks)
      ];
      let height = 22;
      values.forEach((v, i) => {
        const c = cols[i];
        const cell = ws.getCell(row, i + 1);
        const empty = v === '' || v === null || v === undefined;
        cell.value = empty ? null : v;
        if (c.kind === 'datetime' && !empty) cell.numFmt = 'dd-mmm-yyyy hh:mm AM/PM';
        const isToStage = i === 8;
        const tone = isToStage ? PX_TONES[pxStageTone(h.toStatus)] : null;
        cell.font = { name: PX.font, size: 10, bold: !!c.bold, color: { argb: tone ? tone.fg : PX.ink } };
        cell.fill = pxFill(tone ? tone.bg : zebra);
        cell.alignment = {
          vertical: 'middle',
          horizontal: c.align || 'left',
          wrapText: true,
          ...((c.align || 'left') === 'left' ? { indent: 1 } : {})
        };
        cell.border = {
          left: pxEdge('thin', PX.grid),
          right: pxEdge('thin', PX.grid),
          top: k === 0 ? pxEdge('medium', PX.edge) : pxEdge('hair', PX.grid),
          bottom: isLast ? pxEdge('medium', PX.edge) : pxEdge('hair', PX.grid)
        };
        const text = empty ? '' : (c.kind === 'datetime' ? '00-Mmm-0000 00:00 AM' : String(v));
        height = Math.max(height, pxLines(text, c.width) * PX_LINE + 9);
      });
      ws.getRow(row).height = Math.min(409, height);
      row += 1;
    });
  });

  if (row === 3) {
    ws.mergeCells(3, 1, 3, cols.length);
    const cell = ws.getCell(3, 1);
    cell.value = 'No workflow history recorded for the selected petitions.';
    cell.font = { name: PX.font, size: 12, italic: true, color: { argb: PX.soft } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(3).height = 36;
  } else {
    ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: cols.length } };
  }
  return ws;
}

/* ----- Sheet 4: Summary ----- */
function pxBuildSummarySheet(workbook, petitions, info) {
  const ws = workbook.addWorksheet('Summary', {
    properties: { tabColor: { argb: 'FF3B7D4F' } },
    views: [{ showGridLines: false }],
    pageSetup: pxPageSetup(9, 'portrait', { horizontalCentered: true }),
    headerFooter: PX_FOOTER
  });
  const widths = [2, 30, 15, 15, 15, 15, 15, 15];
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const LAST = 8;

  pxBanner(ws, 1, LAST, '17-A PROPOSALS & STATUS REGISTER — SUMMARY', { size: 16, height: 32, solid: PX.navy, color: PX.white });
  pxBanner(ws, 2, LAST, info.subtitle, { size: 10, height: 44, solid: 'FFE8EEF7', color: PX.navy, bold: false, wrap: true });

  const respondents = petitions.flatMap((p) => p.respondents || []);
  const count = (list, fn) => list.filter(fn).length;
  const kpis = [
    { label: 'TOTAL PETITIONS', value: petitions.length, tone: 'info' },
    { label: 'TOTAL RESPONDENTS', value: respondents.length, tone: 'info' },
    { label: 'PROPOSALS ACCEPTED', value: count(petitions, (p) => pxLower(p.proposalStatus).includes('accept')), tone: 'success' },
    { label: 'AWAITING SUPERVISOR', value: count(petitions, (p) => p.status === 'SUBMITTED_TO_SUPERVISOR'), tone: 'warning' },
    { label: 'PERMISSIONS OBTAINED', value: count(respondents, (r) => pxLower(r.permissionStatus).includes('obtain')), tone: 'success' },
    { label: 'PERMISSIONS PENDING', value: count(respondents, (r) => pxLower(r.permissionStatus).includes('pend')), tone: 'warning' },
    { label: 'FIR REGISTERED', value: count(petitions, (p) => pxLower(p.peStatus).includes('fir')), tone: 'danger' },
    { label: 'PE CLOSED', value: count(petitions, (p) => pxLower(p.peStatus).includes('close')), tone: 'neutral' }
  ];

  const sectionTitle = (row, text) => {
    ws.mergeCells(row, 2, row, LAST);
    const cell = ws.getCell(row, 2);
    cell.value = text;
    cell.font = { name: PX.font, size: 11, bold: true, color: { argb: PX.navy } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = { bottom: pxEdge('medium', PX.navy) };
    ws.getRow(row).height = 24;
  };

  sectionTitle(4, 'OVERVIEW');
  const cardCols = [[2, 2], [3, 4], [5, 6], [7, 8]];
  kpis.forEach((k, i) => {
    const labelRow = i < 4 ? 5 : 8;
    const [c1, c2] = cardCols[i % 4];
    const tone = PX_TONES[k.tone];
    if (c2 > c1) { ws.mergeCells(labelRow, c1, labelRow, c2); ws.mergeCells(labelRow + 1, c1, labelRow + 1, c2); }
    const label = ws.getCell(labelRow, c1);
    label.value = k.label;
    label.font = { name: PX.font, size: 9, bold: true, color: { argb: tone.fg } };
    label.fill = pxFill(tone.bg);
    label.alignment = { vertical: 'middle', horizontal: 'center' };
    const value = ws.getCell(labelRow + 1, c1);
    value.value = k.value;
    value.numFmt = '#,##0';
    value.font = { name: PX.font, size: 24, bold: true, color: { argb: tone.fg } };
    value.fill = pxFill(tone.bg);
    value.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = c1; c <= c2; c += 1) {
      ws.getCell(labelRow, c).border = { top: pxEdge('medium', PX.white), left: pxEdge('medium', PX.white), right: pxEdge('medium', PX.white) };
      ws.getCell(labelRow + 1, c).border = { bottom: pxEdge('medium', PX.white), left: pxEdge('medium', PX.white), right: pxEdge('medium', PX.white) };
    }
    ws.getRow(labelRow).height = 22;
    ws.getRow(labelRow + 1).height = 40;
  });

  const tableHeader = (row, headers) => {
    headers.forEach((h, i) => {
      const cell = ws.getCell(row, 2 + i);
      cell.value = h;
      cell.font = { name: PX.font, size: 10, bold: true, color: { argb: PX.white } };
      cell.fill = pxFill(PX.navy);
      cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', wrapText: true, ...(i === 0 ? { indent: 1 } : {}) };
    });
    ws.getRow(row).height = 30;
  };
  const bodyStyle = (cell, { align = 'center', bold = false, fillArgb = PX.white, fg = PX.ink, numFmt } = {}) => {
    cell.font = { name: PX.font, size: 10, bold, color: { argb: fg } };
    cell.fill = pxFill(fillArgb);
    cell.alignment = { vertical: 'middle', horizontal: align, ...(align === 'left' ? { indent: 1 } : {}) };
    cell.border = { left: pxEdge('thin', PX.grid), right: pxEdge('thin', PX.grid), top: pxEdge('hair', PX.grid), bottom: pxEdge('hair', PX.grid) };
    if (numFmt) cell.numFmt = numFmt;
  };

  // Petitions by current stage (in workflow order)
  let r = 11;
  sectionTitle(r, 'PETITIONS BY CURRENT STAGE');
  r += 1;
  tableHeader(r, ['Stage', 'Petitions', 'Share', 'Distribution']);
  ws.mergeCells(r, 5, r, LAST);
  r += 1;
  const stageCounts = new Map(PX_STAGES.map((s) => [s.code, 0]));
  petitions.forEach((p) => stageCounts.set(p.status, (stageCounts.get(p.status) || 0) + 1));
  const stageStart = r;
  const stageEnd = stageStart + stageCounts.size - 1;
  [...stageCounts.entries()].forEach(([code, n], i) => {
    const tone = PX_TONES[pxStageTone(code)];
    const fillArgb = i % 2 === 1 ? PX.zebra : PX.white;
    ws.mergeCells(r, 5, r, LAST);
    bodyStyle(ws.getCell(r, 2), { align: 'left', bold: true, fillArgb }); ws.getCell(r, 2).value = pxStageLabel(code);
    bodyStyle(ws.getCell(r, 3), { fillArgb, numFmt: '#,##0' }); ws.getCell(r, 3).value = n;
    bodyStyle(ws.getCell(r, 4), { fillArgb, numFmt: '0.0%' });
    ws.getCell(r, 4).value = { formula: `IF($C$${stageEnd + 1}=0,0,C${r}/$C$${stageEnd + 1})`, result: petitions.length ? n / petitions.length : 0 };
    bodyStyle(ws.getCell(r, 5), { align: 'left', fillArgb, fg: tone.fg });
    ws.getCell(r, 5).value = { formula: `REPT("█",ROUND(D${r}*40,0))`, result: '█'.repeat(Math.round((petitions.length ? n / petitions.length : 0) * 40)) };
    for (let c = 6; c <= LAST; c += 1) bodyStyle(ws.getCell(r, c), { fillArgb });
    ws.getRow(r).height = 20;
    r += 1;
  });
  ws.mergeCells(r, 5, r, LAST);
  bodyStyle(ws.getCell(r, 2), { align: 'left', bold: true, fillArgb: 'FFD9E5F3' }); ws.getCell(r, 2).value = 'Total';
  bodyStyle(ws.getCell(r, 3), { bold: true, fillArgb: 'FFD9E5F3', numFmt: '#,##0' });
  ws.getCell(r, 3).value = { formula: `SUM(C${stageStart}:C${stageEnd})`, result: petitions.length };
  for (let c = 4; c <= LAST; c += 1) bodyStyle(ws.getCell(r, c), { bold: true, fillArgb: 'FFD9E5F3' });
  ws.getRow(r).height = 22;

  // Petitions by district
  r += 3;
  sectionTitle(r, 'PETITIONS BY DISTRICT');
  r += 1;
  tableHeader(r, ['District', 'Petitions', 'Respondents', 'Proposals Accepted', 'Permissions Obtained', 'FIR Registered', 'PE Closed']);
  r += 1;
  const byDistrict = new Map();
  petitions.forEach((p) => {
    const key = pxTxt(p.district) || '—';
    if (!byDistrict.has(key)) byDistrict.set(key, { petitions: 0, respondents: 0, accepted: 0, obtained: 0, fir: 0, closed: 0 });
    const d = byDistrict.get(key);
    d.petitions += 1;
    d.respondents += (p.respondents || []).length;
    if (pxLower(p.proposalStatus).includes('accept')) d.accepted += 1;
    d.obtained += (p.respondents || []).filter((x) => pxLower(x.permissionStatus).includes('obtain')).length;
    if (pxLower(p.peStatus).includes('fir')) d.fir += 1;
    if (pxLower(p.peStatus).includes('close')) d.closed += 1;
  });
  const districts = [...byDistrict.entries()].sort((a, b) => b[1].petitions - a[1].petitions || a[0].localeCompare(b[0]));
  const dStart = r;
  districts.forEach(([name, d], i) => {
    const fillArgb = i % 2 === 1 ? PX.zebra : PX.white;
    bodyStyle(ws.getCell(r, 2), { align: 'left', bold: true, fillArgb }); ws.getCell(r, 2).value = name;
    [d.petitions, d.respondents, d.accepted, d.obtained, d.fir, d.closed].forEach((v, k) => {
      bodyStyle(ws.getCell(r, 3 + k), { fillArgb, numFmt: '#,##0' });
      ws.getCell(r, 3 + k).value = v;
    });
    ws.getRow(r).height = 20;
    r += 1;
  });
  if (districts.length > 0) {
    const dEnd = r - 1;
    bodyStyle(ws.getCell(r, 2), { align: 'left', bold: true, fillArgb: 'FFD9E5F3' }); ws.getCell(r, 2).value = 'Total';
    const sums = [0, 0, 0, 0, 0, 0];
    districts.forEach(([, d]) => { sums[0] += d.petitions; sums[1] += d.respondents; sums[2] += d.accepted; sums[3] += d.obtained; sums[4] += d.fir; sums[5] += d.closed; });
    sums.forEach((total, k) => {
      const col = 3 + k;
      const letter = String.fromCharCode(64 + col);
      bodyStyle(ws.getCell(r, col), { bold: true, fillArgb: 'FFD9E5F3', numFmt: '#,##0' });
      ws.getCell(r, col).value = { formula: `SUM(${letter}${dStart}:${letter}${dEnd})`, result: total };
    });
    ws.getRow(r).height = 22;
  }
  return ws;
}

/* ----- public builders ----- */
export function buildPetitionWorkbook(ExcelJSLib, petitions, filters = {}, generatedBy = '') {
  const now = new Date();
  const stamp = `${now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}, ${now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
  const respondentCount = petitions.reduce((n, p) => n + (p.respondents || []).length, 0);
  const subtitle =
    `Complete petition workflow report   •   ${petitions.length} petition${petitions.length === 1 ? '' : 's'}, ` +
    `${respondentCount} respondent${respondentCount === 1 ? '' : 's'}   •   ${pxFilterText(filters)}   •   ` +
    `Generated ${stamp}${generatedBy ? ` by ${generatedBy}` : ''}`;
  const info = { subtitle };

  const workbook = new ExcelJSLib.Workbook();
  workbook.creator = generatedBy || '17-A Proposals & Status Register';
  workbook.lastModifiedBy = workbook.creator;
  workbook.created = now;
  workbook.modified = now;
  workbook.title = '17-A Proposals & Status Register';

  pxBuildRegisterSheet(workbook, petitions, info);
  pxBuildFlatSheet(workbook, petitions);
  pxBuildHistorySheet(workbook, petitions);
  pxBuildSummarySheet(workbook, petitions, info);
  workbook.views = [{ activeTab: 0 }];
  return workbook;
}

export async function exportPetitionsToExcel({
  search = '',
  district = '',
  status = '',
  proposalStatus = '',
  permissionStatus = '',
  type = '',
  sortBy = '',
  sortOrder = '',
  dateFrom = '',
  dateTo = '',
  dateField = '',
  officer = '',
  officerRole = '',
  department = '',
  subDepartment = ''
} = {}) {
  const params = new URLSearchParams({ all: 'true' });
  if (department) params.set('department', department);
  if (subDepartment) params.set('subDepartment', subDepartment);
  if (search) params.set('search', search);
  if (district) params.set('district', district);
  if (status) params.set('status', status);
  if (proposalStatus) params.set('proposalStatus', proposalStatus);
  if (permissionStatus) params.set('permissionStatus', permissionStatus);
  if (type) params.set('type', type);
  if (sortBy) params.set('sortBy', sortBy);
  if (sortOrder) params.set('sortOrder', sortOrder);
  if (dateFrom) params.set('dateFrom', dateFrom);
  if (dateTo) params.set('dateTo', dateTo);
  if (dateField) params.set('dateField', dateField);
  if (officer) params.set('officer', officer);
  if (officerRole) params.set('officerRole', officerRole);

  const res = await apiFetch(`/petitions?${params.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch petitions');
  const resData = await res.json();
  let petitions = Array.isArray(resData) ? resData : (resData.data || []);

  // Department filter: keep only that department's respondents in the report
  if (department || subDepartment) {
    const norm = (v) => pxTxt(v).replace(/s+/g, ' ').toLowerCase();
    const dep = norm(department);
    const sub = norm(subDepartment);
    petitions = petitions
      .map((p) => ({
        ...p,
        respondents: (p.respondents || []).filter((r) =>
          (!dep || norm(r.department) === dep) && (!sub || norm(r.subDepartment) === sub))
      }))
      .filter((p) => p.respondents.length > 0);
  }

  const workbook = buildPetitionWorkbook(
    ExcelJS,
    petitions,
    { search, district, status, proposalStatus, permissionStatus, type, dateFrom, dateTo, dateField, officer, officerRole, department, subDepartment },
    localStorage.getItem('fullName') || ''
  );

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const deptTag = [department, subDepartment].filter(Boolean).map((v) => v.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)).join('_');
  saveAs(blob, `17-A_Proposals_Status_Register${deptTag ? `_${deptTag}` : ''}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/* ===========================================================================
 *  Department-wise petition export
 *
 *   1. Department Summary  – one row per respondent department with counts; each name links
 *                            to that department's sheet.
 *   2. One sheet per department – the full petition register, showing only the respondents
 *                            who belong to that department.
 *   3. All Respondents (Filterable) – every respondent row, sorted by department.
 *
 *  Department is a respondent-level field, so a petition with respondents from two departments
 *  appears under both (department petition counts can add up to more than the total).
 * ======================================================================== */
const DEPT_UNSPECIFIED = 'Department Not Specified';

const deptName = (v) => pxTxt(v).replace(/\s+/g, ' ') || DEPT_UNSPECIFIED;

function groupPetitionsByDepartment(petitions) {
  const groups = new Map(); // lower-case key -> { name, petitions: [] }
  petitions.forEach((p) => {
    const respondents = p.respondents || [];
    const buckets = new Map();
    if (respondents.length === 0) buckets.set(DEPT_UNSPECIFIED.toLowerCase(), { name: DEPT_UNSPECIFIED, list: [] });
    respondents.forEach((r) => {
      const name = deptName(r.department);
      const key = name.toLowerCase();
      if (!buckets.has(key)) buckets.set(key, { name, list: [] });
      buckets.get(key).list.push(r);
    });
    buckets.forEach(({ name, list }, key) => {
      if (!groups.has(key)) groups.set(key, { name, petitions: [] });
      groups.get(key).petitions.push({ ...p, respondents: list });
    });
  });

  return [...groups.values()]
    .map((g) => {
      const respondents = g.petitions.flatMap((p) => p.respondents);
      const perm = (word) => respondents.filter((r) => pxLower(r.permissionStatus).includes(word)).length;
      return {
        ...g,
        stats: {
          petitions: g.petitions.length,
          respondents: respondents.length,
          accepted: g.petitions.filter((p) => pxLower(p.proposalStatus).includes('accept')).length,
          sentToCa: respondents.filter((r) => r.permissionSentDate).length,
          obtained: perm('obtain'),
          pending: perm('pend'),
          rejected: perm('reject'),
          fir: g.petitions.filter((p) => pxLower(p.peStatus).includes('fir')).length,
          closed: g.petitions.filter((p) => pxLower(p.peStatus).includes('close')).length
        }
      };
    })
    .sort((a, b) => {
      // "Not specified" always last; otherwise busiest department first
      if (a.name === DEPT_UNSPECIFIED) return 1;
      if (b.name === DEPT_UNSPECIFIED) return -1;
      return b.stats.respondents - a.stats.respondents || a.name.localeCompare(b.name);
    });
}

// Excel sheet names: max 31 chars, no \ / ? * [ ] :, unique (case-insensitive)
function deptSheetName(name, index, used) {
  const clean = name.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').replace(/^'+|'+$/g, '').trim();
  let base = `${String(index + 1).padStart(2, '0')} ${clean}`.slice(0, 31).trim();
  let candidate = base;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${n})`;
    candidate = base.slice(0, 31 - suffix.length).trim() + suffix;
    n += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

const DEPT_SUMMARY_COLUMNS = [
  { header: 'Sl No', width: 7, key: null },
  { header: 'Department', width: 56, key: null },
  { header: 'Petitions', width: 12, key: 'petitions' },
  { header: 'Respondents', width: 13, key: 'respondents' },
  { header: 'Proposals Accepted', width: 13, key: 'accepted' },
  { header: 'Sent to CA', width: 12, key: 'sentToCa' },
  { header: 'Permission Obtained', width: 13, key: 'obtained', tone: 'success' },
  { header: 'Permission Pending', width: 13, key: 'pending', tone: 'warning' },
  { header: 'Permission Rejected', width: 13, key: 'rejected', tone: 'danger' },
  { header: 'FIR Registered', width: 12, key: 'fir' },
  { header: 'PE Closed', width: 12, key: 'closed' }
];

function deptBuildSummarySheet(workbook, groups, totals, info) {
  const cols = DEPT_SUMMARY_COLUMNS;
  const last = cols.length;
  const ws = workbook.addWorksheet('Department Summary', {
    properties: { tabColor: { argb: PX.navy } },
    views: [{ state: 'frozen', ySplit: 4, topLeftCell: 'A5', activeCell: 'A5', showGridLines: false }],
    pageSetup: pxPageSetup(9, 'landscape', { printTitlesRow: '4:4' }),
    headerFooter: PX_FOOTER
  });
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });

  pxBanner(ws, 1, last, '17-A PETITIONS — DEPARTMENT-WISE REPORT', { size: 16, height: 32, solid: PX.navy, color: PX.white });
  pxBanner(ws, 2, last, info.subtitle, { size: 10, height: 40, solid: 'FFE8EEF7', color: PX.navy, bold: false, wrap: true });
  pxBanner(ws, 3, last,
    `${totals.petitions} petitions  •  ${totals.respondents} respondents  •  ${groups.length} departments   —   Click a department name to open its sheet.`,
    { size: 10, height: 22, solid: PX.white, color: PX.soft, bold: false, italic: true });

  cols.forEach((c, i) => {
    const cell = ws.getCell(4, i + 1);
    cell.value = c.header;
    cell.font = { name: PX.font, size: 10, bold: true, color: { argb: PX.white } };
    cell.fill = pxFill(PX.navy);
    cell.alignment = { vertical: 'middle', horizontal: i === 1 ? 'left' : 'center', wrapText: true, ...(i === 1 ? { indent: 1 } : {}) };
    cell.border = { left: pxEdge('thin', PX.white), right: pxEdge('thin', PX.white) };
  });
  ws.getRow(4).height = 34;

  const style = (cell, { align = 'center', bold = false, fill = PX.white, fg = PX.ink, underline = false } = {}) => {
    cell.font = { name: PX.font, size: 10, bold, underline, color: { argb: fg } };
    cell.fill = pxFill(fill);
    cell.alignment = { vertical: 'middle', horizontal: align, wrapText: true, ...(align === 'left' ? { indent: 1 } : {}) };
    cell.border = { left: pxEdge('thin', PX.grid), right: pxEdge('thin', PX.grid), top: pxEdge('hair', PX.grid), bottom: pxEdge('hair', PX.grid) };
  };

  let r = 5;
  groups.forEach((g, i) => {
    const fill = i % 2 === 1 ? PX.zebra : PX.white;
    style(ws.getCell(r, 1), { fill }); ws.getCell(r, 1).value = i + 1;
    const nameCell = ws.getCell(r, 2);
    nameCell.value = { text: g.name, hyperlink: `#'${g.sheetName}'!A1` };
    style(nameCell, { align: 'left', bold: true, fill, fg: PX.navy, underline: true });
    cols.slice(2).forEach((c, k) => {
      const cell = ws.getCell(r, 3 + k);
      const v = g.stats[c.key];
      const tone = c.tone && v > 0 ? PX_TONES[c.tone] : null;
      cell.value = v;
      cell.numFmt = '#,##0';
      style(cell, { fill: tone ? tone.bg : fill, fg: tone ? tone.fg : (v ? PX.ink : PX.muted), bold: c.key === 'respondents' });
    });
    ws.getRow(r).height = Math.max(20, pxLines(g.name, cols[1].width) * PX_LINE + 7);
    r += 1;
  });

  if (groups.length > 0) {
    const end = r - 1;
    style(ws.getCell(r, 1), { bold: true, fill: 'FFD9E5F3' });
    style(ws.getCell(r, 2), { align: 'left', bold: true, fill: 'FFD9E5F3' });
    ws.getCell(r, 2).value = 'Total (all departments)';
    cols.slice(2).forEach((c, k) => {
      const col = 3 + k;
      const letter = String.fromCharCode(64 + col);
      const cell = ws.getCell(r, col);
      cell.value = { formula: `SUM(${letter}5:${letter}${end})`, result: groups.reduce((n, g) => n + g.stats[c.key], 0) };
      cell.numFmt = '#,##0';
      style(cell, { bold: true, fill: 'FFD9E5F3' });
    });
    ws.getRow(r).height = 22;
    r += 2;
    ws.mergeCells(r, 1, r, last);
    const note = ws.getCell(r, 1);
    note.value = 'Note: Department is recorded per respondent. A petition with respondents from more than one department is counted under each of those departments, so the Petitions column can add up to more than the total number of petitions.';
    note.font = { name: PX.font, size: 9, italic: true, color: { argb: PX.soft } };
    note.alignment = { vertical: 'top', horizontal: 'left', wrapText: true, indent: 1 };
    ws.getRow(r).height = 30;
  } else {
    ws.mergeCells(5, 1, 5, last);
    const cell = ws.getCell(5, 1);
    cell.value = 'No petition records match the selected filters.';
    cell.font = { name: PX.font, size: 12, italic: true, color: { argb: PX.soft } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(5).height = 40;
  }
  return ws;
}

function deptBuildDepartmentSheet(workbook, g, info) {
  const lastCol = PX_COLUMNS.length;
  const ws = workbook.addWorksheet(g.sheetName, {
    properties: { tabColor: { argb: 'FF2E6F8E' } },
    views: [{ state: 'frozen', xSplit: 3, ySplit: 4, topLeftCell: 'D5', activeCell: 'A1' }],
    pageSetup: pxPageSetup(8, 'landscape', { printTitlesRow: '3:4' }),
    headerFooter: PX_FOOTER
  });
  pxApplyWidths(ws, PX_COLUMNS);

  pxBanner(ws, 1, lastCol, g.name.toUpperCase(), { size: 16, height: 32, solid: PX.navy, color: PX.white });
  const s = g.stats;
  pxBanner(ws, 2, lastCol,
    `${s.petitions} petition${s.petitions === 1 ? '' : 's'}  •  ${s.respondents} respondent${s.respondents === 1 ? '' : 's'}  •  ` +
    `Permission: ${s.obtained} obtained, ${s.pending} pending, ${s.rejected} rejected  •  ${info.filterText}  •  Generated ${info.stamp}`,
    { size: 10, height: 24, solid: 'FFE8EEF7', color: PX.navy, bold: false, wrap: true });
  // Back-link to the summary in the top-left banner cell's neighbour would be hidden by the merge,
  // so put it in the banner itself.
  ws.getCell(1, 1).value = { text: `${g.name.toUpperCase()}      ‹ Back to Department Summary`, hyperlink: "#'Department Summary'!A1" };
  pxSectionBand(ws, 3);
  pxColumnHeaders(ws, 4);

  let row = 5;
  g.petitions.forEach((p, i) => { row = pxWritePetition(ws, row, p, i, { merge: true, blankDash: true }); });
  return ws;
}

function deptBuildFlatSheet(workbook, groups) {
  const cols = [{ header: 'Department (Group)', width: 34 }, ...PX_COLUMNS];
  const ws = workbook.addWorksheet('All Respondents (Filterable)', {
    properties: { tabColor: { argb: 'FF3B7D4F' } },
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1, topLeftCell: 'B2', activeCell: 'A2' }],
    pageSetup: pxPageSetup(8, 'landscape', { printTitlesRow: '1:1' }),
    headerFooter: PX_FOOTER
  });
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
  cols.forEach((c, i) => {
    const cell = ws.getCell(1, i + 1);
    cell.value = c.header;
    cell.font = { name: PX.font, size: 10, bold: true, color: { argb: i === 0 ? PX.white : PX.ink } };
    cell.fill = pxFill(i === 0 ? PX.navy : PX_SECTIONS[c.section].tint);
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { left: pxEdge('thin', PX.grid), right: pxEdge('thin', PX.grid), bottom: pxEdge('medium', PX.edge) };
  });
  ws.getRow(1).height = 36;

  let row = 2;
  let sl = 0;
  groups.forEach((g) => {
    g.petitions.forEach((p) => {
      const respondents = p.respondents.length ? p.respondents : [null];
      sl += 1;
      respondents.forEach((r, j) => {
        const ctx = { index: sl, respIndex: j, blankDash: false };
        const values = [g.name, ...PX_COLUMNS.map((c) => c.get(p, r, ctx))];
        values.forEach((v, i) => {
          const cell = ws.getCell(row, i + 1);
          const empty = v === null || v === undefined || v === '';
          cell.value = empty ? null : v;
          if (i > 0 && cols[i].kind === 'date' && !empty) cell.numFmt = 'dd-mmm-yyyy';
          cell.font = { name: PX.font, size: 10, bold: i === 0 };
          cell.alignment = { vertical: 'top', horizontal: cols[i].align || 'left', wrapText: true };
          cell.border = { left: pxEdge('thin', PX.grid), right: pxEdge('thin', PX.grid), bottom: pxEdge('hair', PX.grid) };
        });
        row += 1;
      });
    });
  });
  if (row > 2) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

export function buildDepartmentWiseWorkbook(ExcelJSLib, petitions, filters = {}, generatedBy = '') {
  const now = new Date();
  const stamp = `${now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}, ${now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
  const filterText = pxFilterText(filters);
  const groups = groupPetitionsByDepartment(petitions);
  const used = new Set(['department summary', 'all respondents (filterable)']);
  groups.forEach((g, i) => { g.sheetName = deptSheetName(g.name, i, used); });

  const totals = {
    petitions: petitions.length,
    respondents: petitions.reduce((n, p) => n + (p.respondents || []).length, 0)
  };
  const info = {
    stamp,
    filterText,
    subtitle: `Department-wise petition report   •   ${filterText}   •   Generated ${stamp}${generatedBy ? ` by ${generatedBy}` : ''}`
  };

  const workbook = new ExcelJSLib.Workbook();
  workbook.creator = generatedBy || '17-A Proposals & Status Register';
  workbook.lastModifiedBy = workbook.creator;
  workbook.created = now;
  workbook.modified = now;
  workbook.title = '17-A Petitions — Department-wise Report';

  deptBuildSummarySheet(workbook, groups, totals, info);
  groups.forEach((g) => deptBuildDepartmentSheet(workbook, g, info));
  if (groups.length) deptBuildFlatSheet(workbook, groups);
  workbook.views = [{ activeTab: 0 }];
  return workbook;
}

/** Department-wise Excel for the petitions dashboard. `district` = name or ''; `timeframe` = all|30d|90d|1y */
export async function exportPetitionsDepartmentWise({ district = '', timeframe = 'all' } = {}) {
  const params = new URLSearchParams({ all: 'true' });
  if (district) params.set('district', district);
  let dateFrom = '';
  const days = { '30d': 30, '90d': 90, '1y': 365 }[timeframe];
  if (days) {
    dateFrom = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    params.set('dateFrom', dateFrom);
    params.set('dateField', 'createdAt');
  }

  const res = await apiFetch(`/petitions?${params.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch petitions');
  const resData = await res.json();
  const petitions = Array.isArray(resData) ? resData : (resData.data || []);

  const workbook = buildDepartmentWiseWorkbook(
    ExcelJS,
    petitions,
    { district, dateFrom, dateField: 'createdAt' },
    localStorage.getItem('fullName') || ''
  );
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const scope = district ? `_${district.replace(/[^A-Za-z0-9]+/g, '_')}` : '';
  saveAs(blob, `17-A_Petitions_Department_Wise${scope}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  return { petitions: petitions.length };
}

// type 'all' (All Officers) exports officers and staff together, district by district in order of
// rank; 'staff' only the staff (PSI, ASI, CHC, CPC…); none the officers only
export async function exportOfficersToExcel({ search = '', districtId = '', designation = '', rank = '', postStatus = '', type = '' } = {}) {
  const isStaff = type === 'staff';
  const withStaff = type === 'all';
  const params = new URLSearchParams({ all: 'true' });
  if (type) params.set('type', type);
  if (search) params.set('search', search);
  if (districtId) params.set('districtId', districtId);
  if (designation) params.set('designation', designation);
  if (rank) params.set('rank', rank);
  if (postStatus) params.set('postStatus', postStatus);

  const res = await apiFetch(`/officers?${params.toString()}`, {  });
  if (!res.ok) throw new Error('Failed to fetch officers');
  const { data: officers } = await res.json();

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'System Admin';
  workbook.created = new Date();
  
  const sheet = workbook.addWorksheet(isStaff ? 'Staff' : 'Officers', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.5, right: 0.5, top: 0.75, bottom: 0.75, header: 0.3, footer: 0.3 },
      horizontalCentered: true
    },
    headerFooter: {
      firstFooter: `&L17-A ${isStaff ? 'Staff' : 'Officers'} Register&RPage &P of &N`,
      evenFooter: `&L17-A ${isStaff ? 'Staff' : 'Officers'} Register&RPage &P of &N`,
      oddFooter: `&L17-A ${isStaff ? 'Staff' : 'Officers'} Register&RPage &P of &N`
    }
  });

  // TITLE ROWS
  sheet.mergeCells('A1:Q1');
  const title1 = sheet.getCell('A1');
  title1.value = isStaff ? '17-A STAFF REGISTER' : '17-A OFFICERS REGISTER';
  title1.font = { name: 'Aptos', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  title1.alignment = { horizontal: 'center', vertical: 'middle' };
  title1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } }; 

  sheet.mergeCells('A2:Q2');
  const title2 = sheet.getCell('A2');
  title2.value = isStaff ? 'Staff Report (PSI · ASI · CHC · CPC)' : withStaff ? 'Officers & Staff Report (SP · DySP · PI · PSI · ASI · CHC · CPC)' : 'Officers Report';
  title2.font = { name: 'Aptos', size: 14, bold: true, color: { argb: 'FF1F4E78' } };
  title2.alignment = { horizontal: 'center', vertical: 'middle' };
  title2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-');
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  sheet.mergeCells('A3:Q3');
  const title3 = sheet.getCell('A3');
  title3.value = `Generated Date: ${dateStr} ${timeStr}`;
  title3.font = { name: 'Aptos', size: 11, italic: true };
  title3.alignment = { horizontal: 'center', vertical: 'middle' };
  title3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };

  // SUMMARY SECTION
  sheet.mergeCells('B5:C5');
  sheet.getCell('B5').value = isStaff ? 'Total Staff' : withStaff ? 'Total Records' : 'Total Officers';
  sheet.getCell('B5').font = { name: 'Aptos', size: 11, bold: true };
  sheet.getCell('B5').alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getCell('B5').border = { top: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'}, bottom: {style:'thin'} };
  sheet.getCell('B5').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };

  sheet.mergeCells('B6:C6');
  sheet.getCell('B6').value = officers.length;
  sheet.getCell('B6').font = { name: 'Aptos', size: 14, bold: true };
  sheet.getCell('B6').alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getCell('B6').border = { top: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'}, bottom: {style:'thin'} };

  // TABLE HEADERS
  const columns = [
    { header: 'Sl No', key: 'sl', width: 8 },
    { header: 'District', key: 'district', width: 18 },
    { header: isStaff || withStaff ? 'Name' : 'Officer Name', key: 'officerName', width: 25 },
    { header: 'Designation', key: 'designation', width: 25 },
    { header: 'Govt (CUG) Mobile', key: 'mobile', width: 22 },
    { header: 'KGID Number', key: 'kgidNumber', width: 16 },
    { header: 'Date of Joined to Dept (Appointment to Service)', key: 'dateOfJoiningDept', width: 26 },
    { header: 'Training District', key: 'trainingPlace', width: 22 },
    { header: 'Training Period', key: 'trainingPeriod', width: 24 },
    { header: 'Native District', key: 'nativePlace', width: 18 },
    { header: 'Education & Qualification', key: 'educationQualification', width: 26 },
    { header: 'Reporting Present Office Date', key: 'reportingDate', width: 24 },
    { header: 'Personal Mobile', key: 'personalMobile', width: 16 },
    { header: 'Present Address', key: 'presentAddress', width: 30 },
    { header: 'Permanent Address', key: 'permanentAddress', width: 30 },
    { header: 'Previous Working Places', key: 'previousPlaces', width: 35 },
    { header: 'Remarks', key: 'remarks', width: 25 }
  ];

  columns.forEach((col, idx) => {
    const column = sheet.getColumn(idx + 1);
    column.key = col.key;
    column.width = col.width;
  });

  const formatDate = (dateString) => {
    if (!dateString) return '';
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-');
  };

  const rows = [];
  if (officers.length === 0) {
    sheet.mergeCells('A8:Q8');
    sheet.getCell('A8').value = isStaff ? 'No staff records available.' : 'No officer records available.';
    sheet.getCell('A8').font = { name: 'Aptos', size: 12, italic: true };
    sheet.getCell('A8').alignment = { horizontal: 'center', vertical: 'middle' };
  } else {
    const headerRow = sheet.getRow(8);
    headerRow.values = columns.map(c => c.header);
    headerRow.height = 30;

    headerRow.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
      cell.font = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } }
      };
    });

    officers.forEach((o, idx) => {
      const trainingPeriod = (o.trainingFromDate || o.trainingToDate)
        ? `${formatDate(o.trainingFromDate) || '—'} to ${formatDate(o.trainingToDate) || '—'}`
        : '';
      rows.push({
        sl: idx + 1,
        district: o.district?.name || '',
        officerName: o.name,
        designation: o.designation || '',
        mobile: o.mobile || '',
        kgidNumber: o.kgidNumber || '',
        dateOfJoiningDept: formatDate(o.dateOfJoiningDept),
        trainingPlace: o.trainingPlace || '',
        trainingPeriod,
        nativePlace: o.nativePlace || '',
        educationQualification: o.educationQualification || '',
        reportingDate: formatDate(o.reportingDate),
        personalMobile: o.personalMobile || '',
        presentAddress: o.presentAddress || '',
        previousPlaces: (o.previousPlaces || [])
          .map(p => {
            const parts = [p.designation, p.policeStation, p.district].filter(Boolean);
            const label = parts.length > 0 ? parts.join(', ') : (p.place || '—');
            const fromStr = p.fromDate ? formatDate(p.fromDate) : p.fromYear;
            const toStr = p.toDate ? formatDate(p.toDate) : p.toYear;
            const dur = fromStr || toStr ? ` (${fromStr || ''}${toStr ? ' - ' + toStr : ''})` : '';
            return `${label}${dur}`;
          })
          .join('\n'),
        remarks: o.remarks || ''
      });
    });

    const addedRows = sheet.addRows(rows);

    addedRows.forEach((row, index) => {
      row.height = 25;
      const isEven = index % 2 === 0;
      const rowFill = isEven ? 'FFFFFFFF' : 'FFF2F2F2';

      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        cell.font = { name: 'Aptos', size: 11 };
        
        let alignHoriz = 'center';
        if ([2, 3, 4, 8, 10, 11, 14, 15, 16, 17].includes(colNumber)) {
          alignHoriz = 'left';
        }
        
        let wrap = false;
        if ([14, 15, 16, 17].includes(colNumber)) {
          wrap = true;
        }

        cell.alignment = { horizontal: alignHoriz, vertical: 'middle', wrapText: wrap };

        cell.border = {
          top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
          left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
          bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } },
          right: { style: 'thin', color: { argb: 'FFBFBFBF' } }
        };

        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
      });
    });

    sheet.autoFilter = {
      from: { row: 8, column: 1 },
      to: { row: 8, column: 17 }
    };
  }

  sheet.views = [
    { state: 'frozen', xSplit: 0, ySplit: 8, topLeftCell: 'A9' }
  ];

  if (officers.length > 0) {
    columns.forEach((col, i) => {
      const colNum = i + 1;
      let maxLen = col.width;
      sheet.getColumn(colNum).eachCell({ includeEmpty: false }, (cell, rowNumber) => {
        if (rowNumber > 8 && cell.value) {
          const valLen = cell.value.toString().length;
          if (valLen > maxLen) {
            maxLen = Math.min(valLen + 2, 40); 
          }
        }
      });
      sheet.getColumn(colNum).width = maxLen;
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const fileName = `17-A_${isStaff ? 'Staff' : 'Officers'}_Register_${now.toISOString().slice(0, 10)}.xlsx`;
  saveAs(blob, fileName);
}

export async function exportDistrictProposalsStatisticsExcel({
  districtStats = [],
  totals = {},
  historicalYears = [],
  focusYear = 2026,
  isAllYears = false
} = {}) {
  const isAll = Boolean(isAllYears || focusYear === 'ALL' || String(focusYear).toLowerCase().includes('all'));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Karnataka Lokayukta Police';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('17-A Statistics', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 }
    }
  });

  const borderStyle = {
    top: { style: 'thin', color: { argb: 'FF000000' } },
    left: { style: 'thin', color: { argb: 'FF000000' } },
    bottom: { style: 'thin', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FF000000' } }
  };

  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  const totalFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAECEF' } };

  const PE_STATUS_COLUMNS = [
    'Registered FIR',
    'Register FIR',
    'PE Pending',
    'Recommended to DE',
    'Close',
    'High Court Stay'
  ];

  const numHist = historicalYears.length;
  const startHistCol = 3; // Column C
  const endHistCol = startHistCol + numHist - 1;
  const startFocusCol = endHistCol + 1;
  const endFocusCol = startFocusCol + 4; // 5 columns: Total Rec, Not Sent, Sent, Back to Dist, Pending CA
  const startPeCol = endFocusCol + 1;
  const endPeCol = startPeCol + PE_STATUS_COLUMNS.length - 1; // 6 columns
  const totalCols = endPeCol;

  // Set Column Widths
  sheet.getColumn(1).width = 8;
  sheet.getColumn(2).width = 24;
  for (let i = 0; i < numHist; i++) {
    sheet.getColumn(startHistCol + i).width = 8;
  }
  sheet.getColumn(startFocusCol).width = 16;
  sheet.getColumn(startFocusCol + 1).width = 15;
  sheet.getColumn(startFocusCol + 2).width = 15;
  sheet.getColumn(startFocusCol + 3).width = 16;
  sheet.getColumn(startFocusCol + 4).width = 15;

  sheet.getColumn(startPeCol).width = 16;
  sheet.getColumn(startPeCol + 1).width = 15;
  sheet.getColumn(startPeCol + 2).width = 15;
  sheet.getColumn(startPeCol + 3).width = 18;
  sheet.getColumn(startPeCol + 4).width = 12;
  sheet.getColumn(startPeCol + 5).width = 16;

  // Row 1: Merged Group Headers
  // Merge Sl. No (A1:A2)
  sheet.mergeCells(1, 1, 2, 1);
  const cellA1 = sheet.getCell(1, 1);
  cellA1.value = 'Sl. No';
  cellA1.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  cellA1.font = { name: 'Arial', size: 10, bold: true };
  cellA1.fill = headerFill;

  // Merge Dist (B1:B2)
  sheet.mergeCells(1, 2, 2, 2);
  const cellB1 = sheet.getCell(1, 2);
  cellB1.value = 'Dist';
  cellB1.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  cellB1.font = { name: 'Arial', size: 10, bold: true };
  cellB1.fill = headerFill;

  // Merge "17-A Proposals" (C1 to endHistCol)
  sheet.mergeCells(1, startHistCol, 1, endHistCol);
  const cellHistGroup = sheet.getCell(1, startHistCol);
  cellHistGroup.value = isAll
    ? (historicalYears.length > 0 ? `17-A Proposals by Year (${historicalYears[0]} - ${historicalYears[historicalYears.length - 1]})` : '17-A Proposals by Year')
    : (historicalYears.length > 0 ? `17-A Proposals (${historicalYears[0]} - ${historicalYears[historicalYears.length - 1]})` : '17-A Proposals');
  cellHistGroup.alignment = { horizontal: 'center', vertical: 'middle' };
  cellHistGroup.font = { name: 'Arial', size: 10, bold: true };
  cellHistGroup.fill = headerFill;

  // Merge CA Dispatch & Status (startFocusCol to endFocusCol)
  sheet.mergeCells(1, startFocusCol, 1, endFocusCol);
  const cellFocusGroup = sheet.getCell(1, startFocusCol);
  cellFocusGroup.value = isAll ? 'CA Proposals & Dispatch Status' : `${focusYear} CA Proposals & Dispatch`;
  cellFocusGroup.alignment = { horizontal: 'center', vertical: 'middle' };
  cellFocusGroup.font = { name: 'Arial', size: 10, bold: true };
  cellFocusGroup.fill = headerFill;

  // Merge Preliminary Enquiry (PE) Status (startPeCol to endPeCol)
  sheet.mergeCells(1, startPeCol, 1, endPeCol);
  const cellPeGroup = sheet.getCell(1, startPeCol);
  cellPeGroup.value = 'Preliminary Enquiry (PE) Status';
  cellPeGroup.alignment = { horizontal: 'center', vertical: 'middle' };
  cellPeGroup.font = { name: 'Arial', size: 10, bold: true };
  cellPeGroup.fill = headerFill;

  // Row 2: Sub-headers
  historicalYears.forEach((y, i) => {
    const cell = sheet.getCell(2, startHistCol + i);
    cell.value = y;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.fill = headerFill;
  });

  const focusHeaders = [
    'Total Proposals Received at HQ',
    'Not Sent to CA',
    'Proposals Sent to CA',
    'Proposals sent back to Dist',
    'Pending with CA',
    ...PE_STATUS_COLUMNS
  ];

  focusHeaders.forEach((title, i) => {
    const cell = sheet.getCell(2, startFocusCol + i);
    cell.value = title;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.fill = headerFill;
  });

  sheet.getRow(1).height = 24;
  sheet.getRow(2).height = 42;

  // Apply borders to header cells
  for (let r = 1; r <= 2; r++) {
    for (let c = 1; c <= totalCols; c++) {
      sheet.getCell(r, c).border = borderStyle;
    }
  }

  // Row 3 onwards: Data rows
  let curRow = 3;
  districtStats.forEach(d => {
    sheet.getCell(curRow, 1).value = d.slNo;
    sheet.getCell(curRow, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.getCell(curRow, 2).value = d.district;
    sheet.getCell(curRow, 2).alignment = { horizontal: 'left', vertical: 'middle' };

    historicalYears.forEach((y, i) => {
      const val = d.historical ? (d.historical[y] || 0) : 0;
      const cell = sheet.getCell(curRow, startHistCol + i);
      cell.value = val === 0 ? '' : val;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    const fVals = [
      d.totalReceivedAtHq,
      d.notSentToCA,
      d.proposalsSentToCA,
      d.proposalsSentBackToDist,
      d.pendingWithCA,
      d.peBreakdown?.['Registered FIR'],
      d.peBreakdown?.['Register FIR'],
      d.peBreakdown?.['PE Pending'],
      d.peBreakdown?.['Recommended to DE'],
      d.peBreakdown?.['Close'],
      d.peBreakdown?.['High Court Stay']
    ];

    fVals.forEach((val, i) => {
      const cell = sheet.getCell(curRow, startFocusCol + i);
      cell.value = (val === 0 || val == null) ? '' : val;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    for (let c = 1; c <= totalCols; c++) {
      const cell = sheet.getCell(curRow, c);
      cell.border = borderStyle;
      cell.font = { name: 'Arial', size: 9.5 };
    }

    sheet.getRow(curRow).height = 20;
    curRow++;
  });

  // Total Row
  sheet.mergeCells(curRow, 1, curRow, 2);
  const totalLabel = sheet.getCell(curRow, 1);
  totalLabel.value = 'TOTAL';
  totalLabel.alignment = { horizontal: 'center', vertical: 'middle' };
  totalLabel.font = { name: 'Arial', size: 10, bold: true };
  totalLabel.fill = totalFill;

  historicalYears.forEach((y, i) => {
    const cell = sheet.getCell(curRow, startHistCol + i);
    const val = totals.historical ? (totals.historical[y] || 0) : 0;
    cell.value = val;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.fill = totalFill;
  });

  const totFocusVals = [
    totals.totalReceivedAtHq || 0,
    totals.notSentToCA || 0,
    totals.proposalsSentToCA || 0,
    totals.proposalsSentBackToDist || 0,
    totals.pendingWithCA || 0,
    totals.peBreakdown?.['Registered FIR'] || 0,
    totals.peBreakdown?.['Register FIR'] || 0,
    totals.peBreakdown?.['PE Pending'] || 0,
    totals.peBreakdown?.['Recommended to DE'] || 0,
    totals.peBreakdown?.['Close'] || 0,
    totals.peBreakdown?.['High Court Stay'] || 0
  ];

  totFocusVals.forEach((val, i) => {
    const cell = sheet.getCell(curRow, startFocusCol + i);
    cell.value = val;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.fill = totalFill;
  });

  for (let c = 1; c <= totalCols; c++) {
    sheet.getCell(curRow, c).border = {
      top: { style: 'thin', color: { argb: 'FF000000' } },
      left: { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'double', color: { argb: 'FF000000' } },
      right: { style: 'thin', color: { argb: 'FF000000' } }
    };
  }
  sheet.getRow(curRow).height = 22;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const cleanYear = isAll ? 'All_Years' : String(focusYear).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `17-A_District_Proposals_Statistics_${cleanYear}.xlsx`;
  saveAs(blob, fileName);
}

export async function exportDistrictRespondentsStatisticsExcel({
  districtStats = [],
  totals = {},
  historicalYears = [],
  focusYear = 2026,
  isAllYears = false
} = {}) {
  const isAll = Boolean(isAllYears || focusYear === 'ALL' || String(focusYear).toLowerCase().includes('all'));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Karnataka Lokayukta Police';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Respondents Statistics', {
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 }
    }
  });

  const borderStyle = {
    top: { style: 'thin', color: { argb: 'FF000000' } },
    left: { style: 'thin', color: { argb: 'FF000000' } },
    bottom: { style: 'thin', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FF000000' } }
  };

  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
  const totalFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAECEF' } };

  const PE_STATUS_COLUMNS = [
    'Registered FIR',
    'Register FIR',
    'PE Pending',
    'Recommended to DE',
    'Close',
    'High Court Stay'
  ];

  const numHist = historicalYears.length;
  const startHistCol = 3; // Column C
  const endHistCol = startHistCol + numHist - 1;
  const startFocusCol = endHistCol + 1;
  const endFocusCol = startFocusCol + 6; // 7 columns: Total, Not Sent, Sent, Back to Dist, Pending CA, Obtained, Rejected
  const startPeCol = endFocusCol + 1;
  const endPeCol = startPeCol + PE_STATUS_COLUMNS.length - 1; // 6 columns
  const totalCols = endPeCol;

  // Set Column Widths
  sheet.getColumn(1).width = 8;
  sheet.getColumn(2).width = 24;
  for (let i = 0; i < numHist; i++) {
    sheet.getColumn(startHistCol + i).width = 8;
  }
  sheet.getColumn(startFocusCol).width = 16;
  sheet.getColumn(startFocusCol + 1).width = 15;
  sheet.getColumn(startFocusCol + 2).width = 15;
  sheet.getColumn(startFocusCol + 3).width = 16;
  sheet.getColumn(startFocusCol + 4).width = 15;
  sheet.getColumn(startFocusCol + 5).width = 16;
  sheet.getColumn(startFocusCol + 6).width = 16;

  sheet.getColumn(startPeCol).width = 16;
  sheet.getColumn(startPeCol + 1).width = 15;
  sheet.getColumn(startPeCol + 2).width = 15;
  sheet.getColumn(startPeCol + 3).width = 18;
  sheet.getColumn(startPeCol + 4).width = 12;
  sheet.getColumn(startPeCol + 5).width = 16;

  // Row 1: Merged Group Headers
  sheet.mergeCells(1, 1, 2, 1);
  const cellA1 = sheet.getCell(1, 1);
  cellA1.value = 'Sl. No';
  cellA1.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  cellA1.font = { name: 'Arial', size: 10, bold: true };
  cellA1.fill = headerFill;

  sheet.mergeCells(1, 2, 2, 2);
  const cellB1 = sheet.getCell(1, 2);
  cellB1.value = 'Dist';
  cellB1.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  cellB1.font = { name: 'Arial', size: 10, bold: true };
  cellB1.fill = headerFill;

  sheet.mergeCells(1, startHistCol, 1, endHistCol);
  const cellHistGroup = sheet.getCell(1, startHistCol);
  cellHistGroup.value = isAll
    ? (historicalYears.length > 0 ? `Respondents by Year (${historicalYears[0]} - ${historicalYears[historicalYears.length - 1]})` : 'Respondents by Year')
    : (historicalYears.length > 0 ? `Respondents (${historicalYears[0]} - ${historicalYears[historicalYears.length - 1]})` : 'Respondents');
  cellHistGroup.alignment = { horizontal: 'center', vertical: 'middle' };
  cellHistGroup.font = { name: 'Arial', size: 10, bold: true };
  cellHistGroup.fill = headerFill;

  sheet.mergeCells(1, startFocusCol, 1, endFocusCol);
  const cellFocusGroup = sheet.getCell(1, startFocusCol);
  cellFocusGroup.value = isAll ? 'CA Sanction Status (Per Respondent)' : `${focusYear} CA Sanction Status (Per Respondent)`;
  cellFocusGroup.alignment = { horizontal: 'center', vertical: 'middle' };
  cellFocusGroup.font = { name: 'Arial', size: 10, bold: true };
  cellFocusGroup.fill = headerFill;

  sheet.mergeCells(1, startPeCol, 1, endPeCol);
  const cellPeGroup = sheet.getCell(1, startPeCol);
  cellPeGroup.value = 'Preliminary Enquiry (PE) Status';
  cellPeGroup.alignment = { horizontal: 'center', vertical: 'middle' };
  cellPeGroup.font = { name: 'Arial', size: 10, bold: true };
  cellPeGroup.fill = headerFill;

  // Row 2: Sub-headers
  historicalYears.forEach((y, i) => {
    const cell = sheet.getCell(2, startHistCol + i);
    cell.value = y;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.fill = headerFill;
  });

  const focusHeaders = [
    'Total Respondents',
    'Not Sent to CA',
    'Sent to CA',
    'Back to Dist',
    'Pending CA',
    'Obtained',
    'Rejected',
    ...PE_STATUS_COLUMNS
  ];

  focusHeaders.forEach((title, i) => {
    const cell = sheet.getCell(2, startFocusCol + i);
    cell.value = title;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.fill = headerFill;
  });

  sheet.getRow(1).height = 24;
  sheet.getRow(2).height = 42;

  for (let r = 1; r <= 2; r++) {
    for (let c = 1; c <= totalCols; c++) {
      sheet.getCell(r, c).border = borderStyle;
    }
  }

  // Row 3 onwards: Data rows
  let curRow = 3;
  districtStats.forEach(d => {
    sheet.getCell(curRow, 1).value = d.slNo;
    sheet.getCell(curRow, 1).alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.getCell(curRow, 2).value = d.district;
    sheet.getCell(curRow, 2).alignment = { horizontal: 'left', vertical: 'middle' };

    historicalYears.forEach((y, i) => {
      const val = d.historical ? (d.historical[y] || 0) : 0;
      const cell = sheet.getCell(curRow, startHistCol + i);
      cell.value = val === 0 ? '' : val;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    const fVals = [
      d.totalRespondents,
      d.notSentToCA,
      d.sentToCA,
      d.backToDist,
      d.pendingWithCA,
      d.obtained,
      d.rejected,
      d.peBreakdown?.['Registered FIR'],
      d.peBreakdown?.['Register FIR'],
      d.peBreakdown?.['PE Pending'],
      d.peBreakdown?.['Recommended to DE'],
      d.peBreakdown?.['Close'],
      d.peBreakdown?.['High Court Stay']
    ];

    fVals.forEach((val, i) => {
      const cell = sheet.getCell(curRow, startFocusCol + i);
      cell.value = (val === 0 || val == null) ? '' : val;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    for (let c = 1; c <= totalCols; c++) {
      const cell = sheet.getCell(curRow, c);
      cell.border = borderStyle;
      cell.font = { name: 'Arial', size: 9.5 };
    }

    sheet.getRow(curRow).height = 20;
    curRow++;
  });

  // Total Row
  sheet.mergeCells(curRow, 1, curRow, 2);
  const totalLabel = sheet.getCell(curRow, 1);
  totalLabel.value = 'TOTAL';
  totalLabel.alignment = { horizontal: 'center', vertical: 'middle' };
  totalLabel.font = { name: 'Arial', size: 10, bold: true };
  totalLabel.fill = totalFill;

  historicalYears.forEach((y, i) => {
    const cell = sheet.getCell(curRow, startHistCol + i);
    const val = totals.historical ? (totals.historical[y] || 0) : 0;
    cell.value = val;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.fill = totalFill;
  });

  const totFocusVals = [
    totals.totalRespondents || 0,
    totals.notSentToCA || 0,
    totals.sentToCA || 0,
    totals.backToDist || 0,
    totals.pendingWithCA || 0,
    totals.obtained || 0,
    totals.rejected || 0,
    totals.peBreakdown?.['Registered FIR'] || 0,
    totals.peBreakdown?.['Register FIR'] || 0,
    totals.peBreakdown?.['PE Pending'] || 0,
    totals.peBreakdown?.['Recommended to DE'] || 0,
    totals.peBreakdown?.['Close'] || 0,
    totals.peBreakdown?.['High Court Stay'] || 0
  ];

  totFocusVals.forEach((val, i) => {
    const cell = sheet.getCell(curRow, startFocusCol + i);
    cell.value = val;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.fill = totalFill;
  });

  for (let c = 1; c <= totalCols; c++) {
    sheet.getCell(curRow, c).border = {
      top: { style: 'thin', color: { argb: 'FF000000' } },
      left: { style: 'thin', color: { argb: 'FF000000' } },
      bottom: { style: 'double', color: { argb: 'FF000000' } },
      right: { style: 'thin', color: { argb: 'FF000000' } }
    };
  }
  sheet.getRow(curRow).height = 22;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const cleanYear = isAll ? 'All_Years' : String(focusYear).replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `17-A_District_Respondents_Statistics_${cleanYear}.xlsx`;
  saveAs(blob, fileName);
}

/* ===========================================================================
 *  Tabular module reports (officer / court case matrices and registers)
 *  Each sheet: title band, generated stamp, table with optional totals row.
 *  `extraSheets` adds further sheets ({ sheetName, reportTitle, columns, rows, totalsRow }) to the same workbook.
 * ======================================================================== */
export async function exportTabularReportExcel({
  bannerTitle = 'KARNATAKA LOKAYUKTA · OFFICERS REGISTER',
  reportTitle,
  sheetName = 'Officer Report',
  scopeLabel = 'State-wide',
  columns,
  rows,
  totalsRow = null,
  extraSheets = [],
  fileSlug = 'Officer_Report',
  fileNamePrefix = '17-A_',
  freezeColumns = 1
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = localStorage.getItem('fullName') || 'System';
  workbook.created = new Date();

  const now = new Date();
  const stamp = `${now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-')} ${now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
  const thin = (argb) => ({ style: 'thin', color: { argb } });
  const box = (argb) => ({ top: thin(argb), left: thin(argb), bottom: thin(argb), right: thin(argb) });

  const buildSheet = ({ sheetName: name, reportTitle: title, columns: cols, rows: records, totalsRow: totals = null, freezeColumns: freezeCols = freezeColumns }) => {
    const sheet = workbook.addWorksheet(name.slice(0, 31), {
      pageSetup: {
        paperSize: 9,
        orientation: cols.length > 8 ? 'landscape' : 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
        horizontalCentered: true
      },
      headerFooter: {
        oddFooter: `&L${title}&RPage &P of &N`
      }
    });

    const lastCol = cols.length;
    const band = (rowNo, value, font, fill) => {
      sheet.mergeCells(rowNo, 1, rowNo, lastCol);
      const cell = sheet.getCell(rowNo, 1);
      cell.value = value;
      cell.font = { name: 'Aptos', ...font };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
      sheet.getRow(rowNo).height = rowNo === 1 ? 26 : 20;
    };

    band(1, bannerTitle, { size: 15, bold: true, color: { argb: 'FFFFFFFF' } }, 'FF000E89');
    band(2, title, { size: 13, bold: true, color: { argb: 'FF000E89' } }, 'FFD9E1F2');
    band(3, `Jurisdiction: ${scopeLabel}   ·   Generated: ${stamp}`, { size: 10.5, italic: true }, 'FFD9E1F2');

    const HEADER_ROW = 5;
    // Row 4: section bands over the columns that share a `group` (as the sections of the form)
    if (cols.some(c => c.group)) {
      let start = 0;
      cols.forEach((c, i) => {
        const next = cols[i + 1];
        if (next && next.group === c.group) return;
        if (c.group) {
          if (i > start) sheet.mergeCells(4, start + 1, 4, i + 1);
          const cell = sheet.getCell(4, start + 1);
          cell.value = c.group;
          cell.font = { name: 'Aptos', size: 10.5, bold: true, color: { argb: 'FF000E89' } };
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.groupFill || 'FFE8EEF9' } };
          cell.border = box('FF000000');
        }
        start = i + 1;
      });
      sheet.getRow(4).height = 22;
    }
    const header = sheet.getRow(HEADER_ROW);
    header.values = cols.map(c => c.header);
    header.height = 32;
    header.eachCell(cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
      cell.font = { name: 'Aptos', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = box('FF000000');
    });

    cols.forEach((c, i) => { sheet.getColumn(i + 1).width = c.width || 14; });

    // Lines a cell needs: its own line breaks, plus wrapping of long lines in wrap columns
    const cellLines = (value, col) => String(value ?? '').split('\n').reduce((n, line) => (
      n + (col?.wrap ? Math.max(1, Math.ceil(line.length / Math.max(4, (col.width || 14) * 1.1))) : 1)
    ), 0);
    const writeRow = (record, rowNo, { isTotal = false, zebra = false } = {}) => {
      const row = sheet.getRow(rowNo);
      row.values = cols.map(c => record[c.key] ?? '');
      const lines = Math.max(1, ...cols.map(c => cellLines(record[c.key], c)));
      row.height = lines > 1 ? Math.min(409, lines * 14 + 6) : 20;
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const col = cols[colNumber - 1];
        cell.font = { name: 'Aptos', size: 10.5, bold: isTotal || col?.bold };
        cell.alignment = { horizontal: col?.align || 'center', vertical: lines > 1 ? 'top' : 'middle', wrapText: !!col?.wrap || lines > 1 };
        cell.border = box(isTotal ? 'FF000000' : 'FFBFBFBF');
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isTotal ? 'FFFFF2CC' : zebra ? 'FFF2F2F2' : 'FFFFFFFF' } };
      });
    };

    if (records.length === 0) {
      sheet.mergeCells(HEADER_ROW + 1, 1, HEADER_ROW + 1, lastCol);
      sheet.getCell(HEADER_ROW + 1, 1).value = 'No records for the selected filters.';
      sheet.getCell(HEADER_ROW + 1, 1).alignment = { horizontal: 'center' };
    } else {
      records.forEach((r, i) => writeRow(r, HEADER_ROW + 1 + i, { zebra: i % 2 === 1 }));
      if (totals) writeRow(totals, HEADER_ROW + 1 + records.length, { isTotal: true });
      sheet.autoFilter = { from: { row: HEADER_ROW, column: 1 }, to: { row: HEADER_ROW, column: lastCol } };
    }

    sheet.views = [{ state: 'frozen', xSplit: freezeCols, ySplit: HEADER_ROW, topLeftCell: `${sheet.getColumn(freezeCols + 1).letter}${HEADER_ROW + 1}` }];
  };

  buildSheet({ sheetName, reportTitle, columns, rows, totalsRow });
  extraSheets.forEach(buildSheet);

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  saveAs(blob, `${fileNamePrefix}${fileSlug}_${now.toISOString().slice(0, 10)}.xlsx`);
}

/* ===========================================================================
 *  Court cases register — columns follow the Add Case form, section by section:
 *  Case & FIR → Acts & Sections → AGOs → Investigation Status → Court Details →
 *  High Court (Petition, Stay, Hearings & Orders, CLC & SC appeal) → Supreme Court.
 *
 *  Sheet 1  Case Details      – one row per High Court petition. A case with several
 *                               petitions repeats its case details on each row (so Excel
 *                               filters keep working); a case with none has one row.
 *                               Acts and AGOs are listed one per line, numbered, so each
 *                               line of Act/Section and of the AGO columns belongs together.
 *  Sheet 2  AGO-wise Status   – one row per AGO: their status and, for AGOs on Stay, the petition.
 * ======================================================================== */
export async function exportCourtCasesToExcel(filters = {}, scopeLabel = 'State-wide') {
  const params = new URLSearchParams({ all: 'true' });
  Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });

  const res = await apiFetch(`/court-cases?${params.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch court cases');
  const { data: cases } = await res.json();

  // dd-Mon-yyyy with a fixed three-letter month (some browsers write "Sept")
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = (d) => {
    if (!d) return '';
    const dt = new Date(d);
    return Number.isNaN(dt.getTime()) ? '' : `${String(dt.getDate()).padStart(2, '0')}-${MONTHS[dt.getMonth()]}-${dt.getFullYear()}`;
  };
  // One numbered line per item; blank items keep their line so the columns stay aligned
  const lines = (items, pick) => (items.length ? items.map((x, i) => `${i + 1}. ${pick(x) || '—'}`).join('\n') : '');
  const anyValue = (items, pick) => items.some(x => pick(x));

  const coverageText = (stay) => {
    if (stay.petitions.length === 0) return '';
    if (stay.level === 'full') return 'Full stay';
    if (stay.level === 'partial') return `Partial stay: ${stay.agoUnderStay} of ${stay.agoTotal} AGOs`;
    return 'No stay';
  };

  const caseCells = (c, sl, stay) => {
    const acts = (c.actSections && c.actSections.length > 0)
      ? c.actSections
      : (c.act || c.section || c.sectionOfLaw ? [{ act: c.act, section: c.section || c.sectionOfLaw }] : []);
    const agos = c.agos || [];
    const petitionOf = (a) => {
      const i = stay.petitions.findIndex(p => p.id && p.id === a.petitionId);
      if (i < 0) return '';
      const label = petitionLabel(stay.petitions[i]);
      return `Petition ${i + 1}${label ? ` (${label})` : ''}`;
    };
    return {
      sl,
      // Case & FIR Details
      district: c.district?.name || '',
      crimeNo: c.crimeNo,
      firRegDate: fmt(c.firRegDate),
      caseType: c.caseType || '',
      complainantName: c.complainantName || '',
      // Acts & Sections
      act: lines(acts, a => a.act),
      section: lines(acts, a => a.section),
      // AGOs
      agoCount: agos.length || '',
      agoName: lines(agos, a => a.name),
      agoDesignation: anyValue(agos, a => a.designation) ? lines(agos, a => a.designation) : '',
      agoDepartment: anyValue(agos, a => a.department) ? lines(agos, a => a.department) : '',
      agoSubDepartment: anyValue(agos, a => a.subDepartment) ? lines(agos, a => a.subDepartment) : '',
      agoStatus: lines(agos, a => {
        const linked = a.petitionId ? stay.petitions.find(p => p.id === a.petitionId) : null;
        return linked && ['Quash', 'Quashed'].includes(linked.hcCourtOrders) ? 'Quashed' : a.status;
      }),
      agoPetition: anyValue(agos, petitionOf) ? lines(agos, petitionOf) : '',
      // Investigation Status
      ioName: c.ioName || '',
      ioDesignation: c.ioDesignation || '',
      caseStage: c.caseStage || '',
      // Court Details
      courtName: c.courtName || '',
      sppName: c.sppName || '',
      ccNo: c.ccNo || '',
      ptStage: c.ptStage || '',
      judgementResult: c.judgementResult || '',
      judgementDate: fmt(c.judgementDate),
      // Summary
      isCaseStay: stay.petitions.length > 0 ? 'Yes' : 'No',
      stayCoverage: coverageText(stay),
      // AGOs who are not under a stay in force — investigation continues for them
      agosWithoutStay: stay.petitions.length > 0
        ? stay.agoRows.filter(r => r.status !== PENDING).map(r => r.ago.name || 'AGO').join('\n')
        : ''
    };
  };

  const petitionCells = (p, index, count, agos) => {
    const counselInfoStatus = p.hcCounselInfoStatus || (p.hcCounselInformedDate ? 'Given' : '');
    const parawiseStatus = p.hcParawiseStatus || (p.hcParawiseRemarksDate ? 'Submitted' : '');
    const hearingStatus = p.hcHearingStatus || (p.hcNextHearingDate ? 'Listed' : '');
    return {
      petitionSl: `${index + 1} of ${count}`,
      petitioners: petitionerNames(p, agos),
      // Petition
      hcBench: p.hcBench || '',
      hcCourtHall: p.hcCourtHall || '',
      hcPetitionType: p.hcPetitionType || '',
      hcPetitionNo: p.hcPetitionNo || '',
      hcPetitionDate: fmt(p.hcPetitionDate),
      hcRespondents: p.hcRespondents || '',
      // Stay Details
      hcStayDate: fmt(p.hcStayDate),
      hcStayType: p.hcStayType || '',
      hcCounselInfoStatus: counselInfoStatus,
      hcCounselInformedDate: counselInfoStatus === 'Given' ? fmt(p.hcCounselInformedDate) : '',
      // Hearings & Orders
      hcParawiseStatus: parawiseStatus,
      hcParawiseRemarksDate: parawiseStatus === 'Submitted' ? fmt(p.hcParawiseRemarksDate) : '',
      hcHearingStatus: hearingStatus,
      hcNextHearingDate: hearingStatus === 'Listed' ? fmt(p.hcNextHearingDate) : '',
      hcCourtOrders: p.hcCourtOrders || 'Pending (Stay)',
      hcCounselName: p.hcCounselName || '',
      // CLC Opinion & Supreme Court Appeal
      hcClcIntimationDate: fmt(p.hcClcIntimationDate),
      hcClcOpinion: p.hcClcOpinion || '',
      hcClcOpinionDate: fmt(p.hcClcOpinionDate),
      petitionerAppealToSc: p.petitionerAppealToSc || '',
      // Supreme Court
      scPetitionType: p.scPetitionType || '',
      scPetitionNo: p.scPetitionNo || '',
      scPetitionDate: fmt(p.scPetitionDate),
      scPetitionerName: p.scPetitionerName || '',
      scRespondents: p.scRespondents || '',
      scHearingDate: fmt(p.scHearingDate),
      scCounselName: p.scCounselName || '',
      scCourtOrders: p.scCourtOrders || ''
    };
  };

  const rows = [];
  const agoRows = [];
  cases.forEach((c, idx) => {
    const stay = caseStaySummary(c);
    const base = caseCells(c, idx + 1, stay);
    if (stay.petitions.length === 0) rows.push(base);
    else stay.petitions.forEach((p, i) => rows.push({ ...base, ...petitionCells(p, i, stay.petitions.length, c.agos || []) }));

    stay.agoRows.forEach(row => {
      agoRows.push({
        sl: agoRows.length + 1,
        district: c.district?.name || '',
        crimeNo: c.crimeNo,
        agoName: row.ago.name || '',
        designation: row.ago.designation || '',
        department: row.ago.department || '',
        subDepartment: row.ago.subDepartment || '',
        agoStatus: row.status === 'Quash' ? 'Quashed' : (row.ago.status || ''),
        petitionNo: row.petition ? (petitionLabel(row.petition) || 'No. not entered') : '',
        hcBench: row.petition?.hcBench || '',
        stayDate: fmt(row.petition?.hcStayDate),
        stayType: row.petition?.hcStayType || '',
        // How the AGO's petition stands: Stay in Force / Vacated / Quashed
        stayPosition: row.status ? STATUS_META[row.status].label : '',
        caseStage: c.caseStage || ''
      });
    });
  });

  const FIR = 'I. Case & FIR Details';
  const ACTS = 'Acts & Sections';
  const AGO = 'Accused Government Officials (AGO)';
  const INV = 'Investigation Status';
  const COURT = 'II. Court Details (PT)';
  const HC_P = "III. Hon'ble High Court — Petition";
  const HC_S = 'High Court — Stay Details';
  const HC_H = 'High Court — Hearings & Orders';
  const HC_C = 'CLC Opinion & Supreme Court Appeal';
  const SC = "Hon'ble Supreme Court";
  const SUM = 'Stay Summary';
  const HC_FILL = 'FFFDF2D8';
  const SC_FILL = 'FFF6E3E6';

  await exportTabularReportExcel({
    bannerTitle: 'KARNATAKA LOKAYUKTA · CASE DETAILS REGISTER',
    reportTitle: 'Case Details',
    sheetName: 'Case Details',
    scopeLabel,
    freezeColumns: 3,
    columns: [
      { header: 'Sl. No', key: 'sl', width: 7, group: FIR },
      { header: 'District', key: 'district', width: 16, align: 'left', bold: true, group: FIR },
      { header: 'Crime Number', key: 'crimeNo', width: 22, bold: true, group: FIR },
      { header: 'Date of FIR Registration', key: 'firRegDate', width: 14, group: FIR },
      { header: 'Type of Case', key: 'caseType', width: 14, group: FIR },
      { header: 'Complainant Name', key: 'complainantName', width: 28, align: 'left', wrap: true, group: FIR },

      { header: 'Act', key: 'act', width: 34, align: 'left', wrap: true, group: ACTS },
      { header: 'Section', key: 'section', width: 20, align: 'left', wrap: true, group: ACTS },

      { header: 'No. of AGOs', key: 'agoCount', width: 9, group: AGO },
      { header: 'Name of the AGO', key: 'agoName', width: 26, align: 'left', wrap: true, bold: true, group: AGO },
      { header: 'Designation', key: 'agoDesignation', width: 24, align: 'left', wrap: true, group: AGO },
      { header: 'Department', key: 'agoDepartment', width: 24, align: 'left', wrap: true, group: AGO },
      { header: 'Sub Department', key: 'agoSubDepartment', width: 24, align: 'left', wrap: true, group: AGO },
      { header: 'Status', key: 'agoStatus', width: 20, align: 'left', wrap: true, group: AGO },
      { header: 'Petition (AGO on Stay)', key: 'agoPetition', width: 24, align: 'left', wrap: true, group: AGO },

      { header: 'IO / Holding IO (Officer Name)', key: 'ioName', width: 22, align: 'left', wrap: true, group: INV },
      { header: 'IO / Holding IO (Officer Rank)', key: 'ioDesignation', width: 26, align: 'left', wrap: true, group: INV },
      { header: 'Stage of the Case', key: 'caseStage', width: 18, bold: true, group: INV },

      { header: 'Court Name', key: 'courtName', width: 26, align: 'left', wrap: true, group: COURT },
      { header: 'Name of the Spl PP', key: 'sppName', width: 22, align: 'left', wrap: true, group: COURT },
      { header: 'CC No.', key: 'ccNo', width: 12, group: COURT },
      { header: 'Stage of the PT', key: 'ptStage', width: 22, align: 'left', wrap: true, group: COURT },
      { header: 'Judgement Result', key: 'judgementResult', width: 14, group: COURT },
      { header: 'Acquittal / Conviction Date', key: 'judgementDate', width: 16, group: COURT },

      { header: 'HC Petition', key: 'petitionSl', width: 10, group: HC_P, groupFill: HC_FILL },
      { header: 'AGOs who Filed (Petitioners)', key: 'petitioners', width: 26, align: 'left', wrap: true, group: HC_P, groupFill: HC_FILL },
      { header: 'High Court Bench', key: 'hcBench', width: 15, group: HC_P, groupFill: HC_FILL },
      { header: 'Court Hall', key: 'hcCourtHall', width: 11, group: HC_P, groupFill: HC_FILL },
      { header: 'Petition Type', key: 'hcPetitionType', width: 13, group: HC_P, groupFill: HC_FILL },
      { header: 'Petition No.', key: 'hcPetitionNo', width: 16, group: HC_P, groupFill: HC_FILL },
      { header: 'Date of Petition', key: 'hcPetitionDate', width: 14, group: HC_P, groupFill: HC_FILL },
      { header: 'Respondents', key: 'hcRespondents', width: 22, align: 'left', wrap: true, group: HC_P, groupFill: HC_FILL },

      { header: 'Date of Stay', key: 'hcStayDate', width: 14, group: HC_S, groupFill: HC_FILL },
      { header: 'Stay Type', key: 'hcStayType', width: 18, align: 'left', wrap: true, group: HC_S, groupFill: HC_FILL },
      { header: 'Information about Counsel', key: 'hcCounselInfoStatus', width: 16, group: HC_S, groupFill: HC_FILL },
      { header: 'Info Given to IO by Counsel', key: 'hcCounselInformedDate', width: 16, group: HC_S, groupFill: HC_FILL },

      { header: 'Parawise Remarks Status', key: 'hcParawiseStatus', width: 16, group: HC_H, groupFill: HC_FILL },
      { header: 'Parawise Remarks Submitted Date', key: 'hcParawiseRemarksDate', width: 17, group: HC_H, groupFill: HC_FILL },
      { header: 'Hearing Status', key: 'hcHearingStatus', width: 13, group: HC_H, groupFill: HC_FILL },
      { header: 'Next Hearing Date', key: 'hcNextHearingDate', width: 14, group: HC_H, groupFill: HC_FILL },
      { header: 'Orders of the Court', key: 'hcCourtOrders', width: 16, bold: true, group: HC_H, groupFill: HC_FILL },
      { header: 'Name of the Counsel', key: 'hcCounselName', width: 20, align: 'left', wrap: true, group: HC_H, groupFill: HC_FILL },

      { header: 'Intimation to CLC by Counsel', key: 'hcClcIntimationDate', width: 16, group: HC_C, groupFill: HC_FILL },
      { header: 'Opinion of CLC', key: 'hcClcOpinion', width: 12, group: HC_C, groupFill: HC_FILL },
      { header: 'Opinion Date', key: 'hcClcOpinionDate', width: 14, group: HC_C, groupFill: HC_FILL },
      { header: 'Petitioner Appeal to Supreme Court', key: 'petitionerAppealToSc', width: 16, group: HC_C, groupFill: HC_FILL },

      { header: 'Petition Type', key: 'scPetitionType', width: 14, group: SC, groupFill: SC_FILL },
      { header: 'Petition No. / Diary No.', key: 'scPetitionNo', width: 22, align: 'left', wrap: true, group: SC, groupFill: SC_FILL },
      { header: 'Date of Petition', key: 'scPetitionDate', width: 14, group: SC, groupFill: SC_FILL },
      { header: 'Petitioner Name', key: 'scPetitionerName', width: 22, align: 'left', wrap: true, group: SC, groupFill: SC_FILL },
      { header: 'Respondents', key: 'scRespondents', width: 22, align: 'left', wrap: true, group: SC, groupFill: SC_FILL },
      { header: 'Hearing Date', key: 'scHearingDate', width: 14, group: SC, groupFill: SC_FILL },
      { header: 'Name of the Counsel', key: 'scCounselName', width: 20, align: 'left', wrap: true, group: SC, groupFill: SC_FILL },
      { header: 'Orders of the Court', key: 'scCourtOrders', width: 34, align: 'left', wrap: true, group: SC, groupFill: SC_FILL },

      { header: 'Is Stay?', key: 'isCaseStay', width: 9, group: SUM },
      { header: 'Stay Coverage', key: 'stayCoverage', width: 22, bold: true, group: SUM },
      { header: 'AGOs Not Under Stay', key: 'agosWithoutStay', width: 26, align: 'left', wrap: true, group: SUM }
    ],
    rows,
    extraSheets: [{
      sheetName: 'AGO-wise Status',
      reportTitle: 'AGO-wise Status — under investigation, charge sheeted or on stay',
      columns: [
        { header: 'Sl. No', key: 'sl', width: 7 },
        { header: 'District', key: 'district', width: 16, align: 'left', bold: true },
        { header: 'Crime Number', key: 'crimeNo', width: 22 },
        { header: 'Name of the AGO', key: 'agoName', width: 24, align: 'left', bold: true },
        { header: 'Designation', key: 'designation', width: 22, align: 'left', wrap: true },
        { header: 'Department', key: 'department', width: 28, align: 'left', wrap: true },
        { header: 'Sub Department', key: 'subDepartment', width: 28, align: 'left', wrap: true },
        { header: 'Status', key: 'agoStatus', width: 18, bold: true },
        { header: 'HC Petition No.', key: 'petitionNo', width: 18 },
        { header: 'High Court Bench', key: 'hcBench', width: 15 },
        { header: 'Date of Stay', key: 'stayDate', width: 14 },
        { header: 'Stay Type', key: 'stayType', width: 18, align: 'left' },
        { header: 'Stay Position', key: 'stayPosition', width: 14 },
        { header: 'Stage of the Case', key: 'caseStage', width: 18 }
      ],
      rows: agoRows,
      freezeColumns: 3
    }],
    fileNamePrefix: '',
    fileSlug: 'Case_Details'
  });
}
