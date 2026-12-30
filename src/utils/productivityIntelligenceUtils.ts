/**
 * Pure, local-first, deterministic Stage 5A Productivity Intelligence Engine.
 *
 * Guarantees:
 * - Zero side effects, zero mutations of caller-supplied records.
 * - Zero React, PlannerContext, localStorage, Supabase, or network calls.
 * - Narrow allowlisted input types: journals, private notes, travel, finance,
 *   and raw task/event/workout/study descriptions are never accepted or exposed.
 * - All date arithmetic uses UTC ISO helpers (safe across years, DST, and leap years).
 */

import type {
  CalendarEvent,
  GoalItem,
  HabitItem,
  NotificationSettings,
  Priority,
  TaskItem,
  TimeBlock,
} from '../types/planner';
import type { StudySessionRecord } from '../services/supabaseSync';
import {
  addDaysUTC,
  diffDaysISO,
  enumerateDatesInRange,
  filterValidStudySessions,
  formatWeekdayName,
  formatWeekdayShort,
  getMondayWeekStartISO,
  isStudyBreakRecord,
  isValidAnalyticsISODate,
  normalizeAnalyticsISODate,
} from './analyticsUtils';
import {
  minutesToTime24,
  parseDurationMinutes,
  parseTimeToMinutes,
} from './dateUtils';
import { normalizeTimeHHMM } from './reminderUtils';

// =============================================================================
// Shared Types, Defaults & Constants
// =============================================================================

export type DataConfidence = 'insufficient' | 'low' | 'moderate' | 'high';

export type WeekdayOrderIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Monday ... 6 = Sunday

const MONDAY_FIRST_DAYS: ReadonlyArray<{
  readonly orderIndex: WeekdayOrderIndex;
  readonly utcDay: number; // JS getUTCDay(): 0 = Sun, 1 = Mon, ...
  readonly name: string;
  readonly shortName: string;
}> = [
  { orderIndex: 0, utcDay: 1, name: 'Monday', shortName: 'Mon' },
  { orderIndex: 1, utcDay: 2, name: 'Tuesday', shortName: 'Tue' },
  { orderIndex: 2, utcDay: 3, name: 'Wednesday', shortName: 'Wed' },
  { orderIndex: 3, utcDay: 4, name: 'Thursday', shortName: 'Thu' },
  { orderIndex: 4, utcDay: 5, name: 'Friday', shortName: 'Fri' },
  { orderIndex: 5, utcDay: 6, name: 'Saturday', shortName: 'Sat' },
  { orderIndex: 6, utcDay: 0, name: 'Sunday', shortName: 'Sun' },
];

export const MINUTES_PER_DAY = 1440;

/**
 * Explicit, transparent estimation defaults used when records omit durations
 * or when sample thresholds are required for pattern claims.
 */
export const INTELLIGENCE_DEFAULTS = {
  /** Used when a CalendarEvent omits `endTime` or has an unparseable/equal `endTime`. */
  defaultEventDurationMinutes: 60,
  /** Minimum contiguous open window reported as a free slot. */
  minFreeSlotMinutes: 15,
  /** Assumed task durations by priority (TaskItem has no duration field). */
  assumedTaskDurationMinutes: {
    High: 60,
    Medium: 30,
    Low: 15,
  } as const satisfies Record<Priority, number>,
  /** Default number of days projected in computeWorkloadForecast. */
  defaultForecastHorizonDays: 7,
  /** Load ratio above which a day is flagged as moderately overloaded. */
  moderateOverloadRatio: 0.75,
  /** Load ratio above which a day is flagged as high overload risk. */
  highOverloadRatio: 0.9,
  /** Minimum valid non-break study sessions before declaring weekday patterns. */
  minStudySessionsForPattern: 5,
  /** Minimum sessions on a weekday before it can be named strongest. */
  minSessionsPerWeekday: 2,
  /** Minimum sessions with valid timestamps before naming a peak focus period. */
  minTimestampedSessionsForFocusPeriod: 5,
  /** Default trailing window for habit weekday analysis (8 full weeks). */
  defaultHabitLookbackDays: 56,
  /** Minimum tracked weekday opportunities before naming strongest/weakest day. */
  minHabitOpportunitiesPerWeekday: 2,
} as const;

// Narrow allowlisted inputs (strictly exclude journals, notes, travel, finance)
export type IntelligenceCalendarEvent = Pick<
  CalendarEvent,
  'id' | 'title' | 'date' | 'startTime' | 'endTime'
> & { readonly category?: string };

export type IntelligenceTimeBlock = Pick<
  TimeBlock,
  'id' | 'date' | 'time' | 'duration' | 'done'
> & { readonly title?: string };

export type IntelligenceTask = Pick<
  TaskItem,
  'id' | 'title' | 'priority' | 'dueDate' | 'dueTime' | 'completed' | 'completedAt'
> & { readonly category?: string };

export type IntelligenceHabit = Pick<
  HabitItem,
  'id' | 'title' | 'category' | 'targetDaysPerWeek' | 'completedDates' | 'createdAt'
>;

export type IntelligenceGoal = Pick<
  GoalItem,
  'id' | 'title' | 'category' | 'progress' | 'targetDate'
>;

/**
 * StudySessionRecord allowlist. `notes` is accepted solely as an optional input
 * so `isStudyBreakRecord` can exclude break logs internally; it is never read
 * into outputs or exposed anywhere.
 */
export type IntelligenceStudySession = Pick<
  StudySessionRecord,
  'id' | 'subjectId' | 'sessionDate' | 'durationMinutes' | 'sessionType' | 'completed'
> & {
  readonly createdAt?: string;
  readonly notes?: string;
};

export type IntelligenceQuietHours = Pick<
  NotificationSettings,
  'quietHoursStart' | 'quietHoursEnd'
>;

// =============================================================================
// Internal Pure Helpers
// =============================================================================

const ISO_TIMESTAMP_WITH_TIME_RE =
  /^\d{4}-\d{2}-\d{2}[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.\d{1,9})?)?(Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/;

function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function clampMinutes(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(value)));
}

function formatMinuteBoundary(minute: number): string {
  const clamped = clampMinutes(minute);
  if (clamped === MINUTES_PER_DAY) return '24:00';
  return minutesToTime24(clamped);
}

function getUTCDayFromISO(isoDate: string): number | null {
  if (!isValidAnalyticsISODate(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function toMondayOrderIndex(utcDay: number): WeekdayOrderIndex {
  return (utcDay === 0 ? 6 : utcDay - 1) as WeekdayOrderIndex;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Deterministically extracts a wall-clock hour (0–23) from an ISO-8601 timestamp.
 * Uses the literal hour present in the timestamp string (independent of runtime
 * host timezone). Date-only strings and malformed timestamps return null.
 */
function parseDeterministicHour(timestamp: string | undefined): number | null {
  if (!timestamp || typeof timestamp !== 'string') return null;
  const match = ISO_TIMESTAMP_WITH_TIME_RE.exec(timestamp.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  return hour;
}

// =============================================================================
// 1. Smart Daily Free-Slot Finder
// =============================================================================

export type BusyIntervalSource = 'event' | 'time_block' | 'quiet_hours';

export interface TimeInterval {
  readonly startMinutes: number;
  readonly endMinutes: number;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
}

export interface BusyInterval extends TimeInterval {
  readonly source: BusyIntervalSource;
  readonly sourceId?: string;
  readonly label: string;
  readonly carriedOverFromPreviousDay: boolean;
  readonly spansMidnight: boolean;
  readonly assumedDuration: boolean;
}

export interface ScheduleOverlapPair {
  readonly firstSource: Exclude<BusyIntervalSource, 'quiet_hours'>;
  readonly firstId?: string;
  readonly firstLabel: string;
  readonly secondSource: Exclude<BusyIntervalSource, 'quiet_hours'>;
  readonly secondId?: string;
  readonly secondLabel: string;
  readonly overlapStartMinutes: number;
  readonly overlapEndMinutes: number;
  readonly overlapStartTime: string;
  readonly overlapEndTime: string;
  readonly overlapMinutes: number;
}

export interface DailyFreeSlotsInput {
  readonly targetDate: string; // YYYY-MM-DD
  readonly events?: readonly IntelligenceCalendarEvent[];
  readonly timeBlocks?: readonly IntelligenceTimeBlock[];
  readonly quietHours?: IntelligenceQuietHours | null;
  /** Optional window start (HH:mm). Defaults to '00:00'. */
  readonly dayStartTime?: string;
  /** Optional window end (HH:mm or '24:00'). Defaults to '24:00'. */
  readonly dayEndTime?: string;
  /** Defaults to INTELLIGENCE_DEFAULTS.defaultEventDurationMinutes (60). */
  readonly defaultEventDurationMinutes?: number;
  /** Defaults to INTELLIGENCE_DEFAULTS.minFreeSlotMinutes (15). */
  readonly minFreeSlotMinutes?: number;
  /** Whether completed time blocks count as busy schedule slots. Defaults to true. */
  readonly includeCompletedTimeBlocks?: boolean;
}

export interface DailyFreeSlotsResult {
  readonly targetDate: string;
  readonly isValidDate: boolean;
  readonly windowStartMinutes: number;
  readonly windowEndMinutes: number;
  readonly windowDurationMinutes: number;
  readonly busyIntervals: BusyInterval[];
  readonly mergedBusyIntervals: TimeInterval[];
  readonly freeSlots: TimeInterval[];
  readonly overlappingCommitments: ScheduleOverlapPair[];
  readonly hasOverlaps: boolean;
  readonly totalCommitmentMinutes: number;
  readonly totalQuietMinutes: number;
  readonly totalBusyMinutes: number;
  readonly totalFreeMinutes: number;
  readonly longestFreeSlotMinutes: number;
  readonly assumptions: {
    readonly defaultEventDurationMinutes: number;
    readonly minFreeSlotMinutes: number;
    readonly includeCompletedTimeBlocks: boolean;
    readonly undatedTimeBlocksIgnored: boolean;
    readonly ignoredUndatedTimeBlockCount: number;
  };
}

function makeInterval(startMinutes: number, endMinutes: number): TimeInterval {
  const s = clampMinutes(startMinutes);
  const e = clampMinutes(endMinutes);
  return {
    startMinutes: s,
    endMinutes: e,
    startTime: formatMinuteBoundary(s),
    endTime: formatMinuteBoundary(e),
    durationMinutes: Math.max(0, e - s),
  };
}

function mergeIntervals(intervals: readonly TimeInterval[]): TimeInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals]
    .filter((iv) => iv.endMinutes > iv.startMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);
  if (sorted.length === 0) return [];

  const merged: TimeInterval[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.startMinutes <= prev.endMinutes) {
      merged[merged.length - 1] = makeInterval(
        prev.startMinutes,
        Math.max(prev.endMinutes, curr.endMinutes)
      );
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

function parseWindowBound(raw: string | undefined, fallback: number): number {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (trimmed === '24:00') return MINUTES_PER_DAY;
  const parsed = parseTimeToMinutes(trimmed);
  return parsed === null ? fallback : clampMinutes(parsed);
}

/**
 * Finds genuinely free, contiguous time slots for a single calendar date by
 * merging calendar events, date-matched time blocks, and optional quiet hours.
 * Correctly handles overlapping commitments, overnight quiet hours, and
 * midnight-crossing events/time blocks from both the target and previous day.
 */
export function findDailyFreeSlots(input: DailyFreeSlotsInput): DailyFreeSlotsResult {
  const defaultEventDurationMinutes = Math.max(
    1,
    Math.min(
      MINUTES_PER_DAY,
      Math.round(
        input.defaultEventDurationMinutes ?? INTELLIGENCE_DEFAULTS.defaultEventDurationMinutes
      )
    )
  );
  const minFreeSlotMinutes = Math.max(
    1,
    Math.round(input.minFreeSlotMinutes ?? INTELLIGENCE_DEFAULTS.minFreeSlotMinutes)
  );
  const includeCompletedTimeBlocks = input.includeCompletedTimeBlocks ?? true;

  const rawStart = parseWindowBound(input.dayStartTime, 0);
  const rawEnd = parseWindowBound(input.dayEndTime, MINUTES_PER_DAY);
  const windowStartMinutes = Math.min(rawStart, rawEnd);
  const windowEndMinutes = Math.max(rawStart, rawEnd);
  const windowDurationMinutes = Math.max(0, windowEndMinutes - windowStartMinutes);

  if (!isValidAnalyticsISODate(input.targetDate)) {
    return {
      targetDate: typeof input.targetDate === 'string' ? input.targetDate : '',
      isValidDate: false,
      windowStartMinutes,
      windowEndMinutes,
      windowDurationMinutes,
      busyIntervals: [],
      mergedBusyIntervals: [],
      freeSlots: [],
      overlappingCommitments: [],
      hasOverlaps: false,
      totalCommitmentMinutes: 0,
      totalQuietMinutes: 0,
      totalBusyMinutes: 0,
      totalFreeMinutes: 0,
      longestFreeSlotMinutes: 0,
      assumptions: {
        defaultEventDurationMinutes,
        minFreeSlotMinutes,
        includeCompletedTimeBlocks,
        undatedTimeBlocksIgnored: true,
        ignoredUndatedTimeBlockCount: 0,
      },
    };
  }

  const targetDate = input.targetDate.trim();
  const previousDate = addDaysUTC(targetDate, -1);
  const busyIntervals: BusyInterval[] = [];

  // 1. Calendar events (target date + overnight carryover from previous date)
  for (const ev of input.events ?? []) {
    if (!ev) continue;
    const evDate = normalizeAnalyticsISODate(ev.date);
    if (evDate !== targetDate && evDate !== previousDate) continue;

    const startMin = parseTimeToMinutes(ev.startTime);
    if (startMin === null) continue;
    const normalizedStart = startMin === MINUTES_PER_DAY ? 0 : startMin;

    const rawEndMin = ev.endTime ? parseTimeToMinutes(ev.endTime) : null;
    let assumedDuration = false;
    let spansMidnight = false;
    let endMin: number;

    if (rawEndMin === null || rawEndMin === normalizedStart) {
      assumedDuration = true;
      const computed = normalizedStart + defaultEventDurationMinutes;
      spansMidnight = computed > MINUTES_PER_DAY;
      endMin = computed;
    } else if (rawEndMin === 0 && normalizedStart > 0) {
      endMin = MINUTES_PER_DAY;
    } else if (rawEndMin === MINUTES_PER_DAY) {
      endMin = MINUTES_PER_DAY;
    } else if (rawEndMin < normalizedStart) {
      // Overnight event crossing midnight (e.g. 23:00 -> 01:30)
      spansMidnight = true;
      endMin = MINUTES_PER_DAY + rawEndMin;
    } else {
      endMin = rawEndMin;
    }

    const label = typeof ev.title === 'string' && ev.title.trim() ? ev.title.trim() : 'Calendar event';

    if (evDate === targetDate) {
      const clampedEnd = Math.min(MINUTES_PER_DAY, endMin);
      if (clampedEnd > normalizedStart) {
        busyIntervals.push({
          ...makeInterval(normalizedStart, clampedEnd),
          source: 'event',
          sourceId: ev.id,
          label,
          carriedOverFromPreviousDay: false,
          spansMidnight,
          assumedDuration,
        });
      }
    } else if (evDate === previousDate && endMin > MINUTES_PER_DAY) {
      const carryoverEnd = Math.min(MINUTES_PER_DAY, endMin - MINUTES_PER_DAY);
      if (carryoverEnd > 0) {
        busyIntervals.push({
          ...makeInterval(0, carryoverEnd),
          source: 'event',
          sourceId: ev.id,
          label,
          carriedOverFromPreviousDay: true,
          spansMidnight: true,
          assumedDuration,
        });
      }
    }
  }

  // 2. Date-matched time blocks (strictly ignore undated blocks)
  let ignoredUndatedTimeBlockCount = 0;
  for (const tb of input.timeBlocks ?? []) {
    if (!tb) continue;
    const tbDate = normalizeAnalyticsISODate(tb.date);
    if (!tbDate) {
      ignoredUndatedTimeBlockCount += 1;
      continue;
    }
    if (tbDate !== targetDate && tbDate !== previousDate) continue;
    if (!includeCompletedTimeBlocks && tb.done) continue;

    const startMin = parseTimeToMinutes(tb.time);
    if (startMin === null) continue;
    const normalizedStart = startMin === MINUTES_PER_DAY ? 0 : startMin;

    const dur = Math.max(1, Math.min(MINUTES_PER_DAY, parseDurationMinutes(tb.duration)));
    const endMin = normalizedStart + dur;
    const spansMidnight = endMin > MINUTES_PER_DAY;
    const label = typeof tb.title === 'string' && tb.title.trim() ? tb.title.trim() : 'Time block';

    if (tbDate === targetDate) {
      const clampedEnd = Math.min(MINUTES_PER_DAY, endMin);
      if (clampedEnd > normalizedStart) {
        busyIntervals.push({
          ...makeInterval(normalizedStart, clampedEnd),
          source: 'time_block',
          sourceId: tb.id,
          label,
          carriedOverFromPreviousDay: false,
          spansMidnight,
          assumedDuration: false,
        });
      }
    } else if (tbDate === previousDate && spansMidnight) {
      const carryoverEnd = Math.min(MINUTES_PER_DAY, endMin - MINUTES_PER_DAY);
      if (carryoverEnd > 0) {
        busyIntervals.push({
          ...makeInterval(0, carryoverEnd),
          source: 'time_block',
          sourceId: tb.id,
          label,
          carriedOverFromPreviousDay: true,
          spansMidnight: true,
          assumedDuration: false,
        });
      }
    }
  }

  // 3. Optional quiet hours (handles same-day and overnight windows such as 22:00 -> 07:00)
  const quietIntervals: TimeInterval[] = [];
  if (input.quietHours) {
    const startStr = normalizeTimeHHMM(input.quietHours.quietHoursStart);
    const endStr = normalizeTimeHHMM(input.quietHours.quietHoursEnd);
    if (startStr && endStr) {
      const qs = parseTimeToMinutes(startStr);
      const qe = parseTimeToMinutes(endStr);
      if (qs !== null && qe !== null && qs !== qe) {
        if (qs < qe) {
          const iv = makeInterval(qs, qe);
          quietIntervals.push(iv);
          busyIntervals.push({
            ...iv,
            source: 'quiet_hours',
            label: 'Quiet hours',
            carriedOverFromPreviousDay: false,
            spansMidnight: false,
            assumedDuration: false,
          });
        } else {
          // Overnight quiet window split cleanly at midnight
          if (qe > 0) {
            const earlyIv = makeInterval(0, qe);
            quietIntervals.push(earlyIv);
            busyIntervals.push({
              ...earlyIv,
              source: 'quiet_hours',
              label: 'Quiet hours',
              carriedOverFromPreviousDay: true,
              spansMidnight: true,
              assumedDuration: false,
            });
          }
          if (qs < MINUTES_PER_DAY) {
            const lateIv = makeInterval(qs, MINUTES_PER_DAY);
            quietIntervals.push(lateIv);
            busyIntervals.push({
              ...lateIv,
              source: 'quiet_hours',
              label: 'Quiet hours',
              carriedOverFromPreviousDay: false,
              spansMidnight: true,
              assumedDuration: false,
            });
          }
        }
      }
    }
  }

  // Sort copy of all busy intervals for predictable read-only output
  busyIntervals.sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes || a.source.localeCompare(b.source)
  );

  // Detect pairwise overlaps among actual commitments (events & time blocks)
  const commitments = busyIntervals.filter(
    (b): b is BusyInterval & { source: Exclude<BusyIntervalSource, 'quiet_hours'> } =>
      b.source !== 'quiet_hours'
  );
  const overlappingCommitments: ScheduleOverlapPair[] = [];
  for (let i = 0; i < commitments.length; i++) {
    for (let j = i + 1; j < commitments.length; j++) {
      const a = commitments[i];
      const b = commitments[j];
      if (b.startMinutes >= a.endMinutes) break;
      const overlapStart = Math.max(a.startMinutes, b.startMinutes);
      const overlapEnd = Math.min(a.endMinutes, b.endMinutes);
      if (overlapEnd > overlapStart) {
        overlappingCommitments.push({
          firstSource: a.source,
          firstId: a.sourceId,
          firstLabel: a.label,
          secondSource: b.source,
          secondId: b.sourceId,
          secondLabel: b.label,
          overlapStartMinutes: overlapStart,
          overlapEndMinutes: overlapEnd,
          overlapStartTime: formatMinuteBoundary(overlapStart),
          overlapEndTime: formatMinuteBoundary(overlapEnd),
          overlapMinutes: overlapEnd - overlapStart,
        });
      }
    }
  }

  // Clip busy intervals to requested window before merging and subtracting
  const clippedCommitments = commitments
    .map((iv) => ({
      start: Math.max(windowStartMinutes, iv.startMinutes),
      end: Math.min(windowEndMinutes, iv.endMinutes),
    }))
    .filter((iv) => iv.end > iv.start)
    .map((iv) => makeInterval(iv.start, iv.end));

  const clippedQuiet = quietIntervals
    .map((iv) => ({
      start: Math.max(windowStartMinutes, iv.startMinutes),
      end: Math.min(windowEndMinutes, iv.endMinutes),
    }))
    .filter((iv) => iv.end > iv.start)
    .map((iv) => makeInterval(iv.start, iv.end));

  const mergedCommitments = mergeIntervals(clippedCommitments);
  const mergedQuiet = mergeIntervals(clippedQuiet);
  const mergedBusyIntervals = mergeIntervals([...clippedCommitments, ...clippedQuiet]);

  // Compute free slots within [windowStartMinutes, windowEndMinutes]
  const freeSlots: TimeInterval[] = [];
  let cursor = windowStartMinutes;
  for (const busy of mergedBusyIntervals) {
    if (busy.startMinutes > cursor) {
      const gap = busy.startMinutes - cursor;
      if (gap >= minFreeSlotMinutes) {
        freeSlots.push(makeInterval(cursor, busy.startMinutes));
      }
    }
    cursor = Math.max(cursor, busy.endMinutes);
  }
  if (windowEndMinutes > cursor) {
    const tailGap = windowEndMinutes - cursor;
    if (tailGap >= minFreeSlotMinutes) {
      freeSlots.push(makeInterval(cursor, windowEndMinutes));
    }
  }

  const totalCommitmentMinutes = mergedCommitments.reduce((s, iv) => s + iv.durationMinutes, 0);
  const totalQuietMinutes = mergedQuiet.reduce((s, iv) => s + iv.durationMinutes, 0);
  const totalBusyMinutes = mergedBusyIntervals.reduce((s, iv) => s + iv.durationMinutes, 0);
  const totalFreeMinutes = freeSlots.reduce((s, iv) => s + iv.durationMinutes, 0);
  const longestFreeSlotMinutes = freeSlots.reduce((m, iv) => Math.max(m, iv.durationMinutes), 0);

  return {
    targetDate,
    isValidDate: true,
    windowStartMinutes,
    windowEndMinutes,
    windowDurationMinutes,
    busyIntervals,
    mergedBusyIntervals,
    freeSlots,
    overlappingCommitments,
    hasOverlaps: overlappingCommitments.length > 0,
    totalCommitmentMinutes,
    totalQuietMinutes,
    totalBusyMinutes,
    totalFreeMinutes,
    longestFreeSlotMinutes,
    assumptions: {
      defaultEventDurationMinutes,
      minFreeSlotMinutes,
      includeCompletedTimeBlocks,
      undatedTimeBlocksIgnored: true,
      ignoredUndatedTimeBlockCount,
    },
  };
}

// =============================================================================
// 2. Workload Forecasting Engine
// =============================================================================

export type OverloadRisk = 'none' | 'low' | 'moderate' | 'high' | 'overbooked';

export interface TaskDurationAssumptions {
  readonly High: number;
  readonly Medium: number;
  readonly Low: number;
}

export interface DailyWorkloadForecast {
  readonly date: string;
  readonly weekdayName: string;
  readonly dueTaskCount: number;
  readonly completedTaskCount: number;
  readonly pendingTaskCount: number;
  readonly pendingByPriority: Readonly<Record<Priority, number>>;
  /** Estimated minutes for pending tasks (strictly assumed from priority defaults). */
  readonly estimatedTaskMinutes: number;
  readonly durationAssumed: true;
  readonly scheduledCommitmentMinutes: number;
  readonly freeMinutes: number;
  /** estimatedTaskMinutes / freeMinutes, or null when freeMinutes is 0 with pending work. */
  readonly loadRatio: number | null;
  readonly overloadRisk: OverloadRisk;
  readonly hasScheduleOverlaps: boolean;
}

export interface WorkloadForecastInput {
  readonly startDate: string; // YYYY-MM-DD (typically todayISO)
  readonly horizonDays?: number; // 1–31, defaults to 7
  readonly tasks?: readonly IntelligenceTask[];
  readonly events?: readonly IntelligenceCalendarEvent[];
  readonly timeBlocks?: readonly IntelligenceTimeBlock[];
  readonly quietHours?: IntelligenceQuietHours | null;
  readonly dayStartTime?: string;
  readonly dayEndTime?: string;
  readonly assumedTaskDurations?: Partial<TaskDurationAssumptions>;
  readonly defaultEventDurationMinutes?: number;
  readonly minFreeSlotMinutes?: number;
}

export interface WorkloadForecastResult {
  readonly startDate: string;
  readonly endDate: string;
  readonly horizonDays: number;
  readonly isValidStartDate: boolean;
  readonly assumedTaskDurations: TaskDurationAssumptions;
  readonly durationAssumptionNote: string;
  readonly overdueSummary: {
    readonly count: number;
    readonly byPriority: Readonly<Record<Priority, number>>;
    readonly estimatedMinutes: number;
    readonly durationAssumed: true;
    readonly pressure: 'none' | 'low' | 'moderate' | 'high';
  };
  readonly days: DailyWorkloadForecast[];
  readonly totalPendingTasks: number;
  readonly totalEstimatedTaskMinutes: number;
  readonly totalScheduledCommitmentMinutes: number;
  readonly totalFreeMinutes: number;
  readonly overloadedDayCount: number;
  readonly peakDay: DailyWorkloadForecast | null;
}

function resolvePriorityDuration(
  priority: Priority,
  durations: TaskDurationAssumptions
): number {
  if (priority === 'High') return durations.High;
  if (priority === 'Low') return durations.Low;
  return durations.Medium;
}

function classifyOverloadRisk(
  estimatedTaskMinutes: number,
  freeMinutes: number
): { loadRatio: number | null; risk: OverloadRisk } {
  if (estimatedTaskMinutes <= 0) {
    return { loadRatio: 0, risk: 'none' };
  }
  if (freeMinutes <= 0) {
    return { loadRatio: null, risk: 'overbooked' };
  }
  const ratio = roundTo(estimatedTaskMinutes / freeMinutes, 2);
  if (ratio > 1) return { loadRatio: ratio, risk: 'overbooked' };
  if (ratio >= INTELLIGENCE_DEFAULTS.highOverloadRatio) return { loadRatio: ratio, risk: 'high' };
  if (ratio >= INTELLIGENCE_DEFAULTS.moderateOverloadRatio) return { loadRatio: ratio, risk: 'moderate' };
  return { loadRatio: ratio, risk: 'low' };
}

/**
 * Forecasts daily workload across a multi-day horizon by combining pending task
 * load (using explicitly labeled priority-based assumed durations) with actual
 * scheduled commitments and available free time from `findDailyFreeSlots`.
 */
export function computeWorkloadForecast(
  input: WorkloadForecastInput
): WorkloadForecastResult {
  const assumedTaskDurations: TaskDurationAssumptions = {
    High: Math.max(
      1,
      Math.round(
        input.assumedTaskDurations?.High ?? INTELLIGENCE_DEFAULTS.assumedTaskDurationMinutes.High
      )
    ),
    Medium: Math.max(
      1,
      Math.round(
        input.assumedTaskDurations?.Medium ?? INTELLIGENCE_DEFAULTS.assumedTaskDurationMinutes.Medium
      )
    ),
    Low: Math.max(
      1,
      Math.round(
        input.assumedTaskDurations?.Low ?? INTELLIGENCE_DEFAULTS.assumedTaskDurationMinutes.Low
      )
    ),
  };

  const horizonDays = Math.max(
    1,
    Math.min(31, Math.round(input.horizonDays ?? INTELLIGENCE_DEFAULTS.defaultForecastHorizonDays))
  );

  const durationAssumptionNote = `Task durations are assumed defaults (High: ${assumedTaskDurations.High}m, Medium: ${assumedTaskDurations.Medium}m, Low: ${assumedTaskDurations.Low}m) because task records do not store estimated durations.`;

  if (!isValidAnalyticsISODate(input.startDate)) {
    return {
      startDate: typeof input.startDate === 'string' ? input.startDate : '',
      endDate: '',
      horizonDays,
      isValidStartDate: false,
      assumedTaskDurations,
      durationAssumptionNote,
      overdueSummary: {
        count: 0,
        byPriority: { High: 0, Medium: 0, Low: 0 },
        estimatedMinutes: 0,
        durationAssumed: true,
        pressure: 'none',
      },
      days: [],
      totalPendingTasks: 0,
      totalEstimatedTaskMinutes: 0,
      totalScheduledCommitmentMinutes: 0,
      totalFreeMinutes: 0,
      overloadedDayCount: 0,
      peakDay: null,
    };
  }

  const startDate = input.startDate.trim();
  const endDate = addDaysUTC(startDate, horizonDays - 1);
  const dates = enumerateDatesInRange(startDate, endDate, 31);

  const overdueByPriority: Record<Priority, number> = { High: 0, Medium: 0, Low: 0 };
  let overdueCount = 0;
  let overdueEstimatedMinutes = 0;

  const tasksByDate = new Map<string, IntelligenceTask[]>();
  for (const task of input.tasks ?? []) {
    if (!task) continue;
    const due = normalizeAnalyticsISODate(task.dueDate);
    if (!due) continue;

    if (due < startDate) {
      if (!task.completed) {
        overdueCount += 1;
        overdueByPriority[task.priority] = (overdueByPriority[task.priority] ?? 0) + 1;
        overdueEstimatedMinutes += resolvePriorityDuration(task.priority, assumedTaskDurations);
      }
      continue;
    }
    if (due > endDate) continue;

    const bucket = tasksByDate.get(due) ?? [];
    bucket.push(task);
    tasksByDate.set(due, bucket);
  }

  const overduePressure: WorkloadForecastResult['overdueSummary']['pressure'] =
    overdueCount === 0
      ? 'none'
      : overdueByPriority.High >= 3 || overdueCount >= 6
        ? 'high'
        : overdueByPriority.High >= 1 || overdueCount >= 3
          ? 'moderate'
          : 'low';

  const days: DailyWorkloadForecast[] = dates.map((date) => {
    const dayTasks = tasksByDate.get(date) ?? [];
    const pendingByPriority: Record<Priority, number> = { High: 0, Medium: 0, Low: 0 };
    let completedTaskCount = 0;
    let pendingTaskCount = 0;
    let estimatedTaskMinutes = 0;

    for (const t of dayTasks) {
      if (t.completed) {
        completedTaskCount += 1;
      } else {
        pendingTaskCount += 1;
        pendingByPriority[t.priority] = (pendingByPriority[t.priority] ?? 0) + 1;
        estimatedTaskMinutes += resolvePriorityDuration(t.priority, assumedTaskDurations);
      }
    }

    const schedule = findDailyFreeSlots({
      targetDate: date,
      events: input.events,
      timeBlocks: input.timeBlocks,
      quietHours: input.quietHours,
      dayStartTime: input.dayStartTime,
      dayEndTime: input.dayEndTime,
      defaultEventDurationMinutes: input.defaultEventDurationMinutes,
      minFreeSlotMinutes: input.minFreeSlotMinutes,
    });

    const { loadRatio, risk } = classifyOverloadRisk(
      estimatedTaskMinutes,
      schedule.totalFreeMinutes
    );

    return {
      date,
      weekdayName: formatWeekdayName(date),
      dueTaskCount: dayTasks.length,
      completedTaskCount,
      pendingTaskCount,
      pendingByPriority,
      estimatedTaskMinutes,
      durationAssumed: true,
      scheduledCommitmentMinutes: schedule.totalCommitmentMinutes,
      freeMinutes: schedule.totalFreeMinutes,
      loadRatio,
      overloadRisk: risk,
      hasScheduleOverlaps: schedule.hasOverlaps,
    };
  });

  const totalPendingTasks = days.reduce((s, d) => s + d.pendingTaskCount, 0);
  const totalEstimatedTaskMinutes = days.reduce((s, d) => s + d.estimatedTaskMinutes, 0);
  const totalScheduledCommitmentMinutes = days.reduce(
    (s, d) => s + d.scheduledCommitmentMinutes,
    0
  );
  const totalFreeMinutes = days.reduce((s, d) => s + d.freeMinutes, 0);
  const overloadedDayCount = days.filter(
    (d) => d.overloadRisk === 'moderate' || d.overloadRisk === 'high' || d.overloadRisk === 'overbooked'
  ).length;

  let peakDay: DailyWorkloadForecast | null = null;
  for (const d of days) {
    if (d.estimatedTaskMinutes <= 0) continue;
    if (
      !peakDay ||
      d.estimatedTaskMinutes > peakDay.estimatedTaskMinutes ||
      (d.estimatedTaskMinutes === peakDay.estimatedTaskMinutes && d.freeMinutes < peakDay.freeMinutes)
    ) {
      peakDay = d;
    }
  }

  return {
    startDate,
    endDate,
    horizonDays,
    isValidStartDate: true,
    assumedTaskDurations,
    durationAssumptionNote,
    overdueSummary: {
      count: overdueCount,
      byPriority: overdueByPriority,
      estimatedMinutes: overdueEstimatedMinutes,
      durationAssumed: true,
      pressure: overduePressure,
    },
    days,
    totalPendingTasks,
    totalEstimatedTaskMinutes,
    totalScheduledCommitmentMinutes,
    totalFreeMinutes,
    overloadedDayCount,
    peakDay,
  };
}

// =============================================================================
// 3. Pomodoro & Focus Pattern Analyzer
// =============================================================================

export type FocusPeriodKey = 'morning' | 'afternoon' | 'evening' | 'night';

export interface FocusPeriodStat {
  readonly period: FocusPeriodKey;
  readonly label: string;
  readonly sessionCount: number;
  readonly totalMinutes: number;
  readonly sharePercent: number;
}

export interface StudyDurationBucket {
  readonly bucket: '<20m' | '20-30m' | '31-50m' | '51-90m' | '>90m';
  readonly sessionCount: number;
  readonly totalMinutes: number;
  readonly sharePercent: number;
}

export interface StudyWeekdayPattern {
  readonly orderIndex: WeekdayOrderIndex;
  readonly weekdayName: string;
  readonly shortName: string;
  readonly sessionCount: number;
  readonly totalMinutes: number;
  readonly averageMinutes: number;
  readonly meetsThreshold: boolean;
}

export interface PomodoroPatternsInput {
  readonly studySessions?: readonly IntelligenceStudySession[];
  readonly startDate?: string;
  readonly endDate?: string;
  readonly minSessionsForPattern?: number;
  readonly minSessionsPerWeekday?: number;
  readonly minTimestampedSessionsForFocusPeriod?: number;
}

export interface PomodoroPatternsResult {
  readonly totalValidSessions: number;
  readonly excludedSessionCount: number;
  readonly focusSessionCount: number;
  readonly studyLogCount: number;
  readonly totalFocusMinutes: number;
  readonly averageSessionMinutes: number;
  readonly medianSessionMinutes: number | null;
  readonly durationBuckets: StudyDurationBucket[];
  readonly weekdayPatterns: StudyWeekdayPattern[];
  readonly strongestWeekday: StudyWeekdayPattern | null;
  readonly focusPeriods: FocusPeriodStat[];
  readonly timestampedSessionCount: number;
  readonly missingOrInvalidTimestampCount: number;
  readonly hasReliableTimeOfDayData: boolean;
  readonly peakFocusPeriod: FocusPeriodStat | null;
  readonly confidence: DataConfidence;
  readonly thresholds: {
    readonly minSessionsForPattern: number;
    readonly minSessionsPerWeekday: number;
    readonly minTimestampedSessionsForFocusPeriod: number;
  };
  readonly dataNote: string;
}

function classifyFocusPeriod(hour: number): FocusPeriodKey {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

const FOCUS_PERIOD_META: ReadonlyArray<{ readonly period: FocusPeriodKey; readonly label: string }> = [
  { period: 'morning', label: 'Morning (05:00–11:59)' },
  { period: 'afternoon', label: 'Afternoon (12:00–16:59)' },
  { period: 'evening', label: 'Evening (17:00–20:59)' },
  { period: 'night', label: 'Night (21:00–04:59)' },
];

function classifyDurationBucket(minutes: number): StudyDurationBucket['bucket'] {
  if (minutes < 20) return '<20m';
  if (minutes <= 30) return '20-30m';
  if (minutes <= 50) return '31-50m';
  if (minutes <= 90) return '51-90m';
  return '>90m';
}

const DURATION_BUCKET_ORDER: ReadonlyArray<StudyDurationBucket['bucket']> = [
  '<20m',
  '20-30m',
  '31-50m',
  '51-90m',
  '>90m',
];

/**
 * Analyzes valid completed study/Pomodoro sessions to uncover weekday rhythms,
 * session duration distributions, and deterministic focus periods while
 * enforcing minimum sample thresholds and excluding break records.
 */
export function analyzePomodoroPatterns(
  input: PomodoroPatternsInput
): PomodoroPatternsResult {
  const minSessionsForPattern = Math.max(
    1,
    Math.round(input.minSessionsForPattern ?? INTELLIGENCE_DEFAULTS.minStudySessionsForPattern)
  );
  const minSessionsPerWeekday = Math.max(
    1,
    Math.round(input.minSessionsPerWeekday ?? INTELLIGENCE_DEFAULTS.minSessionsPerWeekday)
  );
  const minTimestampedSessionsForFocusPeriod = Math.max(
    1,
    Math.round(
      input.minTimestampedSessionsForFocusPeriod ??
        INTELLIGENCE_DEFAULTS.minTimestampedSessionsForFocusPeriod
    )
  );

  const rawList = input.studySessions ?? [];

  // Normalize optional notes strictly for break-record filtering inside analyticsUtils
  const adaptedForFilter: StudySessionRecord[] = rawList
    .filter((s): s is IntelligenceStudySession => Boolean(s))
    .map((s) => ({
      id: typeof s.id === 'string' ? s.id : '',
      subjectId: typeof s.subjectId === 'string' ? s.subjectId : 'unassigned',
      sessionDate: typeof s.sessionDate === 'string' ? s.sessionDate : '',
      durationMinutes: Number(s.durationMinutes),
      sessionType: s.sessionType === 'Study Log' ? 'Study Log' : 'Focus',
      notes: typeof s.notes === 'string' && isStudyBreakRecord({ notes: s.notes }) ? '[break]' : '',
      createdAt: typeof s.createdAt === 'string' ? s.createdAt : '',
      completed: s.completed !== false,
    }));

  const rangeBounds =
    isValidAnalyticsISODate(input.startDate) && isValidAnalyticsISODate(input.endDate)
      ? {
          preset: 'all_time' as const,
          startDate: input.startDate,
          endDate: input.endDate,
          label: `${input.startDate} – ${input.endDate}`,
        }
      : null;

  // filterValidStudySessions deduplicates by id, drops <=0 durations, break logs, and out-of-range rows
  const validSessions = filterValidStudySessions(adaptedForFilter, rangeBounds).filter(
    (s) => s.completed !== false
  );
  const excludedSessionCount = Math.max(0, rawList.length - validSessions.length);

  let focusSessionCount = 0;
  let studyLogCount = 0;
  let totalFocusMinutes = 0;
  const durations: number[] = [];

  const bucketMap = new Map<StudyDurationBucket['bucket'], { count: number; minutes: number }>();
  for (const key of DURATION_BUCKET_ORDER) {
    bucketMap.set(key, { count: 0, minutes: 0 });
  }

  const weekdayMap = new Map<WeekdayOrderIndex, { count: number; minutes: number }>();
  for (const day of MONDAY_FIRST_DAYS) {
    weekdayMap.set(day.orderIndex, { count: 0, minutes: 0 });
  }

  const periodMap = new Map<FocusPeriodKey, { count: number; minutes: number }>();
  for (const meta of FOCUS_PERIOD_META) {
    periodMap.set(meta.period, { count: 0, minutes: 0 });
  }

  let timestampedSessionCount = 0;
  let missingOrInvalidTimestampCount = 0;

  for (const s of validSessions) {
    const mins = Math.round(s.durationMinutes);
    totalFocusMinutes += mins;
    durations.push(mins);
    if (s.sessionType === 'Focus') focusSessionCount += 1;
    else studyLogCount += 1;

    const bucketKey = classifyDurationBucket(mins);
    const b = bucketMap.get(bucketKey)!;
    b.count += 1;
    b.minutes += mins;

    const utcDay = getUTCDayFromISO(s.sessionDate);
    if (utcDay !== null) {
      const wIdx = toMondayOrderIndex(utcDay);
      const w = weekdayMap.get(wIdx)!;
      w.count += 1;
      w.minutes += mins;
    }

    const hour = parseDeterministicHour(s.createdAt);
    if (hour !== null) {
      timestampedSessionCount += 1;
      const pk = classifyFocusPeriod(hour);
      const p = periodMap.get(pk)!;
      p.count += 1;
      p.minutes += mins;
    } else {
      missingOrInvalidTimestampCount += 1;
    }
  }

  const totalValidSessions = validSessions.length;
  const averageSessionMinutes =
    totalValidSessions > 0 ? roundTo(totalFocusMinutes / totalValidSessions, 1) : 0;
  const medianSessionMinutes = median(durations);

  const durationBuckets: StudyDurationBucket[] = DURATION_BUCKET_ORDER.map((bucket) => {
    const stat = bucketMap.get(bucket)!;
    return {
      bucket,
      sessionCount: stat.count,
      totalMinutes: stat.minutes,
      sharePercent:
        totalValidSessions > 0 ? Math.round((stat.count / totalValidSessions) * 100) : 0,
    };
  });

  const weekdayPatterns: StudyWeekdayPattern[] = MONDAY_FIRST_DAYS.map((day) => {
    const stat = weekdayMap.get(day.orderIndex)!;
    return {
      orderIndex: day.orderIndex,
      weekdayName: day.name,
      shortName: day.shortName,
      sessionCount: stat.count,
      totalMinutes: stat.minutes,
      averageMinutes: stat.count > 0 ? roundTo(stat.minutes / stat.count, 1) : 0,
      meetsThreshold: stat.count >= minSessionsPerWeekday,
    };
  });

  const eligibleWeekdays =
    totalValidSessions >= minSessionsForPattern
      ? weekdayPatterns.filter((w) => w.meetsThreshold)
      : [];
  let strongestWeekday: StudyWeekdayPattern | null = null;
  for (const w of eligibleWeekdays) {
    if (
      !strongestWeekday ||
      w.totalMinutes > strongestWeekday.totalMinutes ||
      (w.totalMinutes === strongestWeekday.totalMinutes && w.sessionCount > strongestWeekday.sessionCount)
    ) {
      strongestWeekday = w;
    }
  }

  const focusPeriods: FocusPeriodStat[] = FOCUS_PERIOD_META.map((meta) => {
    const stat = periodMap.get(meta.period)!;
    return {
      period: meta.period,
      label: meta.label,
      sessionCount: stat.count,
      totalMinutes: stat.minutes,
      sharePercent:
        timestampedSessionCount > 0 ? Math.round((stat.count / timestampedSessionCount) * 100) : 0,
    };
  });

  const hasReliableTimeOfDayData = timestampedSessionCount >= minTimestampedSessionsForFocusPeriod;
  let peakFocusPeriod: FocusPeriodStat | null = null;
  if (hasReliableTimeOfDayData) {
    for (const p of focusPeriods) {
      if (p.sessionCount === 0) continue;
      if (
        !peakFocusPeriod ||
        p.totalMinutes > peakFocusPeriod.totalMinutes ||
        (p.totalMinutes === peakFocusPeriod.totalMinutes && p.sessionCount > peakFocusPeriod.sessionCount)
      ) {
        peakFocusPeriod = p;
      }
    }
  }

  const confidence: DataConfidence =
    totalValidSessions < minSessionsForPattern
      ? 'insufficient'
      : totalValidSessions < 12
        ? 'low'
        : totalValidSessions < 25
          ? 'moderate'
          : 'high';

  const dataNote =
    totalValidSessions === 0
      ? 'No valid study sessions available for pattern analysis.'
      : totalValidSessions < minSessionsForPattern
        ? `Only ${totalValidSessions} valid session${totalValidSessions === 1 ? '' : 's'} recorded (need at least ${minSessionsForPattern} for weekday patterns).`
        : !hasReliableTimeOfDayData
          ? `${timestampedSessionCount} session${timestampedSessionCount === 1 ? '' : 's'} include valid timestamps (need ${minTimestampedSessionsForFocusPeriod} to identify a peak focus period).`
          : 'Patterns are computed deterministically from valid non-break sessions and literal ISO timestamp hours.';

  return {
    totalValidSessions,
    excludedSessionCount,
    focusSessionCount,
    studyLogCount,
    totalFocusMinutes,
    averageSessionMinutes,
    medianSessionMinutes,
    durationBuckets,
    weekdayPatterns,
    strongestWeekday,
    focusPeriods,
    timestampedSessionCount,
    missingOrInvalidTimestampCount,
    hasReliableTimeOfDayData,
    peakFocusPeriod,
    confidence,
    thresholds: {
      minSessionsForPattern,
      minSessionsPerWeekday,
      minTimestampedSessionsForFocusPeriod,
    },
    dataNote,
  };
}

// =============================================================================
// 4. Habit Weekday Intelligence
// =============================================================================

export interface HabitWeekdayStat {
  readonly orderIndex: WeekdayOrderIndex;
  readonly weekdayName: string;
  readonly shortName: string;
  readonly opportunities: number;
  readonly completions: number;
  readonly completionRatePercent: number | null;
  readonly meetsThreshold: boolean;
}

export interface HabitWeekdaySummary {
  readonly habitId: string;
  readonly title: string;
  readonly category: string;
  readonly targetDaysPerWeek: number;
  readonly effectiveStartDate: string | null;
  readonly totalTrackedDays: number;
  readonly totalCompletions: number;
  readonly overallRatePercent: number | null;
  readonly weeklyTargetRatePercent: number | null;
  readonly weekdays: HabitWeekdayStat[];
  readonly strongestWeekday: HabitWeekdayStat | null;
  readonly weakestWeekday: HabitWeekdayStat | null;
  readonly confidence: DataConfidence;
}

export interface HabitWeekdayInput {
  readonly habits?: readonly IntelligenceHabit[];
  readonly todayISO: string;
  readonly lookbackDays?: number; // clamped 7–366, defaults to 56
  readonly minOpportunitiesPerWeekday?: number; // defaults to 2
}

export interface HabitWeekdayIntelligenceResult {
  readonly windowStartDate: string;
  readonly windowEndDate: string;
  readonly lookbackDays: number;
  readonly isValidDate: boolean;
  readonly totalHabits: number;
  readonly perHabit: HabitWeekdaySummary[];
  readonly overallWeekdays: HabitWeekdayStat[];
  readonly overallStrongestWeekday: HabitWeekdayStat | null;
  readonly overallWeakestWeekday: HabitWeekdayStat | null;
  readonly minOpportunitiesPerWeekday: number;
  readonly dataNote: string;
}

function pickStrongestAndWeakest(
  weekdays: readonly HabitWeekdayStat[]
): { strongest: HabitWeekdayStat | null; weakest: HabitWeekdayStat | null } {
  const eligible = weekdays.filter((w) => w.meetsThreshold && w.completionRatePercent !== null);
  if (eligible.length < 2) {
    return { strongest: null, weakest: null };
  }

  let strongest = eligible[0];
  let weakest = eligible[0];
  for (let i = 1; i < eligible.length; i++) {
    const curr = eligible[i];
    if (
      (curr.completionRatePercent ?? 0) > (strongest.completionRatePercent ?? 0) ||
      ((curr.completionRatePercent ?? 0) === (strongest.completionRatePercent ?? 0) &&
        curr.completions > strongest.completions)
    ) {
      strongest = curr;
    }
    if (
      (curr.completionRatePercent ?? 0) < (weakest.completionRatePercent ?? 0) ||
      ((curr.completionRatePercent ?? 0) === (weakest.completionRatePercent ?? 0) &&
        curr.opportunities > weakest.opportunities)
    ) {
      weakest = curr;
    }
  }

  if (strongest.completionRatePercent === weakest.completionRatePercent) {
    return { strongest: null, weakest: null };
  }
  return { strongest, weakest };
}

/**
 * Calculates Monday–Sunday habit completion intelligence while strictly
 * respecting each habit's `createdAt` lower bound so newly created habits are
 * never penalized for days before they existed.
 */
export function analyzeHabitWeekdays(
  input: HabitWeekdayInput
): HabitWeekdayIntelligenceResult {
  const lookbackDays = Math.max(
    7,
    Math.min(366, Math.round(input.lookbackDays ?? INTELLIGENCE_DEFAULTS.defaultHabitLookbackDays))
  );
  const minOpportunitiesPerWeekday = Math.max(
    1,
    Math.round(
      input.minOpportunitiesPerWeekday ?? INTELLIGENCE_DEFAULTS.minHabitOpportunitiesPerWeekday
    )
  );

  const emptyWeekdays: HabitWeekdayStat[] = MONDAY_FIRST_DAYS.map((d) => ({
    orderIndex: d.orderIndex,
    weekdayName: d.name,
    shortName: d.shortName,
    opportunities: 0,
    completions: 0,
    completionRatePercent: null,
    meetsThreshold: false,
  }));

  if (!isValidAnalyticsISODate(input.todayISO)) {
    return {
      windowStartDate: '',
      windowEndDate: typeof input.todayISO === 'string' ? input.todayISO : '',
      lookbackDays,
      isValidDate: false,
      totalHabits: 0,
      perHabit: [],
      overallWeekdays: emptyWeekdays,
      overallStrongestWeekday: null,
      overallWeakestWeekday: null,
      minOpportunitiesPerWeekday,
      dataNote: 'Invalid reference date supplied for habit weekday analysis.',
    };
  }

  const windowEndDate = input.todayISO.trim();
  const windowStartDate = addDaysUTC(windowEndDate, -(lookbackDays - 1));

  const overallCounts = MONDAY_FIRST_DAYS.map(() => ({ opportunities: 0, completions: 0 }));
  const perHabit: HabitWeekdaySummary[] = [];

  for (const habit of input.habits ?? []) {
    if (!habit || typeof habit.id !== 'string') continue;

    const safeTarget = Math.max(1, Math.min(7, Math.round(Number(habit.targetDaysPerWeek) || 1)));
    const createdDate = normalizeAnalyticsISODate(habit.createdAt);
    const completionSet = new Set<string>();
    for (const rawDate of habit.completedDates ?? []) {
      const normalized = normalizeAnalyticsISODate(rawDate);
      if (normalized && normalized <= windowEndDate) {
        completionSet.add(normalized);
      }
    }

    // Start from max(windowStartDate, createdDate) unless a habit has earlier valid completions
    let effectiveStart = windowStartDate;
    if (createdDate && createdDate > windowStartDate) {
      effectiveStart = createdDate;
    }

    const habitCounts = MONDAY_FIRST_DAYS.map(() => ({ opportunities: 0, completions: 0 }));
    const effectiveDates =
      effectiveStart <= windowEndDate
        ? enumerateDatesInRange(effectiveStart, windowEndDate, 366)
        : [];

    let totalCompletions = 0;
    for (const date of effectiveDates) {
      const utcDay = getUTCDayFromISO(date);
      if (utcDay === null) continue;
      const wIdx = toMondayOrderIndex(utcDay);
      habitCounts[wIdx].opportunities += 1;
      overallCounts[wIdx].opportunities += 1;
      if (completionSet.has(date)) {
        habitCounts[wIdx].completions += 1;
        overallCounts[wIdx].completions += 1;
        totalCompletions += 1;
      }
    }

    const totalTrackedDays = effectiveDates.length;
    const weekdays: HabitWeekdayStat[] = MONDAY_FIRST_DAYS.map((day, idx) => {
      const { opportunities, completions } = habitCounts[idx];
      return {
        orderIndex: day.orderIndex,
        weekdayName: day.name,
        shortName: day.shortName,
        opportunities,
        completions,
        completionRatePercent:
          opportunities > 0 ? Math.round((completions / opportunities) * 100) : null,
        meetsThreshold: opportunities >= minOpportunitiesPerWeekday,
      };
    });

    const { strongest, weakest } = pickStrongestAndWeakest(weekdays);
    const overallRatePercent =
      totalTrackedDays > 0 ? Math.round((totalCompletions / totalTrackedDays) * 100) : null;

    const weeksTracked = totalTrackedDays / 7;
    const expectedCompletions = weeksTracked * safeTarget;
    const weeklyTargetRatePercent =
      expectedCompletions > 0
        ? Math.min(100, Math.round((totalCompletions / expectedCompletions) * 100))
        : null;

    const confidence: DataConfidence =
      totalTrackedDays < 7
        ? 'insufficient'
        : totalTrackedDays < 14
          ? 'low'
          : totalTrackedDays < 28
            ? 'moderate'
            : 'high';

    perHabit.push({
      habitId: habit.id,
      title: habit.title,
      category: habit.category,
      targetDaysPerWeek: safeTarget,
      effectiveStartDate: totalTrackedDays > 0 ? effectiveStart : null,
      totalTrackedDays,
      totalCompletions,
      overallRatePercent,
      weeklyTargetRatePercent,
      weekdays,
      strongestWeekday: strongest,
      weakestWeekday: weakest,
      confidence,
    });
  }

  const overallWeekdays: HabitWeekdayStat[] = MONDAY_FIRST_DAYS.map((day, idx) => {
    const { opportunities, completions } = overallCounts[idx];
    return {
      orderIndex: day.orderIndex,
      weekdayName: day.name,
      shortName: day.shortName,
      opportunities,
      completions,
      completionRatePercent:
        opportunities > 0 ? Math.round((completions / opportunities) * 100) : null,
      meetsThreshold: opportunities >= minOpportunitiesPerWeekday,
    };
  });

  const overallExtremes = pickStrongestAndWeakest(overallWeekdays);

  return {
    windowStartDate,
    windowEndDate,
    lookbackDays,
    isValidDate: true,
    totalHabits: perHabit.length,
    perHabit,
    overallWeekdays,
    overallStrongestWeekday: overallExtremes.strongest,
    overallWeakestWeekday: overallExtremes.weakest,
    minOpportunitiesPerWeekday,
    dataNote:
      perHabit.length === 0
        ? 'No habits available for weekday analysis.'
        : 'Habits store completion dates without timestamps; weekday patterns are calculated from dates on or after each habit creation date.',
  };
}

// =============================================================================
// 5. Goal Pace Estimator (Required Pace Only — Never Claims Historical Velocity)
// =============================================================================

export type GoalDeadlineStatus =
  | 'completed'
  | 'overdue'
  | 'due_today'
  | 'tight_deadline'
  | 'active'
  | 'no_valid_deadline';

export interface GoalPaceEstimate {
  readonly goalId: string;
  readonly title: string;
  readonly category: string;
  readonly progress: number;
  readonly remainingProgress: number;
  readonly targetDate: string | null;
  readonly daysRemaining: number | null;
  readonly requiredDailyPace: number | null; // percentage points per day
  readonly requiredWeeklyPace: number | null; // percentage points per week
  readonly status: GoalDeadlineStatus;
  readonly paceModel: 'required_pace_only';
  readonly hasHistoricalVelocity: false;
  readonly note: string;
}

export interface GoalPaceInput {
  readonly goals?: readonly IntelligenceGoal[];
  readonly todayISO: string;
}

export interface GoalPaceResult {
  readonly todayISO: string;
  readonly isValidDate: boolean;
  readonly totalGoals: number;
  readonly completedCount: number;
  readonly overdueCount: number;
  readonly dueTodayCount: number;
  readonly tightDeadlineCount: number;
  readonly activeCount: number;
  readonly noValidDeadlineCount: number;
  readonly hasHistoricalVelocity: false;
  readonly estimates: GoalPaceEstimate[];
  readonly dataNote: string;
}

/**
 * Estimates required daily and weekly percentage pace to reach each goal's
 * target date from its current progress snapshot. Because goal records do not
 * store historical progress snapshots, this function explicitly refuses to
 * claim historical velocity or predict completion dates.
 */
export function estimateGoalPace(input: GoalPaceInput): GoalPaceResult {
  if (!isValidAnalyticsISODate(input.todayISO)) {
    return {
      todayISO: typeof input.todayISO === 'string' ? input.todayISO : '',
      isValidDate: false,
      totalGoals: 0,
      completedCount: 0,
      overdueCount: 0,
      dueTodayCount: 0,
      tightDeadlineCount: 0,
      activeCount: 0,
      noValidDeadlineCount: 0,
      hasHistoricalVelocity: false,
      estimates: [],
      dataNote: 'Invalid reference date supplied for goal pace estimation.',
    };
  }

  const todayISO = input.todayISO.trim();
  let completedCount = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;
  let tightDeadlineCount = 0;
  let activeCount = 0;
  let noValidDeadlineCount = 0;

  const estimates: GoalPaceEstimate[] = [];

  for (const goal of input.goals ?? []) {
    if (!goal || typeof goal.id !== 'string') continue;
    const progress = Math.max(0, Math.min(100, Number.isFinite(goal.progress) ? goal.progress : 0));
    const remainingProgress = roundTo(Math.max(0, 100 - progress), 1);
    const validTarget = normalizeAnalyticsISODate(goal.targetDate);

    if (progress >= 100) {
      completedCount += 1;
      estimates.push({
        goalId: goal.id,
        title: goal.title,
        category: goal.category,
        progress: 100,
        remainingProgress: 0,
        targetDate: validTarget,
        daysRemaining: validTarget ? diffDaysISO(todayISO, validTarget) : null,
        requiredDailyPace: 0,
        requiredWeeklyPace: 0,
        status: 'completed',
        paceModel: 'required_pace_only',
        hasHistoricalVelocity: false,
        note: 'Goal is complete (100%).',
      });
      continue;
    }

    if (!validTarget) {
      noValidDeadlineCount += 1;
      estimates.push({
        goalId: goal.id,
        title: goal.title,
        category: goal.category,
        progress: roundTo(progress, 1),
        remainingProgress,
        targetDate: null,
        daysRemaining: null,
        requiredDailyPace: null,
        requiredWeeklyPace: null,
        status: 'no_valid_deadline',
        paceModel: 'required_pace_only',
        hasHistoricalVelocity: false,
        note: `${remainingProgress}% remaining. No valid target date is set to compute required pace.`,
      });
      continue;
    }

    const daysRemaining = diffDaysISO(todayISO, validTarget);

    if (daysRemaining < 0) {
      overdueCount += 1;
      estimates.push({
        goalId: goal.id,
        title: goal.title,
        category: goal.category,
        progress: roundTo(progress, 1),
        remainingProgress,
        targetDate: validTarget,
        daysRemaining,
        requiredDailyPace: null,
        requiredWeeklyPace: null,
        status: 'overdue',
        paceModel: 'required_pace_only',
        hasHistoricalVelocity: false,
        note: `Target date passed ${Math.abs(daysRemaining)} day${Math.abs(daysRemaining) === 1 ? '' : 's'} ago with ${remainingProgress}% remaining.`,
      });
      continue;
    }

    if (daysRemaining === 0) {
      dueTodayCount += 1;
      estimates.push({
        goalId: goal.id,
        title: goal.title,
        category: goal.category,
        progress: roundTo(progress, 1),
        remainingProgress,
        targetDate: validTarget,
        daysRemaining: 0,
        requiredDailyPace: remainingProgress,
        requiredWeeklyPace: null,
        status: 'due_today',
        paceModel: 'required_pace_only',
        hasHistoricalVelocity: false,
        note: `Due today with ${remainingProgress}% remaining.`,
      });
      continue;
    }

    const requiredDailyPace = roundTo(remainingProgress / daysRemaining, 2);
    const requiredWeeklyPace = roundTo(Math.min(remainingProgress, (remainingProgress / daysRemaining) * 7), 1);
    const isTight = requiredDailyPace > 3 || (daysRemaining <= 7 && remainingProgress >= 25);

    if (isTight) tightDeadlineCount += 1;
    else activeCount += 1;

    estimates.push({
      goalId: goal.id,
      title: goal.title,
      category: goal.category,
      progress: roundTo(progress, 1),
      remainingProgress,
      targetDate: validTarget,
      daysRemaining,
      requiredDailyPace,
      requiredWeeklyPace,
      status: isTight ? 'tight_deadline' : 'active',
      paceModel: 'required_pace_only',
      hasHistoricalVelocity: false,
      note: `Requires ${requiredWeeklyPace}%/week (${requiredDailyPace}%/day) from today to reach 100% by ${validTarget}. Historical velocity is not available.`,
    });
  }

  return {
    todayISO,
    isValidDate: true,
    totalGoals: estimates.length,
    completedCount,
    overdueCount,
    dueTodayCount,
    tightDeadlineCount,
    activeCount,
    noValidDeadlineCount,
    hasHistoricalVelocity: false,
    estimates,
    dataNote:
      estimates.length === 0
        ? 'No goals available for pace estimation.'
        : 'Goal records contain only current progress and target date (no historical snapshots). Values represent required pace only, never predicted completion velocity.',
  };
}

// =============================================================================
// 6. Rolling Four-Week Planner
// =============================================================================

export interface WeeklyRollupMetrics {
  readonly weekIndex: 0 | 1 | 2 | 3; // 0 = oldest, 3 = reference week
  readonly weekStart: string; // Monday YYYY-MM-DD
  readonly weekEnd: string; // Sunday YYYY-MM-DD
  readonly label: string;
  readonly tasksDue: number;
  readonly tasksCompletedByCompletionDate: number;
  readonly tasksDueCompleted: number;
  readonly taskCompletionRatePercent: number | null;
  readonly studySessions: number;
  readonly studyMinutes: number;
  readonly studyActiveDays: number;
  readonly habitOpportunities: number;
  readonly habitCompletions: number;
  readonly habitConsistencyPercent: number | null;
  readonly activeDaysCount: number;
  readonly hasActivity: boolean;
}

export interface RollingFourWeekPlanInput {
  readonly referenceDate: string; // Any valid ISO date inside the latest week
  readonly tasks?: readonly IntelligenceTask[];
  readonly habits?: readonly IntelligenceHabit[];
  readonly studySessions?: readonly IntelligenceStudySession[];
  readonly events?: readonly IntelligenceCalendarEvent[];
  readonly timeBlocks?: readonly IntelligenceTimeBlock[];
  readonly quietHours?: IntelligenceQuietHours | null;
}

export interface RollingFourWeekPlanResult {
  readonly referenceDate: string;
  readonly isValidDate: boolean;
  readonly windowStartDate: string;
  readonly windowEndDate: string;
  readonly weeks: WeeklyRollupMetrics[];
  readonly activeWeeksWithData: number;
  readonly capacityTargets: {
    readonly recommendedWeeklyTasks: number | null;
    readonly recommendedWeeklyStudyMinutes: number | null;
    readonly recommendedWeeklyHabitRatePercent: number | null;
    readonly nextWeekEstimatedFreeMinutes: number | null;
    readonly nextWeekScheduledCommitmentMinutes: number | null;
  };
  readonly trend: 'improving' | 'steady' | 'declining' | 'insufficient_data';
  readonly confidence: DataConfidence;
  readonly suggestions: string[];
  readonly dataNote: string;
}

/**
 * Analyzes four consecutive Monday–Sunday weeks ending with the week containing
 * `referenceDate` and generates deterministic, privacy-safe weekly capacity
 * targets and planning suggestions.
 */
export function buildRollingFourWeekPlan(
  input: RollingFourWeekPlanInput
): RollingFourWeekPlanResult {
  if (!isValidAnalyticsISODate(input.referenceDate)) {
    return {
      referenceDate: typeof input.referenceDate === 'string' ? input.referenceDate : '',
      isValidDate: false,
      windowStartDate: '',
      windowEndDate: '',
      weeks: [],
      activeWeeksWithData: 0,
      capacityTargets: {
        recommendedWeeklyTasks: null,
        recommendedWeeklyStudyMinutes: null,
        recommendedWeeklyHabitRatePercent: null,
        nextWeekEstimatedFreeMinutes: null,
        nextWeekScheduledCommitmentMinutes: null,
      },
      trend: 'insufficient_data',
      confidence: 'insufficient',
      suggestions: [],
      dataNote: 'Invalid reference date supplied for rolling four-week planning.',
    };
  }

  const refDate = input.referenceDate.trim();
  const latestMonday = getMondayWeekStartISO(refDate);
  const windowStartDate = addDaysUTC(latestMonday, -21);
  const windowEndDate = addDaysUTC(latestMonday, 6);

  // Filter valid non-break study sessions strictly once for the 28-day window
  const adaptedStudy: StudySessionRecord[] = (input.studySessions ?? [])
    .filter((s): s is IntelligenceStudySession => Boolean(s))
    .map((s) => ({
      id: typeof s.id === 'string' ? s.id : '',
      subjectId: typeof s.subjectId === 'string' ? s.subjectId : 'unassigned',
      sessionDate: typeof s.sessionDate === 'string' ? s.sessionDate : '',
      durationMinutes: Number(s.durationMinutes),
      sessionType: s.sessionType === 'Study Log' ? 'Study Log' : 'Focus',
      notes: typeof s.notes === 'string' && isStudyBreakRecord({ notes: s.notes }) ? '[break]' : '',
      createdAt: typeof s.createdAt === 'string' ? s.createdAt : '',
      completed: s.completed !== false,
    }));

  const validStudyInWindow = filterValidStudySessions(adaptedStudy, {
    preset: 'last_30_days',
    startDate: windowStartDate,
    endDate: windowEndDate,
    label: `${windowStartDate} – ${windowEndDate}`,
  }).filter((s) => s.completed !== false);

  // Deduplicate habit completion dates cleanly
  const preparedHabits = (input.habits ?? [])
    .filter((h): h is IntelligenceHabit => Boolean(h && typeof h.id === 'string'))
    .map((h) => {
      const createdDate = normalizeAnalyticsISODate(h.createdAt);
      const completedSet = new Set<string>();
      for (const raw of h.completedDates ?? []) {
        const d = normalizeAnalyticsISODate(raw);
        if (d) completedSet.add(d);
      }
      return { createdDate, completedSet };
    });

  const weeks: WeeklyRollupMetrics[] = [];
  for (let i = 0; i < 4; i++) {
    const weekStart = addDaysUTC(windowStartDate, i * 7);
    const weekEnd = addDaysUTC(weekStart, 6);
    const weekDates = enumerateDatesInRange(weekStart, weekEnd, 7);
    const activeDays = new Set<string>();

    // Tasks
    let tasksDue = 0;
    let tasksDueCompleted = 0;
    let tasksCompletedByCompletionDate = 0;
    for (const t of input.tasks ?? []) {
      if (!t) continue;
      const due = normalizeAnalyticsISODate(t.dueDate);
      const completedDate = normalizeAnalyticsISODate(t.completedAt);
      if (due && due >= weekStart && due <= weekEnd) {
        tasksDue += 1;
        if (t.completed) tasksDueCompleted += 1;
      }
      if (t.completed) {
        const effectiveDoneDate = completedDate ?? due;
        if (effectiveDoneDate && effectiveDoneDate >= weekStart && effectiveDoneDate <= weekEnd) {
          tasksCompletedByCompletionDate += 1;
          activeDays.add(effectiveDoneDate);
        }
      }
    }

    // Study
    let studySessions = 0;
    let studyMinutes = 0;
    const studyDays = new Set<string>();
    for (const s of validStudyInWindow) {
      if (s.sessionDate >= weekStart && s.sessionDate <= weekEnd) {
        studySessions += 1;
        studyMinutes += Math.round(s.durationMinutes);
        studyDays.add(s.sessionDate);
        activeDays.add(s.sessionDate);
      }
    }

    // Habits (respecting creation dates)
    let habitOpportunities = 0;
    let habitCompletions = 0;
    for (const h of preparedHabits) {
      for (const date of weekDates) {
        if (h.createdDate && date < h.createdDate) continue;
        habitOpportunities += 1;
        if (h.completedSet.has(date)) {
          habitCompletions += 1;
          activeDays.add(date);
        }
      }
    }

    const hasActivity =
      tasksDue > 0 ||
      tasksCompletedByCompletionDate > 0 ||
      studySessions > 0 ||
      habitCompletions > 0;

    weeks.push({
      weekIndex: i as 0 | 1 | 2 | 3,
      weekStart,
      weekEnd,
      label: `${weekStart} – ${weekEnd}`,
      tasksDue,
      tasksCompletedByCompletionDate,
      tasksDueCompleted,
      taskCompletionRatePercent: tasksDue > 0 ? Math.round((tasksDueCompleted / tasksDue) * 100) : null,
      studySessions,
      studyMinutes,
      studyActiveDays: studyDays.size,
      habitOpportunities,
      habitCompletions,
      habitConsistencyPercent:
        habitOpportunities > 0 ? Math.round((habitCompletions / habitOpportunities) * 100) : null,
      activeDaysCount: activeDays.size,
      hasActivity,
    });
  }

  const activeWeeks = weeks.filter((w) => w.hasActivity);
  const activeWeeksWithData = activeWeeks.length;

  // Compute deterministic capacity targets from active weeks
  const taskCounts = activeWeeks
    .filter((w) => w.tasksCompletedByCompletionDate > 0 || w.tasksDue > 0)
    .map((w) => w.tasksCompletedByCompletionDate);
  const recommendedWeeklyTasks = taskCounts.length > 0 ? Math.max(1, Math.round(median(taskCounts) ?? 0)) : null;

  const studyTotals = activeWeeks
    .filter((w) => w.studyMinutes > 0)
    .map((w) => w.studyMinutes);
  const rawStudyMedian = median(studyTotals);
  const recommendedWeeklyStudyMinutes =
    rawStudyMedian !== null ? Math.max(15, Math.round(rawStudyMedian / 5) * 5) : null;

  const habitRates = activeWeeks
    .map((w) => w.habitConsistencyPercent)
    .filter((v): v is number => v !== null);
  const avgHabitRate =
    habitRates.length > 0 ? habitRates.reduce((s, v) => s + v, 0) / habitRates.length : null;
  const recommendedWeeklyHabitRatePercent =
    avgHabitRate !== null ? Math.min(100, Math.round(avgHabitRate)) : null;

  // Next week schedule availability (only if events/timeBlocks are supplied)
  const nextWeekMonday = addDaysUTC(latestMonday, 7);
  let nextWeekEstimatedFreeMinutes: number | null = null;
  let nextWeekScheduledCommitmentMinutes: number | null = null;
  if ((input.events && input.events.length > 0) || (input.timeBlocks && input.timeBlocks.length > 0) || input.quietHours) {
    let freeSum = 0;
    let commitSum = 0;
    for (let d = 0; d < 7; d++) {
      const slotInfo = findDailyFreeSlots({
        targetDate: addDaysUTC(nextWeekMonday, d),
        events: input.events,
        timeBlocks: input.timeBlocks,
        quietHours: input.quietHours,
      });
      freeSum += slotInfo.totalFreeMinutes;
      commitSum += slotInfo.totalCommitmentMinutes;
    }
    nextWeekEstimatedFreeMinutes = freeSum;
    nextWeekScheduledCommitmentMinutes = commitSum;
  }

  // Deterministic 2-week vs prior 2-week trend (active days composite)
  let trend: RollingFourWeekPlanResult['trend'] = 'insufficient_data';
  if (activeWeeksWithData >= 3) {
    const priorAvg = (weeks[0].activeDaysCount + weeks[1].activeDaysCount) / 2;
    const recentAvg = (weeks[2].activeDaysCount + weeks[3].activeDaysCount) / 2;
    if (recentAvg - priorAvg >= 1) trend = 'improving';
    else if (priorAvg - recentAvg >= 1) trend = 'declining';
    else trend = 'steady';
  }

  const confidence: DataConfidence =
    activeWeeksWithData === 0
      ? 'insufficient'
      : activeWeeksWithData === 1
        ? 'low'
        : activeWeeksWithData <= 3
          ? 'moderate'
          : 'high';

  const suggestions: string[] = [];
  if (activeWeeksWithData === 0) {
    suggestions.push('Start with a light first-week plan and log tasks, focus sessions, or habits to calibrate capacity targets.');
  } else {
    if (recommendedWeeklyTasks !== null) {
      suggestions.push(
        `Aim for ~${recommendedWeeklyTasks} completed task${recommendedWeeklyTasks === 1 ? '' : 's'} next week based on your recent median pace.`
      );
    }
    if (recommendedWeeklyStudyMinutes !== null) {
      suggestions.push(
        `Reserve around ${recommendedWeeklyStudyMinutes} minutes of focused study next week (rounded median of active weeks).`
      );
    }
    if (recommendedWeeklyHabitRatePercent !== null) {
      suggestions.push(
        `Target at least ${recommendedWeeklyHabitRatePercent}% habit consistency across tracked days.`
      );
    }
    if (trend === 'declining') {
      suggestions.push('Activity dipped over the last two weeks — consider lighter daily commitments to rebuild momentum.');
    } else if (trend === 'improving') {
      suggestions.push('Active days increased over the last two weeks — protect your current rhythm before expanding scope.');
    }
  }

  return {
    referenceDate: refDate,
    isValidDate: true,
    windowStartDate,
    windowEndDate,
    weeks,
    activeWeeksWithData,
    capacityTargets: {
      recommendedWeeklyTasks,
      recommendedWeeklyStudyMinutes,
      recommendedWeeklyHabitRatePercent,
      nextWeekEstimatedFreeMinutes,
      nextWeekScheduledCommitmentMinutes,
    },
    trend,
    confidence,
    suggestions,
    dataNote:
      'Rolling four-week plan uses four consecutive Monday–Sunday windows derived solely from tasks, habits, valid non-break study sessions, and optional schedule commitments. Journals, private notes, travel, and finance data are excluded.',
  };
}

// Re-export formatWeekdayShort for callers rendering concise weekday labels
export { formatWeekdayShort };
