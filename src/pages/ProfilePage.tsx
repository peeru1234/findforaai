import React, { useState } from 'react';
import { Award, Building2, Mail, ShieldCheck, User } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { DemoBadge } from '../components/DemoBadge';
import { DEMO_USERS } from '../data/demoData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { ContactPreference } from '../types';

export const ProfilePage: React.FC = () => {
  const { user, updateProfile, signInDemo } = useAuth();
  const { showToast } = useToast();

  const active = user || DEMO_USERS.student;
  const [name, setName] = useState(active.name);
  const [institution, setInstitution] = useState(active.institution);
  const [contactPreference, setContactPreference] = useState<ContactPreference>(
    active.contactPreference
  );

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      signInDemo('student');
    }
    updateProfile({
      name: name.trim() || active.name,
      institution: institution.trim() || active.institution,
      contactPreference,
    });
    showToast({
      title: 'Profile Updated (Local Demo)',
      description: 'Changes saved to current frontend session.',
      variant: 'success',
    });
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <User className="h-6 w-6 text-cyan-300" />
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">User Profile</h1>
          </div>
          <DemoBadge />
        </div>

        <div className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 border-b border-slate-800 pb-6">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-violet-600 font-display text-xl font-bold text-white shadow-lg shadow-cyan-500/20">
              {active.avatarInitials}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-bold text-white">{active.name}</h2>
                <span className="rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-cyan-200">
                  {active.role}
                </span>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                <Mail className="h-3.5 w-3.5" />
                {active.email}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-slate-400">
                <Building2 className="h-3.5 w-3.5" />
                {active.institution} • {active.studentOrStaffId}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <span className="text-xs text-slate-400">Trust Score (Demo)</span>
              <p className="mt-1 flex items-center gap-1.5 font-display text-2xl font-bold text-emerald-300">
                <ShieldCheck className="h-5 w-5" />
                {active.trustScore}%
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <span className="text-xs text-slate-400">Items Recovered</span>
              <p className="mt-1 flex items-center gap-1.5 font-display text-2xl font-bold text-cyan-300">
                <Award className="h-5 w-5" />
                {active.recoveredCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <span className="text-xs text-slate-400">Reports Logged</span>
              <p className="mt-1 font-display text-2xl font-bold text-white">
                {active.reportsCount}
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Institution
                </label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Default Contact Relay Preference
              </label>
              <select
                value={contactPreference}
                onChange={(e) => setContactPreference(e.target.value as ContactPreference)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
              >
                <option value="in_app_chat">FINDORA Encrypted In-App Relay</option>
                <option value="campus_email">Campus Email</option>
                <option value="sms_relay">Anonymous SMS Relay</option>
                <option value="security_desk_only">Campus Security Desk Only</option>
              </select>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:brightness-110 transition"
              >
                Save Profile Changes
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
};
