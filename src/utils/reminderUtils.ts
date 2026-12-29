import type {
  ActiveReminder,
  AllowedEventLeadMinutes,
  NotificationSettings,
  PlannerState,
  ReminderSourceType,
  ReminderUrgency,
} from '../types/planner';
import { addDaysISO, isValidISODate, parseTimeToMinutes, toISODate } from './dateUtils';

// =============================================================================
// Defaults & Validation (aligned with public.notification_settings SQL schema)
// =============================================================================

export const ALLOWED_EVENT_LEAD_MINUTES: readonly AllowedEventLeadMinutes[] = [
  0, 5, 10, 15, 30, 60,
] as const;

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  browserNotifications: true,
  soundEnabled: true,
  remindTasks: true,
  remindHabits: true,
  remindEvents: true,
  remindGoals: true,
  eventLeadMinutes: 15,
  goalLeadDays: 3,
  dailyDigestTime: '08:00',
  quietHoursStart: null,
  quietHoursEnd: null,
};

const TIME_HHMM_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export function normalizeTimeHHMM(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Accept "HH:mm:ss" from Postgres time columns by trimming to "HH:mm"
  const hhmm = trimmed.length >= 5 ? trimmed.slice(0, 5) : trimmed;
  if (!TIME_HHMM_REGEX.test(hhmm)) return null;
  return hhmm;
}

export function sanitizeNotificationSettings(raw: unknown): NotificationSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_NOTIFICATION_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;

  const rawLead = Number(obj.eventLeadMinutes ?? obj.event_lead_minutes);
  const eventLeadMinutes: AllowedEventLeadMinutes = ALLOWED_EVENT_LEAD_MINUTES.includes(
    rawLead as AllowedEventLeadMinutes
  )
    ? (rawLead as AllowedEventLeadMinutes)
    : DEFAULT_NOTIFICATION_SETTINGS.eventLeadMinutes;

  const rawGoalLead = Number(obj.goalLeadDays ?? obj.goal_lead_days);
  const goalLeadDays = Number.isFinite(rawGoalLead)
    ? Math.max(0, Math.min(30, Math.round(rawGoalLead)))
    : DEFAULT_NOTIFICATION_SETTINGS.goalLeadDays;

  const dailyDigestTime =
    normalizeTimeHHMM(obj.dailyDigestTime ?? obj.daily_digest_time) ??
    DEFAULT_NOTIFICATION_SETTINGS.dailyDigestTime;

  const quietHoursStart = normalizeTimeHHMM(obj.quietHoursStart ?? obj.quiet_hours_start);
  const quietHoursEnd = normalizeTimeHHMM(obj.quietHoursEnd ?? obj.quiet_hours_end);

  return {
    enabled:
      obj.enabled === undefined ? DEFAULT_NOTIFICATION_SETTINGS.enabled : Boolean(obj.enabled),
    browserNotifications:
      (obj.browserNotifications ?? obj.browser_notifications) === undefined
        ? DEFAULT_NOTIFICATION_SETTINGS.browserNotifications
        : Boolean(obj.browserNotifications ?? obj.browser_notifications),
    soundEnabled:
      (obj.soundEnabled ?? obj.sound_enabled) === undefined
        ? DEFAULT_NOTIFICATION_SETTINGS.soundEnabled
        : Boolean(obj.soundEnabled ?? obj.sound_enabled),
    remindTasks:
      (obj.remindTasks ?? obj.remind_tasks) === undefined
        ? DEFAULT_NOTIFICATION_SETTINGS.remindTasks
        : Boolean(obj.remindTasks ?? obj.remind_tasks),
    remindHabits:
      (obj.remindHabits ?? obj.remind_habits) === undefined
        ? DEFAULT_NOTIFICATION_SETTINGS.remindHabits
        : Boolean(obj.remindHabits ?? obj.remind_habits),
    remindEvents:
      (obj.remindEvents ?? obj.remind_events) === undefined
        ? DEFAULT_NOTIFICATION_SETTINGS.remindEvents
        : Boolean(obj.remindEvents ?? obj.remind_events),
    remindGoals:
      (obj.remindGoals ?? obj.remind_goals) === undefined
        ? DEFAULT_NOTIFICATION_SETTINGS.remindGoals
        : Boolean(obj.remindGoals ?? obj.remind_goals),
    eventLeadMinutes,
    goalLeadDays,
    dailyDigestTime,
    quietHoursStart,
    quietHoursEnd,
  };
}

// =============================================================================
// Quiet Hours Evaluation
// =============================================================================

/**
 * Returns true if `now` falls inside the configured quiet-hours window.
 * Properly handles overnight ranges such as 22:00 -> 07:00.
 */
export function isWithinQuietHours(
  settings: Pick<NotificationSettings, 'quietHoursStart' | 'quietHoursEnd'>,
  now: Date = new Date()
): boolean {
  const startStr = normalizeTimeHHMM(settings.quietHoursStart);
  const endStr = normalizeTimeHHMM(settings.quietHoursEnd);
  if (!startStr || !endStr) return false;

  const startMin = parseTimeToMinutes(startStr);
  const endMin = parseTimeToMinutes(endStr);
  if (startMin === null || endMin === null || startMin === endMin) return false;

  const currentMin = now.getHours() * 60 + now.getMinutes();

  if (startMin < endMin) {
    // Same-day range, e.g. 13:00 -> 15:00
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight range, e.g. 22:00 -> 07:00
  return currentMin >= startMin || currentMin < endMin;
}

// =============================================================================
// Snooze & Duplicate-Prevention Helpers (Pure, localStorage-friendly)
// =============================================================================

export type SnoozeMap = Record<string, number>; // reminderKey -> unix ms timestamp
export type FiredReminderMap = Record<string, number>; // reminderKey -> unix ms timestamp

export function buildReminderKey(
  sourceType: ReminderSourceType,
  sourceId: string,
  scheduledDate: string,
  scheduledTime?: string
): string {
  const timePart = scheduledTime ? `:${scheduledTime}` : '';
  return `${sourceType}:${sourceId.trim()}:${scheduledDate.trim()}${timePart}`;
}

export function isReminderSnoozed(
  snoozedMap: SnoozeMap | undefined,
  key: string,
  nowMs: number = Date.now()
): boolean {
  if (!snoozedMap) return false;
  const until = snoozedMap[key];
  return typeof until === 'number' && until > nowMs;
}

export function snoozeReminder(
  snoozedMap: SnoozeMap,
  key: string,
  minutes: number,
  nowMs: number = Date.now()
): SnoozeMap {
  const safeMinutes = Math.max(1, Math.min(24 * 60, Math.round(minutes)));
  return {
    ...snoozedMap,
    [key]: nowMs + safeMinutes * 60_000,
  };
}

export function isReminderFired(firedMap: FiredReminderMap | undefined, key: string): boolean {
  if (!firedMap) return false;
  return typeof firedMap[key] === 'number';
}

export function markReminderFired(
  firedMap: FiredReminderMap,
  key: string,
  nowMs: number = Date.now()
): FiredReminderMap {
  return {
    ...firedMap,
    [key]: nowMs,
  };
}

/**
 * Removes expired snoozes and fired keys older than `maxAgeMs` (default 7 days).
 */
export function pruneReminderStorage(
  data: { snoozed: SnoozeMap; fired: FiredReminderMap },
  nowMs: number = Date.now(),
  maxAgeMs: number = 7 * 24 * 60 * 60 * 1000
): { snoozed: SnoozeMap; fired: FiredReminderMap } {
  const snoozed: SnoozeMap = {};
  for (const [key, until] of Object.entries(data.snoozed ?? {})) {
    if (typeof until === 'number' && until > nowMs) {
      snoozed[key] = until;
    }
  }

  const fired: FiredReminderMap = {};
  const cutoff = nowMs - maxAgeMs;
  for (const [key, ts] of Object.entries(data.fired ?? {})) {
    if (typeof ts === 'number' && ts >= cutoff) {
      fired[key] = ts;
    }
  }

  return { snoozed, fired };
}

// =============================================================================
// Date/Time Comparison Helpers
// =============================================================================

function combineLocalDateTime(isoDate: string, hhmm: string): Date | null {
  if (!isValidISODate(isoDate)) return null;
  const mins = parseTimeToMinutes(hhmm);
  if (mins === null) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d, Math.floor(mins / 60), mins % 60, 0, 0);
}

function diffDaysISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / (24 * 60 * 60 * 1000));
}

function sortByUrgencyThenTime(a: ActiveReminder, b: ActiveReminder): number {
  const order: Record<ReminderUrgency, number> = {
    overdue: 0,
    due_now: 1,
    upcoming: 2,
  };
  if (order[a.urgency] !== order[b.urgency]) {
    return order[a.urgency] - order[b.urgency];
  }
  return a.triggerAtISO.localeCompare(b.triggerAtISO);
}

// =============================================================================
// Core Reminder Evaluation
// =============================================================================

export interface EvaluateRemindersOptions {
  now?: Date;
  snoozedMap?: SnoozeMap;
  firedMap?: FiredReminderMap;
  /** When true (default), returns [] during quiet hours. */
  respectQuietHours?: boolean;
  /** When true (default), excludes reminders already recorded in firedMap. */
  excludeFired?: boolean;
  /** Grace window in minutes after a scheduled time to still mark as 'due_now' instead of 'overdue'. */
  dueNowGraceMinutes?: number;
}

/**
 * Pure evaluator returning active reminders for tasks, habits, calendar events, and goals.
 * Respects enabled toggle, per-module switches, quiet hours, snoozes, and duplicate prevention.
 */
export function evaluateActiveReminders(
  state: Pick<PlannerState, 'tasks' | 'habits' | 'events' | 'goals'>,
  settings: NotificationSettings,
  options: EvaluateRemindersOptions = {}
): ActiveReminder[] {
  if (!settings.enabled) return [];

  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const todayISO = toISODate(now);
  const respectQuietHours = options.respectQuietHours ?? true;
  const excludeFired = options.excludeFired ?? true;
  const dueNowGraceMs = (options.dueNowGraceMinutes ?? 5) * 60_000;

  if (respectQuietHours && isWithinQuietHours(settings, now)) {
    return [];
  }

  const reminders: ActiveReminder[] = [];

  const shouldSkip = (key: string): boolean => {
    if (isReminderSnoozed(options.snoozedMap, key, nowMs)) return true;
    if (excludeFired && isReminderFired(options.firedMap, key)) return true;
    return false;
  };

  // 1. Tasks (dueDate + optional dueTime, incomplete only)
  if (settings.remindTasks) {
    for (const task of state.tasks ?? []) {
      if (task.completed || !isValidISODate(task.dueDate)) continue;
      const dueTime = normalizeTimeHHMM(task.dueTime);

      if (dueTime) {
        const scheduledAt = combineLocalDateTime(task.dueDate, dueTime);
        if (!scheduledAt) continue;
        const deltaMs = scheduledAt.getTime() - nowMs;

        // Show tasks due within the next 15 min, due now, or overdue today (skip ancient past > 24h)
        if (deltaMs > 15 * 60_000) continue;
        if (deltaMs < -24 * 60 * 60 * 1000) continue;

        const key = buildReminderKey('task', task.id, task.dueDate, dueTime);
        if (shouldSkip(key)) continue;

        const urgency: ReminderUrgency =
          deltaMs < -dueNowGraceMs ? 'overdue' : deltaMs <= 0 ? 'due_now' : 'upcoming';

        reminders.push({
          key,
          sourceType: 'task',
          sourceId: task.id,
          title: task.title,
          body:
            urgency === 'overdue'
              ? `Task overdue (was due at ${dueTime}).`
              : urgency === 'due_now'
                ? `Task is due now (${dueTime}).`
                : `Task coming up at ${dueTime}.`,
          scheduledDate: task.dueDate,
          scheduledTime: dueTime,
          triggerAtISO: scheduledAt.toISOString(),
          urgency,
          color: task.color,
        });
      } else if (task.dueDate === todayISO) {
        // All-day task due today triggers at the user's dailyDigestTime
        const digestAt = combineLocalDateTime(todayISO, settings.dailyDigestTime);
        if (!digestAt || nowMs < digestAt.getTime()) continue;

        const key = buildReminderKey('task', task.id, task.dueDate);
        if (shouldSkip(key)) continue;

        reminders.push({
          key,
          sourceType: 'task',
          sourceId: task.id,
          title: task.title,
          body: 'Task due today.',
          scheduledDate: task.dueDate,
          triggerAtISO: digestAt.toISOString(),
          urgency: 'due_now',
          color: task.color,
        });
      }
    }
  }

  // 2. Habits (reminderTime set and not completed today)
  if (settings.remindHabits) {
    for (const habit of state.habits ?? []) {
      const reminderTime = normalizeTimeHHMM(habit.reminderTime);
      if (!reminderTime) continue;
      if ((habit.completedDates ?? []).includes(todayISO)) continue;

      const scheduledAt = combineLocalDateTime(todayISO, reminderTime);
      if (!scheduledAt) continue;
      const deltaMs = scheduledAt.getTime() - nowMs;

      // Only surface once within 5 minutes of reminder time or later the same day
      if (deltaMs > 5 * 60_000) continue;

      const key = buildReminderKey('habit', habit.id, todayISO, reminderTime);
      if (shouldSkip(key)) continue;

      const urgency: ReminderUrgency =
        deltaMs < -dueNowGraceMs ? 'overdue' : deltaMs <= 0 ? 'due_now' : 'upcoming';

      reminders.push({
        key,
        sourceType: 'habit',
        sourceId: habit.id,
        title: habit.title,
        body:
          urgency === 'upcoming'
            ? `Habit check-in coming up at ${reminderTime}.`
            : `Time for your daily habit (${reminderTime}).`,
        scheduledDate: todayISO,
        scheduledTime: reminderTime,
        triggerAtISO: scheduledAt.toISOString(),
        urgency,
        color: habit.color,
      });
    }
  }

  // 3. Calendar Events (date + startTime with eventLeadMinutes)
  if (settings.remindEvents) {
    const leadMs = settings.eventLeadMinutes * 60_000;
    const tomorrowISO = addDaysISO(todayISO, 1);

    for (const event of state.events ?? []) {
      if (!isValidISODate(event.date)) continue;
      // Only consider events today or tomorrow (covers near-midnight lead windows)
      if (event.date !== todayISO && event.date !== tomorrowISO) continue;
      const startTime = normalizeTimeHHMM(event.startTime);
      if (!startTime) continue;

      const eventStart = combineLocalDateTime(event.date, startTime);
      if (!eventStart) continue;
      const triggerAtMs = eventStart.getTime() - leadMs;
      const deltaToStartMs = eventStart.getTime() - nowMs;

      // Not yet in lead window, or already finished long ago (> 60m after start)
      if (nowMs < triggerAtMs || deltaToStartMs < -60 * 60_000) continue;

      const key = buildReminderKey('event', event.id, event.date, startTime);
      if (shouldSkip(key)) continue;

      const minsUntil = Math.max(0, Math.round(deltaToStartMs / 60_000));
      const urgency: ReminderUrgency =
        deltaToStartMs < -dueNowGraceMs
          ? 'overdue'
          : deltaToStartMs <= 0
            ? 'due_now'
            : 'upcoming';

      reminders.push({
        key,
        sourceType: 'event',
        sourceId: event.id,
        title: event.title,
        body:
          urgency === 'upcoming'
            ? `Starts in ${minsUntil} min (${startTime})${event.location ? ` · ${event.location}` : ''}.`
            : `Starting now (${startTime})${event.location ? ` · ${event.location}` : ''}.`,
        scheduledDate: event.date,
        scheduledTime: startTime,
        triggerAtISO: new Date(triggerAtMs).toISOString(),
        urgency,
        color: event.color,
      });
    }
  }

  // 4. Goals (targetDate within goalLeadDays and progress < 100)
  if (settings.remindGoals) {
    for (const goal of state.goals ?? []) {
      if (goal.progress >= 100 || !isValidISODate(goal.targetDate)) continue;
      const daysUntil = diffDaysISO(todayISO, goal.targetDate);
      if (daysUntil > settings.goalLeadDays || daysUntil < -7) continue;

      // Trigger once daily after dailyDigestTime for gentle goal check-ins
      const digestAt = combineLocalDateTime(todayISO, settings.dailyDigestTime);
      if (digestAt && nowMs < digestAt.getTime()) continue;

      const key = buildReminderKey('goal', goal.id, todayISO);
      if (shouldSkip(key)) continue;

      const urgency: ReminderUrgency =
        daysUntil < 0 ? 'overdue' : daysUntil === 0 ? 'due_now' : 'upcoming';

      reminders.push({
        key,
        sourceType: 'goal',
        sourceId: goal.id,
        title: goal.title,
        body:
          daysUntil < 0
            ? `Goal target passed ${Math.abs(daysUntil)}d ago (${goal.progress}% complete).`
            : daysUntil === 0
              ? `Goal deadline is today (${goal.progress}% complete).`
              : `Goal target in ${daysUntil} day${daysUntil === 1 ? '' : 's'} (${goal.progress}% complete).`,
        scheduledDate: goal.targetDate,
        triggerAtISO: (digestAt ?? now).toISOString(),
        urgency,
        color: goal.color,
      });
    }
  }

  return reminders.sort(sortByUrgencyThenTime);
}
