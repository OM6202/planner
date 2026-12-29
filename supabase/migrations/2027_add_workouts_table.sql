-- ============================================================================
-- MY 2027 – Life Planner: Safe, Idempotent Migration for public.workouts
-- ============================================================================
-- Scope:
--   - Creates ONLY the new public.workouts table.
--   - Does NOT modify or delete any existing tables, columns, records, or policies.
--   - Safe to execute multiple times (uses IF NOT EXISTS / DROP ... IF EXISTS).
--   - Matches the existing 15-table security hardening:
--       * Composite primary key (user_id, id)
--       * Owner-scoped index (user_id, workout_date desc)
--       * Reuses existing public.set_updated_at() trigger function
--       * Strict grants (revoked from public/anon, granted to authenticated)
--       * ENABLE + FORCE Row Level Security (RLS)
--       * Owner-only SELECT, INSERT, UPDATE, DELETE policies (auth.uid() = user_id)
-- ============================================================================

begin;

-- 1. Create public.workouts table (idempotent)
create table if not exists public.workouts (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  workout_date date not null default current_date,
  name text not null,
  type text not null,
  duration_minutes integer not null check (duration_minutes > 0),
  intensity text not null default 'Moderate' check (intensity in ('Light', 'Moderate', 'Vigorous')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 2. Index for date-based workout queries per user (idempotent)
create index if not exists idx_workouts_user_date
  on public.workouts (user_id, workout_date desc);

-- 3. Automatic updated_at trigger reusing public.set_updated_at() (idempotent)
drop trigger if exists trg_workouts_updated_at on public.workouts;
create trigger trg_workouts_updated_at
  before update on public.workouts
  for each row execute function public.set_updated_at();

-- 4. Strict grants matching existing 15 tables (idempotent)
revoke all on table public.workouts from public, anon;
grant select, insert, update, delete on table public.workouts to authenticated;

-- 5. Enable and force Row Level Security (idempotent)
alter table public.workouts enable row level security;
alter table public.workouts force row level security;

-- 6. Owner-only RLS policies (idempotent)
drop policy if exists workouts_select_own on public.workouts;
create policy workouts_select_own
  on public.workouts
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists workouts_insert_own on public.workouts;
create policy workouts_insert_own
  on public.workouts
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists workouts_update_own on public.workouts;
create policy workouts_update_own
  on public.workouts
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists workouts_delete_own on public.workouts;
create policy workouts_delete_own
  on public.workouts
  for delete
  to authenticated
  using (auth.uid() = user_id);

commit;
