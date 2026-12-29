import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type {
  BookItem,
  CalendarEvent,
  FinanceEntry,
  GardenPlantSpeciesId,
  GardenProgress,
  GoalItem,
  HabitItem,
  HealthDayRecord,
  JournalEntry,
  NoteItem,
  NotificationSettings,
  PastelColor,
  PlannerState,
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
import { createSeedState, QUOTES } from '../data/seedData';
import { generateId, getTodayISO, isValidISODate } from '../utils/dateUtils';
import {
  roundCurrency,
  sortTripsByStartDate,
  TRIP_CHECKLIST_CATEGORIES,
} from '../utils/travelUtils';
import {
  awardGardenXP,
  buildGardenEventKey,
  createDefaultGardenProgress,
  GARDEN_XP_VALUES,
  initializeGardenBaseline,
  plantGardenSpecies as plantGardenSpeciesUtil,
  sanitizeGardenProgress,
  STUDY_XP_BLOCK_HOURS,
  waterGardenPlot as waterGardenPlotUtil,
  type AwardXPResult,
  type GardenActionResult,
} from '../utils/gardenUtils';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  sanitizeNotificationSettings,
} from '../utils/reminderUtils';
import { useAuth } from './AuthContext';
import {
  checkSchemaStatus,
  countLocalRecords,
  countUnmigratedLocalRecords,
  fetchCloudPlannerState,
  fetchDailyActivitiesForDate,
  fetchUserFinanceBudgets,
  fetchUserFinanceTransactions,
  fetchUserGardenProgress,
  fetchUserHealthAndWorkouts,
  fetchUserNotificationSettings,
  fetchUserTravelAndExpenses,
  migrateLocalStateToCloud,
  REQUIRED_TABLES,
  syncDiffToCloud,
  upsertUserFinanceBudget,
  upsertUserGardenProgress,
  upsertUserNotificationSettings,
  type MigrationSummary,
  type SchemaStatus,
} from '../services/supabaseSync';
import {
  applyBackupToState,
  parseAndValidateBackup,
  serializeFullBackup,
  type BackupImportMode,
  type ParsedBackup,
  type ParseBackupResult,
} from '../utils/backupUtils';

const STORAGE_KEY = 'my-2027-life-planner-v1';
const BACKUP_STORAGE_KEY = 'my-2027-life-planner-local-backup-v1';
const MIGRATED_BY_KEY = 'my-2027-life-planner-migrated-by-v1';

function userStorageKey(userId: string): string {
  return `my-2027-life-planner-user-${userId}`;
}

function gardenStorageKey(userId: string | null): string {
  return userId
    ? `my-2027-garden-progress-user-${userId}`
    : 'my-2027-garden-progress-local-v1';
}

function notificationSettingsStorageKey(userId: string | null): string {
  return userId
    ? `my-2027-notification-settings-user-${userId}`
    : 'my-2027-notification-settings-local-v1';
}

function loadLocalGardenProgress(userId: string | null): GardenProgress | null {
  try {
    const raw = localStorage.getItem(gardenStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return sanitizeGardenProgress(parsed);
  } catch {
    return null;
  }
}

function loadLocalNotificationSettings(userId: string | null): NotificationSettings | null {
  try {
    const raw = localStorage.getItem(notificationSettingsStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return sanitizeNotificationSettings(parsed);
  } catch {
    return null;
  }
}

function createEmptyState(theme: 'light' | 'dark' = 'light'): PlannerState {
  return {
    theme,
    userName: 'Friend',
    dailyFocusText: '',
    quoteIndex: 0,
    readingGoal: 12,
    monthlyBudget: 0,
    tasks: [],
    habits: [],
    events: [],
    studySubjects: [],
    goals: [],
    books: [],
    notes: [],
    journalEntries: [],
    financeEntries: [],
    trips: [],
    travelExpenses: [],
    healthLog: {
      waterCups: 0,
      waterGoal: 8,
      sleepHours: 0,
      sleepGoal: 8,
      exerciseMinutes: 0,
      exerciseGoal: 45,
      steps: 0,
      stepsGoal: 9000,
      mindfulMinutes: 0,
      mindfulGoal: 20,
    },
    healthHistory: [],
    workouts: [],
    timeBlocks: [],
  };
}

function loadLegacyLocalState(): PlannerState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlannerState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return hydrateState(parsed, createEmptyState(parsed.theme === 'dark' ? 'dark' : 'light'));
  } catch {
    return null;
  }
}

function loadBackupLocalState(): PlannerState | null {
  try {
    const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlannerState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return hydrateState(parsed, createEmptyState(parsed.theme === 'dark' ? 'dark' : 'light'));
  } catch {
    return null;
  }
}

function loadUserCacheState(userId: string): PlannerState | null {
  try {
    const raw = localStorage.getItem(userStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PlannerState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return hydrateState(parsed, createEmptyState(parsed.theme === 'dark' ? 'dark' : 'light'));
  } catch {
    return null;
  }
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const seen = new Set(primary.map((item) => item.id));
  return [...primary, ...secondary.filter((item) => !seen.has(item.id))];
}

function mergeHealthHistory(primary: HealthDayRecord[], secondary: HealthDayRecord[]): HealthDayRecord[] {
  const seen = new Set(primary.map((r) => r.date));
  return [...primary, ...secondary.filter((r) => !seen.has(r.date))].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
}

/**
 * Non-destructively merges two PlannerStates: keeps all records from `primary`
 * and appends any unique records (by id/date) present only in `secondary`.
 */
function mergePlannerStates(primary: PlannerState, secondary: PlannerState): PlannerState {
  const primaryCount = countLocalRecords(primary);
  const usePrimaryMeta = primaryCount > 0 || (primary.userName && primary.userName !== 'Friend');
  return {
    ...primary,
    userName: usePrimaryMeta ? primary.userName : secondary.userName,
    dailyFocusText: primary.dailyFocusText || secondary.dailyFocusText,
    readingGoal: primary.readingGoal || secondary.readingGoal,
    monthlyBudget: primary.monthlyBudget || secondary.monthlyBudget,
    healthLog:
      primary.healthLog.waterCups > 0 ||
      primary.healthLog.sleepHours > 0 ||
      primary.healthLog.exerciseMinutes > 0 ||
      primary.healthLog.steps > 0 ||
      primary.healthLog.mindfulMinutes > 0
        ? primary.healthLog
        : secondary.healthLog,
    tasks: mergeById(primary.tasks, secondary.tasks),
    habits: mergeById(primary.habits, secondary.habits),
    events: mergeById(primary.events, secondary.events),
    studySubjects: mergeById(primary.studySubjects, secondary.studySubjects),
    goals: mergeById(primary.goals, secondary.goals),
    books: mergeById(primary.books, secondary.books),
    notes: mergeById(primary.notes, secondary.notes),
    journalEntries: mergeById(primary.journalEntries, secondary.journalEntries),
    financeEntries: mergeById(primary.financeEntries, secondary.financeEntries),
    trips: mergeById(primary.trips, secondary.trips),
    travelExpenses: mergeById(primary.travelExpenses, secondary.travelExpenses),
    workouts: mergeById(primary.workouts, secondary.workouts),
    timeBlocks: mergeById(primary.timeBlocks, secondary.timeBlocks),
    healthHistory: mergeHealthHistory(primary.healthHistory, secondary.healthHistory),
  };
}

function readMigratedBy(): string | null {
  try {
    return localStorage.getItem(MIGRATED_BY_KEY);
  } catch {
    return null;
  }
}

/**
 * Returns unclaimed legacy localStorage + backup records (merged non-destructively),
 * or null if another account on this browser already migrated the legacy backup.
 */
function getClaimedLegacyState(userId: string): PlannerState | null {
  const migratedBy = readMigratedBy();
  if (migratedBy && migratedBy !== userId) return null;
  const legacy = loadLegacyLocalState();
  const backup = loadBackupLocalState();
  if (legacy && backup) return mergePlannerStates(legacy, backup);
  return legacy ?? backup ?? null;
}

export type CloudSyncStatus = 'offline' | 'loading' | 'synced' | 'syncing' | 'schema-missing' | 'error';

export type NotesSaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'local-only';

export type ImportBackupResult =
  | {
      ok: true;
      recordCount: number;
      modulesRestored: number;
      financeBudgetsRestored: number;
      mode: BackupImportMode;
      warnings: string[];
    }
  | { ok: false; error: string };

interface PlannerContextValue {
  state: PlannerState;
  todayISO: string;
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  setUserName: (name: string) => void;
  setDailyFocusText: (text: string) => void;
  nextQuote: () => void;

  // Tasks
  addTask: (task: Omit<TaskItem, 'id' | 'createdAt' | 'completed'>) => void;
  updateTask: (id: string, patch: Partial<TaskItem>) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;

  // Habits
  addHabit: (habit: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => void;
  updateHabit: (id: string, patch: Partial<HabitItem>) => void;
  toggleHabitDate: (id: string, isoDate: string) => void;
  deleteHabit: (id: string) => void;

  // Events
  addEvent: (event: Omit<CalendarEvent, 'id'>) => void;
  updateEvent: (id: string, patch: Partial<CalendarEvent>) => void;
  deleteEvent: (id: string) => void;

  // Study
  updateStudyHours: (id: string, delta: number) => void;
  addStudySubject: (subject: string, targetHours: number, color: PastelColor) => void;
  updateStudySubject: (id: string, patch: { subject?: string; targetHours?: number; color?: PastelColor }) => void;
  deleteStudySubject: (id: string) => void;

  // Time blocks (date-specific daily activities)
  toggleTimeBlock: (id: string) => void;
  addTimeBlock: (time: string, title: string, duration: string, color: PastelColor, date?: string) => void;
  updateTimeBlock: (
    id: string,
    patch: { date?: string; time?: string; title?: string; duration?: string; color?: PastelColor; done?: boolean }
  ) => void;
  deleteTimeBlock: (id: string) => void;
  refreshActivitiesForDate: (dateISO: string) => Promise<void>;

  // Goals
  addGoal: (title: string, category: string, targetDate: string, color: PastelColor) => void;
  updateGoal: (id: string, patch: Partial<Omit<GoalItem, 'id'>>) => void;
  updateGoalProgress: (id: string, progress: number) => void;
  deleteGoal: (id: string) => void;

  // Health & Workouts
  updateHealthLog: (patch: Partial<PlannerState['healthLog']>) => void;
  updateHealthRecordForDate: (dateISO: string, patch: Partial<Omit<HealthDayRecord, 'date'>>) => void;
  refreshHealthAndWorkouts: () => Promise<void>;
  addWorkout: (workout: Omit<WorkoutItem, 'id'>) => void;
  updateWorkout: (id: string, patch: Partial<Omit<WorkoutItem, 'id'>>) => void;
  deleteWorkout: (id: string) => void;

  // Books
  setReadingGoal: (goal: number) => void;
  addBook: (
    book:
      | {
          title: string;
          author: string;
          totalPages: number;
          pagesRead?: number;
          status?: BookItem['status'];
          coverUrl?: string;
          color: PastelColor;
        }
      | string,
    author?: string,
    totalPages?: number,
    color?: PastelColor
  ) => void;
  updateBook: (id: string, patch: Partial<Omit<BookItem, 'id'>>) => void;
  updateBookProgress: (id: string, pagesRead: number) => void;
  deleteBook: (id: string) => void;

  // Notes
  addNote: (title: string, content: string, category: string, color: PastelColor, pinned?: boolean) => string;
  updateNote: (id: string, patch: Partial<Omit<NoteItem, 'id'>>) => void;
  togglePinNote: (id: string) => void;
  deleteNote: (id: string) => void;

  // Journal
  addJournalEntry: (
    entry:
      | {
          date?: string;
          title: string;
          body: string;
          mood: JournalEntry['mood'];
          gratitude?: string;
          highlight?: string;
          intention?: string;
        }
      | string,
    body?: string,
    mood?: JournalEntry['mood']
  ) => string;
  updateJournalEntry: (id: string, patch: Partial<Omit<JournalEntry, 'id'>>) => void;
  deleteJournalEntry: (id: string) => void;

  // Finance
  setMonthlyBudget: (amount: number) => void;
  addFinanceEntry: (
    title: string,
    amount: number,
    type: 'income' | 'expense',
    category: string,
    date?: string,
    notes?: string
  ) => void;
  updateFinanceEntry: (id: string, patch: Partial<Omit<FinanceEntry, 'id'>>) => void;
  deleteFinanceEntry: (id: string) => void;
  refreshFinanceTransactions: () => Promise<void>;

  // Trips & Travel Expenses
  addTrip: (trip: Omit<TripItem, 'id'>) => string;
  updateTrip: (id: string, patch: Partial<Omit<TripItem, 'id'>>) => void;
  deleteTrip: (id: string) => void;
  addTripActivity: (tripId: string, activity: Omit<TripActivity, 'id'>) => void;
  updateTripActivity: (tripId: string, activityId: string, patch: Partial<Omit<TripActivity, 'id'>>) => void;
  toggleTripActivity: (tripId: string, activityId: string) => void;
  deleteTripActivity: (tripId: string, activityId: string) => void;
  addTripChecklistItem: (
    tripId: string,
    text: string,
    options?: {
      category?: TripChecklistCategory;
      quantity?: number;
      itemType?: 'packing' | 'task';
    }
  ) => void;
  updateTripChecklistItem: (
    tripId: string,
    itemId: string,
    patch: Partial<Omit<TripChecklistItem, 'id'>>
  ) => void;
  toggleTripChecklistItem: (tripId: string, itemId: string) => void;
  deleteTripChecklistItem: (tripId: string, itemId: string) => void;
  addTravelExpense: (expense: Omit<TravelExpense, 'id'>) => string;
  updateTravelExpense: (id: string, patch: Partial<Omit<TravelExpense, 'id'>>) => void;
  deleteTravelExpense: (id: string) => void;
  refreshTravelData: () => Promise<void>;

  // Cloud Sync (Supabase)
  cloudStatus: CloudSyncStatus;
  cloudError: string | null;
  lastSyncedAt: string | null;
  missingTables: string[];
  hasPendingMigration: boolean;
  localBackupCount: number;
  dismissMigrationPrompt: () => void;
  migrateLocalToCloud: () => Promise<MigrationSummary>;
  syncNow: () => Promise<void>;
  recheckSchema: () => Promise<SchemaStatus>;

  // Notes save status
  notesSaveStatus: NotesSaveStatus;
  notesLastSavedAt: string | null;
  notesSaveError: string | null;

  // Data management
  exportData: () => string;
  exportFullBackup: () => Promise<string>;
  previewBackup: (rawJson: string) => ParseBackupResult;
  applyParsedBackup: (backup: ParsedBackup, mode: BackupImportMode) => Promise<ImportBackupResult>;
  importData: (rawJson: string, mode?: BackupImportMode) => Promise<ImportBackupResult>;
  resetSampleData: () => void;
  clearAllData: () => void;

  // Phase 3: Gamified Garden & Notification Settings (Stage 1 Data Layer)
  gardenProgress: GardenProgress;
  notificationSettings: NotificationSettings;
  awardXP: (eventKey: string, amount: number, dewDropsBonus?: number) => AwardXPResult;
  waterGardenPlot: (plotIndex: number) => GardenActionResult;
  plantGardenSpecies: (plotIndex: number, speciesId: GardenPlantSpeciesId) => GardenActionResult;
  updateNotificationSettings: (patch: Partial<NotificationSettings>) => void;
  refreshPhase3Data: () => Promise<void>;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);

function upsertHealthHistory(
  history: HealthDayRecord[],
  date: string,
  healthLog: PlannerState['healthLog']
): HealthDayRecord[] {
  const record: HealthDayRecord = {
    date,
    waterCups: healthLog.waterCups,
    sleepHours: healthLog.sleepHours,
    exerciseMinutes: healthLog.exerciseMinutes,
    steps: healthLog.steps,
    mindfulMinutes: healthLog.mindfulMinutes,
  };
  const existingIdx = history.findIndex((r) => r.date === date);
  const next =
    existingIdx >= 0
      ? history.map((r, i) => (i === existingIdx ? record : r))
      : [...history, record];
  return next.sort((a, b) => a.date.localeCompare(b.date));
}

function hydrateState(parsed: Partial<PlannerState>, seed: PlannerState): PlannerState {
  const mergedHealthLog: PlannerState['healthLog'] = {
    waterCups:
      typeof parsed.healthLog?.waterCups === 'number' && Number.isFinite(parsed.healthLog.waterCups)
        ? Math.max(0, parsed.healthLog.waterCups)
        : seed.healthLog.waterCups,
    waterGoal:
      typeof parsed.healthLog?.waterGoal === 'number' && parsed.healthLog.waterGoal > 0
        ? parsed.healthLog.waterGoal
        : seed.healthLog.waterGoal,
    sleepHours:
      typeof parsed.healthLog?.sleepHours === 'number' && Number.isFinite(parsed.healthLog.sleepHours)
        ? Math.max(0, parsed.healthLog.sleepHours)
        : seed.healthLog.sleepHours,
    sleepGoal:
      typeof parsed.healthLog?.sleepGoal === 'number' && parsed.healthLog.sleepGoal > 0
        ? parsed.healthLog.sleepGoal
        : seed.healthLog.sleepGoal,
    exerciseMinutes:
      typeof parsed.healthLog?.exerciseMinutes === 'number' &&
      Number.isFinite(parsed.healthLog.exerciseMinutes)
        ? Math.max(0, parsed.healthLog.exerciseMinutes)
        : seed.healthLog.exerciseMinutes,
    exerciseGoal:
      typeof parsed.healthLog?.exerciseGoal === 'number' && parsed.healthLog.exerciseGoal > 0
        ? parsed.healthLog.exerciseGoal
        : seed.healthLog.exerciseGoal,
    steps:
      typeof parsed.healthLog?.steps === 'number' && Number.isFinite(parsed.healthLog.steps)
        ? Math.max(0, parsed.healthLog.steps)
        : seed.healthLog.steps,
    stepsGoal:
      typeof parsed.healthLog?.stepsGoal === 'number' && parsed.healthLog.stepsGoal > 0
        ? parsed.healthLog.stepsGoal
        : seed.healthLog.stepsGoal,
    mindfulMinutes:
      typeof parsed.healthLog?.mindfulMinutes === 'number' &&
      Number.isFinite(parsed.healthLog.mindfulMinutes)
        ? Math.max(0, parsed.healthLog.mindfulMinutes)
        : seed.healthLog.mindfulMinutes,
    mindfulGoal:
      typeof parsed.healthLog?.mindfulGoal === 'number' && parsed.healthLog.mindfulGoal > 0
        ? parsed.healthLog.mindfulGoal
        : seed.healthLog.mindfulGoal,
  };

  return {
    ...seed,
    ...parsed,
    theme: parsed.theme === 'dark' ? 'dark' : 'light',
    userName: typeof parsed.userName === 'string' ? parsed.userName : seed.userName,
    dailyFocusText:
      typeof parsed.dailyFocusText === 'string' ? parsed.dailyFocusText : seed.dailyFocusText,
    quoteIndex:
      typeof parsed.quoteIndex === 'number' && Number.isFinite(parsed.quoteIndex)
        ? parsed.quoteIndex
        : 0,
    readingGoal:
      typeof parsed.readingGoal === 'number' && parsed.readingGoal > 0
        ? Math.round(parsed.readingGoal)
        : seed.readingGoal,
    monthlyBudget:
      typeof parsed.monthlyBudget === 'number' &&
      Number.isFinite(parsed.monthlyBudget) &&
      parsed.monthlyBudget >= 0
        ? parsed.monthlyBudget
        : seed.monthlyBudget,
    healthLog: mergedHealthLog,
    healthHistory: Array.isArray(parsed.healthHistory)
      ? parsed.healthHistory.filter((r) => r && typeof r.date === 'string')
      : seed.healthHistory,
    workouts: (() => {
      const source = Array.isArray(parsed.workouts) ? parsed.workouts : seed.workouts;
      const deduped = new Map<string, WorkoutItem>();
      for (const w of source) {
        if (!w || typeof w.id !== 'string' || !w.id.trim()) continue;
        const type = typeof w.type === 'string' && w.type.trim() ? w.type.trim() : 'Workout';
        deduped.set(w.id, {
          ...w,
          type,
          name: typeof w.name === 'string' && w.name.trim() ? w.name.trim() : type,
          durationMinutes:
            typeof w.durationMinutes === 'number' && Number.isFinite(w.durationMinutes)
              ? Math.max(1, Math.round(w.durationMinutes))
              : 1,
          intensity:
            w.intensity === 'Light' || w.intensity === 'Moderate' || w.intensity === 'Vigorous'
              ? w.intensity
              : 'Moderate',
        });
      }
      return Array.from(deduped.values()).sort((a, b) => b.date.localeCompare(a.date));
    })(),
    tasks: Array.isArray(parsed.tasks) ? parsed.tasks : seed.tasks,
    habits: Array.isArray(parsed.habits) ? parsed.habits : seed.habits,
    events: Array.isArray(parsed.events) ? parsed.events : seed.events,
    studySubjects: Array.isArray(parsed.studySubjects) ? parsed.studySubjects : seed.studySubjects,
    goals: Array.isArray(parsed.goals) ? parsed.goals : seed.goals,
    books: Array.isArray(parsed.books) ? parsed.books : seed.books,
    notes: Array.isArray(parsed.notes)
      ? parsed.notes.map((n) => ({ ...n, pinned: Boolean(n.pinned) }))
      : seed.notes,
    journalEntries: Array.isArray(parsed.journalEntries)
      ? parsed.journalEntries
      : seed.journalEntries,
    financeEntries: Array.isArray(parsed.financeEntries)
      ? parsed.financeEntries
      : seed.financeEntries,
    trips: Array.isArray(parsed.trips)
      ? sortTripsByStartDate(
          parsed.trips.map((tr) => ({
            ...tr,
            budget: Math.max(0, roundCurrency(Number(tr.budget) || 0)),
            activities: Array.isArray(tr.activities)
              ? tr.activities.map((a) => ({
                  ...a,
                  done: Boolean(a.done),
                }))
              : [],
            checklist: Array.isArray(tr.checklist)
              ? tr.checklist.map((c) => {
                  const cat: TripChecklistCategory =
                    c.category && TRIP_CHECKLIST_CATEGORIES.includes(c.category)
                      ? c.category
                      : 'Other';
                  const qty = Number(c.quantity);
                  return {
                    ...c,
                    done: Boolean(c.done),
                    category: cat,
                    quantity: Number.isFinite(qty) && qty >= 1 ? Math.round(qty) : 1,
                    itemType: c.itemType === 'task' ? 'task' : 'packing',
                  };
                })
              : [],
          }))
        )
      : sortTripsByStartDate(seed.trips),
    travelExpenses: Array.isArray(parsed.travelExpenses)
      ? parsed.travelExpenses
          .filter(
            (e): e is TravelExpense =>
              Boolean(e) &&
              typeof e.id === 'string' &&
              typeof e.tripId === 'string' &&
              typeof e.title === 'string'
          )
          .map((e) => ({
            ...e,
            amount: Math.max(0, roundCurrency(Number(e.amount) || 0)),
            category: typeof e.category === 'string' && e.category.trim() ? e.category.trim() : 'Other',
            date: typeof e.date === 'string' && isValidISODate(e.date) ? e.date : getTodayISO(),
            notes: typeof e.notes === 'string' && e.notes.trim() ? e.notes.trim() : undefined,
            isPaid: e.isPaid === undefined ? true : Boolean(e.isPaid),
          }))
          .sort((a, b) => b.date.localeCompare(a.date))
      : seed.travelExpenses,
    timeBlocks: (() => {
      const source = Array.isArray(parsed.timeBlocks) ? parsed.timeBlocks : seed.timeBlocks;
      const deduped = new Map<string, TimeBlock>();
      for (const b of source) {
        if (!b || typeof b.id !== 'string' || !b.id.trim()) continue;
        deduped.set(b.id, {
          ...b,
          date: typeof b.date === 'string' && isValidISODate(b.date) ? b.date : undefined,
        });
      }
      return Array.from(deduped.values()).sort(
        (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.time.localeCompare(b.time)
      );
    })(),
  };
}

function loadInitialState(): PlannerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as Partial<PlannerState>;
    if (!parsed || typeof parsed !== 'object') return createSeedState();
    return hydrateState(parsed, createSeedState());
  } catch {
    return createSeedState();
  }
}

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const { user, isConfigured } = useAuth();
  const [state, setState] = useState<PlannerState>(() =>
    isConfigured ? createEmptyState(loadInitialState().theme) : loadInitialState()
  );
  const todayISO = getTodayISO();

  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('offline');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [missingTables, setMissingTables] = useState<string[]>([]);
  const [hasPendingMigration, setHasPendingMigration] = useState(false);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [pendingMigrationCount, setPendingMigrationCount] = useState<number>(0);
  const [notesSaveStatus, setNotesSaveStatus] = useState<NotesSaveStatus>('idle');
  const [notesLastSavedAt, setNotesLastSavedAt] = useState<string | null>(null);
  const [notesSaveError, setNotesSaveError] = useState<string | null>(null);

  const lastSyncedSnapshotRef = React.useRef<PlannerState | null>(null);
  const cloudReadyForUserRef = React.useRef<string | null>(null);
  const notesDirtyRef = React.useRef<boolean>(false);
  const stateRef = React.useRef<PlannerState>(state);
  stateRef.current = state;

  // Phase 3 state (persisted in separate Supabase tables + per-user localStorage cache)
  const [gardenProgress, setGardenProgress] = useState<GardenProgress>(() => {
    if (isConfigured) return createDefaultGardenProgress();
    const cached = loadLocalGardenProgress(null);
    return cached ?? createDefaultGardenProgress();
  });
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(() => {
    if (isConfigured) return { ...DEFAULT_NOTIFICATION_SETTINGS };
    const cached = loadLocalNotificationSettings(null);
    return cached ?? { ...DEFAULT_NOTIFICATION_SETTINGS };
  });

  const gardenProgressRef = React.useRef<GardenProgress>(gardenProgress);
  gardenProgressRef.current = gardenProgress;
  const notificationSettingsRef = React.useRef<NotificationSettings>(notificationSettings);
  notificationSettingsRef.current = notificationSettings;
  const phase3GardenReadyForUserRef = React.useRef<string | null>(null);
  const phase3NotifReadyForUserRef = React.useRef<string | null>(null);
  const lastSyncedGardenRef = React.useRef<GardenProgress | null>(null);
  const lastSyncedNotifRef = React.useRef<NotificationSettings | null>(null);

  const commitGardenProgress = useCallback((next: GardenProgress) => {
    gardenProgressRef.current = next;
    setGardenProgress(next);
  }, []);

  const commitNotificationSettings = useCallback((next: NotificationSettings) => {
    notificationSettingsRef.current = next;
    setNotificationSettings(next);
  }, []);

  const awardXP = useCallback(
    (eventKey: string, amount: number, dewDropsBonus?: number): AwardXPResult => {
      const result = awardGardenXP(gardenProgressRef.current, {
        eventKey,
        amount,
        state: stateRef.current,
        todayISO,
        dewDropsBonus,
      });
      if (result.awarded) {
        commitGardenProgress(result.progress);
      }
      return result;
    },
    [todayISO, commitGardenProgress]
  );

  const waterGardenPlot = useCallback(
    (plotIndex: number): GardenActionResult => {
      const result = waterGardenPlotUtil(gardenProgressRef.current, plotIndex, todayISO);
      if (result.ok) {
        commitGardenProgress(result.progress);
      }
      return result;
    },
    [todayISO, commitGardenProgress]
  );

  const plantGardenSpecies = useCallback(
    (plotIndex: number, speciesId: GardenPlantSpeciesId): GardenActionResult => {
      const result = plantGardenSpeciesUtil(
        gardenProgressRef.current,
        plotIndex,
        speciesId,
        todayISO
      );
      if (result.ok) {
        commitGardenProgress(result.progress);
      }
      return result;
    },
    [todayISO, commitGardenProgress]
  );

  const updateNotificationSettings = useCallback(
    (patch: Partial<NotificationSettings>) => {
      const next = sanitizeNotificationSettings({
        ...notificationSettingsRef.current,
        ...patch,
      });
      commitNotificationSettings(next);
    },
    [commitNotificationSettings]
  );

  const markNotesMutated = useCallback(() => {
    notesDirtyRef.current = true;
    if (!isConfigured) {
      setNotesSaveStatus('local-only');
      setNotesSaveError(null);
      return;
    }
    if (!user || cloudReadyForUserRef.current !== user.id) {
      setNotesSaveStatus('error');
      setNotesSaveError('Cloud sync unavailable — note kept locally only.');
      return;
    }
    setNotesSaveStatus('saving');
    setNotesSaveError(null);
  }, [isConfigured, user]);

  const getLocalRecoveryCandidate = useCallback((userId: string): PlannerState | null => {
    const ownCache = loadUserCacheState(userId);
    const legacy = getClaimedLegacyState(userId);
    if (ownCache && legacy) {
      return countLocalRecords(ownCache) > 0
        ? mergePlannerStates(ownCache, legacy)
        : mergePlannerStates(legacy, ownCache);
    }
    return ownCache ?? legacy ?? null;
  }, []);

  const localBackupCount = React.useMemo(() => {
    if (pendingMigrationCount > 0 && hasPendingMigration) {
      return pendingMigrationCount;
    }
    if (user) {
      const candidate = getLocalRecoveryCandidate(user.id);
      if (candidate) return countLocalRecords(candidate);
      return countLocalRecords(state);
    }
    const legacy = loadLegacyLocalState();
    const backup = loadBackupLocalState();
    if (legacy && backup) return countLocalRecords(mergePlannerStates(legacy, backup));
    if (legacy) return countLocalRecords(legacy);
    if (backup) return countLocalRecords(backup);
    return countLocalRecords(state);
  }, [state, user, hasPendingMigration, pendingMigrationCount, getLocalRecoveryCandidate]);

  // Persist changes ONLY after the active user's data has been hydrated (prevents overwriting cache with empty state)
  useEffect(() => {
    try {
      if (isConfigured) {
        if (user && hydratedUserId === user.id) {
          localStorage.setItem(userStorageKey(user.id), JSON.stringify(state));
        }
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [state, user, hydratedUserId, isConfigured]);

  // Persist Phase 3 gardenProgress to per-user localStorage once hydrated
  useEffect(() => {
    try {
      if (isConfigured) {
        if (user && hydratedUserId === user.id) {
          localStorage.setItem(gardenStorageKey(user.id), JSON.stringify(gardenProgress));
        }
      } else {
        localStorage.setItem(gardenStorageKey(null), JSON.stringify(gardenProgress));
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [gardenProgress, user, hydratedUserId, isConfigured]);

  // Persist Phase 3 notificationSettings to per-user localStorage once hydrated
  useEffect(() => {
    try {
      if (isConfigured) {
        if (user && hydratedUserId === user.id) {
          localStorage.setItem(
            notificationSettingsStorageKey(user.id),
            JSON.stringify(notificationSettings)
          );
        }
      } else {
        localStorage.setItem(
          notificationSettingsStorageKey(null),
          JSON.stringify(notificationSettings)
        );
      }
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [notificationSettings, user, hydratedUserId, isConfigured]);

  // Offline/local-only one-time baseline initialization for existing planner history
  useEffect(() => {
    if (isConfigured) return;
    if (gardenProgressRef.current.initializedFromHistory) return;
    const initialized = initializeGardenBaseline(
      gardenProgressRef.current,
      stateRef.current,
      todayISO
    );
    commitGardenProgress(initialized);
  }, [isConfigured, todayISO, commitGardenProgress]);

  const hydratePhase3ForUser = useCallback(
    async (
      targetUserId: string,
      plannerSnapshot: PlannerState,
      isCancelled: () => boolean
    ) => {
      const localGarden = loadLocalGardenProgress(targetUserId);
      const localNotif = loadLocalNotificationSettings(targetUserId);

      const [gardenSettled, notifSettled] = await Promise.allSettled([
        fetchUserGardenProgress(targetUserId),
        fetchUserNotificationSettings(targetUserId),
      ]);
      if (isCancelled()) return;

      if (gardenSettled.status === 'fulfilled') {
        const { progress: remoteGarden, tableAvailable } = gardenSettled.value;
        if (tableAvailable) {
          if (remoteGarden) {
            const nextGarden = remoteGarden.initializedFromHistory
              ? remoteGarden
              : initializeGardenBaseline(remoteGarden, plannerSnapshot, todayISO);
            lastSyncedGardenRef.current = remoteGarden;
            phase3GardenReadyForUserRef.current = targetUserId;
            commitGardenProgress(nextGarden);
          } else {
            // No row in Supabase yet: seed once from local cache or existing planner history
            const seedBase = localGarden ?? createDefaultGardenProgress();
            const initialized = seedBase.initializedFromHistory
              ? seedBase
              : initializeGardenBaseline(seedBase, plannerSnapshot, todayISO);
            lastSyncedGardenRef.current = null;
            phase3GardenReadyForUserRef.current = targetUserId;
            commitGardenProgress(initialized);
          }
        } else {
          // Table missing in an older database deployment — keep safe local progress only
          phase3GardenReadyForUserRef.current = null;
          lastSyncedGardenRef.current = null;
          const fallback = localGarden ?? createDefaultGardenProgress();
          const initialized = fallback.initializedFromHistory
            ? fallback
            : initializeGardenBaseline(fallback, plannerSnapshot, todayISO);
          commitGardenProgress(initialized);
        }
      } else {
        // Network/auth issue — preserve local progress without attempting blind overwrites
        phase3GardenReadyForUserRef.current = null;
        if (localGarden) {
          commitGardenProgress(localGarden);
        }
      }

      if (notifSettled.status === 'fulfilled') {
        const { settings: remoteNotif, tableAvailable } = notifSettled.value;
        if (tableAvailable) {
          if (remoteNotif) {
            lastSyncedNotifRef.current = remoteNotif;
            phase3NotifReadyForUserRef.current = targetUserId;
            commitNotificationSettings(remoteNotif);
          } else {
            const fallbackNotif = localNotif ?? { ...DEFAULT_NOTIFICATION_SETTINGS };
            lastSyncedNotifRef.current = null;
            phase3NotifReadyForUserRef.current = targetUserId;
            commitNotificationSettings(fallbackNotif);
          }
        } else {
          phase3NotifReadyForUserRef.current = null;
          lastSyncedNotifRef.current = null;
          if (localNotif) commitNotificationSettings(localNotif);
        }
      } else {
        phase3NotifReadyForUserRef.current = null;
        if (localNotif) commitNotificationSettings(localNotif);
      }
    },
    [todayISO, commitGardenProgress, commitNotificationSettings]
  );

  const refreshPhase3Data = useCallback(async (): Promise<void> => {
    if (!isConfigured || !user) return;
    await hydratePhase3ForUser(user.id, stateRef.current, () => false);
  }, [isConfigured, user, hydratePhase3ForUser]);

  const loadUserWorkspace = useCallback(
    async (
      targetUser: { id: string; email?: string; user_metadata?: Record<string, unknown> },
      isCancelled: () => boolean
    ) => {
      setCloudStatus('loading');
      setCloudError(null);
      setHasPendingMigration(false);
      setPendingMigrationCount(0);

      // Build safe local candidate from user's own cache + unclaimed legacy/backup records
      const localCandidate = getLocalRecoveryCandidate(targetUser.id);
      const fallbackName =
        (typeof targetUser.user_metadata?.display_name === 'string' &&
          targetUser.user_metadata.display_name.trim()) ||
        targetUser.email?.split('@')[0] ||
        'Friend';

      if (localCandidate && countLocalRecords(localCandidate) > 0) {
        setState(localCandidate);
      } else if (localCandidate) {
        setState({ ...localCandidate, userName: localCandidate.userName || fallbackName });
      } else {
        setState((prev) => ({ ...createEmptyState(prev.theme), userName: fallbackName }));
      }

      try {
        const res = await fetchCloudPlannerState(targetUser.id, todayISO);
        if (isCancelled()) return;

        if (res.schemaMissing) {
          setCloudStatus('schema-missing');
          setMissingTables([...REQUIRED_TABLES]);
          cloudReadyForUserRef.current = null;
          lastSyncedSnapshotRef.current = null;
          // Mark hydrated so new tasks/habits created offline/pre-schema persist safely to user cache
          setHydratedUserId(targetUser.id);
          return;
        }

        if (res.hasCloudData) {
          const cloudState = hydrateState(res.state, {
            ...createEmptyState(stateRef.current.theme),
            userName: fallbackName,
          });
          // Preserve any legacy local-only workouts that are not yet in Supabase
          // (keeps lastSyncedSnapshotRef anchored to cloud truth so migration remains additive)
          const cloudWorkoutIds = new Set(cloudState.workouts.map((w) => w.id));
          const unsyncedLocalWorkouts = (localCandidate?.workouts ?? []).filter(
            (w) => !cloudWorkoutIds.has(w.id)
          );
          const displayState =
            unsyncedLocalWorkouts.length > 0
              ? {
                  ...cloudState,
                  workouts: [...cloudState.workouts, ...unsyncedLocalWorkouts].sort((a, b) =>
                    b.date.localeCompare(a.date)
                  ),
                }
              : cloudState;

          lastSyncedSnapshotRef.current = cloudState;
          cloudReadyForUserRef.current = targetUser.id;
          setState(displayState);
          setHydratedUserId(targetUser.id);
          setMissingTables([]);
          setCloudStatus('synced');
          setLastSyncedAt(new Date().toISOString());

          const missingCount = localCandidate
            ? countUnmigratedLocalRecords(localCandidate, cloudState)
            : 0;
          if (missingCount > 0) {
            setPendingMigrationCount(missingCount);
            setHasPendingMigration(true);
          } else {
            setPendingMigrationCount(0);
            setHasPendingMigration(false);
          }

          await hydratePhase3ForUser(targetUser.id, displayState, isCancelled);
        } else {
          const localCount = localCandidate ? countLocalRecords(localCandidate) : 0;
          let snapshotForPhase3: PlannerState;
          if (localCandidate && localCount > 0) {
            snapshotForPhase3 = localCandidate;
            setState(localCandidate);
            setHydratedUserId(targetUser.id);
            setPendingMigrationCount(localCount);
            setHasPendingMigration(true);
            cloudReadyForUserRef.current = null;
            lastSyncedSnapshotRef.current = null;
          } else {
            const fresh = hydrateState(res.state, {
              ...createEmptyState(stateRef.current.theme),
              userName: fallbackName,
            });
            snapshotForPhase3 = fresh;
            setState(fresh);
            setHydratedUserId(targetUser.id);
            setPendingMigrationCount(0);
            setHasPendingMigration(false);
            lastSyncedSnapshotRef.current = fresh;
            cloudReadyForUserRef.current = targetUser.id;
          }
          setMissingTables([]);
          setCloudStatus('synced');
          setLastSyncedAt(new Date().toISOString());

          await hydratePhase3ForUser(targetUser.id, snapshotForPhase3, isCancelled);
        }
      } catch (err) {
        if (isCancelled()) return;
        // Keep any recovered local data visible and allow safe local editing while reporting the error
        setHydratedUserId(targetUser.id);
        setCloudStatus('error');
        setCloudError(err instanceof Error ? err.message : 'Unable to connect to Supabase.');
        await hydratePhase3ForUser(targetUser.id, stateRef.current, isCancelled);
      }
    },
    [getLocalRecoveryCandidate, todayISO, hydratePhase3ForUser]
  );

  // Load ONLY the signed-in user's data; clear memory state immediately on sign-out
  useEffect(() => {
    if (!isConfigured) {
      return;
    }

    if (!user) {
      cloudReadyForUserRef.current = null;
      lastSyncedSnapshotRef.current = null;
      setHydratedUserId(null);
      setState((prev) => createEmptyState(prev.theme));
      setCloudStatus('offline');
      setCloudError(null);
      setHasPendingMigration(false);
      setPendingMigrationCount(0);
      setMissingTables([]);
      setLastSyncedAt(null);
      notesDirtyRef.current = false;
      setNotesSaveStatus('idle');
      setNotesLastSavedAt(null);
      setNotesSaveError(null);
      phase3GardenReadyForUserRef.current = null;
      phase3NotifReadyForUserRef.current = null;
      lastSyncedGardenRef.current = null;
      lastSyncedNotifRef.current = null;
      commitGardenProgress(createDefaultGardenProgress());
      commitNotificationSettings({ ...DEFAULT_NOTIFICATION_SETTINGS });
      return;
    }

    let cancelled = false;
    void loadUserWorkspace(user, () => cancelled);

    return () => {
      cancelled = true;
    };
  }, [isConfigured, user, loadUserWorkspace, commitGardenProgress, commitNotificationSettings]);

  // Debounced Supabase upsert for public.garden_progress (1 row per user)
  useEffect(() => {
    if (!isConfigured || !user) return;
    if (phase3GardenReadyForUserRef.current !== user.id) return;
    if (lastSyncedGardenRef.current === gardenProgress) return;

    const timer = window.setTimeout(() => {
      if (phase3GardenReadyForUserRef.current !== user.id) return;
      const snapshot = gardenProgressRef.current;
      if (lastSyncedGardenRef.current === snapshot) return;
      upsertUserGardenProgress(user.id, snapshot)
        .then(() => {
          lastSyncedGardenRef.current = snapshot;
        })
        .catch(() => {
          // Local cache remains intact; next mutation or refresh retries cleanly
        });
    }, 800);

    return () => window.clearTimeout(timer);
  }, [gardenProgress, user, isConfigured]);

  // Debounced Supabase upsert for public.notification_settings (1 row per user)
  useEffect(() => {
    if (!isConfigured || !user) return;
    if (phase3NotifReadyForUserRef.current !== user.id) return;
    if (lastSyncedNotifRef.current === notificationSettings) return;

    const timer = window.setTimeout(() => {
      if (phase3NotifReadyForUserRef.current !== user.id) return;
      const snapshot = notificationSettingsRef.current;
      if (lastSyncedNotifRef.current === snapshot) return;
      upsertUserNotificationSettings(user.id, snapshot)
        .then(() => {
          lastSyncedNotifRef.current = snapshot;
        })
        .catch(() => {
          // Local cache remains intact; next mutation or refresh retries cleanly
        });
    }, 800);

    return () => window.clearTimeout(timer);
  }, [notificationSettings, user, isConfigured]);

  // Debounced incremental diff sync when authenticated and cloud workspace is active
  useEffect(() => {
    if (!isConfigured || !user) return;
    if (cloudReadyForUserRef.current !== user.id) return;
    const prevSnap = lastSyncedSnapshotRef.current;
    if (!prevSnap || prevSnap === state) return;

    const timer = window.setTimeout(() => {
      const targetNext = stateRef.current;
      const targetPrev = lastSyncedSnapshotRef.current;
      if (!targetPrev || targetPrev === targetNext || cloudReadyForUserRef.current !== user.id) return;

      const includesNotes = targetPrev.notes !== targetNext.notes || notesDirtyRef.current;
      if (includesNotes) {
        setNotesSaveStatus('saving');
        setNotesSaveError(null);
      }

      setCloudStatus('syncing');
      syncDiffToCloud(user.id, targetPrev, targetNext, todayISO)
        .then((res) => {
          if (res.schemaMissing) {
            setCloudStatus('schema-missing');
            setMissingTables([...REQUIRED_TABLES]);
            cloudReadyForUserRef.current = null;
            if (includesNotes) {
              setNotesSaveStatus('error');
              setNotesSaveError('Database tables missing — note not saved to cloud.');
            }
            return;
          }
          lastSyncedSnapshotRef.current = targetNext;
          const syncedTime = new Date().toISOString();
          setCloudStatus('synced');
          setCloudError(null);
          setLastSyncedAt(syncedTime);
          if (includesNotes) {
            if (targetNext.notes === stateRef.current.notes) {
              notesDirtyRef.current = false;
              setNotesSaveStatus('saved');
              setNotesLastSavedAt(syncedTime);
              setNotesSaveError(null);
            } else {
              // Newer edits arrived while this write was in flight
              setNotesSaveStatus('saving');
            }
          }
        })
        .catch((err) => {
          const msg = err instanceof Error ? err.message : 'Sync failed.';
          setCloudStatus('error');
          setCloudError(msg);
          if (includesNotes) {
            setNotesSaveStatus('error');
            setNotesSaveError(msg);
          }
        });
    }, 600);

    return () => window.clearTimeout(timer);
  }, [state, user, isConfigured, todayISO]);

  const dismissMigrationPrompt = useCallback(() => {
    setHasPendingMigration(false);
  }, []);

  const recheckSchema = useCallback(async (): Promise<SchemaStatus> => {
    const status = await checkSchemaStatus();
    setMissingTables(status.missingTables);
    if (status.ready) {
      setCloudError(null);
      if (user) {
        await loadUserWorkspace(user, () => false);
      } else {
        setCloudStatus('synced');
      }
    } else if (status.missingTables.length > 0) {
      setCloudStatus('schema-missing');
      setCloudError(null);
    } else if (status.error) {
      setCloudStatus('error');
      setCloudError(status.error);
    }
    return status;
  }, [user, loadUserWorkspace]);

  const migrateLocalToCloud = useCallback(async (): Promise<MigrationSummary> => {
    if (!user) throw new Error('Please sign in first.');
    const migratedBy = readMigratedBy();
    if (migratedBy && migratedBy !== user.id) {
      throw new Error('This browser’s legacy data was already migrated by another account.');
    }

    const recovery = getLocalRecoveryCandidate(user.id);
    const sourceState = recovery
      ? mergePlannerStates(stateRef.current, recovery)
      : stateRef.current;

    setCloudStatus('syncing');
    setCloudError(null);
    try {
      // Always save a non-destructive local backup snapshot before migration
      try {
        localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(sourceState));
      } catch {
        // Ignore quota errors
      }
      const summary = await migrateLocalStateToCloud(user.id, sourceState, todayISO);

      // Re-fetch from Supabase to VERIFY migration succeeded before marking migrated
      const verified = await fetchCloudPlannerState(user.id, todayISO);
      if (verified.schemaMissing) {
        setCloudStatus('schema-missing');
        setMissingTables([...REQUIRED_TABLES]);
        throw new Error(
          'Supabase tables are still missing. Run supabase/migrations/2027_life_planner_full_schema.sql first.'
        );
      }

      const verifiedState = hydrateState(verified.state, {
        ...createEmptyState(stateRef.current.theme),
        workouts: sourceState.workouts,
      });

      // Keep local STORAGE_KEY and BACKUP_STORAGE_KEY intact — only record claim after verified fetch
      try {
        localStorage.setItem(MIGRATED_BY_KEY, user.id);
      } catch {
        // Ignore storage errors
      }

      setState(verifiedState);
      setHydratedUserId(user.id);
      lastSyncedSnapshotRef.current = verifiedState;
      cloudReadyForUserRef.current = user.id;
      setHasPendingMigration(false);
      setPendingMigrationCount(0);
      setMissingTables([]);
      setCloudStatus('synced');
      setLastSyncedAt(new Date().toISOString());
      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Migration failed.';
      if (/schema cache|does not exist|PGRST205/i.test(msg)) {
        setCloudStatus('schema-missing');
        setMissingTables([...REQUIRED_TABLES]);
      } else {
        setCloudStatus('error');
      }
      setCloudError(msg);
      throw err;
    }
  }, [user, todayISO, getLocalRecoveryCandidate]);

  const syncNow = useCallback(async (): Promise<void> => {
    if (!user) return;
    const targetPrev = lastSyncedSnapshotRef.current;
    const targetNext = stateRef.current;
    const includesNotes = Boolean(
      (targetPrev && targetPrev.notes !== targetNext.notes) || notesDirtyRef.current
    );
    if (includesNotes) {
      setNotesSaveStatus('saving');
      setNotesSaveError(null);
    }
    setCloudStatus('syncing');
    setCloudError(null);
    try {
      if (cloudReadyForUserRef.current === user.id && targetPrev) {
        const res = await syncDiffToCloud(
          user.id,
          targetPrev,
          targetNext,
          todayISO
        );
        if (res.schemaMissing) {
          setCloudStatus('schema-missing');
          setMissingTables([...REQUIRED_TABLES]);
          cloudReadyForUserRef.current = null;
          if (includesNotes) {
            setNotesSaveStatus('error');
            setNotesSaveError('Database tables missing — note not saved to cloud.');
          }
          return;
        }
        lastSyncedSnapshotRef.current = targetNext;
        const syncedTime = new Date().toISOString();
        setMissingTables([]);
        setCloudStatus('synced');
        setLastSyncedAt(syncedTime);
        if (includesNotes) {
          if (targetNext.notes === stateRef.current.notes) {
            notesDirtyRef.current = false;
            setNotesSaveStatus('saved');
            setNotesLastSavedAt(syncedTime);
            setNotesSaveError(null);
          } else {
            setNotesSaveStatus('saving');
          }
        }
      } else {
        await loadUserWorkspace(user, () => false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed.';
      if (/schema cache|does not exist|PGRST205/i.test(msg)) {
        setCloudStatus('schema-missing');
        setMissingTables([...REQUIRED_TABLES]);
      } else {
        setCloudStatus('error');
      }
      setCloudError(msg);
      if (includesNotes) {
        setNotesSaveStatus('error');
        setNotesSaveError(msg);
      }
      throw err;
    }
  }, [user, todayISO, loadUserWorkspace]);

  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  const setTheme = useCallback((theme: 'light' | 'dark') => {
    setState((prev) => ({ ...prev, theme }));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((prev) => ({ ...prev, theme: prev.theme === 'light' ? 'dark' : 'light' }));
  }, []);

  const setUserName = useCallback((userName: string) => {
    setState((prev) => ({ ...prev, userName }));
  }, []);

  const setDailyFocusText = useCallback((dailyFocusText: string) => {
    setState((prev) => ({ ...prev, dailyFocusText }));
  }, []);

  const nextQuote = useCallback(() => {
    setState((prev) => ({ ...prev, quoteIndex: (prev.quoteIndex + 1) % QUOTES.length }));
  }, []);

  // Tasks
  const addTask = useCallback(
    (task: Omit<TaskItem, 'id' | 'createdAt' | 'completed'>) => {
      const item: TaskItem = {
        ...task,
        id: generateId('t'),
        completed: false,
        createdAt: todayISO,
      };
      setState((prev) => ({ ...prev, tasks: [item, ...prev.tasks] }));
    },
    [todayISO]
  );

  const updateTask = useCallback((id: string, patch: Partial<TaskItem>) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  }, []);

  const toggleTask = useCallback(
    (id: string) => {
      const existing = stateRef.current.tasks.find((t) => t.id === id);
      const willComplete = Boolean(existing && !existing.completed);
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== id) return t;
          const nextCompleted = !t.completed;
          return {
            ...t,
            completed: nextCompleted,
            completedAt: nextCompleted ? todayISO : undefined,
          };
        }),
      }));
      if (willComplete) {
        awardXP(buildGardenEventKey.task(id), GARDEN_XP_VALUES.task);
      }
    },
    [todayISO, awardXP]
  );

  const deleteTask = useCallback((id: string) => {
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
  }, []);

  // Habits
  const addHabit = useCallback(
    (habit: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => {
      const item: HabitItem = {
        ...habit,
        id: generateId('h'),
        completedDates: [],
        createdAt: todayISO,
      };
      setState((prev) => ({ ...prev, habits: [...prev.habits, item] }));
    },
    [todayISO]
  );

  const updateHabit = useCallback((id: string, patch: Partial<HabitItem>) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)),
    }));
  }, []);

  const toggleHabitDate = useCallback(
    (id: string, isoDate: string) => {
      const existing = stateRef.current.habits.find((h) => h.id === id);
      const willComplete = Boolean(existing && !existing.completedDates.includes(isoDate));
      setState((prev) => ({
        ...prev,
        habits: prev.habits.map((h) => {
          if (h.id !== id) return h;
          const exists = h.completedDates.includes(isoDate);
          return {
            ...h,
            completedDates: exists
              ? h.completedDates.filter((d) => d !== isoDate)
              : [...h.completedDates, isoDate],
          };
        }),
      }));
      if (willComplete) {
        awardXP(buildGardenEventKey.habit(id, isoDate), GARDEN_XP_VALUES.habit);
      }
    },
    [awardXP]
  );

  const deleteHabit = useCallback((id: string) => {
    setState((prev) => ({ ...prev, habits: prev.habits.filter((h) => h.id !== id) }));
  }, []);

  // Events
  const addEvent = useCallback((event: Omit<CalendarEvent, 'id'>) => {
    const item: CalendarEvent = { ...event, id: generateId('e') };
    setState((prev) => ({ ...prev, events: [...prev.events, item] }));
  }, []);

  const updateEvent = useCallback((id: string, patch: Partial<CalendarEvent>) => {
    setState((prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  }, []);

  const deleteEvent = useCallback((id: string) => {
    setState((prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== id) }));
  }, []);

  // Study
  const updateStudyHours = useCallback(
    (id: string, delta: number) => {
      const existing = stateRef.current.studySubjects.find((s) => s.id === id);
      const prevHours = existing ? Math.max(0, existing.hours) : 0;
      const nextHours = existing ? Math.max(0, Math.round((existing.hours + delta) * 10) / 10) : 0;
      setState((prev) => ({
        ...prev,
        studySubjects: prev.studySubjects.map((s) =>
          s.id === id ? { ...s, hours: Math.max(0, Math.round((s.hours + delta) * 10) / 10) } : s
        ),
      }));
      if (existing && delta > 0) {
        const prevBuckets = Math.floor(prevHours / STUDY_XP_BLOCK_HOURS);
        const nextBuckets = Math.floor(nextHours / STUDY_XP_BLOCK_HOURS);
        for (let b = prevBuckets; b < nextBuckets; b++) {
          // Deduplicate against baseline study_base:<id>:<b> keys as well as live milestones
          const baseKey = buildGardenEventKey.studyBaseline(id, b);
          if (!gardenProgressRef.current.awardedEvents.includes(baseKey)) {
            awardXP(buildGardenEventKey.studyBlock(id, 'milestone', b), GARDEN_XP_VALUES.study);
          }
        }
      }
    },
    [awardXP]
  );

  const addStudySubject = useCallback((subject: string, targetHours: number, color: PastelColor) => {
    const item: StudySession = {
      id: generateId('s'),
      subject,
      hours: 0,
      targetHours: Math.max(1, targetHours),
      color,
    };
    setState((prev) => ({ ...prev, studySubjects: [...prev.studySubjects, item] }));
  }, []);

  const updateStudySubject = useCallback(
    (id: string, patch: { subject?: string; targetHours?: number; color?: PastelColor }) => {
      setState((prev) => ({
        ...prev,
        studySubjects: prev.studySubjects.map((s) => {
          if (s.id !== id) return s;
          return {
            ...s,
            subject: patch.subject !== undefined ? patch.subject.trim() || s.subject : s.subject,
            targetHours:
              patch.targetHours !== undefined && Number.isFinite(patch.targetHours)
                ? Math.max(1, Math.min(100, Math.round(patch.targetHours * 10) / 10))
                : s.targetHours,
            color: patch.color ?? s.color,
          };
        }),
      }));
    },
    []
  );

  const deleteStudySubject = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      studySubjects: prev.studySubjects.filter((s) => s.id !== id),
    }));
  }, []);

  // Time blocks (date-specific daily activities)
  const toggleTimeBlock = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      timeBlocks: prev.timeBlocks.map((b) => (b.id === id ? { ...b, done: !b.done } : b)),
    }));
  }, []);

  const addTimeBlock = useCallback(
    (time: string, title: string, duration: string, color: PastelColor, date?: string) => {
      const targetDate = date && isValidISODate(date) ? date : todayISO;
      const newBlock: TimeBlock = {
        id: generateId('tb'),
        date: targetDate,
        time,
        title,
        duration,
        done: false,
        color,
      };
      setState((prev) => ({
        ...prev,
        timeBlocks: [...prev.timeBlocks, newBlock].sort(
          (a, b) => (a.date ?? todayISO).localeCompare(b.date ?? todayISO) || a.time.localeCompare(b.time)
        ),
      }));
    },
    [todayISO]
  );

  const updateTimeBlock = useCallback(
    (
      id: string,
      patch: { date?: string; time?: string; title?: string; duration?: string; color?: PastelColor; done?: boolean }
    ) => {
      setState((prev) => ({
        ...prev,
        timeBlocks: prev.timeBlocks
          .map((b) => {
            if (b.id !== id) return b;
            const nextDate =
              patch.date !== undefined && isValidISODate(patch.date)
                ? patch.date
                : b.date;
            return {
              ...b,
              ...patch,
              date: nextDate,
            };
          })
          .sort(
            (a, b) => (a.date ?? todayISO).localeCompare(b.date ?? todayISO) || a.time.localeCompare(b.time)
          ),
      }));
    },
    [todayISO]
  );

  const deleteTimeBlock = useCallback((id: string) => {
    setState((prev) => ({ ...prev, timeBlocks: prev.timeBlocks.filter((b) => b.id !== id) }));
  }, []);

  const refreshActivitiesForDate = useCallback(
    async (dateISO: string): Promise<void> => {
      if (!isConfigured || !user || !isValidISODate(dateISO)) return;
      if (cloudReadyForUserRef.current !== user.id) return;

      const remoteRows = await fetchDailyActivitiesForDate(user.id, dateISO);
      if (cloudReadyForUserRef.current !== user.id) return;
      const prevSnap = lastSyncedSnapshotRef.current;

      // Avoid clobbering unsaved local edits if the user just edited activities locally
      const hasPendingLocalTimeBlockEdits = Boolean(
        prevSnap && prevSnap.timeBlocks !== stateRef.current.timeBlocks
      );
      if (hasPendingLocalTimeBlockEdits) return;

      const mergeForDate = (existing: TimeBlock[]): TimeBlock[] => {
        const otherDays = existing.filter((b) => (b.date ?? todayISO) !== dateISO);
        const deduped = new Map<string, TimeBlock>();
        for (const row of otherDays) deduped.set(row.id, row);
        for (const row of remoteRows) deduped.set(row.id, row);
        return Array.from(deduped.values()).sort(
          (a, b) => (a.date ?? todayISO).localeCompare(b.date ?? todayISO) || a.time.localeCompare(b.time)
        );
      };

      if (prevSnap) {
        const nextSnap: PlannerState = { ...prevSnap, timeBlocks: mergeForDate(prevSnap.timeBlocks) };
        lastSyncedSnapshotRef.current = nextSnap;
      }
      setState((prev) => {
        const nextList = mergeForDate(prev.timeBlocks);
        if (
          nextList.length === prev.timeBlocks.length &&
          nextList.every((item, idx) => {
            const p = prev.timeBlocks[idx];
            return (
              p &&
              p.id === item.id &&
              p.date === item.date &&
              p.time === item.time &&
              p.title === item.title &&
              p.duration === item.duration &&
              p.done === item.done &&
              p.color === item.color
            );
          })
        ) {
          return prev;
        }
        return { ...prev, timeBlocks: nextList };
      });
    },
    [isConfigured, user, todayISO]
  );

  // Goals
  const addGoal = useCallback((title: string, category: string, targetDate: string, color: PastelColor) => {
    const item: GoalItem = { id: generateId('g'), title, category, targetDate, progress: 0, color };
    setState((prev) => ({ ...prev, goals: [...prev.goals, item] }));
  }, []);

  const updateGoal = useCallback(
    (id: string, patch: Partial<Omit<GoalItem, 'id'>>) => {
      const existing = stateRef.current.goals.find((g) => g.id === id);
      const nextProgress =
        patch.progress !== undefined && Number.isFinite(patch.progress)
          ? Math.min(100, Math.max(0, Math.round(patch.progress)))
          : existing?.progress ?? 0;
      setState((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => {
          if (g.id !== id) return g;
          return {
            ...g,
            title: patch.title !== undefined ? patch.title.trim() || g.title : g.title,
            category: patch.category ?? g.category,
            targetDate: patch.targetDate ?? g.targetDate,
            color: patch.color ?? g.color,
            progress:
              patch.progress !== undefined && Number.isFinite(patch.progress)
                ? Math.min(100, Math.max(0, Math.round(patch.progress)))
                : g.progress,
          };
        }),
      }));
      if (existing) {
        if (nextProgress >= 50) {
          awardXP(buildGardenEventKey.goal50(id), GARDEN_XP_VALUES.goal50);
        }
        if (nextProgress >= 100) {
          awardXP(buildGardenEventKey.goal100(id), GARDEN_XP_VALUES.goal100);
        }
      }
    },
    [awardXP]
  );

  const updateGoalProgress = useCallback(
    (id: string, progress: number) => {
      const clamped = Math.min(100, Math.max(0, Math.round(progress)));
      const exists = stateRef.current.goals.some((g) => g.id === id);
      setState((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === id ? { ...g, progress: clamped } : g)),
      }));
      if (exists) {
        if (clamped >= 50) {
          awardXP(buildGardenEventKey.goal50(id), GARDEN_XP_VALUES.goal50);
        }
        if (clamped >= 100) {
          awardXP(buildGardenEventKey.goal100(id), GARDEN_XP_VALUES.goal100);
        }
      }
    },
    [awardXP]
  );

  const deleteGoal = useCallback((id: string) => {
    setState((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
  }, []);

  // Health & Workouts
  const updateHealthLog = useCallback(
    (patch: Partial<PlannerState['healthLog']>) => {
      setState((prev) => {
        const nextHealthLog = { ...prev.healthLog, ...patch };
        return {
          ...prev,
          healthLog: nextHealthLog,
          healthHistory: upsertHealthHistory(prev.healthHistory, todayISO, nextHealthLog),
        };
      });
    },
    [todayISO]
  );

  const updateHealthRecordForDate = useCallback(
    (dateISO: string, patch: Partial<Omit<HealthDayRecord, 'date'>>) => {
      if (!isValidISODate(dateISO)) return;
      if (dateISO === todayISO) {
        setState((prev) => {
          const nextHealthLog = {
            ...prev.healthLog,
            ...(patch.waterCups !== undefined ? { waterCups: Math.max(0, patch.waterCups) } : {}),
            ...(patch.sleepHours !== undefined ? { sleepHours: Math.max(0, patch.sleepHours) } : {}),
            ...(patch.exerciseMinutes !== undefined
              ? { exerciseMinutes: Math.max(0, patch.exerciseMinutes) }
              : {}),
            ...(patch.steps !== undefined ? { steps: Math.max(0, patch.steps) } : {}),
            ...(patch.mindfulMinutes !== undefined
              ? { mindfulMinutes: Math.max(0, patch.mindfulMinutes) }
              : {}),
          };
          return {
            ...prev,
            healthLog: nextHealthLog,
            healthHistory: upsertHealthHistory(prev.healthHistory, todayISO, nextHealthLog),
          };
        });
        return;
      }

      // Updating a historical or future date must NEVER overwrite today's healthLog
      setState((prev) => {
        const existing = prev.healthHistory.find((r) => r.date === dateISO);
        const updatedRecord: HealthDayRecord = {
          date: dateISO,
          waterCups: Math.max(0, patch.waterCups ?? existing?.waterCups ?? 0),
          sleepHours: Math.max(0, patch.sleepHours ?? existing?.sleepHours ?? 0),
          exerciseMinutes: Math.max(0, patch.exerciseMinutes ?? existing?.exerciseMinutes ?? 0),
          steps: Math.max(0, patch.steps ?? existing?.steps ?? 0),
          mindfulMinutes: Math.max(0, patch.mindfulMinutes ?? existing?.mindfulMinutes ?? 0),
        };
        const nextHistory = existing
          ? prev.healthHistory.map((r) => (r.date === dateISO ? updatedRecord : r))
          : [...prev.healthHistory, updatedRecord].sort((a, b) => a.date.localeCompare(b.date));
        return {
          ...prev,
          healthHistory: nextHistory,
        };
      });
    },
    [todayISO]
  );

  const refreshHealthAndWorkouts = useCallback(async () => {
    if (!isConfigured || !user || cloudReadyForUserRef.current !== user.id) return;
    const expectedUserId = user.id;
    const remote = await fetchUserHealthAndWorkouts(expectedUserId, todayISO);
    if (cloudReadyForUserRef.current !== expectedUserId) {
      return;
    }

    const prevSnap = lastSyncedSnapshotRef.current;
    const hasPendingLocalHealth = Boolean(
      prevSnap &&
        (prevSnap.healthHistory !== stateRef.current.healthHistory ||
          prevSnap.healthLog !== stateRef.current.healthLog ||
          prevSnap.workouts !== stateRef.current.workouts)
    );
    if (hasPendingLocalHealth) return;

    const todayRec = remote.healthHistory.find((r) => r.date === todayISO);
    const applyToState = (base: PlannerState): PlannerState => {
      const nextHealthLog: PlannerState['healthLog'] = {
        ...base.healthLog,
        waterCups: todayRec?.waterCups ?? 0,
        sleepHours: todayRec?.sleepHours ?? 0,
        exerciseMinutes: todayRec?.exerciseMinutes ?? 0,
        steps: todayRec?.steps ?? 0,
        mindfulMinutes: todayRec?.mindfulMinutes ?? 0,
      };
      return {
        ...base,
        healthLog: nextHealthLog,
        healthHistory: remote.healthHistory,
        workouts: remote.workoutsTableAvailable ? remote.workouts : base.workouts,
      };
    };

    if (prevSnap) {
      lastSyncedSnapshotRef.current = applyToState(prevSnap);
    }
    setState((prev) => applyToState(prev));
  }, [isConfigured, user, todayISO]);

  const addWorkout = useCallback(
    (workout: Omit<WorkoutItem, 'id'>) => {
      const cleanType = workout.type.trim() || 'Workout';
      const cleanName = (workout.name && workout.name.trim()) || cleanType;
      const item: WorkoutItem = {
        ...workout,
        id: generateId('w'),
        name: cleanName,
        type: cleanType,
        durationMinutes: Math.max(1, Math.round(workout.durationMinutes)),
      };
      setState((prev) => {
        const nextWorkouts = [item, ...prev.workouts].sort((a, b) => b.date.localeCompare(a.date));
        const affectedDate = item.date;
        if (affectedDate === todayISO) {
          const nextMinutes = prev.healthLog.exerciseMinutes + item.durationMinutes;
          const nextHealthLog = { ...prev.healthLog, exerciseMinutes: nextMinutes };
          return {
            ...prev,
            workouts: nextWorkouts,
            healthLog: nextHealthLog,
            healthHistory: upsertHealthHistory(prev.healthHistory, todayISO, nextHealthLog),
          };
        }
        const existing = prev.healthHistory.find((r) => r.date === affectedDate);
        const updatedRecord: HealthDayRecord = existing
          ? { ...existing, exerciseMinutes: existing.exerciseMinutes + item.durationMinutes }
          : {
              date: affectedDate,
              waterCups: 0,
              sleepHours: 0,
              exerciseMinutes: item.durationMinutes,
              steps: 0,
              mindfulMinutes: 0,
            };
        const nextHistory = existing
          ? prev.healthHistory.map((r) => (r.date === affectedDate ? updatedRecord : r))
          : [...prev.healthHistory, updatedRecord].sort((a, b) => a.date.localeCompare(b.date));
        return {
          ...prev,
          workouts: nextWorkouts,
          healthHistory: nextHistory,
        };
      });
      awardXP(buildGardenEventKey.workout(item.id), GARDEN_XP_VALUES.workout);
    },
    [todayISO, awardXP]
  );

  const updateWorkout = useCallback(
    (id: string, patch: Partial<Omit<WorkoutItem, 'id'>>) => {
      setState((prev) => {
        const old = prev.workouts.find((w) => w.id === id);
        if (!old) return prev;
        const nextType = patch.type !== undefined ? patch.type.trim() || old.type : old.type;
        const nextName =
          patch.name !== undefined
            ? patch.name.trim() || nextType
            : old.name && old.name.trim()
              ? old.name
              : nextType;
        const updated: WorkoutItem = {
          ...old,
          ...patch,
          name: nextName,
          type: nextType,
          durationMinutes:
            patch.durationMinutes !== undefined
              ? Math.max(1, Math.round(patch.durationMinutes))
              : old.durationMinutes,
        };
        const nextWorkouts = prev.workouts
          .map((w) => (w.id === id ? updated : w))
          .sort((a, b) => b.date.localeCompare(a.date));

        let nextHealthLog = prev.healthLog;
        let nextHistory = [...prev.healthHistory];

        const applyDelta = (date: string, delta: number) => {
          if (delta === 0) return;
          if (date === todayISO) {
            nextHealthLog = {
              ...nextHealthLog,
              exerciseMinutes: Math.max(0, nextHealthLog.exerciseMinutes + delta),
            };
            nextHistory = upsertHealthHistory(nextHistory, todayISO, nextHealthLog);
          } else {
            const idx = nextHistory.findIndex((r) => r.date === date);
            if (idx >= 0) {
              nextHistory = nextHistory.map((r, i) =>
                i === idx ? { ...r, exerciseMinutes: Math.max(0, r.exerciseMinutes + delta) } : r
              );
            } else if (delta > 0) {
              nextHistory = [
                ...nextHistory,
                { date, waterCups: 0, sleepHours: 0, exerciseMinutes: delta, steps: 0, mindfulMinutes: 0 },
              ].sort((a, b) => a.date.localeCompare(b.date));
            }
          }
        };

        if (old.date === updated.date) {
          applyDelta(old.date, updated.durationMinutes - old.durationMinutes);
        } else {
          applyDelta(old.date, -old.durationMinutes);
          applyDelta(updated.date, updated.durationMinutes);
        }

        return {
          ...prev,
          workouts: nextWorkouts,
          healthLog: nextHealthLog,
          healthHistory: nextHistory,
        };
      });
    },
    [todayISO]
  );

  const deleteWorkout = useCallback(
    (id: string) => {
      setState((prev) => {
        const old = prev.workouts.find((w) => w.id === id);
        if (!old) return prev;
        const nextWorkouts = prev.workouts.filter((w) => w.id !== id);
        if (old.date === todayISO) {
          const nextHealthLog = {
            ...prev.healthLog,
            exerciseMinutes: Math.max(0, prev.healthLog.exerciseMinutes - old.durationMinutes),
          };
          return {
            ...prev,
            workouts: nextWorkouts,
            healthLog: nextHealthLog,
            healthHistory: upsertHealthHistory(prev.healthHistory, todayISO, nextHealthLog),
          };
        }
        const nextHistory = prev.healthHistory.map((r) =>
          r.date === old.date
            ? { ...r, exerciseMinutes: Math.max(0, r.exerciseMinutes - old.durationMinutes) }
            : r
        );
        return {
          ...prev,
          workouts: nextWorkouts,
          healthHistory: nextHistory,
        };
      });
    },
    [todayISO]
  );

  // Books
  const setReadingGoal = useCallback((goal: number) => {
    const safeGoal = Math.max(1, Math.min(365, Math.round(goal)));
    setState((prev) => ({ ...prev, readingGoal: safeGoal }));
  }, []);

  const addBook = useCallback(
    (
      bookOrTitle:
        | {
            title: string;
            author: string;
            totalPages: number;
            pagesRead?: number;
            status?: BookItem['status'];
            coverUrl?: string;
            color: PastelColor;
          }
        | string,
      author?: string,
      totalPages?: number,
      color?: PastelColor
    ) => {
      const payload =
        typeof bookOrTitle === 'string'
          ? {
              title: bookOrTitle,
              author: author ?? 'Unknown',
              totalPages: totalPages ?? 200,
              pagesRead: 0,
              status: 'Up Next' as BookItem['status'],
              coverUrl: undefined,
              color: color ?? 'lavender',
            }
          : bookOrTitle;

      const safeTotal = Math.max(1, Math.round(payload.totalPages));
      const requestedStatus = payload.status;
      let safePages = Math.min(safeTotal, Math.max(0, Math.round(payload.pagesRead ?? 0)));
      let finalStatus: BookItem['status'] =
        requestedStatus ??
        (safePages === 0 ? 'Up Next' : safePages >= safeTotal ? 'Finished' : 'Reading');

      if (finalStatus === 'Finished') {
        safePages = safeTotal;
      } else if (finalStatus === 'Up Next' && !payload.pagesRead) {
        safePages = 0;
      }

      const item: BookItem = {
        id: generateId('b'),
        title: payload.title.trim(),
        author: payload.author.trim() || 'Unknown Author',
        coverUrl: payload.coverUrl?.trim() || undefined,
        pagesRead: safePages,
        totalPages: safeTotal,
        status: finalStatus,
        color: payload.color,
      };
      setState((prev) => ({ ...prev, books: [item, ...prev.books] }));
    },
    []
  );

  const updateBook = useCallback(
    (id: string, patch: Partial<Omit<BookItem, 'id'>>) => {
      const existing = stateRef.current.books.find((b) => b.id === id);
      let willFinish = false;
      if (existing) {
        const totalPages =
          patch.totalPages !== undefined
            ? Math.max(1, Math.round(patch.totalPages))
            : existing.totalPages;
        let pagesRead =
          patch.pagesRead !== undefined
            ? Math.min(totalPages, Math.max(0, Math.round(patch.pagesRead)))
            : Math.min(totalPages, existing.pagesRead);
        let status = patch.status ?? existing.status;
        if (patch.status === 'Finished') {
          pagesRead = totalPages;
        } else if (patch.pagesRead !== undefined && patch.status === undefined) {
          status = pagesRead === 0 ? 'Up Next' : pagesRead >= totalPages ? 'Finished' : 'Reading';
        }
        willFinish = status === 'Finished';
      }

      setState((prev) => ({
        ...prev,
        books: prev.books.map((b) => {
          if (b.id !== id) return b;
          const totalPages =
            patch.totalPages !== undefined
              ? Math.max(1, Math.round(patch.totalPages))
              : b.totalPages;
          let pagesRead =
            patch.pagesRead !== undefined
              ? Math.min(totalPages, Math.max(0, Math.round(patch.pagesRead)))
              : Math.min(totalPages, b.pagesRead);
          let status = patch.status ?? b.status;

          if (patch.status === 'Finished') {
            pagesRead = totalPages;
          } else if (patch.pagesRead !== undefined && patch.status === undefined) {
            status = pagesRead === 0 ? 'Up Next' : pagesRead >= totalPages ? 'Finished' : 'Reading';
          } else if (
            patch.status === 'Up Next' &&
            patch.pagesRead === undefined &&
            b.status === 'Finished'
          ) {
            pagesRead = 0;
          } else if (
            patch.status === 'Reading' &&
            pagesRead >= totalPages &&
            patch.pagesRead === undefined
          ) {
            pagesRead = Math.max(0, totalPages - 1);
          }

          return {
            ...b,
            ...patch,
            title: patch.title !== undefined ? patch.title.trim() || b.title : b.title,
            author:
              patch.author !== undefined ? patch.author.trim() || 'Unknown Author' : b.author,
            coverUrl:
              patch.coverUrl !== undefined ? patch.coverUrl.trim() || undefined : b.coverUrl,
            totalPages,
            pagesRead,
            status,
          };
        }),
      }));

      if (willFinish) {
        awardXP(buildGardenEventKey.book(id), GARDEN_XP_VALUES.book);
      }
    },
    [awardXP]
  );

  const updateBookProgress = useCallback(
    (id: string, pagesRead: number) => {
      const existing = stateRef.current.books.find((b) => b.id === id);
      const willFinish = Boolean(
        existing && Math.min(existing.totalPages, Math.max(0, Math.round(pagesRead))) >= existing.totalPages
      );
      setState((prev) => ({
        ...prev,
        books: prev.books.map((b) => {
          if (b.id !== id) return b;
          const clamped = Math.min(b.totalPages, Math.max(0, Math.round(pagesRead)));
          const status: BookItem['status'] =
            clamped === 0 ? 'Up Next' : clamped >= b.totalPages ? 'Finished' : 'Reading';
          return { ...b, pagesRead: clamped, status };
        }),
      }));
      if (willFinish) {
        awardXP(buildGardenEventKey.book(id), GARDEN_XP_VALUES.book);
      }
    },
    [awardXP]
  );

  const deleteBook = useCallback((id: string) => {
    setState((prev) => ({ ...prev, books: prev.books.filter((b) => b.id !== id) }));
  }, []);

  // Notes
  const addNote = useCallback(
    (title: string, content: string, category: string, color: PastelColor, pinned = false) => {
      const id = generateId('n');
      const item: NoteItem = {
        id,
        title,
        content,
        category,
        pinned,
        updatedAt: todayISO,
        color,
      };
      markNotesMutated();
      setState((prev) => ({ ...prev, notes: [item, ...prev.notes] }));
      return id;
    },
    [todayISO, markNotesMutated]
  );

  const updateNote = useCallback(
    (id: string, patch: Partial<Omit<NoteItem, 'id'>>) => {
      markNotesMutated();
      setState((prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === id ? { ...n, ...patch, updatedAt: todayISO } : n
        ),
      }));
    },
    [todayISO, markNotesMutated]
  );

  const togglePinNote = useCallback(
    (id: string) => {
      markNotesMutated();
      setState((prev) => ({
        ...prev,
        notes: prev.notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n)),
      }));
    },
    [markNotesMutated]
  );

  const deleteNote = useCallback(
    (id: string) => {
      markNotesMutated();
      setState((prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) }));
    },
    [markNotesMutated]
  );

  // Journal
  const addJournalEntry = useCallback(
    (
      entryOrTitle:
        | {
            date?: string;
            title: string;
            body: string;
            mood: JournalEntry['mood'];
            gratitude?: string;
            highlight?: string;
            intention?: string;
          }
        | string,
      body?: string,
      mood?: JournalEntry['mood']
    ) => {
      const id = generateId('j');
      const item: JournalEntry =
        typeof entryOrTitle === 'string'
          ? {
              id,
              date: todayISO,
              title: entryOrTitle,
              body: body ?? '',
              mood: mood ?? 'Calm',
            }
          : {
              id,
              date: entryOrTitle.date || todayISO,
              title: entryOrTitle.title,
              body: entryOrTitle.body,
              mood: entryOrTitle.mood,
              gratitude: entryOrTitle.gratitude?.trim() || undefined,
              highlight: entryOrTitle.highlight?.trim() || undefined,
              intention: entryOrTitle.intention?.trim() || undefined,
            };
      setState((prev) => ({
        ...prev,
        journalEntries: [item, ...prev.journalEntries].sort((a, b) => b.date.localeCompare(a.date)),
      }));
      awardXP(buildGardenEventKey.journal(item.date), GARDEN_XP_VALUES.journal);
      return id;
    },
    [todayISO, awardXP]
  );

  const updateJournalEntry = useCallback((id: string, patch: Partial<Omit<JournalEntry, 'id'>>) => {
    setState((prev) => ({
      ...prev,
      journalEntries: prev.journalEntries
        .map((j) => (j.id === id ? { ...j, ...patch } : j))
        .sort((a, b) => b.date.localeCompare(a.date)),
    }));
  }, []);

  const deleteJournalEntry = useCallback((id: string) => {
    setState((prev) => ({ ...prev, journalEntries: prev.journalEntries.filter((j) => j.id !== id) }));
  }, []);

  // Finance
  const setMonthlyBudget = useCallback((amount: number) => {
    if (!Number.isFinite(amount)) return;
    setState((prev) => ({ ...prev, monthlyBudget: Math.max(0, Math.round(amount * 100) / 100) }));
  }, []);

  const addFinanceEntry = useCallback(
    (
      title: string,
      amount: number,
      type: 'income' | 'expense',
      category: string,
      date?: string,
      notes?: string
    ) => {
      const cleanNotes = notes && notes.trim() ? notes.trim() : undefined;
      const item: FinanceEntry = {
        id: generateId('f'),
        title: title.trim(),
        amount: Math.max(0, Math.round(amount * 100) / 100),
        type,
        category: category.trim() || (type === 'income' ? 'Income' : 'Other'),
        date: date && isValidISODate(date) ? date : todayISO,
        ...(cleanNotes ? { notes: cleanNotes } : {}),
      };
      setState((prev) => ({
        ...prev,
        financeEntries: [item, ...prev.financeEntries].sort((a, b) => b.date.localeCompare(a.date)),
      }));
    },
    [todayISO]
  );

  const updateFinanceEntry = useCallback((id: string, patch: Partial<Omit<FinanceEntry, 'id'>>) => {
    setState((prev) => ({
      ...prev,
      financeEntries: prev.financeEntries
        .map((f) => {
          if (f.id !== id) return f;
          const nextNotes =
            'notes' in patch
              ? patch.notes && patch.notes.trim()
                ? patch.notes.trim()
                : undefined
              : f.notes;
          return {
            ...f,
            ...patch,
            title: patch.title !== undefined ? patch.title.trim() || f.title : f.title,
            category: patch.category !== undefined ? patch.category.trim() || f.category : f.category,
            date: patch.date && isValidISODate(patch.date) ? patch.date : f.date,
            notes: nextNotes,
            amount:
              patch.amount !== undefined
                ? Math.max(0, Math.round(patch.amount * 100) / 100)
                : f.amount,
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date)),
    }));
  }, []);

  const deleteFinanceEntry = useCallback((id: string) => {
    setState((prev) => ({ ...prev, financeEntries: prev.financeEntries.filter((f) => f.id !== id) }));
  }, []);

  const refreshFinanceTransactions = useCallback(async () => {
    if (!isConfigured || !user || cloudReadyForUserRef.current !== user.id) return;
    const expectedUserId = user.id;
    const remoteRows = await fetchUserFinanceTransactions(expectedUserId, todayISO);
    if (cloudReadyForUserRef.current !== expectedUserId) return;
    const prevSnap = lastSyncedSnapshotRef.current;
    if (prevSnap && prevSnap.financeEntries !== stateRef.current.financeEntries) return;
    if (prevSnap) {
      lastSyncedSnapshotRef.current = { ...prevSnap, financeEntries: remoteRows };
    }
    setState((prev) => ({ ...prev, financeEntries: remoteRows }));
  }, [isConfigured, user, todayISO]);

  // Trips & Travel Expenses
  const addTrip = useCallback((trip: Omit<TripItem, 'id'>) => {
    const id = generateId('tr');
    const safeBudget = Number.isFinite(trip.budget) ? Math.max(0, roundCurrency(trip.budget)) : 0;
    const item: TripItem = {
      ...trip,
      id,
      destination: trip.destination.trim(),
      budget: safeBudget,
      notes: trip.notes?.trim() || undefined,
      activities: (trip.activities ?? []).map((a) => ({ ...a, done: Boolean(a.done) })),
      checklist: (trip.checklist ?? []).map((c) => ({
        ...c,
        category:
          c.category && TRIP_CHECKLIST_CATEGORIES.includes(c.category) ? c.category : 'Other',
        quantity: Number.isFinite(Number(c.quantity)) && Number(c.quantity) >= 1 ? Math.round(Number(c.quantity)) : 1,
        itemType: c.itemType === 'task' ? 'task' : 'packing',
      })),
    };
    setState((prev) => ({ ...prev, trips: sortTripsByStartDate([...prev.trips, item]) }));
    return id;
  }, []);

  const updateTrip = useCallback((id: string, patch: Partial<Omit<TripItem, 'id'>>) => {
    setState((prev) => ({
      ...prev,
      trips: sortTripsByStartDate(
        prev.trips.map((tr) => {
          if (tr.id !== id) return tr;
          const nextBudget =
            patch.budget !== undefined
              ? Number.isFinite(patch.budget)
                ? Math.max(0, roundCurrency(patch.budget))
                : tr.budget
              : tr.budget;
          return {
            ...tr,
            ...patch,
            destination:
              patch.destination !== undefined
                ? patch.destination.trim() || tr.destination
                : tr.destination,
            budget: nextBudget,
            notes: 'notes' in patch ? patch.notes?.trim() || undefined : tr.notes,
          };
        })
      ),
    }));
  }, []);

  const deleteTrip = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      trips: prev.trips.filter((tr) => tr.id !== id),
      travelExpenses: prev.travelExpenses.filter((e) => e.tripId !== id),
    }));
  }, []);

  const addTripActivity = useCallback((tripId: string, activity: Omit<TripActivity, 'id'>) => {
    const newActivity: TripActivity = {
      ...activity,
      id: generateId('ta'),
      day: Math.max(1, Math.round(activity.day)),
      done: Boolean(activity.done),
    };
    setState((prev) => ({
      ...prev,
      trips: prev.trips.map((tr) => {
        if (tr.id !== tripId) return tr;
        const activities = [...(tr.activities ?? []), newActivity].sort(
          (a, b) => a.day - b.day || a.time.localeCompare(b.time)
        );
        return { ...tr, activities };
      }),
    }));
  }, []);

  const updateTripActivity = useCallback(
    (tripId: string, activityId: string, patch: Partial<Omit<TripActivity, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        trips: prev.trips.map((tr) => {
          if (tr.id !== tripId) return tr;
          const activities = (tr.activities ?? [])
            .map((a) =>
              a.id === activityId
                ? {
                    ...a,
                    ...patch,
                    day: patch.day !== undefined ? Math.max(1, Math.round(patch.day)) : a.day,
                  }
                : a
            )
            .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
          return { ...tr, activities };
        }),
      }));
    },
    []
  );

  const toggleTripActivity = useCallback((tripId: string, activityId: string) => {
    setState((prev) => ({
      ...prev,
      trips: prev.trips.map((tr) =>
        tr.id === tripId
          ? {
              ...tr,
              activities: (tr.activities ?? []).map((a) =>
                a.id === activityId ? { ...a, done: !a.done } : a
              ),
            }
          : tr
      ),
    }));
  }, []);

  const deleteTripActivity = useCallback((tripId: string, activityId: string) => {
    setState((prev) => ({
      ...prev,
      trips: prev.trips.map((tr) =>
        tr.id === tripId
          ? { ...tr, activities: (tr.activities ?? []).filter((a) => a.id !== activityId) }
          : tr
      ),
    }));
  }, []);

  const addTripChecklistItem = useCallback(
    (
      tripId: string,
      text: string,
      options?: {
        category?: TripChecklistCategory;
        quantity?: number;
        itemType?: 'packing' | 'task';
      }
    ) => {
      const cleanText = text.trim();
      if (!cleanText) return;
      const category: TripChecklistCategory =
        options?.category && TRIP_CHECKLIST_CATEGORIES.includes(options.category)
          ? options.category
          : 'Other';
      const rawQty = Number(options?.quantity);
      const quantity = Number.isFinite(rawQty) && rawQty >= 1 ? Math.round(rawQty) : 1;
      const itemType: 'packing' | 'task' = options?.itemType === 'task' ? 'task' : 'packing';
      const item: TripChecklistItem = {
        id: generateId('tc'),
        text: cleanText,
        done: false,
        category,
        quantity,
        itemType,
      };
      setState((prev) => ({
        ...prev,
        trips: prev.trips.map((tr) =>
          tr.id === tripId ? { ...tr, checklist: [...(tr.checklist ?? []), item] } : tr
        ),
      }));
    },
    []
  );

  const updateTripChecklistItem = useCallback(
    (tripId: string, itemId: string, patch: Partial<Omit<TripChecklistItem, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        trips: prev.trips.map((tr) => {
          if (tr.id !== tripId) return tr;
          return {
            ...tr,
            checklist: (tr.checklist ?? []).map((c) => {
              if (c.id !== itemId) return c;
              const nextCat: TripChecklistCategory =
                patch.category !== undefined && TRIP_CHECKLIST_CATEGORIES.includes(patch.category)
                  ? patch.category
                  : c.category && TRIP_CHECKLIST_CATEGORIES.includes(c.category)
                  ? c.category
                  : 'Other';
              const nextQty =
                patch.quantity !== undefined
                  ? Number.isFinite(Number(patch.quantity)) && Number(patch.quantity) >= 1
                    ? Math.round(Number(patch.quantity))
                    : 1
                  : c.quantity ?? 1;
              return {
                ...c,
                ...patch,
                text: patch.text !== undefined ? patch.text.trim() || c.text : c.text,
                category: nextCat,
                quantity: nextQty,
                itemType:
                  patch.itemType !== undefined
                    ? patch.itemType === 'task'
                      ? 'task'
                      : 'packing'
                    : c.itemType === 'task'
                    ? 'task'
                    : 'packing',
              };
            }),
          };
        }),
      }));
    },
    []
  );

  const toggleTripChecklistItem = useCallback((tripId: string, itemId: string) => {
    setState((prev) => ({
      ...prev,
      trips: prev.trips.map((tr) =>
        tr.id === tripId
          ? {
              ...tr,
              checklist: (tr.checklist ?? []).map((c) =>
                c.id === itemId ? { ...c, done: !c.done } : c
              ),
            }
          : tr
      ),
    }));
  }, []);

  const deleteTripChecklistItem = useCallback((tripId: string, itemId: string) => {
    setState((prev) => ({
      ...prev,
      trips: prev.trips.map((tr) =>
        tr.id === tripId
          ? { ...tr, checklist: (tr.checklist ?? []).filter((c) => c.id !== itemId) }
          : tr
      ),
    }));
  }, []);

  const addTravelExpense = useCallback(
    (expense: Omit<TravelExpense, 'id'>) => {
      const id = generateId('te');
      const cleanNotes = expense.notes?.trim() || undefined;
      const item: TravelExpense = {
        id,
        tripId: expense.tripId,
        title: expense.title.trim(),
        amount: Number.isFinite(expense.amount) ? Math.max(0, roundCurrency(expense.amount)) : 0,
        category: expense.category.trim() || 'Other',
        date: isValidISODate(expense.date) ? expense.date : todayISO,
        isPaid: Boolean(expense.isPaid),
        ...(cleanNotes ? { notes: cleanNotes } : {}),
      };
      setState((prev) => {
        if (!prev.trips.some((tr) => tr.id === item.tripId)) return prev;
        return {
          ...prev,
          travelExpenses: [item, ...prev.travelExpenses].sort((a, b) =>
            b.date.localeCompare(a.date)
          ),
        };
      });
      return id;
    },
    [todayISO]
  );

  const updateTravelExpense = useCallback(
    (id: string, patch: Partial<Omit<TravelExpense, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        travelExpenses: prev.travelExpenses
          .map((e) => {
            if (e.id !== id) return e;
            const nextNotes =
              'notes' in patch
                ? patch.notes && patch.notes.trim()
                  ? patch.notes.trim()
                  : undefined
                : e.notes;
            return {
              ...e,
              ...patch,
              title: patch.title !== undefined ? patch.title.trim() || e.title : e.title,
              category:
                patch.category !== undefined ? patch.category.trim() || e.category : e.category,
              date: patch.date && isValidISODate(patch.date) ? patch.date : e.date,
              amount:
                patch.amount !== undefined && Number.isFinite(patch.amount)
                  ? Math.max(0, roundCurrency(patch.amount))
                  : e.amount,
              isPaid: patch.isPaid !== undefined ? Boolean(patch.isPaid) : e.isPaid,
              notes: nextNotes,
            };
          })
          .sort((a, b) => b.date.localeCompare(a.date)),
      }));
    },
    []
  );

  const deleteTravelExpense = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      travelExpenses: prev.travelExpenses.filter((e) => e.id !== id),
    }));
  }, []);

  const refreshTravelData = useCallback(async () => {
    if (!isConfigured || !user || cloudReadyForUserRef.current !== user.id) return;
    const expectedUserId = user.id;
    const remote = await fetchUserTravelAndExpenses(expectedUserId, todayISO);
    if (cloudReadyForUserRef.current !== expectedUserId) return;

    const prevSnap = lastSyncedSnapshotRef.current;
    const hasPendingLocalTravel = Boolean(
      prevSnap &&
        (prevSnap.trips !== stateRef.current.trips ||
          prevSnap.travelExpenses !== stateRef.current.travelExpenses)
    );
    if (hasPendingLocalTravel) return;

    const applyToState = (base: PlannerState): PlannerState => ({
      ...base,
      trips: remote.trips,
      travelExpenses: remote.travelExpensesTableAvailable
        ? remote.travelExpenses
        : base.travelExpenses,
    });

    if (prevSnap) {
      lastSyncedSnapshotRef.current = applyToState(prevSnap);
    }
    setState((prev) => applyToState(prev));
  }, [isConfigured, user, todayISO]);

  // Data management
  const exportData = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const exportFullBackup = useCallback(async (): Promise<string> => {
    let budgets: Awaited<ReturnType<typeof fetchUserFinanceBudgets>> = [];
    if (isConfigured && user) {
      try {
        budgets = await fetchUserFinanceBudgets(user.id);
      } catch {
        budgets = [];
      }
    }
    return serializeFullBackup(stateRef.current, budgets, {
      gardenProgress: gardenProgressRef.current,
      notificationSettings: notificationSettingsRef.current,
    });
  }, [isConfigured, user]);

  const previewBackup = useCallback((rawJson: string): ParseBackupResult => {
    return parseAndValidateBackup(rawJson, stateRef.current.theme);
  }, []);

  const applyParsedBackup = useCallback(
    async (backup: ParsedBackup, mode: BackupImportMode): Promise<ImportBackupResult> => {
      const current = stateRef.current;
      const mergedPartial = applyBackupToState(backup, current, mode);
      const emptyBase = createEmptyState(
        mergedPartial.theme === 'dark' ? 'dark' : current.theme
      );
      const nextState = hydrateState(mergedPartial, {
        ...emptyBase,
        userName: current.userName,
        dailyFocusText: current.dailyFocusText,
      });

      const warnings: string[] = [];
      let financeBudgetsRestored = 0;

      if (backup.financeBudgets.length > 0) {
        if (isConfigured && user) {
          try {
            const existing = await fetchUserFinanceBudgets(user.id);
            const existingByKey = new Map<string, string>();
            for (const row of existing) {
              const key = `${row.budgetMonth}::${(row.category ?? '').toLowerCase() || '__overall__'}`;
              existingByKey.set(key, row.id);
            }
            for (const incoming of backup.financeBudgets) {
              const key = `${incoming.budgetMonth}::${(incoming.category ?? '').toLowerCase() || '__overall__'}`;
              const matchedId = existingByKey.get(key);
              await upsertUserFinanceBudget(user.id, {
                ...incoming,
                id: matchedId ?? incoming.id,
              });
              financeBudgetsRestored += 1;
            }
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('planner:finance-budgets-updated'));
            }
          } catch (err) {
            warnings.push(
              `Finance budgets could not all be synced to Supabase: ${
                err instanceof Error ? err.message : 'unknown error'
              }.`
            );
          }
        } else {
          warnings.push(
            `Sign in to restore the ${backup.financeBudgets.length} finance budget(s) into Supabase cloud storage.`
          );
        }
      }

      if (nextState.notes !== current.notes) {
        markNotesMutated();
      }
      setState(nextState);

      if (backup.gardenProgress) {
        commitGardenProgress(backup.gardenProgress);
      }
      if (backup.notificationSettings) {
        commitNotificationSettings(backup.notificationSettings);
      }

      const recordCount = countLocalRecords(nextState) + financeBudgetsRestored;
      return {
        ok: true,
        recordCount,
        modulesRestored: backup.modulesWithData,
        financeBudgetsRestored,
        mode,
        warnings,
      };
    },
    [isConfigured, user, markNotesMutated, commitGardenProgress, commitNotificationSettings]
  );

  const importData = useCallback(
    async (rawJson: string, mode: BackupImportMode = 'merge'): Promise<ImportBackupResult> => {
      const validation = parseAndValidateBackup(rawJson, stateRef.current.theme);
      if (!validation.ok) {
        return validation;
      }
      return applyParsedBackup(validation.backup, mode);
    },
    [applyParsedBackup]
  );

  const resetSampleData = useCallback(() => {
    setState((prev) => ({ ...createSeedState(), theme: prev.theme }));
  }, []);

  const clearAllData = useCallback(() => {
    markNotesMutated();
    setState((prev) => ({
      ...createEmptyState(prev.theme),
      // Preserve authenticated user's profile preferences (name, intention, theme)
      userName: prev.userName,
      dailyFocusText: prev.dailyFocusText,
    }));
  }, [markNotesMutated]);

  return (
    <PlannerContext.Provider
      value={{
        state,
        todayISO,
        setTheme,
        toggleTheme,
        setUserName,
        setDailyFocusText,
        nextQuote,
        addTask,
        updateTask,
        toggleTask,
        deleteTask,
        addHabit,
        updateHabit,
        toggleHabitDate,
        deleteHabit,
        addEvent,
        updateEvent,
        deleteEvent,
        updateStudyHours,
        addStudySubject,
        updateStudySubject,
        deleteStudySubject,
        toggleTimeBlock,
        addTimeBlock,
        updateTimeBlock,
        deleteTimeBlock,
        refreshActivitiesForDate,
        addGoal,
        updateGoal,
        updateGoalProgress,
        deleteGoal,
        updateHealthLog,
        updateHealthRecordForDate,
        refreshHealthAndWorkouts,
        addWorkout,
        updateWorkout,
        deleteWorkout,
        setReadingGoal,
        addBook,
        updateBook,
        updateBookProgress,
        deleteBook,
        addNote,
        updateNote,
        togglePinNote,
        deleteNote,
        addJournalEntry,
        updateJournalEntry,
        deleteJournalEntry,
        setMonthlyBudget,
        addFinanceEntry,
        updateFinanceEntry,
        deleteFinanceEntry,
        refreshFinanceTransactions,
        addTrip,
        updateTrip,
        deleteTrip,
        addTripActivity,
        updateTripActivity,
        toggleTripActivity,
        deleteTripActivity,
        addTripChecklistItem,
        updateTripChecklistItem,
        toggleTripChecklistItem,
        deleteTripChecklistItem,
        addTravelExpense,
        updateTravelExpense,
        deleteTravelExpense,
        refreshTravelData,
        cloudStatus,
        cloudError,
        lastSyncedAt,
        missingTables,
        hasPendingMigration,
        localBackupCount,
        dismissMigrationPrompt,
        migrateLocalToCloud,
        syncNow,
        recheckSchema,
        notesSaveStatus,
        notesLastSavedAt,
        notesSaveError,
        exportData,
        exportFullBackup,
        previewBackup,
        applyParsedBackup,
        importData,
        resetSampleData,
        clearAllData,
        gardenProgress,
        notificationSettings,
        awardXP,
        waterGardenPlot,
        plantGardenSpecies,
        updateNotificationSettings,
        refreshPhase3Data,
      }}
    >
      {children}
    </PlannerContext.Provider>
  );
}

export function usePlanner(): PlannerContextValue {
  const ctx = useContext(PlannerContext);
  if (!ctx) throw new Error('usePlanner must be used inside PlannerProvider');
  return ctx;
}
