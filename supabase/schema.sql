-- ============================================================
-- FitFuel Supabase Schema (Run once in Supabase SQL Editor)
-- ============================================================
-- Stores each user's nutrition logs, targets, planner, and
-- custom foods securely with strict Row Level Security (RLS).

create table if not exists public.user_kv (
  user_id    uuid not null references auth.users(id) on delete cascade,
  key        text not null,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- Enable Row Level Security so users can ONLY access their own rows
alter table public.user_kv enable row level security;

drop policy if exists "Users can read own data" on public.user_kv;
create policy "Users can read own data"
  on public.user_kv for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own data" on public.user_kv;
create policy "Users can insert own data"
  on public.user_kv for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own data" on public.user_kv;
create policy "Users can update own data"
  on public.user_kv for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own data" on public.user_kv;
create policy "Users can delete own data"
  on public.user_kv for delete
  using (auth.uid() = user_id);

create index if not exists idx_user_kv_user_id on public.user_kv (user_id);
