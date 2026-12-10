import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Building2, Compass, GraduationCap, ShieldAlert } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { DemoBadge } from '../components/DemoBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { UserRole } from '../types';

const ACCOUNT_TYPES: {
  role: UserRole;
  title: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    role: 'student',
    title: 'Student Account',
    desc: 'Report lost belongings, track AI matches & verify ownership.',
    icon: GraduationCap,
  },
  {
    role: 'finder',
    title: 'Finder Account',
    desc: 'Log found items with encrypted private clues & coordinate desk drop-offs.',
    icon: Compass,
  },
  {
    role: 'admin',
    title: 'Administrator Account',
    desc: 'Campus safety & event command (requires server-side verification).',
    icon: ShieldAlert,
  },
];

export const RegisterPage: React.FC = () => {
  const { registerAccount, isLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [role, setRole] = useState<UserRole>('student');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [institution, setInstitution] = useState('Northbridge University');
  const [idNumber, setIdNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.includes('@')) {
      setError('Please provide a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    const res = await registerAccount({
      name: name.trim(),
      email: email.trim(),
      password,
      role,
      institution: institution.trim(),
      idNumber: idNumber.trim() || undefined,
    });

    if (!res.ok) {
      setError(res.message);
      return;
    }

    showToast({
      title: 'Account Registered',
      description: res.message,
      variant: 'success',
    });
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen flex flex-col justify-center px-4 py-12 cyber-grid">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo size="lg" />
          <p className="text-xs text-slate-400">
            Create your FINDORA AI account • Prepared for Supabase Auth &amp; Row-Level Security
          </p>
        </div>

        <div className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="font-display text-2xl font-bold text-white">Create Account</h1>
            <DemoBadge label="Supabase Ready" />
          </div>

          {/* Account Type Selector */}
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-2.5">
              Select Account Type
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              {ACCOUNT_TYPES.map((item) => {
                const Icon = item.icon;
                const active = role === item.role;
                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => setRole(item.role)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/15 shadow-[0_0_20px_rgba(34,211,238,0.14)]'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                    }`}
                  >
                    <Icon className={`h-5 w-5 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
                    <p className="mt-2.5 font-display text-sm font-semibold text-white">
                      {item.title}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{item.desc}</p>
                  </button>
                );
              })}
            </div>

            {role === 'admin' && (
              <div className="mt-3 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                <strong>Security Notice:</strong> Selecting Administrator requests institutional
                safety onboarding only. Frontend signup never grants admin privileges; production
                authorization requires backend verification via Supabase custom JWT claims &amp; RLS.
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Elena Vance"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Campus / Work Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="elena.vance@university.edu"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Campus / Venue / Institution
              </label>
              <div className="relative">
                <Building2 className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 py-2.5 pl-10 pr-3.5 text-sm text-white focus:border-cyan-400/60 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Student / Staff / Event Badge ID (Optional)
              </label>
              <input
                type="text"
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
                placeholder="NB-2026-8419"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Confirm Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
              />
            </div>

            {error && (
              <div className="sm:col-span-2 flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <div className="sm:col-span-2 pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-60 transition"
              >
                {isLoading ? 'Creating Account...' : 'Create FINDORA Account'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          <p className="text-center text-xs text-slate-400">
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-cyan-300 hover:text-cyan-200">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
