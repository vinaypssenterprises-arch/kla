import React from 'react';
import { Link } from 'react-router-dom';
import { FileText, Clock, Send, Undo2, Hourglass, Gavel } from 'lucide-react';

/* The Reports page (Unit Proposals) summary, counted with the same rules (lib/petitionStats):
 * Received at HQ, Not Sent to CA, Sent to CA, Back to District, Pending CA, PE Action Taken. */
export default function StatCards({ summary, loading = false }) {
  const s = summary || { received: 0, notSent: 0, sent: 0, back: 0, pendingCA: 0, peAction: 0, pe: {} };
  const pe = s.pe || {};
  const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);

  const cards = [
    {
      id: 'received',
      label: 'Received at HQ',
      value: s.received,
      icon: FileText,
      accent: '#60A5FA',
      badge: 'All Years',
      footerNote: 'Petitions registered'
    },
    {
      id: 'not-sent',
      label: 'Not Sent to CA',
      value: s.notSent,
      icon: Clock,
      accent: '#FB7185',
      footerNote: 'Date sent to CA not entered'
    },
    {
      id: 'sent',
      label: 'Sent to CA',
      value: s.sent,
      icon: Send,
      accent: '#34D399',
      badge: `${pct(s.sent, s.received)}% of received`,
      progress: pct(s.sent, s.received),
      footerNote: 'Proposals with the Competent Authority'
    },
    {
      id: 'back',
      label: 'Back to District',
      value: s.back,
      icon: Undo2,
      accent: '#FBBF24',
      footerNote: 'Proposals returned to the district'
    },
    {
      id: 'pending-ca',
      label: 'Pending CA',
      value: s.pendingCA,
      icon: Hourglass,
      accent: '#FB923C',
      badge: `${pct(s.pendingCA, s.sent)}% of sent`,
      progress: pct(s.pendingCA, s.sent),
      footerNote: 'Sent to CA, PE status not entered'
    },
    {
      id: 'pe-action',
      label: 'PE Action Taken',
      value: s.peAction,
      icon: Gavel,
      accent: '#F87171',
      footerNote: `Registered FIR ${pe['Registered FIR'] || 0} • PE Pending ${pe['PE Pending'] || 0} • Stay ${pe['High Court Stay'] || 0}`
    }
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Link
            key={card.id}
            to="/reports"
            title="Open Reports (Unit Proposals) — same counts"
            className="block h-full cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C9A15E] rounded-xl"
          >
            <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#0000FE] via-[#0000E6] to-[#0000C8] p-4 border border-blue-300/40 shadow-[0_8px_20px_rgba(0,0,254,0.25)] hover:border-yellow-300 hover:shadow-[0_12px_28px_rgba(0,0,254,0.38)] transition-all duration-300 group hover:-translate-y-1 h-full flex flex-col justify-between">
              <div className="absolute top-0 left-0 right-0 h-1 transition-all duration-300 group-hover:h-1.5" style={{ backgroundColor: card.accent }} />
              <div className="absolute -right-10 -bottom-10 w-24 h-24 rounded-full opacity-20 blur-xl pointer-events-none transition-opacity duration-300 group-hover:opacity-40" style={{ backgroundColor: card.accent }} />

              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center border border-white/25 bg-white/20 text-white shadow-sm transition-transform duration-300 group-hover:scale-110">
                    <Icon className="w-5 h-5" />
                  </div>
                  {card.badge && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-white/20 text-white border-white/30 tracking-wide">
                      {card.badge}
                    </span>
                  )}
                </div>
                <div className="font-serif text-3xl font-bold text-white tracking-tight mb-1">
                  {loading ? '…' : card.value.toLocaleString('en-IN')}
                </div>
                <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#E0F2FE]">{card.label}</div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-white/20 space-y-2">
                {card.progress !== undefined && (
                  <div className="w-full bg-black/25 h-1.5 rounded-full overflow-hidden border border-white/10">
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, Math.max(3, card.progress))}%`, backgroundColor: card.accent }} />
                  </div>
                )}
                <div className="text-[10px] text-blue-100/80 font-mono truncate" title={card.footerNote}>
                  {card.footerNote}
                </div>
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
