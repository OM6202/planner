import type { ModuleId, NotificationSettings, PastelColor } from '../types/planner';
import { addDaysISO, formatDurationCompact, isValidISODate, parseTimeToMinutes, toISODate } from './dateUtils';
import {
  analyzeHabitWeekdays,
  computeWorkloadForecast,
  estimateGoalPace,
  type IntelligenceCalendarEvent,
  type IntelligenceGoal,
  type IntelligenceHabit,
  type IntelligenceQuietHours,
  type IntelligenceTask,
  type IntelligenceTimeBlock,
  type WeekdayOrderIndex,
} from './productivityIntelligenceUtils';
import {
  isReminderFired,
  isReminderSnoozed,
  isWithinQuietHours,
  normalizeTimeHHMM,
  type FiredReminderMap,
  type SnoozeMap,
} from './reminderUtils';

// =============================================================================
// Public Types (Strictly Allowlisted, Zero Sensitive Fields)
// =============================================================================

export type SmartNudgeKind =
  | 'overdue_backlog'
  | 'workload'
  | 'goal_deadline'
  | 'habit_gap';

export type SmartNudgeSeverity = 'attention' | 'gentle';

/**
 * Narrow habit input extending Phase 5A allowlist solely with an optional
 * boolean indicating whether a timed reminder already exists.
 */
export type SmartNudgeHabitInput = IntelligenceHabit & {
  readonly hasReminderTime?: boolean;
};

export interface SmartNudge {
  readonly key: string;
  readonly kind: SmartNudgeKind;
  readonly severity: SmartNudgeSeverity;
  readonly title: string;
  readonly body: string;
  readonly actionLabel: string;
  readonly targetModule: ModuleId;
  readonly color: PastelColor;
  readonly dedupePeriod: 'daily' | 'weekly';
  readonly priorityRank: number;
}

export interface SmartNudgeSummaryNotification {
  readonly key: string;
  readonly tag: 'my-2027-smart-nudge-daily';
  readonly title: string;
  readonly body: string;
}

export type SmartNudgeSettings = Pick<
  NotificationSettings,
  | 'enabled'
  | 'remindTasks'
  | 'remindHabits'
  | 'remindGoals'
  | 'dailyDigestTime'
  | 'quietHoursStart'
  | 'quietHoursEnd'
>;

export interface EvaluateSmartNudgesInput {
  readonly tasks?: readonly IntelligenceTask[];
  readonly habits?: readonly SmartNudgeHabitInput[];
  readonly goals?: readonly IntelligenceGoal[];
  readonly events?: readonly IntelligenceCalendarEvent[];
  readonly timeBlocks?: readonly IntelligenceTimeBlock[];
  readonly quietHours?: IntelligenceQuietHours | null;
  readonly settings: SmartNudgeSettings;
}

export interface EvaluateSmartNudgesOptions {
  readonly now?: Date;
  readonly snoozedMap?: SnoozeMap;
  readonly dismissedMap?: FiredReminderMap;
  /** When true, returns [] during quiet hours. Default: true. */
  readonly respectQuietHours?: boolean;
  /** When true, returns [] before settings.dailyDigestTime. Default: true. */
  readonly respectDigestTime?: boolean;
  /** Hard cap on returned nudges. Clamped to 0–4, defaults to 4. */
  readonly maxNudges?: number;
}

export const SMART_NUDGE_KEY_PREFIX = 'nudge:';
export const SMART_NUDGE_DAILY_SUMMARY_TAG = 'my-2027-smart-nudge-daily' as const;
export const SMART_NUDGE_MAX_COUNT = 4;
const MIN_MISSED_HABIT_DAYS = 3;

// =============================================================================
// Pure Date / Key Helpers
// =============================================================================

/**
 * Computes ISO-8601 week key (`YYYY-Www`) using UTC date arithmetic so
 * year-boundary rollovers (e.g., Dec 31 -> W01 or W53) are always exact.
 */
export function getISOWeekKey(isoDate: string): string {
  if (!isValidISODate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  utc.setUTCFullYear(y);

  // Thursday of the current ISO week decides the ISO week-year
  const dayNum = utc.getUTCDay() || 7; // Mon=1 ... Sun=7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const isoYear = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  yearStart.setUTCFullYear(isoYear);
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  const yearStr = String(isoYear).padStart(4, '0');
  const weekStr = String(weekNo).padStart(2, '0');
  return `${yearStr}-W${weekStr}`;
}

export function buildSmartNudgeDailySummaryKey(isoDate: string): string {
  return `${SMART_NUDGE_KEY_PREFIX}daily_summary:${isoDate}`;
}

export function isDigestTimeReached(dailyDigestTime: string, now: Date = new Date()): boolean {
  const normalized = normalizeTimeHHMM(dailyDigestTime) ?? '08:00';
  const digestMinutes = parseTimeToMinutes(normalized);
  if (digestMinutes === null) return true;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return nowMinutes >= digestMinutes;
}

/**
 * Returns the Unix ms timestamp for the start of the next local calendar day
 * (always at least 1 minute in the future). Used for "Snooze for today".
 */
export function getEndOfDaySnoozeUntilMs(now: Date = new Date()): number {
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  nextMidnight.setFullYear(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(now.getTime() + 60_000, nextMidnight.getTime());
}

/**
 * Returns a snooze map with the given nudge key suppressed until start of tomorrow.
 */
export function snoozeSmartNudgeForToday(
  snoozedMap: SnoozeMap,
  key: string,
  now: Date = new Date()
): SnoozeMap {
  return {
    ...snoozedMap,
    [key]: getEndOfDaySnoozeUntilMs(now),
  };
}

function getMondayWeekdayOrder(isoDate: string): WeekdayOrderIndex | null {
  if (!isValidISODate(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  utc.setUTCFullYear(y);
  const jsDay = utc.getUTCDay(); // Sun=0, Mon=1..Sat=6
  return ((jsDay + 6) % 7) as WeekdayOrderIndex;
}

function countConsecutiveMissedDaysBeforeToday(
  completedSet: ReadonlySet<string>,
  effectiveStartDate: string | null,
  todayISO: string,
  maxLookback: number = 14
): number {
  let missed = 0;
  for (let offset = 1; offset <= maxLookback; offset++) {
    const checkDate = addDaysISO(todayISO, -offset);
    if (!isValidISODate(checkDate)) break;
    if (effectiveStartDate && checkDate < effectiveStartDate) break;
    if (completedSet.has(checkDate)) break;
    missed++;
  }
  return missed;
}

// =============================================================================
// Core Pure Smart Nudge Evaluator
// =============================================================================

/**
 * Pure, deterministic smart-nudge evaluator built strictly on top of Phase 5A
 * engines (`computeWorkloadForecast`, `estimateGoalPace`, `analyzeHabitWeekdays`).
 *
 * Privacy guarantee: only processes allowlisted fields and never reads journals,
 * private notes, travel, finance, task/event notes, or event locations.
 */
export function evaluateSmartNudges(
  input: EvaluateSmartNudgesInput,
  options: EvaluateSmartNudgesOptions = {}
): SmartNudge[] {
  const { settings } = input;
  if (!settings.enabled) return [];

  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const todayISO = toISODate(now);
  if (!isValidISODate(todayISO)) return [];

  const respectQuietHours = options.respectQuietHours ?? true;
  const respectDigestTime = options.respectDigestTime ?? true;
  const maxNudges = Math.max(0, Math.min(SMART_NUDGE_MAX_COUNT, Math.round(options.maxNudges ?? SMART_NUDGE_MAX_COUNT)));
  if (maxNudges === 0) return [];

  if (respectQuietHours && isWithinQuietHours(settings, now)) {
    return [];
  }
  if (respectDigestTime && !isDigestTimeReached(settings.dailyDigestTime, now)) {
    return [];
  }

  const isSuppressed = (key: string): boolean => {
    if (isReminderSnoozed(options.snoozedMap, key, nowMs)) return true;
    if (isReminderFired(options.dismissedMap, key)) return true;
    return false;
  };

  const candidates: SmartNudge[] = [];
  const tasks = input.tasks ?? [];
  const habits = input.habits ?? [];
  const goals = input.goals ?? [];
  const events = input.events ?? [];
  const timeBlocks = input.timeBlocks ?? [];
  const quietHours: IntelligenceQuietHours | null =
    input.quietHours !== undefined
      ? input.quietHours
      : {
          quietHoursStart: settings.quietHoursStart,
          quietHoursEnd: settings.quietHoursEnd,
        };

  // 1. Task Nudges: Overdue backlog & today's workload pressure
  if (settings.remindTasks) {
    const forecast = computeWorkloadForecast({
      startDate: todayISO,
      horizonDays: 1,
      tasks,
      events,
      timeBlocks,
      quietHours,
    });

    if (forecast.isValidStartDate) {
      const { overdueSummary, days } = forecast;

      if (overdueSummary.count > 0) {
        const key = `${SMART_NUDGE_KEY_PREFIX}overdue_backlog:${todayISO}`;
        if (!isSuppressed(key)) {
          const highCount = overdueSummary.byPriority.High;
          const plural = overdueSummary.count === 1 ? 'task' : 'tasks';
          const highSuffix = highCount > 0 ? ` (${highCount} high priority)` : '';
          candidates.push({
            key,
            kind: 'overdue_backlog',
            severity: highCount > 0 || overdueSummary.pressure === 'high' ? 'attention' : 'gentle',
            title: `${overdueSummary.count} overdue ${plural}`,
            body: `You have ${overdueSummary.count} incomplete ${plural} past due${highSuffix}. Consider rescheduling or tackling one today.`,
            actionLabel: 'Review tasks',
            targetModule: 'tasks',
            color: 'pink',
            dedupePeriod: 'daily',
            priorityRank: 0,
          });
        }
      }

      const todayForecast = days[0];
      if (
        todayForecast &&
        (todayForecast.overloadRisk === 'overbooked' || todayForecast.overloadRisk === 'high')
      ) {
        const key = `${SMART_NUDGE_KEY_PREFIX}workload:${todayISO}`;
        if (!isSuppressed(key)) {
          const estStr = formatDurationCompact(todayForecast.estimatedTaskMinutes);
          const freeStr = formatDurationCompact(todayForecast.freeMinutes);
          const isOverbooked = todayForecast.overloadRisk === 'overbooked';
          const overlapNote = todayForecast.hasScheduleOverlaps
            ? ' Schedule overlaps detected.'
            : '';

          candidates.push({
            key,
            kind: 'workload',
            severity: isOverbooked ? 'attention' : 'gentle',
            title: isOverbooked ? 'Heavy schedule today' : 'Full workload today',
            body:
              todayForecast.freeMinutes <= 0
                ? `Est. ${estStr} of pending tasks (assumed by priority) with no open slots left.${overlapNote}`
                : `Est. ${estStr} of pending tasks (assumed by priority) vs. ${freeStr} open today.${overlapNote}`,
            actionLabel: 'Open planner',
            targetModule: 'daily-planner',
            color: 'honey',
            dedupePeriod: 'daily',
            priorityRank: isOverbooked ? 1 : 2,
          });
        }
      }
    }
  }

  // 2. Goal Nudges: due_today (daily key), overdue / tight_deadline (weekly key)
  if (settings.remindGoals && goals.length > 0) {
    const pace = estimateGoalPace({ goals, todayISO });
    if (pace.isValidDate) {
      const isoWeekKey = getISOWeekKey(todayISO);
      const goalCandidates = pace.estimates
        .filter(
          (g) =>
            g.status === 'due_today' ||
            g.status === 'overdue' ||
            g.status === 'tight_deadline'
        )
        .sort((a, b) => {
          const order = { due_today: 0, overdue: 1, tight_deadline: 2 };
          return (
            order[a.status as keyof typeof order] - order[b.status as keyof typeof order] ||
            (a.daysRemaining ?? 0) - (b.daysRemaining ?? 0) ||
            b.remainingProgress - a.remainingProgress
          );
        });

      // Keep at most 2 goal nudges before overall cap to avoid crowding out habits/tasks
      let addedGoals = 0;
      for (const goal of goalCandidates) {
        if (addedGoals >= 2) break;
        const isDaily = goal.status === 'due_today';
        const periodStamp = isDaily ? todayISO : isoWeekKey;
        const key = `${SMART_NUDGE_KEY_PREFIX}goal:${goal.goalId.trim()}:${periodStamp}`;
        if (isSuppressed(key)) continue;

        let body: string;
        if (goal.status === 'due_today') {
          body = `Target date is today with ${goal.remainingProgress}% remaining.`;
        } else if (goal.status === 'overdue') {
          const pastDays = goal.daysRemaining !== null ? Math.abs(goal.daysRemaining) : 0;
          body = `Target date passed ${pastDays}d ago with ${goal.remainingProgress}% remaining.`;
        } else {
          const paceNote =
            goal.requiredWeeklyPace !== null
              ? ` Required pace: ${goal.requiredWeeklyPace}%/wk.`
              : '';
          body = `${goal.daysRemaining ?? 0}d left with ${goal.remainingProgress}% remaining.${paceNote}`;
        }

        candidates.push({
          key,
          kind: 'goal_deadline',
          severity: goal.status === 'tight_deadline' ? 'gentle' : 'attention',
          title:
            goal.status === 'due_today'
              ? `Goal due today: ${goal.title}`
              : goal.status === 'overdue'
                ? `Goal past target: ${goal.title}`
                : `Tight goal pace: ${goal.title}`,
          body,
          actionLabel: 'View goals',
          targetModule: 'goals',
          color: 'lavender',
          dedupePeriod: isDaily ? 'daily' : 'weekly',
          priorityRank: goal.status === 'due_today' ? 3 : goal.status === 'overdue' ? 4 : 5,
        });
        addedGoals++;
      }
    }
  }

  // 3. Habit Gap Nudges: weakest-weekday support OR >=3 consecutive missed days
  if (settings.remindHabits && habits.length > 0) {
    const todayOrder = getMondayWeekdayOrder(todayISO);
    const habitMeta = new Map<string, SmartNudgeHabitInput>();
    const intelHabits: IntelligenceHabit[] = habits.map((h) => {
      habitMeta.set(h.id, h);
      return {
        id: h.id,
        title: h.title,
        category: h.category,
        targetDaysPerWeek: h.targetDaysPerWeek,
        completedDates: h.completedDates,
        createdAt: h.createdAt,
      };
    });

    const weekdayResult = analyzeHabitWeekdays({
      habits: intelHabits,
      todayISO,
      lookbackDays: 56,
    });

    if (weekdayResult.isValidDate) {
      const habitNudgeCandidates: SmartNudge[] = [];

      for (const summary of weekdayResult.perHabit) {
        const raw = habitMeta.get(summary.habitId);
        if (!raw) continue;
        const completedSet = new Set(raw.completedDates);
        if (completedSet.has(todayISO)) continue;

        const key = `${SMART_NUDGE_KEY_PREFIX}habit_gap:${summary.habitId.trim()}:${todayISO}`;
        if (isSuppressed(key)) continue;

        const isWeakestToday =
          todayOrder !== null &&
          summary.weakestWeekday !== null &&
          summary.weakestWeekday.meetsThreshold &&
          summary.weakestWeekday.orderIndex === todayOrder;

        const missedDays = raw.hasReminderTime
          ? 0
          : countConsecutiveMissedDaysBeforeToday(
              completedSet,
              summary.effectiveStartDate,
              todayISO
            );

        if (isWeakestToday && summary.weakestWeekday) {
          habitNudgeCandidates.push({
            key,
            kind: 'habit_gap',
            severity: 'gentle',
            title: `Extra support for ${summary.title}`,
            body: `${summary.weakestWeekday.weekdayName}s tend to be lighter (${summary.weakestWeekday.completionRatePercent}%). A quick check-in keeps your rhythm steady.`,
            actionLabel: 'Open habits',
            targetModule: 'habits',
            color: 'mint',
            dedupePeriod: 'daily',
            priorityRank: 6,
          });
        } else if (missedDays >= MIN_MISSED_HABIT_DAYS) {
          habitNudgeCandidates.push({
            key,
            kind: 'habit_gap',
            severity: 'gentle',
            title: `Check in: ${summary.title}`,
            body: `Not logged for the last ${missedDays} days. Start small today whenever it fits.`,
            actionLabel: 'Open habits',
            targetModule: 'habits',
            color: 'mint',
            dedupePeriod: 'daily',
            priorityRank: 7,
          });
        }
      }

      habitNudgeCandidates.sort((a, b) => a.priorityRank - b.priorityRank || a.title.localeCompare(b.title));
      candidates.push(...habitNudgeCandidates.slice(0, 2));
    }
  }

  return candidates
    .sort((a, b) => a.priorityRank - b.priorityRank || a.key.localeCompare(b.key))
    .slice(0, maxNudges);
}

/**
 * Builds at most ONE calm, factual browser summary notification for the day.
 * Never includes private notes, event locations, journals, travel, or finance.
 */
export function buildDailyNudgeSummaryNotification(
  nudges: readonly SmartNudge[],
  todayISO: string
): SmartNudgeSummaryNotification | null {
  if (nudges.length === 0 || !isValidISODate(todayISO)) return null;

  const key = buildSmartNudgeDailySummaryKey(todayISO);
  if (nudges.length === 1) {
    return {
      key,
      tag: SMART_NUDGE_DAILY_SUMMARY_TAG,
      title: `Daily planning nudge: ${nudges[0].title}`,
      body: nudges[0].body,
    };
  }

  return {
    key,
    tag: SMART_NUDGE_DAILY_SUMMARY_TAG,
    title: `${nudges.length} gentle planning nudges today`,
    body: `${nudges[0].title} — plus ${nudges.length - 1} more in your Notification Center.`,
  };
}
