import React, { createContext, useContext, useEffect, useState } from 'react';
import { DEMO_USERS } from '../data/demoData';
import { backendApi } from '../lib/api';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { UserProfile, UserRole } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  supabaseReady: boolean;
  /**
   * True ONLY when verified against Supabase profiles / backend `/api/auth/me`.
   * Always false in Demo Mode.
   */
  isServerVerifiedAdmin: boolean;
  signInDemo: (role: UserRole, customEmail?: string) => void;
  signInWithEmail: (
    email: string,
    password: string,
    roleHint?: UserRole
  ) => Promise<{ ok: boolean; message: string }>;
  registerAccount: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    institution: string;
    idNumber?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeInitials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'FA'
  );
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isServerVerifiedAdmin, setIsServerVerifiedAdmin] = useState<boolean>(false);

  const hydrateSupabaseUser = async (supaUser: {
    id: string;
    email?: string;
    user_metadata?: Record<string, unknown>;
  }) => {
    let resolvedRole: UserRole = 'student';
    let fullName =
      (supaUser.user_metadata?.full_name as string) ||
      supaUser.email?.split('@')[0] ||
      'Campus User';
    let institution =
      (supaUser.user_metadata?.institution as string) || 'Northbridge University';
    let serverVerifiedAdmin = false;

    // 1. Read authoritative profile from Supabase DB (protected by RLS)
    if (supabase) {
      const { data: profileRow } = await supabase
        .from('profiles')
        .select('full_name, role, university')
        .eq('id', supaUser.id)
        .maybeSingle();

      if (profileRow) {
        fullName = profileRow.full_name || fullName;
        institution = profileRow.university || institution;
        if (profileRow.role === 'admin' || profileRow.role === 'finder' || profileRow.role === 'student') {
          resolvedRole = profileRow.role;
        }
        if (profileRow.role === 'admin') {
          serverVerifiedAdmin = true;
        }
      }
    }

    // 2. Confirm with FastAPI backend if running
    try {
      const me = await backendApi.getMe();
      fullName = me.full_name || fullName;
      institution = me.university || institution;
      resolvedRole = me.role;
      serverVerifiedAdmin = me.role === 'admin';
    } catch {
      // Backend API may not be running locally yet; keep Supabase profile role
    }

    setIsServerVerifiedAdmin(serverVerifiedAdmin);
    setUser({
      id: supaUser.id,
      name: fullName,
      email: supaUser.email || '',
      role: resolvedRole,
      institution,
      avatarInitials: makeInitials(fullName),
      trustScore: 95,
      recoveredCount: 0,
      reportsCount: 0,
      contactPreference: 'in_app_chat',
      isDemoAccount: false,
    });
  };

  useEffect(() => {
    if (!supabase) return;
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data.session?.user) {
        void hydrateSupabaseUser(data.session.user);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (session?.user) {
        void hydrateSupabaseUser(session.user);
      } else {
        setUser((prev) => (prev?.isDemoAccount ? prev : null));
        setIsServerVerifiedAdmin(false);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signInDemo = (role: UserRole, customEmail?: string) => {
    const base = DEMO_USERS[role];
    setIsServerVerifiedAdmin(false); // Demo mode NEVER grants server admin privileges
    setUser({
      ...base,
      email: customEmail && customEmail.trim() ? customEmail.trim() : base.email,
      isDemoAccount: true,
    });
  };

  const signInWithEmail = async (
    email: string,
    password: string,
    roleHint: UserRole = 'student'
  ): Promise<{ ok: boolean; message: string }> => {
    setIsLoading(true);
    try {
      if (supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          return { ok: false, message: error.message };
        }
        if (data.user) {
          await hydrateSupabaseUser(data.user);
        }
        return { ok: true, message: 'Signed in via Supabase Auth.' };
      }

      await new Promise((r) => setTimeout(r, 400));
      signInDemo(roleHint, email);
      return {
        ok: true,
        message:
          roleHint === 'admin'
            ? 'Signed into Demo Preview. Production Admin access requires server-verified Supabase RLS & JWT claims.'
            : 'Signed into Phase 1/2 Demo session (configure VITE_SUPABASE_URL for live auth).',
      };
    } finally {
      setIsLoading(false);
    }
  };

  const registerAccount = async (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
    institution: string;
    idNumber?: string;
  }): Promise<{ ok: boolean; message: string }> => {
    setIsLoading(true);
    try {
      if (supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: payload.email,
          password: payload.password,
          options: {
            data: {
              full_name: payload.name,
              institution: payload.institution,
              // Server trigger rejects 'admin' self-elevation safely
              requested_role: payload.role,
              campus_id: payload.idNumber,
            },
          },
        });
        if (error) return { ok: false, message: error.message };
        if (data.user && data.session) {
          await hydrateSupabaseUser(data.user);
        }
        return {
          ok: true,
          message:
            payload.role === 'admin'
              ? 'Account created in Supabase with standard privileges. Admin role requires server-side approval.'
              : 'Account created via Supabase Auth.',
        };
      }

      await new Promise((r) => setTimeout(r, 400));
      const effectiveRole: UserRole = payload.role === 'admin' ? 'student' : payload.role;
      setIsServerVerifiedAdmin(false);
      setUser({
        id: `demo-reg-${Date.now()}`,
        name: payload.name,
        email: payload.email,
        role: effectiveRole,
        institution: payload.institution,
        studentOrStaffId: payload.idNumber || 'DEMO-ID',
        avatarInitials: makeInitials(payload.name),
        trustScore: 90,
        recoveredCount: 0,
        reportsCount: 0,
        contactPreference: 'in_app_chat',
        isDemoAccount: true,
      });

      return {
        ok: true,
        message:
          payload.role === 'admin'
            ? 'Demo account created with standard privileges. Administrator access requires server-side verification.'
            : 'Demo account registered.',
      };
    } finally {
      setIsLoading(false);
    }
  };

  const requestPasswordReset = async (email: string) => {
    setIsLoading(true);
    try {
      if (supabase) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/login`,
        });
        if (error) return { ok: false, message: error.message };
        return { ok: true, message: 'Password reset link dispatched via Supabase Auth.' };
      }
      await new Promise((r) => setTimeout(r, 350));
      return {
        ok: true,
        message: `Demo simulation: If an account exists for ${email}, a recovery email would be dispatched once Supabase is configured.`,
      };
    } finally {
      setIsLoading(false);
    }
  };

  const updateProfile = async (updates: Partial<UserProfile>) => {
    if (supabase && user && !user.isDemoAccount) {
      await supabase
        .from('profiles')
        .update({
          full_name: updates.name ?? user.name,
          university: updates.institution ?? user.institution,
        })
        .eq('id', user.id);
    }
    setUser((prev) => (prev ? { ...prev, ...updates } : prev));
  };

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setIsServerVerifiedAdmin(false);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        supabaseReady: isSupabaseConfigured,
        isServerVerifiedAdmin,
        signInDemo,
        signInWithEmail,
        registerAccount,
        requestPasswordReset,
        updateProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
