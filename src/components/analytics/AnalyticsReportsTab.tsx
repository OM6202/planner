import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  FileDown,
  Flame,
  Loader2,
  Minus,
  Plane,
  Sparkles,
  Sprout,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardHeader, EmptyState } from '../ui/Card';
import type { FinanceBudget, GardenProgress, PlannerState } from '../../types/planner';
import type { StudySessionRecord } from '../../services/supabaseSync';
import {
  addDaysUTC,
  formatYearMonthLabel,
  getMondayWeekStartISO,
  shiftYearMonth,
} from '../../utils/analyticsUtils';
import { formatReadableDate } from '../../utils/dateUtils';
import { formatINR } from '../../utils/travelUtils';
import {
  exportFinanceTransactionsCsv,
  exportGardenActivityCsv,
  exportHabitsCsv,
  exportStudySessionsCsv,
  exportTasksCsv,
  exportTravelExpensesCsv,
  exportWorkoutsCsv,
} from '../../utils/reportExportUtils';
import {
  buildPeriodicReport,
  type PeriodComparisonMetric,
  type ReportPeriodKind,
} from '../../utils/reportInsightsUtils';
import { downloadPeriodicPdfReport } from '../../utils/pdfReportUtils';
import {
  ANALYTICS_PALETTE,
  CHART_COLORS,
  DataNote,
  ExportActionButton,
  LinearProgressBar,
  SegmentedToggle,
  formatShortAxisDate,
  getTooltipStyle,
  type TriggerExportFn,
} from './analyticsShared';
import { AnalyticsAiInsightsPanel } from './AnalyticsAiInsightsPanel';

function ComparisonBadge({ metric }: { metric: PeriodComparisonMetric }) {
  if (metric.sentiment === 'unavailable') {
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] text-[var(--text-muted)]">
        <Minus className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{metric.displayText}</span>
      </span>
    );
  }

  const isPos = metric.sentiment === 'positive';
  const isNeg = metric.sentiment === 'negative';
  const isUp = metric.delta > 0;
  const Icon = metric.delta === 0 ? Minus : isUp ? ArrowUpRight : ArrowDownRight;

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono text-[11.5px] font-medium tabular-nums ${
        isPos
          ? 'text-[var(--semantic-success-text)]'
          : isNeg
            ? 'text-[var(--semantic-danger-text)]'
            : 'text-[var(--text-muted)]'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{metric.displayText}</span>
    </span>
  );
}

function ReportKpiCell({
  label,
  value,
  subtext,
  comparison,
}: {
  label: string;
  value: string;
  subtext?: string;
  comparison?: PeriodComparisonMetric;
}) {
  return (
    <div className="flex flex-col justify-between gap-2 bg-[var(--bg-surface)] px-5 py-4 sm:py-5">
      <p className="text-[12.5px] font-medium text-[var(--text-muted)]">{label}</p>
      <p className="font-mono text-[22px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[24px]">
        {value}
      </p>
      <div className="space-y-0.5">
        {subtext && <p className="text-[12px] text-[var(--text-secondary)]">{subtext}</p>}
        {comparison && <ComparisonBadge metric={comparison} />}
      </div>
    </div>
  );
}

export function AnalyticsReportsTab({
  state,
  financeBudgets,
  studySessions,
  gardenProgress,
  todayISO,
  isDark,
  onExport,
}: {
  state: PlannerState;
  financeBudgets: readonly FinanceBudget[];
  studySessions: readonly StudySessionRecord[];
  gardenProgress: GardenProgress;
  todayISO: string;
  isDark: boolean;
  onExport: TriggerExportFn;
}) {
  const currentWeekMonday = useMemo(() => getMondayWeekStartISO(todayISO), [todayISO]);
  const currentMonthKey = todayISO.slice(0, 7);

  const [reportKind, setReportKind] = useState<ReportPeriodKind>('weekly');
  const [selectedWeekMonday, setSelectedWeekMonday] = useState<string>(currentWeekMonday);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!pdfFeedback || pdfFeedback.kind !== 'success') return;
    const timer = window.setTimeout(() => setPdfFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [pdfFeedback]);

  const isAtCurrentWeek = selectedWeekMonday >= currentWeekMonday;
  const isAtCurrentMonth = selectedMonth >= currentMonthKey;

  const report = useMemo(
    () =>
      buildPeriodicReport({
        kind: reportKind,
        periodKey: reportKind === 'weekly' ? selectedWeekMonday : selectedMonth,
        state,
        financeBudgets,
        studySessions,
        gardenProgress,
        todayISO,
      }),
    [
      reportKind,
      selectedWeekMonday,
      selectedMonth,
      state,
      financeBudgets,
      studySessions,
      gardenProgress,
      todayISO,
    ]
  );

  const { current, comparisons, insights, currentRange } = report;

  const bestCurrentStreak = useMemo(
    () => current.habits.perHabit.reduce((m, h) => Math.max(m, h.currentStreak), 0),
    [current.habits.perHabit]
  );
  const longestRecordedStreak = useMemo(
    () => current.habits.perHabit.reduce((m, h) => Math.max(m, h.longestStreak), 0),
    [current.habits.perHabit]
  );

  const goPrevious = () => {
    if (reportKind === 'weekly') {
      setSelectedWeekMonday((prev) => addDaysUTC(prev, -7));
    } else {
      setSelectedMonth((prev) => shiftYearMonth(prev, -1));
    }
  };

  const goNext = () => {
    if (reportKind === 'weekly') {
      setSelectedWeekMonday((prev) => {
        const next = addDaysUTC(prev, 7);
        return next > currentWeekMonday ? currentWeekMonday : next;
      });
    } else {
      setSelectedMonth((prev) => {
        const next = shiftYearMonth(prev, 1);
        return next > currentMonthKey ? currentMonthKey : next;
      });
    }
  };

  const jumpToCurrent = () => {
    if (reportKind === 'weekly') setSelectedWeekMonday(currentWeekMonday);
    else setSelectedMonth(currentMonthKey);
  };

  const isCurrentPeriod = reportKind === 'weekly' ? isAtCurrentWeek : isAtCurrentMonth;

  const handleDownloadPdf = async () => {
    if (pdfGenerating) return;
    setPdfGenerating(true);
    setPdfFeedback(null);
    try {
      const result = await downloadPeriodicPdfReport({
        report,
        goals: state.goals,
        gardenProgress,
        userName: state.userName,
        todayISO,
      });
      setPdfFeedback({
        kind: 'success',
        message: `Downloaded ${result.filename} (${result.pageCount} page${result.pageCount === 1 ? '' : 's'}).`,
      });
    } catch (err) {
      setPdfFeedback({
        kind: 'error',
        message:
          err instanceof Error
            ? `Failed to generate PDF: ${err.message}`
            : 'Failed to generate PDF report.',
      });
    } finally {
      setPdfGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Report Mode Switcher & Period Navigator */}
      <section className="planner-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[var(--divider)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <SegmentedToggle
            ariaLabel="Report period type"
            value={reportKind}
            onChange={setReportKind}
            options={[
              { value: 'weekly', label: 'Weekly Reports' },
              { value: 'monthly', label: 'Monthly Reports' },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={goPrevious}
                aria-label={reportKind === 'weekly' ? 'Previous week' : 'Previous month'}
                className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="inline-flex h-9 min-w-[184px] items-center justify-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-[13px] font-medium text-[var(--text-primary)] tabular-nums">
                <Calendar
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-brand-icon)]"
                  aria-hidden="true"
                />
                <span className="truncate">{report.periodLabel}</span>
              </div>

              <button
                type="button"
                onClick={goNext}
                disabled={isCurrentPeriod}
                aria-label={reportKind === 'weekly' ? 'Next week' : 'Next month'}
                className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {!isCurrentPeriod && (
              <button
                type="button"
                onClick={jumpToCurrent}
                className="planner-btn h-9 bg-[var(--accent-brand-soft)] px-3.5 py-0 text-[var(--accent-brand-text)] hover:opacity-90"
              >
                {reportKind === 'weekly' ? 'This week' : 'This month'}
              </button>
            )}
          </div>
        </div>

        {/* Report Preview Header & Export Controls */}
        <div className="flex flex-col gap-4 px-5 py-5 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="font-editorial text-[24px] font-semibold tracking-tight text-[var(--text-primary)]">
              {reportKind === 'weekly' ? 'Weekly Summary Report' : 'Monthly Summary Report'}
            </h2>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              {reportKind === 'weekly' ? 'Monday – Sunday period' : 'Full calendar month'} · Compared
              with {report.previousPeriodLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={pdfGenerating}
              className="planner-btn planner-btn-primary"
            >
              {pdfGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5" />
              )}
              {pdfGenerating ? 'Generating PDF…' : 'Download PDF'}
            </button>
            <ExportActionButton
              label="Tasks CSV"
              onClick={() => onExport('Tasks', exportTasksCsv(state.tasks, currentRange, todayISO))}
            />
            <ExportActionButton
              label="Study CSV"
              onClick={() =>
                onExport(
                  'Study sessions',
                  exportStudySessionsCsv(studySessions, state.studySubjects, currentRange)
                )
              }
            />
            <ExportActionButton
              label="Finance CSV"
              onClick={() =>
                onExport(
                  'Finance transactions',
                  exportFinanceTransactionsCsv(state.financeEntries, { range: currentRange })
                )
              }
            />
          </div>
        </div>

        {pdfFeedback && (
          <div className="px-5 pb-5 sm:px-6">
            <div
              role={pdfFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-[12.5px] ${
                pdfFeedback.kind === 'success'
                  ? 'border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)]'
                  : 'border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] text-[var(--semantic-danger-text)]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {pdfFeedback.kind === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                <span>{pdfFeedback.message}</span>
              </span>
              <button
                type="button"
                onClick={() => setPdfFeedback(null)}
                aria-label="Dismiss PDF notice"
                className="rounded-[var(--radius-sm)] p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Empty Period State */}
      {!report.hasAnyDataInCurrent && (
        <Card>
          <EmptyState
            compact
            title={`No activity recorded for ${report.periodLabel}`}
            description="Complete tasks, habits, study blocks, workouts, or log transactions during this period to generate detailed metrics and comparisons."
          />
        </Card>
      )}

      {/* Unified Report KPI Strip */}
      <section className="planner-card overflow-hidden">
        <div className="grid grid-cols-2 gap-px bg-[var(--divider)] lg:grid-cols-4">
          <ReportKpiCell
            label={
              reportKind === 'weekly' ? 'Weekly productivity score' : 'Monthly productivity score'
            }
            value={report.currentScore.score !== null ? `${report.currentScore.score}` : '—'}
            subtext={
              report.currentScore.score !== null
                ? `${report.currentScore.components.length} active domains`
                : 'No scored data in period'
            }
            comparison={comparisons.productivityScore}
          />
          <ReportKpiCell
            label="Tasks completed"
            value={String(current.productivity.completedTasks)}
            subtext={`${current.productivity.pendingTasks} pending · ${current.productivity.overdueTasks} overdue`}
            comparison={comparisons.tasksCompleted}
          />
          <ReportKpiCell
            label="Study hours"
            value={`${current.study.totalFocusHours.toFixed(1)}h`}
            subtext={`${current.study.totalSessions} session${current.study.totalSessions === 1 ? '' : 's'} logged`}
            comparison={comparisons.studyHours}
          />
          <ReportKpiCell
            label="Habit completion"
            value={
              current.habits.totalHabits > 0
                ? `${Math.round(current.habits.overallConsistencyRate)}%`
                : '—'
            }
            subtext={`${current.habits.totalCompletionsInRange} check-ins`}
            comparison={comparisons.habitRate}
          />
        </div>
      </section>

      {/* Privacy-First AI Insights Panel (Weekly & Monthly) */}
      <AnalyticsAiInsightsPanel report={report} />

      {/* Unified Insights, Achievements & Areas to Improve Panel */}
      <section className="planner-card overflow-hidden">
        <div className="grid grid-cols-1 gap-px bg-[var(--divider)] lg:grid-cols-3">
          <div className="bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles
                className="h-4 w-4 shrink-0 text-[var(--accent-brand-icon)]"
                aria-hidden="true"
              />
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Key observations
              </h3>
            </div>
            <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
              {insights.observations.map((line, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-brand)]"
                    aria-hidden="true"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2">
              <Award
                className="h-4 w-4 shrink-0 text-[var(--semantic-success-text)]"
                aria-hidden="true"
              />
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Positive achievements
              </h3>
            </div>
            {insights.achievements.length === 0 ? (
              <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
                Keep checking in on tasks, habits, study blocks, or workouts to unlock highlights for
                this period.
              </p>
            ) : (
              <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--semantic-success-text)]">
                {insights.achievements.map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[var(--semantic-warning-text)]"
                aria-hidden="true"
              />
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Areas to improve
              </h3>
            </div>
            {insights.improvements.length === 0 ? (
              <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
                No urgent gaps flagged for {report.periodLabel}. Keep up a calm, steady pace.
              </p>
            ) : (
              <ul className="space-y-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                {insights.improvements.map((line, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--semantic-warning)]"
                      aria-hidden="true"
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Detailed Domain Sections */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Productivity & Task Trend */}
        <Card>
          <CardHeader
            title="Productivity & task trend"
            subtitle={`${current.productivity.completedTasks} completed · ${current.productivity.pendingTasks} pending · ${current.productivity.overdueTasks} overdue`}
          />
          {current.productivity.totalTasks === 0 ? (
            <div className="flex h-[220px] items-center justify-center">
              <EmptyState
                compact
                title="No tasks scheduled in this period"
                description="Tasks with due or completion dates inside this period appear here."
              />
            </div>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={current.productivity.dailyTrend}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatShortAxisDate}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={16}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11 }}
                  />
                  <Tooltip
                    labelFormatter={(label) => formatReadableDate(String(label), true)}
                    contentStyle={getTooltipStyle(isDark)}
                  />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    stackId="t"
                    fill={CHART_COLORS.mint}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="pending"
                    name="Pending"
                    stackId="t"
                    fill={CHART_COLORS.lavenderSoft}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        {/* 2. Study & Focus Breakdown */}
        <Card>
          <CardHeader
            title="Study & focus breakdown"
            subtitle={`${current.study.totalFocusHours.toFixed(1)}h across ${current.study.focusSessionCount} Pomodoro & ${current.study.studyLogCount} manual logs`}
            action={
              <Clock className="h-4 w-4 text-[var(--semantic-info-text)]" aria-hidden="true" />
            }
          />
          {current.study.subjectDistribution.length === 0 ? (
            <div className="flex h-[220px] items-center justify-center">
              <EmptyState
                compact
                title="No study sessions in this period"
                description="Pomodoro breaks are excluded; completed focus blocks and manual logs appear here."
              />
            </div>
          ) : (
            <div className="space-y-3">
              {current.study.subjectDistribution.map((subj, idx) => (
                <div key={subj.subjectId}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {subj.subject}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                      {subj.hours.toFixed(1)}h ({subj.sessions} sess · {Math.round(subj.sharePercent)}%)
                    </span>
                  </div>
                  <LinearProgressBar
                    percent={subj.sharePercent}
                    color={ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]}
                  />
                </div>
              ))}
              <p className="pt-1 text-[12px] text-[var(--text-muted)]">
                Break durations are not stored in study sessions and are excluded from study totals.
              </p>
            </div>
          )}
        </Card>
      </div>

      {/* 3. Habits & 4. Goals Snapshot */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Habits & streaks"
            subtitle={`Current best: ${bestCurrentStreak}d · Longest recorded: ${longestRecordedStreak}d`}
            action={
              <ExportActionButton
                label="Habits CSV"
                onClick={() =>
                  onExport('Habits', exportHabitsCsv(state.habits, currentRange, todayISO))
                }
              />
            }
          />
          {current.habits.perHabit.length === 0 ? (
            <EmptyState
              compact
              title="No habits tracked yet"
              description="Add habits in Habit Tracker to track consistency and streaks."
            />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[12.5px] text-[var(--text-secondary)]">
                <Flame
                  className="h-4 w-4 text-[var(--semantic-success-text)]"
                  aria-hidden="true"
                />
                <span>
                  Overall rate:{' '}
                  <strong className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {Math.round(current.habits.overallConsistencyRate)}%
                  </strong>{' '}
                  ({current.habits.totalCompletionsInRange} check-ins)
                </span>
              </div>
              {current.habits.perHabit.slice(0, 6).map((h) => (
                <div key={h.habitId}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {h.title}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                      {Math.round(h.consistencyRate)}% · {h.currentStreak}d / {h.longestStreak}d max
                    </span>
                  </div>
                  <LinearProgressBar percent={h.consistencyRate} color={CHART_COLORS.mint} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Goals progress (current snapshot)"
            subtitle={`${current.goals.completedGoals} completed · ${current.goals.activeGoals} active · ${Math.round(current.goals.averageProgress)}% avg`}
            action={
              <Target className="h-4 w-4 text-[var(--accent-brand-icon)]" aria-hidden="true" />
            }
          />
          <div className="space-y-3.5">
            <DataNote text="Goals store only current completion percentage; no historical progress snapshots exist, so week/month improvement claims are not made." />
            {state.goals.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-[var(--text-muted)]">
                No 2027 goals added yet.
              </p>
            ) : (
              state.goals.slice(0, 6).map((g, idx) => (
                <div key={g.id}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {g.title}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                      {Math.round(g.progress)}%
                    </span>
                  </div>
                  <LinearProgressBar
                    percent={g.progress}
                    color={
                      g.progress >= 100
                        ? CHART_COLORS.mint
                        : ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]
                    }
                  />
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* 5. Financial Summary (Unified hairline strip, excludes travel) */}
      <section className="planner-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--divider)] px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
              Financial summary (excludes travel)
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
              Ordinary transactions during {report.periodLabel}
            </p>
          </div>
          <ExportActionButton
            label="Travel CSV"
            onClick={() =>
              onExport(
                'Travel expenses',
                exportTravelExpensesCsv(state.travelExpenses, state.trips, currentRange)
              )
            }
          />
        </div>

        <div className="grid grid-cols-1 gap-px bg-[var(--divider)] sm:grid-cols-2 lg:grid-cols-4">
          <div className="bg-[var(--bg-surface)] px-5 py-4">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Income</p>
            <p className="mt-1 font-mono text-[18px] font-semibold text-[var(--text-primary)] tabular-nums">
              {current.finance.totalIncomeFormatted}
            </p>
            <div className="mt-1">
              <ComparisonBadge metric={comparisons.income} />
            </div>
          </div>
          <div className="bg-[var(--bg-surface)] px-5 py-4">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Expenses</p>
            <p className="mt-1 font-mono text-[18px] font-semibold text-[var(--text-primary)] tabular-nums">
              {current.finance.totalExpensesFormatted}
            </p>
            <div className="mt-1">
              <ComparisonBadge metric={comparisons.expenses} />
            </div>
          </div>
          <div className="bg-[var(--bg-surface)] px-5 py-4">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Net savings</p>
            <p className="mt-1 font-mono text-[18px] font-semibold text-[var(--text-primary)] tabular-nums">
              {current.finance.netSavingsFormatted}
            </p>
            <div className="mt-1">
              <ComparisonBadge metric={comparisons.netSavings} />
            </div>
          </div>
          <div className="bg-[var(--bg-surface)] px-5 py-4">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]">
              <Plane className="h-3.5 w-3.5 text-[var(--semantic-info-text)]" aria-hidden="true" />
              <span>Travel (separate)</span>
            </div>
            <p className="mt-1 font-mono text-[18px] font-semibold text-[var(--text-primary)] tabular-nums">
              {current.travel.totalTravelExpensesFormatted}
            </p>
            <p className="mt-1 font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
              Paid {formatINR(current.travel.paidTravelExpenses)} · Unpaid{' '}
              {formatINR(current.travel.unpaidTravelExpenses)}
            </p>
          </div>
        </div>

        {current.finance.categorySpending.length > 0 && (
          <div className="grid grid-cols-1 gap-6 border-t border-[var(--divider)] px-5 py-5 sm:px-6 lg:grid-cols-2">
            <div>
              <p className="mb-3 text-[13px] font-semibold text-[var(--text-primary)]">
                Category spending vs {reportKind === 'weekly' ? 'last week' : 'last month'}
              </p>
              <div className="divide-y divide-[var(--divider)]">
                {report.categorySpendingDeltas.slice(0, 6).map((cat) => (
                  <div
                    key={cat.category}
                    className="flex items-center justify-between gap-2 py-2 text-[12.5px] first:pt-0 last:pb-0"
                  >
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {cat.category}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[var(--text-secondary)] tabular-nums">
                      {formatINR(cat.currentAmount)}{' '}
                      {cat.previousAmount > 0 ? (
                        <span
                          className={
                            cat.delta > 0
                              ? 'text-[var(--semantic-danger-text)]'
                              : cat.delta < 0
                                ? 'text-[var(--semantic-success-text)]'
                                : 'text-[var(--text-muted)]'
                          }
                        >
                          ({cat.delta > 0 ? '+' : '−'}
                          {formatINR(Math.abs(cat.delta))})
                        </span>
                      ) : (
                        <span className="text-[11.5px] text-[var(--text-muted)]">(no prior data)</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-center lg:border-l lg:border-[var(--divider)] lg:pl-6">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                <Wallet
                  className="h-4 w-4 text-[var(--semantic-warning-text)]"
                  aria-hidden="true"
                />
                <span>
                  {reportKind === 'monthly'
                    ? `Budget check (${formatYearMonthLabel(current.finance.budgetComparison.month)})`
                    : 'Transaction count'}
                </span>
              </div>
              {reportKind === 'monthly' && current.finance.budgetComparison.overallBudget !== null ? (
                <div className="mt-3 space-y-2">
                  <p className="font-mono text-[13.5px] text-[var(--text-secondary)] tabular-nums">
                    {formatINR(current.finance.budgetComparison.overallActual)} /{' '}
                    {formatINR(current.finance.budgetComparison.overallBudget)} used
                  </p>
                  <LinearProgressBar
                    percent={current.finance.budgetComparison.overallUtilizationPercent ?? 0}
                    heightClass="h-2"
                    color={
                      current.finance.budgetComparison.isOverallOverBudget
                        ? CHART_COLORS.pink
                        : CHART_COLORS.mint
                    }
                  />
                </div>
              ) : (
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-muted)]">
                  {current.finance.transactionCount} ordinary transaction
                  {current.finance.transactionCount === 1 ? '' : 's'} recorded (
                  {current.finance.incomeCount} income, {current.finance.expenseCount} expense).
                  Travel expenses are excluded to avoid double-counting.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 6. Unified Appendix Trio: Workouts & Health, Reading, Garden XP */}
      <section className="planner-card overflow-hidden">
        <div className="grid grid-cols-1 gap-px bg-[var(--divider)] lg:grid-cols-3">
          {/* Workouts & Health */}
          <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-5 sm:p-6">
            <div>
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    Workouts & health
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                    {current.health.loggedDays > 0
                      ? `${current.health.loggedDays} health day${current.health.loggedDays === 1 ? '' : 's'} logged`
                      : 'No health logs recorded in period'}
                  </p>
                </div>
                <Dumbbell
                  className="h-4 w-4 shrink-0 text-[var(--semantic-danger-text)]"
                  aria-hidden="true"
                />
              </div>
              <div className="space-y-2.5 text-[13px]">
                <div className="flex items-baseline justify-between">
                  <span className="text-[var(--text-muted)]">Workouts</span>
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {current.health.totalWorkouts} ({current.health.totalWorkoutMinutes} min)
                  </span>
                </div>
                <ComparisonBadge metric={comparisons.workoutCount} />
                <div className="border-t border-[var(--divider)] pt-2.5 text-[12.5px] leading-relaxed">
                  {current.health.loggedDays > 0 ? (
                    <p className="text-[var(--text-secondary)]">
                      Avg sleep:{' '}
                      <strong className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                        {current.health.averages.sleepHours.toFixed(1)}h
                      </strong>{' '}
                      · Avg water:{' '}
                      <strong className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                        {current.health.averages.waterCups.toFixed(1)} cups
                      </strong>{' '}
                      · Avg steps:{' '}
                      <strong className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                        {current.health.averages.steps.toLocaleString()}
                      </strong>
                    </p>
                  ) : (
                    <p className="text-[var(--text-muted)]">
                      Health metrics not logged for this period (missing logs are not counted as
                      zero).
                    </p>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-4">
              <ExportActionButton
                label="Workouts CSV"
                onClick={() => onExport('Workouts', exportWorkoutsCsv(state.workouts, currentRange))}
              />
            </div>
          </div>

          {/* Reading Progress */}
          <div className="bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="mb-4 flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Reading progress
                </h3>
                <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                  Current library snapshot
                </p>
              </div>
              <BookOpen
                className="h-4 w-4 shrink-0 text-[var(--semantic-info-text)]"
                aria-hidden="true"
              />
            </div>
            <div className="space-y-3">
              <DataNote text="Book finish dates and daily reading logs are not stored, so reading totals reflect your current library rather than completions during this specific period." />
              <div className="grid grid-cols-2 divide-x divide-[var(--divider)] border-y border-[var(--divider)] py-3 text-center">
                <div>
                  <p className="text-[12px] text-[var(--text-muted)]">Finished</p>
                  <p className="mt-0.5 font-mono text-[20px] font-semibold text-[var(--semantic-success-text)] tabular-nums">
                    {current.reading.completedBooks}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-[var(--text-muted)]">Reading now</p>
                  <p className="mt-0.5 font-mono text-[20px] font-semibold text-[var(--accent-brand-text)] tabular-nums">
                    {current.reading.currentlyReadingBooks}
                  </p>
                </div>
              </div>
              <p className="text-[12.5px] text-[var(--text-muted)]">
                {current.reading.totalPagesRead.toLocaleString()} cumulative pages read across{' '}
                {current.reading.totalBooks} books.
              </p>
            </div>
          </div>

          {/* Garden XP & Achievements */}
          <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-5 sm:p-6">
            <div>
              <div className="mb-4 flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    Garden XP & achievements
                  </h3>
                  <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                    Level {current.gamification.level} · {current.gamification.levelTitle}
                  </p>
                </div>
                <Sprout
                  className="h-4 w-4 shrink-0 text-[var(--semantic-success-text)]"
                  aria-hidden="true"
                />
              </div>
              <div className="space-y-2.5 text-[13px]">
                <div className="flex items-baseline justify-between">
                  <span className="text-[var(--text-muted)]">Dated XP in period</span>
                  <span className="font-mono text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {report.gardenDatedXPCurrent} XP
                  </span>
                </div>
                <p className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                  {report.gardenExactXPCurrent} exact · {report.gardenApproxXPCurrent} approx ·{' '}
                  {current.gamification.undatedXP} undated
                </p>
                <ComparisonBadge metric={comparisons.gardenDatedXP} />
                <div className="border-t border-[var(--divider)] pt-2.5 text-[12.5px] text-[var(--text-secondary)]">
                  Total XP:{' '}
                  <strong className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                    {current.gamification.currentXP}
                  </strong>{' '}
                  · Dew Drops:{' '}
                  <strong className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                    {current.gamification.dewDrops}
                  </strong>{' '}
                  · Badges:{' '}
                  <strong className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                    {current.gamification.unlockedBadgesCount}/
                    {current.gamification.totalBadgesCount}
                  </strong>
                </div>
              </div>
            </div>
            <div className="mt-4">
              <ExportActionButton
                label="Garden CSV"
                onClick={() =>
                  onExport(
                    'Garden activity',
                    exportGardenActivityCsv(gardenProgress, state, currentRange)
                  )
                }
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
