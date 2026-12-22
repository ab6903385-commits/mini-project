import React, { useState } from 'react';
import {
  Bell,
  Building2,
  CalendarDays,
  CalendarPlus,
  FileBarChart2,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareMore,
  X,
} from 'lucide-react';
import type { ActivePage, AppRole, AppUser } from '../types.ts';

interface LayoutProps {
  user: AppUser;
  effectiveRole: AppRole;
  onChangePreviewRole: (role: AppRole) => void;
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  unreadNotifications: number;
  onSignOut: () => void;
  children: React.ReactNode;
}

const PAGE_LABELS: Record<ActivePage, string> = {
  dashboard: 'Dashboard',
  generate: 'Generate Timetable',
  timetables: 'Timetables',
  classrooms: 'Classrooms & Allocation',
  academics: 'Academic Setup',
  requests: 'Change Requests',
  notifications: 'Notifications',
  reports: 'Reports & Exports',
};

export const Layout: React.FC<LayoutProps> = ({
  user,
  effectiveRole,
  onChangePreviewRole,
  activePage,
  onNavigate,
  unreadNotifications,
  onSignOut,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ id: ActivePage; label: string; icon: React.ReactNode; roles: AppRole[] }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" />, roles: ['admin', 'faculty', 'student'] },
    { id: 'generate', label: 'Generate Timetable', icon: <CalendarPlus className="w-4 h-4" />, roles: ['admin'] },
    { id: 'timetables', label: 'Timetables', icon: <CalendarDays className="w-4 h-4" />, roles: ['admin', 'faculty', 'student'] },
    { id: 'classrooms', label: 'Classrooms', icon: <Building2 className="w-4 h-4" />, roles: ['admin', 'faculty'] },
    { id: 'academics', label: 'Academic Setup', icon: <GraduationCap className="w-4 h-4" />, roles: ['admin'] },
    { id: 'requests', label: 'Change Requests', icon: <MessageSquareMore className="w-4 h-4" />, roles: ['admin', 'faculty'] },
    { id: 'reports', label: 'Reports & Exports', icon: <FileBarChart2 className="w-4 h-4" />, roles: ['admin', 'faculty'] },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, roles: ['admin', 'faculty', 'student'] },
  ];

  const visibleNav = navItems.filter((item) => item.roles.includes(effectiveRole));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Brand */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 shrink-0">
        <button
          onClick={() => {
            onNavigate('dashboard');
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 text-slate-900 cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-[#2563EB] flex items-center justify-center text-white shrink-0">
            <CalendarDays className="w-4 h-4" />
          </div>
          <span className="font-semibold text-[17px] tracking-tight whitespace-nowrap">
            UniSchedule
          </span>
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 rounded-lg"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Role switcher (Admin only preview mode) */}
      {user.role === 'admin' && (
        <div className="px-4 pt-4 pb-2">
          <p className="text-[11px] font-medium text-slate-500 mb-1.5 px-1">Workspace View</p>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(['admin', 'faculty', 'student'] as AppRole[]).map((role) => (
              <button
                key={role}
                onClick={() => {
                  onChangePreviewRole(role);
                  onNavigate('dashboard');
                  setMobileOpen(false);
                }}
                className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  effectiveRole === role
                    ? 'bg-white text-[#2563EB] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleNav.map((item) => {
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onNavigate(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className={isActive ? 'text-[#2563EB]' : 'text-slate-400'}>
                  {item.icon}
                </span>
                {item.label}
              </span>
              {item.id === 'notifications' && unreadNotifications > 0 && (
                <span className="text-xs font-mono tabular-nums font-semibold text-[#2563EB]">
                  {unreadNotifications}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-slate-100 shrink-0">
        <div className="mb-3 px-1">
          <p className="text-sm font-medium text-slate-900 truncate">{user.fullName}</p>
          <p className="text-xs text-slate-500 truncate">{user.email}</p>
          <p className="text-xs text-slate-500 mt-0.5 capitalize">
            Role: {user.role}
            {user.role === 'admin' && effectiveRole !== 'admin' ? ` · Previewing ${effectiveRole}` : ''}
          </p>
        </div>
        <button
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                {effectiveRole === 'admin' ? 'Administration' : effectiveRole === 'faculty' ? 'Faculty Portal' : 'Student Portal'}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {PAGE_LABELS[activePage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {effectiveRole === 'admin' && activePage !== 'generate' && (
              <button
                onClick={() => onNavigate('generate')}
                className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Generate Timetable
              </button>
            )}
            <button
              onClick={() => onNavigate('notifications')}
              className="relative p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="ml-1 text-[11px] font-mono tabular-nums font-semibold text-[#2563EB]">
                  {unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
