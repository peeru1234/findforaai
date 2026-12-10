import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase Client Configuration
 *
 * Phase 1 (Frontend) prepares clean integration points for Supabase Auth,
 * PostgreSQL (with Row-Level Security), and Storage buckets.
 *
 * SECURITY NOTE:
 * Administrator authorization MUST NEVER be enforced solely in frontend state.
 * Production deployments must verify roles using Supabase Auth JWT custom claims /
 * database `user_roles` tables protected by PostgreSQL RLS policies and Edge Functions.
 */

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
