import React from 'react';
import { STATUS_META, hasPetitionStatus, agoStayStatus, petitionLabel, formatCaseDate } from '../../lib/courtCases';

const th = 'py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-ink-text-soft';
const td = 'py-2.5 px-3 text-[13px] align-top';

const AGO_STATUS_STAMP = {
  'Under investigation': 'stamp-neutral',
  'Charge Sheeted': 'stamp-info',
  Stay: 'stamp-warning',
  Quashed: 'stamp-danger',
  Quash: 'stamp-danger'
};

/**
 * Read-only AGO list with each AGO's status. For AGOs on Stay or Quashed it also shows the
 * High Court petition they filed and how that petition stands (stay / vacated / quashed).
 * `agos` need { id, name, designation, department, subDepartment, status, petitionId }.
 */
export default function AgoStayTable({ agos, petitions }) {
  const anyStay = agos.some(a => hasPetitionStatus(a.status) || a.petitionId);

  return (
    <div className="overflow-x-auto rounded-lg border border-rule/70">
      <table className="w-full min-w-[860px] border-collapse bg-white">
        <thead>
          <tr className="bg-[#F8F5EE] border-b border-[#E3DAC4]">
            <th className={`${th} w-12 !text-center`}>#</th>
            <th className={th}>Name of the AGO</th>
            <th className={th}>AGO Designation</th>
            <th className={th}>Department</th>
            <th className={th}>Sub Department</th>
            <th className={th}>Status</th>
            {anyStay && <th className={th}>High Court Petition</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EFEAD9]">
          {agos.map((ago, idx) => {
            const stay = agoStayStatus(ago, petitions);
            const displayStatus = stay.status === 'Quash' ? 'Quashed' : ago.status;
            return (
              <tr key={ago.id || idx} className="hover:bg-[#F9F6EE]/60 transition-colors">
                <td className={`${td} text-center font-mono text-[12px] text-ink-text-faint`}>{idx + 1}</td>
                <td className={`${td} font-semibold text-ink-text`}>{ago.name || '—'}</td>
                <td className={`${td} text-ink-text-soft`}>{ago.designation || '—'}</td>
                <td className={`${td} text-ink-text-soft`}>{ago.department || '—'}</td>
                <td className={`${td} text-ink-text-soft`}>{ago.subDepartment || '—'}</td>
                <td className={td}>
                  {displayStatus ? (
                    <span className={`stamp ${AGO_STATUS_STAMP[displayStatus] || 'stamp-neutral'} whitespace-nowrap`}>{displayStatus}</span>
                  ) : (
                    <span className="text-ink-text-faint">—</span>
                  )}
                </td>
                {anyStay && (
                  <td className={td}>
                    {stay.petition ? (
                      <>
                        <div className="font-mono font-semibold text-ink-text whitespace-nowrap">
                          {petitionLabel(stay.petition) || 'Petition no. not entered'}
                        </div>
                        <div className="text-[11.5px] text-ink-text-soft">
                          {[
                            stay.petition.hcBench ? `${stay.petition.hcBench} Bench` : null,
                            STATUS_META[stay.status].label,
                            stay.petition.hcStayDate ? `since ${formatCaseDate(stay.petition.hcStayDate)}` : null
                          ].filter(Boolean).join(' · ')}
                        </div>
                      </>
                    ) : (
                      <span className="text-ink-text-faint">—</span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
