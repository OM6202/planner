import type {
  BookItem,
  FinanceBudget,
  FinanceEntry,
  GardenProgress,
  GoalItem,
  HabitItem,
  HealthDayRecord,
  PlannerState,
  Priority,
  StudySession,
  TaskItem,
  TravelExpense,
  TripItem,
  WorkoutItem,
} from '../types/planner';
import type { StudySessionRecord } from '../services/supabaseSync';
import { calculateHabitStreak, getTodayISO } from './dateUtils';
import {
  BADGE_DEFINITIONS,
  GARDEN_PLOT_COUNT,
  GARDEN_XP_VALUES,
  getGrowthStageFromWater,
  getLevelProgress,
  isPlotResting,
} from './gardenUtils';
import {
  formatINR,
  getTripDateStatus,
  roundCurrency,
  sortTripsByStartDate,
} from './travelUtils';

// =============================================================================
// Date-Range Types & Timezone-Safe UTC Helpers
// =============================================================================

export type AnalyticsDateRangePreset =
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'year_to_date'
  | 'all_time';

export interface DateRangeBounds {
  preset: AnalyticsDateRangePreset;
  startDate: string | null; // YYYY-MM-DD inclusive, null for all_time
  endDate: string | null; // YYYY-MM-DD inclusive, null for all_time
  label: string;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAY_MON_ORDER = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const BREAK_MARKER_RE = /\[(short|long)?\s*break\]/i;

export function isLeapYear(year: number): boolean {
  if (!Number.isInteger(year)) return false;
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month1Based: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month1Based)) return 30;
  if (month1Based < 1 || month1Based > 12) return 30;
  if (month1Based === 2) return isLeapYear(year) ? 29 : 28;
  if (month1Based === 4 || month1Based === 6 || month1Based === 9 || month1Based === 11) {
    return 30;
  }
  return 31;
}

/**
 * Pure UTC ISO date validator (YYYY-MM-DD). Rejects rolled-over dates like 2027-02-29.
 */
export function isValidAnalyticsISODate(value: string | null | undefined): value is string {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  if (m < 1 || m > 12) return false;
  const maxDay = getDaysInMonth(y, m);
  return d >= 1 && d <= maxDay;
}

const ISO_TIMESTAMP_PREFIX_RE =
  /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,9})?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/;

/**
 * Safely normalizes either a strict YYYY-MM-DD date or a valid ISO-8601 timestamp
 * (e.g. "2026-12-28T10:00:00.000Z") to its literal calendar YYYY-MM-DD date without
 * applying local timezone conversions or altering strict YYYY-MM-DD behavior.
 */
export function normalizeAnalyticsISODate(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (isValidAnalyticsISODate(trimmed)) return trimmed;
  const match = ISO_TIMESTAMP_PREFIX_RE.exec(trimmed);
  if (!match) return null;
  const datePart = match[1];
  return isValidAnalyticsISODate(datePart) ? datePart : null;
}

function parseISODateToUTCMs(isoDate: string): number | null {
  if (!isValidAnalyticsISODate(isoDate)) return null;
  const [y, m, d] = isoDate.trim().split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatUTCMsToISODate(utcMs: number): string {
  const dt = new Date(utcMs);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Adds whole calendar days using UTC arithmetic (immune to DST and local timezone drift).
 */
export function addDaysUTC(isoDate: string, deltaDays: number): string {
  const base = parseISODateToUTCMs(isoDate);
  if (base === null || !Number.isFinite(deltaDays)) return isoDate;
  return formatUTCMsToISODate(base + Math.round(deltaDays) * 86_400_000);
}

/**
 * Returns (toISO - fromISO) in whole calendar days using UTC arithmetic.
 */
export function diffDaysISO(fromISO: string, toISO: string): number {
  const fromMs = parseISODateToUTCMs(fromISO);
  const toMs = parseISODateToUTCMs(toISO);
  if (fromMs === null || toMs === null) return 0;
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Shifts a YYYY-MM string by deltaMonths safely across year boundaries.
 */
export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!match) return yearMonth;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (m < 1 || m > 12) return yearMonth;
  const total = y * 12 + (m - 1) + Math.trunc(deltaMonths);
  const nextY = Math.floor(total / 12);
  const nextM = ((total % 12) + 12) % 12 + 1;
  return `${String(nextY).padStart(4, '0')}-${String(nextM).padStart(2, '0')}`;
}

export function getMonthBounds(yearMonth: string): {
  startDate: string;
  endDate: string;
  daysInMonth: number;
} {
  const match = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!match) {
    const today = getTodayISO();
    const ym = today.slice(0, 7);
    return getMonthBounds(ym);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const daysInMonth = getDaysInMonth(y, m);
  return {
    startDate: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`,
    endDate: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`,
    daysInMonth,
  };
}

/**
 * Returns the ISO date (YYYY-MM-DD) for the Monday starting the week of `isoDate`.
 */
export function getMondayWeekStartISO(isoDate: string): string {
  const ms = parseISODateToUTCMs(isoDate);
  if (ms === null) return isoDate;
  const dow = new Date(ms).getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const offset = dow === 0 ? -6 : 1 - dow;
  return formatUTCMsToISODate(ms + offset * 86_400_000);
}

export function formatWeekdayName(isoDate: string): string {
  const ms = parseISODateToUTCMs(isoDate);
  if (ms === null) return '';
  return WEEKDAY_NAMES[new Date(ms).getUTCDay()];
}

export function formatWeekdayShort(isoDate: string): string {
  const ms = parseISODateToUTCMs(isoDate);
  if (ms === null) return '';
  return WEEKDAY_SHORT[new Date(ms).getUTCDay()];
}

export function formatYearMonthLabel(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!match) return yearMonth;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (m < 1 || m > 12) return yearMonth;
  return `${MONTH_SHORT_NAMES[m - 1]} ${y}`;
}

export function resolveDateRange(
  preset: AnalyticsDateRangePreset,
  todayISO: string = getTodayISO()
): DateRangeBounds {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();
  const currentMonth = safeToday.slice(0, 7);
  const currentYear = safeToday.slice(0, 4);

  switch (preset) {
    case 'last_7_days':
      return {
        preset,
        startDate: addDaysUTC(safeToday, -6),
        endDate: safeToday,
        label: 'Last 7 Days',
      };
    case 'last_30_days':
      return {
        preset,
        startDate: addDaysUTC(safeToday, -29),
        endDate: safeToday,
        label: 'Last 30 Days',
      };
    case 'this_month':
      return {
        preset,
        startDate: `${currentMonth}-01`,
        endDate: safeToday,
        label: 'This Month',
      };
    case 'last_month': {
      const prevMonth = shiftYearMonth(currentMonth, -1);
      const bounds = getMonthBounds(prevMonth);
      return {
        preset,
        startDate: bounds.startDate,
        endDate: bounds.endDate,
        label: 'Last Month',
      };
    }
    case 'year_to_date':
      return {
        preset,
        startDate: `${currentYear}-01-01`,
        endDate: safeToday,
        label: 'Year to Date',
      };
    case 'all_time':
    default:
      return {
        preset: 'all_time',
        startDate: null,
        endDate: null,
        label: 'All Time',
      };
  }
}

export function isDateInRange(
  isoDate: string | null | undefined,
  range?: DateRangeBounds | null
): boolean {
  if (!range || (!range.startDate && !range.endDate)) return true;
  if (!isValidAnalyticsISODate(isoDate)) return false;
  const clean = isoDate.trim();
  if (range.startDate && clean < range.startDate) return false;
  if (range.endDate && clean > range.endDate) return false;
  return true;
}

export function enumerateDatesInRange(startDate: string, endDate: string, maxDays = 1096): string[] {
  if (!isValidAnalyticsISODate(startDate) || !isValidAnalyticsISODate(endDate)) return [];
  if (endDate < startDate) return [];
  const total = diffDaysISO(startDate, endDate) + 1;
  const count = Math.min(total, Math.max(1, maxDays));
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    dates.push(addDaysUTC(startDate, i));
  }
  return dates;
}

// =============================================================================
// Math Utilities
// =============================================================================

function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

function safePercent(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return round2((numerator / denominator) * 100);
}

function safePercentOrZero(numerator: number, denominator: number): number {
  return safePercent(numerator, denominator) ?? 0;
}

function nonNegativeFinite(val: number | null | undefined): number {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

function getRangeSpanDays(range: DateRangeBounds, fallbackDates: string[]): number {
  if (range.startDate && range.endDate && range.endDate >= range.startDate) {
    return diffDaysISO(range.startDate, range.endDate) + 1;
  }
  const valid = fallbackDates.filter(isValidAnalyticsISODate).sort();
  if (valid.length === 0) return 0;
  return Math.max(1, diffDaysISO(valid[0], valid[valid.length - 1]) + 1);
}

// =============================================================================
// 1. Productivity Analytics
// =============================================================================

export interface TaskTrendPoint {
  date: string;
  completed: number;
  pending: number;
  total: number;
}

export interface TaskWeeklyTrendPoint {
  weekStart: string;
  completed: number;
  pending: number;
  total: number;
}

export interface TaskMonthlyTrendPoint {
  month: string;
  completed: number;
  pending: number;
  total: number;
}

export interface TaskBucketStats {
  key: string;
  total: number;
  completed: number;
  pending: number;
  completionRate: number;
}

export interface ProductivityAnalytics {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRate: number; // 0-100
  dailyTrend: TaskTrendPoint[];
  weeklyTrend: TaskWeeklyTrendPoint[];
  monthlyTrend: TaskMonthlyTrendPoint[];
  byPriority: TaskBucketStats[];
  byCategory: TaskBucketStats[];
  weekdayBreakdown: Array<{ weekday: string; completed: number }>;
  mostProductiveWeekday: { weekday: string; completed: number } | null;
  averageDailyCompletion: number;
  activeRangeDays: number;
}

function getTaskReferenceDate(task: TaskItem): string | null {
  const normalizedCompleted = normalizeAnalyticsISODate(task.completedAt);
  if (task.completed && normalizedCompleted) {
    return normalizedCompleted;
  }
  if (isValidAnalyticsISODate(task.dueDate)) {
    return task.dueDate.trim();
  }
  if (normalizedCompleted) {
    return normalizedCompleted;
  }
  return null;
}

export function computeProductivityAnalytics(
  tasks: readonly TaskItem[] = [],
  range: DateRangeBounds = resolveDateRange('all_time'),
  todayISO: string = getTodayISO()
): ProductivityAnalytics {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();
  const filtered = tasks.filter((task) => {
    if (!range.startDate && !range.endDate) return true;
    const ref = getTaskReferenceDate(task);
    return isDateInRange(ref, range);
  });

  const totalTasks = filtered.length;
  let completedTasks = 0;
  let overdueTasks = 0;

  const dailyMap = new Map<string, TaskTrendPoint>();
  const weeklyMap = new Map<string, TaskWeeklyTrendPoint>();
  const monthlyMap = new Map<string, TaskMonthlyTrendPoint>();
  const priorityMap = new Map<Priority, { total: number; completed: number }>([
    ['High', { total: 0, completed: 0 }],
    ['Medium', { total: 0, completed: 0 }],
    ['Low', { total: 0, completed: 0 }],
  ]);
  const categoryMap = new Map<string, { total: number; completed: number }>();
  const weekdayMap = new Map<string, number>(WEEKDAY_MON_ORDER.map((w) => [w, 0]));
  const refDates: string[] = [];

  for (const task of filtered) {
    const isCompleted = Boolean(task.completed);
    if (isCompleted) {
      completedTasks += 1;
    } else if (isValidAnalyticsISODate(task.dueDate) && task.dueDate.trim() < safeToday) {
      overdueTasks += 1;
    }

    const priority: Priority =
      task.priority === 'High' || task.priority === 'Medium' || task.priority === 'Low'
        ? task.priority
        : 'Medium';
    const pBucket = priorityMap.get(priority)!;
    pBucket.total += 1;
    if (isCompleted) pBucket.completed += 1;

    const category = (task.category || '').trim() || 'Uncategorized';
    const cBucket = categoryMap.get(category) ?? { total: 0, completed: 0 };
    cBucket.total += 1;
    if (isCompleted) cBucket.completed += 1;
    categoryMap.set(category, cBucket);

    const refDate = getTaskReferenceDate(task);
    if (refDate) {
      refDates.push(refDate);

      const dEntry = dailyMap.get(refDate) ?? { date: refDate, completed: 0, pending: 0, total: 0 };
      dEntry.total += 1;
      if (isCompleted) dEntry.completed += 1;
      else dEntry.pending += 1;
      dailyMap.set(refDate, dEntry);

      const weekStart = getMondayWeekStartISO(refDate);
      const wEntry = weeklyMap.get(weekStart) ?? {
        weekStart,
        completed: 0,
        pending: 0,
        total: 0,
      };
      wEntry.total += 1;
      if (isCompleted) wEntry.completed += 1;
      else wEntry.pending += 1;
      weeklyMap.set(weekStart, wEntry);

      const month = refDate.slice(0, 7);
      const mEntry = monthlyMap.get(month) ?? { month, completed: 0, pending: 0, total: 0 };
      mEntry.total += 1;
      if (isCompleted) mEntry.completed += 1;
      else mEntry.pending += 1;
      monthlyMap.set(month, mEntry);

      if (isCompleted) {
        const wd = formatWeekdayName(refDate);
        if (wd) {
          weekdayMap.set(wd, (weekdayMap.get(wd) ?? 0) + 1);
        }
      }
    }
  }

  // Fill daily gaps for bounded short-to-medium ranges so charts render smooth series
  if (range.startDate && range.endDate && diffDaysISO(range.startDate, range.endDate) <= 366) {
    for (const date of enumerateDatesInRange(range.startDate, range.endDate)) {
      if (!dailyMap.has(date)) {
        dailyMap.set(date, { date, completed: 0, pending: 0, total: 0 });
      }
    }
  }

  const dailyTrend = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const weeklyTrend = Array.from(weeklyMap.values()).sort((a, b) =>
    a.weekStart.localeCompare(b.weekStart)
  );
  const monthlyTrend = Array.from(monthlyMap.values()).sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  const byPriority: TaskBucketStats[] = (['High', 'Medium', 'Low'] as Priority[]).map((key) => {
    const b = priorityMap.get(key)!;
    return {
      key,
      total: b.total,
      completed: b.completed,
      pending: b.total - b.completed,
      completionRate: safePercentOrZero(b.completed, b.total),
    };
  });

  const byCategory: TaskBucketStats[] = Array.from(categoryMap.entries())
    .map(([key, b]) => ({
      key,
      total: b.total,
      completed: b.completed,
      pending: b.total - b.completed,
      completionRate: safePercentOrZero(b.completed, b.total),
    }))
    .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));

  const weekdayBreakdown = WEEKDAY_MON_ORDER.map((weekday) => ({
    weekday,
    completed: weekdayMap.get(weekday) ?? 0,
  }));

  let mostProductiveWeekday: { weekday: string; completed: number } | null = null;
  for (const item of weekdayBreakdown) {
    if (item.completed > 0 && (!mostProductiveWeekday || item.completed > mostProductiveWeekday.completed)) {
      mostProductiveWeekday = item;
    }
  }

  const activeRangeDays = getRangeSpanDays(range, refDates);
  const averageDailyCompletion = activeRangeDays > 0 ? round2(completedTasks / activeRangeDays) : 0;

  return {
    totalTasks,
    completedTasks,
    pendingTasks: totalTasks - completedTasks,
    overdueTasks,
    completionRate: safePercentOrZero(completedTasks, totalTasks),
    dailyTrend,
    weeklyTrend,
    monthlyTrend,
    byPriority,
    byCategory,
    weekdayBreakdown,
    mostProductiveWeekday,
    averageDailyCompletion,
    activeRangeDays,
  };
}

// =============================================================================
// 2. Study Analytics (Strictly Focus / Study Log — Never Pomodoro Breaks)
// =============================================================================

export interface StudyTrendPoint {
  date: string;
  minutes: number;
  hours: number;
  sessions: number;
}

export interface StudyWeeklyTrendPoint {
  weekStart: string;
  minutes: number;
  hours: number;
  sessions: number;
}

export interface StudySubjectDistributionItem {
  subjectId: string;
  subject: string;
  minutes: number;
  hours: number;
  sessions: number;
  sharePercent: number;
}

export interface StudySubjectTargetItem {
  subjectId: string;
  subject: string;
  loggedHours: number;
  targetHours: number;
  completionRate: number;
  remainingHours: number;
}

export interface StudyAnalytics {
  totalFocusMinutes: number;
  totalFocusHours: number;
  totalSessions: number;
  focusSessionCount: number;
  studyLogCount: number;
  averageSessionMinutes: number;
  activeDays: number;
  rangeDays: number;
  consistencyRate: number; // activeDays / rangeDays * 100
  dailyTrend: StudyTrendPoint[];
  weeklyTrend: StudyWeeklyTrendPoint[];
  subjectDistribution: StudySubjectDistributionItem[];
  subjectTargets: StudySubjectTargetItem[];
  totalTrackedSubjectHours: number;
  totalTargetHours: number;
  targetCompletionRate: number;
  hasBreakTimeData: false;
  dataNote: string;
}

export function isStudyBreakRecord(session: Pick<StudySessionRecord, 'notes'>): boolean {
  return typeof session.notes === 'string' && BREAK_MARKER_RE.test(session.notes);
}

export function filterValidStudySessions(
  studySessions: readonly StudySessionRecord[] = [],
  range?: DateRangeBounds | null
): StudySessionRecord[] {
  const deduped = new Map<string, StudySessionRecord>();
  for (const session of studySessions) {
    if (!session || typeof session.id !== 'string') continue;
    const id = session.id.trim();
    if (!id) continue;
    const minutes = Math.round(nonNegativeFinite(session.durationMinutes));
    if (minutes <= 0) continue;
    if (isStudyBreakRecord(session)) continue;
    if (!isDateInRange(session.sessionDate, range)) continue;
    deduped.set(id, {
      ...session,
      id,
      durationMinutes: minutes,
    });
  }
  return Array.from(deduped.values()).sort(
    (a, b) =>
      (b.sessionDate || '').localeCompare(a.sessionDate || '') ||
      (b.createdAt || '').localeCompare(a.createdAt || '')
  );
}

export function computeStudyAnalytics(
  studySubjects: readonly StudySession[] = [],
  studySessions: readonly StudySessionRecord[] = [],
  range: DateRangeBounds = resolveDateRange('all_time'),
  _todayISO: string = getTodayISO()
): StudyAnalytics {
  const subjectNameById = new Map<string, string>();
  for (const subj of studySubjects) {
    subjectNameById.set(subj.id, (subj.subject || '').trim() || 'Untitled Subject');
  }

  const validSessions = filterValidStudySessions(studySessions, range);
  let totalFocusMinutes = 0;
  let focusSessionCount = 0;
  let studyLogCount = 0;

  const dailyMap = new Map<string, StudyTrendPoint>();
  const weeklyMap = new Map<string, StudyWeeklyTrendPoint>();
  const subjectMap = new Map<string, { minutes: number; sessions: number }>();
  const activeDateSet = new Set<string>();

  for (const session of validSessions) {
    totalFocusMinutes += session.durationMinutes;
    if (session.sessionType === 'Focus') focusSessionCount += 1;
    else studyLogCount += 1;

    const subjectBucket = subjectMap.get(session.subjectId) ?? { minutes: 0, sessions: 0 };
    subjectBucket.minutes += session.durationMinutes;
    subjectBucket.sessions += 1;
    subjectMap.set(session.subjectId, subjectBucket);

    if (isValidAnalyticsISODate(session.sessionDate)) {
      const date = session.sessionDate.trim();
      activeDateSet.add(date);

      const dEntry = dailyMap.get(date) ?? { date, minutes: 0, hours: 0, sessions: 0 };
      dEntry.minutes += session.durationMinutes;
      dEntry.hours = round2(dEntry.minutes / 60);
      dEntry.sessions += 1;
      dailyMap.set(date, dEntry);

      const weekStart = getMondayWeekStartISO(date);
      const wEntry = weeklyMap.get(weekStart) ?? { weekStart, minutes: 0, hours: 0, sessions: 0 };
      wEntry.minutes += session.durationMinutes;
      wEntry.hours = round2(wEntry.minutes / 60);
      wEntry.sessions += 1;
      weeklyMap.set(weekStart, wEntry);
    }
  }

  if (range.startDate && range.endDate && diffDaysISO(range.startDate, range.endDate) <= 366) {
    for (const date of enumerateDatesInRange(range.startDate, range.endDate)) {
      if (!dailyMap.has(date)) {
        dailyMap.set(date, { date, minutes: 0, hours: 0, sessions: 0 });
      }
    }
  }

  const dailyTrend = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
  const weeklyTrend = Array.from(weeklyMap.values()).sort((a, b) =>
    a.weekStart.localeCompare(b.weekStart)
  );

  const subjectDistribution: StudySubjectDistributionItem[] = Array.from(subjectMap.entries())
    .map(([subjectId, stats]) => ({
      subjectId,
      subject: subjectNameById.get(subjectId) ?? 'Archived Subject',
      minutes: stats.minutes,
      hours: round2(stats.minutes / 60),
      sessions: stats.sessions,
      sharePercent: safePercentOrZero(stats.minutes, totalFocusMinutes),
    }))
    .sort((a, b) => b.minutes - a.minutes || a.subject.localeCompare(b.subject));

  let totalTrackedSubjectHours = 0;
  let totalTargetHours = 0;
  const subjectTargets: StudySubjectTargetItem[] = studySubjects.map((subj) => {
    const loggedHours = round2(nonNegativeFinite(subj.hours));
    const targetHours = round2(nonNegativeFinite(subj.targetHours));
    totalTrackedSubjectHours += loggedHours;
    totalTargetHours += targetHours;
    return {
      subjectId: subj.id,
      subject: (subj.subject || '').trim() || 'Untitled Subject',
      loggedHours,
      targetHours,
      completionRate: clamp(safePercentOrZero(loggedHours, targetHours), 0, 100),
      remainingHours: round2(Math.max(0, targetHours - loggedHours)),
    };
  });

  const totalSessions = validSessions.length;
  const activeDays = activeDateSet.size;
  const rangeDays = getRangeSpanDays(range, Array.from(activeDateSet));

  return {
    totalFocusMinutes,
    totalFocusHours: round2(totalFocusMinutes / 60),
    totalSessions,
    focusSessionCount,
    studyLogCount,
    averageSessionMinutes: totalSessions > 0 ? round2(totalFocusMinutes / totalSessions) : 0,
    activeDays,
    rangeDays,
    consistencyRate: clamp(safePercentOrZero(activeDays, rangeDays), 0, 100),
    dailyTrend,
    weeklyTrend,
    subjectDistribution,
    subjectTargets,
    totalTrackedSubjectHours: round2(totalTrackedSubjectHours),
    totalTargetHours: round2(totalTargetHours),
    targetCompletionRate: clamp(safePercentOrZero(totalTrackedSubjectHours, totalTargetHours), 0, 100),
    hasBreakTimeData: false,
    dataNote:
      'Pomodoro short/long breaks are intentionally not stored in study_sessions; focus-vs-break ratios are unavailable. Subject target progress reflects cumulative subject hours.',
  };
}

// =============================================================================
// 3. Habit Analytics
// =============================================================================

export interface HabitDailyPoint {
  date: string;
  completed: number;
  totalHabits: number;
  completionRate: number;
}

export interface HabitPeriodConsistency {
  period: string; // weekStart YYYY-MM-DD or month YYYY-MM
  completed: number;
  expected: number;
  consistencyRate: number; // 0-100 capped
}

export interface HabitPerformanceItem {
  habitId: string;
  title: string;
  category: string;
  targetDaysPerWeek: number;
  completedInRange: number;
  expectedInRange: number;
  missedInRange: number;
  consistencyRate: number; // 0-100 capped
  currentStreak: number;
  longestStreak: number;
}

export interface HabitAnalytics {
  totalHabits: number;
  totalCompletionsInRange: number;
  rangeDays: number;
  overallConsistencyRate: number;
  dailyCompletion: HabitDailyPoint[];
  weeklyConsistency: HabitPeriodConsistency[];
  monthlyConsistency: HabitPeriodConsistency[];
  perHabit: HabitPerformanceItem[];
  bestHabit: HabitPerformanceItem | null;
  weakestHabit: HabitPerformanceItem | null;
  missedSummaries: Array<{
    habitId: string;
    title: string;
    expected: number;
    completed: number;
    missed: number;
  }>;
}

/**
 * Pure UTC longest consecutive-day streak calculator. Handles unsorted/duplicate/invalid dates.
 */
export function calculateLongestHabitStreak(completedDates: readonly string[]): number {
  const uniqueValid = Array.from(
    new Set(
      (completedDates ?? [])
        .map((d) => (typeof d === 'string' ? d.trim() : ''))
        .filter(isValidAnalyticsISODate)
    )
  ).sort();

  if (uniqueValid.length === 0) return 0;
  let longest = 1;
  let current = 1;
  for (let i = 1; i < uniqueValid.length; i++) {
    if (addDaysUTC(uniqueValid[i - 1], 1) === uniqueValid[i]) {
      current += 1;
      if (current > longest) longest = current;
    } else {
      current = 1;
    }
  }
  return longest;
}

function normalizeTargetDaysPerWeek(value: number | undefined): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 7;
  return clamp(Math.round(num), 1, 7);
}

export function computeHabitAnalytics(
  habits: readonly HabitItem[] = [],
  range: DateRangeBounds = resolveDateRange('last_30_days'),
  todayISO: string = getTodayISO()
): HabitAnalytics {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();

  const allValidDates: string[] = [];
  const cleanHabits = habits.map((habit) => {
    const validSet = new Set<string>();
    for (const d of habit.completedDates ?? []) {
      const clean = typeof d === 'string' ? d.trim() : '';
      if (isValidAnalyticsISODate(clean)) {
        validSet.add(clean);
        allValidDates.push(clean);
      }
    }
    return {
      habit,
      targetDaysPerWeek: normalizeTargetDaysPerWeek(habit.targetDaysPerWeek),
      validDates: Array.from(validSet).sort(),
      validSet,
    };
  });

  const rangeDates =
    range.startDate && range.endDate && diffDaysISO(range.startDate, range.endDate) <= 366
      ? enumerateDatesInRange(range.startDate, range.endDate)
      : Array.from(new Set(allValidDates.filter((d) => isDateInRange(d, range)))).sort();

  const rangeDays = getRangeSpanDays(range, allValidDates.filter((d) => isDateInRange(d, range)));
  const totalTargetPerWeek = cleanHabits.reduce((sum, h) => sum + h.targetDaysPerWeek, 0);

  const dailyMap = new Map<string, number>();
  const weeklyMap = new Map<string, { completed: number; dates: Set<string> }>();
  const monthlyMap = new Map<string, { completed: number; dates: Set<string> }>();

  for (const date of rangeDates) {
    dailyMap.set(date, 0);
    const weekStart = getMondayWeekStartISO(date);
    if (!weeklyMap.has(weekStart)) weeklyMap.set(weekStart, { completed: 0, dates: new Set() });
    weeklyMap.get(weekStart)!.dates.add(date);

    const month = date.slice(0, 7);
    if (!monthlyMap.has(month)) monthlyMap.set(month, { completed: 0, dates: new Set() });
    monthlyMap.get(month)!.dates.add(date);
  }

  let totalCompletionsInRange = 0;
  let totalExpectedInRange = 0;

  const perHabit: HabitPerformanceItem[] = cleanHabits.map((item) => {
    const inRangeDates = item.validDates.filter((d) => isDateInRange(d, range));
    const completedInRange = inRangeDates.length;
    const expectedInRange =
      rangeDays > 0 ? round2((rangeDays / 7) * item.targetDaysPerWeek) : 0;
    const missedInRange = Math.max(0, Math.round(expectedInRange) - completedInRange);

    totalCompletionsInRange += completedInRange;
    totalExpectedInRange += expectedInRange;

    for (const date of inRangeDates) {
      dailyMap.set(date, (dailyMap.get(date) ?? 0) + 1);
      const weekStart = getMondayWeekStartISO(date);
      const wBucket = weeklyMap.get(weekStart) ?? { completed: 0, dates: new Set([date]) };
      wBucket.completed += 1;
      wBucket.dates.add(date);
      weeklyMap.set(weekStart, wBucket);

      const month = date.slice(0, 7);
      const mBucket = monthlyMap.get(month) ?? { completed: 0, dates: new Set([date]) };
      mBucket.completed += 1;
      mBucket.dates.add(date);
      monthlyMap.set(month, mBucket);
    }

    return {
      habitId: item.habit.id,
      title: (item.habit.title || '').trim() || 'Untitled Habit',
      category: (item.habit.category || '').trim() || 'General',
      targetDaysPerWeek: item.targetDaysPerWeek,
      completedInRange,
      expectedInRange,
      missedInRange,
      consistencyRate:
        expectedInRange > 0
          ? clamp(round2((completedInRange / expectedInRange) * 100), 0, 100)
          : 0,
      currentStreak: calculateHabitStreak(item.validDates, safeToday),
      longestStreak: calculateLongestHabitStreak(item.validDates),
    };
  });

  const dailyCompletion: HabitDailyPoint[] = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, completed]) => ({
      date,
      completed,
      totalHabits: cleanHabits.length,
      completionRate: safePercentOrZero(completed, cleanHabits.length),
    }));

  const weeklyConsistency: HabitPeriodConsistency[] = Array.from(weeklyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([weekStart, bucket]) => {
      const daysCovered = Math.min(7, Math.max(1, bucket.dates.size));
      const expected = round2(totalTargetPerWeek * (daysCovered / 7));
      return {
        period: weekStart,
        completed: bucket.completed,
        expected,
        consistencyRate: expected > 0 ? clamp(round2((bucket.completed / expected) * 100), 0, 100) : 0,
      };
    });

  const monthlyConsistency: HabitPeriodConsistency[] = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, bucket]) => {
      const daysCovered = range.startDate && range.endDate
        ? Math.max(1, bucket.dates.size)
        : getMonthBounds(month).daysInMonth;
      const expected = round2(totalTargetPerWeek * (daysCovered / 7));
      return {
        period: month,
        completed: bucket.completed,
        expected,
        consistencyRate: expected > 0 ? clamp(round2((bucket.completed / expected) * 100), 0, 100) : 0,
      };
    });

  const ranked = [...perHabit].sort(
    (a, b) =>
      b.consistencyRate - a.consistencyRate ||
      b.currentStreak - a.currentStreak ||
      a.title.localeCompare(b.title)
  );
  const bestHabit = ranked.length > 0 ? ranked[0] : null;
  const weakestHabit = ranked.length > 1 ? ranked[ranked.length - 1] : ranked.length === 1 ? ranked[0] : null;

  const missedSummaries = perHabit
    .filter((h) => h.missedInRange > 0)
    .map((h) => ({
      habitId: h.habitId,
      title: h.title,
      expected: Math.round(h.expectedInRange),
      completed: h.completedInRange,
      missed: h.missedInRange,
    }))
    .sort((a, b) => b.missed - a.missed || a.title.localeCompare(b.title));

  return {
    totalHabits: cleanHabits.length,
    totalCompletionsInRange,
    rangeDays,
    overallConsistencyRate:
      totalExpectedInRange > 0
        ? clamp(round2((totalCompletionsInRange / totalExpectedInRange) * 100), 0, 100)
        : 0,
    dailyCompletion,
    weeklyConsistency,
    monthlyConsistency,
    perHabit,
    bestHabit,
    weakestHabit,
    missedSummaries,
  };
}

// =============================================================================
// 4. Goal Analytics (Current Snapshot — No Fabricated Historical Progress)
// =============================================================================

export interface GoalCategoryDistributionItem {
  category: string;
  total: number;
  completed: number;
  active: number;
  overdue: number;
  averageProgress: number;
}

export interface GoalAnalytics {
  totalGoals: number;
  activeGoals: number;
  completedGoals: number;
  overdueGoals: number;
  averageProgress: number;
  completionRate: number;
  byCategory: GoalCategoryDistributionItem[];
  hasHistoricalProgress: false;
  dataNote: string;
}

export function computeGoalAnalytics(
  goals: readonly GoalItem[] = [],
  todayISO: string = getTodayISO()
): GoalAnalytics {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();
  let completedGoals = 0;
  let overdueGoals = 0;
  let totalProgress = 0;

  const categoryMap = new Map<
    string,
    { total: number; completed: number; active: number; overdue: number; progressSum: number }
  >();

  for (const goal of goals) {
    const progress = clamp(Number(goal.progress) || 0, 0, 100);
    totalProgress += progress;

    const isCompleted = progress >= 100;
    const isOverdue =
      !isCompleted &&
      isValidAnalyticsISODate(goal.targetDate) &&
      goal.targetDate.trim() < safeToday;

    if (isCompleted) completedGoals += 1;
    if (isOverdue) overdueGoals += 1;

    const category = (goal.category || '').trim() || 'General';
    const bucket = categoryMap.get(category) ?? {
      total: 0,
      completed: 0,
      active: 0,
      overdue: 0,
      progressSum: 0,
    };
    bucket.total += 1;
    bucket.progressSum += progress;
    if (isCompleted) bucket.completed += 1;
    else bucket.active += 1;
    if (isOverdue) bucket.overdue += 1;
    categoryMap.set(category, bucket);
  }

  const totalGoals = goals.length;
  const activeGoals = totalGoals - completedGoals;

  const byCategory: GoalCategoryDistributionItem[] = Array.from(categoryMap.entries())
    .map(([category, b]) => ({
      category,
      total: b.total,
      completed: b.completed,
      active: b.active,
      overdue: b.overdue,
      averageProgress: b.total > 0 ? round2(b.progressSum / b.total) : 0,
    }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  return {
    totalGoals,
    activeGoals,
    completedGoals,
    overdueGoals,
    averageProgress: totalGoals > 0 ? round2(totalProgress / totalGoals) : 0,
    completionRate: safePercentOrZero(completedGoals, totalGoals),
    byCategory,
    hasHistoricalProgress: false,
    dataNote:
      'Goals store only current completion percentage; historical progress snapshots are not stored.',
  };
}

// =============================================================================
// 5. Finance Analytics (INR, Strictly Excludes Travel Expenses)
// =============================================================================

export interface FinanceCategorySpendingItem {
  category: string;
  amount: number;
  amountFormatted: string;
  count: number;
  sharePercent: number;
}

export interface FinanceMonthlyCashFlowPoint {
  month: string; // YYYY-MM
  label: string;
  income: number;
  expenses: number;
  netSavings: number;
  savingsRate: number | null;
}

export interface FinanceMonthOverMonthComparison {
  currentMonth: string; // YYYY-MM
  previousMonth: string; // YYYY-MM
  currentIncome: number;
  previousIncome: number;
  incomeDelta: number;
  incomePercentChange: number | null;
  currentExpenses: number;
  previousExpenses: number;
  expenseDelta: number;
  expensePercentChange: number | null;
  currentNetSavings: number;
  previousNetSavings: number;
  netSavingsDelta: number;
}

export interface FinanceBudgetCategoryComparison {
  category: string;
  budget: number;
  actual: number;
  remaining: number;
  utilizationPercent: number | null;
  isOverBudget: boolean;
}

export interface FinanceBudgetComparison {
  month: string; // YYYY-MM
  overallBudget: number | null;
  overallActual: number;
  overallRemaining: number | null;
  overallUtilizationPercent: number | null;
  isOverallOverBudget: boolean;
  usedLegacyFallback: boolean;
  categories: FinanceBudgetCategoryComparison[];
}

export interface FinanceAnalytics {
  totalIncome: number;
  totalIncomeFormatted: string;
  totalExpenses: number;
  totalExpensesFormatted: string;
  netSavings: number;
  netSavingsFormatted: string;
  savingsRate: number | null; // null when income <= 0
  transactionCount: number;
  incomeCount: number;
  expenseCount: number;
  categorySpending: FinanceCategorySpendingItem[];
  monthlyCashFlow: FinanceMonthlyCashFlowPoint[];
  monthOverMonth: FinanceMonthOverMonthComparison;
  budgetComparison: FinanceBudgetComparison;
  excludesTravelExpenses: true;
}

export interface FinanceAnalyticsOptions {
  range?: DateRangeBounds;
  selectedMonth?: string; // YYYY-MM override for MoM & budget comparison
  legacyMonthlyBudget?: number;
  todayISO?: string;
}

export function computeFinanceAnalytics(
  financeEntries: readonly FinanceEntry[] = [],
  financeBudgets: readonly FinanceBudget[] = [],
  options: FinanceAnalyticsOptions = {}
): FinanceAnalytics {
  const safeToday = isValidAnalyticsISODate(options.todayISO)
    ? options.todayISO!.trim()
    : getTodayISO();
  const range = options.range ?? resolveDateRange('all_time', safeToday);

  const filtered = financeEntries.filter((entry) => isDateInRange(entry.date, range));

  let totalIncome = 0;
  let totalExpenses = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  const categoryMap = new Map<string, { amount: number; count: number }>();

  for (const entry of filtered) {
    const amt = roundCurrency(nonNegativeFinite(entry.amount));
    if (entry.type === 'income') {
      totalIncome += amt;
      incomeCount += 1;
    } else {
      totalExpenses += amt;
      expenseCount += 1;
      const category = (entry.category || '').trim() || 'Other';
      const bucket = categoryMap.get(category) ?? { amount: 0, count: 0 };
      bucket.amount = roundCurrency(bucket.amount + amt);
      bucket.count += 1;
      categoryMap.set(category, bucket);
    }
  }

  totalIncome = roundCurrency(totalIncome);
  totalExpenses = roundCurrency(totalExpenses);
  const netSavings = roundCurrency(totalIncome - totalExpenses);
  const savingsRate = totalIncome > 0 ? round2((netSavings / totalIncome) * 100) : null;

  const categorySpending: FinanceCategorySpendingItem[] = Array.from(categoryMap.entries())
    .map(([category, b]) => ({
      category,
      amount: roundCurrency(b.amount),
      amountFormatted: formatINR(b.amount),
      count: b.count,
      sharePercent: safePercentOrZero(b.amount, totalExpenses),
    }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  // Monthly cash flow (from all finance entries so MoM & trends stay complete)
  const monthlyMap = new Map<string, { income: number; expenses: number }>();
  for (const entry of financeEntries) {
    if (!isValidAnalyticsISODate(entry.date)) continue;
    const month = entry.date.trim().slice(0, 7);
    const amt = roundCurrency(nonNegativeFinite(entry.amount));
    const bucket = monthlyMap.get(month) ?? { income: 0, expenses: 0 };
    if (entry.type === 'income') bucket.income = roundCurrency(bucket.income + amt);
    else bucket.expenses = roundCurrency(bucket.expenses + amt);
    monthlyMap.set(month, bucket);
  }

  // Monthly cash flow series respects the active range
  const monthlyCashFlow: FinanceMonthlyCashFlowPoint[] = Array.from(monthlyMap.entries())
    .filter(([month]) => {
      if (!range.startDate && !range.endDate) return true;
      const startM = range.startDate ? range.startDate.slice(0, 7) : null;
      const endM = range.endDate ? range.endDate.slice(0, 7) : null;
      if (startM && month < startM) return false;
      if (endM && month > endM) return false;
      return true;
    })
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, bucket]) => {
      const net = roundCurrency(bucket.income - bucket.expenses);
      return {
        month,
        label: formatYearMonthLabel(month),
        income: bucket.income,
        expenses: bucket.expenses,
        netSavings: net,
        savingsRate: bucket.income > 0 ? round2((net / bucket.income) * 100) : null,
      };
    });

  // Determine target month for MoM and budget-vs-actual comparisons
  const targetMonth =
    options.selectedMonth && /^\d{4}-\d{2}$/.test(options.selectedMonth)
      ? options.selectedMonth
      : range.endDate && isValidAnalyticsISODate(range.endDate)
        ? range.endDate.slice(0, 7)
        : safeToday.slice(0, 7);
  const previousMonth = shiftYearMonth(targetMonth, -1);

  const curTotals = monthlyMap.get(targetMonth) ?? { income: 0, expenses: 0 };
  const prevTotals = monthlyMap.get(previousMonth) ?? { income: 0, expenses: 0 };
  const currentNetSavings = roundCurrency(curTotals.income - curTotals.expenses);
  const previousNetSavings = roundCurrency(prevTotals.income - prevTotals.expenses);
  const incomeDelta = roundCurrency(curTotals.income - prevTotals.income);
  const expenseDelta = roundCurrency(curTotals.expenses - prevTotals.expenses);

  const monthOverMonth: FinanceMonthOverMonthComparison = {
    currentMonth: targetMonth,
    previousMonth,
    currentIncome: curTotals.income,
    previousIncome: prevTotals.income,
    incomeDelta,
    incomePercentChange:
      prevTotals.income > 0 ? round2((incomeDelta / prevTotals.income) * 100) : null,
    currentExpenses: curTotals.expenses,
    previousExpenses: prevTotals.expenses,
    expenseDelta,
    expensePercentChange:
      prevTotals.expenses > 0 ? round2((expenseDelta / prevTotals.expenses) * 100) : null,
    currentNetSavings,
    previousNetSavings,
    netSavingsDelta: roundCurrency(currentNetSavings - previousNetSavings),
  };

  // Budget vs actual for targetMonth (case-insensitive category matching)
  const targetBudgetMonthKey = `${targetMonth}-01`;
  const monthBudgets = financeBudgets.filter(
    (b) => (b.budgetMonth || '').trim().slice(0, 7) === targetMonth || b.budgetMonth === targetBudgetMonthKey
  );

  const overallBudgetRow = monthBudgets.find((b) => b.category === null || b.category.trim() === '');
  const legacyBudget = roundCurrency(nonNegativeFinite(options.legacyMonthlyBudget));
  const usedLegacyFallback = !overallBudgetRow && legacyBudget > 0;
  const overallBudget = overallBudgetRow
    ? roundCurrency(nonNegativeFinite(overallBudgetRow.amount))
    : usedLegacyFallback
      ? legacyBudget
      : null;

  const monthActualByNormCat = new Map<string, { label: string; actual: number }>();
  for (const entry of financeEntries) {
    if (entry.type !== 'expense') continue;
    if (!isValidAnalyticsISODate(entry.date)) continue;
    if (entry.date.trim().slice(0, 7) !== targetMonth) continue;
    const rawCat = (entry.category || '').trim() || 'Other';
    const norm = rawCat.toLowerCase();
    const amt = roundCurrency(nonNegativeFinite(entry.amount));
    const bucket = monthActualByNormCat.get(norm) ?? { label: rawCat, actual: 0 };
    bucket.actual = roundCurrency(bucket.actual + amt);
    monthActualByNormCat.set(norm, bucket);
  }

  const categoryBudgetMap = new Map<string, { label: string; budget: number }>();
  for (const row of monthBudgets) {
    if (!row.category || !row.category.trim()) continue;
    const label = row.category.trim();
    const norm = label.toLowerCase();
    categoryBudgetMap.set(norm, {
      label,
      budget: roundCurrency(nonNegativeFinite(row.amount)),
    });
  }

  const categories: FinanceBudgetCategoryComparison[] = Array.from(categoryBudgetMap.entries())
    .map(([norm, { label, budget }]) => {
      const actual = monthActualByNormCat.get(norm)?.actual ?? 0;
      const remaining = roundCurrency(budget - actual);
      return {
        category: label,
        budget,
        actual,
        remaining,
        utilizationPercent: budget > 0 ? round2((actual / budget) * 100) : null,
        isOverBudget: budget > 0 && actual > budget,
      };
    })
    .sort((a, b) => b.budget - a.budget || a.category.localeCompare(b.category));

  const overallActual = curTotals.expenses;
  const overallRemaining = overallBudget !== null ? roundCurrency(overallBudget - overallActual) : null;
  const overallUtilizationPercent =
    overallBudget !== null && overallBudget > 0
      ? round2((overallActual / overallBudget) * 100)
      : null;

  return {
    totalIncome,
    totalIncomeFormatted: formatINR(totalIncome),
    totalExpenses,
    totalExpensesFormatted: formatINR(totalExpenses),
    netSavings,
    netSavingsFormatted: formatINR(netSavings),
    savingsRate,
    transactionCount: filtered.length,
    incomeCount,
    expenseCount,
    categorySpending,
    monthlyCashFlow,
    monthOverMonth,
    budgetComparison: {
      month: targetMonth,
      overallBudget,
      overallActual,
      overallRemaining,
      overallUtilizationPercent,
      isOverallOverBudget: overallBudget !== null && overallBudget > 0 && overallActual > overallBudget,
      usedLegacyFallback,
      categories,
    },
    excludesTravelExpenses: true,
  };
}

// =============================================================================
// 6. Health & Workout Analytics
// =============================================================================

export interface HealthGoalAchievement {
  goalValue: number;
  daysMet: number;
  loggedDays: number;
  rateAmongLoggedDays: number; // 0-100
  averageValue: number;
}

export interface HealthDistributionItem {
  key: string;
  count: number;
  totalMinutes: number;
  sharePercent: number;
}

export interface HealthAnalytics {
  totalWorkouts: number;
  totalWorkoutMinutes: number;
  averageWorkoutMinutes: number;
  workoutFrequencyPerWeek: number;
  byWorkoutType: HealthDistributionItem[];
  byIntensity: HealthDistributionItem[];
  loggedDays: number;
  rangeDays: number;
  sleepGoal: HealthGoalAchievement;
  waterGoal: HealthGoalAchievement;
  stepsGoal: HealthGoalAchievement;
  averages: {
    waterCups: number;
    sleepHours: number;
    steps: number;
    exerciseMinutes: number;
    mindfulMinutes: number;
  };
  dailyRecords: HealthDayRecord[];
}

/**
 * Merges live `healthLog` for `todayISO` with historical `healthHistory` without mutating
 * state or double-counting today.
 */
export function mergeHealthRecords(
  healthLog: PlannerState['healthLog'] | null | undefined,
  healthHistory: readonly HealthDayRecord[] = [],
  todayISO: string = getTodayISO()
): HealthDayRecord[] {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();
  const byDate = new Map<string, HealthDayRecord>();

  for (const record of healthHistory) {
    if (!isValidAnalyticsISODate(record.date)) continue;
    const date = record.date.trim();
    byDate.set(date, {
      date,
      waterCups: nonNegativeFinite(record.waterCups),
      sleepHours: nonNegativeFinite(record.sleepHours),
      exerciseMinutes: nonNegativeFinite(record.exerciseMinutes),
      steps: nonNegativeFinite(record.steps),
      mindfulMinutes: nonNegativeFinite(record.mindfulMinutes),
    });
  }

  if (healthLog) {
    const liveHasData =
      nonNegativeFinite(healthLog.waterCups) > 0 ||
      nonNegativeFinite(healthLog.sleepHours) > 0 ||
      nonNegativeFinite(healthLog.exerciseMinutes) > 0 ||
      nonNegativeFinite(healthLog.steps) > 0 ||
      nonNegativeFinite(healthLog.mindfulMinutes) > 0;

    if (liveHasData || byDate.has(safeToday)) {
      const existing = byDate.get(safeToday);
      byDate.set(safeToday, {
        date: safeToday,
        waterCups: liveHasData ? nonNegativeFinite(healthLog.waterCups) : existing?.waterCups ?? 0,
        sleepHours: liveHasData ? nonNegativeFinite(healthLog.sleepHours) : existing?.sleepHours ?? 0,
        exerciseMinutes: liveHasData
          ? nonNegativeFinite(healthLog.exerciseMinutes)
          : existing?.exerciseMinutes ?? 0,
        steps: liveHasData ? nonNegativeFinite(healthLog.steps) : existing?.steps ?? 0,
        mindfulMinutes: liveHasData
          ? nonNegativeFinite(healthLog.mindfulMinutes)
          : existing?.mindfulMinutes ?? 0,
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function computeHealthAnalytics(
  healthLog: PlannerState['healthLog'] | null | undefined,
  healthHistory: readonly HealthDayRecord[] = [],
  workouts: readonly WorkoutItem[] = [],
  range: DateRangeBounds = resolveDateRange('all_time'),
  todayISO: string = getTodayISO()
): HealthAnalytics {
  const merged = mergeHealthRecords(healthLog, healthHistory, todayISO).filter((r) =>
    isDateInRange(r.date, range)
  );
  const filteredWorkouts = workouts.filter((w) => isDateInRange(w.date, range));

  let totalWorkoutMinutes = 0;
  const typeMap = new Map<string, { count: number; totalMinutes: number }>();
  const intensityMap = new Map<string, { count: number; totalMinutes: number }>([
    ['Light', { count: 0, totalMinutes: 0 }],
    ['Moderate', { count: 0, totalMinutes: 0 }],
    ['Vigorous', { count: 0, totalMinutes: 0 }],
  ]);

  for (const w of filteredWorkouts) {
    const mins = Math.round(nonNegativeFinite(w.durationMinutes));
    totalWorkoutMinutes += mins;

    const typeKey = (w.type || '').trim() || 'Other';
    const tBucket = typeMap.get(typeKey) ?? { count: 0, totalMinutes: 0 };
    tBucket.count += 1;
    tBucket.totalMinutes += mins;
    typeMap.set(typeKey, tBucket);

    const intensityKey =
      w.intensity === 'Light' || w.intensity === 'Moderate' || w.intensity === 'Vigorous'
        ? w.intensity
        : 'Moderate';
    const iBucket = intensityMap.get(intensityKey)!;
    iBucket.count += 1;
    iBucket.totalMinutes += mins;
  }

  const totalWorkouts = filteredWorkouts.length;
  const allDates = [
    ...merged.map((r) => r.date),
    ...filteredWorkouts.map((w) => w.date).filter(isValidAnalyticsISODate),
  ];
  const rangeDays = getRangeSpanDays(range, allDates);
  const workoutFrequencyPerWeek = rangeDays > 0 ? round2((totalWorkouts / rangeDays) * 7) : 0;

  const byWorkoutType: HealthDistributionItem[] = Array.from(typeMap.entries())
    .map(([key, b]) => ({
      key,
      count: b.count,
      totalMinutes: b.totalMinutes,
      sharePercent: safePercentOrZero(b.count, totalWorkouts),
    }))
    .sort((a, b) => b.count - a.count || b.totalMinutes - a.totalMinutes || a.key.localeCompare(b.key));

  const byIntensity: HealthDistributionItem[] = (['Light', 'Moderate', 'Vigorous'] as const).map(
    (key) => {
      const b = intensityMap.get(key)!;
      return {
        key,
        count: b.count,
        totalMinutes: b.totalMinutes,
        sharePercent: safePercentOrZero(b.count, totalWorkouts),
      };
    }
  );

  const sleepTarget = nonNegativeFinite(healthLog?.sleepGoal) || 8;
  const waterTarget = nonNegativeFinite(healthLog?.waterGoal) || 8;
  const stepsTarget = nonNegativeFinite(healthLog?.stepsGoal) || 8000;

  let sleepSum = 0;
  let waterSum = 0;
  let stepsSum = 0;
  let exerciseSum = 0;
  let mindfulSum = 0;
  let sleepMet = 0;
  let waterMet = 0;
  let stepsMet = 0;

  for (const r of merged) {
    sleepSum += r.sleepHours;
    waterSum += r.waterCups;
    stepsSum += r.steps;
    exerciseSum += r.exerciseMinutes;
    mindfulSum += r.mindfulMinutes;

    if (r.sleepHours >= sleepTarget) sleepMet += 1;
    if (r.waterCups >= waterTarget) waterMet += 1;
    if (r.steps >= stepsTarget) stepsMet += 1;
  }

  const loggedDays = merged.length;
  const avg = (sum: number) => (loggedDays > 0 ? round2(sum / loggedDays) : 0);

  return {
    totalWorkouts,
    totalWorkoutMinutes,
    averageWorkoutMinutes: totalWorkouts > 0 ? round2(totalWorkoutMinutes / totalWorkouts) : 0,
    workoutFrequencyPerWeek,
    byWorkoutType,
    byIntensity,
    loggedDays,
    rangeDays,
    sleepGoal: {
      goalValue: sleepTarget,
      daysMet: sleepMet,
      loggedDays,
      rateAmongLoggedDays: safePercentOrZero(sleepMet, loggedDays),
      averageValue: avg(sleepSum),
    },
    waterGoal: {
      goalValue: waterTarget,
      daysMet: waterMet,
      loggedDays,
      rateAmongLoggedDays: safePercentOrZero(waterMet, loggedDays),
      averageValue: avg(waterSum),
    },
    stepsGoal: {
      goalValue: stepsTarget,
      daysMet: stepsMet,
      loggedDays,
      rateAmongLoggedDays: safePercentOrZero(stepsMet, loggedDays),
      averageValue: Math.round(avg(stepsSum)),
    },
    averages: {
      waterCups: avg(waterSum),
      sleepHours: avg(sleepSum),
      steps: Math.round(avg(stepsSum)),
      exerciseMinutes: avg(exerciseSum),
      mindfulMinutes: avg(mindfulSum),
    },
    dailyRecords: merged,
  };
}

// =============================================================================
// 7. Reading Analytics (Current Snapshot — No Fabricated Daily History)
// =============================================================================

export interface ReadingAnalytics {
  totalBooks: number;
  completedBooks: number;
  currentlyReadingBooks: number;
  wishlistBooks: number;
  totalPagesRead: number;
  totalCatalogPages: number;
  readingGoal: number;
  goalCompletionRate: number;
  averageCurrentlyReadingProgress: number;
  hasDailyHistory: false;
  dataNote: string;
}

export function computeReadingAnalytics(
  books: readonly BookItem[] = [],
  readingGoal = 0
): ReadingAnalytics {
  let completedBooks = 0;
  let currentlyReadingBooks = 0;
  let wishlistBooks = 0;
  let totalPagesRead = 0;
  let totalCatalogPages = 0;
  let readingProgressSum = 0;

  for (const book of books) {
    const totalPages = Math.round(nonNegativeFinite(book.totalPages));
    const rawRead = Math.round(nonNegativeFinite(book.pagesRead));
    const pagesRead = totalPages > 0 ? Math.min(rawRead, totalPages) : rawRead;

    totalPagesRead += pagesRead;
    totalCatalogPages += totalPages;

    if (book.status === 'Finished') {
      completedBooks += 1;
    } else if (book.status === 'Reading') {
      currentlyReadingBooks += 1;
      const pct = totalPages > 0 ? clamp((pagesRead / totalPages) * 100, 0, 100) : 0;
      readingProgressSum += pct;
    } else {
      wishlistBooks += 1;
    }
  }

  const safeGoal = Math.max(0, Math.round(nonNegativeFinite(readingGoal)));

  return {
    totalBooks: books.length,
    completedBooks,
    currentlyReadingBooks,
    wishlistBooks,
    totalPagesRead,
    totalCatalogPages,
    readingGoal: safeGoal,
    goalCompletionRate:
      safeGoal > 0 ? clamp(round2((completedBooks / safeGoal) * 100), 0, 100) : 0,
    averageCurrentlyReadingProgress:
      currentlyReadingBooks > 0 ? round2(readingProgressSum / currentlyReadingBooks) : 0,
    hasDailyHistory: false,
    dataNote:
      'Books store cumulative pages read and status only; finish dates and daily reading logs are not stored.',
  };
}

// =============================================================================
// 8. Travel Analytics (Strictly Separate from Finance Transactions)
// =============================================================================

export interface TravelStatusDistributionItem {
  status: TripItem['status'];
  count: number;
  totalBudget: number;
}

export interface TravelCategorySpendingItem {
  category: string;
  amount: number;
  amountFormatted: string;
  count: number;
  sharePercent: number;
}

export interface TravelTripComparisonItem {
  tripId: string;
  destination: string;
  status: TripItem['status'];
  budget: number;
  actualSpending: number;
  paidSpending: number;
  unpaidSpending: number;
  remaining: number;
  utilizationPercent: number | null;
  isOverBudget: boolean;
}

export interface TravelAnalytics {
  totalTrips: number;
  upcomingTrips: number;
  ongoingTrips: number;
  completedTrips: number;
  undatedTrips: number;
  statusDistribution: TravelStatusDistributionItem[];
  totalTravelExpenses: number;
  totalTravelExpensesFormatted: string;
  paidTravelExpenses: number;
  unpaidTravelExpenses: number;
  allTimeTripExpenseTotal: number;
  totalTripBudget: number;
  totalTripBudgetFormatted: string;
  budgetVariance: number; // actual (all-time trip total) - totalTripBudget
  budgetUtilizationPercent: number | null;
  expenseByCategory: TravelCategorySpendingItem[];
  tripComparisons: TravelTripComparisonItem[];
  separateFromFinance: true;
  dataNote: string;
}

export function computeTravelAnalytics(
  trips: readonly TripItem[] = [],
  travelExpenses: readonly TravelExpense[] = [],
  range: DateRangeBounds = resolveDateRange('all_time'),
  todayISO: string = getTodayISO()
): TravelAnalytics {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();
  const sortedTrips = sortTripsByStartDate([...trips]);

  let upcomingTrips = 0;
  let ongoingTrips = 0;
  let completedTrips = 0;
  let undatedTrips = 0;
  let totalTripBudget = 0;

  const statusMap = new Map<TripItem['status'], { count: number; totalBudget: number }>([
    ['Dreaming', { count: 0, totalBudget: 0 }],
    ['Planning', { count: 0, totalBudget: 0 }],
    ['Booked', { count: 0, totalBudget: 0 }],
  ]);

  for (const trip of sortedTrips) {
    const budget = roundCurrency(nonNegativeFinite(trip.budget));
    totalTripBudget = roundCurrency(totalTripBudget + budget);

    const statusKey: TripItem['status'] =
      trip.status === 'Booked' || trip.status === 'Planning' || trip.status === 'Dreaming'
        ? trip.status
        : 'Dreaming';
    const sBucket = statusMap.get(statusKey)!;
    sBucket.count += 1;
    sBucket.totalBudget = roundCurrency(sBucket.totalBudget + budget);

    const dateStatus = getTripDateStatus(trip, safeToday);
    if (dateStatus.kind === 'upcoming') upcomingTrips += 1;
    else if (dateStatus.kind === 'ongoing') ongoingTrips += 1;
    else if (dateStatus.kind === 'completed') completedTrips += 1;
    else undatedTrips += 1;
  }

  // Expenses in selected date range (for spending breakdown & period totals)
  const rangedExpenses = travelExpenses.filter((exp) => isDateInRange(exp.date, range));
  let totalTravelExpenses = 0;
  let paidTravelExpenses = 0;
  let unpaidTravelExpenses = 0;
  const catMap = new Map<string, { amount: number; count: number }>();

  for (const exp of rangedExpenses) {
    const amt = roundCurrency(nonNegativeFinite(exp.amount));
    totalTravelExpenses = roundCurrency(totalTravelExpenses + amt);
    if (exp.isPaid) paidTravelExpenses = roundCurrency(paidTravelExpenses + amt);
    else unpaidTravelExpenses = roundCurrency(unpaidTravelExpenses + amt);

    const category = (exp.category || '').trim() || 'Other';
    const bucket = catMap.get(category) ?? { amount: 0, count: 0 };
    bucket.amount = roundCurrency(bucket.amount + amt);
    bucket.count += 1;
    catMap.set(category, bucket);
  }

  // Per-trip comparisons use ALL expenses belonging to each trip (so trip budget-vs-actual is always accurate)
  const expenseByTrip = new Map<string, { total: number; paid: number; unpaid: number }>();
  let allTimeTripExpenseTotal = 0;
  for (const exp of travelExpenses) {
    const amt = roundCurrency(nonNegativeFinite(exp.amount));
    allTimeTripExpenseTotal = roundCurrency(allTimeTripExpenseTotal + amt);
    const bucket = expenseByTrip.get(exp.tripId) ?? { total: 0, paid: 0, unpaid: 0 };
    bucket.total = roundCurrency(bucket.total + amt);
    if (exp.isPaid) bucket.paid = roundCurrency(bucket.paid + amt);
    else bucket.unpaid = roundCurrency(bucket.unpaid + amt);
    expenseByTrip.set(exp.tripId, bucket);
  }

  const tripComparisons: TravelTripComparisonItem[] = sortedTrips.map((trip) => {
    const budget = roundCurrency(nonNegativeFinite(trip.budget));
    const spent = expenseByTrip.get(trip.id) ?? { total: 0, paid: 0, unpaid: 0 };
    return {
      tripId: trip.id,
      destination: (trip.destination || '').trim() || 'Untitled Trip',
      status: trip.status,
      budget,
      actualSpending: spent.total,
      paidSpending: spent.paid,
      unpaidSpending: spent.unpaid,
      remaining: roundCurrency(budget - spent.total),
      utilizationPercent: budget > 0 ? round2((spent.total / budget) * 100) : null,
      isOverBudget: budget > 0 && spent.total > budget,
    };
  });

  const statusDistribution: TravelStatusDistributionItem[] = (
    ['Dreaming', 'Planning', 'Booked'] as TripItem['status'][]
  ).map((status) => ({
    status,
    count: statusMap.get(status)!.count,
    totalBudget: statusMap.get(status)!.totalBudget,
  }));

  const expenseByCategory: TravelCategorySpendingItem[] = Array.from(catMap.entries())
    .map(([category, b]) => ({
      category,
      amount: roundCurrency(b.amount),
      amountFormatted: formatINR(b.amount),
      count: b.count,
      sharePercent: safePercentOrZero(b.amount, totalTravelExpenses),
    }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));

  return {
    totalTrips: sortedTrips.length,
    upcomingTrips,
    ongoingTrips,
    completedTrips,
    undatedTrips,
    statusDistribution,
    totalTravelExpenses,
    totalTravelExpensesFormatted: formatINR(totalTravelExpenses),
    paidTravelExpenses,
    unpaidTravelExpenses,
    allTimeTripExpenseTotal,
    totalTripBudget,
    totalTripBudgetFormatted: formatINR(totalTripBudget),
    budgetVariance: roundCurrency(allTimeTripExpenseTotal - totalTripBudget),
    budgetUtilizationPercent:
      totalTripBudget > 0 ? round2((allTimeTripExpenseTotal / totalTripBudget) * 100) : null,
    expenseByCategory,
    tripComparisons,
    separateFromFinance: true,
    dataNote:
      'Travel expenses are tracked strictly separately from ordinary Finance transactions. Trip budget comparisons use all recorded expenses per trip.',
  };
}

// =============================================================================
// 9. Gamification & Garden Analytics (Honest Exact vs Approximate vs Undated XP)
// =============================================================================

export type GardenXPCategory =
  | 'task'
  | 'habit'
  | 'study'
  | 'goal'
  | 'workout'
  | 'reading'
  | 'journal'
  | 'other';

export type GardenEventDateAccuracy = 'exact' | 'approximate' | 'unavailable';

export interface ParsedGardenAwardEvent {
  eventKey: string;
  category: GardenXPCategory;
  xp: number;
  date: string | null; // YYYY-MM-DD when available
  dateAccuracy: GardenEventDateAccuracy;
  sourceLabel: string;
}

export interface GardenXPCategoryBreakdown {
  category: GardenXPCategory;
  xp: number;
  events: number;
  sharePercent: number;
}

export interface GardenXPTimelinePoint {
  date: string;
  totalXP: number;
  exactXP: number;
  approximateXP: number;
  events: number;
}

export interface GamificationAnalytics {
  currentXP: number;
  level: number;
  levelTitle: string;
  xpIntoLevel: number;
  xpNeededForNext: number;
  levelProgressPercent: number;
  dewDrops: number;
  wateringStreakDays: number;
  unlockedBadgesCount: number;
  totalBadgesCount: number;
  gardenSummary: {
    totalPlots: number;
    plantedPlots: number;
    bloomedPlots: number;
    restingPlots: number;
  };
  xpByCategory: GardenXPCategoryBreakdown[];
  xpTimeline: GardenXPTimelinePoint[];
  exactDatedXP: number;
  approximateDatedXP: number;
  undatedXP: number;
  isTimelineIncomplete: boolean;
  dataNote: string;
}

/**
 * Parses a single deduplicated garden event key into category, XP, and date accuracy.
 * Never fabricates timestamps for events that do not carry a reliable date.
 */
export function parseGardenAwardedEvent(
  eventKey: string,
  state?: Partial<PlannerState>
): ParsedGardenAwardEvent | null {
  const key = (eventKey || '').trim();
  if (!key) return null;

  const taskCompletedAt = new Map<string, string>();
  for (const t of state?.tasks ?? []) {
    const completedDate = normalizeAnalyticsISODate(t.completedAt);
    if (t.id && completedDate) {
      taskCompletedAt.set(t.id.trim(), completedDate);
    }
  }
  const workoutDate = new Map<string, string>();
  for (const w of state?.workouts ?? []) {
    if (w.id && isValidAnalyticsISODate(w.date)) {
      workoutDate.set(w.id.trim(), w.date.trim());
    }
  }

  if (key.startsWith('task:')) {
    const id = key.slice('task:'.length).trim();
    const d = taskCompletedAt.get(id) ?? null;
    return {
      eventKey: key,
      category: 'task',
      xp: GARDEN_XP_VALUES.task,
      date: d,
      dateAccuracy: d ? 'approximate' : 'unavailable',
      sourceLabel: 'Task completed',
    };
  }
  if (key.startsWith('habit:')) {
    const lastColon = key.lastIndexOf(':');
    const possibleDate = lastColon > 6 ? key.slice(lastColon + 1).trim() : '';
    const hasDate = isValidAnalyticsISODate(possibleDate);
    return {
      eventKey: key,
      category: 'habit',
      xp: GARDEN_XP_VALUES.habit,
      date: hasDate ? possibleDate : null,
      dateAccuracy: hasDate ? 'exact' : 'unavailable',
      sourceLabel: 'Habit check-in',
    };
  }
  if (key.startsWith('study:')) {
    const parts = key.split(':');
    const possibleDate = parts.length >= 4 ? parts[parts.length - 2].trim() : '';
    const hasDate = isValidAnalyticsISODate(possibleDate);
    return {
      eventKey: key,
      category: 'study',
      xp: GARDEN_XP_VALUES.study,
      date: hasDate ? possibleDate : null,
      dateAccuracy: hasDate ? 'exact' : 'unavailable',
      sourceLabel: 'Study focus block',
    };
  }
  if (key.startsWith('study_base:')) {
    return {
      eventKey: key,
      category: 'study',
      xp: GARDEN_XP_VALUES.study,
      date: null,
      dateAccuracy: 'unavailable',
      sourceLabel: 'Baseline study hours',
    };
  }
  if (key.startsWith('goal50:')) {
    return {
      eventKey: key,
      category: 'goal',
      xp: GARDEN_XP_VALUES.goal50,
      date: null,
      dateAccuracy: 'unavailable',
      sourceLabel: 'Goal 50% milestone',
    };
  }
  if (key.startsWith('goal100:')) {
    return {
      eventKey: key,
      category: 'goal',
      xp: GARDEN_XP_VALUES.goal100,
      date: null,
      dateAccuracy: 'unavailable',
      sourceLabel: 'Goal 100% completed',
    };
  }
  if (key.startsWith('workout:')) {
    const id = key.slice('workout:'.length).trim();
    const d = workoutDate.get(id) ?? null;
    return {
      eventKey: key,
      category: 'workout',
      xp: GARDEN_XP_VALUES.workout,
      date: d,
      dateAccuracy: d ? 'approximate' : 'unavailable',
      sourceLabel: 'Workout logged',
    };
  }
  if (key.startsWith('book:')) {
    return {
      eventKey: key,
      category: 'reading',
      xp: GARDEN_XP_VALUES.book,
      date: null,
      dateAccuracy: 'unavailable',
      sourceLabel: 'Book finished',
    };
  }
  if (key.startsWith('journal:')) {
    const possibleDate = key.slice('journal:'.length).trim();
    const hasDate = isValidAnalyticsISODate(possibleDate);
    return {
      eventKey: key,
      category: 'journal',
      xp: GARDEN_XP_VALUES.journal,
      date: hasDate ? possibleDate : null,
      dateAccuracy: hasDate ? 'exact' : 'unavailable',
      sourceLabel: 'Journal entry',
    };
  }

  return {
    eventKey: key,
    category: 'other',
    xp: 0,
    date: null,
    dateAccuracy: 'unavailable',
    sourceLabel: 'Other activity',
  };
}

export function computeGamificationAnalytics(
  gardenProgress: GardenProgress | null | undefined,
  state?: Partial<PlannerState>,
  range: DateRangeBounds = resolveDateRange('all_time'),
  todayISO: string = getTodayISO()
): GamificationAnalytics {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();
  const currentXP = Math.max(0, Math.floor(Number(gardenProgress?.xp) || 0));
  const levelInfo = getLevelProgress(currentXP);
  const plots = gardenProgress?.gardenPlots ?? [];
  const plantedPlots = plots.filter((p) => p.speciesId !== null).length;
  const bloomedPlots = plots.filter(
    (p) => p.speciesId !== null && getGrowthStageFromWater(p.waterCount) === 'bloom'
  ).length;
  const restingPlots = plots.filter((p) => isPlotResting(p, safeToday)).length;

  const categoryMap = new Map<GardenXPCategory, { xp: number; events: number }>();
  const timelineMap = new Map<string, GardenXPTimelinePoint>();
  let exactDatedXP = 0;
  let approximateDatedXP = 0;
  let undatedXP = 0;
  let categorizedTotalXP = 0;

  const seenKeys = new Set<string>();
  for (const rawKey of gardenProgress?.awardedEvents ?? []) {
    const parsed = parseGardenAwardedEvent(rawKey, state);
    if (!parsed || seenKeys.has(parsed.eventKey)) continue;
    seenKeys.add(parsed.eventKey);

    const catBucket = categoryMap.get(parsed.category) ?? { xp: 0, events: 0 };
    catBucket.xp += parsed.xp;
    catBucket.events += 1;
    categoryMap.set(parsed.category, catBucket);
    categorizedTotalXP += parsed.xp;

    if (parsed.date && parsed.dateAccuracy !== 'unavailable') {
      if (parsed.dateAccuracy === 'exact') exactDatedXP += parsed.xp;
      else approximateDatedXP += parsed.xp;

      if (isDateInRange(parsed.date, range)) {
        const point = timelineMap.get(parsed.date) ?? {
          date: parsed.date,
          totalXP: 0,
          exactXP: 0,
          approximateXP: 0,
          events: 0,
        };
        point.totalXP += parsed.xp;
        if (parsed.dateAccuracy === 'exact') point.exactXP += parsed.xp;
        else point.approximateXP += parsed.xp;
        point.events += 1;
        timelineMap.set(parsed.date, point);
      }
    } else {
      undatedXP += parsed.xp;
    }
  }

  const xpByCategory: GardenXPCategoryBreakdown[] = Array.from(categoryMap.entries())
    .map(([category, b]) => ({
      category,
      xp: b.xp,
      events: b.events,
      sharePercent: safePercentOrZero(b.xp, categorizedTotalXP),
    }))
    .sort((a, b) => b.xp - a.xp || a.category.localeCompare(b.category));

  const xpTimeline = Array.from(timelineMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  const isTimelineIncomplete = undatedXP > 0 || approximateDatedXP > 0;

  return {
    currentXP,
    level: levelInfo.level,
    levelTitle: levelInfo.title,
    xpIntoLevel: levelInfo.xpIntoLevel,
    xpNeededForNext: levelInfo.xpNeededForNext,
    levelProgressPercent: levelInfo.progressPercent,
    dewDrops: Math.max(0, Math.floor(Number(gardenProgress?.dewDrops) || 0)),
    wateringStreakDays: Math.max(0, Math.floor(Number(gardenProgress?.streakDays) || 0)),
    unlockedBadgesCount: (gardenProgress?.unlockedBadges ?? []).length,
    totalBadgesCount: BADGE_DEFINITIONS.length,
    gardenSummary: {
      totalPlots: plots.length || GARDEN_PLOT_COUNT,
      plantedPlots,
      bloomedPlots,
      restingPlots,
    },
    xpByCategory,
    xpTimeline,
    exactDatedXP,
    approximateDatedXP,
    undatedXP,
    isTimelineIncomplete,
    dataNote:
      'Only habit check-ins, live study blocks, and journal entries store exact award dates. Task and workout dates are joined from source records (approximate). Goal milestones, finished books, and baseline study blocks have no award timestamp and are reported as undatedXP.',
  };
}

// =============================================================================
// Combined Analytics Orchestrator (Read-Only, Non-Mutating)
// =============================================================================

export interface AllAnalyticsInput {
  state: PlannerState;
  financeBudgets?: readonly FinanceBudget[];
  studySessions?: readonly StudySessionRecord[];
  gardenProgress?: GardenProgress | null;
  preset?: AnalyticsDateRangePreset;
  range?: DateRangeBounds;
  selectedFinanceMonth?: string;
  todayISO?: string;
}

export interface AllAnalyticsResult {
  range: DateRangeBounds;
  todayISO: string;
  productivity: ProductivityAnalytics;
  study: StudyAnalytics;
  habits: HabitAnalytics;
  goals: GoalAnalytics;
  finance: FinanceAnalytics;
  health: HealthAnalytics;
  reading: ReadingAnalytics;
  travel: TravelAnalytics;
  gamification: GamificationAnalytics;
}

export function computeAllAnalytics(input: AllAnalyticsInput): AllAnalyticsResult {
  const todayISO = isValidAnalyticsISODate(input.todayISO)
    ? input.todayISO!.trim()
    : getTodayISO();
  const range = input.range ?? resolveDateRange(input.preset ?? 'last_30_days', todayISO);
  const { state } = input;

  return {
    range,
    todayISO,
    productivity: computeProductivityAnalytics(state.tasks, range, todayISO),
    study: computeStudyAnalytics(state.studySubjects, input.studySessions ?? [], range, todayISO),
    habits: computeHabitAnalytics(state.habits, range, todayISO),
    goals: computeGoalAnalytics(state.goals, todayISO),
    finance: computeFinanceAnalytics(state.financeEntries, input.financeBudgets ?? [], {
      range,
      selectedMonth: input.selectedFinanceMonth,
      legacyMonthlyBudget: state.monthlyBudget,
      todayISO,
    }),
    health: computeHealthAnalytics(state.healthLog, state.healthHistory, state.workouts, range, todayISO),
    reading: computeReadingAnalytics(state.books, state.readingGoal),
    travel: computeTravelAnalytics(state.trips, state.travelExpenses, range, todayISO),
    gamification: computeGamificationAnalytics(input.gardenProgress, state, range, todayISO),
  };
}
