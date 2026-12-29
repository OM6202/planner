import type {
  BookItem,
  FinanceEntry,
  GardenProgress,
  GoalItem,
  HabitItem,
  HealthDayRecord,
  PlannerState,
  StudySession,
  TaskItem,
  TravelExpense,
  TripItem,
  WorkoutItem,
} from '../types/planner';
import type { StudySessionRecord } from '../services/supabaseSync';
import {
  calculateLongestHabitStreak,
  filterValidStudySessions,
  isDateInRange,
  isValidAnalyticsISODate,
  mergeHealthRecords,
  parseGardenAwardedEvent,
  type DateRangeBounds,
} from './analyticsUtils';
import { calculateHabitStreak, getTodayISO } from './dateUtils';
import { roundCurrency } from './travelUtils';

// =============================================================================
// Shared CSV Foundation (UTF-8 BOM, CRLF, Formula-Injection Protection)
// =============================================================================

export interface CsvExportPayload {
  csv: string;
  filename: string;
  rowCount: number;
}

/**
 * Escapes a single CSV cell safely for Excel & Google Sheets:
 * - Numeric cells format deterministically to 2 decimal places when finite.
 * - Neutralizes spreadsheet formula injection (leading =, +, -, @, \t).
 * - Normalizes line breaks and applies RFC-4180 double-quote escaping.
 */
export function escapeCsvCell(raw: string | number | null | undefined, isNumeric = false): string {
  if (raw === null || raw === undefined) return '';
  if (isNumeric && typeof raw === 'number') {
    return Number.isFinite(raw) ? raw.toFixed(2) : '0.00';
  }
  let text = String(raw).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // Prevent spreadsheet formula injection in Excel/Google Sheets
  const formulaRisk = /^[=+\-@\t]/.test(text);
  if (formulaRisk) {
    text = `'${text}`;
  }
  if (formulaRisk || /[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Builds an Excel-compatible CSV string with UTF-8 BOM and CRLF line endings.
 */
export function buildCsvDocument(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string>>
): string {
  const headerLine = headers.map((col) => escapeCsvCell(col)).join(',');
  const dataLines = rows.map((row) => row.join(','));
  // Prepend UTF-8 BOM so Microsoft Excel detects UTF-8 and renders ₹ and Unicode cleanly
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

function sanitizeFilenameSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'all';
}

export function buildCsvFilename(dataset: string, range?: DateRangeBounds | null): string {
  const slug = sanitizeFilenameSlug(dataset);
  if (!range || (!range.startDate && !range.endDate)) {
    return `my-2027-${slug}-all.csv`;
  }
  if (range.startDate && range.endDate) {
    return `my-2027-${slug}-${range.startDate}-to-${range.endDate}.csv`;
  }
  if (range.startDate) {
    return `my-2027-${slug}-from-${range.startDate}.csv`;
  }
  return `my-2027-${slug}-until-${range.endDate}.csv`;
}

// =============================================================================
// Existing Finance CSV Helpers (Single Source of Truth — Re-exported by FinanceTrackerView)
// =============================================================================

export function buildFinanceCsv(entries: FinanceEntry[]): string {
  const header = ['Transaction ID', 'Title', 'Amount (₹)', 'Type', 'Category', 'Date', 'Notes'].map(
    (col) => escapeCsvCell(col)
  );
  const rows = entries.map((f) => [
    escapeCsvCell(f.id),
    escapeCsvCell(f.title),
    escapeCsvCell(Math.round((Number(f.amount) || 0) * 100) / 100, true),
    escapeCsvCell(f.type === 'income' ? 'Income' : 'Expense'),
    escapeCsvCell(f.category),
    escapeCsvCell(f.date),
    escapeCsvCell(f.notes ?? ''),
  ]);
  // Prepend UTF-8 BOM so Microsoft Excel detects UTF-8 and renders ₹ and Unicode cleanly
  return '\uFEFF' + [header, ...rows].map((r) => r.join(',')).join('\r\n');
}

export function buildFinanceExportFilename(
  scope: 'filtered' | 'all',
  selectedMonth: string,
  hasExtraFilters: boolean
): string {
  if (scope === 'all') {
    return 'my-finance-transactions-all.csv';
  }
  if (selectedMonth !== 'all' && /^\d{4}-\d{2}$/.test(selectedMonth)) {
    return hasExtraFilters
      ? `my-finance-transactions-${selectedMonth}-filtered.csv`
      : `my-finance-transactions-${selectedMonth}.csv`;
  }
  return hasExtraFilters ? 'my-finance-transactions-filtered.csv' : 'my-finance-transactions-all.csv';
}

export function exportFinanceTransactionsCsv(
  entries: readonly FinanceEntry[] = [],
  options: {
    range?: DateRangeBounds | null;
    scope?: 'filtered' | 'all';
    selectedMonth?: string;
    hasExtraFilters?: boolean;
  } = {}
): CsvExportPayload {
  const filtered = entries.filter((entry) => isDateInRange(entry.date, options.range));
  const csv = buildFinanceCsv([...filtered]);
  const filename = options.range && (options.range.startDate || options.range.endDate)
    ? buildCsvFilename('finance-transactions', options.range)
    : buildFinanceExportFilename(
        options.scope ?? 'all',
        options.selectedMonth ?? 'all',
        Boolean(options.hasExtraFilters)
      );
  return { csv, filename, rowCount: filtered.length };
}

// =============================================================================
// Domain CSV Exporters (Non-Mutating, Date-Range Filtered Where Applicable)
// =============================================================================

export function exportTasksCsv(
  tasks: readonly TaskItem[] = [],
  range?: DateRangeBounds | null,
  todayISO: string = getTodayISO()
): CsvExportPayload {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();
  const filtered = tasks.filter((t) => {
    if (!range || (!range.startDate && !range.endDate)) return true;
    const refDate =
      t.completed && isValidAnalyticsISODate(t.completedAt)
        ? t.completedAt
        : isValidAnalyticsISODate(t.dueDate)
          ? t.dueDate
          : t.completedAt;
    return isDateInRange(refDate, range);
  });

  const headers = [
    'Task ID',
    'Title',
    'Category',
    'Priority',
    'Status',
    'Due Date',
    'Due Time',
    'Completed Date',
    'Notes',
  ];

  const rows = filtered.map((t) => {
    const isOverdue =
      !t.completed && isValidAnalyticsISODate(t.dueDate) && t.dueDate.trim() < safeToday;
    const status = t.completed ? 'Completed' : isOverdue ? 'Overdue' : 'Pending';
    return [
      escapeCsvCell(t.id),
      escapeCsvCell(t.title),
      escapeCsvCell(t.category),
      escapeCsvCell(t.priority),
      escapeCsvCell(status),
      escapeCsvCell(t.dueDate),
      escapeCsvCell(t.dueTime ?? ''),
      escapeCsvCell(t.completedAt ?? ''),
      escapeCsvCell(t.notes ?? ''),
    ];
  });

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('tasks', range),
    rowCount: rows.length,
  };
}

export function exportHabitsCsv(
  habits: readonly HabitItem[] = [],
  range?: DateRangeBounds | null,
  todayISO: string = getTodayISO()
): CsvExportPayload {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();

  const headers = [
    'Habit ID',
    'Title',
    'Category',
    'Target Days Per Week',
    'Completions In Range',
    'Total Valid Completions',
    'Current Streak (Days)',
    'Longest Streak (Days)',
    'Reminder Time',
    'Last Completed Date',
  ];

  const rows = habits.map((h) => {
    const validSorted = Array.from(
      new Set((h.completedDates ?? []).filter((d) => isValidAnalyticsISODate(d)))
    ).sort();
    const inRangeCount = validSorted.filter((d) => isDateInRange(d, range)).length;
    const lastCompleted = validSorted.length > 0 ? validSorted[validSorted.length - 1] : '';
    return [
      escapeCsvCell(h.id),
      escapeCsvCell(h.title),
      escapeCsvCell(h.category),
      escapeCsvCell(String(h.targetDaysPerWeek ?? 7)),
      escapeCsvCell(String(inRangeCount)),
      escapeCsvCell(String(validSorted.length)),
      escapeCsvCell(String(calculateHabitStreak(validSorted, safeToday))),
      escapeCsvCell(String(calculateLongestHabitStreak(validSorted))),
      escapeCsvCell(h.reminderTime ?? ''),
      escapeCsvCell(lastCompleted),
    ];
  });

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('habits', range),
    rowCount: rows.length,
  };
}

export function exportStudySessionsCsv(
  studySessions: readonly StudySessionRecord[] = [],
  studySubjects: readonly StudySession[] = [],
  range?: DateRangeBounds | null
): CsvExportPayload {
  const subjectNameById = new Map<string, string>();
  for (const subj of studySubjects) {
    subjectNameById.set(subj.id, subj.subject);
  }
  const filtered = filterValidStudySessions(studySessions, range);

  const headers = [
    'Session ID',
    'Subject',
    'Session Date',
    'Duration (Minutes)',
    'Duration (Hours)',
    'Session Type',
    'Notes',
  ];

  const rows = filtered.map((s) => [
    escapeCsvCell(s.id),
    escapeCsvCell(subjectNameById.get(s.subjectId) ?? 'Archived Subject'),
    escapeCsvCell(s.sessionDate),
    escapeCsvCell(String(s.durationMinutes)),
    escapeCsvCell(s.durationMinutes / 60, true),
    escapeCsvCell(s.sessionType),
    escapeCsvCell(s.notes ?? ''),
  ]);

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('study-sessions', range),
    rowCount: rows.length,
  };
}

export function exportGoalsCsv(
  goals: readonly GoalItem[] = [],
  todayISO: string = getTodayISO()
): CsvExportPayload {
  const safeToday = isValidAnalyticsISODate(todayISO) ? todayISO.trim() : getTodayISO();

  const headers = ['Goal ID', 'Title', 'Category', 'Progress (%)', 'Status', 'Target Date'];

  const rows = goals.map((g) => {
    const progress = Math.min(100, Math.max(0, Number(g.progress) || 0));
    const isOverdue =
      progress < 100 && isValidAnalyticsISODate(g.targetDate) && g.targetDate.trim() < safeToday;
    const status = progress >= 100 ? 'Completed' : isOverdue ? 'Overdue' : 'Active';
    return [
      escapeCsvCell(g.id),
      escapeCsvCell(g.title),
      escapeCsvCell(g.category),
      escapeCsvCell(progress, true),
      escapeCsvCell(status),
      escapeCsvCell(g.targetDate ?? ''),
    ];
  });

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('goals', null),
    rowCount: rows.length,
  };
}

export function exportHealthRecordsCsv(
  healthLog: PlannerState['healthLog'] | null | undefined,
  healthHistory: readonly HealthDayRecord[] = [],
  range?: DateRangeBounds | null,
  todayISO: string = getTodayISO()
): CsvExportPayload {
  const merged = mergeHealthRecords(healthLog, healthHistory, todayISO).filter((r) =>
    isDateInRange(r.date, range)
  );

  const headers = [
    'Date',
    'Water (Cups)',
    'Sleep (Hours)',
    'Exercise (Minutes)',
    'Steps',
    'Mindful (Minutes)',
  ];

  const rows = merged.map((r) => [
    escapeCsvCell(r.date),
    escapeCsvCell(r.waterCups, true),
    escapeCsvCell(r.sleepHours, true),
    escapeCsvCell(String(Math.round(r.exerciseMinutes))),
    escapeCsvCell(String(Math.round(r.steps))),
    escapeCsvCell(String(Math.round(r.mindfulMinutes))),
  ]);

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('health-records', range),
    rowCount: rows.length,
  };
}

export function exportWorkoutsCsv(
  workouts: readonly WorkoutItem[] = [],
  range?: DateRangeBounds | null
): CsvExportPayload {
  const filtered = workouts
    .filter((w) => isDateInRange(w.date, range))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const headers = [
    'Workout ID',
    'Date',
    'Name',
    'Type',
    'Duration (Minutes)',
    'Intensity',
    'Notes',
  ];

  const rows = filtered.map((w) => [
    escapeCsvCell(w.id),
    escapeCsvCell(w.date),
    escapeCsvCell(w.name ?? w.type),
    escapeCsvCell(w.type),
    escapeCsvCell(String(Math.max(0, Math.round(Number(w.durationMinutes) || 0)))),
    escapeCsvCell(w.intensity),
    escapeCsvCell(w.notes ?? ''),
  ]);

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('workouts', range),
    rowCount: rows.length,
  };
}

export function exportReadingCsv(
  books: readonly BookItem[] = [],
  readingGoal = 0
): CsvExportPayload {
  const headers = [
    'Book ID',
    'Title',
    'Author',
    'Status',
    'Pages Read',
    'Total Pages',
    'Progress (%)',
    'Yearly Reading Goal',
  ];

  const rows = books.map((b) => {
    const total = Math.max(0, Math.round(Number(b.totalPages) || 0));
    const read = Math.max(0, Math.round(Number(b.pagesRead) || 0));
    const clampedRead = total > 0 ? Math.min(read, total) : read;
    const pct = total > 0 ? (clampedRead / total) * 100 : 0;
    return [
      escapeCsvCell(b.id),
      escapeCsvCell(b.title),
      escapeCsvCell(b.author),
      escapeCsvCell(b.status),
      escapeCsvCell(String(clampedRead)),
      escapeCsvCell(String(total)),
      escapeCsvCell(pct, true),
      escapeCsvCell(String(Math.max(0, Math.round(Number(readingGoal) || 0)))),
    ];
  });

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('reading', null),
    rowCount: rows.length,
  };
}

export function exportTravelExpensesCsv(
  travelExpenses: readonly TravelExpense[] = [],
  trips: readonly TripItem[] = [],
  range?: DateRangeBounds | null
): CsvExportPayload {
  const destinationByTripId = new Map<string, string>();
  for (const trip of trips) {
    destinationByTripId.set(trip.id, trip.destination);
  }

  const filtered = travelExpenses
    .filter((e) => isDateInRange(e.date, range))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const headers = [
    'Expense ID',
    'Trip ID',
    'Destination',
    'Title',
    'Amount (₹)',
    'Category',
    'Expense Date',
    'Paid Status',
    'Notes',
  ];

  const rows = filtered.map((e) => [
    escapeCsvCell(e.id),
    escapeCsvCell(e.tripId),
    escapeCsvCell(destinationByTripId.get(e.tripId) ?? 'Unknown Trip'),
    escapeCsvCell(e.title),
    escapeCsvCell(roundCurrency(Number(e.amount) || 0), true),
    escapeCsvCell(e.category),
    escapeCsvCell(e.date),
    escapeCsvCell(e.isPaid ? 'Paid' : 'Unpaid'),
    escapeCsvCell(e.notes ?? ''),
  ]);

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('travel-expenses', range),
    rowCount: rows.length,
  };
}

export function exportGardenActivityCsv(
  gardenProgress: GardenProgress | null | undefined,
  state?: Partial<PlannerState>,
  range?: DateRangeBounds | null
): CsvExportPayload {
  const seen = new Set<string>();
  const rows: string[][] = [];

  for (const rawKey of gardenProgress?.awardedEvents ?? []) {
    const parsed = parseGardenAwardedEvent(rawKey, state);
    if (!parsed || seen.has(parsed.eventKey)) continue;
    seen.add(parsed.eventKey);

    // If a date-range filter is active, include only rows whose reliable/approximate date falls in range
    if (range && (range.startDate || range.endDate)) {
      if (!parsed.date || !isDateInRange(parsed.date, range)) continue;
    }

    rows.push([
      escapeCsvCell(parsed.eventKey),
      escapeCsvCell(parsed.category),
      escapeCsvCell(parsed.sourceLabel),
      escapeCsvCell(String(parsed.xp)),
      escapeCsvCell(parsed.date ?? ''),
      escapeCsvCell(parsed.dateAccuracy),
    ]);
  }

  const headers = ['Event Key', 'Category', 'Activity', 'XP', 'Date', 'Date Accuracy'];

  return {
    csv: buildCsvDocument(headers, rows),
    filename: buildCsvFilename('garden-activity', range),
    rowCount: rows.length,
  };
}

// =============================================================================
// Browser-Only CSV Download Helper
// =============================================================================

export function downloadCsvFile(csv: string, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
