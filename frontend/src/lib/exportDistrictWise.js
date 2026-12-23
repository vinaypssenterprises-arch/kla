/* ===========================================================================
 *  District-wise Report workbook — the Excel of the dashboard's District-wise Report.
 *
 *  Counted petition-wise (a petition once, however many accused), with the same rules as
 *  the dashboard and the Reports page (lib/petitionStats). The petitions given are the
 *  jurisdiction's, already filtered to the period (by Date Sent to CA, as in Reports).
 *
 *   1. Summary              – the figures of the period, each group checked to add up
 *   2. Report - <type>      – the table on the screen, for the report chosen in the dropdown
 *   3. <type> - Petitions   – the petitions counted in that report
 *   4. District-wise (All)  – every count side by side, district by district
 *   5. CA Pending Age       – Pending / Partial Pending split at 4 months, and by how long
 *   6. Department-wise      – the same counts by the department of the accused
 *   7. All Petitions        – one row per petition received at HQ, with filters
 *   8. Accused & CA         – one row per accused, for follow-up (counts stay petition-wise)
 * ======================================================================== */
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { pxStageLabel } from './exportExcel';
import {
  REPORT_TYPES, WORKBOOK_TYPES, CA_STATUS_LABELS, PE_STATUS_COLUMNS,
  buildDistrictWiseReport, summarizeProposals, daysBetween, caDecisionOf,
  normalizePeStatus, pendingSinceDate, isPendingOverLimit
} from './petitionStats';

const FONT = 'Calibri';
const BANNER = 'KARNATAKA LOKAYUKTA  ·  SECTION 17-A PROPOSALS';
const C = {
  navy: 'FF000E89', blue: 'FF1F4E78', band: 'FFD9E1F2', white: 'FFFFFFFF', black: 'FF000000',
  grid: 'FFBFBFBF', zebra: 'FFF7F9FC', total: 'FFFFF2CC', main: 'FFE6EDF8',
  text: 'FF1F2937', soft: 'FF4B5563', muted: 'FFA6A6A6', link: 'FF0B4FB3',
  overFill: 'FFFDECEC', overText: 'FF9B1C1C', okText: 'FF1E5631'
};
// Light tints for the column groups, so the wide tables read group by group
const GROUP_FILLS = {
  'Proposals': 'FFE8EEF9',
  'CA Decision (of Sent to CA)': 'FFE2EFDA',
  'Pending + Partial Pending': 'FFFCE4D6',
  'PE Status (of Sent to CA)': 'FFEDE7F6',
  'Pending': 'FFFFF2CC',
  'Partial Pending': 'FFFCE4D6',
  'More than 4 months, by how long': 'FFFDECEC',
  'Longest waiting': 'FFF2F2F2',
  'Petition': 'FFE8EEF9',
  'Proposal': 'FFDDEBF7',
  'Accused & CA decision': 'FFE2EFDA',
  'CA decision awaited': 'FFFCE4D6',
  'Preliminary Enquiry (PE)': 'FFEDE7F6',
  'Remarks': 'FFF2F2F2',
  'Accused': 'FFE8EEF9',
  'Competent Authority': 'FFDDEBF7',
  'CA decision': 'FFE2EFDA',
  'Proposal of the petition': 'FFEDE7F6'
};
const STATUS_TONES = {
  Obtained: { fill: 'FFE2EFDA', color: 'FF1E5631' },
  Rejected: { fill: 'FFFDE2E1', color: 'FF9B1C1C' },
  Pending: { fill: 'FFFFF2CC', color: 'FF7A5200' },
  'Partial Pending': { fill: 'FFFCE4D6', color: 'FF8A3B12' }
};
const BAND_LABELS = { lt4: 'Less than 4 months', '4to6': '4 to 6 months', '6to12': '6 to 12 months', gt12: 'More than 1 year' };
// Columns that count proposals waiting for the CA more than 4 months: shaded when not zero
const OVER_KEYS = new Set(['awaitingGt', 'pendingGt', 'partialGt', 'age4to6', 'age6to12', 'ageOver12']);
const DATE_FMT = 'dd-mmm-yyyy';
const COUNT_FMT = '#,##0';
const PCT_FMT = '0.0%';

const thin = (argb) => ({ style: 'thin', color: { argb } });
const box = (argb = C.grid) => ({ top: thin(argb), left: thin(argb), bottom: thin(argb), right: thin(argb) });
const solid = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const font = (opts = {}) => ({ name: FONT, size: 10.5, color: { argb: C.text }, ...opts, ...(opts.color ? { color: { argb: opts.color } } : {}) });
const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const validDate = (v) => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};
const fmtDate = (v) => {
  const d = validDate(v);
  return d ? `${String(d.getDate()).padStart(2, '0')}-${MONTHS[d.getMonth()]}-${d.getFullYear()}` : '';
};
// A Date for Excel showing the same calendar day as the app (Excel dates carry no time zone)
const xlDate = (v) => {
  const d = validDate(v);
  return d ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) : null;
};
const quoteSheet = (name) => `'${name.replace(/'/g, "''")}'`;
const sheetLink = (name, label = name) => ({
  formula: `HYPERLINK("#${quoteSheet(name).replace(/"/g, '""')}!A1","${label.replace(/"/g, '""')}")`,
  result: label
});
// Excel header/footer codes start with &; a literal & is written &&
const footerText = (s) => s.replace(/&/g, '&&');
const safeSheetName = (s) => s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim();
const fileSlug = (s) => s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

/* ----- Sheet frame ----- */
function addSheet(wb, name, { title, landscape = true, tabColor, paperSize = 9 }) {
  return wb.addWorksheet(name, {
    properties: { tabColor: tabColor ? { argb: tabColor } : undefined },
    pageSetup: {
      paperSize, // 9 = A4, 8 = A3
      orientation: landscape ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.35, right: 0.35, top: 0.55, bottom: 0.55, header: 0.25, footer: 0.25 },
      horizontalCentered: true
    },
    headerFooter: { oddFooter: `&L&8${footerText(title)}&C&8Page &P of &N&R&8Printed &D` }
  });
}

function bandRow(ws, rowNo, lastCol, value, { size, bold = true, italic = false, color, fill, height, align = 'center' }) {
  ws.mergeCells(rowNo, 1, rowNo, lastCol);
  const cell = ws.getCell(rowNo, 1);
  cell.value = value;
  cell.font = font({ size, bold, italic, color });
  cell.alignment = { horizontal: align, vertical: 'middle', wrapText: align === 'center', indent: align === 'left' ? 1 : 0 };
  cell.fill = solid(fill);
  ws.getRow(rowNo).height = height;
}

// Rows 1–3: banner, title, jurisdiction / period line. Wide lists keep them at the left,
// where they are seen on opening the sheet.
function writeHeading(ws, lastCol, title, info, align = 'center') {
  bandRow(ws, 1, lastCol, BANNER, { size: 14, color: C.white, fill: C.navy, height: 26, align });
  bandRow(ws, 2, lastCol, title, { size: 12.5, color: C.navy, fill: C.band, height: 22, align });
  bandRow(ws, 3, lastCol, info.line, { size: 10, bold: false, italic: true, color: C.soft, fill: C.band, height: 18, align });
}

// A note line under a table, merged across the table and sized to its text
function noteRow(ws, rowNo, lastCol, text, widthChars, { bold = false, color = C.soft } = {}) {
  ws.mergeCells(rowNo, 1, rowNo, lastCol);
  const cell = ws.getCell(rowNo, 1);
  cell.value = text;
  cell.font = font({ size: 9.5, italic: !bold, bold, color });
  cell.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
  const lines = String(text).split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / Math.max(30, widthChars * 1.15))), 0);
  ws.getRow(rowNo).height = Math.max(16, lines * 13 + 4);
}

/* Column headers. Columns that share a `group` get a band above them; the others are
 * merged over both header rows. Returns the last header row. */
function writeHeader(ws, top, cols) {
  const grouped = cols.some(c => c.group);
  const bottom = grouped ? top + 1 : top;
  const styleHead = (cell) => {
    cell.font = font({ bold: true, color: C.white, size: 10 });
    cell.fill = solid(C.blue);
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = box(C.black);
  };
  cols.forEach((c, i) => {
    const col = i + 1;
    if (grouped && !c.group) {
      ws.mergeCells(top, col, bottom, col);
      styleHead(ws.getCell(bottom, col));
    }
    const cell = ws.getCell(c.group || !grouped ? bottom : top, col);
    cell.value = c.header;
    styleHead(cell);
    if (grouped && !c.group) styleHead(ws.getCell(top, col));
  });
  if (grouped) {
    for (let i = 0; i < cols.length;) {
      if (!cols[i].group) { i++; continue; }
      let j = i;
      while (j + 1 < cols.length && cols[j + 1].group === cols[i].group) j++;
      if (j > i) ws.mergeCells(top, i + 1, top, j + 1);
      for (let k = i; k <= j; k++) {
        const cell = ws.getCell(top, k + 1);
        cell.font = font({ bold: true, color: C.navy, size: 10 });
        cell.fill = solid(GROUP_FILLS[cols[i].group] || 'FFE8EEF9');
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = box(C.black);
      }
      ws.getCell(top, i + 1).value = cols[i].group;
      i = j + 1;
    }
    ws.getRow(top).height = 20;
  }
  const longest = Math.max(...cols.map(c => Math.ceil(String(c.header).length / Math.max(6, (c.width || 12) - 1))));
  ws.getRow(bottom).height = Math.min(64, Math.max(30, longest * 13 + 6));
  return bottom;
}

function freezeAndPrint(ws, headerBottom, xSplit) {
  ws.views = [{
    state: 'frozen', xSplit, ySplit: headerBottom,
    topLeftCell: `${ws.getColumn(xSplit + 1).letter}${headerBottom + 1}`,
    showGridLines: false
  }];
  ws.pageSetup.printTitlesRow = `1:${headerBottom}`;
}

/* ----- Count tables (district / department rows) ----- */
function writeMatrixSheet(wb, info, { name, title, report, rowHeader, note, tabColor, extraCols = [], linkNote }) {
  const byDept = !!report.type.byDepartment;
  const countCols = report.columns.map(c => ({
    key: c.key, header: c.header, group: c.group, width: Math.max(10, Math.min(14, c.header.length * 0.75 + 4)),
    main: c.key === report.mainColumn, over: OVER_KEYS.has(c.key)
  }));
  const cols = [
    { key: 'sl', header: 'Sl. No.', width: 6.5 },
    { key: 'label', header: rowHeader, width: byDept ? 44 : 22 },
    ...countCols,
    ...extraCols
  ];
  const lastCol = cols.length;
  const ws = addSheet(wb, name, { title, landscape: lastCol > 8, tabColor });
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
  writeHeading(ws, lastCol, title, info);
  const headerBottom = writeHeader(ws, 4, cols);
  const first = headerBottom + 1;

  const writeRow = (rowNo, label, sl, cellsOf, { isTotal = false, zebra = false } = {}) => {
    const row = ws.getRow(rowNo);
    const slCell = row.getCell(1);
    slCell.value = sl;
    const labelCell = row.getCell(2);
    labelCell.value = label;
    [slCell, labelCell].forEach((cell, i) => {
      cell.font = font({ bold: isTotal || i === 1, color: i === 0 && !isTotal ? C.soft : C.text });
      cell.alignment = { horizontal: i === 0 ? 'center' : 'left', vertical: 'middle', wrapText: byDept && i === 1 };
    });
    countCols.forEach((c, i) => {
      const cell = row.getCell(3 + i);
      const n = cellsOf(c.key);
      cell.value = n;
      cell.numFmt = COUNT_FMT;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      const overHit = c.over && typeof n === 'number' && n > 0;
      const zero = n === 0 || (n && n.result === 0);
      cell.font = font({ bold: isTotal || c.main, color: zero ? C.muted : overHit ? C.overText : C.text });
      if (!isTotal) cell.fill = solid(overHit ? C.overFill : c.main ? C.main : zebra ? C.zebra : C.white);
    });
    extraCols.forEach((c, i) => {
      const cell = row.getCell(3 + countCols.length + i);
      cell.value = c.value(isTotal ? report.total : cellsOf.row);
      if (c.numFmt) cell.numFmt = c.numFmt;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.font = font({ bold: isTotal, color: c.tone ? c.tone(cell.value, isTotal ? report.total : cellsOf.row) : C.text });
      if (!isTotal) cell.fill = solid(zebra ? C.zebra : C.white);
    });
    for (let col = 1; col <= lastCol; col++) {
      const cell = row.getCell(col);
      cell.border = box(isTotal ? C.black : C.grid);
      if (isTotal) cell.fill = solid(C.total);
      else if (col <= 2) cell.fill = solid(zebra ? C.zebra : C.white);
    }
    const labelLines = byDept ? Math.ceil(String(label).length / 46) : 1;
    row.height = isTotal ? 22 : Math.max(18, labelLines * 14 + 4);
  };

  report.rows.forEach((r, i) => {
    const cellsOf = (key) => r.cells[key].length;
    cellsOf.row = r;
    writeRow(first + i, r.label, i + 1, cellsOf, { zebra: i % 2 === 1 });
  });
  const totalRow = first + report.rows.length;
  const last = totalRow - 1;
  // District rows add up to the total (each petition has one district): SUM formulas.
  // Department rows do not (a petition can be under two departments): the distinct count.
  const totalOf = (key) => {
    const n = report.total.cells[key].length;
    if (byDept || report.rows.length === 0) return n;
    const L = ws.getColumn(3 + countCols.findIndex(c => c.key === key)).letter;
    return { formula: `SUM(${L}${first}:${L}${last})`, result: n };
  };
  writeRow(totalRow, byDept ? 'Total (each petition once)' : 'Total', '', totalOf, { isTotal: true });

  if (report.rows.length) ws.autoFilter = { from: { row: headerBottom, column: 1 }, to: { row: last, column: lastCol } };
  const width = cols.reduce((n, c) => n + c.width, 0);
  let r = totalRow + 2;
  if (note) { noteRow(ws, r, lastCol, `Note: ${note}`, width); r++; }
  noteRow(ws, r, lastCol, 'Date basis: Date Sent to CA (as in the Reports page). Counted petition-wise: a petition is counted once, however many accused it has.', width);
  r++;
  if (linkNote) {
    ws.mergeCells(r, 1, r, lastCol);
    const cell = ws.getCell(r, 1);
    cell.value = sheetLink(linkNote.sheet, linkNote.label);
    cell.font = font({ size: 10, color: C.link, underline: true });
    ws.getRow(r).height = 18;
  }
  freezeAndPrint(ws, headerBottom, 2);
  return ws;
}

/* ----- Lists (one row per petition / per accused) ----- */
function writeListSheet(wb, info, { name, title, cols, rows, note, tabColor, freezeCols = 3, emptyText }) {
  const lastCol = cols.length;
  const ws = addSheet(wb, name, { title, landscape: true, tabColor, paperSize: lastCol > 16 ? 8 : 9 });
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width || 12; });
  writeHeading(ws, lastCol, title, info, 'left');
  const width = cols.reduce((n, c) => n + (c.width || 12), 0);
  noteRow(ws, 4, lastCol, note, Math.min(width, 160));
  const headerBottom = writeHeader(ws, 5, cols);
  const first = headerBottom + 1;

  if (rows.length === 0) {
    ws.mergeCells(first, 1, first, lastCol);
    const cell = ws.getCell(first, 1);
    cell.value = emptyText || 'No petitions for the selected period.';
    cell.font = font({ italic: true, color: C.soft });
    cell.alignment = { horizontal: 'center' };
    freezeAndPrint(ws, headerBottom, 0);
    return ws;
  }

  rows.forEach((rec, i) => {
    const row = ws.getRow(first + i);
    const zebra = i % 2 === 1;
    let lines = 1;
    cols.forEach((c, ci) => {
      const cell = row.getCell(ci + 1);
      const v = c.key === 'sl' ? i + 1 : rec[c.key];
      const tone = c.tone ? c.tone(rec) : null;
      if (c.kind === 'link' && v && v.text) {
        cell.value = v.url ? { text: v.text, hyperlink: v.url, tooltip: 'Open this petition in the 17-A register' } : v.text;
        cell.font = font({ bold: true, color: v.url ? C.link : C.text, underline: !!v.url });
      } else {
        cell.value = v === undefined || v === '' ? null : v;
        cell.font = font({ bold: !!(c.bold || tone?.bold), color: tone?.color || (c.key === 'sl' ? C.soft : C.text) });
      }
      if (c.kind === 'date') cell.numFmt = DATE_FMT;
      if (c.kind === 'count') cell.numFmt = COUNT_FMT;
      cell.alignment = {
        horizontal: c.align || (c.kind === 'text' || c.kind === 'link' ? 'left' : 'center'),
        vertical: 'top',
        wrapText: !!c.wrap
      };
      cell.fill = solid(tone?.fill || (zebra ? C.zebra : C.white));
      cell.border = box();
      if (c.wrap && v) {
        const need = String(v).split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / Math.max(6, (c.width || 12) * 1.1))), 0);
        lines = Math.max(lines, need);
      }
    });
    row.height = Math.min(300, Math.max(18, lines * 13.5 + 4));
  });
  const last = first + rows.length - 1;
  ws.autoFilter = { from: { row: headerBottom, column: 1 }, to: { row: last, column: lastCol } };
  freezeAndPrint(ws, headerBottom, freezeCols);
  return ws;
}

/* ----- What a petition row shows ----- */
const decisionTone = (label) => STATUS_TONES[label] ? { ...STATUS_TONES[label], bold: true } : null;
const overTone = (rec) => (rec.period === 'More than 4 months' ? { color: C.overText, fill: C.overFill, bold: true } : null);

function petitionLine(rec, { today, registerUrl }) {
  const p = rec.p;
  const resps = p.respondents || [];
  const awaiting = rec.sent && (rec.ca.status === 'pending' || rec.ca.status === 'partial');
  const decided = resps.map(r => validDate(r.permissionReceivedFromCA)).filter(Boolean);
  const remarks = [...(p.remarks || [])].sort((a, b) => (validDate(b.date)?.getTime() || 0) - (validDate(a.date)?.getTime() || 0));
  const authorities = [...new Set(resps.map(r => txt(r.caDesignation)).filter(Boolean))];
  const peStatus = rec.sent ? (rec.pe || 'Not entered') : normalizePeStatus(p.peStatus);
  return {
    district: rec.district,
    petitionNo: { text: txt(p.petitionNo), url: p.petitionNo ? registerUrl(p.petitionNo) : '' },
    type: txt(p.type),
    petitioner: txt(p.petitionerName),
    address: txt(p.petitionerAddress),
    sirOfficer: txt(p.sirOfficerName),
    officerRank: txt(p.officerRank),
    stage: p.status ? pxStageLabel(p.status) : '',
    registeredOn: xlDate(p.createdAt),
    proposalStatus: txt(p.proposalStatus),
    proposal: rec.sent ? 'Sent to CA' : rec.back ? 'Back to District' : 'Not Sent to CA',
    sentDate: xlDate(rec.sentDate),
    accused: rec.ca.accused,
    obtained: rec.ca.obtained,
    rejected: rec.ca.rejected,
    pending: rec.ca.pending,
    decision: rec.sent ? CA_STATUS_LABELS[rec.ca.status] : '',
    departments: rec.departments.map(d => d.name).join('\n'),
    authority: authorities.join('\n'),
    lastDecision: decided.length ? xlDate(new Date(Math.max(...decided))) : null,
    since: awaiting ? xlDate(rec.since) : null,
    days: awaiting && rec.since ? daysBetween(rec.since, today) : null,
    period: awaiting && rec.since ? (rec.over ? 'More than 4 months' : 'Less than 4 months') : '',
    band: awaiting && rec.band ? BAND_LABELS[rec.band] : '',
    peNo: txt(p.peNo),
    peRegDate: xlDate(p.peRegDate),
    peStatus,
    peReportSent: xlDate(p.peReportSentDate),
    peEo: txt(p.sirEo),
    peEoDesignation: txt(p.sirEoDesignation),
    remarkDate: remarks[0] ? xlDate(remarks[0].date) : null,
    remark: remarks[0] ? txt(remarks[0].text) : '',
    remarksCount: remarks.length || null,
    // for sorting
    _days: awaiting && rec.since ? daysBetween(rec.since, today) : -1
  };
}

function petitionColumns({ withProposal }) {
  const P = 'Petition';
  const PR = 'Proposal';
  const CA = 'Accused & CA decision';
  const AW = 'CA decision awaited';
  const PE = 'Preliminary Enquiry (PE)';
  const RM = 'Remarks';
  return [
    { key: 'sl', header: 'Sl. No.', width: 6.5, group: P },
    { key: 'district', header: 'District', width: 17, kind: 'text', group: P },
    { key: 'petitionNo', header: 'Petition No.', width: 31, kind: 'link', group: P },
    { key: 'type', header: 'Type', width: 11, group: P },
    { key: 'petitioner', header: 'Petitioner', width: 24, kind: 'text', wrap: true, group: P },
    { key: 'address', header: 'Petitioner Address', width: 28, kind: 'text', wrap: true, group: P },
    { key: 'sirOfficer', header: 'Investigating (SIR) Officer', width: 22, kind: 'text', wrap: true, group: P },
    { key: 'officerRank', header: 'Officer Rank', width: 14, kind: 'text', wrap: true, group: P },
    { key: 'stage', header: 'Current Stage', width: 18, kind: 'text', wrap: true, group: P },
    { key: 'registeredOn', header: 'Entered in System On', width: 12.5, kind: 'date', group: P },
    { key: 'proposalStatus', header: 'Proposal Status', width: 16, kind: 'text', wrap: true, group: PR },
    ...(withProposal ? [{
      key: 'proposal', header: 'Sent / Not Sent / Back', width: 15, group: PR, bold: true,
      tone: (r) => (r.proposal === 'Back to District' ? { color: 'FF7E2A34' } : r.proposal === 'Not Sent to CA' ? { color: 'FF7A5200' } : { color: C.okText })
    }] : []),
    { key: 'sentDate', header: 'Date Sent to CA', width: 12.5, kind: 'date', group: PR },
    { key: 'accused', header: 'No. of Accused', width: 9, kind: 'count', group: CA },
    { key: 'obtained', header: 'Obtained', width: 9.5, kind: 'count', group: CA },
    { key: 'rejected', header: 'Rejected', width: 9.5, kind: 'count', group: CA },
    { key: 'pending', header: 'Pending', width: 9.5, kind: 'count', group: CA },
    { key: 'decision', header: 'CA Decision (petition)', width: 15, group: CA, tone: (r) => decisionTone(r.decision) },
    { key: 'departments', header: 'Department(s) of the Accused', width: 30, kind: 'text', wrap: true, group: CA },
    { key: 'authority', header: 'Competent Authority', width: 30, kind: 'text', wrap: true, group: CA },
    { key: 'lastDecision', header: 'Last Decision Received from CA', width: 14, kind: 'date', group: CA },
    { key: 'since', header: 'Pending Since', width: 12.5, kind: 'date', group: AW, tone: overTone },
    { key: 'days', header: 'Days Pending', width: 9, kind: 'count', group: AW, tone: overTone },
    { key: 'period', header: 'Pending Period', width: 17, group: AW, tone: overTone },
    { key: 'band', header: 'How Long', width: 15, group: AW, tone: overTone },
    { key: 'peNo', header: 'PE No.', width: 16, kind: 'text', wrap: true, group: PE },
    { key: 'peRegDate', header: 'PE Reg. Date', width: 12.5, kind: 'date', group: PE },
    { key: 'peStatus', header: 'PE Status', width: 16, group: PE, tone: (r) => (r.peStatus === 'Not entered' ? { color: C.muted } : { bold: true }) },
    { key: 'peReportSent', header: 'PE Report Sent to HQ', width: 13, kind: 'date', group: PE },
    { key: 'peEo', header: 'PE EO', width: 20, kind: 'text', wrap: true, group: PE },
    { key: 'peEoDesignation', header: 'PE EO Designation', width: 16, kind: 'text', wrap: true, group: PE },
    { key: 'remarksCount', header: 'Remarks', width: 8.5, kind: 'count', group: RM },
    { key: 'remarkDate', header: 'Latest Remark Date', width: 12.5, kind: 'date', group: RM },
    { key: 'remark', header: 'Latest Remark', width: 40, kind: 'text', wrap: true, group: RM }
  ];
}

function accusedColumns() {
  const P = 'Proposal of the petition';
  return [
    { key: 'sl', header: 'Sl. No.', width: 6.5 },
    { key: 'district', header: 'District', width: 17, kind: 'text' },
    { key: 'petitionNo', header: 'Petition No.', width: 31, kind: 'link' },
    { key: 'no', header: 'Accused No.', width: 8.5, kind: 'count', group: 'Accused' },
    { key: 'name', header: 'Accused Name', width: 24, kind: 'text', wrap: true, group: 'Accused' },
    { key: 'designation', header: 'Designation', width: 20, kind: 'text', wrap: true, group: 'Accused' },
    { key: 'office', header: 'Office', width: 24, kind: 'text', wrap: true, group: 'Accused' },
    { key: 'department', header: 'Department', width: 24, kind: 'text', wrap: true, group: 'Accused' },
    { key: 'subDepartment', header: 'Sub Department', width: 20, kind: 'text', wrap: true, group: 'Accused' },
    { key: 'caDesignation', header: 'CA Designation', width: 24, kind: 'text', wrap: true, group: 'Competent Authority' },
    { key: 'caDepartment', header: 'CA Department', width: 22, kind: 'text', wrap: true, group: 'Competent Authority' },
    { key: 'caSubDepartment', header: 'CA Sub Department', width: 18, kind: 'text', wrap: true, group: 'Competent Authority' },
    { key: 'caPlace', header: 'CA Office / Place', width: 18, kind: 'text', wrap: true, group: 'Competent Authority' },
    { key: 'sentDate', header: 'Date Sent to CA', width: 12.5, kind: 'date', group: 'CA decision' },
    { key: 'decision', header: 'CA Decision', width: 12, group: 'CA decision', tone: (r) => decisionTone(r.decision) },
    { key: 'receivedDate', header: 'Received from CA', width: 12.5, kind: 'date', group: 'CA decision' },
    { key: 'toUnit', header: 'CA Sent to Unit', width: 12.5, kind: 'date', group: 'CA decision' },
    { key: 'days', header: 'Days Pending', width: 9, kind: 'count', group: 'CA decision', tone: overTone },
    { key: 'period', header: 'Pending Period', width: 17, group: 'CA decision', tone: overTone },
    { key: 'petitionDecision', header: 'CA Decision (petition)', width: 15, group: P, tone: (r) => decisionTone(r.petitionDecision) },
    { key: 'peStatus', header: 'PE Status', width: 16, group: P, tone: (r) => (r.peStatus === 'Not entered' ? { color: C.muted } : null) }
  ];
}

function accusedLines(recs, { today, registerUrl }) {
  const out = [];
  recs.forEach(rec => {
    const p = rec.p;
    (p.respondents || []).forEach((r, i) => {
      const decision = CA_STATUS_LABELS[caDecisionOf([r]).status];
      const pending = decision === 'Pending';
      const since = pending ? pendingSinceDate(p, [r]) : null;
      out.push({
        district: rec.district,
        petitionNo: { text: txt(p.petitionNo), url: p.petitionNo ? registerUrl(p.petitionNo) : '' },
        no: i + 1,
        name: txt(r.name),
        designation: txt(r.designation),
        office: txt(r.office),
        department: txt(r.department),
        subDepartment: txt(r.subDepartment),
        caDesignation: txt(r.caDesignation),
        caDepartment: txt(r.caDepartment),
        caSubDepartment: txt(r.caSubDepartment),
        caPlace: txt(r.caPlace),
        sentDate: xlDate(r.permissionSentDate || p.proposalSentDate),
        decision,
        receivedDate: xlDate(r.permissionReceivedFromCA),
        toUnit: xlDate(r.caSentToUnit),
        days: since ? daysBetween(since, today) : null,
        period: since ? (isPendingOverLimit(since, today) ? 'More than 4 months' : 'Less than 4 months') : '',
        petitionDecision: CA_STATUS_LABELS[rec.ca.status],
        _petitionSent: rec.sentDate ? rec.sentDate.getTime() : Infinity,
        peStatus: rec.pe || 'Not entered'
      });
    });
  });
  return out;
}

/* ----- Summary ----- */
function writeSummarySheet(wb, info, { summary, overview, ageing, report, sheets, districtCount }) {
  const ws = addSheet(wb, 'Summary', { title: 'District-wise Report — Summary', landscape: false, tabColor: C.navy });
  const widths = [2, 46, 13, 11, 62];
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const lastCol = widths.length;
  writeHeading(ws, lastCol, 'District-wise Report — Summary', info);
  bandRow(ws, 4, lastCol, info.line2, { size: 10, bold: false, italic: true, color: C.soft, fill: C.band, height: 18 });
  let r = 6;
  let secNo = 0;

  const section = (title, heads = ['Petitions', '%', 'What it is']) => {
    const row = ws.getRow(r);
    secNo++;
    [`${secNo}.  ${title}`, ...heads].forEach((v, i) => {
      const cell = row.getCell(2 + i);
      cell.value = v;
      cell.font = font({ bold: true, color: C.white, size: i === 0 ? 11 : 10 });
      cell.fill = solid(C.blue);
      cell.alignment = { horizontal: i === 0 || i === 3 ? 'left' : 'center', vertical: 'middle', wrapText: true };
      cell.border = box(C.black);
    });
    row.height = title.length > 46 ? 34 : 22;
    r++;
  };
  const line = (label, value, { pctOf, pct, note = '', bold = false, indent = 0, tone, check, fmt = COUNT_FMT } = {}) => {
    const row = ws.getRow(r);
    const lc = row.getCell(2);
    lc.value = label;
    lc.alignment = { horizontal: 'left', vertical: 'middle', indent, wrapText: true };
    const vc = row.getCell(3);
    vc.value = value;
    vc.numFmt = fmt;
    vc.alignment = { horizontal: 'center', vertical: 'middle' };
    const pc = row.getCell(4);
    if (pctOf) {
      const base = typeof value === 'number' ? value : value?.result;
      pc.value = { formula: `IF(${pctOf.ref}=0,0,C${r}/${pctOf.ref})`, result: pctOf.n ? base / pctOf.n : 0 };
      pc.numFmt = PCT_FMT;
    } else if (pct !== undefined) pc.value = pct;
    pc.alignment = { horizontal: 'center', vertical: 'middle' };
    const nc = row.getCell(5);
    nc.value = check || note;
    nc.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    const zero = value === 0 || (value && value.result === 0);
    const t = tone || {};
    const bad = !!check && String(check.result).startsWith('✗');
    [lc, vc, pc, nc].forEach((cell, i) => {
      cell.font = font({
        bold: bold || (i === 1),
        size: i === 3 ? 9.5 : 10.5,
        italic: i === 3 && !check,
        color: i === 3 ? (check ? (bad ? C.overText : C.okText) : C.soft) : (i === 1 && zero ? C.muted : t.color || C.text)
      });
      cell.fill = solid(t.fill || (bold ? C.total : C.white));
      cell.border = box(bold ? C.black : C.grid);
    });
    const lines = Math.max(1, Math.ceil(String(nc.value?.result ?? nc.value ?? '').length / 68), Math.ceil(String(label).length / 50));
    row.height = Math.max(18, lines * 13 + 5);
    return r++;
  };
  const ref = (rowNo) => `$C$${rowNo}`;
  const gap = () => { r++; };

  // 1. Proposals
  section('Proposals received at HQ');
  const rRec = line('Received at HQ', summary.received, { pct: 1, note: 'Every petition of the period (Reports: Received at HQ).' });
  ws.getCell(rRec, 4).numFmt = PCT_FMT;
  const recRef = { ref: ref(rRec), n: summary.received };
  const rNot = line('Not Sent to CA', summary.notSent, { pctOf: recRef, note: 'Date Sent to CA not entered yet, and not returned to the district.', tone: { color: 'FF7A5200' } });
  const rBack = line('Back to District', summary.back, { pctOf: recRef, note: 'Returned to the district with remarks.', tone: { color: 'FF7E2A34' } });
  const rSent = line('Sent to CA', summary.sent, { pctOf: recRef, note: 'Proposal sent to the Competent Authority (Date Sent to CA entered).', bold: false, tone: { color: C.navy } });
  const sentRef = { ref: ref(rSent), n: summary.sent };
  line('Total', { formula: `C${rNot}+C${rBack}+C${rSent}`, result: summary.notSent + summary.back + summary.sent }, {
    bold: true,
    check: {
      formula: `IF(C${r}=C${rRec},"✓ Not Sent + Back + Sent = Received at HQ","✗ Does not add up to Received at HQ — please check")`,
      result: summary.notSent + summary.back + summary.sent === summary.received ? '✓ Not Sent + Back + Sent = Received at HQ' : '✗ Does not add up to Received at HQ — please check'
    }
  });
  gap();

  // 2. CA decision
  const ov = (key) => overview.total.cells[key]?.length || 0;
  section('CA decision on the proposals Sent to CA', ['Petitions', '% of Sent', 'What it is']);
  const caRows = [
    line('Obtained', ov('obtained'), { pctOf: sentRef, note: 'CA decided for every accused; permission obtained for at least one.', tone: STATUS_TONES.Obtained }),
    line('Rejected', ov('rejected'), { pctOf: sentRef, note: 'CA decided for every accused and rejected every one.', tone: STATUS_TONES.Rejected }),
    line('Pending', ov('pending'), { pctOf: sentRef, note: 'No accused has a CA decision yet.', tone: STATUS_TONES.Pending }),
    line('Partial Pending', ov('partial'), { pctOf: sentRef, note: 'CA decided for some accused; the others are still pending.', tone: STATUS_TONES['Partial Pending'] })
  ];
  const caSum = ov('obtained') + ov('rejected') + ov('pending') + ov('partial');
  line('Total', { formula: `SUM(C${caRows[0]}:C${caRows[3]})`, result: caSum }, {
    bold: true, pctOf: sentRef,
    check: { formula: `IF(C${r}=C${rSent},"✓ Adds up to Sent to CA","✗ Does not add up to Sent to CA — please check")`, result: caSum === summary.sent ? '✓ Adds up to Sent to CA' : '✗ Does not add up to Sent to CA — please check' }
  });
  gap();

  // 3. Awaited, by how long
  const ag = (key) => ageing.total.cells[key]?.length || 0;
  section('CA decision awaited (Pending + Partial Pending)', ['Petitions', '% of awaited', 'What it is']);
  const rAw = line('Awaiting CA decision', ag('awaiting'), { pct: 1, tone: { color: C.navy } });
  ws.getCell(rAw, 4).numFmt = PCT_FMT;
  const awPct = summary.sent ? Math.round((ag('awaiting') / summary.sent) * 1000) / 10 : 0;
  ws.getCell(rAw, 5).value = `Pending + Partial Pending — ${awPct}% of Sent to CA. The CA has 3 months + 1 month extension (4 months) to decide.`;
  const awRef = { ref: ref(rAw), n: ag('awaiting') };
  const rLt = line('Less than 4 months', ag('awaitingLt'), { pctOf: awRef, indent: 1, note: 'Within the time the CA has (up to 4 months from the oldest date sent to CA).' });
  const rGt = line('More than 4 months', ag('awaitingGt'), { pctOf: awRef, indent: 1, note: 'Past the 4 months — to be followed up with the CA.', tone: { color: C.overText, fill: C.overFill } });
  const bands = [
    line('4 to 6 months', ag('age4to6'), { pctOf: awRef, indent: 3, note: 'Of the More than 4 months.' }),
    line('6 to 12 months', ag('age6to12'), { pctOf: awRef, indent: 3, note: 'Of the More than 4 months.' }),
    line('More than 1 year', ag('ageOver12'), { pctOf: awRef, indent: 3, note: 'Of the More than 4 months.', tone: { color: C.overText } })
  ];
  line('Check', { formula: `C${rLt}+C${rGt}`, result: ag('awaitingLt') + ag('awaitingGt') }, {
    bold: true,
    check: {
      formula: `IF(AND(C${r}=C${rAw},SUM(C${bands[0]}:C${bands[2]})=C${rGt}),"✓ Less + More = Awaiting; the three bands = More than 4 months","✗ Does not add up — please check")`,
      result: (ag('awaitingLt') + ag('awaitingGt') === ag('awaiting') && ag('age4to6') + ag('age6to12') + ag('ageOver12') === ag('awaitingGt'))
        ? '✓ Less + More = Awaiting; the three bands = More than 4 months' : '✗ Does not add up — please check'
    }
  });
  const oldest = [...ageing.total.cells.awaiting].filter(s => s.since).sort((a, b) => a.since - b.since)[0];
  if (oldest) {
    const rOld = line('Waiting longest — Pending Since', xlDate(oldest.since), {
      fmt: DATE_FMT,
      note: `${txt(oldest.rec.p.petitionNo)} (${oldest.rec.district}) — ${daysBetween(oldest.since, info.today).toLocaleString('en-IN')} days.`
    });
    ws.getCell(rOld, 3).font = font({ bold: true, color: C.overText });
  }
  gap();

  // 4. PE status
  section('PE status of the proposals Sent to CA', ['Petitions', '% of Sent', 'What it is']);
  const peRows = [
    line('Pending CA (PE not entered)', summary.pendingCA, { pctOf: sentRef, note: 'Sent to CA, PE status not entered yet (Reports: Pending CA).' }),
    ...overview.columns.filter(c => c.group === 'PE Status (of Sent to CA)' && c.key !== 'peNotEntered').map(c => (
      line(c.header, ov(c.key), { pctOf: sentRef, indent: 1, note: c.key === 'peOther' ? 'A PE status outside the five above.' : 'PE action taken.' })
    ))
  ];
  const peSum = peRows.length ? overview.columns.filter(c => c.group === 'PE Status (of Sent to CA)').reduce((n, c) => n + ov(c.key), 0) : 0;
  line('Total', { formula: `SUM(C${peRows[0]}:C${peRows[peRows.length - 1]})`, result: peSum }, {
    bold: true, pctOf: sentRef,
    check: { formula: `IF(C${r}=C${rSent},"✓ Adds up to Sent to CA","✗ Does not add up to Sent to CA — please check")`, result: peSum === summary.sent ? '✓ Adds up to Sent to CA' : '✗ Does not add up to Sent to CA — please check' }
  });
  line('PE Action Taken', summary.peAction, { pctOf: sentRef, note: `${PE_STATUS_COLUMNS.join(' + ')} (Reports: PE Action Taken).`, tone: { color: C.navy } });
  gap();

  // 5. Districts waiting longest
  const ranked = ageing.rows
    .map(row => ({ label: row.label, gt: row.cells.awaitingGt.length, sent: row.cells.sentToCa.length, since: row.cells.awaiting.filter(s => s.since).reduce((m, s) => (!m || s.since < m ? s.since : m), null) }))
    .filter(x => x.gt > 0)
    .sort((a, b) => b.gt - a.gt || a.label.localeCompare(b.label))
    .slice(0, 10);
  if (districtCount > 1 && ranked.length) {
    section(`Districts with the most proposals over 4 months${ranked.length === 10 ? ' (top 10)' : ''}`, ['More than 4 months', '% of its Sent', 'District details']);
    ranked.forEach(x => {
      const rr = line(x.label, x.gt, { note: `Sent to CA: ${x.sent.toLocaleString('en-IN')}${x.since ? `   ·   Pending since (oldest): ${fmtDate(x.since)}` : ''}` });
      ws.getCell(rr, 4).value = x.sent ? x.gt / x.sent : 0;
      ws.getCell(rr, 4).numFmt = PCT_FMT;
      ws.getCell(rr, 3).font = font({ bold: true, color: C.overText });
    });
    gap();
  }

  // 6. The report chosen on the dashboard
  const n = (key) => report.total.cells[key]?.length || 0;
  section(`Report chosen on the dashboard: ${report.type.label}`, ['Petitions', '', 'What it is']);
  report.columns.forEach(c => {
    line(c.group ? `${c.group} — ${c.header}` : c.header, n(c.key), { bold: c.key === report.mainColumn, note: c.key === report.mainColumn ? report.type.note : '' });
  });
  gap();

  // 7. Sheets
  section('Sheets in this workbook (click to open)', ['', '', 'What it has']);
  sheets.forEach(s => {
    const row = ws.getRow(r);
    const lc = row.getCell(2);
    lc.value = sheetLink(s.name);
    lc.font = font({ color: C.link, underline: true, bold: true });
    lc.alignment = { horizontal: 'left', vertical: 'middle' };
    const nc = row.getCell(5);
    nc.value = s.about;
    nc.font = font({ size: 9.5, color: C.soft });
    nc.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    for (let col = 2; col <= 5; col++) row.getCell(col).border = box();
    row.height = Math.max(18, Math.ceil(s.about.length / 70) * 13 + 5);
    r++;
  });
  gap();

  // 8. Definitions
  section('How the counts are made', ['', '', '']);
  const defs = [
    ['Counted petition-wise', 'A petition is counted once, however many accused it has. Only the Accused & CA sheet lists accused one by one, for follow-up.'],
    ['Period', 'By Date Sent to CA, as in the Reports page; a petition not yet sent is dated by the day it was registered.'],
    ['Sent to CA', 'Date Sent to CA is entered (on the petition or for an accused), and the proposal is not returned to the district.'],
    ['CA decision of a petition', 'From the permission status of its accused: Obtained, Rejected, Pending (none decided) or Partial Pending (some decided).'],
    ['More / Less than 4 months', 'Counted from the oldest date sent to CA of the accused still pending. The CA has 3 months + 1 month extension; exactly 4 months is Less than 4 months.'],
    ['Pending CA', 'Sent to CA and the PE status is not entered yet.'],
    ['Department-wise', 'By the department of the accused; a petition with accused of two departments is under both, and the Total counts it once.']
  ];
  defs.forEach(([term, def]) => {
    const row = ws.getRow(r);
    const tc = row.getCell(2);
    tc.value = term;
    tc.font = font({ bold: true });
    tc.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    ws.mergeCells(r, 3, r, 5);
    const dc = row.getCell(3);
    dc.value = def;
    dc.font = font({ size: 10, color: C.soft });
    dc.alignment = { horizontal: 'left', vertical: 'top', wrapText: true };
    for (let col = 2; col <= 5; col++) row.getCell(col).border = box();
    row.height = Math.max(18, Math.ceil(def.length / 92) * 13.5 + 5);
    r++;
  });

  ws.views = [{ showGridLines: false }];
  return ws;
}

/* ----- The workbook ----- */
export async function exportDistrictWiseWorkbook({
  records = [],
  typeKey = 'sent',
  districtOrder = [],
  scopeLabel = 'State-wide',
  periodLabel = 'All years'
} = {}) {
  const today = new Date();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const registerUrl = (no) => `${origin}/register?search=${encodeURIComponent(no)}`;
  const posOf = (d) => { const i = districtOrder.indexOf(d); return i === -1 ? districtOrder.length : i; };
  const byTableOrder = (a, b) => posOf(a.district) - posOf(b.district)
    || (a.sentDate?.getTime() ?? Infinity) - (b.sentDate?.getTime() ?? Infinity)
    || a.petitionNo.text.localeCompare(b.petitionNo.text);

  const type = REPORT_TYPES.find(t => t.key === typeKey) || REPORT_TYPES[0];
  const report = buildDistrictWiseReport(records, type.key, districtOrder);
  const overview = buildDistrictWiseReport(records, WORKBOOK_TYPES.overview, districtOrder);
  const ageing = buildDistrictWiseReport(records, WORKBOOK_TYPES.ageing, districtOrder);
  const departments = buildDistrictWiseReport(records, WORKBOOK_TYPES.departments, districtOrder);
  const summary = summarizeProposals(records);

  const generatedBy = localStorage.getItem('fullName') || '';
  const stamp = `${fmtDate(today)} ${today.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}`;
  const info = {
    today,
    line: `Jurisdiction: ${scopeLabel}   ·   Period: ${periodLabel} (by Date Sent to CA)   ·   Counted petition-wise`,
    line2: `Report chosen on the dashboard: ${type.label}   ·   Generated: ${stamp}${generatedBy ? ` by ${generatedBy}` : ''}`
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = generatedBy || 'Karnataka Lokayukta 17-A';
  wb.lastModifiedBy = generatedBy || 'Karnataka Lokayukta 17-A';
  wb.created = today;
  wb.modified = today;
  wb.title = `District-wise Report — ${type.label}`;
  wb.subject = 'Section 17-A proposals — district-wise report';
  wb.company = 'Karnataka Lokayukta';
  wb.calcProperties = { fullCalcOnLoad: true };

  // Sheet names and what each has (for the index on the Summary)
  const byDept = !!type.byDepartment;
  const reportSheet = safeSheetName(`Report - ${type.label}`);
  const listSheet = safeSheetName(`${type.label} - Petitions`);
  const sheets = [
    { name: reportSheet, about: `The table on the dashboard for "${type.label}", ${byDept ? 'department' : 'district'} by ${byDept ? 'department' : 'district'}.` },
    { name: listSheet, about: `The ${report.total.cells[report.mainColumn].length.toLocaleString('en-IN')} petitions counted in "${report.columns.find(c => c.key === report.mainColumn)?.header || type.label}" of that table, with every detail.` },
    { name: 'District-wise (All)', about: 'Every count side by side: Proposals, CA Decision, More / Less than 4 months and PE Status, for each district.' },
    { name: 'CA Pending Age', about: 'Pending and Partial Pending, each split at 4 months, and the More than 4 months by how long (4–6 months, 6–12 months, more than 1 year), with the oldest date for each district.' },
    { name: 'Department-wise', about: 'The same counts by the department of the accused.' },
    { name: 'All Petitions', about: `All ${summary.received.toLocaleString('en-IN')} petitions of the period, one row each — Sent to CA, Not Sent and Back to District — with filters on every column.` },
    { name: 'Accused & CA', about: 'One row per accused of the proposals Sent to CA: department, Competent Authority, dates and CA decision — for follow-up with the CA. Counts stay petition-wise.' }
  ];

  writeSummarySheet(wb, info, { summary, overview, ageing, report, sheets, districtCount: ageing.rows.length });

  writeMatrixSheet(wb, info, {
    name: reportSheet,
    title: `${byDept ? 'Department' : 'District'}-wise Report — ${type.label}`,
    report,
    rowHeader: byDept ? 'Department' : 'District',
    note: type.note,
    tabColor: 'FF7E2A34',
    linkNote: { sheet: listSheet, label: `→ See the petitions counted: sheet "${listSheet}"` }
  });

  const mainCol = report.columns.find(c => c.key === report.mainColumn);
  const listed = report.total.cells[report.mainColumn].map(s => petitionLine(s.rec, { today, registerUrl }));
  // Pending / Partial Pending lists: the longest waiting first; the others in the district order
  const longestFirst = !!mainCol?.aged || type.key === 'pending' || type.key === 'partial';
  listed.sort(longestFirst ? ((a, b) => b._days - a._days || byTableOrder(a, b)) : byTableOrder);
  writeListSheet(wb, info, {
    name: listSheet,
    title: `Petitions counted — ${type.label} (${listed.length.toLocaleString('en-IN')})`,
    cols: petitionColumns({ withProposal: false }),
    rows: listed,
    note: `${type.note} One row per petition${longestFirst ? ', the longest waiting first' : ', in the order of the districts'}. Click a Petition No. to open it in the register; use the filter arrows to narrow the list.`,
    tabColor: 'FF7E2A34'
  });

  writeMatrixSheet(wb, info, {
    name: 'District-wise (All)',
    title: 'District-wise — all counts',
    report: overview,
    rowHeader: 'District',
    note: WORKBOOK_TYPES.overview.note,
    tabColor: C.blue
  });

  const oldestOf = (row) => row.cells.awaiting.filter(s => s.since).reduce((m, s) => (!m || s.since < m ? s.since : m), null);
  writeMatrixSheet(wb, info, {
    name: 'CA Pending Age',
    title: 'CA decision awaited — by how long (Pending and Partial Pending)',
    report: ageing,
    rowHeader: 'District',
    note: WORKBOOK_TYPES.ageing.note,
    tabColor: 'FFC0504D',
    extraCols: [
      { key: 'oldest', header: 'Pending Since (oldest)', group: 'Longest waiting', width: 13, numFmt: DATE_FMT, value: (row) => xlDate(oldestOf(row)) },
      {
        key: 'days', header: 'Days', group: 'Longest waiting', width: 9, numFmt: COUNT_FMT,
        value: (row) => { const d = oldestOf(row); return d ? daysBetween(d, today) : null; },
        tone: (v, row) => (isPendingOverLimit(oldestOf(row), today) ? C.overText : C.text)
      }
    ]
  });

  writeMatrixSheet(wb, info, {
    name: 'Department-wise',
    title: 'Department-wise — all counts (by the department of the accused)',
    report: departments,
    rowHeader: 'Department',
    note: WORKBOOK_TYPES.departments.note,
    tabColor: 'FF2E7D32'
  });

  const all = records.map(rec => petitionLine(rec, { today, registerUrl }));
  const proposalOrder = { 'Sent to CA': 0, 'Not Sent to CA': 1, 'Back to District': 2 };
  all.sort((a, b) => posOf(a.district) - posOf(b.district) || proposalOrder[a.proposal] - proposalOrder[b.proposal] || byTableOrder(a, b));
  writeListSheet(wb, info, {
    name: 'All Petitions',
    title: `All petitions of the period (${all.length.toLocaleString('en-IN')})`,
    cols: petitionColumns({ withProposal: true }),
    rows: all,
    note: `Sent to CA ${summary.sent.toLocaleString('en-IN')} + Not Sent to CA ${summary.notSent.toLocaleString('en-IN')} + Back to District ${summary.back.toLocaleString('en-IN')} = ${summary.received.toLocaleString('en-IN')} petitions. One row per petition; filter "Sent / Not Sent / Back" or any other column with the arrows. Click a Petition No. to open it in the register.`,
    tabColor: 'FF595959'
  });

  const sentRecs = records.filter(r => r.sent);
  const accused = accusedLines(sentRecs, { today, registerUrl });
  accused.sort((a, b) => posOf(a.district) - posOf(b.district)
    || a._petitionSent - b._petitionSent
    || a.petitionNo.text.localeCompare(b.petitionNo.text)
    || a.no - b.no);
  writeListSheet(wb, info, {
    name: 'Accused & CA',
    title: `Accused of the proposals Sent to CA — ${accused.length.toLocaleString('en-IN')} accused in ${sentRecs.length.toLocaleString('en-IN')} petitions`,
    cols: accusedColumns(),
    rows: accused,
    note: 'One row per accused, for follow-up with the Competent Authority. This sheet is a list, not a count: every count in this workbook is petition-wise. Days Pending: from the date sent to CA, for accused still pending.',
    tabColor: 'FF595959',
    emptyText: 'No proposals sent to CA in this period.'
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const file = [
    '17-A_District-wise_Report',
    fileSlug(type.label),
    fileSlug(scopeLabel),
    fileSlug(periodLabel),
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  ].filter(Boolean).join('_');
  saveAs(blob, `${file}.xlsx`);
  return { sheets: wb.worksheets.length, petitions: summary.received, listed: listed.length };
}
