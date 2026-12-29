-- ============================================================================
-- MY 2027 – Life Planner: Safe, Idempotent Migration for Phase 3
-- Tables created:
--   1. public.garden_progress
--   2. public.notification_settings
-- ============================================================================
-- Scope:
--   - Creates ONLY public.garden_progress and public.notification_settings.
--   - Does NOT modify or delete any existing tables, columns, records, or
--     RLS policies.
--   - Safe to execute multiple times (IF NOT EXISTS / DROP ... IF EXISTS).
--   - Security conventions matching existing Supabase tables:
--       * Primary key user_id referencing auth.users(id) ON DELETE CASCADE
--       * Reuses existing public.set_updated_at() trigger function
--       * Strict grants (revoked from public/anon, granted to authenticated)
--       * ENABLE + FORCE Row Level Security (RLS)
--       * Owner-only SELECT, INSERT, UPDATE, DELETE policies (auth.uid() = user_id)
-- ============================================================================

begin;

-- ============================================================================
-- 1. public.garden_progress (1 row per user)
-- ============================================================================
create table if not exists public.garden_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  xp integer not null default 0 check (xp >= 0),
  dew_drops integer not null default 0 check (dew_drops >= 0),
  streak_days integer not null default 0 check (streak_days >= 0),
  last_watered_date date,
  unlocked_badges jsonb not null default '[]'::jsonb check (jsonb_typeof(unlocked_badges) = 'array'),
  garden_plots jsonb not null default '[]'::jsonb check (jsonb_typeof(garden_plots) = 'array'),
  awarded_events jsonb not null default '[]'::jsonb check (jsonb_typeof(awarded_events) = 'array'),
  initialized_from_history boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_garden_progress_updated_at on public.garden_progress;
create trigger trg_garden_progress_updated_at
  before update on public.garden_progress
  for each row execute function public.set_updated_at();

revoke all on table public.garden_progress from public, anon;
grant select, insert, update, delete on table public.garden_progress to authenticated;

alter table public.garden_progress enable row level security;
alter table public.garden_progress force row level security;

drop policy if exists garden_progress_select_own on public.garden_progress;
create policy garden_progress_select_own
  on public.garden_progress
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists garden_progress_insert_own on public.garden_progress;
create policy garden_progress_insert_own
  on public.garden_progress
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists garden_progress_update_own on public.garden_progress;
create policy garden_progress_update_own
  on public.garden_progress
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists garden_progress_delete_own on public.garden_progress;
create policy garden_progress_delete_own
  on public.garden_progress
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================================
-- 2. public.notification_settings (1 row per user)
-- ============================================================================
create table if not exists public.notification_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  browser_notifications boolean not null default true,
  sound_enabled boolean not null default true,
  remind_tasks boolean not null default true,
  remind_habits boolean not null default true,
  remind_events boolean not null default true,
  remind_goals boolean not null default true,
  event_lead_minutes integer not null default 15 check (event_lead_minutes in (0, 5, 10, 15, 30, 60)),
  goal_lead_days integer not null default 3 check (goal_lead_days >= 0 and goal_lead_days <= 30),
  daily_digest_time text not null default '08:00' check (daily_digest_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  quiet_hours_start text check (quiet_hours_start is null or quiet_hours_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  quiet_hours_end text check (quiet_hours_end is null or quiet_hours_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_notification_settings_updated_at on public.notification_settings;
create trigger trg_notification_settings_updated_at
  before update on public.notification_settings
  for each row execute function public.set_updated_at();

revoke all on table public.notification_settings from public, anon;
grant select, insert, update, delete on table public.notification_settings to authenticated;

alter table public.notification_settings enable row level security;
alter table public.notification_settings force row level security;

drop policy if exists notification_settings_select_own on public.notification_settings;
create policy notification_settings_select_own
  on public.notification_settings
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists notification_settings_insert_own on public.notification_settings;
create policy notification_settings_insert_own
  on public.notification_settings
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists notification_settings_update_own on public.notification_settings;
create policy notification_settings_update_own
  on public.notification_settings
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists notification_settings_delete_own on public.notification_settings;
create policy notification_settings_delete_own
  on public.notification_settings
  for delete
  to authenticated
  using (auth.uid() = user_id);

commit;
