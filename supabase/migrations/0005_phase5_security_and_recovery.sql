-- FINDORA AI — Phase 5: Secure Ownership Verification, Recovery Expiration, Suspensions & Admin Controls

-- 1. Account suspension support on profiles
alter table public.profiles
  add column if not exists is_suspended boolean not null default false,
  add column if not exists suspended_reason text;

-- 2. Sensitive/high-value item flag & pending_admin_approval match status
alter table public.items
  add column if not exists is_sensitive boolean not null default false;

alter table public.matches
  drop constraint if exists matches_match_status_check;

alter table public.matches
  add constraint matches_match_status_check
  check (match_status in (
    'awaiting_claim',
    'challenge_pending',
    'pending_admin_approval',
    'verified',
    'rejected',
    'handoff_scheduled'
  ));

-- 3. Temporary verification lock tracking on verification_attempts
alter table public.verification_attempts
  add column if not exists locked_until timestamptz;

-- 4. Recovery expiration, single-use enforcement & confirmation actor
alter table public.recoveries
  drop constraint if exists recoveries_recovery_status_check;

alter table public.recoveries
  add constraint recoveries_recovery_status_check
  check (recovery_status in ('scheduled', 'ready_for_pickup', 'completed', 'expired', 'cancelled'));

alter table public.recoveries
  add column if not exists expires_at timestamptz not null default (now() + interval '24 hours'),
  add column if not exists confirmed_by uuid references public.profiles(id) on delete set null,
  add column if not exists instructions text default 'Bring institutional photo ID and present this one-time recovery code to the Campus Security Desk.';

-- 5. Update RLS helper to reject suspended accounts from admin actions
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and is_suspended = false
  );
$$;
