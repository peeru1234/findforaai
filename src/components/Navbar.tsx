import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, LogOut, Menu, PlusCircle, ShieldAlert, UserCircle2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { NotificationPanel } from './NotificationPanel';
import { useAuth } from '../context/AuthContext';
import { useAppData } from '../context/AppDataContext';

interface NavbarProps {
  onToggleSidebar?: () => void;
  showSidebarToggle?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  onToggleSidebar,
  showSidebarToggle = false,
}) => {
  const { user, isAuthenticated, signOut } = useAuth();
  const { unreadCount } = useAppData();
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();
  const isLanding = location.pathname === '/';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#080D1B]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          {showSidebarToggle && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Toggle navigation sidebar"
              className="rounded-xl border border-slate-800 bg-slate-900/80 p-2 text-slate-300 hover:border-cyan-400/40 hover:text-white lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
          <BrandLogo size="sm" />
        </div>

        {isLanding && (
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-300">
            <a href="#how-it-works" className="hover:text-cyan-300 transition">
              How It Works
            </a>
            <a href="#ai-agents" className="hover:text-cyan-300 transition">
              6 AI Agents
            </a>
            <a href="#security" className="hover:text-cyan-300 transition">
              Security &amp; Privacy
            </a>
            <Link to="/dashboard" className="hover:text-cyan-300 transition">
              Live Demo Workspace
            </Link>
          </nav>
        )}

        <div className="flex items-center gap-2.5">
          <Link
            to="/report/lost"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Report Lost
          </Link>
          <Link
            to="/report/found"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-violet-400/35 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/20 transition"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Report Found
          </Link>

          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Open notifications"
              className="relative rounded-xl border border-slate-800 bg-slate-900/70 p-2 text-slate-300 hover:border-cyan-400/40 hover:text-white transition"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-cyan-400 text-[10px] font-bold text-slate-950">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setNotifOpen(false)}
                />
                <div className="absolute right-0 z-50 mt-2">
                  <NotificationPanel onClose={() => setNotifOpen(false)} />
                </div>
              </>
            )}
          </div>

          {isAuthenticated && user ? (
            <div className="flex items-center gap-2">
              <Link
                to="/profile"
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-xs hover:border-cyan-400/40 transition"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-violet-600 font-mono text-[11px] font-bold text-white">
                  {user.avatarInitials}
                </span>
                <span className="hidden md:inline font-medium text-slate-200">{user.name}</span>
                {user.isDemoAccount && (
                  <span className="hidden lg:inline rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-mono text-violet-200">
                    DEMO
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={() => signOut()}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-2 text-slate-400 hover:border-rose-400/40 hover:text-rose-300 transition"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/40 transition"
              >
                <UserCircle2 className="h-3.5 w-3.5" />
                Sign In
              </Link>
              <Link
                to="/admin"
                title="Admin Security Gate"
                className="hidden lg:inline-flex items-center gap-1 rounded-xl border border-slate-800 px-2.5 py-1.5 text-[11px] text-slate-400 hover:text-slate-200"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Admin
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
