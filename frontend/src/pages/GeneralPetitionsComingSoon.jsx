import React from 'react';
import { Link } from 'react-router-dom';
import { Hammer, LayoutDashboard, BarChart3, FolderOpen } from 'lucide-react';
import { MODULES } from '../lib/modules';

const PAGES = {
  Dashboard: { icon: LayoutDashboard, kannada: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್' },
  Reports: { icon: BarChart3, kannada: 'ವರದಿಗಳು' }
};

// Dashboard and Reports of the General Petition module. They will be planned once the
// register has data; until then this page says so and points to the register.
export default function GeneralPetitionsComingSoon({ page = 'Dashboard' }) {
  const m = MODULES.generalPetitions;
  const { icon: Icon, kannada } = PAGES[page] || PAGES.Dashboard;

  return (
    <div className="space-y-5 pb-12">
      <div className="bg-[#FFFDF7] border border-rule/70 rounded-xl p-5 shadow-soft">
        <h1 className="text-xl sm:text-2xl font-serif font-bold text-ink-text leading-tight flex items-center gap-2.5">
          <Icon className="w-6 h-6" style={{ color: m.color }} /> General Petitions — {page}
        </h1>
        <p className="text-[12.5px] text-ink-text-soft mt-1">
          <span className="font-semibold" style={{ color: m.color }}>{m.kannada} · {kannada}</span>
        </p>
      </div>

      <section className="bg-[#FFFDF7] border border-rule/70 rounded-xl shadow-soft px-6 py-14 flex flex-col items-center text-center">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center border mb-4"
          style={{ background: m.tint, borderColor: m.border, color: m.color }}
        >
          <Hammer className="w-6 h-6" />
        </div>
        <h2 className="font-serif text-[20px] font-bold text-ink-text">Coming soon</h2>
        <p className="text-[13.5px] font-semibold text-brass mt-1">ಶೀಘ್ರದಲ್ಲೇ ಬರಲಿದೆ</p>
        <p className="text-[13px] text-ink-text-soft mt-2 max-w-[480px] leading-relaxed">
          The {page.toLowerCase()} of General Petitions will be built from the data of the register.
        </p>
        <Link to="/general-petitions" className="btn btn-secondary btn-sm mt-6">
          <FolderOpen className="w-3.5 h-3.5" /> Open the Register
        </Link>
      </section>
    </div>
  );
}
