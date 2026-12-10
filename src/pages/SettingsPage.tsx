import React, { useState } from 'react';
import { Bell, Database, EyeOff, Settings as SettingsIcon, Shield } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const SettingsPage: React.FC = () => {
  const { supabaseReady } = useAuth();
  const { showToast } = useToast();

  const [matchAlerts, setMatchAlerts] = useState(true);
  const [emailDigest, setEmailDigest] = useState(true);
  const [hideFullNamePublic, setHideFullNamePublic] = useState(true);
  const [autoLockClues, setAutoLockClues] = useState(true);

  const handleSave = () => {
    showToast({
      title: 'Preferences Saved (Demo)',
      description: 'Notification and privacy toggles updated in local UI state.',
      variant: 'success',
    });
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <SettingsIcon className="h-6 w-6 text-cyan-300" />
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Settings</h1>
          </div>
          <DemoBadge />
        </div>

        {/* Supabase Integration Status */}
        <div className="glass-panel rounded-2xl p-5 flex items-start gap-3.5">
          <Database className="h-5 w-5 shrink-0 text-cyan-300 mt-0.5" />
          <div className="space-y-1">
            <h2 className="font-display text-sm font-semibold text-white">
              Backend &amp; Supabase Integration Status
            </h2>
            <p className="text-xs text-slate-300">
              {supabaseReady
                ? 'Supabase environment variables detected. Auth client initialized.'
                : 'Phase 1 Frontend Mode: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not set. Auth & persistence run in simulated demo mode.'}
            </p>
          </div>
        </div>

        {/* Notification Settings */}
        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Bell className="h-4 w-4 text-cyan-300" />
            <h2 className="font-display text-base font-semibold text-white">
              Notification Preferences
            </h2>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-white">Instant Match Candidate Alerts</p>
              <p className="text-xs text-slate-400">
                Notify immediately when AI correlation crosses 80% confidence.
              </p>
            </div>
            <input
              type="checkbox"
              checked={matchAlerts}
              onChange={(e) => setMatchAlerts(e.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-white">Campus Email Case Digest</p>
              <p className="text-xs text-slate-400">
                Daily summary of verification updates and locker pickup reminders.
              </p>
            </div>
            <input
              type="checkbox"
              checked={emailDigest}
              onChange={(e) => setEmailDigest(e.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>
        </div>

        {/* Privacy & Security */}
        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Shield className="h-4 w-4 text-emerald-300" />
            <h2 className="font-display text-base font-semibold text-white">
              Privacy &amp; Clue Protection
            </h2>
          </div>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-white">Mask Reporter Identity Publicly</p>
              <p className="text-xs text-slate-400">
                Route all finder/owner communication through FINDORA relay or security desks.
              </p>
            </div>
            <input
              type="checkbox"
              checked={hideFullNamePublic}
              onChange={(e) => setHideFullNamePublic(e.target.checked)}
              className="h-4 w-4 accent-cyan-400"
            />
          </label>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5">
            <div className="flex items-start gap-2.5">
              <EyeOff className="h-4 w-4 text-emerald-300 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-white">
                  Enforce Zero Public Exposure of Private Clues
                </p>
                <p className="text-[11px] text-emerald-100/80">
                  Always enabled. Private clues on Found reports are permanently excluded from
                  public search results.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoLockClues}
              disabled
              onChange={(e) => setAutoLockClues(e.target.checked)}
              className="h-4 w-4 accent-emerald-400"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleSave}
            className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-6 py-2.5 text-xs font-semibold text-white hover:brightness-110 transition"
          >
            Save Preferences
          </button>
        </div>
      </div>
    </AppShell>
  );
};
