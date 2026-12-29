import type {
  FinanceBudget,
  GardenProgress,
  NotificationSettings,
  PlannerState,
} from '../types/planner';
import { isValidISODate } from './dateUtils';
import { sanitizeGardenProgress } from './gardenUtils';
import { sanitizeNotificationSettings } from './reminderUtils';
import { roundCurrency } from './travelUtils';

export const BACKUP_ARRAY_KEYS = [
  'tasks',
  'habits',
  'events',
  'studySubjects',
  'goals',
  'books',
  'notes',
  'journalEntries',
  'financeEntries',
  'trips',
  'travelExpenses',
  'workouts',
  'timeBlocks',
  'healthHistory',
] as const;

export type BackupStateArrayKey = (typeof BACKUP_ARRAY_KEYS)[number];
export type BackupSectionKey = BackupStateArrayKey | 'financeBudgets';

export const BACKUP_SCALAR_KEYS = [
  'theme',
  'userName',
  'dailyFocusText',
  'quoteIndex',
  'readingGoal',
  'monthlyBudget',
  'healthLog',
] as const;

export const BACKUP_SECTION_LABELS: Record<BackupSectionKey, string> = {
  tasks: 'Tasks',
  habits: 'Habits',
  events: 'Calendar events',
  studySubjects: 'Study subjects',
  goals: 'Goals',
  books: 'Books',
  notes: 'Notes',
  journalEntries: 'Journal entries',
  financeEntries: 'Finance transactions',
  financeBudgets: 'Finance budgets',
  trips: 'Trips',
  travelExpenses: 'Travel expenses',
  workouts: 'Workouts',
  timeBlocks: 'Daily activities',
  healthHistory: 'Health history',
};

export type BackupImportMode = 'merge' | 'replace';

export interface BackupMetadata {
  app?: string;
  version?: number;
  exportedAt?: string;
}

export interface ParsedBackup {
  data: Partial<PlannerState>;
  financeBudgets: FinanceBudget[];
  gardenProgress?: GardenProgress;
  notificationSettings?: NotificationSettings;
  presentArrayKeys: BackupSectionKey[];
  presentScalarKeys: string[];
  meta: BackupMetadata;
  totalBackupRecords: number;
  modulesWithData: number;
  warnings: string[];
}

export type ParseBackupResult =
  | { ok: true; backup: ParsedBackup }
  | { ok: false; error: string };

export interface BackupPreviewRow {
  key: BackupSectionKey;
  label: string;
  inBackup: boolean;
  backupCount: number;
  currentCount: number;
}

export interface BackupPreviewSummary {
  rows: BackupPreviewRow[];
  totalBackupRecords: number;
  totalCurrentRecords: number;
  modulesWithData: number;
  warnings: string[];
  orphanedTravelExpenseCount: number;
  hasGardenProgress?: boolean;
  hasNotificationSettings?: boolean;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function normalizeBudgetMonth(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{4})-(0[1-9]|1[0-2])(?:-(\d{2}))?$/);
  if (!match) return null;
  return `${match[1]}-${match[2]}-01`;
}

function unwrapBackupEnvelope(parsed: Record<string, unknown>): Record<string, unknown> {
  const hasTopLevelKey =
    BACKUP_ARRAY_KEYS.some((k) => k in parsed) ||
    BACKUP_SCALAR_KEYS.some((k) => k in parsed) ||
    'financeBudgets' in parsed ||
    'gardenProgress' in parsed ||
    'notificationSettings' in parsed;
  if (hasTopLevelKey) return parsed;

  for (const wrapperKey of ['data', 'state', 'planner', 'backup']) {
    const candidate = parsed[wrapperKey];
    if (isPlainObject(candidate)) {
      const hasNestedKey =
        BACKUP_ARRAY_KEYS.some((k) => k in candidate) ||
        BACKUP_SCALAR_KEYS.some((k) => k in candidate) ||
        'financeBudgets' in candidate ||
        'gardenProgress' in candidate ||
        'notificationSettings' in candidate;
      if (hasNestedKey) {
        return {
          ...candidate,
          ...(isPlainObject(parsed.backupMeta) && !('backupMeta' in candidate)
            ? { backupMeta: parsed.backupMeta }
            : {}),
          ...(typeof parsed.exportedAt === 'string' && !('exportedAt' in candidate)
            ? { exportedAt: parsed.exportedAt }
            : {}),
        };
      }
    }
  }

  return parsed;
}

/**
 * Parses and validates a MY 2027 JSON backup string without mutating app state.
 */
export function parseAndValidateBackup(
  rawJson: string,
  fallbackTheme: 'light' | 'dark' = 'light'
): ParseBackupResult {
  const cleaned = (rawJson ?? '').replace(/^\uFEFF/, '');
  if (!cleaned.trim()) {
    return { ok: false, error: 'The selected backup file is empty.' };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(cleaned);
  } catch (err) {
    const detail = err instanceof Error ? ` (${err.message})` : '';
    return {
      ok: false,
      error: `Invalid JSON format${detail}. Please select a valid MY 2027 JSON backup file.`,
    };
  }

  if (!isPlainObject(parsedRaw)) {
    return {
      ok: false,
      error: 'Incompatible backup structure: expected a JSON object at the top level.',
    };
  }

  const parsed = unwrapBackupEnvelope(parsedRaw);

  const recognizedKeys = [
    ...BACKUP_ARRAY_KEYS,
    'financeBudgets',
    'gardenProgress',
    'notificationSettings',
    ...BACKUP_SCALAR_KEYS,
  ].filter((key) => key in parsed);

  if (recognizedKeys.length === 0) {
    return {
      ok: false,
      error:
        'Incompatible backup file: no recognized MY 2027 planner sections (such as tasks, habits, financeEntries, trips, travelExpenses, workouts, or financeBudgets) were found.',
    };
  }

  const normalized: Record<string, unknown> = {};
  const presentArrayKeys: BackupSectionKey[] = [];
  const warnings: string[] = [];
  let totalBackupRecords = 0;
  let modulesWithData = 0;

  for (const key of BACKUP_ARRAY_KEYS) {
    if (!(key in parsed) || parsed[key] === undefined || parsed[key] === null) {
      continue;
    }
    const value = parsed[key];
    if (!Array.isArray(value)) {
      return {
        ok: false,
        error: `Invalid backup file: "${BACKUP_SECTION_LABELS[key]}" (${key}) must be an array.`,
      };
    }

    if (key === 'healthHistory') {
      const validHistory = value.filter(
        (item) => isPlainObject(item) && typeof item.date === 'string' && isValidISODate(item.date)
      );
      if (validHistory.length !== value.length) {
        return {
          ok: false,
          error:
            'Invalid backup file: one or more entries in "healthHistory" are missing a valid YYYY-MM-DD date.',
        };
      }
      normalized[key] = validHistory;
    } else if (key === 'travelExpenses') {
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (!isPlainObject(item) || typeof item.id !== 'string' || !item.id.trim()) {
          return {
            ok: false,
            error: `Invalid backup file: travel expense #${i + 1} is missing a valid string "id".`,
          };
        }
        if (typeof item.tripId !== 'string' || !item.tripId.trim()) {
          return {
            ok: false,
            error: `Invalid backup file: travel expense "${item.id}" is missing a valid "tripId".`,
          };
        }
        if (typeof item.title !== 'string' || !item.title.trim()) {
          return {
            ok: false,
            error: `Invalid backup file: travel expense "${item.id}" is missing a valid "title".`,
          };
        }
        const amt = Number(item.amount);
        if (!Number.isFinite(amt) || amt < 0) {
          return {
            ok: false,
            error: `Invalid backup file: travel expense "${item.title}" has an invalid amount.`,
          };
        }
      }
      normalized[key] = value.map((item) => {
        const rec = item as Record<string, unknown>;
        return {
          ...rec,
          id: String(rec.id).trim(),
          tripId: String(rec.tripId).trim(),
          title: String(rec.title).trim(),
          amount: Math.max(0, roundCurrency(Number(rec.amount))),
          category:
            typeof rec.category === 'string' && rec.category.trim()
              ? rec.category.trim()
              : 'Other',
          date:
            typeof rec.date === 'string' && isValidISODate(rec.date)
              ? rec.date
              : undefined,
          notes:
            typeof rec.notes === 'string' && rec.notes.trim() ? rec.notes.trim() : undefined,
          isPaid: rec.isPaid === undefined ? true : Boolean(rec.isPaid),
        };
      });
    } else {
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (!isPlainObject(item) || typeof item.id !== 'string' || !item.id.trim()) {
          return {
            ok: false,
            error: `Invalid backup file: item #${i + 1} in "${BACKUP_SECTION_LABELS[key]}" (${key}) is missing a valid string "id".`,
          };
        }
      }
      normalized[key] = value;
    }

    presentArrayKeys.push(key);
    totalBackupRecords += value.length;
    if (value.length > 0) {
      modulesWithData += 1;
    }
  }

  // Optional financeBudgets array (from public.finance_budgets)
  const financeBudgets: FinanceBudget[] = [];
  if ('financeBudgets' in parsed && parsed.financeBudgets !== undefined && parsed.financeBudgets !== null) {
    if (!Array.isArray(parsed.financeBudgets)) {
      return {
        ok: false,
        error: 'Invalid backup file: "Finance budgets" (financeBudgets) must be an array.',
      };
    }
    for (let i = 0; i < parsed.financeBudgets.length; i++) {
      const raw = parsed.financeBudgets[i];
      if (!isPlainObject(raw)) {
        return {
          ok: false,
          error: `Invalid backup file: finance budget #${i + 1} must be an object.`,
        };
      }
      const id = typeof raw.id === 'string' ? raw.id.trim() : '';
      const budgetMonth = normalizeBudgetMonth(raw.budgetMonth ?? raw.budget_month);
      const amt = Number(raw.amount);
      if (!id) {
        return {
          ok: false,
          error: `Invalid backup file: finance budget #${i + 1} is missing a valid string "id".`,
        };
      }
      if (!budgetMonth) {
        return {
          ok: false,
          error: `Invalid backup file: finance budget "${id}" has an invalid month (expected YYYY-MM or YYYY-MM-01).`,
        };
      }
      if (!Number.isFinite(amt) || amt < 0) {
        return {
          ok: false,
          error: `Invalid backup file: finance budget "${id}" must have a non-negative amount.`,
        };
      }
      const rawCat = raw.category;
      const category =
        rawCat === null || rawCat === undefined
          ? null
          : typeof rawCat === 'string' && rawCat.trim()
            ? rawCat.trim().slice(0, 100)
            : null;
      financeBudgets.push({
        id,
        budgetMonth,
        category,
        amount: roundCurrency(amt),
      });
    }
    presentArrayKeys.push('financeBudgets');
    totalBackupRecords += financeBudgets.length;
    if (financeBudgets.length > 0) {
      modulesWithData += 1;
    }
  }

  // Scalar fields
  const presentScalarKeys: string[] = [];

  if ('healthLog' in parsed && parsed.healthLog !== undefined && parsed.healthLog !== null) {
    if (!isPlainObject(parsed.healthLog)) {
      return {
        ok: false,
        error: 'Invalid backup file: "healthLog" must be an object.',
      };
    }
    normalized.healthLog = parsed.healthLog;
    presentScalarKeys.push('healthLog');
  }

  if ('theme' in parsed && parsed.theme !== undefined && parsed.theme !== null) {
    if (parsed.theme !== 'light' && parsed.theme !== 'dark') {
      return {
        ok: false,
        error: 'Invalid backup file: "theme" must be "light" or "dark".',
      };
    }
    normalized.theme = parsed.theme;
    presentScalarKeys.push('theme');
  } else {
    normalized.theme = fallbackTheme;
  }

  if ('userName' in parsed && parsed.userName !== undefined && parsed.userName !== null) {
    if (typeof parsed.userName !== 'string') {
      return { ok: false, error: 'Invalid backup file: "userName" must be text.' };
    }
    normalized.userName = parsed.userName;
    presentScalarKeys.push('userName');
  }

  if ('dailyFocusText' in parsed && parsed.dailyFocusText !== undefined && parsed.dailyFocusText !== null) {
    if (typeof parsed.dailyFocusText !== 'string') {
      return { ok: false, error: 'Invalid backup file: "dailyFocusText" must be text.' };
    }
    normalized.dailyFocusText = parsed.dailyFocusText;
    presentScalarKeys.push('dailyFocusText');
  }

  if ('quoteIndex' in parsed && parsed.quoteIndex !== undefined && parsed.quoteIndex !== null) {
    if (typeof parsed.quoteIndex !== 'number' || !Number.isFinite(parsed.quoteIndex)) {
      return { ok: false, error: 'Invalid backup file: "quoteIndex" must be a number.' };
    }
    normalized.quoteIndex = parsed.quoteIndex;
    presentScalarKeys.push('quoteIndex');
  }

  if ('readingGoal' in parsed && parsed.readingGoal !== undefined && parsed.readingGoal !== null) {
    if (
      typeof parsed.readingGoal !== 'number' ||
      !Number.isFinite(parsed.readingGoal) ||
      parsed.readingGoal < 1
    ) {
      return {
        ok: false,
        error: 'Invalid backup file: "readingGoal" must be a positive number.',
      };
    }
    normalized.readingGoal = parsed.readingGoal;
    presentScalarKeys.push('readingGoal');
  }

  if ('monthlyBudget' in parsed && parsed.monthlyBudget !== undefined && parsed.monthlyBudget !== null) {
    if (
      typeof parsed.monthlyBudget !== 'number' ||
      !Number.isFinite(parsed.monthlyBudget) ||
      parsed.monthlyBudget < 0
    ) {
      return {
        ok: false,
        error: 'Invalid backup file: "monthlyBudget" must be a non-negative number.',
      };
    }
    normalized.monthlyBudget = roundCurrency(parsed.monthlyBudget);
    presentScalarKeys.push('monthlyBudget');
  }

  const meta: BackupMetadata = {};
  if (isPlainObject(parsed.backupMeta)) {
    if (typeof parsed.backupMeta.app === 'string') meta.app = parsed.backupMeta.app;
    if (typeof parsed.backupMeta.version === 'number') meta.version = parsed.backupMeta.version;
    if (typeof parsed.backupMeta.exportedAt === 'string') {
      meta.exportedAt = parsed.backupMeta.exportedAt;
    }
  } else if (typeof parsed.exportedAt === 'string') {
    meta.exportedAt = parsed.exportedAt;
  }

  // Optional Phase 3: gardenProgress (gracefully omitted in older backups)
  let gardenProgress: GardenProgress | undefined;
  if (
    'gardenProgress' in parsed &&
    parsed.gardenProgress !== undefined &&
    parsed.gardenProgress !== null
  ) {
    if (!isPlainObject(parsed.gardenProgress)) {
      return {
        ok: false,
        error: 'Invalid backup file: "gardenProgress" must be an object.',
      };
    }
    const rawXp = (parsed.gardenProgress as Record<string, unknown>).xp;
    if (rawXp !== undefined && (typeof rawXp !== 'number' || !Number.isFinite(rawXp) || rawXp < 0)) {
      return {
        ok: false,
        error: 'Invalid backup file: "gardenProgress.xp" must be a non-negative number.',
      };
    }
    gardenProgress = sanitizeGardenProgress(parsed.gardenProgress);
  }

  // Optional Phase 3: notificationSettings (gracefully omitted in older backups)
  let notificationSettings: NotificationSettings | undefined;
  if (
    'notificationSettings' in parsed &&
    parsed.notificationSettings !== undefined &&
    parsed.notificationSettings !== null
  ) {
    if (!isPlainObject(parsed.notificationSettings)) {
      return {
        ok: false,
        error: 'Invalid backup file: "notificationSettings" must be an object.',
      };
    }
    notificationSettings = sanitizeNotificationSettings(parsed.notificationSettings);
  }

  if (!presentArrayKeys.includes('financeBudgets')) {
    warnings.push(
      'This backup does not include a Finance budgets section (likely exported before budgets were added). Existing budgets will be preserved.'
    );
  }
  if (!presentArrayKeys.includes('travelExpenses')) {
    warnings.push(
      'This backup does not include a Travel expenses section. Existing travel expenses will be preserved.'
    );
  }
  if (!presentArrayKeys.includes('workouts')) {
    warnings.push(
      'This backup does not include a Workouts section. Existing workouts will be preserved.'
    );
  }
  if (totalBackupRecords === 0 && !gardenProgress && !notificationSettings) {
    warnings.push(
      'This backup file is valid but contains 0 planner items (only settings/profile preferences).'
    );
  }

  return {
    ok: true,
    backup: {
      data: normalized as Partial<PlannerState>,
      financeBudgets,
      gardenProgress,
      notificationSettings,
      presentArrayKeys,
      presentScalarKeys,
      meta,
      totalBackupRecords,
      modulesWithData,
      warnings,
    },
  };
}

export function buildBackupPreview(
  backup: ParsedBackup,
  currentState: PlannerState,
  currentFinanceBudgetCount = 0
): BackupPreviewSummary {
  const allKeys: BackupSectionKey[] = [...BACKUP_ARRAY_KEYS, 'financeBudgets'];
  let totalCurrentRecords = 0;

  const rows: BackupPreviewRow[] = allKeys.map((key) => {
    const inBackup = backup.presentArrayKeys.includes(key);
    if (key === 'financeBudgets') {
      totalCurrentRecords += currentFinanceBudgetCount;
      return {
        key,
        label: BACKUP_SECTION_LABELS[key],
        inBackup,
        backupCount: backup.financeBudgets.length,
        currentCount: currentFinanceBudgetCount,
      };
    }
    const backupArr = backup.data[key];
    const currentArr = currentState[key];
    const currentCount = Array.isArray(currentArr) ? currentArr.length : 0;
    totalCurrentRecords += currentCount;
    return {
      key,
      label: BACKUP_SECTION_LABELS[key],
      inBackup,
      backupCount: Array.isArray(backupArr) ? backupArr.length : 0,
      currentCount,
    };
  });

  // Check if any imported travelExpenses reference a tripId not present in either backup or current trips
  const backupTrips = Array.isArray(backup.data.trips) ? backup.data.trips : [];
  const tripIds = new Set([
    ...backupTrips.map((t) => t.id),
    ...currentState.trips.map((t) => t.id),
  ]);
  const backupExpenses = Array.isArray(backup.data.travelExpenses)
    ? backup.data.travelExpenses
    : [];
  const orphanedTravelExpenseCount = backupExpenses.filter((e) => !tripIds.has(e.tripId)).length;

  const warnings = [...backup.warnings];
  if (orphanedTravelExpenseCount > 0) {
    warnings.push(
      `${orphanedTravelExpenseCount} travel expense${orphanedTravelExpenseCount === 1 ? '' : 's'} reference trip IDs not found in this backup or your current planner. They will be kept locally, and cloud sync skips expenses without a matching trip.`
    );
  }

  return {
    rows,
    totalBackupRecords: backup.totalBackupRecords,
    totalCurrentRecords,
    modulesWithData: backup.modulesWithData,
    warnings,
    orphanedTravelExpenseCount,
    hasGardenProgress: Boolean(backup.gardenProgress),
    hasNotificationSettings: Boolean(backup.notificationSettings),
  };
}

function mergeArrayById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of current) {
    map.set(item.id, item);
  }
  // Incoming backup items add new records or update matching IDs
  for (const item of incoming) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

/**
 * Computes the next PlannerState from a validated backup without mutating inputs.
 * - 'merge': preserves all existing items and adds/updates records from sections present in backup.
 * - 'replace': replaces ONLY the sections actually present in the backup (preserves omitted legacy sections).
 */
export function applyBackupToState(
  backup: ParsedBackup,
  currentState: PlannerState,
  mode: BackupImportMode
): Partial<PlannerState> {
  const next: Record<string, unknown> = {
    ...currentState,
  };

  for (const key of BACKUP_ARRAY_KEYS) {
    if (!backup.presentArrayKeys.includes(key)) {
      // Omitted section in an older backup: preserve current data safely
      next[key] = currentState[key];
      continue;
    }

    const incoming = (backup.data[key] ?? []) as unknown[];
    const current = (currentState[key] ?? []) as unknown[];

    if (mode === 'replace') {
      next[key] = incoming;
    } else if (key === 'healthHistory') {
      const map = new Map<string, { date: string }>();
      for (const rec of current as Array<{ date: string }>) map.set(rec.date, rec);
      for (const rec of incoming as Array<{ date: string }>) map.set(rec.date, rec);
      next[key] = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    } else {
      next[key] = mergeArrayById(
        current as Array<{ id: string }>,
        incoming as Array<{ id: string }>
      );
    }
  }

  // Scalar fields: apply when present in backup; otherwise preserve current state
  if (backup.presentScalarKeys.includes('theme') && backup.data.theme) {
    next.theme = backup.data.theme;
  }
  if (backup.presentScalarKeys.includes('userName') && typeof backup.data.userName === 'string') {
    next.userName = backup.data.userName;
  }
  if (
    backup.presentScalarKeys.includes('dailyFocusText') &&
    typeof backup.data.dailyFocusText === 'string'
  ) {
    next.dailyFocusText = backup.data.dailyFocusText;
  }
  if (
    backup.presentScalarKeys.includes('quoteIndex') &&
    typeof backup.data.quoteIndex === 'number'
  ) {
    next.quoteIndex = backup.data.quoteIndex;
  }
  if (
    backup.presentScalarKeys.includes('readingGoal') &&
    typeof backup.data.readingGoal === 'number'
  ) {
    next.readingGoal = backup.data.readingGoal;
  }
  if (
    backup.presentScalarKeys.includes('monthlyBudget') &&
    typeof backup.data.monthlyBudget === 'number'
  ) {
    next.monthlyBudget = backup.data.monthlyBudget;
  }
  if (backup.presentScalarKeys.includes('healthLog') && backup.data.healthLog) {
    next.healthLog = backup.data.healthLog;
  }

  return next as Partial<PlannerState>;
}

export interface SerializePhase3BackupOptions {
  gardenProgress?: GardenProgress;
  notificationSettings?: NotificationSettings;
}

export function serializeFullBackup(
  state: PlannerState,
  financeBudgets: FinanceBudget[],
  phase3?: SerializePhase3BackupOptions
): string {
  return JSON.stringify(
    {
      ...state,
      financeBudgets,
      ...(phase3?.gardenProgress ? { gardenProgress: phase3.gardenProgress } : {}),
      ...(phase3?.notificationSettings
        ? { notificationSettings: phase3.notificationSettings }
        : {}),
      backupMeta: {
        app: 'MY 2027 – Life Planner',
        version: 3,
        exportedAt: new Date().toISOString(),
      },
    },
    null,
    2
  );
}
