-- FINDORA AI — Phase 2 Row Level Security & Storage Policies

-- Helper: check if current authenticated user has admin role in profiles
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Enable RLS on every table
alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.item_images enable row level security;
alter table public.private_clues enable row level security;
alter table public.matches enable row level security;
alter table public.verification_questions enable row level security;
alter table public.verification_attempts enable row level security;
alter table public.notifications enable row level security;
alter table public.recoveries enable row level security;

-- PROFILES
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "Users can update own non-role fields"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (
    public.is_admin()
    or (auth.uid() = id and role = (select p.role from public.profiles p where p.id = auth.uid()))
  );

-- ITEMS
create policy "Authenticated users can browse items"
  on public.items for select
  to authenticated
  using (true);

create policy "Users can insert own lost or found reports"
  on public.items for insert
  to authenticated
  with check (auth.uid() = reporter_id);

create policy "Reporters and admins can update items"
  on public.items for update
  to authenticated
  using (auth.uid() = reporter_id or public.is_admin())
  with check (auth.uid() = reporter_id or public.is_admin());

create policy "Admins can delete items"
  on public.items for delete
  to authenticated
  using (public.is_admin());

-- ITEM IMAGES
create policy "Authenticated users can view item images"
  on public.item_images for select
  to authenticated
  using (true);

create policy "Item owners can attach images"
  on public.item_images for insert
  to authenticated
  with check (
    exists (
      select 1 from public.items i
      where i.id = item_id and (i.reporter_id = auth.uid() or public.is_admin())
    )
  );

-- PRIVATE CLUES (Strict isolation: NEVER readable by other users)
create policy "Only finder who reported item or admin can read private clues"
  on public.private_clues for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.items i
      where i.id = item_id and i.reporter_id = auth.uid()
    )
  );

create policy "Only item reporter can insert private clues"
  on public.private_clues for insert
  to authenticated
  with check (
    exists (
      select 1 from public.items i
      where i.id = item_id and i.reporter_id = auth.uid()
    )
  );

-- MATCHES (Only involved parties or admin; mutations via service role / admin only)
create policy "Involved users and admins can view matches"
  on public.matches for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.items i
      where (i.id = lost_item_id or i.id = found_item_id) and i.reporter_id = auth.uid()
    )
  );

create policy "Admins manage matches"
  on public.matches for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- VERIFICATION QUESTIONS
-- CRITICAL: Revoke direct column select on protected_expected_answer from client roles!
revoke select (protected_expected_answer) on public.verification_questions from anon, authenticated;

create policy "Claimants can view question prompts for their matches"
  on public.verification_questions for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.matches m
      join public.items i on i.id = m.lost_item_id
      where m.id = match_id and i.reporter_id = auth.uid()
    )
  );

-- Safe view exposing only prompt columns
create or replace view public.public_verification_questions as
select id, match_id, question, created_at
from public.verification_questions;

grant select on public.public_verification_questions to authenticated;

-- VERIFICATION ATTEMPTS (Read own attempts; server-side inserts only via service_role/admin)
create policy "Claimants can view own verification attempts"
  on public.verification_attempts for select
  to authenticated
  using (auth.uid() = claimant_id or public.is_admin());

-- NOTIFICATIONS
create policy "Users view own notifications"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

create policy "Users mark own notifications read"
  on public.notifications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- RECOVERIES (Revoke recovery_code_hash from client select; server-side confirmation only)
revoke select (recovery_code_hash) on public.recoveries from anon, authenticated;

create policy "Involved users can view recovery status"
  on public.recoveries for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.matches m
      join public.items i on (i.id = m.lost_item_id or i.id = m.found_item_id)
      where m.id = match_id and i.reporter_id = auth.uid()
    )
  );

-- SUPABASE STORAGE BUCKET & POLICIES
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-images',
  'item-images',
  false,
  6291456,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
on conflict (id) do nothing;

create policy "Authenticated users upload images under own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'item-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Authenticated users read item images"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'item-images');

create policy "Users delete own uploaded images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'item-images'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );
