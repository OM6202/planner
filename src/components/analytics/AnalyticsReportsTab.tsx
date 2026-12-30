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
  isStudyBreakRecord,
  shiftYearMonth,
} from '../../utils/analyticsUtils';
import { usePlanner } from '../../context/PlannerContext';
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
  formatShortAxisDate,
  getTooltipStyle,
  type TriggerExportFn,
} from './analyticsShared';
import { AnalyticsAiInsightsPanel } from './AnalyticsAiInsightsPanel';
import {
  RollingFourWeekPlanPanel,
  type RollingPlanStudySession,
} from './RollingFourWeekPlanPanel';
import type {
  IntelligenceCalendarEvent,
  IntelligenceHabit,
  IntelligenceQuietHours,
  IntelligenceTask,
  IntelligenceTimeBlock,
} from '../../utils/productivityIntelligenceUtils';

function ComparisonBadge({ metric }: { metric: PeriodComparisonMetric }) {
  if (metric.sentiment === 'unavailable') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
        <Minus className="h-3 w-3 shrink-0" />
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
      className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium tabular-nums ${
        isPos
          ? 'text-[#257355] dark:text-[#8FE0BE]'
          : isNeg
            ? 'text-[#A13E65] dark:text-[#F4B8CE]'
            : 'text-[#7B758A] dark:text-[#8E89A3]'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{metric.displayText}</span>
    </span>
  );
}

function ReportKpiCard({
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
    <div className="planner-card flex flex-col justify-between gap-2 p-4 sm:p-5">
      <p className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">{label}</p>
      <p className="font-mono text-[22px] font-semibold leading-tight tracking-tight text-[#1E1B2E] tabular-nums sm:text-[24px] dark:text-[#F2F0F7]">
        {value}
      </p>
      <div className="space-y-0.5">
        {subtext && (
          <p className="text-[11.5px] text-[#5B556B] dark:text-[#B8B3C8]">{subtext}</p>
        )}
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
  const { notificationSettings } = usePlanner();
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

  const rollingTasks = useMemo<IntelligenceTask[]>(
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

  const rollingHabits = useMemo<IntelligenceHabit[]>(
    () =>
      state.habits.map((h) => ({
        id: h.id,
        title: h.title,
        category: h.category,
        targetDaysPerWeek: h.targetDaysPerWeek,
        completedDates: h.completedDates,
        createdAt: h.createdAt,
      })),
    [state.habits]
  );

  const rollingStudySessions = useMemo<RollingPlanStudySession[]>(
    () =>
      studySessions
        .filter((s) => !isStudyBreakRecord(s))
        .map((s) => ({
          id: s.id,
          subjectId: s.subjectId,
          sessionDate: s.sessionDate,
          durationMinutes: s.durationMinutes,
          sessionType: s.sessionType,
          completed: s.completed,
          createdAt: s.createdAt,
        })),
    [studySessions]
  );

  const rollingEvents = useMemo<IntelligenceCalendarEvent[]>(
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

  const rollingTimeBlocks = useMemo<IntelligenceTimeBlock[]>(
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

  const rollingQuietHours = useMemo<IntelligenceQuietHours>(
    () => ({
      quietHoursStart: notificationSettings.quietHoursStart,
      quietHoursEnd: notificationSettings.quietHoursEnd,
    }),
    [notificationSettings.quietHoursStart, notificationSettings.quietHoursEnd]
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
      <div className="planner-card flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-xl bg-[#F2F0EA] p-1 dark:bg-[#242736]" role="tablist" aria-label="Report period type">
            {([
              { id: 'weekly', label: 'Weekly Reports' },
              { id: 'monthly', label: 'Monthly Reports' },
            ] as const).map((item) => {
              const active = reportKind === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setReportKind(item.id)}
                  className={`rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#1E1B2E] shadow-2xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                      : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={goPrevious}
              aria-label={reportKind === 'weekly' ? 'Previous week' : 'Previous month'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="inline-flex min-w-[180px] items-center justify-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[13px] font-semibold text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[#735BC4] dark:text-[#B9A7F8]" />
              <span className="truncate">{report.periodLabel}</span>
            </div>

            <button
              type="button"
              onClick={goNext}
              disabled={isCurrentPeriod}
              aria-label={reportKind === 'weekly' ? 'Next week' : 'Next month'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#5B556B] transition-colors hover:bg-[#F2F0EA] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            {!isCurrentPeriod && (
              <button
                type="button"
                onClick={jumpToCurrent}
                className="rounded-xl bg-[#EFEBF9] px-3 py-1.5 text-[12px] font-medium text-[#4C3696] transition-colors hover:bg-[#E2DAF6] whitespace-nowrap dark:bg-[#2A2542] dark:text-[#DCD3FC]"
              >
                {reportKind === 'weekly' ? 'This week' : 'This month'}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE4] pt-3 dark:border-[#262939]">
          <div>
            <h2 className="font-display text-[20px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
              {reportKind === 'weekly' ? 'Weekly Summary Report' : 'Monthly Summary Report'}
            </h2>
            <p className="text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">
              {reportKind === 'weekly' ? 'Monday – Sunday period' : 'Full calendar month'} · Compared with{' '}
              {report.previousPeriodLabel} · Works offline with saved data
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={pdfGenerating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#735BC4] px-3.5 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#6149B0] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {pdfGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5" />
              )}
              {pdfGenerating ? 'Generating PDF...' : 'Download PDF'}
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
          <div
            role={pdfFeedback.kind === 'error' ? 'alert' : 'status'}
            className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-[12px] ${
              pdfFeedback.kind === 'success'
                ? 'border-[#C7E6D8] bg-[#E3F4EC] text-[#1F6A4E] dark:border-[#2C4A3E] dark:bg-[#1E332C] dark:text-[#9CE0C5]'
                : 'border-[#F2D0DE] bg-[#FAE8EF] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {pdfFeedback.kind === 'success' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{pdfFeedback.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setPdfFeedback(null)}
              aria-label="Dismiss PDF notice"
              className="rounded-lg p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Empty Period State */}
      {!report.hasAnyDataInCurrent && (
        <Card>
          <EmptyState
            title={`No activity recorded for ${report.periodLabel}`}
            description="Complete tasks, habits, study blocks, workouts, or log transactions during this period to generate detailed metrics and comparisons."
          />
        </Card>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
        <ReportKpiCard
          label={reportKind === 'weekly' ? 'Weekly productivity score' : 'Monthly productivity score'}
          value={report.currentScore.score !== null ? `${report.currentScore.score}` : '—'}
          subtext={
            report.currentScore.score !== null
              ? `${report.currentScore.components.length} active domains`
              : 'No scored data in period'
          }
          comparison={comparisons.productivityScore}
        />
        <ReportKpiCard
          label="Tasks completed"
          value={String(current.productivity.completedTasks)}
          subtext={`${current.productivity.pendingTasks} pending · ${current.productivity.overdueTasks} overdue`}
          comparison={comparisons.tasksCompleted}
        />
        <ReportKpiCard
          label="Study hours"
          value={`${current.study.totalFocusHours.toFixed(1)}h`}
          subtext={`${current.study.totalSessions} session${current.study.totalSessions === 1 ? '' : 's'} logged`}
          comparison={comparisons.studyHours}
        />
        <ReportKpiCard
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

      {/* Stage 3C: Privacy-First AI Insights Panel (Weekly & Monthly) */}
      <AnalyticsAiInsightsPanel report={report} />

      {/* Phase 5C: Deterministic Rolling 4-Week Plan (Weekly mode only) */}
      {reportKind === 'weekly' && (
        <RollingFourWeekPlanPanel
          referenceDate={selectedWeekMonday}
          tasks={rollingTasks}
          habits={rollingHabits}
          studySessions={rollingStudySessions}
          events={rollingEvents}
          timeBlocks={rollingTimeBlocks}
          quietHours={rollingQuietHours}
        />
      )}

      {/* Rule-Based Insights, Achievements & Areas Needing Improvement */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card>
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]">
              <Sparkles className="h-4 w-4" />
            </span>
            <h3 className="text-[15px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
              Key observations
            </h3>
          </div>
          <ul className="space-y-2 text-[13px] leading-relaxed text-[#5B556B] dark:text-[#B8B3C8]">
            {insights.observations.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#735BC4] dark:bg-[#B9A7F8]" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E3F4EC] text-[#257355] dark:bg-[#1D322B] dark:text-[#92DFC0]">
              <Award className="h-4 w-4" />
            </span>
            <h3 className="text-[15px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
              Positive achievements
            </h3>
          </div>
          {insights.achievements.length === 0 ? (
            <p className="text-[13px] text-[#7B758A] dark:text-[#8E89A3]">
              Keep checking in on tasks, habits, study blocks, or workouts to unlock highlights for this period.
            </p>
          ) : (
            <ul className="space-y-2 text-[13px] leading-relaxed text-[#257355] dark:text-[#9CE0C5]">
              {insights.achievements.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#F7F0DF] text-[#855F1F] dark:bg-[#332B1F] dark:text-[#EED096]">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <h3 className="text-[15px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
              Areas to improve
            </h3>
          </div>
          {insights.improvements.length === 0 ? (
            <p className="text-[13px] text-[#7B758A] dark:text-[#8E89A3]">
              No urgent gaps flagged for {report.periodLabel}. Keep up a calm, steady pace.
            </p>
          ) : (
            <ul className="space-y-2 text-[13px] leading-relaxed text-[#5B556B] dark:text-[#B8B3C8]">
              {insights.improvements.map((line, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A67B2F] dark:bg-[#EED096]" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Detailed Domain Sections */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 1. Productivity & Task Trend */}
        <Card>
          <CardHeader
            title="Productivity & task trend"
            subtitle={`${current.productivity.completedTasks} completed · ${current.productivity.pendingTasks} pending · ${current.productivity.overdueTasks} overdue`}
          />
          {current.productivity.totalTasks === 0 ? (
            <EmptyState
              title="No tasks scheduled in this period"
              description="Tasks with due or completion dates inside this period appear here."
            />
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={current.productivity.dailyTrend} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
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
                  <Bar dataKey="completed" name="Completed" stackId="t" fill={CHART_COLORS.mint} maxBarSize={24} />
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
              <Clock className="h-4 w-4 text-[#3F7FB8] dark:text-[#98C8F2]" />
            }
          />
          {current.study.subjectDistribution.length === 0 ? (
            <EmptyState
              title="No study sessions in this period"
              description="Pomodoro breaks are excluded; completed focus blocks and manual logs appear here."
            />
          ) : (
            <div className="space-y-3">
              {current.study.subjectDistribution.map((subj, idx) => (
                <div key={subj.subjectId}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="truncate font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {subj.subject}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                      {subj.hours.toFixed(1)}h ({subj.sessions} sess · {Math.round(subj.sharePercent)}%)
                    </span>
                  </div>
                  <LinearProgressBar
                    percent={subj.sharePercent}
                    color={ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]}
                  />
                </div>
              ))}
              <p className="pt-1 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                Break durations are not stored in study_sessions and are excluded from study totals.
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
                onClick={() => onExport('Habits', exportHabitsCsv(state.habits, currentRange, todayISO))}
              />
            }
          />
          {current.habits.perHabit.length === 0 ? (
            <EmptyState
              title="No habits tracked yet"
              description="Add habits in Habit Tracker to track consistency and streaks."
            />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[12.5px] text-[#5B556B] dark:text-[#B8B3C8]">
                <Flame className="h-4 w-4 text-[#2F8D6A] dark:text-[#8FE0BE]" />
                <span>
                  Overall rate: <strong className="font-mono tabular-nums">{Math.round(current.habits.overallConsistencyRate)}%</strong> ({current.habits.totalCompletionsInRange} check-ins)
                </span>
              </div>
              {current.habits.perHabit.slice(0, 6).map((h) => (
                <div key={h.habitId}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="truncate font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {h.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11.5px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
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
            action={<Target className="h-4 w-4 text-[#735BC4] dark:text-[#B9A7F8]" />}
          />
          <div className="space-y-3.5">
            <DataNote text="Goals store only current completion percentage; no historical progress snapshots exist, so week/month improvement claims are not made." />
            {state.goals.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-[#7B758A] dark:text-[#8E89A3]">
                No 2027 goals added yet.
              </p>
            ) : (
              state.goals.slice(0, 6).map((g, idx) => (
                <div key={g.id}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="truncate font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {g.title}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                      {Math.round(g.progress)}%
                    </span>
                  </div>
                  <LinearProgressBar
                    percent={g.progress}
                    color={g.progress >= 100 ? CHART_COLORS.mint : ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]}
                  />
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* 5. Finance Summary (Separate Travel Expenses) */}
      <Card>
        <CardHeader
          title="Financial summary (excludes travel)"
          subtitle={`Ordinary transactions during ${report.periodLabel}`}
          action={
            <div className="flex flex-wrap gap-1.5">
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
          }
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[#ECE8DF] bg-[#FAF9F6] p-4 dark:border-[#2C2F40] dark:bg-[#171923]">
            <p className="text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Income</p>
            <p className="mt-1 font-mono text-[18px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {current.finance.totalIncomeFormatted}
            </p>
            <div className="mt-1">
              <ComparisonBadge metric={comparisons.income} />
            </div>
          </div>
          <div className="rounded-2xl border border-[#ECE8DF] bg-[#FAF9F6] p-4 dark:border-[#2C2F40] dark:bg-[#171923]">
            <p className="text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Expenses</p>
            <p className="mt-1 font-mono text-[18px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {current.finance.totalExpensesFormatted}
            </p>
            <div className="mt-1">
              <ComparisonBadge metric={comparisons.expenses} />
            </div>
          </div>
          <div className="rounded-2xl border border-[#ECE8DF] bg-[#FAF9F6] p-4 dark:border-[#2C2F40] dark:bg-[#171923]">
            <p className="text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Net savings</p>
            <p className="mt-1 font-mono text-[18px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {current.finance.netSavingsFormatted}
            </p>
            <div className="mt-1">
              <ComparisonBadge metric={comparisons.netSavings} />
            </div>
          </div>
          <div className="rounded-2xl border border-[#ECE8DF] bg-[#FAF9F6] p-4 dark:border-[#2C2F40] dark:bg-[#171923]">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
              <Plane className="h-3.5 w-3.5 text-[#3F7FB8]" />
              <span>Travel (separate)</span>
            </div>
            <p className="mt-1 font-mono text-[18px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {current.travel.totalTravelExpensesFormatted}
            </p>
            <p className="mt-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
              Paid {formatINR(current.travel.paidTravelExpenses)} · Unpaid {formatINR(current.travel.unpaidTravelExpenses)}
            </p>
          </div>
        </div>

        {current.finance.categorySpending.length > 0 && (
          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <p className="mb-2.5 text-[12px] font-semibold uppercase tracking-wide text-[#7B758A] dark:text-[#8E89A3]">
                Category-wise spending vs {reportKind === 'weekly' ? 'last week' : 'last month'}
              </p>
              <div className="space-y-2.5">
                {report.categorySpendingDeltas.slice(0, 6).map((cat) => (
                  <div key={cat.category} className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="truncate font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {cat.category}
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[#5B556B] tabular-nums dark:text-[#B8B3C8]">
                      {formatINR(cat.currentAmount)}{' '}
                      {cat.previousAmount > 0 ? (
                        <span
                          className={
                            cat.delta > 0
                              ? 'text-[#A13E65] dark:text-[#F4B8CE]'
                              : cat.delta < 0
                                ? 'text-[#257355] dark:text-[#8FE0BE]'
                                : 'text-[#7B758A] dark:text-[#8E89A3]'
                          }
                        >
                          ({cat.delta > 0 ? '+' : '−'}
                          {formatINR(Math.abs(cat.delta))})
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">(no prior data)</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-center rounded-2xl border border-[#ECE8DF] bg-[#FAF9F6] p-4 dark:border-[#2C2F40] dark:bg-[#171923]">
              <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                <Wallet className="h-4 w-4 text-[#A67B2F] dark:text-[#EED096]" />
                <span>
                  {reportKind === 'monthly'
                    ? `Budget check (${formatYearMonthLabel(current.finance.budgetComparison.month)})`
                    : 'Transaction count'}
                </span>
              </div>
              {reportKind === 'monthly' && current.finance.budgetComparison.overallBudget !== null ? (
                <div className="mt-2.5 space-y-2">
                  <p className="font-mono text-[13px] text-[#5B556B] tabular-nums dark:text-[#B8B3C8]">
                    {formatINR(current.finance.budgetComparison.overallActual)} /{' '}
                    {formatINR(current.finance.budgetComparison.overallBudget)} used
                  </p>
                  <LinearProgressBar
                    percent={current.finance.budgetComparison.overallUtilizationPercent ?? 0}
                    color={
                      current.finance.budgetComparison.isOverallOverBudget
                        ? CHART_COLORS.pink
                        : CHART_COLORS.mint
                    }
                  />
                </div>
              ) : (
                <p className="mt-2 text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">
                  {current.finance.transactionCount} ordinary transaction
                  {current.finance.transactionCount === 1 ? '' : 's'} recorded ({current.finance.incomeCount} income, {current.finance.expenseCount} expense). Travel expenses are excluded to avoid double-counting.
                </p>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* 6. Workouts & Health, 7. Reading Snapshot, 8. Garden XP & Achievements */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Workouts & health"
            subtitle={
              current.health.loggedDays > 0
                ? `${current.health.loggedDays} health day${current.health.loggedDays === 1 ? '' : 's'} logged`
                : 'No health logs recorded in period'
            }
            action={<Dumbbell className="h-4 w-4 text-[#C0567E] dark:text-[#F4B8CE]" />}
          />
          <div className="space-y-3 text-[13px]">
            <div className="flex items-baseline justify-between">
              <span className="text-[#7B758A] dark:text-[#8E89A3]">Workouts</span>
              <span className="font-mono font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                {current.health.totalWorkouts} ({current.health.totalWorkoutMinutes} min)
              </span>
            </div>
            <ComparisonBadge metric={comparisons.workoutCount} />
            <div className="border-t border-[#EFECE4] pt-2.5 text-[12.5px] dark:border-[#262939]">
              {current.health.loggedDays > 0 ? (
                <p className="text-[#5B556B] dark:text-[#B8B3C8]">
                  Avg sleep: <strong className="font-mono tabular-nums">{current.health.averages.sleepHours.toFixed(1)}h</strong> · Avg water: <strong className="font-mono tabular-nums">{current.health.averages.waterCups.toFixed(1)} cups</strong> · Avg steps: <strong className="font-mono tabular-nums">{current.health.averages.steps.toLocaleString()}</strong>
                </p>
              ) : (
                <p className="text-[#7B758A] dark:text-[#8E89A3]">
                  Health metrics not logged for this period (missing logs are not counted as zero).
                </p>
              )}
            </div>
            <ExportActionButton
              label="Workouts CSV"
              onClick={() => onExport('Workouts', exportWorkoutsCsv(state.workouts, currentRange))}
            />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Reading progress"
            subtitle="Current library snapshot"
            action={<BookOpen className="h-4 w-4 text-[#3F7FB8] dark:text-[#98C8F2]" />}
          />
          <div className="space-y-3">
            <DataNote text="Book finish dates and daily reading logs are not stored, so reading totals reflect your current library rather than completions during this specific period." />
            <div className="grid grid-cols-2 gap-2.5 text-center">
              <div className="rounded-xl border border-[#ECE8DF] bg-[#FAF9F6] p-3 dark:border-[#2C2F40] dark:bg-[#171923]">
                <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Finished</p>
                <p className="mt-0.5 font-mono text-[18px] font-semibold text-[#257355] tabular-nums dark:text-[#8FE0BE]">
                  {current.reading.completedBooks}
                </p>
              </div>
              <div className="rounded-xl border border-[#ECE8DF] bg-[#FAF9F6] p-3 dark:border-[#2C2F40] dark:bg-[#171923]">
                <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Reading now</p>
                <p className="mt-0.5 font-mono text-[18px] font-semibold text-[#5A42A8] tabular-nums dark:text-[#CFC3FA]">
                  {current.reading.currentlyReadingBooks}
                </p>
              </div>
            </div>
            <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
              {current.reading.totalPagesRead.toLocaleString()} cumulative pages read across {current.reading.totalBooks} books.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Garden XP & achievements"
            subtitle={`Level ${current.gamification.level} · ${current.gamification.levelTitle}`}
            action={<Sprout className="h-4 w-4 text-[#2F8D6A] dark:text-[#92DFC0]" />}
          />
          <div className="space-y-2.5 text-[12.5px]">
            <div className="flex items-baseline justify-between">
              <span className="text-[#7B758A] dark:text-[#8E89A3]">Dated XP in period</span>
              <span className="font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                {report.gardenDatedXPCurrent} XP
              </span>
            </div>
            <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
              {report.gardenExactXPCurrent} exact · {report.gardenApproxXPCurrent} approximate · {current.gamification.undatedXP} undated all-time
            </p>
            <ComparisonBadge metric={comparisons.gardenDatedXP} />
            <div className="border-t border-[#EFECE4] pt-2.5 text-[#5B556B] dark:border-[#262939] dark:text-[#B8B3C8]">
              Total XP: <strong className="font-mono tabular-nums">{current.gamification.currentXP}</strong> · Dew Drops: <strong className="font-mono tabular-nums">{current.gamification.dewDrops}</strong> · Badges: <strong className="font-mono tabular-nums">{current.gamification.unlockedBadgesCount}/{current.gamification.totalBadgesCount}</strong>
            </div>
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
        </Card>
      </div>
    </div>
  );
}
