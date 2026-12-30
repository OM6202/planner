import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Flame,
  Loader2,
  RefreshCw,
  Sprout,
  Wallet,
  AlertCircle,
  X,
} from 'lucide-react';
import type { FinanceBudget } from '../types/planner';
import { useAuth } from '../context/AuthContext';
import { usePlanner } from '../context/PlannerContext';
import {
  fetchAllStudySessionHistory,
  fetchUserFinanceBudgets,
  type StudySessionRecord,
} from '../services/supabaseSync';
import {
  computeAllAnalytics,
  isValidAnalyticsISODate,
  resolveDateRange,
  type AnalyticsDateRangePreset,
} from '../utils/analyticsUtils';
import {
  downloadCsvFile,
  exportFinanceTransactionsCsv,
  exportGardenActivityCsv,
  exportGoalsCsv,
  exportHabitsCsv,
  exportHealthRecordsCsv,
  exportReadingCsv,
  exportStudySessionsCsv,
  exportTasksCsv,
  exportTravelExpensesCsv,
  exportWorkoutsCsv,
  type CsvExportPayload,
} from '../utils/reportExportUtils';
import { formatReadableDate } from '../utils/dateUtils';
import { AnalyticsOverviewTab } from '../components/analytics/AnalyticsOverviewTab';
import {
  AnalyticsHabitsGoalsTab,
  AnalyticsProductivityTab,
  AnalyticsStudyTab,
} from '../components/analytics/AnalyticsTabsA';
import {
  AnalyticsFinanceTab,
  AnalyticsGardenTab,
  AnalyticsHealthReadingTab,
} from '../components/analytics/AnalyticsTabsB';
import { AnalyticsReportsTab } from '../components/analytics/AnalyticsReportsTab';

type AnalyticsTabId =
  | 'overview'
  | 'reports'
  | 'productivity'
  | 'study'
  | 'habits'
  | 'finance'
  | 'health'
  | 'garden';

const ANALYTICS_TABS: Array<{
  id: AnalyticsTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'productivity', label: 'Productivity', icon: Activity },
  { id: 'study', label: 'Study & Focus', icon: Clock },
  { id: 'habits', label: 'Habits & Goals', icon: Flame },
  { id: 'finance', label: 'Finance', icon: Wallet },
  { id: 'health', label: 'Health & Reading', icon: BookOpen },
  { id: 'garden', label: 'Garden', icon: Sprout },
];

const DATE_RANGE_OPTIONS: Array<{ value: AnalyticsDateRangePreset; label: string }> = [
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'year_to_date', label: 'Year to date' },
  { value: 'all_time', label: 'All time' },
];

interface LocalPomodoroSession {
  id: string;
  subjectId: string | null;
  sessionDate: string;
  durationMinutes: number;
  createdAt: string;
}

/**
 * Safely reads local Pomodoro completed focus sessions (read-only) using the
 * exact storage key convention from PomodoroTimer so offline/local-mode and
 * unsynced focus sessions appear without ever mutating storage or double-counting.
 */
function readLocalPomodoroSessions(userId?: string): StudySessionRecord[] {
  if (typeof window === 'undefined') return [];
  const storageKey = userId ? `my-2027-pomodoro-user-${userId}` : 'my-2027-pomodoro-guest-v1';
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as {
      prefs?: { localSessions?: LocalPomodoroSession[] };
      localSessions?: LocalPomodoroSession[];
    };
    const list = parsed?.prefs?.localSessions ?? parsed?.localSessions;
    if (!Array.isArray(list)) return [];

    const out: StudySessionRecord[] = [];
    for (const item of list) {
      if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
      if (!isValidAnalyticsISODate(item.sessionDate)) continue;
      const mins = Math.round(Number(item.durationMinutes) || 0);
      if (mins <= 0) continue;
      out.push({
        id: item.id.trim(),
        subjectId:
          typeof item.subjectId === 'string' && item.subjectId.trim()
            ? item.subjectId.trim()
            : 'unassigned',
        sessionDate: item.sessionDate.trim(),
        durationMinutes: mins,
        sessionType: 'Focus',
        notes: 'Local Pomodoro focus session',
        createdAt:
          typeof item.createdAt === 'string' && item.createdAt
            ? item.createdAt
            : new Date().toISOString(),
        completed: true,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function AnalyticsHubView() {
  const { state, gardenProgress, todayISO, cloudStatus } = usePlanner();
  const { user, isConfigured } = useAuth();
  const isDark = state.theme === 'dark';

  const [activeTab, setActiveTab] = useState<AnalyticsTabId>('overview');
  const [datePreset, setDatePreset] = useState<AnalyticsDateRangePreset>('last_30_days');

  // Extra cloud datasets not held directly on PlannerState
  const [cloudStudySessions, setCloudStudySessions] = useState<StudySessionRecord[]>([]);
  const [financeBudgets, setFinanceBudgets] = useState<FinanceBudget[]>([]);
  const [loadingExtra, setLoadingExtra] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Quick export dropdown state
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'empty' | 'error';
    message: string;
  } | null>(null);

  const loadAnalyticsExtras = useCallback(async (userId: string) => {
    setLoadingExtra(true);
    setLoadError(null);
    const [sessionsRes, budgetsRes] = await Promise.allSettled([
      fetchAllStudySessionHistory(userId),
      fetchUserFinanceBudgets(userId),
    ]);

    const errors: string[] = [];
    if (sessionsRes.status === 'fulfilled') {
      setCloudStudySessions(sessionsRes.value);
    } else {
      errors.push(
        sessionsRes.reason instanceof Error
          ? sessionsRes.reason.message
          : 'Could not load study session history.'
      );
    }

    if (budgetsRes.status === 'fulfilled') {
      setFinanceBudgets(budgetsRes.value);
    } else {
      errors.push(
        budgetsRes.reason instanceof Error
          ? budgetsRes.reason.message
          : 'Could not load monthly finance budgets.'
      );
    }

    if (errors.length > 0) {
      setLoadError(errors.join(' · '));
    }
    setLoadingExtra(false);
  }, []);

  useEffect(() => {
    if (!isConfigured || !user?.id) {
      setCloudStudySessions([]);
      setFinanceBudgets([]);
      setLoadError(null);
      return;
    }
    void loadAnalyticsExtras(user.id);
  }, [isConfigured, user?.id, loadAnalyticsExtras]);

  // Close export dropdown on outside click or Escape
  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleClick = (e: MouseEvent | TouchEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('touchstart', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('touchstart', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [exportMenuOpen]);

  // Auto-dismiss success export feedback
  useEffect(() => {
    if (!exportFeedback || exportFeedback.kind !== 'success') return;
    const timer = window.setTimeout(() => setExportFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [exportFeedback]);

  // Deduplicate cloud study_sessions with local Pomodoro focus sessions (cloud wins on matching id)
  const mergedStudySessions = useMemo<StudySessionRecord[]>(() => {
    const byId = new Map<string, StudySessionRecord>();
    for (const s of cloudStudySessions) {
      byId.set(s.id, s);
    }
    for (const local of readLocalPomodoroSessions(user?.id)) {
      if (!byId.has(local.id)) {
        byId.set(local.id, local);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) =>
        (b.sessionDate || '').localeCompare(a.sessionDate || '') ||
        (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [cloudStudySessions, user?.id]);

  const activeRange = useMemo(
    () => resolveDateRange(datePreset, todayISO),
    [datePreset, todayISO]
  );

  const analytics = useMemo(
    () =>
      computeAllAnalytics({
        state,
        financeBudgets,
        studySessions: mergedStudySessions,
        gardenProgress,
        range: activeRange,
        todayISO,
      }),
    [state, financeBudgets, mergedStudySessions, gardenProgress, activeRange, todayISO]
  );

  const handleExport = useCallback((label: string, payload: CsvExportPayload) => {
    setExportMenuOpen(false);
    try {
      if (payload.rowCount === 0) {
        setExportFeedback({
          kind: 'empty',
          message: `No ${label.toLowerCase()} records found for the selected date range.`,
        });
        return;
      }
      downloadCsvFile(payload.csv, payload.filename);
      setExportFeedback({
        kind: 'success',
        message: `Exported ${payload.rowCount} ${label.toLowerCase()} row${payload.rowCount === 1 ? '' : 's'} to ${payload.filename}.`,
      });
    } catch (err) {
      setExportFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : `Failed to export ${label.toLowerCase()} CSV.`,
      });
    }
  }, []);

  const quickExports = [
    { label: 'Tasks CSV', run: () => exportTasksCsv(state.tasks, activeRange, todayISO) },
    {
      label: 'Study sessions CSV',
      run: () => exportStudySessionsCsv(mergedStudySessions, state.studySubjects, activeRange),
    },
    { label: 'Habits CSV', run: () => exportHabitsCsv(state.habits, activeRange, todayISO) },
    { label: 'Goals CSV', run: () => exportGoalsCsv(state.goals, todayISO) },
    {
      label: 'Finance transactions CSV',
      run: () => exportFinanceTransactionsCsv(state.financeEntries, { range: activeRange }),
    },
    {
      label: 'Travel expenses CSV',
      run: () => exportTravelExpensesCsv(state.travelExpenses, state.trips, activeRange),
    },
    {
      label: 'Workouts CSV',
      run: () => exportWorkoutsCsv(state.workouts, activeRange),
    },
    {
      label: 'Health records CSV',
      run: () =>
        exportHealthRecordsCsv(state.healthLog, state.healthHistory, activeRange, todayISO),
    },
    { label: 'Reading CSV', run: () => exportReadingCsv(state.books, state.readingGoal) },
    {
      label: 'Garden activity CSV',
      run: () => exportGardenActivityCsv(gardenProgress, state, activeRange),
    },
  ];

  const rangeDescription =
    activeRange.startDate && activeRange.endDate
      ? `${formatReadableDate(activeRange.startDate, true)} – ${formatReadableDate(activeRange.endDate, true)}`
      : 'All recorded planner history';

  return (
    <div className="view-enter mx-auto max-w-[1180px] space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            Analytics Hub
          </h1>
          <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
            Unified insights across your tasks, study time, habits, finances, wellness, and garden.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isConfigured && user?.id && (
            <button
              type="button"
              disabled={loadingExtra}
              onClick={() => void loadAnalyticsExtras(user.id)}
              aria-label="Refresh analytics data"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3 text-[12.5px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
            >
              {loadingExtra ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Refresh
            </button>
          )}

          {/* Quick CSV Export Menu */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              aria-expanded={exportMenuOpen}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#735BC4] px-3.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#6149B0] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            {exportMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 z-30 mt-2 w-56 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#E6E2D8] bg-white py-1.5 shadow-xl sm:left-auto sm:right-0 dark:border-[#2C2F40] dark:bg-[#1C1E2A]"
              >
                <p className="px-3.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#7B758A] dark:text-[#8E89A3]">
                  Export for {activeRange.label}
                </p>
                {quickExports.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    onClick={() => handleExport(item.label.replace(/ CSV$/, ''), item.run())}
                    className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[12.5px] text-[#1E1B2E] transition-colors hover:bg-[#F4F2EC] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
                  >
                    <span>{item.label}</span>
                    <Download className="h-3 w-3 text-[#7B758A] dark:text-[#8E89A3]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Global Date Range Filter (hidden on Reports tab, which uses its own week/month navigator) */}
      {activeTab !== 'reports' && (
        <div className="planner-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            <CalendarRange className="h-4 w-4 shrink-0 text-[#735BC4] dark:text-[#B9A7F8]" />
            <span>{rangeDescription}</span>
          </div>

          <div
            className="flex gap-1 overflow-x-auto pb-0.5 sm:pb-0"
            role="group"
            aria-label="Analytics date range filter"
          >
            {DATE_RANGE_OPTIONS.map((opt) => {
              const active = datePreset === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDatePreset(opt.value)}
                  aria-pressed={active}
                  className={`rounded-xl px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                      : 'text-[#5B556B] hover:bg-[#F2F0EA] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Loading / Error / Export Status Banners */}
      {(cloudStatus === 'loading' || loadingExtra) && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-[#E6E2D8] bg-white px-4 py-2.5 text-[12.5px] text-[#5B556B] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8]"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#735BC4] dark:text-[#B9A7F8]" />
          <span>Syncing latest study sessions and budget records...</span>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-2.5 text-[12.5px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Partial cloud data warning: {loadError} Showing available records.</span>
          </span>
          {user?.id && (
            <button
              type="button"
              onClick={() => void loadAnalyticsExtras(user.id)}
              className="font-semibold underline underline-offset-2"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {exportFeedback && (
        <div
          role={exportFeedback.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-[12.5px] ${
            exportFeedback.kind === 'success'
              ? 'border-[#C7E6D8] bg-[#E3F4EC] text-[#1F6A4E] dark:border-[#2C4A3E] dark:bg-[#1E332C] dark:text-[#9CE0C5]'
              : exportFeedback.kind === 'empty'
                ? 'border-[#EBDDC0] bg-[#F7F0DF] text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]'
                : 'border-[#F2D0DE] bg-[#FAE8EF] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {exportFeedback.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{exportFeedback.message}</span>
          </span>
          <button
            type="button"
            onClick={() => setExportFeedback(null)}
            aria-label="Dismiss export notice"
            className="rounded-lg p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Analytics Tabs Navigation */}
      <nav
        aria-label="Analytics sections"
        className="flex gap-1.5 overflow-x-auto border-b border-[#E6E2D8] pb-2 dark:border-[#2C2F40]"
      >
        {ANALYTICS_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#735BC4] text-white shadow-2xs'
                  : 'text-[#5B556B] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Active Tab Panel */}
      <div
        className="view-enter"
        key={activeTab === 'reports' ? 'reports' : `${activeTab}-${datePreset}`}
      >
        {activeTab === 'overview' && (
          <AnalyticsOverviewTab
            analytics={analytics}
            state={state}
            studySessions={mergedStudySessions}
            isDark={isDark}
            onSelectTab={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'reports' && (
          <AnalyticsReportsTab
            state={state}
            financeBudgets={financeBudgets}
            studySessions={mergedStudySessions}
            gardenProgress={gardenProgress}
            todayISO={todayISO}
            isDark={isDark}
            onExport={handleExport}
          />
        )}
        {activeTab === 'productivity' && (
          <AnalyticsProductivityTab
            analytics={analytics}
            state={state}
            isDark={isDark}
            onExport={handleExport}
          />
        )}
        {activeTab === 'study' && (
          <AnalyticsStudyTab
            analytics={analytics}
            state={state}
            studySessions={mergedStudySessions}
            isDark={isDark}
            onExport={handleExport}
          />
        )}
        {activeTab === 'habits' && (
          <AnalyticsHabitsGoalsTab
            analytics={analytics}
            state={state}
            isDark={isDark}
            onExport={handleExport}
          />
        )}
        {activeTab === 'finance' && (
          <AnalyticsFinanceTab
            analytics={analytics}
            state={state}
            isDark={isDark}
            onExport={handleExport}
          />
        )}
        {activeTab === 'health' && (
          <AnalyticsHealthReadingTab
            analytics={analytics}
            state={state}
            isDark={isDark}
            onExport={handleExport}
          />
        )}
        {activeTab === 'garden' && (
          <AnalyticsGardenTab
            analytics={analytics}
            state={state}
            gardenProgress={gardenProgress}
            isDark={isDark}
            onExport={handleExport}
          />
        )}
      </div>
    </div>
  );
}
