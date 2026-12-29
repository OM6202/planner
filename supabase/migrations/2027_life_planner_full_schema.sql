-- MY 2027 – Life Planner: Complete 15-Table Supabase PostgreSQL Schema & RLS Migration
-- Safe & idempotent: does NOT drop tables, truncate data, or delete user records.
-- Execute in: Supabase Dashboard -> SQL Editor -> New query -> Paste -> Run.

-- ============================================================================
-- 1. Trigger Helper: keep updated_at current (pinned search_path)
-- ============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 2. Tables (15 user-owned tables referencing auth.users)
-- ============================================================================

-- 1. profiles
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Friend' check (char_length(display_name) <= 120),
  daily_focus_text text not null default '' check (char_length(daily_focus_text) <= 500),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  quote_index integer not null default 0,
  reading_goal integer not null default 12 check (reading_goal > 0),
  monthly_budget numeric(12,2) not null default 0 check (monthly_budget >= 0),
  water_goal integer not null default 8 check (water_goal > 0),
  sleep_goal numeric(4,1) not null default 8 check (sleep_goal > 0),
  exercise_goal integer not null default 45 check (exercise_goal > 0),
  steps_goal integer not null default 9000 check (steps_goal > 0),
  mindful_goal integer not null default 20 check (mindful_goal > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. tasks
create table if not exists public.tasks (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  notes text,
  category text not null default 'Personal',
  priority text not null default 'Medium' check (priority in ('High', 'Medium', 'Low')),
  due_date date not null,
  due_time text,
  completed boolean not null default false,
  completed_at timestamptz,
  color text not null default 'lavender' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 3. goals
create table if not exists public.goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  category text not null default 'Personal',
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  target_date date not null,
  color text not null default 'lavender' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 4. habits
create table if not exists public.habits (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  category text not null default 'Health',
  target_days_per_week integer not null default 5 check (target_days_per_week >= 1 and target_days_per_week <= 7),
  reminder_time text,
  color text not null default 'mint' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 5. habit_completions (composite FK guarantees user can only log own habits)
create table if not exists public.habit_completions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  habit_id text not null,
  completed_date date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  unique (user_id, habit_id, completed_date),
  foreign key (user_id, habit_id) references public.habits(user_id, id) on delete cascade
);

-- 6. calendar_events
create table if not exists public.calendar_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  event_date date not null,
  start_time text not null default '09:00',
  end_time text,
  category text not null default 'Personal',
  location text,
  notes text,
  color text not null default 'sky' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 7. daily_activities (Daily Planner time blocks)
create table if not exists public.daily_activities (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  activity_date date not null default current_date,
  start_time text not null,
  title text not null,
  duration text not null default '45 min',
  done boolean not null default false,
  color text not null default 'sky' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 8. study_subjects
create table if not exists public.study_subjects (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  subject text not null,
  hours numeric(6,2) not null default 0 check (hours >= 0),
  target_hours numeric(6,2) not null default 5 check (target_hours > 0),
  color text not null default 'mint' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 9. study_sessions (composite FK guarantees user can only log sessions for own subjects)
create table if not exists public.study_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  subject_id text not null,
  session_date date not null default current_date,
  duration_minutes integer not null check (duration_minutes > 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, subject_id) references public.study_subjects(user_id, id) on delete cascade
);

-- 10. notes
create table if not exists public.notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  content text not null default '',
  category text not null default 'Personal',
  pinned boolean not null default false,
  color text not null default 'honey' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 11. journal_entries
create table if not exists public.journal_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  entry_date date not null,
  mood text not null default 'Calm' check (mood in ('Calm', 'Energized', 'Grateful', 'Reflective', 'Tired')),
  title text not null,
  body text not null default '',
  gratitude text,
  highlight text,
  intention text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 12. books
create table if not exists public.books (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  author text not null default 'Unknown Author',
  cover_url text check (cover_url is null or cover_url ~* '^https?://'),
  pages_read integer not null default 0 check (pages_read >= 0),
  total_pages integer not null default 1 check (total_pages > 0),
  status text not null default 'Up Next' check (status in ('Reading', 'Finished', 'Up Next')),
  color text not null default 'lavender' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 13. health_records
create table if not exists public.health_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_date date not null,
  water_cups integer not null default 0 check (water_cups >= 0),
  sleep_hours numeric(4,1) not null default 0 check (sleep_hours >= 0),
  exercise_minutes integer not null default 0 check (exercise_minutes >= 0),
  steps integer not null default 0 check (steps >= 0),
  mindful_minutes integer not null default 0 check (mindful_minutes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, record_date)
);

-- 14. finance_transactions
create table if not exists public.finance_transactions (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  type text not null check (type in ('income', 'expense')),
  category text not null default 'General',
  transaction_date date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 15. travel_plans
create table if not exists public.travel_plans (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  destination text not null,
  dates text not null default '',
  start_date date,
  end_date date,
  budget numeric(12,2) not null default 0 check (budget >= 0),
  status text not null default 'Planning' check (status in ('Planning', 'Booked', 'Dreaming')),
  color text not null default 'sky' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  notes text,
  activities jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- ============================================================================
-- 3. Indexes
-- ============================================================================
create index if not exists idx_tasks_user_due on public.tasks (user_id, due_date);
create index if not exists idx_tasks_user_completed on public.tasks (user_id, completed);
create index if not exists idx_goals_user_target on public.goals (user_id, target_date);
create index if not exists idx_habit_completions_user_date on public.habit_completions (user_id, completed_date desc);
create index if not exists idx_habit_completions_habit on public.habit_completions (user_id, habit_id);
create index if not exists idx_calendar_events_user_date on public.calendar_events (user_id, event_date);
create index if not exists idx_daily_activities_user_date on public.daily_activities (user_id, activity_date);
create index if not exists idx_study_sessions_user_date on public.study_sessions (user_id, session_date desc);
create index if not exists idx_study_sessions_subject on public.study_sessions (user_id, subject_id);
create index if not exists idx_notes_user_pinned on public.notes (user_id, pinned desc, updated_at desc);
create index if not exists idx_journal_entries_user_date on public.journal_entries (user_id, entry_date desc);
create index if not exists idx_books_user_status on public.books (user_id, status);
create index if not exists idx_health_records_user_date on public.health_records (user_id, record_date desc);
create index if not exists idx_finance_transactions_user_date on public.finance_transactions (user_id, transaction_date desc);
create index if not exists idx_travel_plans_user_start on public.travel_plans (user_id, start_date);

-- ============================================================================
-- 4. Automatic updated_at triggers on all 15 tables
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles','tasks','goals','habits','habit_completions',
    'calendar_events','daily_activities','study_subjects','study_sessions',
    'notes','journal_entries','books','health_records','finance_transactions','travel_plans'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I', tbl, tbl);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      tbl, tbl
    );
  end loop;
end $$;

-- ============================================================================
-- 5. Auto-create profile row on user sign-up
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    left(coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1), 'Friend'), 120)
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ============================================================================
-- 6. Strict Grants + FORCE Row Level Security (RLS) + Owner-Only Policies
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles','tasks','goals','habits','habit_completions',
    'calendar_events','daily_activities','study_subjects','study_sessions',
    'notes','journal_entries','books','health_records','finance_transactions','travel_plans'
  ] loop
    execute format('revoke all on table public.%I from public, anon', tbl);
    execute format('grant select, insert, update, delete on table public.%I to authenticated', tbl);

    execute format('alter table public.%I enable row level security', tbl);
    execute format('alter table public.%I force row level security', tbl);

    execute format('drop policy if exists %I on public.%I', tbl || '_select_own', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_insert_own', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_update_own', tbl);
    execute format('drop policy if exists %I on public.%I', tbl || '_delete_own', tbl);

    execute format(
      'create policy %I on public.%I for select to authenticated using (auth.uid() = user_id)',
      tbl || '_select_own', tbl
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (auth.uid() = user_id)',
      tbl || '_insert_own', tbl
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      tbl || '_update_own', tbl
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (auth.uid() = user_id)',
      tbl || '_delete_own', tbl
    );
  end loop;
end $$;
