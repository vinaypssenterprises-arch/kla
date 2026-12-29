import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Inbox, X, Pencil } from 'lucide-react';
import Modal from '../ui/Modal';
import { PROCESS_DATES, STATUS_TONE, statusNeedsDate, statusDateLabel, fmtDay } from '../../lib/generalPetitions';

const fmtDateTime = (v) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

function Block({ title, children }) {
  return (
    <div className="shrink-0 rounded-xl border border-rule/70 bg-white">
      <div className="px-4 py-2 border-b border-rule/60 bg-[#FAF6ED] rounded-t-xl text-[11px] font-bold uppercase tracking-[0.08em] text-brass">{title}</div>
      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">{children}</div>
    </div>
  );
}

function Item({ label, wide, children }) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <div className="text-[11px] font-semibold text-ink-text-faint">{label}</div>
      <div className="text-[13px] font-semibold text-ink-text break-words whitespace-pre-line">{children || '—'}</div>
    </div>
  );
}

export default function GeneralPetitionDetailsModal({ petition, canEdit, onClose }) {
  const navigate = useNavigate();
  if (!petition) return null;
  const p = petition;

  return (
    <Modal open={!!petition} onClose={onClose} overlayClassName="bg-black/55 backdrop-blur-[4px]">
      <div className="relative w-full max-w-[860px] overflow-hidden rounded-2xl border border-rule/80 bg-[#FFFDF7] shadow-[0_32px_64px_rgba(0,0,0,0.45)] my-8">
        <div className="bg-[#12192B] text-white px-6 py-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-brass/20 border border-brass/30 flex items-center justify-center flex-shrink-0">
              <Inbox className="w-5 h-5 text-brass" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[17px] font-mono font-bold text-[#F5EFE1] truncate">{p.petitionNo}</h3>
              <p className="text-[12px] text-white/70 truncate">General Petition · {p.district?.name}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg text-white/60 hover:text-white hover:bg-white/10 flex items-center justify-center" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4 max-h-[70vh] overflow-y-auto">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${STATUS_TONE[p.status] || ''}`}>{p.status}</span>
            {statusNeedsDate(p.status) && <span className="text-[12.5px] text-ink-text-soft">{statusDateLabel(p.status)}: <strong className="text-ink-text">{fmtDay(p.statusDate)}</strong></span>}
            <span className="text-[12.5px] text-ink-text-soft ml-auto">Allegation <strong className="text-ink-text">{p.allegation}</strong></span>
          </div>

          <Block title="Petition">
            <Item label="Petition No.">{p.petitionNo}</Item>
            <Item label="District">{p.district?.name}</Item>
            <Item label="Date of Petition">{fmtDay(p.petitionDate)}</Item>
            <Item label="Received From">{p.receivedFrom}</Item>
          </Block>

          <Block title="Petitioner">
            <Item label="Name of Petitioner">{p.petitionerName}</Item>
            <Item label="Mobile No.">{p.petitionerMobile}</Item>
            <Item label="Address" wide>{p.petitionerAddress}</Item>
          </Block>

          <div className="shrink-0 rounded-xl border border-rule/70 bg-white overflow-hidden">
            <div className="px-4 py-2 border-b border-rule/60 bg-[#FAF6ED] text-[11px] font-bold uppercase tracking-[0.08em] text-brass">
              Respondents ({p.respondents?.length || 0})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-[12.5px]">
                <thead>
                  <tr className="text-left text-[10.5px] uppercase tracking-[0.06em] text-ink-text-soft border-b border-rule/60">
                    <th className="py-2 px-3 w-[40px]">#</th>
                    <th className="py-2 px-3">Name</th>
                    <th className="py-2 px-3">Designation</th>
                    <th className="py-2 px-3">Office</th>
                    <th className="py-2 px-3">Department</th>
                    <th className="py-2 px-3">Sub Department</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule/40">
                  {(p.respondents || []).map((r, i) => (
                    <tr key={r.id || i} className="align-top">
                      <td className="py-2 px-3 text-ink-text-faint">{i + 1}</td>
                      <td className="py-2 px-3 font-semibold text-ink-text">{r.name}</td>
                      <td className="py-2 px-3">{r.designation}</td>
                      <td className="py-2 px-3">{r.office}</td>
                      <td className="py-2 px-3">{r.department}</td>
                      <td className="py-2 px-3">{r.subDepartment || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <Block title="Processing">
            {PROCESS_DATES.map(d => <Item key={d.key} label={d.label}>{fmtDay(p[d.key])}</Item>)}
            <Item label="Allegation">{p.allegation}</Item>
          </Block>

          <Block title="Status & Verification">
            <Item label="Status">{p.status}</Item>
            <Item label={statusDateLabel(p.status)}>{statusNeedsDate(p.status) ? fmtDay(p.statusDate) : 'Not asked while Pending'}</Item>
            <Item label="Verification Officer Name">{p.verificationOfficerName}</Item>
            <Item label="Verification Officer Designation">{p.verificationOfficerDesignation}</Item>
            <Item label="Remarks" wide>{p.remarks}</Item>
          </Block>

          <Block title="Recorded">
            <Item label="Registered By">{p.createdBy?.fullName || p.createdBy?.email}</Item>
            <Item label="Registered On">{fmtDateTime(p.createdAt)}</Item>
            <Item label="Last Updated By">{p.updatedBy?.fullName || p.updatedBy?.email}</Item>
            <Item label="Last Updated On">{fmtDateTime(p.updatedAt)}</Item>
          </Block>
        </div>

        <div className="px-6 py-4 border-t border-rule/60 flex items-center justify-end gap-2.5 flex-wrap">
          {canEdit && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { onClose(); navigate(`/general-petitions/${p.id}/edit`); }}>
              <Pencil className="w-3.5 h-3.5" /> Edit Petition
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}
