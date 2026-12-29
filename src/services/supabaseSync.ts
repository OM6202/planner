import type {
  BookItem,
  CalendarEvent,
  FinanceBudget,
  FinanceEntry,
  GardenProgress,
  GoalItem,
  HabitItem,
  HealthDayRecord,
  JournalEntry,
  NoteItem,
  NotificationSettings,
  PastelColor,
  PlannerState,
  Priority,
  StudySession,
  TaskItem,
  TimeBlock,
  TravelExpense,
  TripActivity,
  TripChecklistCategory,
  TripChecklistItem,
  TripItem,
  WorkoutItem,
} from '../types/planner';
import { supabase } from '../lib/supabase';
import { sanitizeGardenProgress } from '../utils/gardenUtils';
import { sanitizeNotificationSettings } from '../utils/reminderUtils';
import { roundCurrency, sortTripsByStartDate, TRIP_CHECKLIST_CATEGORIES } from '../utils/travelUtils';

/**
 * Exact 15 tables created by supabase/migrations/2027_life_planner_full_schema.sql
 */
export const REQUIRED_TABLES = [
  'profiles',
  'tasks',
  'goals',
  'habits',
  'habit_completions',
  'calendar_events',
  'daily_activities',
  'study_subjects',
  'study_sessions',
  'notes',
  'journal_entries',
  'books',
  'health_records',
  'finance_transactions',
  'travel_plans',
] as const;

export interface SchemaStatus {
  ready: boolean;
  missingTables: string[];
  error?: string;
}

export interface MigrationSummary {
  totalRecords: number;
  counts: Record<string, number>;
}

export interface StudySessionRecord {
  id: string;
  subjectId: string;
  sessionDate: string;
  durationMinutes: number;
  sessionType: 'Focus' | 'Study Log';
  notes: string;
  createdAt: string;
  completed: boolean;
}

// Tracks recent Pomodoro-triggered hour increments so syncDiffToCloud does not
// emit a second duplicate `ss_...` row alongside the deterministic `pomo_...` row.
const pendingPomodoroHourSuppressions = new Map<
  string,
  Array<{ delta: number; expiresAt: number }>
>();

export function markPomodoroStudyHourDelta(subjectId: string, deltaHours: number): void {
  if (!subjectId || !(deltaHours > 0)) return;
  const now = Date.now();
  const list = (pendingPomodoroHourSuppressions.get(subjectId) ?? []).filter(
    (entry) => entry.expiresAt > now
  );
  list.push({ delta: deltaHours, expiresAt: now + 30_000 });
  pendingPomodoroHourSuppressions.set(subjectId, list);
}

function consumePomodoroStudyHourDelta(subjectId: string, deltaHours: number): boolean {
  const now = Date.now();
  const list = (pendingPomodoroHourSuppressions.get(subjectId) ?? []).filter(
    (entry) => entry.expiresAt > now
  );
  if (list.length === 0) {
    pendingPomodoroHourSuppressions.delete(subjectId);
    return false;
  }
  const idx = list.findIndex((entry) => Math.abs(entry.delta - deltaHours) <= 0.15);
  if (idx === -1) {
    pendingPomodoroHourSuppressions.set(subjectId, list);
    return false;
  }
  list.splice(idx, 1);
  if (list.length === 0) {
    pendingPomodoroHourSuppressions.delete(subjectId);
  } else {
    pendingPomodoroHourSuppressions.set(subjectId, list);
  }
  return true;
}

function classifyStudySessionType(id: string, notes: string): 'Focus' | 'Study Log' {
  if (id.startsWith('pomo_') || /\[pomodoro focus\]/i.test(notes)) {
    return 'Focus';
  }
  return 'Study Log';
}

const VALID_COLORS: PastelColor[] = ['lavender', 'sky', 'pink', 'mint', 'honey'];
const VALID_PRIORITIES: Priority[] = ['High', 'Medium', 'Low'];
const VALID_BOOK_STATUS: BookItem['status'][] = ['Reading', 'Finished', 'Up Next'];
const VALID_MOODS: JournalEntry['mood'][] = ['Calm', 'Energized', 'Grateful', 'Reflective', 'Tired'];
const VALID_TRIP_STATUS: TripItem['status'][] = ['Planning', 'Booked', 'Dreaming'];
const VALID_WORKOUT_INTENSITIES: WorkoutItem['intensity'][] = ['Light', 'Moderate', 'Vigorous'];

function asWorkoutIntensity(value: unknown): WorkoutItem['intensity'] {
  return VALID_WORKOUT_INTENSITIES.includes(value as WorkoutItem['intensity'])
    ? (value as WorkoutItem['intensity'])
    : 'Moderate';
}

function mapWorkoutRow(r: Record<string, unknown>, fallbackDate: string): WorkoutItem | null {
  const id = String(r.id || '').trim();
  if (!id) return null;
  const type = String(r.type || 'Workout').trim() || 'Workout';
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : type;
  const durationMinutes = Math.max(1, Math.round(Number(r.duration_minutes) || 1));
  return {
    id,
    date: toIsoDate(r.workout_date, fallbackDate),
    name,
    type,
    durationMinutes,
    intensity: asWorkoutIntensity(r.intensity),
    notes: typeof r.notes === 'string' && r.notes.trim() ? r.notes.trim() : undefined,
  };
}

function workoutToDbRow(userId: string, w: WorkoutItem, fallbackDate: string) {
  const type = (w.type || 'Workout').trim().slice(0, 120) || 'Workout';
  const name = (w.name && w.name.trim() ? w.name.trim() : type).slice(0, 160);
  return {
    user_id: userId,
    id: w.id,
    workout_date: toIsoDate(w.date, fallbackDate),
    name,
    type,
    duration_minutes: Math.max(1, Math.round(w.durationMinutes)),
    intensity: asWorkoutIntensity(w.intensity),
    notes: w.notes && w.notes.trim() ? w.notes.trim().slice(0, 1000) : null,
  };
}

function asColor(value: unknown, fallback: PastelColor = 'lavender'): PastelColor {
  return VALID_COLORS.includes(value as PastelColor) ? (value as PastelColor) : fallback;
}

function toIsoDate(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  return fallback;
}

function toNullableIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function toTimestamptz(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T00:00:00.000Z`;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function habitCompletionId(habitId: string, isoDate: string): string {
  return `hc_${habitId}__${isoDate}`;
}

function sanitizeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function sanitizeActivities(raw: unknown): TripActivity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .filter((item) => typeof item.id === 'string' && typeof item.title === 'string')
    .map((item) => ({
      id: String(item.id),
      day: Math.max(1, Number(item.day) || 1),
      time: typeof item.time === 'string' ? item.time : '09:00',
      title: String(item.title),
      location: typeof item.location === 'string' ? item.location : undefined,
      notes: typeof item.notes === 'string' ? item.notes : undefined,
      done: Boolean(item.done),
    }));
}

function sanitizeChecklist(raw: unknown): TripChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .filter((item) => typeof item.id === 'string' && typeof item.text === 'string')
    .map((item) => {
      const rawCat = typeof item.category === 'string' ? item.category.trim() : '';
      const category: TripChecklistCategory = TRIP_CHECKLIST_CATEGORIES.includes(
        rawCat as TripChecklistCategory
      )
        ? (rawCat as TripChecklistCategory)
        : 'Other';
      const rawQty = Number(item.quantity);
      const quantity = Number.isFinite(rawQty) && rawQty >= 1 ? Math.round(rawQty) : 1;
      const itemType: 'packing' | 'task' = item.itemType === 'task' ? 'task' : 'packing';
      return {
        id: String(item.id),
        text: String(item.text),
        done: Boolean(item.done),
        category,
        quantity,
        itemType,
      };
    });
}

function mapTravelExpenseRow(
  r: Record<string, unknown>,
  fallbackDate: string
): TravelExpense | null {
  const id = String(r.id || '').trim();
  const tripId = String(r.trip_id || '').trim();
  const title = String(r.title || '').trim();
  if (!id || !tripId || !title) return null;
  const amount = Math.max(0, roundCurrency(Number(r.amount) || 0));
  const category = String(r.category || 'Other').trim() || 'Other';
  return {
    id,
    tripId,
    title,
    amount,
    category,
    date: toIsoDate(r.expense_date, fallbackDate),
    notes: typeof r.notes === 'string' && r.notes.trim() ? r.notes.trim() : undefined,
    isPaid: r.is_paid === undefined ? true : Boolean(r.is_paid),
  };
}

function travelExpenseToDbRow(userId: string, exp: TravelExpense, fallbackDate: string) {
  return {
    user_id: userId,
    id: exp.id,
    trip_id: exp.tripId,
    title: (exp.title || 'Expense').trim().slice(0, 200) || 'Expense',
    amount: Math.max(0, roundCurrency(Number(exp.amount) || 0)),
    category: (exp.category || 'Other').trim().slice(0, 100) || 'Other',
    expense_date: toIsoDate(exp.date, fallbackDate),
    notes: exp.notes && exp.notes.trim() ? exp.notes.trim().slice(0, 1000) : null,
    is_paid: Boolean(exp.isPaid),
  };
}

async function requireAuthenticatedUserId(expectedUserId?: string): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  if (expectedUserId && data.user.id !== expectedUserId) {
    throw new Error('Authenticated account mismatch. Please refresh and try again.');
  }
  return data.user.id;
}

export function isMissingTableError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    Boolean(error.message && /schema cache|does not exist/i.test(error.message))
  );
}

export function countLocalRecords(state: PlannerState): number {
  return (
    state.tasks.length +
    state.goals.length +
    state.habits.length +
    state.events.length +
    state.notes.length +
    state.journalEntries.length +
    state.studySubjects.length +
    state.books.length +
    state.healthHistory.length +
    state.workouts.length +
    state.financeEntries.length +
    state.trips.length +
    state.travelExpenses.length +
    state.timeBlocks.length
  );
}

/**
 * Counts how many records in `localState` do not already exist in `cloudState` (by id/date).
 * Used to offer safe additive migration without overwriting cloud records.
 */
export function countUnmigratedLocalRecords(
  localState: PlannerState,
  cloudState: Partial<PlannerState>
): number {
  const diffById = <T extends { id: string }>(local: T[], cloud?: T[]) => {
    const existing = new Set((cloud ?? []).map((item) => item.id));
    return local.filter((item) => !existing.has(item.id)).length;
  };
  const existingDates = new Set((cloudState.healthHistory ?? []).map((r) => r.date));
  const missingHealth = localState.healthHistory.filter((r) => !existingDates.has(r.date)).length;

  // Count habit completion dates missing from cloud for habits that already exist in cloud
  let missingCompletions = 0;
  const cloudHabitMap = new Map((cloudState.habits ?? []).map((h) => [h.id, new Set(h.completedDates)]));
  for (const h of localState.habits) {
    const cloudDates = cloudHabitMap.get(h.id);
    if (!cloudDates) {
      missingCompletions += h.completedDates.length;
    } else {
      missingCompletions += h.completedDates.filter((d) => !cloudDates.has(d)).length;
    }
  }

  return (
    diffById(localState.tasks, cloudState.tasks) +
    diffById(localState.goals, cloudState.goals) +
    diffById(localState.habits, cloudState.habits) +
    missingCompletions +
    diffById(localState.events, cloudState.events) +
    diffById(localState.notes, cloudState.notes) +
    diffById(localState.journalEntries, cloudState.journalEntries) +
    diffById(localState.studySubjects, cloudState.studySubjects) +
    diffById(localState.books, cloudState.books) +
    missingHealth +
    diffById(localState.workouts, cloudState.workouts) +
    diffById(localState.financeEntries, cloudState.financeEntries) +
    diffById(localState.trips, cloudState.trips) +
    diffById(localState.travelExpenses, cloudState.travelExpenses) +
    diffById(localState.timeBlocks, cloudState.timeBlocks)
  );
}

export async function checkSchemaStatus(): Promise<SchemaStatus> {
  if (!supabase) {
    return {
      ready: false,
      missingTables: [...REQUIRED_TABLES],
      error: 'Supabase is not configured.',
    };
  }

  let userId: string;
  try {
    userId = await requireAuthenticatedUserId();
  } catch (err) {
    return {
      ready: false,
      missingTables: [],
      error: err instanceof Error ? err.message : 'Please sign in to verify tables.',
    };
  }

  const missing: string[] = [];
  for (const table of REQUIRED_TABLES) {
    const col =
      table === 'profiles'
        ? 'user_id'
        : table === 'health_records'
          ? 'record_date'
          : 'id';
    const { error } = await supabase.from(table).select(col).eq('user_id', userId).limit(1);
    if (error) {
      if (isMissingTableError(error)) {
        missing.push(table);
      } else {
        return { ready: false, missingTables: missing, error: `${table}: ${error.message}` };
      }
    }
  }

  return { ready: missing.length === 0, missingTables: missing };
}

/**
 * Fetches daily_activities strictly for a single calendar date (YYYY-MM-DD)
 * under the currently authenticated user's session (enforced by RLS).
 */
export async function fetchDailyActivitiesForDate(
  expectedUserId: string,
  activityDate: string
): Promise<TimeBlock[]> {
  if (!supabase) return [];
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const targetDate = toIsoDate(activityDate, activityDate);

  const { data, error } = await supabase
    .from('daily_activities')
    .select('*')
    .eq('user_id', userId)
    .eq('activity_date', targetDate)
    .order('start_time', { ascending: true });

  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`daily_activities: ${error.message}`);
  }

  const deduped = new Map<string, TimeBlock>();
  for (const r of data ?? []) {
    const id = String(r.id);
    if (!id) continue;
    deduped.set(id, {
      id,
      date: toIsoDate(r.activity_date, targetDate),
      time: String(r.start_time || '09:00'),
      title: String(r.title),
      duration: String(r.duration || '45 min'),
      done: Boolean(r.done),
      color: asColor(r.color, 'sky'),
    });
  }

  return Array.from(deduped.values()).sort(
    (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.time.localeCompare(b.time)
  );
}

/**
 * Fetches study_sessions history strictly for the currently authenticated user (enforced by RLS).
 * Filters out any break markers defensively so breaks never count as study hours.
 */
function mapStudySessionRow(r: Record<string, unknown>): StudySessionRecord | null {
  const id = String(r.id || '').trim();
  const subjectId = String(r.subject_id || '').trim();
  const durationMinutes = Math.max(0, Math.round(Number(r.duration_minutes) || 0));
  const notes = typeof r.notes === 'string' ? r.notes : '';
  if (!id || !subjectId || durationMinutes <= 0) return null;
  // Never treat break sessions as completed study sessions
  if (/\[(short|long)?\s*break\]/i.test(notes)) return null;

  return {
    id,
    subjectId,
    sessionDate: toIsoDate(r.session_date, ''),
    durationMinutes,
    sessionType: classifyStudySessionType(id, notes),
    notes,
    createdAt: typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
    completed: true,
  };
}

function sortStudySessionsDesc(sessions: Iterable<StudySessionRecord>): StudySessionRecord[] {
  return Array.from(sessions).sort(
    (a, b) =>
      b.sessionDate.localeCompare(a.sessionDate) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id)
  );
}

export async function fetchStudySessionHistory(
  expectedUserId: string,
  limit = 300
): Promise<StudySessionRecord[]> {
  if (!supabase) return [];
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const safeLimit = Math.min(500, Math.max(20, Math.round(limit)));
  const { data, error } = await supabase
    .from('study_sessions')
    .select('id, subject_id, session_date, duration_minutes, notes, created_at')
    .eq('user_id', userId)
    .order('session_date', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(safeLimit);

  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`study_sessions: ${error.message}`);
  }

  const deduped = new Map<string, StudySessionRecord>();
  for (const r of data ?? []) {
    const mapped = mapStudySessionRow(r as Record<string, unknown>);
    if (mapped) deduped.set(mapped.id, mapped);
  }

  return sortStudySessionsDesc(deduped.values());
}

export interface FetchAllStudySessionsOptions {
  startDate?: string | null;
  endDate?: string | null;
  pageSize?: number;
  maxPages?: number;
}

/**
 * Fetches paginated study_sessions history strictly for the authenticated user (RLS-enforced).
 * Uses 500-row pages so typical accounts execute only 1 request while heavy accounts retrieve
 * complete Year-to-Date / All-Time history without silent truncation or duplicate rows.
 */
export async function fetchAllStudySessionHistory(
  expectedUserId: string,
  options: FetchAllStudySessionsOptions = {}
): Promise<StudySessionRecord[]> {
  if (!supabase) return [];
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const pageSize = Math.min(1000, Math.max(50, Math.round(options.pageSize ?? 500)));
  const maxPages = Math.min(100, Math.max(1, Math.round(options.maxPages ?? 40)));
  const startDate =
    typeof options.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(options.startDate.trim())
      ? options.startDate.trim()
      : null;
  const endDate =
    typeof options.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(options.endDate.trim())
      ? options.endDate.trim()
      : null;

  const deduped = new Map<string, StudySessionRecord>();

  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;

    let query = supabase
      .from('study_sessions')
      .select('id, subject_id, session_date, duration_minutes, notes, created_at')
      .eq('user_id', userId);

    if (startDate) query = query.gte('session_date', startDate);
    if (endDate) query = query.lte('session_date', endDate);

    const { data, error } = await query
      .order('session_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);

    if (error) {
      if (isMissingTableError(error)) return [];
      throw new Error(`study_sessions: ${error.message}`);
    }

    const rows = data ?? [];
    for (const r of rows) {
      const mapped = mapStudySessionRow(r as Record<string, unknown>);
      if (mapped && !deduped.has(mapped.id)) {
        deduped.set(mapped.id, mapped);
      }
    }

    if (rows.length < pageSize) {
      break;
    }
  }

  return sortStudySessionsDesc(deduped.values());
}

/**
 * Records a completed Pomodoro focus session into public.study_sessions with a deterministic ID
 * derived from phaseId so retries/refreshes can never insert duplicate rows.
 */
export async function recordPomodoroFocusSession(
  expectedUserId: string,
  params: {
    phaseId: string;
    subjectId: string;
    subjectName: string;
    sessionDate: string;
    durationMinutes: number;
  }
): Promise<StudySessionRecord> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const safePhaseId = params.phaseId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safePhaseId) {
    throw new Error('Invalid Pomodoro session identifier.');
  }
  const safeDuration = Math.max(1, Math.min(240, Math.round(params.durationMinutes)));
  const safeDate = toIsoDate(params.sessionDate, '');
  if (!safeDate) {
    throw new Error('Invalid session date.');
  }
  const id = `pomo_${safePhaseId}`;
  const notes = `[Pomodoro Focus] Completed ${safeDuration} min · ${params.subjectName.slice(0, 120)}`;

  const { error } = await supabase
    .from('study_sessions')
    .upsert(
      {
        user_id: userId,
        id,
        subject_id: params.subjectId,
        session_date: safeDate,
        duration_minutes: safeDuration,
        notes,
      },
      { onConflict: 'user_id,id', ignoreDuplicates: true }
    );

  if (error) {
    throw new Error(`study_sessions: ${error.message}`);
  }

  return {
    id,
    subjectId: params.subjectId,
    sessionDate: safeDate,
    durationMinutes: safeDuration,
    sessionType: 'Focus',
    notes,
    createdAt: new Date().toISOString(),
    completed: true,
  };
}

/**
 * Fetches health_records and workouts strictly for the currently authenticated user (enforced by RLS).
 */
export async function fetchUserHealthAndWorkouts(
  expectedUserId: string,
  todayISO: string
): Promise<{
  healthHistory: HealthDayRecord[];
  workouts: WorkoutItem[];
  workoutsTableAvailable: boolean;
}> {
  if (!supabase) {
    return { healthHistory: [], workouts: [], workoutsTableAvailable: false };
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const [healthRes, workoutsRes] = await Promise.all([
    supabase
      .from('health_records')
      .select('*')
      .eq('user_id', userId)
      .order('record_date', { ascending: true }),
    supabase
      .from('workouts')
      .select('*')
      .eq('user_id', userId)
      .order('workout_date', { ascending: false }),
  ]);

  if (healthRes.error && !isMissingTableError(healthRes.error)) {
    throw new Error(`health_records: ${healthRes.error.message}`);
  }

  const workoutsMissing = Boolean(workoutsRes.error && isMissingTableError(workoutsRes.error));
  if (workoutsRes.error && !workoutsMissing) {
    throw new Error(`workouts: ${workoutsRes.error.message}`);
  }

  const healthMap = new Map<string, HealthDayRecord>();
  for (const r of healthRes.data ?? []) {
    const date = toIsoDate(r.record_date, todayISO);
    healthMap.set(date, {
      date,
      waterCups: Math.max(0, Number(r.water_cups) || 0),
      sleepHours: Math.max(0, Number(r.sleep_hours) || 0),
      exerciseMinutes: Math.max(0, Number(r.exercise_minutes) || 0),
      steps: Math.max(0, Number(r.steps) || 0),
      mindfulMinutes: Math.max(0, Number(r.mindful_minutes) || 0),
    });
  }

  const workoutMap = new Map<string, WorkoutItem>();
  for (const r of workoutsRes.data ?? []) {
    const mapped = mapWorkoutRow(r as Record<string, unknown>, todayISO);
    if (mapped) workoutMap.set(mapped.id, mapped);
  }

  return {
    healthHistory: Array.from(healthMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    workouts: Array.from(workoutMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
    workoutsTableAvailable: !workoutsMissing,
  };
}

/**
 * Upserts a single workout record for the authenticated user using composite key (user_id, id).
 */
export async function upsertUserWorkout(
  expectedUserId: string,
  workout: WorkoutItem,
  fallbackDate: string
): Promise<WorkoutItem> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const row = workoutToDbRow(userId, workout, fallbackDate);

  const { error } = await supabase
    .from('workouts')
    .upsert(row, { onConflict: 'user_id,id' });

  if (error) {
    throw new Error(`workouts: ${error.message}`);
  }
  return {
    id: row.id,
    date: row.workout_date,
    name: row.name,
    type: row.type,
    durationMinutes: row.duration_minutes,
    intensity: row.intensity,
    notes: row.notes ?? undefined,
  };
}

/**
 * Deletes a single workout record owned by the authenticated user.
 */
export async function deleteUserWorkout(
  expectedUserId: string,
  workoutId: string
): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const { error } = await supabase
    .from('workouts')
    .delete()
    .eq('user_id', userId)
    .eq('id', workoutId);

  if (error) {
    throw new Error(`workouts: ${error.message}`);
  }
}

function toBudgetMonthStart(raw: string): string {
  const match = (raw || '').trim().match(/^(\d{4})-(\d{2})/);
  if (!match) {
    throw new Error('Invalid budget month. Expected YYYY-MM or YYYY-MM-01.');
  }
  return `${match[1]}-${match[2]}-01`;
}

function mapFinanceBudgetRow(r: Record<string, unknown>): FinanceBudget | null {
  const id = String(r.id || '').trim();
  const rawMonth = typeof r.budget_month === 'string' ? r.budget_month.trim() : '';
  const match = rawMonth.match(/^(\d{4})-(\d{2})/);
  if (!id || !match) return null;
  const rawCategory = typeof r.category === 'string' ? r.category.trim() : '';
  return {
    id,
    budgetMonth: `${match[1]}-${match[2]}-01`,
    category: rawCategory ? rawCategory : null,
    amount: Math.max(0, Math.round((Number(r.amount) || 0) * 100) / 100),
  };
}

/**
 * Fetches finance_budgets strictly for the authenticated user (enforced by RLS).
 */
export async function fetchUserFinanceBudgets(
  expectedUserId: string
): Promise<FinanceBudget[]> {
  if (!supabase) return [];
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const { data, error } = await supabase
    .from('finance_budgets')
    .select('id, budget_month, category, amount')
    .eq('user_id', userId)
    .order('budget_month', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`finance_budgets: ${error.message}`);
  }

  const deduped = new Map<string, FinanceBudget>();
  for (const r of data ?? []) {
    const mapped = mapFinanceBudgetRow(r as Record<string, unknown>);
    if (mapped) deduped.set(mapped.id, mapped);
  }
  return Array.from(deduped.values()).sort(
    (a, b) =>
      b.budgetMonth.localeCompare(a.budgetMonth) ||
      (a.category ?? '').localeCompare(b.category ?? '')
  );
}

/**
 * Upserts a monthly overall (category = null) or category-specific budget into public.finance_budgets.
 * Uses composite primary key (user_id, id) and normalizes budget_month to the first day of the month.
 */
export async function upsertUserFinanceBudget(
  expectedUserId: string,
  budget: FinanceBudget
): Promise<FinanceBudget> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const budgetMonth = toBudgetMonthStart(budget.budgetMonth);
  const cleanCategory =
    typeof budget.category === 'string' && budget.category.trim()
      ? budget.category.trim().slice(0, 100)
      : null;
  const safeAmount = Math.max(0, Math.round((Number(budget.amount) || 0) * 100) / 100);

  const { error } = await supabase.from('finance_budgets').upsert(
    {
      user_id: userId,
      id: budget.id,
      budget_month: budgetMonth,
      category: cleanCategory,
      amount: safeAmount,
    },
    { onConflict: 'user_id,id' }
  );

  if (error) {
    if (error.code === '23505') {
      throw new Error(
        cleanCategory
          ? `A budget for "${cleanCategory}" already exists for this month. Edit the existing budget instead.`
          : 'An overall monthly budget already exists for this month. Edit the existing budget instead.'
      );
    }
    throw new Error(`finance_budgets: ${error.message}`);
  }

  return {
    id: budget.id,
    budgetMonth,
    category: cleanCategory,
    amount: safeAmount,
  };
}

/**
 * Deletes a single budget row owned by the authenticated user.
 */
export async function deleteUserFinanceBudget(
  expectedUserId: string,
  budgetId: string
): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const { error } = await supabase
    .from('finance_budgets')
    .delete()
    .eq('user_id', userId)
    .eq('id', budgetId);

  if (error) {
    throw new Error(`finance_budgets: ${error.message}`);
  }
}

/**
 * Fetches finance_transactions strictly for the authenticated user (enforced by RLS).
 */
export async function fetchUserFinanceTransactions(
  expectedUserId: string,
  todayISO: string
): Promise<FinanceEntry[]> {
  if (!supabase) return [];
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const { data, error } = await supabase
    .from('finance_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('transaction_date', { ascending: false });

  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`finance_transactions: ${error.message}`);
  }

  const deduped = new Map<string, FinanceEntry>();
  for (const r of data ?? []) {
    const id = String(r.id || '').trim();
    if (!id) continue;
    deduped.set(id, {
      id,
      title: String(r.title),
      amount: Math.max(0, Number(r.amount) || 0),
      type: (r.type === 'income' ? 'income' : 'expense') as 'income' | 'expense',
      category: String(r.category || 'General'),
      date: toIsoDate(r.transaction_date, todayISO),
      notes: typeof r.notes === 'string' && r.notes.trim() ? r.notes.trim() : undefined,
    });
  }
  return Array.from(deduped.values()).sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Fetches travel_plans (ordered by start_date) and travel_expenses strictly for the authenticated user.
 */
export async function fetchUserTravelAndExpenses(
  expectedUserId: string,
  todayISO: string
): Promise<{
  trips: TripItem[];
  travelExpenses: TravelExpense[];
  travelExpensesTableAvailable: boolean;
}> {
  if (!supabase) {
    return { trips: [], travelExpenses: [], travelExpensesTableAvailable: false };
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const [tripsRes, expensesRes] = await Promise.all([
    supabase
      .from('travel_plans')
      .select('*')
      .eq('user_id', userId)
      .order('start_date', { ascending: true, nullsFirst: false }),
    supabase
      .from('travel_expenses')
      .select('*')
      .eq('user_id', userId)
      .order('expense_date', { ascending: false }),
  ]);

  if (tripsRes.error && !isMissingTableError(tripsRes.error)) {
    throw new Error(`travel_plans: ${tripsRes.error.message}`);
  }

  const expensesMissing = Boolean(expensesRes.error && isMissingTableError(expensesRes.error));
  if (expensesRes.error && !expensesMissing) {
    throw new Error(`travel_expenses: ${expensesRes.error.message}`);
  }

  const trips: TripItem[] = sortTripsByStartDate(
    (tripsRes.data ?? []).map((r) => ({
      id: String(r.id),
      destination: String(r.destination),
      dates: String(r.dates ?? ''),
      startDate: r.start_date ? toIsoDate(r.start_date, '') || undefined : undefined,
      endDate: r.end_date ? toIsoDate(r.end_date, '') || undefined : undefined,
      budget: Math.max(0, roundCurrency(Number(r.budget) || 0)),
      status: VALID_TRIP_STATUS.includes(r.status as TripItem['status'])
        ? (r.status as TripItem['status'])
        : 'Planning',
      color: asColor(r.color, 'sky'),
      notes: r.notes ? String(r.notes) : undefined,
      activities: sanitizeActivities(r.activities),
      checklist: sanitizeChecklist(r.checklist),
    }))
  );

  const expenseMap = new Map<string, TravelExpense>();
  if (!expensesMissing) {
    for (const r of expensesRes.data ?? []) {
      const mapped = mapTravelExpenseRow(r as Record<string, unknown>, todayISO);
      if (mapped) expenseMap.set(mapped.id, mapped);
    }
  }

  return {
    trips,
    travelExpenses: Array.from(expenseMap.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    ),
    travelExpensesTableAvailable: !expensesMissing,
  };
}

export async function fetchCloudPlannerState(
  expectedUserId: string,
  todayISO: string,
  selectedActivityDate?: string
): Promise<{
  state: Partial<PlannerState>;
  dailyActivitiesForDate: TimeBlock[];
  hasCloudData: boolean;
  schemaMissing: boolean;
}> {
  if (!supabase) {
    return { state: {}, dailyActivitiesForDate: [], hasCloudData: false, schemaMissing: false };
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const [
    profileRes,
    tasksRes,
    goalsRes,
    habitsRes,
    habitCompletionsRes,
    eventsRes,
    activitiesRes,
    studySubjectsRes,
    studySessionsRes,
    notesRes,
    journalsRes,
    booksRes,
    healthRes,
    workoutsRes,
    financeRes,
    travelRes,
    travelExpensesRes,
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('tasks').select('*').eq('user_id', userId),
    supabase.from('goals').select('*').eq('user_id', userId),
    supabase.from('habits').select('*').eq('user_id', userId),
    supabase.from('habit_completions').select('*').eq('user_id', userId),
    supabase.from('calendar_events').select('*').eq('user_id', userId),
    supabase.from('daily_activities').select('*').eq('user_id', userId),
    supabase.from('study_subjects').select('*').eq('user_id', userId),
    supabase.from('study_sessions').select('*').eq('user_id', userId),
    supabase.from('notes').select('*').eq('user_id', userId),
    supabase.from('journal_entries').select('*').eq('user_id', userId),
    supabase.from('books').select('*').eq('user_id', userId),
    supabase.from('health_records').select('*').eq('user_id', userId),
    supabase.from('workouts').select('*').eq('user_id', userId),
    supabase.from('finance_transactions').select('*').eq('user_id', userId),
    supabase
      .from('travel_plans')
      .select('*')
      .eq('user_id', userId)
      .order('start_date', { ascending: true, nullsFirst: false }),
    supabase
      .from('travel_expenses')
      .select('*')
      .eq('user_id', userId)
      .order('expense_date', { ascending: false }),
  ]);

  const allErrors = [
    profileRes.error,
    tasksRes.error,
    goalsRes.error,
    habitsRes.error,
    habitCompletionsRes.error,
    eventsRes.error,
    activitiesRes.error,
    studySubjectsRes.error,
    studySessionsRes.error,
    notesRes.error,
    journalsRes.error,
    booksRes.error,
    healthRes.error,
    financeRes.error,
    travelRes.error,
  ].filter(Boolean);

  if (allErrors.some((e) => isMissingTableError(e))) {
    return { state: {}, dailyActivitiesForDate: [], hasCloudData: false, schemaMissing: true };
  }

  if (allErrors.length > 0) {
    throw new Error(allErrors[0]!.message);
  }

  const tasks: TaskItem[] = (tasksRes.data ?? []).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    notes: r.notes ? String(r.notes) : undefined,
    category: String(r.category || 'Personal'),
    priority: VALID_PRIORITIES.includes(r.priority as Priority)
      ? (r.priority as Priority)
      : 'Medium',
    dueDate: toIsoDate(r.due_date, todayISO),
    dueTime: r.due_time ? String(r.due_time) : undefined,
    completed: Boolean(r.completed),
    completedAt: r.completed_at ? toIsoDate(r.completed_at, todayISO) : undefined,
    color: asColor(r.color, 'lavender'),
    createdAt: toIsoDate(r.created_at, todayISO),
  }));

  const goals: GoalItem[] = (goalsRes.data ?? []).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    category: String(r.category || 'Personal'),
    progress: Math.min(100, Math.max(0, Number(r.progress) || 0)),
    targetDate: toIsoDate(r.target_date, '2027-12-31'),
    color: asColor(r.color, 'lavender'),
  }));

  // Group normalized habit_completions rows by habit_id
  const completionsByHabit = new Map<string, Set<string>>();
  for (const row of habitCompletionsRes.data ?? []) {
    const hId = String(row.habit_id);
    const dateStr = toIsoDate(row.completed_date, '');
    if (!dateStr) continue;
    let set = completionsByHabit.get(hId);
    if (!set) {
      set = new Set<string>();
      completionsByHabit.set(hId, set);
    }
    set.add(dateStr);
  }

  const habits: HabitItem[] = (habitsRes.data ?? []).map((r) => {
    const id = String(r.id);
    const dates = Array.from(completionsByHabit.get(id) ?? []).sort();
    return {
      id,
      title: String(r.title),
      category: String(r.category || 'Health'),
      targetDaysPerWeek: Math.min(7, Math.max(1, Number(r.target_days_per_week) || 5)),
      reminderTime: r.reminder_time ? String(r.reminder_time) : undefined,
      color: asColor(r.color, 'mint'),
      completedDates: dates,
      createdAt: toIsoDate(r.created_at, todayISO),
    };
  });

  const events: CalendarEvent[] = (eventsRes.data ?? []).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    date: toIsoDate(r.event_date, todayISO),
    startTime: String(r.start_time || '09:00'),
    endTime: r.end_time ? String(r.end_time) : undefined,
    category: String(r.category || 'Personal'),
    location: r.location ? String(r.location) : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    color: asColor(r.color, 'sky'),
  }));

  const activityMap = new Map<string, TimeBlock>();
  for (const r of activitiesRes.data ?? []) {
    const id = String(r.id);
    if (!id) continue;
    activityMap.set(id, {
      id,
      date: toIsoDate(r.activity_date, todayISO),
      time: String(r.start_time || '09:00'),
      title: String(r.title),
      duration: String(r.duration || '45 min'),
      done: Boolean(r.done),
      color: asColor(r.color, 'sky'),
    });
  }

  const timeBlocks: PlannerState['timeBlocks'] = Array.from(activityMap.values()).sort(
    (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.time.localeCompare(b.time)
  );

  const filterActivityDate = selectedActivityDate
    ? toIsoDate(selectedActivityDate, todayISO)
    : todayISO;
  const dailyActivitiesForDate = timeBlocks.filter(
    (tb) => (tb.date ?? todayISO) === filterActivityDate
  );

  // Combine study_subjects with logged study_sessions minutes if subject hours are 0
  const sessionMinutesBySubject = new Map<string, number>();
  for (const s of studySessionsRes.data ?? []) {
    const sId = String(s.subject_id);
    sessionMinutesBySubject.set(
      sId,
      (sessionMinutesBySubject.get(sId) ?? 0) + Math.max(0, Number(s.duration_minutes) || 0)
    );
  }

  const studySubjects: StudySession[] = (studySubjectsRes.data ?? []).map((r) => {
    const id = String(r.id);
    const storedHours = Math.max(0, Number(r.hours) || 0);
    const sessionHours = Math.round(((sessionMinutesBySubject.get(id) ?? 0) / 60) * 10) / 10;
    return {
      id,
      subject: String(r.subject),
      hours: storedHours > 0 ? storedHours : sessionHours,
      targetHours: Math.max(1, Number(r.target_hours) || 5),
      color: asColor(r.color, 'mint'),
    };
  });

  const notes: NoteItem[] = (notesRes.data ?? []).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    content: String(r.content ?? ''),
    category: String(r.category || 'Personal'),
    pinned: Boolean(r.pinned),
    updatedAt: toIsoDate(r.updated_at, todayISO),
    color: asColor(r.color, 'honey'),
  }));

  const journalEntries: JournalEntry[] = (journalsRes.data ?? [])
    .map((r) => ({
      id: String(r.id),
      date: toIsoDate(r.entry_date, todayISO),
      mood: VALID_MOODS.includes(r.mood as JournalEntry['mood'])
        ? (r.mood as JournalEntry['mood'])
        : 'Calm',
      title: String(r.title),
      body: String(r.body ?? ''),
      gratitude: r.gratitude ? String(r.gratitude) : undefined,
      highlight: r.highlight ? String(r.highlight) : undefined,
      intention: r.intention ? String(r.intention) : undefined,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const books: BookItem[] = (booksRes.data ?? []).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    author: String(r.author || 'Unknown Author'),
    coverUrl: sanitizeHttpUrl(r.cover_url),
    pagesRead: Math.max(0, Number(r.pages_read) || 0),
    totalPages: Math.max(1, Number(r.total_pages) || 1),
    status: VALID_BOOK_STATUS.includes(r.status as BookItem['status'])
      ? (r.status as BookItem['status'])
      : 'Up Next',
    color: asColor(r.color, 'lavender'),
  }));

  const healthMap = new Map<string, HealthDayRecord>();
  for (const r of healthRes.data ?? []) {
    const date = toIsoDate(r.record_date, todayISO);
    healthMap.set(date, {
      date,
      waterCups: Math.max(0, Number(r.water_cups) || 0),
      sleepHours: Math.max(0, Number(r.sleep_hours) || 0),
      exerciseMinutes: Math.max(0, Number(r.exercise_minutes) || 0),
      steps: Math.max(0, Number(r.steps) || 0),
      mindfulMinutes: Math.max(0, Number(r.mindful_minutes) || 0),
    });
  }
  const healthHistory: HealthDayRecord[] = Array.from(healthMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  // Gracefully skip workouts if an older deployment lacks public.workouts
  const workoutsMissing = Boolean(workoutsRes.error && isMissingTableError(workoutsRes.error));
  if (workoutsRes.error && !workoutsMissing) {
    throw new Error(`workouts: ${workoutsRes.error.message}`);
  }
  const workoutMap = new Map<string, WorkoutItem>();
  if (!workoutsMissing) {
    for (const r of workoutsRes.data ?? []) {
      const mapped = mapWorkoutRow(r as Record<string, unknown>, todayISO);
      if (mapped) workoutMap.set(mapped.id, mapped);
    }
  }
  const workouts: WorkoutItem[] = Array.from(workoutMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  const financeEntries: FinanceEntry[] = (financeRes.data ?? [])
    .map((r) => ({
      id: String(r.id),
      title: String(r.title),
      amount: Math.max(0, Number(r.amount) || 0),
      type: (r.type === 'income' ? 'income' : 'expense') as 'income' | 'expense',
      category: String(r.category || 'General'),
      date: toIsoDate(r.transaction_date, todayISO),
      notes: typeof r.notes === 'string' && r.notes.trim() ? r.notes.trim() : undefined,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const trips: TripItem[] = sortTripsByStartDate(
    (travelRes.data ?? []).map((r) => ({
      id: String(r.id),
      destination: String(r.destination),
      dates: String(r.dates ?? ''),
      startDate: r.start_date ? toIsoDate(r.start_date, '') || undefined : undefined,
      endDate: r.end_date ? toIsoDate(r.end_date, '') || undefined : undefined,
      budget: Math.max(0, roundCurrency(Number(r.budget) || 0)),
      status: VALID_TRIP_STATUS.includes(r.status as TripItem['status'])
        ? (r.status as TripItem['status'])
        : 'Planning',
      color: asColor(r.color, 'sky'),
      notes: r.notes ? String(r.notes) : undefined,
      activities: sanitizeActivities(r.activities),
      checklist: sanitizeChecklist(r.checklist),
    }))
  );

  // Gracefully skip travel_expenses if an older deployment lacks public.travel_expenses
  const travelExpensesMissing = Boolean(
    travelExpensesRes.error && isMissingTableError(travelExpensesRes.error)
  );
  if (travelExpensesRes.error && !travelExpensesMissing) {
    throw new Error(`travel_expenses: ${travelExpensesRes.error.message}`);
  }
  const travelExpenseMap = new Map<string, TravelExpense>();
  if (!travelExpensesMissing) {
    for (const r of travelExpensesRes.data ?? []) {
      const mapped = mapTravelExpenseRow(r as Record<string, unknown>, todayISO);
      if (mapped) travelExpenseMap.set(mapped.id, mapped);
    }
  }
  const travelExpenses: TravelExpense[] = Array.from(travelExpenseMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  const profile = profileRes.data;
  const todayRecord = healthHistory.find((h) => h.date === todayISO);

  const hasCloudData =
    tasks.length +
      goals.length +
      habits.length +
      events.length +
      notes.length +
      journalEntries.length +
      studySubjects.length +
      books.length +
      healthHistory.length +
      workouts.length +
      financeEntries.length +
      trips.length +
      travelExpenses.length +
      timeBlocks.length >
    0;

  const partial: Partial<PlannerState> = {
    tasks,
    goals,
    habits,
    events,
    notes,
    journalEntries,
    studySubjects,
    books,
    healthHistory,
    workouts,
    financeEntries,
    trips,
    travelExpenses,
    timeBlocks,
  };

  if (profile) {
    partial.userName = typeof profile.display_name === 'string' ? profile.display_name : 'Friend';
    partial.dailyFocusText =
      typeof profile.daily_focus_text === 'string' ? profile.daily_focus_text : '';
    partial.theme = profile.theme === 'dark' ? 'dark' : 'light';
    partial.quoteIndex = Number(profile.quote_index) || 0;
    partial.readingGoal = Math.max(1, Number(profile.reading_goal) || 12);
    partial.monthlyBudget = Math.max(0, Number(profile.monthly_budget) || 0);
    partial.healthLog = {
      waterCups: todayRecord?.waterCups ?? 0,
      waterGoal: Math.max(1, Number(profile.water_goal) || 8),
      sleepHours: todayRecord?.sleepHours ?? 0,
      sleepGoal: Math.max(1, Number(profile.sleep_goal) || 8),
      exerciseMinutes: todayRecord?.exerciseMinutes ?? 0,
      exerciseGoal: Math.max(1, Number(profile.exercise_goal) || 45),
      steps: todayRecord?.steps ?? 0,
      stepsGoal: Math.max(100, Number(profile.steps_goal) || 9000),
      mindfulMinutes: todayRecord?.mindfulMinutes ?? 0,
      mindfulGoal: Math.max(1, Number(profile.mindful_goal) || 20),
    };
  }

  return { state: partial, dailyActivitiesForDate, hasCloudData, schemaMissing: false };
}

export async function migrateLocalStateToCloud(
  expectedUserId: string,
  localState: PlannerState,
  todayISO: string
): Promise<MigrationSummary> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const profilePayload = {
    user_id: userId,
    display_name: (localState.userName || 'Friend').slice(0, 120),
    daily_focus_text: (localState.dailyFocusText || '').slice(0, 500),
    theme: localState.theme,
    quote_index: localState.quoteIndex,
    reading_goal: Math.max(1, Math.round(localState.readingGoal || 12)),
    monthly_budget: Math.max(0, localState.monthlyBudget || 0),
    water_goal: Math.max(1, localState.healthLog.waterGoal || 8),
    sleep_goal: Math.max(1, localState.healthLog.sleepGoal || 8),
    exercise_goal: Math.max(1, localState.healthLog.exerciseGoal || 45),
    steps_goal: Math.max(100, localState.healthLog.stepsGoal || 9000),
    mindful_goal: Math.max(1, localState.healthLog.mindfulGoal || 20),
  };

  // Non-destructive: do not overwrite existing profile
  const { error: profileErr } = await supabase
    .from('profiles')
    .upsert(profilePayload, { onConflict: 'user_id', ignoreDuplicates: true });
  if (profileErr) throw new Error(`profiles: ${profileErr.message}`);

  // Build normalized habit_completions rows (must run AFTER habits upsert due to FK)
  const habitCompletionRows: Record<string, unknown>[] = [];
  for (const h of localState.habits) {
    const uniqueDates = Array.from(new Set(h.completedDates.map((d) => toIsoDate(d, '')).filter(Boolean)));
    for (const d of uniqueDates) {
      habitCompletionRows.push({
        user_id: userId,
        id: habitCompletionId(h.id, d),
        habit_id: h.id,
        completed_date: d,
      });
    }
  }

  // Ensure today's health log is included in health_records
  const mergedHealthMap = new Map<string, HealthDayRecord>();
  for (const h of localState.healthHistory) {
    mergedHealthMap.set(toIsoDate(h.date, todayISO), h);
  }
  if (
    localState.healthLog.waterCups > 0 ||
    localState.healthLog.sleepHours > 0 ||
    localState.healthLog.exerciseMinutes > 0 ||
    localState.healthLog.steps > 0 ||
    localState.healthLog.mindfulMinutes > 0
  ) {
    mergedHealthMap.set(todayISO, {
      date: todayISO,
      waterCups: localState.healthLog.waterCups,
      sleepHours: localState.healthLog.sleepHours,
      exerciseMinutes: localState.healthLog.exerciseMinutes,
      steps: localState.healthLog.steps,
      mindfulMinutes: localState.healthLog.mindfulMinutes,
    });
  }
  const healthRows = Array.from(mergedHealthMap.values()).map((h) => ({
    user_id: userId,
    record_date: toIsoDate(h.date, todayISO),
    water_cups: Math.max(0, Math.round(h.waterCups)),
    sleep_hours: Math.max(0, h.sleepHours),
    exercise_minutes: Math.max(0, Math.round(h.exerciseMinutes)),
    steps: Math.max(0, Math.round(h.steps)),
    mindful_minutes: Math.max(0, Math.round(h.mindfulMinutes)),
  }));

  // Order matters: parent tables (habits, study_subjects) MUST insert before child FK tables
  const ops: Array<{ table: string; conflict: string; rows: Record<string, unknown>[] }> = [
    {
      table: 'tasks',
      conflict: 'user_id,id',
      rows: localState.tasks.map((t) => ({
        user_id: userId,
        id: t.id,
        title: t.title,
        notes: t.notes ?? null,
        category: t.category,
        priority: t.priority,
        due_date: toIsoDate(t.dueDate, todayISO),
        due_time: t.dueTime ?? null,
        completed: t.completed,
        completed_at: t.completedAt ? toTimestamptz(t.completedAt) : null,
        color: t.color,
        created_at: toTimestamptz(t.createdAt) ?? new Date().toISOString(),
      })),
    },
    {
      table: 'goals',
      conflict: 'user_id,id',
      rows: localState.goals.map((g) => ({
        user_id: userId,
        id: g.id,
        title: g.title,
        category: g.category,
        progress: Math.min(100, Math.max(0, Math.round(g.progress))),
        target_date: toIsoDate(g.targetDate, '2027-12-31'),
        color: g.color,
      })),
    },
    {
      table: 'habits',
      conflict: 'user_id,id',
      rows: localState.habits.map((h) => ({
        user_id: userId,
        id: h.id,
        title: h.title,
        category: h.category,
        target_days_per_week: Math.min(7, Math.max(1, h.targetDaysPerWeek)),
        reminder_time: h.reminderTime ?? null,
        color: h.color,
        created_at: toTimestamptz(h.createdAt) ?? new Date().toISOString(),
      })),
    },
    {
      table: 'habit_completions',
      conflict: 'user_id,habit_id,completed_date',
      rows: habitCompletionRows,
    },
    {
      table: 'calendar_events',
      conflict: 'user_id,id',
      rows: localState.events.map((e) => ({
        user_id: userId,
        id: e.id,
        title: e.title,
        event_date: toIsoDate(e.date, todayISO),
        start_time: e.startTime || '09:00',
        end_time: e.endTime ?? null,
        category: e.category,
        location: e.location ?? null,
        notes: e.notes ?? null,
        color: e.color,
      })),
    },
    {
      table: 'daily_activities',
      conflict: 'user_id,id',
      rows: localState.timeBlocks.map((tb) => ({
        user_id: userId,
        id: tb.id,
        activity_date: toIsoDate(tb.date, todayISO),
        start_time: tb.time || '09:00',
        title: tb.title,
        duration: tb.duration || '45 min',
        done: Boolean(tb.done),
        color: tb.color,
      })),
    },
    {
      table: 'study_subjects',
      conflict: 'user_id,id',
      rows: localState.studySubjects.map((s) => ({
        user_id: userId,
        id: s.id,
        subject: s.subject,
        hours: Math.max(0, s.hours),
        target_hours: Math.max(1, s.targetHours),
        color: s.color,
      })),
    },
    {
      table: 'notes',
      conflict: 'user_id,id',
      rows: localState.notes.map((n) => ({
        user_id: userId,
        id: n.id,
        title: n.title,
        content: n.content,
        category: n.category,
        pinned: Boolean(n.pinned),
        color: n.color,
        updated_at: toTimestamptz(n.updatedAt) ?? new Date().toISOString(),
      })),
    },
    {
      table: 'journal_entries',
      conflict: 'user_id,id',
      rows: localState.journalEntries.map((j) => ({
        user_id: userId,
        id: j.id,
        entry_date: toIsoDate(j.date, todayISO),
        mood: j.mood,
        title: j.title,
        body: j.body,
        gratitude: j.gratitude ?? null,
        highlight: j.highlight ?? null,
        intention: j.intention ?? null,
      })),
    },
    {
      table: 'books',
      conflict: 'user_id,id',
      rows: localState.books.map((b) => ({
        user_id: userId,
        id: b.id,
        title: b.title,
        author: b.author,
        cover_url: sanitizeHttpUrl(b.coverUrl) ?? null,
        pages_read: Math.max(0, Math.round(b.pagesRead)),
        total_pages: Math.max(1, Math.round(b.totalPages)),
        status: b.status,
        color: b.color,
      })),
    },
    {
      table: 'health_records',
      conflict: 'user_id,record_date',
      rows: healthRows,
    },
    {
      table: 'workouts',
      conflict: 'user_id,id',
      rows: localState.workouts.map((w) => workoutToDbRow(userId, w, todayISO)),
    },
    {
      table: 'finance_transactions',
      conflict: 'user_id,id',
      rows: localState.financeEntries.map((f) => ({
        user_id: userId,
        id: f.id,
        title: f.title,
        amount: Math.max(0, f.amount),
        type: f.type,
        category: f.category,
        transaction_date: toIsoDate(f.date, todayISO),
        notes: f.notes && f.notes.trim() ? f.notes.trim().slice(0, 1000) : null,
      })),
    },
    {
      table: 'travel_plans',
      conflict: 'user_id,id',
      rows: localState.trips.map((tr) => ({
        user_id: userId,
        id: tr.id,
        destination: tr.destination,
        dates: tr.dates,
        start_date: toNullableIsoDate(tr.startDate),
        end_date: toNullableIsoDate(tr.endDate),
        budget: Math.max(0, roundCurrency(Number(tr.budget) || 0)),
        status: tr.status,
        color: tr.color,
        notes: tr.notes ?? null,
        activities: tr.activities ?? [],
        checklist: tr.checklist ?? [],
      })),
    },
    {
      table: 'travel_expenses',
      conflict: 'user_id,id',
      rows: localState.travelExpenses
        .filter((exp) => localState.trips.some((tr) => tr.id === exp.tripId))
        .map((exp) => travelExpenseToDbRow(userId, exp, todayISO)),
    },
  ];

  const counts: Record<string, number> = {};
  let totalRecords = 0;

  for (const op of ops) {
    counts[op.table] = op.rows.length;
    if (op.rows.length === 0) continue;
    // ignoreDuplicates guarantees existing cloud records are NEVER overwritten during migration
    const { error } = await supabase
      .from(op.table)
      .upsert(op.rows, { onConflict: op.conflict, ignoreDuplicates: true });
    if (error) {
      if ((op.table === 'workouts' || op.table === 'travel_expenses') && isMissingTableError(error)) {
        counts[op.table] = 0;
        continue;
      }
      throw new Error(`${op.table}: ${error.message}`);
    }
    totalRecords += op.rows.length;
  }

  return { totalRecords, counts };
}

export async function deleteCloudRow(
  table: string,
  expectedUserId: string,
  id: string
): Promise<void> {
  if (!supabase) return;
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const { error } = await supabase.from(table).delete().eq('user_id', userId).eq('id', id);
  if (error && !isMissingTableError(error)) {
    throw new Error(error.message);
  }
}

export async function syncDiffToCloud(
  expectedUserId: string,
  prev: PlannerState,
  next: PlannerState,
  todayISO: string
): Promise<{ schemaMissing: boolean }> {
  if (!supabase) return { schemaMissing: false };
  const userId = await requireAuthenticatedUserId(expectedUserId);

  try {
    // 1. Profile / settings changes
    if (
      prev.userName !== next.userName ||
      prev.dailyFocusText !== next.dailyFocusText ||
      prev.theme !== next.theme ||
      prev.quoteIndex !== next.quoteIndex ||
      prev.readingGoal !== next.readingGoal ||
      prev.monthlyBudget !== next.monthlyBudget ||
      prev.healthLog.waterGoal !== next.healthLog.waterGoal ||
      prev.healthLog.sleepGoal !== next.healthLog.sleepGoal ||
      prev.healthLog.exerciseGoal !== next.healthLog.exerciseGoal ||
      prev.healthLog.stepsGoal !== next.healthLog.stepsGoal ||
      prev.healthLog.mindfulGoal !== next.healthLog.mindfulGoal
    ) {
      const { error } = await supabase.from('profiles').upsert(
        {
          user_id: userId,
          display_name: (next.userName || 'Friend').slice(0, 120),
          daily_focus_text: (next.dailyFocusText || '').slice(0, 500),
          theme: next.theme,
          quote_index: next.quoteIndex,
          reading_goal: Math.max(1, Math.round(next.readingGoal || 12)),
          monthly_budget: Math.max(0, next.monthlyBudget || 0),
          water_goal: Math.max(1, next.healthLog.waterGoal || 8),
          sleep_goal: Math.max(1, next.healthLog.sleepGoal || 8),
          exercise_goal: Math.max(1, next.healthLog.exerciseGoal || 45),
          steps_goal: Math.max(100, next.healthLog.stepsGoal || 9000),
          mindful_goal: Math.max(1, next.healthLog.mindfulGoal || 20),
        },
        { onConflict: 'user_id' }
      );
      if (error) {
        if (isMissingTableError(error)) return { schemaMissing: true };
        throw new Error(`profiles: ${error.message}`);
      }
    }

    const syncById = async <T extends { id: string }>(
      table: string,
      prevList: T[],
      nextList: T[],
      mapRow: (item: T) => Record<string, unknown>
    ): Promise<boolean> => {
      if (prevList === nextList) return true;
      const prevMap = new Map(prevList.map((item) => [item.id, item]));
      const nextIds = new Set(nextList.map((item) => item.id));

      const changed = nextList.filter((item) => prevMap.get(item.id) !== item);
      const removedIds = prevList.filter((item) => !nextIds.has(item.id)).map((item) => item.id);

      if (changed.length > 0) {
        const { error } = await supabase!
          .from(table)
          .upsert(changed.map(mapRow), { onConflict: 'user_id,id' });
        if (error) {
          if (isMissingTableError(error)) return false;
          throw new Error(`${table}: ${error.message}`);
        }
      }

      if (removedIds.length > 0) {
        const { error } = await supabase!
          .from(table)
          .delete()
          .eq('user_id', userId)
          .in('id', removedIds);
        if (error) {
          if (isMissingTableError(error)) return false;
          throw new Error(`${table}: ${error.message}`);
        }
      }
      return true;
    };

    // 2. Sync habits BEFORE habit_completions (composite foreign key)
    if (prev.habits !== next.habits) {
      const prevMap = new Map(prev.habits.map((h) => [h.id, h]));
      const nextIds = new Set(next.habits.map((h) => h.id));

      const changedHabits = next.habits.filter((h) => prevMap.get(h.id) !== h);
      if (changedHabits.length > 0) {
        const { error } = await supabase.from('habits').upsert(
          changedHabits.map((h) => ({
            user_id: userId,
            id: h.id,
            title: h.title,
            category: h.category,
            target_days_per_week: Math.min(7, Math.max(1, h.targetDaysPerWeek)),
            reminder_time: h.reminderTime ?? null,
            color: h.color,
            created_at: toTimestamptz(h.createdAt) ?? new Date().toISOString(),
          })),
          { onConflict: 'user_id,id' }
        );
        if (error) {
          if (isMissingTableError(error)) return { schemaMissing: true };
          throw new Error(`habits: ${error.message}`);
        }
      }

      // Sync added & removed completion dates into habit_completions
      const addedCompletions: Record<string, unknown>[] = [];
      const removedByHabit: Array<{ habitId: string; dates: string[] }> = [];

      for (const h of next.habits) {
        const old = prevMap.get(h.id);
        const oldSet = new Set(old?.completedDates ?? []);
        const newSet = new Set(h.completedDates);

        for (const d of newSet) {
          if (!oldSet.has(d)) {
            const iso = toIsoDate(d, '');
            if (iso) {
              addedCompletions.push({
                user_id: userId,
                id: habitCompletionId(h.id, iso),
                habit_id: h.id,
                completed_date: iso,
              });
            }
          }
        }

        const removedDates: string[] = [];
        for (const d of oldSet) {
          if (!newSet.has(d)) {
            const iso = toIsoDate(d, '');
            if (iso) removedDates.push(iso);
          }
        }
        if (removedDates.length > 0) {
          removedByHabit.push({ habitId: h.id, dates: removedDates });
        }
      }

      if (addedCompletions.length > 0) {
        const { error } = await supabase
          .from('habit_completions')
          .upsert(addedCompletions, { onConflict: 'user_id,habit_id,completed_date' });
        if (error) {
          if (isMissingTableError(error)) return { schemaMissing: true };
          throw new Error(`habit_completions: ${error.message}`);
        }
      }

      for (const rem of removedByHabit) {
        const { error } = await supabase
          .from('habit_completions')
          .delete()
          .eq('user_id', userId)
          .eq('habit_id', rem.habitId)
          .in('completed_date', rem.dates);
        if (error) {
          if (isMissingTableError(error)) return { schemaMissing: true };
          throw new Error(`habit_completions: ${error.message}`);
        }
      }

      // Delete removed habits last (cascade cleans up their completions)
      const removedHabitIds = prev.habits.filter((h) => !nextIds.has(h.id)).map((h) => h.id);
      if (removedHabitIds.length > 0) {
        const { error } = await supabase
          .from('habits')
          .delete()
          .eq('user_id', userId)
          .in('id', removedHabitIds);
        if (error) {
          if (isMissingTableError(error)) return { schemaMissing: true };
          throw new Error(`habits: ${error.message}`);
        }
      }
    }

    // 3. Sync study_subjects BEFORE study_sessions (composite foreign key)
    if (prev.studySubjects !== next.studySubjects) {
      const prevMap = new Map(prev.studySubjects.map((s) => [s.id, s]));
      const ok = await syncById('study_subjects', prev.studySubjects, next.studySubjects, (s) => ({
        user_id: userId,
        id: s.id,
        subject: s.subject,
        hours: Math.max(0, s.hours),
        target_hours: Math.max(1, s.targetHours),
        color: s.color,
      }));
      if (!ok) return { schemaMissing: true };

      // Record positive manual study hour increments into study_sessions for history tracking.
      // Pomodoro completions are logged directly with deterministic `pomo_<phaseId>` IDs so they
      // are suppressed here to prevent duplicate rows and rounding drift.
      const newSessions: Record<string, unknown>[] = [];
      for (const s of next.studySubjects) {
        const old = prevMap.get(s.id);
        if (old && s.hours > old.hours) {
          const deltaHours = Math.round((s.hours - old.hours) * 100) / 100;
          if (consumePomodoroStudyHourDelta(s.id, deltaHours)) {
            continue;
          }
          const deltaMinutes = Math.max(1, Math.round(deltaHours * 60));
          newSessions.push({
            user_id: userId,
            id: `ss_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${s.id}`,
            subject_id: s.id,
            session_date: todayISO,
            duration_minutes: deltaMinutes,
            notes: `Logged ${Math.round(deltaHours * 10) / 10}h for ${s.subject}`,
          });
        }
      }
      if (newSessions.length > 0) {
        const { error } = await supabase
          .from('study_sessions')
          .upsert(newSessions, { onConflict: 'user_id,id', ignoreDuplicates: true });
        if (error) {
          if (isMissingTableError(error)) return { schemaMissing: true };
          throw new Error(`study_sessions: ${error.message}`);
        }
      }
    }

    // 4. Sync remaining independent tables in parallel
    const checks = [
      syncById('tasks', prev.tasks, next.tasks, (t) => ({
        user_id: userId,
        id: t.id,
        title: t.title,
        notes: t.notes ?? null,
        category: t.category,
        priority: t.priority,
        due_date: toIsoDate(t.dueDate, todayISO),
        due_time: t.dueTime ?? null,
        completed: t.completed,
        completed_at: t.completedAt ? toTimestamptz(t.completedAt) : null,
        color: t.color,
        created_at: toTimestamptz(t.createdAt) ?? new Date().toISOString(),
      })),
      syncById('goals', prev.goals, next.goals, (g) => ({
        user_id: userId,
        id: g.id,
        title: g.title,
        category: g.category,
        progress: Math.min(100, Math.max(0, Math.round(g.progress))),
        target_date: toIsoDate(g.targetDate, '2027-12-31'),
        color: g.color,
      })),
      syncById('calendar_events', prev.events, next.events, (e) => ({
        user_id: userId,
        id: e.id,
        title: e.title,
        event_date: toIsoDate(e.date, todayISO),
        start_time: e.startTime || '09:00',
        end_time: e.endTime ?? null,
        category: e.category,
        location: e.location ?? null,
        notes: e.notes ?? null,
        color: e.color,
      })),
      syncById('daily_activities', prev.timeBlocks, next.timeBlocks, (tb) => ({
        user_id: userId,
        id: tb.id,
        activity_date: toIsoDate(tb.date, todayISO),
        start_time: tb.time || '09:00',
        title: tb.title,
        duration: tb.duration || '45 min',
        done: Boolean(tb.done),
        color: tb.color,
      })),
      syncById('notes', prev.notes, next.notes, (n) => ({
        user_id: userId,
        id: n.id,
        title: n.title,
        content: n.content,
        category: n.category,
        pinned: Boolean(n.pinned),
        color: n.color,
        updated_at: toTimestamptz(n.updatedAt) ?? new Date().toISOString(),
      })),
      syncById('journal_entries', prev.journalEntries, next.journalEntries, (j) => ({
        user_id: userId,
        id: j.id,
        entry_date: toIsoDate(j.date, todayISO),
        mood: j.mood,
        title: j.title,
        body: j.body,
        gratitude: j.gratitude ?? null,
        highlight: j.highlight ?? null,
        intention: j.intention ?? null,
      })),
      syncById('books', prev.books, next.books, (b) => ({
        user_id: userId,
        id: b.id,
        title: b.title,
        author: b.author,
        cover_url: sanitizeHttpUrl(b.coverUrl) ?? null,
        pages_read: Math.max(0, Math.round(b.pagesRead)),
        total_pages: Math.max(1, Math.round(b.totalPages)),
        status: b.status,
        color: b.color,
      })),
      syncById('finance_transactions', prev.financeEntries, next.financeEntries, (f) => ({
        user_id: userId,
        id: f.id,
        title: f.title,
        amount: Math.max(0, f.amount),
        type: f.type,
        category: f.category,
        transaction_date: toIsoDate(f.date, todayISO),
        notes: f.notes && f.notes.trim() ? f.notes.trim().slice(0, 1000) : null,
      })),
      syncById('workouts', prev.workouts, next.workouts, (w) =>
        workoutToDbRow(userId, w, todayISO)
      ),
    ];

    // 4b. Sync travel_plans BEFORE travel_expenses (composite FK (user_id, trip_id))
    const tripsOk = await syncById('travel_plans', prev.trips, next.trips, (tr) => ({
      user_id: userId,
      id: tr.id,
      destination: tr.destination,
      dates: tr.dates,
      start_date: toNullableIsoDate(tr.startDate),
      end_date: toNullableIsoDate(tr.endDate),
      budget: Math.max(0, roundCurrency(Number(tr.budget) || 0)),
      status: tr.status,
      color: tr.color,
      notes: tr.notes ?? null,
      activities: tr.activities ?? [],
      checklist: tr.checklist ?? [],
    }));
    checks.push(Promise.resolve(tripsOk));

    if (tripsOk && prev.travelExpenses !== next.travelExpenses) {
      const validTripIds = new Set(next.trips.map((tr) => tr.id));
      const safeNextExpenses = next.travelExpenses.filter((exp) => validTripIds.has(exp.tripId));
      const expSyncPromise = (async () => {
        try {
          return await syncById('travel_expenses', prev.travelExpenses, safeNextExpenses, (exp) =>
            travelExpenseToDbRow(userId, exp, todayISO)
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/foreign key|23503/i.test(msg)) {
            throw new Error(
              'travel_expenses: One of the referenced trips was deleted or is no longer available. Please refresh your trips.'
            );
          }
          throw err;
        }
      })();
      checks.push(expSyncPromise);
    }

    // 5. Sync health_records if healthLog or healthHistory changed
    if (prev.healthHistory !== next.healthHistory || prev.healthLog !== next.healthLog) {
      const prevMap = new Map(prev.healthHistory.map((h) => [toIsoDate(h.date, todayISO), h]));
      const nextMap = new Map(next.healthHistory.map((h) => [toIsoDate(h.date, todayISO), h]));
      nextMap.set(todayISO, {
        date: todayISO,
        waterCups: next.healthLog.waterCups,
        sleepHours: next.healthLog.sleepHours,
        exerciseMinutes: next.healthLog.exerciseMinutes,
        steps: next.healthLog.steps,
        mindfulMinutes: next.healthLog.mindfulMinutes,
      });

      const changedHealth = Array.from(nextMap.values()).filter((h) => {
        const old = prevMap.get(h.date);
        return (
          !old ||
          old.waterCups !== h.waterCups ||
          old.sleepHours !== h.sleepHours ||
          old.exerciseMinutes !== h.exerciseMinutes ||
          old.steps !== h.steps ||
          old.mindfulMinutes !== h.mindfulMinutes
        );
      });

      if (changedHealth.length > 0) {
        const { error } = await supabase.from('health_records').upsert(
          changedHealth.map((h) => ({
            user_id: userId,
            record_date: toIsoDate(h.date, todayISO),
            water_cups: Math.max(0, Math.round(h.waterCups)),
            sleep_hours: Math.max(0, h.sleepHours),
            exercise_minutes: Math.max(0, Math.round(h.exerciseMinutes)),
            steps: Math.max(0, Math.round(h.steps)),
            mindful_minutes: Math.max(0, Math.round(h.mindfulMinutes)),
          })),
          { onConflict: 'user_id,record_date' }
        );
        if (error) {
          if (isMissingTableError(error)) return { schemaMissing: true };
          throw new Error(`health_records: ${error.message}`);
        }
      }
    }

    const results = await Promise.all(checks);
    if (results.some((ok) => !ok)) return { schemaMissing: true };
    return { schemaMissing: false };
  } catch (err) {
    if (isMissingTableError(err as { code?: string; message?: string })) {
      return { schemaMissing: true };
    }
    throw err;
  }
}

// =============================================================================
// Phase 3: Gamified Garden & Notification Settings Sync Helpers
// =============================================================================

function mapGardenProgressRow(row: Record<string, unknown>): GardenProgress {
  return sanitizeGardenProgress({
    xp: row.xp,
    dewDrops: row.dew_drops,
    streakDays: row.streak_days,
    lastWateredDate: row.last_watered_date,
    unlockedBadges: row.unlocked_badges,
    gardenPlots: row.garden_plots,
    awardedEvents: row.awarded_events,
    initializedFromHistory: row.initialized_from_history,
  });
}

function gardenProgressToDbRow(userId: string, progress: GardenProgress) {
  const safe = sanitizeGardenProgress(progress);
  return {
    user_id: userId,
    xp: safe.xp,
    dew_drops: safe.dewDrops,
    streak_days: safe.streakDays,
    last_watered_date: safe.lastWateredDate,
    unlocked_badges: safe.unlockedBadges,
    garden_plots: safe.gardenPlots,
    awarded_events: safe.awardedEvents,
    initialized_from_history: safe.initializedFromHistory,
  };
}

/**
 * Fetches public.garden_progress strictly for the authenticated user (1 row per user).
 * Returns progress: null when no row exists yet, and tableAvailable: false if table is missing.
 */
export async function fetchUserGardenProgress(
  expectedUserId: string
): Promise<{ progress: GardenProgress | null; tableAvailable: boolean }> {
  if (!supabase) {
    return { progress: null, tableAvailable: false };
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const { data, error } = await supabase
    .from('garden_progress')
    .select(
      'user_id, xp, dew_drops, streak_days, last_watered_date, unlocked_badges, garden_plots, awarded_events, initialized_from_history'
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return { progress: null, tableAvailable: false };
    }
    throw new Error(`garden_progress: ${error.message}`);
  }

  if (!data) {
    return { progress: null, tableAvailable: true };
  }

  return {
    progress: mapGardenProgressRow(data as Record<string, unknown>),
    tableAvailable: true,
  };
}

/**
 * Upserts public.garden_progress for the authenticated user (onConflict: 'user_id').
 */
export async function upsertUserGardenProgress(
  expectedUserId: string,
  progress: GardenProgress
): Promise<GardenProgress> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const row = gardenProgressToDbRow(userId, progress);

  const { error } = await supabase
    .from('garden_progress')
    .upsert(row, { onConflict: 'user_id' });

  if (error) {
    throw new Error(`garden_progress: ${error.message}`);
  }

  return mapGardenProgressRow(row);
}

function mapNotificationSettingsRow(row: Record<string, unknown>): NotificationSettings {
  return sanitizeNotificationSettings({
    enabled: row.enabled,
    browserNotifications: row.browser_notifications,
    soundEnabled: row.sound_enabled,
    remindTasks: row.remind_tasks,
    remindHabits: row.remind_habits,
    remindEvents: row.remind_events,
    remindGoals: row.remind_goals,
    eventLeadMinutes: row.event_lead_minutes,
    goalLeadDays: row.goal_lead_days,
    dailyDigestTime: row.daily_digest_time,
    quietHoursStart: row.quiet_hours_start,
    quietHoursEnd: row.quiet_hours_end,
  });
}

function notificationSettingsToDbRow(userId: string, settings: NotificationSettings) {
  const safe = sanitizeNotificationSettings(settings);
  return {
    user_id: userId,
    enabled: safe.enabled,
    browser_notifications: safe.browserNotifications,
    sound_enabled: safe.soundEnabled,
    remind_tasks: safe.remindTasks,
    remind_habits: safe.remindHabits,
    remind_events: safe.remindEvents,
    remind_goals: safe.remindGoals,
    event_lead_minutes: safe.eventLeadMinutes,
    goal_lead_days: safe.goalLeadDays,
    daily_digest_time: safe.dailyDigestTime,
    quiet_hours_start: safe.quietHoursStart,
    quiet_hours_end: safe.quietHoursEnd,
  };
}

/**
 * Fetches public.notification_settings strictly for the authenticated user (1 row per user).
 * Returns settings: null when no row exists yet, and tableAvailable: false if table is missing.
 */
export async function fetchUserNotificationSettings(
  expectedUserId: string
): Promise<{ settings: NotificationSettings | null; tableAvailable: boolean }> {
  if (!supabase) {
    return { settings: null, tableAvailable: false };
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);

  const { data, error } = await supabase
    .from('notification_settings')
    .select(
      'user_id, enabled, browser_notifications, sound_enabled, remind_tasks, remind_habits, remind_events, remind_goals, event_lead_minutes, goal_lead_days, daily_digest_time, quiet_hours_start, quiet_hours_end'
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return { settings: null, tableAvailable: false };
    }
    throw new Error(`notification_settings: ${error.message}`);
  }

  if (!data) {
    return { settings: null, tableAvailable: true };
  }

  return {
    settings: mapNotificationSettingsRow(data as Record<string, unknown>),
    tableAvailable: true,
  };
}

/**
 * Upserts public.notification_settings for the authenticated user (onConflict: 'user_id').
 */
export async function upsertUserNotificationSettings(
  expectedUserId: string,
  settings: NotificationSettings
): Promise<NotificationSettings> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  const userId = await requireAuthenticatedUserId(expectedUserId);
  const row = notificationSettingsToDbRow(userId, settings);

  const { error } = await supabase
    .from('notification_settings')
    .upsert(row, { onConflict: 'user_id' });

  if (error) {
    throw new Error(`notification_settings: ${error.message}`);
  }

  return mapNotificationSettingsRow(row);
}

