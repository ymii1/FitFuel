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

-- Explicit Data API role grants (Principle #4)
revoke all on public.user_kv from anon;
grant select, insert, update, delete on public.user_kv to authenticated;

-- Enable Row Level Security (Principle #5)
alter table public.user_kv enable row level security;

-- Policies: explicit TO authenticated + (select auth.uid()) for optimal query plans
drop policy if exists "Users can read own data" on public.user_kv;
create policy "Users can read own data"
  on public.user_kv for select
  to authenticated
  using ( (select auth.uid()) = user_id );

drop policy if exists "Users can insert own data" on public.user_kv;
create policy "Users can insert own data"
  on public.user_kv for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

drop policy if exists "Users can update own data" on public.user_kv;
create policy "Users can update own data"
  on public.user_kv for update
  to authenticated
  using ( (select auth.uid()) = user_id )
  with check ( (select auth.uid()) = user_id );

drop policy if exists "Users can delete own data" on public.user_kv;
create policy "Users can delete own data"
  on public.user_kv for delete
  to authenticated
  using ( (select auth.uid()) = user_id );

create index if not exists idx_user_kv_user_id on public.user_kv (user_id);
