-- FINDORA AI — Phase 4: Multi-Agent Investigation State & Audit Logs

create table if not exists public.investigations (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null unique references public.items(id) on delete cascade,
  report_type text not null check (report_type in ('lost', 'found')),
  workflow_stage text not null default 'initialized',
  extracted_attributes jsonb not null default '{}'::jsonb,
  image_features jsonb not null default '{}'::jsonb,
  candidate_matches jsonb not null default '[]'::jsonb,
  evidence jsonb not null default '[]'::jsonb,
  verification_status text not null default 'pending',
  notification_status text not null default 'pending',
  recovery_status text not null default 'pending',
  agent_execution_logs jsonb not null default '[]'::jsonb,
  disputed boolean not null default false,
  requires_admin_review boolean not null default false,
  closed boolean not null default false,
  input_fingerprint text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_investigations_report on public.investigations(report_id);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  investigation_id uuid references public.investigations(id) on delete cascade,
  match_id uuid references public.matches(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.investigations enable row level security;
alter table public.audit_logs enable row level security;

create policy "Involved users and admins can view investigations"
  on public.investigations for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.items i
      where i.id = report_id and i.reporter_id = auth.uid()
    )
  );

create policy "Admins manage investigations"
  on public.investigations for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy "Admins view audit logs"
  on public.audit_logs for select
  to authenticated
  using (public.is_admin());
