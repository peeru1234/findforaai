import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Lock, Mail, ShieldAlert, UserCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { DemoBadge } from '../components/DemoBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { UserRole } from '../types';

export const LoginPage: React.FC = () => {
  const { signInWithEmail, signInDemo, isLoading, supabaseReady } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleHint, setRoleHint] = useState<UserRole>('student');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid institutional or personal email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    const res = await signInWithEmail(email, password, roleHint);
    if (!res.ok) {
      setError(res.message);
      return;
    }

    showToast({
      title: 'Signed in',
      description: res.message,
      variant: 'success',
    });
    navigate(roleHint === 'admin' ? '/admin' : '/dashboard');
  };

  const handleQuickDemo = (role: UserRole) => {
    signInDemo(role);
    showToast({
      title: `Demo ${role.toUpperCase()} Session Active`,
      description:
        role === 'admin'
          ? 'Opened Admin UI Preview. Real admin actions require server-verified Supabase claims.'
          : 'Exploring Phase 1 frontend with simulated demo data.',
      variant: 'info',
    });
    navigate(role === 'admin' ? '/admin' : '/dashboard');
  };

  return (
    <div className="min-h-screen flex flex-col justify-center px-4 py-12 cyber-grid">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo size="lg" />
          <p className="text-xs font-mono text-slate-400">
            {supabaseReady
              ? 'Supabase Auth Connected'
              : 'Supabase Auth Ready • Running Phase 1 Demo Mode'}
          </p>
        </div>

        <div className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="font-display text-2xl font-bold text-white">Welcome Back</h1>
              <p className="mt-1 text-xs text-slate-400">
                Sign in as a Student, Finder, or Campus Safety reviewer
              </p>
            </div>
            <DemoBadge label="Auth Ready" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Account Portal
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['student', 'finder', 'admin'] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setRoleHint(role)}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium capitalize transition ${
                      roleHint === role
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {role}
                  </button>
                ))}
              </div>
              {roleHint === 'admin' && (
                <p className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  Administrator privileges are never granted solely on the frontend. Production
                  admin access requires verified Supabase server-side JWT claims.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-300">Password</label>
                <Link
                  to="/forgot-password"
                  className="text-xs text-cyan-300 hover:text-cyan-200"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900/75 py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 hover:brightness-110 disabled:opacity-60 transition"
            >
              {isLoading ? 'Authenticating...' : 'Sign In'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="border-t border-slate-800 pt-4 space-y-2.5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 text-center">
              Instant Demo Personas (Phase 1 Preview)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleQuickDemo('student')}
                className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900/80 py-2 text-xs text-slate-200 hover:border-cyan-400/50 transition"
              >
                <UserCheck className="h-3.5 w-3.5 text-cyan-300" />
                Student
              </button>
              <button
                type="button"
                onClick={() => handleQuickDemo('finder')}
                className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900/80 py-2 text-xs text-slate-200 hover:border-violet-400/50 transition"
              >
                <UserCheck className="h-3.5 w-3.5 text-violet-300" />
                Finder
              </button>
              <button
                type="button"
                onClick={() => handleQuickDemo('admin')}
                className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900/80 py-2 text-xs text-slate-200 hover:border-amber-400/50 transition"
              >
                <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
                Admin Gate
              </button>
            </div>
          </div>

          <p className="text-center text-xs text-slate-400">
            New to FINDORA AI?{' '}
            <Link to="/register" className="font-semibold text-cyan-300 hover:text-cyan-200">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
