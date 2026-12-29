import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, FolderOpen, UserCog, Gavel,
  Users, Settings, BarChart3, ArrowRightLeft, LayoutGrid, ClipboardList, History, Inbox
} from 'lucide-react';
import SidebarMenuItem from './SidebarMenuItem';
import SidebarSubMenu from './SidebarSubMenu';
import { exportPetitionsToExcel } from '../../lib/exports';
import { useToast } from '../ui/ToastProvider';
import { MODULES, getAllowedModules } from '../../lib/modules';

// Every /officers page except the dashboard and reports belongs to All Officers (profiles, forms)
const isOfficerRosterPath = (pathname) =>
  (pathname === '/officers' || pathname.startsWith('/officers/')) &&
  !pathname.startsWith('/officers/dashboard') &&
  !pathname.startsWith('/officers/reports') &&
  !pathname.startsWith('/officers/history');

const isCourtCaseRegisterPath = (pathname) =>
  (pathname === '/court-cases' || pathname.startsWith('/court-cases/')) &&
  !pathname.startsWith('/court-cases/dashboard') &&
  !pathname.startsWith('/court-cases/reports');

const MODULE_MENUS = {
  generalPetitions: [
    { type: 'link', key: 'gp-dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/general-petitions/dashboard', end: true },
    {
      type: 'group', key: 'gp-register', label: 'Register', icon: Inbox,
      match: (pathname) => pathname === '/general-petitions' || pathname === '/general-petitions/new' || /^\/general-petitions\/[^/]+\/edit$/.test(pathname),
      children: [
        { label: 'All Petitions', path: '/general-petitions', end: true },
        { label: 'Add Petition', path: '/general-petitions/new' }
      ]
    },
    { type: 'link', key: 'gp-reports', label: 'Reports', icon: BarChart3, path: '/general-petitions/reports' }
  ],
  petitions: [
    { type: 'link', key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard', end: true },
    {
      type: 'group', key: 'register', label: 'Register', icon: FolderOpen,
      match: (pathname) => pathname.startsWith('/register'),
      children: [
        { label: 'All 17A SIRs', path: '/register', end: true },
        { label: 'Add 17A SIR', path: '/register/new' }
      ]
    },
    { type: 'link', key: 'reports', label: 'Reports', icon: BarChart3, path: '/reports' }
  ],
  // All Officers lists officers and staff together and has the Add Officer / Add Staff buttons
  officers: [
    { type: 'link', key: 'officers-roster', label: 'All Officers', icon: UserCog, path: '/officers', match: isOfficerRosterPath },
    { type: 'link', key: 'officers-dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/officers/dashboard', end: true },
    { type: 'link', key: 'staff-strength', label: 'Staff Strength', icon: ClipboardList, path: '/staff/strength', end: true },
    { type: 'link', key: 'officers-history', label: 'Movement History', icon: History, path: '/officers/history', end: true },
    { type: 'link', key: 'officers-reports', label: 'Reports', icon: BarChart3, path: '/officers/reports' }
  ],
  courtCases: [
    { type: 'link', key: 'court-dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/court-cases/dashboard', end: true },
    // One link: the case details page has its own "Add Case" button
    { type: 'link', key: 'court-register', label: 'Case Details', icon: Gavel, path: '/court-cases', match: isCourtCaseRegisterPath },
    { type: 'link', key: 'court-reports', label: 'Reports', icon: BarChart3, path: '/court-cases/reports' }
  ]
};

const ADMIN_MENU = [
  { type: 'link', key: 'users', label: 'Users', icon: Users, path: '/users' },
  { type: 'link', key: 'masters', label: 'Masters', icon: Settings, path: '/masters/districts', matchPrefix: '/masters' }
];

export default function Sidebar({ moduleKey = 'petitions', collapsed, onExpandSidebar, onLinkClick }) {
  const location = useLocation();
  const isAdmin = localStorage.getItem('role') === 'admin';
  const moduleMenu = MODULE_MENUS[moduleKey] || MODULE_MENUS.petitions;
  const otherModules = getAllowedModules().filter(key => key !== moduleKey && MODULE_MENUS[key]).map(key => MODULES[key]);

  const activeGroup = moduleMenu.find(item => item.type === 'group' && item.match(location.pathname));
  const [expandedKey, setExpandedKey] = useState(activeGroup?.key || null);
  const { showError } = useToast();

  useEffect(() => {
    if (activeGroup) setExpandedKey(activeGroup.key);
  }, [activeGroup?.key]);

  const handleExport = async () => {
    try {
      await exportPetitionsToExcel();
    } catch (err) {
      console.error('Export failed', err);
      showError('Failed to export 17A SIRs to Excel.');
    }
  };

  const handleGroupToggle = (item) => {
    if (collapsed) {
      onExpandSidebar?.();
      setExpandedKey(item.key);
      return;
    }
    setExpandedKey(prev => (prev === item.key ? null : item.key));
  };

  const renderItem = (item) => {
    if (item.type === 'link') {
      return (
        <SidebarMenuItem
          key={item.key}
          icon={item.icon}
          label={item.label}
          path={item.path}
          matchPrefix={item.matchPrefix}
          active={item.match ? item.match(location.pathname) : undefined}
          end={item.end}
          collapsed={collapsed}
          onLinkClick={onLinkClick}
        />
      );
    }
    if (item.type === 'action') {
      return (
        <SidebarMenuItem
          key={item.key}
          icon={item.icon}
          label={item.label}
          collapsed={collapsed}
          onClick={handleExport}
        />
      );
    }
    return (
      <SidebarSubMenu
        key={item.key}
        icon={item.icon}
        label={item.label}
        collapsed={collapsed}
        active={item.match(location.pathname)}
        expanded={!collapsed && expandedKey === item.key}
        onToggle={() => handleGroupToggle(item)}
        onLinkClick={onLinkClick}
      >
        {item.children}
      </SidebarSubMenu>
    );
  };

  return (
    <nav className={`flex-1 overflow-y-auto overflow-x-hidden py-3 flex flex-col gap-0.5 ${collapsed ? 'px-2' : 'px-2.5'}`}>
      {moduleMenu.map(renderItem)}

      {isAdmin && (
        <>
          {collapsed ? (
            <div className="my-1.5 mx-1.5 border-t border-white/15" />
          ) : (
            <div className="mt-3 mb-0.5 px-3 text-[9px] font-bold uppercase tracking-[0.14em] text-[#8FA2E6]">
              Administration
            </div>
          )}
          {ADMIN_MENU.map(renderItem)}
        </>
      )}

      {/* Jump straight to the other modules this user can open */}
      {otherModules.length > 0 && (
        <div className={`mt-auto pt-3 ${collapsed ? 'flex flex-col items-center gap-1.5' : ''}`}>
          {!collapsed && (
            <div className="flex items-center justify-between px-1 mb-1.5">
              <span className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#8FA2E6]">Switch Module</span>
              <Link to="/home" onClick={onLinkClick} className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#AFC0F2] hover:text-yellow-300 transition-colors">
                <LayoutGrid className="w-3 h-3" /> All
              </Link>
            </div>
          )}
          <div className={collapsed ? 'flex flex-col gap-1.5' : 'rounded-xl border border-dashed border-white/25 p-1 flex flex-col gap-0.5'}>
            {otherModules.map(m => (
              <Link
                key={m.key}
                to={m.home}
                onClick={onLinkClick}
                title={`Switch to ${m.label} module`}
                className={`group flex items-center gap-2.5 rounded-lg hover:bg-white/10 transition-all duration-200 ${collapsed ? 'justify-center p-1' : 'px-2 py-1'}`}
              >
                <div className="w-6 h-6 rounded-md bg-white/10 border border-white/20 flex items-center justify-center flex-shrink-0 group-hover:bg-yellow-300 group-hover:border-yellow-300 transition-colors">
                  <m.icon className="w-3.5 h-3.5 text-yellow-300 group-hover:text-[#000E89] transition-colors" />
                </div>
                {!collapsed && (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-bold text-white truncate leading-tight">{m.label}</div>
                      <div className="text-[10px] font-semibold text-yellow-300/90 truncate leading-tight">{m.kannada}</div>
                    </div>
                    <ArrowRightLeft className="w-3 h-3 text-[#AFC0F2] group-hover:text-yellow-300 flex-shrink-0 transition-colors" />
                  </>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}
    </nav>
  );
}
