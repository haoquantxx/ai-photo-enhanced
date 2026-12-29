create extension if not exists pgcrypto;

create table if not exists public.photo_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled project',
  original_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.photo_edits (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.photo_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  status text not null default 'queued' check (status in ('queued','processing','complete','failed')),
  prompt text,
  output_path text,
  provider_job_id text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  delta integer not null check (delta <> 0),
  reason text not null,
  stripe_event_id text unique,
  created_at timestamptz not null default now()
);

alter table public.photo_projects enable row level security;
alter table public.photo_edits enable row level security;
alter table public.credit_ledger enable row level security;

create policy "Users manage their own photo projects" on public.photo_projects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users read their own photo edits" on public.photo_edits
  for select using (auth.uid() = user_id);
create policy "Users read their own credit balance entries" on public.credit_ledger
  for select using (auth.uid() = user_id);

create index if not exists photo_projects_user_updated on public.photo_projects(user_id, updated_at desc);
create index if not exists photo_edits_user_created on public.photo_edits(user_id, created_at desc);
create index if not exists credit_ledger_user_created on public.credit_ledger(user_id, created_at desc);

-- Create a private Supabase Storage bucket named `photo-projects` in the dashboard.
-- Add storage object policies there so users can access only files under their auth.uid() folder.
