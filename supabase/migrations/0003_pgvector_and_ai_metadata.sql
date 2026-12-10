-- FINDORA AI — Phase 3: pgvector Embeddings, AI Metadata & Evidence Explanations

create extension if not exists vector;

-- Allow NULL component scores on matches when a modality/signal is missing
-- so weights can be safely renormalized without inventing scores.
alter table public.matches
  alter column image_score drop not null,
  alter column description_score drop not null,
  alter column location_score drop not null,
  alter column time_score drop not null;

alter table public.matches
  add column if not exists evidence_details jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

alter table public.items
  add column if not exists ai_analysis jsonb,
  add column if not exists updated_at timestamptz not null default now();

alter table public.item_images
  add column if not exists ai_analysis jsonb;

-- Vector embeddings table using pgvector
create table if not exists public.item_embeddings (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique references public.items(id) on delete cascade,
  text_embedding vector(384),
  image_embedding vector(512),
  text_model text not null,
  image_model text,
  is_fallback boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_item_embeddings_item on public.item_embeddings(item_id);

-- RLS for item_embeddings
alter table public.item_embeddings enable row level security;

create policy "Authenticated users can read item embeddings metadata"
  on public.item_embeddings for select
  to authenticated
  using (true);

create policy "Admins manage item embeddings"
  on public.item_embeddings for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Helper RPC for cosine similarity search via pgvector
create or replace function public.match_item_candidates(
  query_text_embedding vector(384),
  target_item_type text,
  match_limit int default 10
)
returns table (
  item_id uuid,
  text_similarity double precision
)
language sql
stable
as $$
  select
    e.item_id,
    1 - (e.text_embedding <=> query_text_embedding) as text_similarity
  from public.item_embeddings e
  join public.items i on i.id = e.item_id
  where i.item_type = target_item_type
    and e.text_embedding is not null
  order by e.text_embedding <=> query_text_embedding
  limit match_limit;
$$;
