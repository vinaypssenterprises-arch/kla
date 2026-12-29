import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, Clock, MapPin, LayoutGrid, X, Maximize2 } from 'lucide-react';
import { MODULES } from '../../lib/modules';
import { districtsLabel, myDistrictNames } from '../../lib/userDistricts';

export default function Header({ moduleKey = 'petitions', onToggleMobile, isFormPage = false }) {
  const activeModule = MODULES[moduleKey] || MODULES.petitions;
  const navigate = useNavigate();
  const [time, setTime] = useState(new Date());
  const districtName = districtsLabel();
  const districtTitle = myDistrictNames().join(', ');
  const role = localStorage.getItem('role');
  const isHeadOffice = localStorage.getItem('isHeadOffice') === '1';

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const timeStr = time.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  const dateStr = time.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const handleCancelForm = () => {
    const returnPath = moduleKey === 'courtCases' ? '/court-cases'
      : moduleKey === 'officers' ? '/officers'
        : moduleKey === 'generalPetitions' ? '/general-petitions'
          : '/register';
    navigate(returnPath);
  };

  return (
    <header className="sticky top-0 z-40 flex items-center justify-between h-[44px] px-3 sm:px-4 lg:px-5 bg-[#000E89] border-b-[2px] border-yellow-400 gap-3 shadow-[0_2px_10px_rgba(0,14,137,0.3)]">
      <div className="flex items-center gap-2.5 min-w-0">
        {!isFormPage && (
          <button type="button" className="icon-btn-dark lg:hidden flex-shrink-0 text-white !w-8 !h-8" onClick={onToggleMobile} title="Menu">
            <Menu className="w-5 h-5" />
          </button>
        )}
        <div className={`${isFormPage ? '' : 'lg:hidden '}w-[26px] h-[26px] rounded-full p-[1px] bg-gradient-to-b from-[#FFF2D6] via-[#C9A15E] to-[#0015A8] flex items-center justify-center bg-white flex-shrink-0 shadow-xs`}>
          <img 
            src="/lokayukta-emblem.png" 
            alt="Karnataka Lokayukta" 
            className="w-5 h-5 object-contain select-none pointer-events-none" 
          />
        </div>
        {/* Title, module and chips on one line */}
        <div className="min-w-0 flex items-center gap-2.5 overflow-hidden">
          <h1 className="text-[14px] text-white font-serif font-bold leading-none truncate tracking-wide flex-shrink-0">
            {activeModule.title}
          </h1>
          <div className="flex items-center gap-2 min-w-0 overflow-hidden">
            <span className="hidden md:inline text-[10px] text-[#C9D6F7] tracking-[0.05em] uppercase font-semibold whitespace-nowrap border-l border-white/25 pl-2.5">
              {activeModule.label} Module · {activeModule.kannada}
            </span>
            {(districtName || isHeadOffice) && (
              <span title={isHeadOffice ? 'Head Office' : districtTitle} className="hidden sm:flex items-center gap-1 text-[10px] font-semibold text-amber-200 bg-black/20 px-1.5 py-[1px] rounded border border-amber-300/40 whitespace-nowrap">
                <MapPin className="w-2.5 h-2.5" />
                {isHeadOffice ? 'Head Office' : districtName}
              </span>
            )}
            {role && (
              <span className="hidden md:inline text-[9.5px] font-mono uppercase tracking-widest text-white px-1.5 py-[1px] rounded bg-white/20 border border-white/30 font-bold">
                {role}
              </span>
            )}
            {isFormPage && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-yellow-300 bg-yellow-400/20 px-2 py-[1px] rounded border border-yellow-400/40 whitespace-nowrap">
                <Maximize2 className="w-2.5 h-2.5" /> Full Screen Form
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-shrink-0">
        {/* Live clock */}
        <div className="hidden sm:flex items-center gap-1.5 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-amber-300 flex-shrink-0" />
          <span className="text-[12px] font-mono font-bold text-amber-200">{timeStr}</span>
          <span className="text-[11px] text-[#C9D6F7] font-medium">· {dateStr}</span>
        </div>

        {/* When in form mode, provide Cancel / Exit button. Otherwise show Modules switch button */}
        {isFormPage ? (
          <button
            type="button"
            onClick={handleCancelForm}
            title="Cancel & Exit Form"
            className="no-print inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px] font-semibold text-white bg-white/10 border border-white/25 hover:bg-white/20 hover:border-yellow-300/70 transition-colors"
          >
            <X className="w-3.5 h-3.5 text-yellow-300" />
            <span className="hidden xs:inline">Cancel & Exit</span>
          </button>
        ) : (
          <Link
            to="/home"
            title="Switch module"
            className="no-print inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px] font-semibold text-white bg-white/10 border border-white/25 hover:bg-white/20 hover:border-yellow-300/70 transition-colors"
          >
            <LayoutGrid className="w-[14px] h-[14px] text-yellow-300" />
            <span className="hidden md:inline">Modules</span>
          </Link>
        )}
      </div>
    </header>
  );
}
