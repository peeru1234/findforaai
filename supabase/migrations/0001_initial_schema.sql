-- FINDORA AI — Phase 2 Initial Database Schema
-- Compatible with PostgreSQL 15+ / Supabase

create extension if not exists "pgcrypto";

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  role text not null default 'student' check (role in ('student', 'finder', 'admin')),
  university text not null default 'Northbridge University',
  created_at timestamptz not null default now()
);

-- Automatically provision profile on Supabase Auth signup.
-- SECURITY: Self-signup can never elevate role to 'admin'; admin roles must be granted server-side.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  requested text;
  safe_role text;
begin
  requested := coalesce(new.raw_user_meta_data->>'requested_role', 'student');
  if requested in ('student', 'finder') then
    safe_role := requested;
  else
    safe_role := 'student';
  end if;

  insert into public.profiles (id, full_name, email, role, university)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.email,
    safe_role,
    coalesce(new.raw_user_meta_data->>'institution', 'Northbridge University')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. ITEMS
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  case_code text not null unique default ('FND-' || to_char(now(), 'YYYY') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  item_type text not null check (item_type in ('lost', 'found')),
  item_name text not null,
  category text not null,
  brand text not null,
  colour text not null,
  description text not null,
  location text not null,
  zone_id text,
  latitude double precision,
  longitude double precision,
  event_time timestamptz not null,
  unique_characteristics text,
  contact_preference text not null default 'in_app_chat',
  status text not null default 'searching' check (status in ('searching', 'match_found', 'verifying', 'recovered', 'archived')),
  created_at timestamptz not null default now()
);

create index if not exists idx_items_type_status on public.items(item_type, status);
create index if not exists idx_items_reporter on public.items(reporter_id);
create index if not exists idx_items_created_at on public.items(created_at desc);

-- 3. ITEM IMAGES
create table if not exists public.item_images (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  image_url text not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_item_images_item on public.item_images(item_id);

-- 4. PRIVATE CLUES (Strictly protected; never publicly readable)
create table if not exists public.private_clues (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  encrypted_or_protected_clue text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_private_clues_item on public.private_clues(item_id);

-- 5. MATCHES
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  lost_item_id uuid not null references public.items(id) on delete cascade,
  found_item_id uuid not null references public.items(id) on delete cascade,
  image_score numeric(5,2) not null check (image_score >= 0 and image_score <= 100),
  description_score numeric(5,2) not null check (description_score >= 0 and description_score <= 100),
  location_score numeric(5,2) not null check (location_score >= 0 and location_score <= 100),
  time_score numeric(5,2) not null check (time_score >= 0 and time_score <= 100),
  overall_score numeric(5,2) not null check (overall_score >= 0 and overall_score <= 100),
  match_status text not null default 'awaiting_claim' check (match_status in ('awaiting_claim', 'challenge_pending', 'verified', 'rejected', 'handoff_scheduled')),
  evidence_summary text not null,
  created_at timestamptz not null default now(),
  unique (lost_item_id, found_item_id)
);

create index if not exists idx_matches_lost on public.matches(lost_item_id);
create index if not exists idx_matches_found on public.matches(found_item_id);

-- 6. VERIFICATION QUESTIONS
create table if not exists public.verification_questions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  question text not null,
  protected_expected_answer text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_vq_match on public.verification_questions(match_id);

-- 7. VERIFICATION ATTEMPTS
create table if not exists public.verification_attempts (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  claimant_id uuid not null references public.profiles(id) on delete cascade,
  result text not null check (result in ('pending', 'passed', 'failed')),
  attempt_count integer not null default 1,
  created_at timestamptz not null default now()
);

create index if not exists idx_va_match_claimant on public.verification_attempts(match_id, claimant_id);

-- 8. NOTIFICATIONS
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null default 'system' check (type in ('match', 'verification', 'recovery', 'security', 'system')),
  read_status boolean not null default false,
  action_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications(user_id, created_at desc);

-- 9. RECOVERIES
create table if not exists public.recoveries (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null unique references public.matches(id) on delete cascade,
  recovery_code_hash text not null,
  recovery_status text not null default 'scheduled' check (recovery_status in ('scheduled', 'ready_for_pickup', 'completed', 'cancelled')),
  pickup_location text,
  scheduled_window text,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
