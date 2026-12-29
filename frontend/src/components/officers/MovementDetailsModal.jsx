import React from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ExternalLink, History } from 'lucide-react';
import Modal from '../ui/Modal';
import {
  actionLabel, actionTone, fmtDay, fmtDateTime, approvedByOf, MOVEMENT_STATUS
} from '../../lib/movementHistory';

function Field({ label, children, wide = false }) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <div className="text-[10.5px] uppercase tracking-[0.08em] font-bold text-ink-text-soft">{label}</div>
      <div className="mt-0.5 text-[13px] font-semibold text-ink-text whitespace-pre-line break-words">
        {children || <span className="text-ink-text-faint font-normal italic">—</span>}
      </div>
    </div>
  );
}

function Block({ title, children }) {
  return (
    <div className="rounded-lg border border-rule/70 bg-white p-4">
      <div className="text-[11px] font-bold uppercase tracking-[0.1em] text-brass mb-3">{title}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3">{children}</div>
    </div>
  );
}

// Every detail of one movement, as recorded with it
export default function MovementDetailsModal({ event, onClose }) {
  const navigate = useNavigate();
  if (!event) return null;
  const e = event;
  const status = MOVEMENT_STATUS[e.status] || { label: e.status, tone: '' };
  const open = (id) => { onClose(); navigate(`/officers/${id}`); };

  return (
    <Modal open={!!event} onClose={onClose} overlayClassName="bg-black/55 backdrop-blur-[4px]">
      <div className="relative w-full max-w-[760px] overflow-hidden rounded-2xl border border-rule/80 bg-[#FFFDF7] shadow-[0_32px_64px_rgba(0,0,0,0.45)] my-8">
        <div className="bg-[#12192B] text-white px-6 py-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-brass/20 border border-brass/30 flex items-center justify-center flex-shrink-0">
              <History className="w-5 h-5 text-brass" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[17px] font-serif font-bold text-[#F5EFE1] truncate">{e.officerName || 'Movement'}</h3>
              <p className="text-[12px] text-white/70 truncate">{e.designation}{e.fromDistrict ? ` · ${e.fromDistrict}` : ''}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg text-white/60 hover:text-white hover:bg-white/10 flex items-center justify-center" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4 max-h-[70vh] overflow-y-auto">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border ${actionTone(e)}`}>{actionLabel(e)}</span>
            <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold border ${status.tone}`}>{status.label}</span>
            {e.isStaff && <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border border-rule bg-[#FAF6ED] text-ink-text-soft">Staff</span>}
            <span className="text-[12.5px] text-ink-text-soft ml-auto">Effective <strong className="text-ink-text">{fmtDay(e.effectiveDate) || '—'}</strong></span>
          </div>

          <Block title="Order">
            <Field label="Order No." wide>{e.orderNumber}</Field>
            <Field label="Order Date">{fmtDay(e.orderDate)}</Field>
            <Field label="Effective / Relieving Date">{fmtDay(e.effectiveDate)}</Field>
          </Block>

          <Block title="Officer / Staff (at the time)">
            <Field label="Name">{e.officerName}</Field>
            <Field label="KGID No.">{e.kgidNumber}</Field>
            <Field label="Designation">{e.designation}</Field>
            <Field label="Mobile">{e.mobile}</Field>
          </Block>

          <Block title={e.kind === 'TRANSFER' ? 'From → To' : 'Left'}>
            <Field label="From District">{e.fromDistrict}</Field>
            <Field label="Working There From">{fmtDay(e.servedFrom)}</Field>
            {e.kind === 'TRANSFER' && (
              <>
                <Field label="To District">{e.toDistrict}</Field>
                <Field label="New Post">{e.toPost}</Field>
                <Field label="Reporting Date at New Post">{fmtDay(e.reportingDate)}</Field>
                {e.isSwap && <Field label="Mutual Swap With">{e.swapWith}</Field>}
              </>
            )}
            {e.kind === 'RETIREMENT' && <Field label="Retirement Type">{e.retirementType}</Field>}
            {e.kind === 'OUT_FROM_LOKAYUKTA' && <Field label="Relieved To (Department)">{e.relievedTo}</Field>}
          </Block>

          <Block title="Recorded">
            <Field label="Recorded By">{e.requestedByName}</Field>
            <Field label="Recorded On">{fmtDateTime(e.requestedAt)}</Field>
            <Field label={e.status === 'REJECTED' ? 'Rejected By' : 'Approved By'}>{approvedByOf(e)}</Field>
            <Field label={e.status === 'REJECTED' ? 'Rejected On' : 'Approved On'}>{e.status === 'PENDING' ? '' : fmtDateTime(e.reviewedAt)}</Field>
            <Field label="Remarks" wide>{e.remarks}</Field>
            {e.adminRemarks && <Field label="Administrator's Note" wide>{e.adminRemarks}</Field>}
          </Block>
        </div>

        <div className="px-6 py-4 border-t border-rule/60 flex items-center justify-end gap-2.5 flex-wrap">
          {e.fromPostId && e.fromPostId !== e.personRecordId && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => open(e.fromPostId)}>
              <ExternalLink className="w-3.5 h-3.5" /> Open Former Post
            </button>
          )}
          {e.personRecordId && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => open(e.personRecordId)}>
              <ExternalLink className="w-3.5 h-3.5" /> Open Present Profile
            </button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}
