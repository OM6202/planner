-- ============================================================================
-- MY 2027 – Life Planner: Safe, Idempotent Migration for public.travel_expenses
-- ============================================================================
-- Scope:
--   - Creates ONLY the new public.travel_expenses table.
--   - Does NOT modify or delete public.travel_plans or any other existing
--     tables, columns, records, or RLS policies.
--   - All amounts are stored in INR (₹) as numeric(12,2); no currency
--     conversion is performed.
--   - Safe to execute multiple times (IF NOT EXISTS / DROP ... IF EXISTS).
--   - Security conventions matching existing Supabase tables:
--       * Composite primary key (user_id, id)
--       * Composite foreign key (user_id, trip_id) -> travel_plans(user_id, id)
--         ON DELETE CASCADE so deleting a trip deletes only that user's
--         associated expenses and prevents cross-user trip references
--       * Indexes covering user_id, trip_id, and expense_date
--       * Reuses existing public.set_updated_at() trigger function
--       * Strict grants (revoked from public/anon, granted to authenticated)
--       * ENABLE + FORCE Row Level Security (RLS)
--       * Owner-only SELECT, INSERT, UPDATE, DELETE policies (auth.uid() = user_id)
-- ============================================================================

begin;

-- 1. Create public.travel_expenses table (idempotent)
create table if not exists public.travel_expenses (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  trip_id text not null,
  title text not null check (char_length(trim(title)) > 0),
  amount numeric(12,2) not null default 0 check (amount >= 0),
  category text not null check (char_length(trim(category)) > 0),
  expense_date date not null,
  notes text,
  is_paid boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint fk_travel_expenses_trip
    foreign key (user_id, trip_id)
    references public.travel_plans (user_id, id)
    on delete cascade
);

-- 2. Query indexes for user_id, trip_id, and expense_date (idempotent)
create index if not exists idx_travel_expenses_user_trip_date
  on public.travel_expenses (user_id, trip_id, expense_date desc);

create index if not exists idx_travel_expenses_user_date
  on public.travel_expenses (user_id, expense_date desc);

-- 3. Automatic updated_at trigger reusing public.set_updated_at() (idempotent)
drop trigger if exists trg_travel_expenses_updated_at on public.travel_expenses;
create trigger trg_travel_expenses_updated_at
  before update on public.travel_expenses
  for each row execute function public.set_updated_at();

-- 4. Strict grants matching existing tables (idempotent)
revoke all on table public.travel_expenses from public, anon;
grant select, insert, update, delete on table public.travel_expenses to authenticated;

-- 5. Enable and force Row Level Security (idempotent)
alter table public.travel_expenses enable row level security;
alter table public.travel_expenses force row level security;

-- 6. Owner-only RLS policies (idempotent)
drop policy if exists travel_expenses_select_own on public.travel_expenses;
create policy travel_expenses_select_own
  on public.travel_expenses
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists travel_expenses_insert_own on public.travel_expenses;
create policy travel_expenses_insert_own
  on public.travel_expenses
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists travel_expenses_update_own on public.travel_expenses;
create policy travel_expenses_update_own
  on public.travel_expenses
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists travel_expenses_delete_own on public.travel_expenses;
create policy travel_expenses_delete_own
  on public.travel_expenses
  for delete
  to authenticated
  using (auth.uid() = user_id);

commit;
