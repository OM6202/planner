import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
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
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';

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
    <PageContainer size="wide">
      {/* Editorial Workspace Header */}
      <WorkspaceHeader
        editorial
        eyebrow={activeTab === 'reports' ? 'Weekly & monthly summaries' : rangeDescription}
        title="Analytics Hub"
        description="Unified insights across your tasks, study time, habits, finances, wellness, and garden."
        action={
          <>
            {isConfigured && user?.id && (
              <button
                type="button"
                disabled={loadingExtra}
                onClick={() => void loadAnalyticsExtras(user.id)}
                aria-label="Refresh analytics data"
                className="planner-btn planner-btn-secondary"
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
                className="planner-btn planner-btn-primary"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              {exportMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 z-30 mt-2 w-60 max-w-[calc(100vw-2rem)] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] py-1.5 shadow-[var(--shadow-popover)] sm:left-auto sm:right-0"
                >
                  <p className="border-b border-[var(--divider)] px-3.5 py-2 text-[12px] font-medium text-[var(--text-muted)]">
                    Export for {activeRange.label}
                  </p>
                  {quickExports.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      onClick={() => handleExport(item.label.replace(/ CSV$/, ''), item.run())}
                      className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[12.5px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
                    >
                      <span>{item.label}</span>
                      <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        }
      />

      {/* Clean Underline Tab Navigation */}
      <nav
        aria-label="Analytics sections"
        className="-mb-2 flex gap-1 overflow-x-auto border-b border-[var(--divider)]"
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
              className={`relative inline-flex shrink-0 items-center gap-2 px-3 pb-3 pt-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon
                className={`h-4 w-4 ${active ? 'text-[var(--accent-brand-icon)]' : ''}`}
                aria-hidden="true"
              />
              {tab.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[var(--accent-brand)]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Lightweight Global Date Range Filter (hidden on Reports tab, which uses its own navigator) */}
      {activeTab !== 'reports' && (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
            <CalendarRange
              className="h-4 w-4 shrink-0 text-[var(--accent-brand-icon)]"
              aria-hidden="true"
            />
            <span className="font-mono text-[12.5px] tabular-nums">{rangeDescription}</span>
          </div>

          <div
            className="flex gap-1 overflow-x-auto rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1"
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
                  className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
          className="flex items-center gap-2 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] px-4 py-2.5 text-[12.5px] text-[var(--text-secondary)]"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-brand)]" />
          <span>Syncing latest study sessions and budget records…</span>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-4 py-2.5 text-[12.5px] text-[var(--semantic-danger-text)]"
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
          className={`flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-2.5 text-[12.5px] ${
            exportFeedback.kind === 'success'
              ? 'border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)]'
              : exportFeedback.kind === 'empty'
                ? 'border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] text-[var(--semantic-warning-text)]'
                : 'border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] text-[var(--semantic-danger-text)]'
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
            className="rounded-[var(--radius-sm)] p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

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
    </PageContainer>
  );
}
