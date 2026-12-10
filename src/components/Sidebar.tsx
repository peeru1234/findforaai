import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Bell,
  Compass,
  FilePlus2,
  Fingerprint,
  LayoutDashboard,
  Map,
  PackageCheck,
  Radar,
  SearchCheck,
  Settings,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import { useAppData } from '../context/AppDataContext';
import { DemoBadge } from './DemoBadge';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

const NAV_GROUPS = [
  {
    title: 'Investigation Core',
    items: [
      { to: '/dashboard', label: 'Student Dashboard', icon: LayoutDashboard },
      { to: '/investigation', label: 'AI Investigation Room', icon: Radar },
      { to: '/map', label: 'Campus Map', icon: Map },
      { to: '/matches/match-901', label: 'Match Details', icon: SearchCheck },
    ],
  },
  {
    title: 'Report & Recover',
    items: [
      { to: '/report/lost', label: 'Report Lost Item', icon: FilePlus2 },
      { to: '/report/found', label: 'Report Found Item', icon: Compass },
      { to: '/verification', label: 'Ownership Verification', icon: Fingerprint },
      { to: '/recovery', label: 'Recovery Center', icon: PackageCheck },
    ],
  },
  {
    title: 'Account & Governance',
    items: [
      { to: '/notifications', label: 'Notifications', icon: Bell, hasBadge: true },
      { to: '/profile', label: 'User Profile', icon: User },
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/admin', label: 'Admin Dashboard', icon: ShieldAlert },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({ open, onClose }) => {
  const { unreadCount } = useAppData();

  const content = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between lg:hidden">
          <span className="font-display text-sm font-semibold text-white">Navigation</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-2 px-3 text-[10px] font-mono uppercase tracking-widest text-slate-500">
              {group.title}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={onClose}
                    className={({ isActive }) =>
                      `flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                        isActive
                          ? 'bg-gradient-to-r from-cyan-500/20 to-blue-600/15 text-cyan-200 border border-cyan-400/35 shadow-[0_0_20px_rgba(34,211,238,0.12)]'
                          : 'text-slate-300 border border-transparent hover:bg-slate-900/80 hover:text-white'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </span>
                    {item.hasBadge && unreadCount > 0 && (
                      <span className="rounded-full bg-cyan-400/20 border border-cyan-400/30 px-1.5 py-0.5 font-mono text-[10px] text-cyan-200">
                        {unreadCount}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-3.5 space-y-2">
        <DemoBadge label="Phase 1 UI Preview" />
        <p className="text-[11px] leading-relaxed text-slate-400">
          AI correlation, maps &amp; auth flows run on simulated demo data until Supabase &amp;
          backend agents are connected.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-800/80 bg-[#070B17]/90">
        <div className="sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">{content}</div>
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm" onClick={onClose} />
          <aside className="relative z-10 h-full w-72 border-r border-slate-800 bg-[#080D1B] overflow-y-auto">
            {content}
          </aside>
        </div>
      )}
    </>
  );
};
