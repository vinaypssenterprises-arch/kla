import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';

export default function SidebarMenuItem({ icon: Icon, label, path, end, matchPrefix, collapsed, onLinkClick, onClick, active }) {
  const location = useLocation();
  const baseClass = `flex items-center gap-2.5 py-2 rounded-md text-[13px] font-semibold transition-colors duration-150 w-full tracking-wide ${collapsed ? 'lg:justify-center lg:px-0 px-3' : 'px-3'}`;
  const inactiveClass = 'text-[#DCE4FA] hover:bg-white/15 hover:text-white';
  const activeClass = 'bg-white/20 text-white font-bold shadow-sm border-r-[3px] border-yellow-300';

  const content = (
    <>
      <Icon className="w-[17px] h-[17px] flex-shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
    </>
  );

  if (path) {
    // `active` (when given) decides the highlight, e.g. for a link that also covers its detail pages
    const isCustomActive = active !== undefined ? active : (matchPrefix ? location.pathname.startsWith(matchPrefix) : undefined);
    return (
      <NavLink
        to={path}
        end={end}
        onClick={onLinkClick}
        title={collapsed ? label : undefined}
        className={({ isActive }) => {
          const highlighted = isCustomActive !== undefined ? isCustomActive : isActive;
          return `${baseClass} ${highlighted ? activeClass : inactiveClass}`;
        }}
      >
        {content}
      </NavLink>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={`${baseClass} ${active ? activeClass : inactiveClass}`}
    >
      {content}
    </button>
  );
}
