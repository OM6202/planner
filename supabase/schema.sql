-- MY 2027 – Life Planner: Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Safe to run multiple times (idempotent).
-- Paste this entire file into your Supabase Dashboard -> SQL Editor -> Run.

-- Helper trigger to keep updated_at current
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

-- 1. Profiles & Preferences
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
  updated_at timestamptz not null default now()
);

-- 2. Tasks
create table if not exists public.tasks (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  notes text,
  category text not null default 'Personal',
  priority text not null default 'Medium' check (priority in ('High', 'Medium', 'Low')),
  due_date text not null,
  due_time text,
  completed boolean not null default false,
  completed_at text,
  color text not null default 'lavender' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  created_at text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 3. Goals
create table if not exists public.goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  category text not null default 'Personal',
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  target_date text not null,
  color text not null default 'lavender' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 4. Habits
create table if not exists public.habits (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  category text not null default 'Health',
  target_days_per_week integer not null default 5 check (target_days_per_week >= 1 and target_days_per_week <= 7),
  reminder_time text,
  color text not null default 'mint' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  completed_dates text[] not null default '{}',
  created_at text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 5. Calendar Events
create table if not exists public.events (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  date text not null,
  start_time text not null default '09:00',
  end_time text,
  category text not null default 'Personal',
  location text,
  notes text,
  color text not null default 'sky' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 6. Notes
create table if not exists public.notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  content text not null default '',
  category text not null default 'Personal',
  pinned boolean not null default false,
  color text not null default 'honey' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  updated_at text not null,
  primary key (user_id, id)
);

-- 7. Journals
create table if not exists public.journals (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  date text not null,
  mood text not null default 'Calm' check (mood in ('Calm', 'Energized', 'Grateful', 'Reflective', 'Tired')),
  title text not null,
  body text not null default '',
  gratitude text,
  highlight text,
  intention text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 8. Study Plans (Subjects & Weekly Progress)
create table if not exists public.study_plans (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  subject text not null,
  hours numeric(6,2) not null default 0 check (hours >= 0),
  target_hours numeric(6,2) not null default 5 check (target_hours > 0),
  color text not null default 'mint' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 9. Books (Reading Tracker)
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
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 10. Health Records (Daily logs & history)
create table if not exists public.health_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  date text not null,
  water_cups integer not null default 0 check (water_cups >= 0),
  sleep_hours numeric(4,1) not null default 0 check (sleep_hours >= 0),
  exercise_minutes integer not null default 0 check (exercise_minutes >= 0),
  steps integer not null default 0 check (steps >= 0),
  mindful_minutes integer not null default 0 check (mindful_minutes >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

-- 11. Workouts (supports Health Tracker workout log)
create table if not exists public.workouts (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  date text not null,
  type text not null,
  duration_minutes integer not null default 1 check (duration_minutes > 0),
  intensity text not null default 'Moderate' check (intensity in ('Light', 'Moderate', 'Vigorous')),
  notes text,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 12. Finance Records
create table if not exists public.finance_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  type text not null check (type in ('income', 'expense')),
  category text not null default 'General',
  date text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 13. Travel Trips (with itinerary activities & checklist JSONB)
create table if not exists public.trips (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  destination text not null,
  dates text not null default '',
  start_date text,
  end_date text,
  budget numeric(12,2) not null default 0 check (budget >= 0),
  status text not null default 'Planning' check (status in ('Planning', 'Booked', 'Dreaming')),
  color text not null default 'sky' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  notes text,
  activities jsonb not null default '[]'::jsonb,
  checklist jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 14. Daily Planner Time Blocks
create table if not exists public.time_blocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  time text not null,
  title text not null,
  duration text not null default '45 min',
  done boolean not null default false,
  color text not null default 'sky' check (color in ('lavender', 'sky', 'pink', 'mint', 'honey')),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Indexes for fast per-user queries
create index if not exists idx_tasks_user_due on public.tasks (user_id, due_date);
create index if not exists idx_events_user_date on public.events (user_id, date);
create index if not exists idx_journals_user_date on public.journals (user_id, date desc);
create index if not exists idx_finance_user_date on public.finance_records (user_id, date desc);
create index if not exists idx_workouts_user_date on public.workouts (user_id, date desc);
create index if not exists idx_health_user_date on public.health_records (user_id, date desc);

-- updated_at triggers (skip notes because updated_at stores YYYY-MM-DD text)
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles','tasks','goals','habits','events','journals',
    'study_plans','books','health_records','workouts','finance_records','trips','time_blocks'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I', tbl, tbl);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      tbl, tbl
    );
  end loop;
end $$;

-- Automatically create a profile row when a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1), 'Friend')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Prevent direct RPC execution of trigger helper functions
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Enable Row Level Security (RLS), lock down anon/public grants, & enforce strict owner-only policies on EVERY table
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles','tasks','goals','habits','events','notes','journals',
    'study_plans','books','health_records','workouts','finance_records','trips','time_blocks'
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
