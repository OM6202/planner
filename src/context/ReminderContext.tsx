import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveReminder } from '../types/planner';
import { useAuth } from './AuthContext';
import { usePlanner } from './PlannerContext';
import {
  getBrowserNotificationPermission,
  playGentleChime,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
  type NotificationPermissionState,
} from '../utils/notificationUtils';
import {
  evaluateActiveReminders,
  isWithinQuietHours,
  markReminderFired,
  pruneReminderStorage,
  snoozeReminder,
  type FiredReminderMap,
  type SnoozeMap,
} from '../utils/reminderUtils';
import {
  buildDailyNudgeSummaryNotification,
  buildSmartNudgeDailySummaryKey,
  evaluateSmartNudges,
  snoozeSmartNudgeForToday,
  type SmartNudge,
  type SmartNudgeHabitInput,
} from '../utils/smartNudgeUtils';
import type {
  IntelligenceCalendarEvent,
  IntelligenceGoal,
  IntelligenceTask,
  IntelligenceTimeBlock,
} from '../utils/productivityIntelligenceUtils';
import { toISODate } from '../utils/dateUtils';

interface ReminderRuntimeStorage {
  snoozed: SnoozeMap;
  dismissed: FiredReminderMap;
  browserNotified: FiredReminderMap;
}

function runtimeStorageKey(userId: string | null): string {
  return userId
    ? `my-2027-reminder-runtime-v1-user-${userId}`
    : 'my-2027-reminder-runtime-v1-local';
}

function loadRuntimeStorage(userId: string | null): ReminderRuntimeStorage {
  try {
    const raw = localStorage.getItem(runtimeStorageKey(userId));
    if (!raw) return { snoozed: {}, dismissed: {}, browserNotified: {} };
    const parsed = JSON.parse(raw) as Partial<ReminderRuntimeStorage>;
    const pruned = pruneReminderStorage({
      snoozed: parsed.snoozed && typeof parsed.snoozed === 'object' ? parsed.snoozed : {},
      fired: parsed.dismissed && typeof parsed.dismissed === 'object' ? parsed.dismissed : {},
    });
    const browserPruned = pruneReminderStorage({
      snoozed: {},
      fired:
        parsed.browserNotified && typeof parsed.browserNotified === 'object'
          ? parsed.browserNotified
          : {},
    });
    return {
      snoozed: pruned.snoozed,
      dismissed: pruned.fired,
      browserNotified: browserPruned.fired,
    };
  } catch {
    return { snoozed: {}, dismissed: {}, browserNotified: {} };
  }
}

function saveRuntimeStorage(userId: string | null, data: ReminderRuntimeStorage): void {
  try {
    localStorage.setItem(runtimeStorageKey(userId), JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export interface GroupedReminders {
  dueNow: ActiveReminder[];
  overdue: ActiveReminder[];
  upcomingToday: ActiveReminder[];
  goalDeadlines: ActiveReminder[];
}

interface ReminderContextValue {
  activeReminders: ActiveReminder[];
  groupedReminders: GroupedReminders;
  unreadCount: number;
  smartNudges: SmartNudge[];
  smartNudgeCount: number;
  isQuietHoursActive: boolean;
  permissionState: NotificationPermissionState;
  popoverOpen: boolean;
  setPopoverOpen: (open: boolean) => void;
  togglePopover: () => void;
  snooze: (key: string, minutes: number) => void;
  dismiss: (key: string) => void;
  dismissAll: () => void;
  snoozeNudge: (key: string) => void;
  dismissNudge: (key: string) => void;
  markTaskDone: (taskId: string, reminderKey: string) => void;
  requestPermission: () => Promise<NotificationPermissionState>;
  sendTestNotification: () => { ok: boolean; message: string };
  checkRemindersNow: () => void;
}

const ReminderContext = createContext<ReminderContextValue | null>(null);

const CHECK_INTERVAL_MS = 30_000;

export function ReminderProvider({ children }: { children: React.ReactNode }) {
  const { user, isConfigured } = useAuth();
  const { state, notificationSettings, toggleTask } = usePlanner();
  const activeUserId = isConfigured ? user?.id ?? null : null;

  const [runtime, setRuntime] = useState<ReminderRuntimeStorage>(() =>
    loadRuntimeStorage(activeUserId)
  );
  const [tickNow, setTickNow] = useState<Date>(() => new Date());
  const [permissionState, setPermissionState] = useState<NotificationPermissionState>(() =>
    getBrowserNotificationPermission()
  );
  const [popoverOpen, setPopoverOpen] = useState(false);

  const runtimeRef = useRef<ReminderRuntimeStorage>(runtime);
  runtimeRef.current = runtime;
  const userIdRef = useRef<string | null>(activeUserId);
  userIdRef.current = activeUserId;

  // Reload per-user snoozed/dismissed/notified storage cleanly when account changes
  useEffect(() => {
    const loaded = loadRuntimeStorage(activeUserId);
    runtimeRef.current = loaded;
    lastSummaryAttemptDayRef.current = null;
    setRuntime(loaded);
    setPopoverOpen(false);
    setPermissionState(getBrowserNotificationPermission());
  }, [activeUserId]);

  const commitRuntime = useCallback((next: ReminderRuntimeStorage) => {
    runtimeRef.current = next;
    setRuntime(next);
    saveRuntimeStorage(userIdRef.current, next);
  }, []);

  const stateRef = useRef(state);
  stateRef.current = state;
  const settingsRef = useRef(notificationSettings);
  settingsRef.current = notificationSettings;
  const lastSummaryAttemptDayRef = useRef<string | null>(null);

  // Strictly allowlisted projections for Phase 5D smart nudges
  const smartTasks = useMemo<IntelligenceTask[]>(
    () =>
      state.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        dueDate: t.dueDate,
        dueTime: t.dueTime,
        completed: t.completed,
        completedAt: t.completedAt,
        category: t.category,
      })),
    [state.tasks]
  );

  const smartHabits = useMemo<SmartNudgeHabitInput[]>(
    () =>
      state.habits.map((h) => ({
        id: h.id,
        title: h.title,
        category: h.category,
        targetDaysPerWeek: h.targetDaysPerWeek,
        completedDates: h.completedDates,
        createdAt: h.createdAt,
        hasReminderTime: Boolean(h.reminderTime && h.reminderTime.trim()),
      })),
    [state.habits]
  );

  const smartGoals = useMemo<IntelligenceGoal[]>(
    () =>
      state.goals.map((g) => ({
        id: g.id,
        title: g.title,
        category: g.category,
        progress: g.progress,
        targetDate: g.targetDate,
      })),
    [state.goals]
  );

  const smartEvents = useMemo<IntelligenceCalendarEvent[]>(
    () =>
      state.events.map((ev) => ({
        id: ev.id,
        title: ev.title,
        date: ev.date,
        startTime: ev.startTime,
        endTime: ev.endTime,
        category: ev.category,
      })),
    [state.events]
  );

  const smartTimeBlocks = useMemo<IntelligenceTimeBlock[]>(
    () =>
      state.timeBlocks.map((tb) => ({
        id: tb.id,
        date: tb.date,
        time: tb.time,
        duration: tb.duration,
        done: tb.done,
        title: tb.title,
      })),
    [state.timeBlocks]
  );

  const smartDataRef = useRef({
    tasks: smartTasks,
    habits: smartHabits,
    goals: smartGoals,
    events: smartEvents,
    timeBlocks: smartTimeBlocks,
  });
  smartDataRef.current = {
    tasks: smartTasks,
    habits: smartHabits,
    goals: smartGoals,
    events: smartEvents,
    timeBlocks: smartTimeBlocks,
  };

  // Evaluate and dispatch newly triggered browser notifications + single gentle chime
  const checkRemindersNow = useCallback(() => {
    const now = new Date();
    setTickNow(now);
    setPermissionState(getBrowserNotificationPermission());

    const settings = settingsRef.current;
    const currentRuntime = runtimeRef.current;
    const nowMs = now.getTime();

    // Prune expired snoozes & stale keys cleanly
    const prunedBase = pruneReminderStorage(
      { snoozed: currentRuntime.snoozed, fired: currentRuntime.dismissed },
      nowMs
    );
    const prunedNotified = pruneReminderStorage(
      { snoozed: {}, fired: currentRuntime.browserNotified },
      nowMs
    );

    const activeSnapshot: ReminderRuntimeStorage = {
      snoozed: prunedBase.snoozed,
      dismissed: prunedBase.fired,
      browserNotified: prunedNotified.fired,
    };

    if (!settings.enabled || isWithinQuietHours(settings, now)) {
      if (
        Object.keys(activeSnapshot.snoozed).length !== Object.keys(currentRuntime.snoozed).length ||
        Object.keys(activeSnapshot.dismissed).length !==
          Object.keys(currentRuntime.dismissed).length ||
        Object.keys(activeSnapshot.browserNotified).length !==
          Object.keys(currentRuntime.browserNotified).length
      ) {
        commitRuntime(activeSnapshot);
      }
      return;
    }

    // Evaluate reminders that haven't been snoozed, dismissed, OR already browser-notified
    const newlyDue = evaluateActiveReminders(stateRef.current, settings, {
      now,
      snoozedMap: activeSnapshot.snoozed,
      firedMap: {
        ...activeSnapshot.dismissed,
        ...activeSnapshot.browserNotified,
      },
      respectQuietHours: true,
      excludeFired: true,
    });

    let nextBrowserNotified = activeSnapshot.browserNotified;
    let shouldPlayChime = false;
    const canShowBrowser =
      settings.browserNotifications && getBrowserNotificationPermission() === 'granted';

    for (const reminder of newlyDue) {
      // Only fire browser alert for due_now / overdue OR calendar events entering lead window
      const shouldAlert =
        reminder.urgency === 'due_now' ||
        reminder.urgency === 'overdue' ||
        (reminder.sourceType === 'event' && reminder.urgency === 'upcoming');

      if (!shouldAlert) continue;

      if (canShowBrowser) {
        const sent = sendBrowserNotification({
          title: reminder.title,
          body: reminder.body,
          tag: reminder.key,
          onClick: () => setPopoverOpen(true),
        });
        if (sent) {
          shouldPlayChime = true;
        }
      } else if (settings.soundEnabled) {
        shouldPlayChime = true;
      }

      nextBrowserNotified = markReminderFired(nextBrowserNotified, reminder.key, nowMs);
    }

    if (shouldPlayChime && settings.soundEnabled) {
      playGentleChime();
    }

    // Phase 5D: At most ONE calm browser summary notification per day for smart nudges (no chime)
    if (canShowBrowser) {
      const todayISO = toISODate(now);
      const summaryKey = buildSmartNudgeDailySummaryKey(todayISO);
      if (
        !nextBrowserNotified[summaryKey] &&
        lastSummaryAttemptDayRef.current !== todayISO
      ) {
        const data = smartDataRef.current;
        const nudgesForAlert = evaluateSmartNudges(
          {
            tasks: data.tasks,
            habits: data.habits,
            goals: data.goals,
            events: data.events,
            timeBlocks: data.timeBlocks,
            quietHours: {
              quietHoursStart: settings.quietHoursStart,
              quietHoursEnd: settings.quietHoursEnd,
            },
            settings,
          },
          {
            now,
            snoozedMap: activeSnapshot.snoozed,
            dismissedMap: activeSnapshot.dismissed,
            respectQuietHours: true,
            respectDigestTime: true,
          }
        );

        const summary = buildDailyNudgeSummaryNotification(nudgesForAlert, todayISO);
        if (summary) {
          lastSummaryAttemptDayRef.current = todayISO;
          nextBrowserNotified = markReminderFired(nextBrowserNotified, summary.key, nowMs);
          sendBrowserNotification({
            title: summary.title,
            body: summary.body,
            tag: summary.tag,
            onClick: () => setPopoverOpen(true),
          });
        }
      }
    }

    if (
      nextBrowserNotified !== activeSnapshot.browserNotified ||
      Object.keys(activeSnapshot.snoozed).length !== Object.keys(currentRuntime.snoozed).length ||
      Object.keys(activeSnapshot.dismissed).length !==
        Object.keys(currentRuntime.dismissed).length ||
      Object.keys(activeSnapshot.browserNotified).length !==
        Object.keys(currentRuntime.browserNotified).length
    ) {
      commitRuntime({
        ...activeSnapshot,
        browserNotified: nextBrowserNotified,
      });
    }
  }, [commitRuntime]);

  // Immediate check on mount / settings change + 30s interval + tab focus / visibility catch-up
  useEffect(() => {
    checkRemindersNow();

    const interval = window.setInterval(checkRemindersNow, CHECK_INTERVAL_MS);

    const handleFocus = () => {
      checkRemindersNow();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkRemindersNow();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [checkRemindersNow, notificationSettings.enabled, activeUserId]);

  // Re-evaluate promptly when tasks, habits, events, goals, or notification settings change
  useEffect(() => {
    const timer = window.setTimeout(checkRemindersNow, 500);
    return () => window.clearTimeout(timer);
  }, [
    state.tasks,
    state.habits,
    state.events,
    state.goals,
    state.timeBlocks,
    notificationSettings,
    checkRemindersNow,
  ]);

  const isQuietHoursActive = useMemo(
    () => isWithinQuietHours(notificationSettings, tickNow),
    [notificationSettings, tickNow]
  );

  // In-app popover list (shows non-snoozed, non-dismissed reminders; still visible during quiet hours with a calm notice)
  const activeReminders = useMemo(() => {
    if (!notificationSettings.enabled) return [];
    return evaluateActiveReminders(state, notificationSettings, {
      now: tickNow,
      snoozedMap: runtime.snoozed,
      firedMap: runtime.dismissed,
      respectQuietHours: false,
      excludeFired: true,
    });
  }, [state, notificationSettings, tickNow, runtime.snoozed, runtime.dismissed]);

  const groupedReminders = useMemo<GroupedReminders>(() => {
    const dueNow: ActiveReminder[] = [];
    const overdue: ActiveReminder[] = [];
    const upcomingToday: ActiveReminder[] = [];
    const goalDeadlines: ActiveReminder[] = [];

    for (const r of activeReminders) {
      if (r.sourceType === 'goal') {
        goalDeadlines.push(r);
      } else if (r.urgency === 'overdue') {
        overdue.push(r);
      } else if (r.urgency === 'due_now') {
        dueNow.push(r);
      } else {
        upcomingToday.push(r);
      }
    }

    return { dueNow, overdue, upcomingToday, goalDeadlines };
  }, [activeReminders]);

  // Phase 5D: In-app smart nudges (kept separate from urgent unreadCount; visible calmly during quiet hours)
  const smartNudges = useMemo<SmartNudge[]>(() => {
    if (!notificationSettings.enabled) return [];
    return evaluateSmartNudges(
      {
        tasks: smartTasks,
        habits: smartHabits,
        goals: smartGoals,
        events: smartEvents,
        timeBlocks: smartTimeBlocks,
        quietHours: {
          quietHoursStart: notificationSettings.quietHoursStart,
          quietHoursEnd: notificationSettings.quietHoursEnd,
        },
        settings: notificationSettings,
      },
      {
        now: tickNow,
        snoozedMap: runtime.snoozed,
        dismissedMap: runtime.dismissed,
        respectQuietHours: false,
        respectDigestTime: true,
      }
    );
  }, [
    smartTasks,
    smartHabits,
    smartGoals,
    smartEvents,
    smartTimeBlocks,
    notificationSettings,
    tickNow,
    runtime.snoozed,
    runtime.dismissed,
  ]);

  const snooze = useCallback(
    (key: string, minutes: number) => {
      const nowMs = Date.now();
      const nextSnoozed = snoozeReminder(runtimeRef.current.snoozed, key, minutes, nowMs);
      // Remove from browserNotified so it can alert again cleanly when snooze expires
      const nextNotified = { ...runtimeRef.current.browserNotified };
      delete nextNotified[key];
      commitRuntime({
        ...runtimeRef.current,
        snoozed: nextSnoozed,
        browserNotified: nextNotified,
      });
    },
    [commitRuntime]
  );

  const dismiss = useCallback(
    (key: string) => {
      const nextDismissed = markReminderFired(runtimeRef.current.dismissed, key, Date.now());
      commitRuntime({
        ...runtimeRef.current,
        dismissed: nextDismissed,
      });
    },
    [commitRuntime]
  );

  const dismissAll = useCallback(() => {
    const nowMs = Date.now();
    let nextDismissed = { ...runtimeRef.current.dismissed };
    for (const r of activeReminders) {
      nextDismissed = markReminderFired(nextDismissed, r.key, nowMs);
    }
    commitRuntime({
      ...runtimeRef.current,
      dismissed: nextDismissed,
    });
  }, [activeReminders, commitRuntime]);

  const snoozeNudge = useCallback(
    (key: string) => {
      const nextSnoozed = snoozeSmartNudgeForToday(runtimeRef.current.snoozed, key, new Date());
      commitRuntime({
        ...runtimeRef.current,
        snoozed: nextSnoozed,
      });
    },
    [commitRuntime]
  );

  const dismissNudge = useCallback(
    (key: string) => {
      const nextDismissed = markReminderFired(runtimeRef.current.dismissed, key, Date.now());
      commitRuntime({
        ...runtimeRef.current,
        dismissed: nextDismissed,
      });
    },
    [commitRuntime]
  );

  const markTaskDone = useCallback(
    (taskId: string, reminderKey: string) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      if (task && !task.completed) {
        toggleTask(taskId);
      }
      dismiss(reminderKey);
    },
    [toggleTask, dismiss]
  );

  const requestPermission = useCallback(async (): Promise<NotificationPermissionState> => {
    const next = await requestBrowserNotificationPermission();
    setPermissionState(next);
    return next;
  }, []);

  const sendTestNotification = useCallback((): { ok: boolean; message: string } => {
    const perm = getBrowserNotificationPermission();
    setPermissionState(perm);

    if (notificationSettings.soundEnabled) {
      playGentleChime();
    }

    if (perm === 'granted') {
      const sent = sendBrowserNotification({
        title: 'MY 2027 Reminder Test',
        body: 'Notifications are gently active. Stay calm and focused today.',
        tag: 'my-2027-test-notification',
        onClick: () => setPopoverOpen(true),
      });
      if (sent) {
        return { ok: true, message: 'Test browser notification sent!' };
      }
      return {
        ok: false,
        message: 'Browser blocked constructing the notification. Check site notification settings.',
      };
    }

    if (perm === 'denied') {
      return {
        ok: false,
        message: 'Browser notifications are blocked. Enable them in your browser address bar settings.',
      };
    }

    if (perm === 'unsupported') {
      return {
        ok: false,
        message: notificationSettings.soundEnabled
          ? 'Browser notifications are unsupported here, so only the gentle chime was played.'
          : 'Browser notifications are not supported in this browser.',
      };
    }

    return {
      ok: false,
      message: notificationSettings.soundEnabled
        ? 'Chime played! Click "Enable browser notifications" above to allow desktop alerts.'
        : 'Click "Enable browser notifications" above to grant permission first.',
    };
  }, [notificationSettings.soundEnabled]);

  const togglePopover = useCallback(() => setPopoverOpen((v) => !v), []);

  const value = useMemo<ReminderContextValue>(
    () => ({
      activeReminders,
      groupedReminders,
      unreadCount: activeReminders.length,
      smartNudges,
      smartNudgeCount: smartNudges.length,
      isQuietHoursActive,
      permissionState,
      popoverOpen,
      setPopoverOpen,
      togglePopover,
      snooze,
      dismiss,
      dismissAll,
      snoozeNudge,
      dismissNudge,
      markTaskDone,
      requestPermission,
      sendTestNotification,
      checkRemindersNow,
    }),
    [
      activeReminders,
      groupedReminders,
      smartNudges,
      isQuietHoursActive,
      permissionState,
      popoverOpen,
      togglePopover,
      snooze,
      dismiss,
      dismissAll,
      snoozeNudge,
      dismissNudge,
      markTaskDone,
      requestPermission,
      sendTestNotification,
      checkRemindersNow,
    ]
  );

  return <ReminderContext.Provider value={value}>{children}</ReminderContext.Provider>;
}

export function useReminders(): ReminderContextValue {
  const ctx = useContext(ReminderContext);
  if (!ctx) throw new Error('useReminders must be used inside ReminderProvider');
  return ctx;
}
