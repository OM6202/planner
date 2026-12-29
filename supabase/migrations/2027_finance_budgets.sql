-- ============================================================================
-- MY 2027 – Life Planner: Safe, Idempotent Migration for public.finance_budgets
-- ============================================================================
-- Scope:
--   - Creates ONLY the new public.finance_budgets table.
--   - Does NOT modify or delete profiles, finance_transactions, or any other
--     existing tables, columns, records, or RLS policies.
--   - Safe to execute multiple times (IF NOT EXISTS / DROP ... IF EXISTS).
--   - Matches the existing security hardening conventions:
--       * Composite primary key (user_id, id)
--       * Unique scope per (user_id, budget_month, category) with NULL treated
--         as the overall monthly budget (case-insensitive, trimmed)
--       * Index on (user_id, budget_month desc)
--       * Reuses existing public.set_updated_at() trigger function
--       * Strict grants (revoked from public/anon, granted to authenticated)
--       * ENABLE + FORCE Row Level Security (RLS)
--       * Owner-only SELECT, INSERT, UPDATE, DELETE policies (auth.uid() = user_id)
-- ============================================================================

begin;

-- 1. Create public.finance_budgets table (idempotent)
create table if not exists public.finance_budgets (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  budget_month date not null check (extract(day from budget_month) = 1),
  category text check (category is null or char_length(trim(category)) > 0),
  amount numeric(12,2) not null default 0 check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 2. Query index for loading a user's budgets by month (idempotent)
create index if not exists idx_finance_budgets_user_month
  on public.finance_budgets (user_id, budget_month desc);

-- 3. Uniqueness constraint per (user_id, budget_month, category)
--    Treats NULL category as the overall monthly budget ('') and normalizes
--    category casing/whitespace so duplicates cannot be created.
create unique index if not exists idx_finance_budgets_unique_scope
  on public.finance_budgets (user_id, budget_month, coalesce(lower(trim(category)), ''));

-- 4. Automatic updated_at trigger reusing public.set_updated_at() (idempotent)
drop trigger if exists trg_finance_budgets_updated_at on public.finance_budgets;
create trigger trg_finance_budgets_updated_at
  before update on public.finance_budgets
  for each row execute function public.set_updated_at();

-- 5. Strict grants matching existing tables (idempotent)
revoke all on table public.finance_budgets from public, anon;
grant select, insert, update, delete on table public.finance_budgets to authenticated;

-- 6. Enable and force Row Level Security (idempotent)
alter table public.finance_budgets enable row level security;
alter table public.finance_budgets force row level security;

-- 7. Owner-only RLS policies (idempotent)
drop policy if exists finance_budgets_select_own on public.finance_budgets;
create policy finance_budgets_select_own
  on public.finance_budgets
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists finance_budgets_insert_own on public.finance_budgets;
create policy finance_budgets_insert_own
  on public.finance_budgets
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists finance_budgets_update_own on public.finance_budgets;
create policy finance_budgets_update_own
  on public.finance_budgets
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists finance_budgets_delete_own on public.finance_budgets;
create policy finance_budgets_delete_own
  on public.finance_budgets
  for delete
  to authenticated
  using (auth.uid() = user_id);

commit;
