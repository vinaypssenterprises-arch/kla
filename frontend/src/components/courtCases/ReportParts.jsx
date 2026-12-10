import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, ChevronDown, ArrowUp, ArrowDown } from 'lucide-react';

/* Building blocks shared by the Case Details dashboard and reports: compact panels, tiles,
 * stacked bars and one sortable table that also feeds the Excel export. */

export const fmt = (n) => Number(n || 0).toLocaleString('en-IN');

// A count that opens those cases in the register; zero is a quiet dot
export function CountLink({ value, to, tone = '', strong = false }) {
  if (!value) return <span className="text-slate-300 select-none">·</span>;
  const weight = strong ? 'font-bold' : 'font-semibold';
  if (!to) return <span className={`${weight} ${tone}`}>{fmt(value)}</span>;
  return (
    <Link to={to} className={`${weight} underline-offset-2 hover:underline ${tone || 'text-ink-text hover:text-[#000E89]'}`}>
      {fmt(value)}
    </Link>
  );
}

export function Panel({ icon: Icon, title, subtitle, action, children, className = '', bodyClass = 'p-3.5', id }) {
  return (
    <section id={id} className={`bg-white border border-[#D5DEF0] rounded-xl shadow-[0_1px_2px_rgba(0,14,137,0.05)] flex flex-col min-w-0 overflow-hidden print:overflow-visible print:shadow-none ${className}`}>
      <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-[#E4EAF6] bg-[#F6F8FD] min-h-[42px]">
        <div className="flex items-center gap-2 min-w-0">
          {Icon && <Icon className="w-4 h-4 text-[#000E89] flex-shrink-0" />}
          <div className="min-w-0">
            <h3 className="text-[13.5px] font-serif font-bold text-ink-text leading-tight truncate">{title}</h3>
            {subtitle && <p className="text-[11px] text-ink-text-soft leading-snug truncate" title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</p>}
          </div>
        </div>
        {action && <div className="flex-shrink-0 flex items-center gap-2">{action}</div>}
      </div>
      <div className={`flex-1 min-h-0 ${bodyClass}`}>{children}</div>
    </section>
  );
}

// One stacked bar: parts of a whole. Segments keep a 2px gap; `scale` shortens the bar against the longest row.
export function SegBar({ segments, height = 10, scale = 1, className = '' }) {
  const shown = segments.filter(s => s.value > 0);
  const sum = shown.reduce((n, s) => n + s.value, 0);
  if (!sum) return <div className={`rounded-[3px] bg-[#EEF1F7] ${className}`} style={{ height }} />;
  return (
    <div
      className={`flex gap-[2px] ${className}`}
      style={{ height, width: `${Math.max(2, Math.min(1, scale) * 100)}%` }}
      role="img"
      aria-label={shown.map(s => `${s.label}: ${s.value}`).join(', ')}
    >
      {shown.map((s, i) => (
        <div
          key={s.key}
          title={`${s.label}: ${fmt(s.value)} (${Math.round((s.value / sum) * 100)}%)`}
          className={`h-full ${i === 0 ? 'rounded-l-[3px]' : ''} ${i === shown.length - 1 ? 'rounded-r-[3px]' : ''}`}
          style={{ flex: s.value, backgroundColor: s.color, minWidth: 2 }}
        />
      ))}
    </div>
  );
}

export function Legend({ items, className = '' }) {
  return (
    <div className={`flex items-center gap-x-3 gap-y-1 flex-wrap text-[11px] font-medium text-ink-text-soft ${className}`}>
      {items.map(it => (
        <span key={it.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: it.color }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

// Small switch between views of the same report
export function Segmented({ options, value, onChange, className = '' }) {
  return (
    <div className={`inline-flex items-center p-0.5 rounded-lg bg-[#E9EEF8] border border-[#D5DEF0] no-print ${className}`}>
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`px-2.5 py-1 rounded-md text-[11.5px] font-bold whitespace-nowrap transition-colors ${
            value === o.value ? 'bg-white text-[#000E89] shadow-[0_1px_2px_rgba(0,14,137,0.18)]' : 'text-ink-text-soft hover:text-ink-text'
          }`}
        >
          {o.label}
          {o.count !== undefined && <span className="ml-1.5 font-mono text-[10.5px] opacity-70">{fmt(o.count)}</span>}
        </button>
      ))}
    </div>
  );
}

/* Headline tile: label, the number, and one line of context. `solid` is the anchor tile. */
export function StatTile({ icon: Icon, label, value, color = '#000E89', to, share, caption, children, solid = false }) {
  const Box = to ? Link : 'div';
  return (
    <Box
      {...(to ? { to } : {})}
      className={`group relative block rounded-xl border pl-4 pr-3.5 py-2.5 overflow-hidden transition-shadow hover:shadow-[0_4px_14px_rgba(0,14,137,0.14)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A15E] ${
        solid ? 'bg-[#000E89] border-[#000E89] text-white' : 'bg-white border-[#D5DEF0] text-ink-text'
      }`}
    >
      <span className="absolute left-0 top-0 bottom-0 w-[4px]" style={{ backgroundColor: solid ? '#F5C542' : color }} />
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[10.5px] font-bold uppercase tracking-[0.07em] truncate ${solid ? 'text-[#C9D6F7]' : 'text-ink-text-soft'}`}>{label}</span>
        {Icon && <Icon className="w-4 h-4 flex-shrink-0" style={{ color: solid ? '#F5C542' : color }} />}
      </div>
      <div className="flex items-baseline gap-2 mt-0.5">
        <span className="font-serif text-[27px] font-bold leading-none tabular-nums">{fmt(value)}</span>
        {share !== undefined && <span className={`text-[11.5px] font-semibold tabular-nums ${solid ? 'text-[#C9D6F7]' : 'text-ink-text-soft'}`}>{share}</span>}
      </div>
      {children && <div className="mt-2">{children}</div>}
      {caption && <div className={`mt-1.5 text-[11px] leading-snug truncate ${solid ? 'text-[#C9D6F7]' : 'text-ink-text-soft'}`} title={typeof caption === 'string' ? caption : undefined}>{caption}</div>}
    </Box>
  );
}

/* ── One table for every report ───────────────────────────────────────────────────────
 * columns: { key, header, group, align: 'left', value(row, ctx), render(row, ctx), to(row, ctx),
 *            tone, strong, dot, total: 'sum' | value | node, sortable, thClass, tdClass, title,
 *            screen: false (Excel only), excel: false (screen only), excelHeader, excelValue, excelWidth }
 * Numbers are centred, sortable from the header, and link into the register through `to`.
 * `getChildren(row)` makes a row expandable (sub-rows use the same columns; ctx.child is true). */
const cell = 'px-2.5 py-[7px] text-[12.5px] border-b border-[#E4EAF6] tabular-nums';
const head = 'px-2.5 text-[10px] uppercase tracking-[0.05em] font-bold text-[#13266F] bg-[#EAF0FB] border-b border-[#C9D6F0] leading-tight';

const sortRows = (rows, col, dir) => {
  const get = col.sortValue || col.value;
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a, {});
    const y = get(b, {});
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sign;
  });
};

export const columnTotal = (col, rows) => {
  if (col.total === 'sum') return rows.reduce((n, r) => n + (Number(col.value(r, {})) || 0), 0);
  return col.total;
};

export function DataTable({
  columns: allColumns, rows, rowKey, totalLabel = 'Total', showTotals = true, defaultSort = null, maxHeightClass = '',
  empty = 'Nothing to show.', getChildren, onRowClick, minWidthClass = ''
}) {
  // `screen: false` columns exist only for the Excel export
  const columns = useMemo(() => allColumns.filter(c => c.screen !== false), [allColumns]);
  const [sort, setSort] = useState(defaultSort);
  const [open, setOpen] = useState(() => new Set());

  const sorted = useMemo(() => {
    const col = sort && columns.find(c => c.key === sort.key);
    return col ? sortRows(rows, col, sort.dir) : rows;
  }, [rows, sort, columns]);

  const toggleSort = (col) => setSort(prev => {
    const first = col.align === 'left' ? 'asc' : 'desc';
    if (!prev || prev.key !== col.key) return { key: col.key, dir: first };
    if (prev.dir === first) return { key: col.key, dir: first === 'asc' ? 'desc' : 'asc' };
    return defaultSort && defaultSort.key !== col.key ? defaultSort : null;
  });
  const toggleOpen = (key) => setOpen(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  // Section bands over the columns that share a `group`
  const hasGroups = columns.some(c => c.group);
  const bands = [];
  columns.forEach(c => {
    const last = bands[bands.length - 1];
    if (last && last.group === (c.group || '')) last.span++;
    else bands.push({ group: c.group || '', span: 1 });
  });

  const content = (col, row, ctx) => {
    if (col.render) return col.render(row, ctx);
    const v = col.value(row, ctx);
    if (typeof v === 'string') return v || <span className="text-slate-300">—</span>;
    return <CountLink value={v} to={col.to ? col.to(row, ctx) : null} tone={col.tone} strong={col.strong} />;
  };
  const tdClass = (col, extra = '') =>
    `${cell} ${col.align === 'left' ? 'text-left' : 'text-center'} ${col.strong ? 'bg-[#F1F5FD] text-ink-text' : ''} ${col.tdClass || ''} ${extra}`;

  if (!rows.length) return <p className="px-5 py-10 text-center text-[13px] text-ink-text-soft">{empty}</p>;

  return (
    <div className={`report-table overflow-auto print:overflow-visible print:max-h-none ${maxHeightClass}`}>
      <table className={`w-full border-separate border-spacing-0 ${minWidthClass}`}>
        <thead>
          {hasGroups && (
            <tr>
              <th className={`${head} sticky top-0 z-20 h-[24px] !border-b-0`} />
              {bands.map((b, i) => (
                <th key={i} colSpan={b.span} className={`${head} sticky top-0 z-20 h-[24px] text-center ${b.group ? 'border-l border-l-[#C9D6F0] !text-[#000E89]' : '!border-b-0'}`}>
                  {b.group}
                </th>
              ))}
            </tr>
          )}
          <tr>
            <th className={`${head} sticky z-20 w-10 text-center py-2 ${hasGroups ? 'top-[24px]' : 'top-0'}`}>Sl</th>
            {columns.map(col => {
              const active = sort?.key === col.key;
              const sortable = col.sortable !== false;
              return (
                <th
                  key={col.key}
                  title={col.title}
                  aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={`${head} sticky z-20 py-2 ${hasGroups ? 'top-[24px]' : 'top-0'} ${col.align === 'left' ? 'text-left' : 'text-center'} ${col.strong ? '!bg-[#DCE6F8]' : ''} ${col.thClass || ''}`}
                >
                  <button
                    type="button"
                    disabled={!sortable}
                    onClick={() => toggleSort(col)}
                    className={`inline-flex items-center gap-1 uppercase font-bold tracking-[0.05em] print:hidden ${col.align === 'left' ? '' : 'justify-center'} ${sortable ? 'hover:text-[#000E89] cursor-pointer' : 'cursor-default'} ${active ? 'text-[#000E89]' : ''}`}
                  >
                    {col.dot && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: col.dot }} />}
                    <span>{col.header}</span>
                    {active && (sort.dir === 'asc' ? <ArrowUp className="w-3 h-3 flex-shrink-0 no-print" /> : <ArrowDown className="w-3 h-3 flex-shrink-0 no-print" />)}
                  </button>
                  {/* A button is not painted again when the heading repeats on the next printed page; plain text is */}
                  <span className={`hidden print:inline-flex items-center gap-1 uppercase font-bold tracking-[0.05em] ${col.align === 'left' ? '' : 'justify-center'}`}>
                    {col.dot && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: col.dot }} />}
                    <span>{col.header}</span>
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, idx) => {
            const key = rowKey(row);
            const children = getChildren ? getChildren(row) : [];
            const isOpen = open.has(key);
            return (
              <React.Fragment key={key}>
                <tr
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`${idx % 2 ? 'bg-[#F7F9FD]' : 'bg-white'} hover:bg-[#EAF1FF] transition-colors ${onRowClick ? 'cursor-pointer' : ''}`}
                >
                  <td className={`${cell} text-center text-ink-text-faint font-mono text-[11px]`}>{idx + 1}</td>
                  {columns.map((col, ci) => (
                    <td key={col.key} className={tdClass(col)}>
                      {ci === 0 && children.length > 0 ? (
                        <div className="flex items-start gap-1">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); toggleOpen(key); }}
                            className="mt-[1px] w-[18px] h-[18px] rounded flex items-center justify-center text-[#000E89] hover:bg-[#DCE6F8] flex-shrink-0 no-print"
                            aria-expanded={isOpen}
                            aria-label={isOpen ? 'Hide the break-up' : 'Show the break-up'}
                          >
                            {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                          <div className="min-w-0 flex-1">{content(col, row, { child: false })}</div>
                        </div>
                      ) : ci === 0 && getChildren ? (
                        <div className="pl-[22px]">{content(col, row, { child: false })}</div>
                      ) : content(col, row, { child: false })}
                    </td>
                  ))}
                </tr>
                {isOpen && children.map((sub, si) => (
                  <tr key={`${key}-${si}`} className="bg-[#FBFCFF] hover:bg-[#EAF1FF] transition-colors">
                    <td className={`${cell} text-center text-slate-300 text-[10px]`}>↳</td>
                    {columns.map((col, ci) => (
                      <td key={col.key} className={tdClass(col, `!text-[12px] ${ci === 0 ? 'pl-8' : ''}`)}>
                        {content(col, sub, { child: true, parent: row })}
                      </td>
                    ))}
                  </tr>
                ))}
              </React.Fragment>
            );
          })}
        </tbody>
        {showTotals && (
          <tfoot>
            <tr>
              <td className="sticky bottom-0 z-10 px-2.5 py-2 bg-[#DCE6F8] border-t-2 border-t-[#9FB3E0]" />
              {columns.map((col, ci) => {
                const total = columnTotal(col, rows);
                return (
                  <td
                    key={col.key}
                    className={`sticky bottom-0 z-10 px-2.5 py-2 text-[12.5px] font-bold tabular-nums bg-[#DCE6F8] border-t-2 border-t-[#9FB3E0] text-[#0B1B63] ${col.align === 'left' ? 'text-left' : 'text-center'}`}
                  >
                    {ci === 0 ? <span className="uppercase tracking-wide text-[11px]">{totalLabel}</span> : typeof total === 'number' ? fmt(total) : (total ?? '')}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/* The same columns as an Excel sheet for exportTabularReportExcel */
export function excelSheet({ sheetName, reportTitle, columns, rows, totalLabel = 'TOTAL', showTotals = true, getChildren }) {
  const cols = columns.filter(c => c.excel !== false);
  const text = (col, row, ctx) => {
    const v = col.excelValue ? col.excelValue(row, ctx) : col.value(row, ctx);
    return v == null ? '' : v;
  };
  const out = [];
  rows.forEach((row, i) => {
    out.push({ __sl: i + 1, ...Object.fromEntries(cols.map(c => [c.key, text(c, row, { child: false })])) });
    (getChildren ? getChildren(row) : []).forEach(sub => {
      out.push({ __sl: '', ...Object.fromEntries(cols.map((c, ci) => [c.key, ci === 0 ? `    ↳ ${text(c, sub, { child: true, parent: row })}` : text(c, sub, { child: true, parent: row })])) });
    });
  });
  const totalsRow = showTotals
    ? { __sl: '', ...Object.fromEntries(cols.map((c, ci) => {
      const total = columnTotal(c, rows);
      return [c.key, ci === 0 ? totalLabel : (typeof total === 'number' || typeof total === 'string' ? total : '')];
    })) }
    : null;
  return {
    sheetName,
    reportTitle,
    columns: [
      { header: 'Sl No', key: '__sl', width: 7 },
      ...cols.map(c => ({
        header: c.excelHeader || (typeof c.header === 'string' ? c.header : c.key),
        key: c.key,
        width: c.excelWidth || (c.align === 'left' ? 30 : 12),
        ...(c.align === 'left' ? { align: 'left', wrap: true } : {}),
        bold: !!c.strong,
        ...(c.group ? { group: c.group } : {})
      }))
    ],
    rows: out,
    totalsRow
  };
}
