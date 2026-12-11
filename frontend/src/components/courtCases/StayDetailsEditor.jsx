import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Scale, Gavel, ChevronDown } from 'lucide-react';
import SearchableSelect from '../ui/SearchableSelect';
import { Section, Group, Field, thClass } from './FormParts';
import {
  HC_BENCHES, canonicalBench, HC_PETITION_TYPES, HC_COURT_ORDERS, CLC_OPINIONS, SC_PETITION_TYPES,
  COUNSEL_INFO_STATUSES, PARAWISE_STATUSES, HEARING_STATUSES,
  STATUS_META, petitionStatus, petitionLabel, onlyCaseNo, missingPetitionFields
} from '../../lib/courtCases';

const grid4 = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4';
const cell = 'py-2 px-3 text-[13px]';
const PETITIONER_FIELDS = ['key', 'rowNo', 'name', 'designation', 'department', 'subDepartment', 'status'];

// A block re-renders only when its own petition or its petitioners change — typing in one
// petition (or anywhere else in the form) leaves the other blocks alone.
const sameBlock = (a, b) =>
  a.petition === b.petition && a.index === b.index && a.many === b.many && a.open === b.open && a.showMissing === b.showMissing &&
  a.stayTypes === b.stayTypes && a.highCourtSpps === b.highCourtSpps && a.today === b.today && a.onChange === b.onChange && a.onToggle === b.onToggle &&
  a.petitioners.length === b.petitioners.length &&
  a.petitioners.every((p, i) => PETITIONER_FIELDS.every(f => p[f] === b.petitioners[i][f]));

const PetitionBlock = memo(function PetitionBlock({ petition: p, index, many, open, showMissing, petitioners, stayTypes, highCourtSpps, today, onChange, onToggle }) {
  const status = petitionStatus(p);
  const showSc = p.hcClcOpinion === 'Fit' || p.petitionerAppealToSc === 'Yes';
  const set = (field) => (e) => onChange(p.key, field, e.target.value);
  const miss = (field) => showMissing && !String(p[field] ?? '').trim();
  const label = petitionLabel(p);
  const stayTypeOptions = useMemo(() => [
    { value: '', label: 'Select Stay Type' },
    ...stayTypes.map(s => ({ value: s.name, label: s.name })),
    ...(p.hcStayType && !stayTypes.some(s => s.name === p.hcStayType) ? [{ value: p.hcStayType, label: `${p.hcStayType} (current)` }] : [])
  ], [stayTypes, p.hcStayType]);
  const benchKey = canonicalBench(p.hcBench);
  const benchSpps = useMemo(
    () => highCourtSpps.filter(s => canonicalBench(s.parentId) === benchKey),
    [highCourtSpps, benchKey]
  );
  const counselOptions = useMemo(() => {
    const opts = [
      { value: '', label: !benchKey ? 'Select High Court Bench first' : 'Select Name of the Counsel' },
      ...benchSpps.map(s => ({ value: s.name, label: s.name }))
    ];
    if (p.hcCounselName && !benchSpps.some(s => s.name === p.hcCounselName)) {
      opts.splice(1, 0, { value: p.hcCounselName, label: `${p.hcCounselName} (current)` });
    }
    return opts;
  }, [benchKey, benchSpps, p.hcCounselName]);

  return (
    <div className="rounded-xl border border-[#D9CFB5] bg-white shadow-2xs">
      <button
        type="button"
        onClick={() => onToggle(p.key)}
        aria-expanded={open}
        className={`w-full flex items-center gap-3 px-3 sm:px-4 py-2.5 bg-[#F8F5EE] text-left ${open ? 'border-b border-[#E3DAC4] rounded-t-xl' : 'rounded-xl'}`}
      >
        <span className="px-2.5 py-1 rounded-md bg-[#000E89] text-white text-[12px] font-semibold whitespace-nowrap">
          {many ? `Petition ${index + 1}` : 'Petition'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold text-ink-text truncate">
            {petitioners.map(a => a.name.trim() || `AGO ${a.rowNo}`).join(', ')}
          </span>
          <span className={`block font-mono text-[11.5px] truncate ${label ? 'text-ink-text-soft' : 'text-ink-text-faint'}`}>
            {label || 'Petition no. not entered'}{p.hcBench ? ` · ${p.hcBench} Bench` : ''}
          </span>
        </span>
        <span className={`stamp ${STATUS_META[status].stamp} hidden sm:inline-flex`}>{STATUS_META[status].label}</span>
        <ChevronDown className={`w-4 h-4 text-ink-text-soft flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="px-4 lg:px-5 py-5 space-y-6">
          <Group
            title={petitioners.length > 1 ? 'Petitioners' : 'Petitioner'}
            hint="Taken from the AGO list above — the AGO whose status is Stay or Quashed."
          >
            <div className="overflow-x-auto rounded-lg border border-rule/80">
              <table className="w-full min-w-[720px] border-collapse bg-[#FBFAF6]">
                <thead>
                  <tr className="bg-[#F8F5EE] border-b border-rule/70">
                    <th className={`${thClass} w-14 !text-center`}>AGO #</th>
                    <th className={thClass}>Name of the AGO</th>
                    <th className={thClass}>Designation</th>
                    <th className={thClass}>Department</th>
                    <th className={thClass}>Sub Department</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAD9]">
                  {petitioners.map(a => (
                    <tr key={a.key}>
                      <td className={`${cell} text-center font-mono text-[12px] text-ink-text-faint`}>{a.rowNo}</td>
                      <td className={`${cell} font-semibold text-ink-text`}>
                        {a.name.trim() || <span className="font-normal text-brick">Enter the name in the AGO list</span>}
                      </td>
                      <td className={`${cell} text-ink-text-soft`}>{a.designation.trim() || '—'}</td>
                      <td className={`${cell} text-ink-text-soft`}>{a.department || '—'}</td>
                      <td className={`${cell} text-ink-text-soft`}>{a.subDepartment || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Group>

          <Group title="Petition">
            <div className={grid4}>
              <Field label="High Court Bench" required invalid={miss('hcBench')}>
                <select className="app-input" value={p.hcBench} onChange={set('hcBench')}>
                  <option value="">Select bench</option>
                  {HC_BENCHES.map(b => <option key={b} value={b}>{b}</option>)}
                  {p.hcBench && !HC_BENCHES.includes(p.hcBench) && <option value={p.hcBench}>{p.hcBench} (current)</option>}
                </select>
              </Field>
              <Field label="Court Hall" hint="Up to 6 digits">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="e.g. 4"
                  className="app-input font-mono tracking-wider"
                  value={p.hcCourtHall}
                  onChange={e => onChange(p.key, 'hcCourtHall', e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </Field>
              <Field label="Petition Type" required invalid={miss('hcPetitionType')}>
                <select className="app-input" value={p.hcPetitionType} onChange={set('hcPetitionType')}>
                  <option value="">Select petition type</option>
                  {HC_PETITION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              <Field label="Petition No." hint="e.g. 1250/2024" required invalid={miss('hcPetitionNo')}>
                <input
                  type="text"
                  maxLength={20}
                  placeholder="1250/2024"
                  className="app-input font-mono tracking-wider"
                  value={p.hcPetitionNo}
                  onChange={e => onChange(p.key, 'hcPetitionNo', onlyCaseNo(e.target.value))}
                />
              </Field>
              <Field label="Date of Petition" required invalid={miss('hcPetitionDate')}>
                <input type="date" max={today} className="app-input" value={p.hcPetitionDate} onChange={set('hcPetitionDate')} />
              </Field>
              <Field label="Respondents" className="sm:col-span-1 lg:col-span-3" required invalid={miss('hcRespondents')}>
                <input type="text" className="app-input" placeholder="e.g. State by Lokayukta Police" value={p.hcRespondents} onChange={set('hcRespondents')} />
              </Field>
            </div>
          </Group>

          <Group title="Stay Details">
            <div className={grid4}>
              <Field label="Date of Stay" required invalid={miss('hcStayDate')}>
                <input type="date" max={today} className="app-input" value={p.hcStayDate} onChange={set('hcStayDate')} />
              </Field>
              <Field label="Stay Type" required invalid={miss('hcStayType')}>
                <SearchableSelect
                  value={p.hcStayType}
                  onChange={val => onChange(p.key, 'hcStayType', val)}
                  options={stayTypeOptions}
                  label="Select Stay Type"
                  placeholder="Select Stay Type"
                />
              </Field>
              <Field label="Information about Counsel">
                <select className="app-input" value={p.hcCounselInfoStatus} onChange={set('hcCounselInfoStatus')}>
                  <option value="">Select status</option>
                  {COUNSEL_INFO_STATUSES.map(st => <option key={st} value={st}>{st}</option>)}
                </select>
              </Field>
              {p.hcCounselInfoStatus === 'Given' && (
                <Field label="Info Given to IO by Counsel" help="Date the counsel informed the IO about the stay.">
                  <input type="date" max={today} className="app-input" value={p.hcCounselInformedDate} onChange={set('hcCounselInformedDate')} />
                </Field>
              )}
            </div>
          </Group>

          <Group title="Hearings & Orders">
            <div className={grid4}>
              <Field label="Parawise Remarks Status">
                <select className="app-input" value={p.hcParawiseStatus} onChange={set('hcParawiseStatus')}>
                  <option value="">Select status</option>
                  {PARAWISE_STATUSES.map(st => <option key={st} value={st}>{st}</option>)}
                </select>
              </Field>
              {p.hcParawiseStatus === 'Submitted' && (
                <Field label="Submitted Date" help="Date parawise remarks submitted by IO.">
                  <input type="date" max={today} className="app-input" value={p.hcParawiseRemarksDate} onChange={set('hcParawiseRemarksDate')} />
                </Field>
              )}
              <Field label="Hearing Status">
                <select className="app-input" value={p.hcHearingStatus} onChange={set('hcHearingStatus')}>
                  <option value="">Select status</option>
                  {HEARING_STATUSES.map(st => <option key={st} value={st}>{st}</option>)}
                </select>
              </Field>
              {p.hcHearingStatus === 'Listed' && (
                <Field label="Next Hearing Date">
                  <input type="date" className="app-input" value={p.hcNextHearingDate} onChange={set('hcNextHearingDate')} />
                </Field>
              )}
              <Field label="Orders of the Court" help="Selecting Quashed updates linked AGO status to Quashed.">
                <select className="app-input" value={p.hcCourtOrders} onChange={set('hcCourtOrders')}>
                  <option value="">Pending (Stay)</option>
                  {HC_COURT_ORDERS.map(o => <option key={o} value={o}>{o}</option>)}
                  {p.hcCourtOrders && !HC_COURT_ORDERS.includes(p.hcCourtOrders) && <option value={p.hcCourtOrders}>{p.hcCourtOrders} (current)</option>}
                </select>
              </Field>
              <Field
                label="Name of the Counsel"
                help={!benchKey ? 'Select High Court Bench above to list SPPs.' : undefined}
              >
                <SearchableSelect
                  value={p.hcCounselName}
                  onChange={val => onChange(p.key, 'hcCounselName', val)}
                  options={counselOptions}
                  label="Select Name of the Counsel"
                  placeholder={!benchKey ? 'Select High Court Bench first' : 'Select Name of the Counsel'}
                  disabled={!benchKey && !p.hcCounselName}
                />
              </Field>
            </div>
          </Group>

          <Group title="CLC Opinion & Supreme Court Appeal">
            <div className={grid4}>
              <Field label="Intimation to CLC by Counsel" help="Date intimated.">
                <input type="date" max={today} className="app-input" value={p.hcClcIntimationDate} onChange={set('hcClcIntimationDate')} />
              </Field>
              <Field label="Opinion of CLC" help="Select Fit to open Supreme Court details.">
                <select className="app-input" value={p.hcClcOpinion} onChange={set('hcClcOpinion')}>
                  <option value="">Select opinion</option>
                  {CLC_OPINIONS.map(op => <option key={op} value={op}>{op}</option>)}
                </select>
              </Field>
              <Field label="Opinion Date">
                <input type="date" max={today} className="app-input" value={p.hcClcOpinionDate} onChange={set('hcClcOpinionDate')} />
              </Field>
              <Field label="Petitioner Appeal to Supreme Court" help="Select YES to open Supreme Court details.">
                <select className="app-input font-semibold" value={p.petitionerAppealToSc} onChange={set('petitionerAppealToSc')}>
                  <option value="">Select YES / NO</option>
                  <option value="Yes">YES</option>
                  <option value="No">NO</option>
                </select>
              </Field>
            </div>

            {showSc && (
              <div className="mt-5 p-4 lg:p-5 rounded-xl border border-[#CBD8EF] bg-[#F4F7FD]">
                <div className="flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.09em] text-[#000E89] mb-3 pb-1.5 border-b border-dashed border-[#CBD8EF]">
                  <Gavel className="w-3.5 h-3.5" /> Hon&apos;ble Supreme Court
                </div>
                <div className={grid4}>
                  <Field label="Petition Type">
                    <select className="app-input bg-white" value={p.scPetitionType} onChange={set('scPetitionType')}>
                      <option value="">Select type</option>
                      {SC_PETITION_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </Field>
                  <Field label="Petition No. / Diary No.">
                    <input type="text" className="app-input bg-white font-mono" placeholder="e.g. SLP (Crl) 1234/2026" value={p.scPetitionNo} onChange={set('scPetitionNo')} />
                  </Field>
                  <Field label="Date of Petition">
                    <input type="date" max={today} className="app-input bg-white" value={p.scPetitionDate} onChange={set('scPetitionDate')} />
                  </Field>
                  <Field label="Petitioner Name">
                    <input type="text" className="app-input bg-white" placeholder="Name of the petitioner" value={p.scPetitionerName} onChange={set('scPetitionerName')} />
                  </Field>
                  <Field label="Respondents" className="sm:col-span-2">
                    <input type="text" className="app-input bg-white" placeholder="Respondents" value={p.scRespondents} onChange={set('scRespondents')} />
                  </Field>
                  <Field label="Hearing Date">
                    <input type="date" className="app-input bg-white" value={p.scHearingDate} onChange={set('scHearingDate')} />
                  </Field>
                  <Field label="Name of the Counsel">
                    <input type="text" className="app-input bg-white" placeholder="SC advocate / counsel" value={p.scCounselName} onChange={set('scCounselName')} />
                  </Field>
                  <Field label="Orders of the Court" className="sm:col-span-2">
                    <input type="text" className="app-input bg-white" placeholder="e.g. Notice issued, Dismissed" value={p.scCourtOrders} onChange={set('scCourtOrders')} />
                  </Field>
                </div>
              </div>
            )}
          </Group>
        </div>
      )}
    </div>
  );
}, sameBlock);

/**
 * Stay details section of the court case form — shown while an AGO's status is "Stay" or "Quashed".
 * One block per High Court petition. The petitioners are the AGOs on Stay / Quashed (taken from the
 * AGO table, not typed again); AGOs who filed together share a block.
 *
 * `agos` are the form's rows { key, name, designation, department, subDepartment, petitionKey };
 * `petitions` are the form's petition rows, in display order.
 */
function StayDetailsEditor({ step, agos, petitions, stayTypes, highCourtSpps = [], today, onChange, showMissing = false, revealNonce = 0 }) {
  // A case with many petitions opens with only the first one expanded
  const [collapsed, setCollapsed] = useState(() => new Set(petitions.length > 2 ? petitions.slice(1).map(p => p.key) : []));
  const toggle = useCallback((key) => setCollapsed(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  }), []);

  // After a save attempt, open every petition that still has a required field empty
  useEffect(() => {
    if (!revealNonce) return;
    setCollapsed(prev => {
      const next = new Set(prev);
      petitions.forEach(p => { if (missingPetitionFields(p).length) next.delete(p.key); });
      return next.size === prev.size ? prev : next;
    });
  }, [revealNonce]); // only when a save is tried, not while typing

  // Each petition's petitioners, with their row number in the AGO table
  const petitionersOf = useMemo(() => {
    const byPetition = new Map();
    agos.forEach((a, i) => {
      if (!a.petitionKey) return;
      if (!byPetition.has(a.petitionKey)) byPetition.set(a.petitionKey, []);
      byPetition.get(a.petitionKey).push({ ...a, rowNo: i + 1 });
    });
    return byPetition;
  }, [agos]);

  const many = petitions.length > 1;

  return (
    <Section
      id="cc-hc"
      step={step}
      title="Hon'ble High Court — Stay Details"
      subtitle={many
        ? `${petitions.length} petitions — one block for each. AGOs who filed together share a block.`
        : 'Petition, stay, hearings and orders, and the CLC opinion for the AGO.'}
      icon={Scale}
    >
      <div className="space-y-4">
        {petitions.map((p, idx) => (
          <PetitionBlock
            key={p.key}
            petition={p}
            index={idx}
            many={many}
            open={!collapsed.has(p.key)}
            showMissing={showMissing}
            petitioners={petitionersOf.get(p.key) || []}
            stayTypes={stayTypes}
            highCourtSpps={highCourtSpps}
            today={today}
            onChange={onChange}
            onToggle={toggle}
          />
        ))}
      </div>
    </Section>
  );
}

export default memo(StayDetailsEditor);
