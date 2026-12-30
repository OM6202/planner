import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  ListChecks,
  Target,
  Timer,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardHeader, EmptyState } from '../ui/Card';
import type { PlannerState } from '../../types/planner';
import type { StudySessionRecord } from '../../services/supabaseSync';
import {
  filterValidStudySessions,
  formatYearMonthLabel,
  type AllAnalyticsResult,
} from '../../utils/analyticsUtils';
import { formatDurationCompact, formatReadableDate } from '../../utils/dateUtils';
import {
  exportGoalsCsv,
  exportHabitsCsv,
  exportStudySessionsCsv,
  exportTasksCsv,
} from '../../utils/reportExportUtils';
import {
  ANALYTICS_PALETTE,
  CHART_COLORS,
  DataNote,
  ExportActionButton,
  KpiStrip,
  LinearProgressBar,
  SegmentedToggle,
  TabSectionHeader,
  formatShortAxisDate,
  formatShortMonth,
  getTooltipStyle,
  type TriggerExportFn,
} from './analyticsShared';

// =============================================================================
// Tab B: Productivity
// =============================================================================

export function AnalyticsProductivityTab({
  analytics,
  state,
  isDark,
  onExport,
}: {
  analytics: AllAnalyticsResult;
  state: PlannerState;
  isDark: boolean;
  onExport: TriggerExportFn;
}) {
  const [trendGranularity, setTrendGranularity] = useState<'daily' | 'weekly'>('daily');
  const { productivity, range, todayISO } = analytics;

  const statusDonutData = useMemo(() => {
    const overdue = productivity.overdueTasks;
    const activePending = Math.max(0, productivity.pendingTasks - overdue);
    return [
      { name: 'Completed', value: productivity.completedTasks, color: CHART_COLORS.mint },
      { name: 'Pending', value: activePending, color: CHART_COLORS.sky },
      { name: 'Overdue', value: overdue, color: CHART_COLORS.pink },
    ].filter((item) => item.value > 0);
  }, [productivity.completedTasks, productivity.pendingTasks, productivity.overdueTasks]);

  const activeTrend = useMemo(
    () =>
      trendGranularity === 'daily'
        ? productivity.dailyTrend.map((d) => ({
            period: d.date,
            completed: d.completed,
            pending: d.pending,
            total: d.total,
          }))
        : productivity.weeklyTrend.map((w) => ({
            period: w.weekStart,
            completed: w.completed,
            pending: w.pending,
            total: w.total,
          })),
    [trendGranularity, productivity.dailyTrend, productivity.weeklyTrend]
  );
  const hasTrendData = activeTrend.some((d) => d.total > 0);

  return (
    <div className="space-y-6">
      <TabSectionHeader
        title="Productivity"
        description={`Task completion volume, trends, and strongest days in ${range.label.toLowerCase()}.`}
        actions={
          <ExportActionButton
            label="Export tasks CSV"
            onClick={() => onExport('Tasks', exportTasksCsv(state.tasks, range, todayISO))}
          />
        }
      />

      <KpiStrip
        items={[
          {
            label: 'Completion rate',
            value: `${Math.round(productivity.completionRate)}%`,
            subtext: `${productivity.completedTasks} of ${productivity.totalTasks} tasks`,
            icon: CheckCircle2,
            tone: 'mint',
          },
          {
            label: 'Pending tasks',
            value: productivity.pendingTasks,
            subtext:
              productivity.overdueTasks > 0
                ? `${productivity.overdueTasks} overdue`
                : 'None overdue',
            icon: AlertCircle,
            tone: productivity.overdueTasks > 0 ? 'pink' : 'sky',
          },
          {
            label: 'Avg daily completed',
            value: productivity.averageDailyCompletion.toFixed(1),
            subtext: `Over ${productivity.activeRangeDays} day${productivity.activeRangeDays === 1 ? '' : 's'}`,
            icon: TrendingUp,
            tone: 'lavender',
          },
          {
            label: 'Most productive day',
            value: productivity.mostProductiveWeekday
              ? productivity.mostProductiveWeekday.weekday.slice(0, 3)
              : '—',
            subtext: productivity.mostProductiveWeekday
              ? `${productivity.mostProductiveWeekday.completed} completed`
              : 'No completions yet',
            icon: CalendarDays,
            tone: 'honey',
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader
            title={trendGranularity === 'daily' ? 'Daily task completion' : 'Weekly task completion'}
            subtitle="Completed vs pending tasks by reference date"
            action={
              <SegmentedToggle
                ariaLabel="Task trend granularity"
                value={trendGranularity}
                onChange={setTrendGranularity}
                options={[
                  { value: 'daily', label: 'Daily' },
                  { value: 'weekly', label: 'Weekly' },
                ]}
              />
            }
          />
          {!hasTrendData ? (
            <div className="flex h-[260px] items-center justify-center">
              <EmptyState
                compact
                title="No tasks in this date range"
                description="Add or complete tasks, or expand the date filter to view completion trends."
              />
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activeTrend} margin={{ top: 8, right: 10, left: -22, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                  />
                  <XAxis
                    dataKey="period"
                    tickFormatter={formatShortAxisDate}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={18}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <Tooltip
                    labelFormatter={(label) =>
                      trendGranularity === 'daily'
                        ? formatReadableDate(String(label), true)
                        : `Week of ${formatReadableDate(String(label), true)}`
                    }
                    contentStyle={getTooltipStyle(isDark)}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    stackId="tasks"
                    fill={CHART_COLORS.mint}
                    radius={[0, 0, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="pending"
                    name="Pending"
                    stackId="tasks"
                    fill={CHART_COLORS.lavenderSoft}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader title="Completed vs pending" subtitle="Task status distribution" />
          {statusDonutData.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center">
              <EmptyState compact title="No tasks recorded" description="No tasks match the selected range." />
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="h-[200px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusDonutData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={56}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {statusDonutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={getTooltipStyle(isDark)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap justify-center gap-3 text-[12px]">
                {statusDonutData.map((entry) => (
                  <span key={entry.name} className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                    {entry.name}:{' '}
                    <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {entry.value}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Most productive days"
            subtitle="Completed tasks grouped by day of week"
          />
          {productivity.completedTasks === 0 ? (
            <div className="flex h-[240px] items-center justify-center">
              <EmptyState
                compact
                title="No completed tasks yet"
                description="Complete tasks in this range to uncover your strongest weekdays."
              />
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={productivity.weekdayBreakdown.map((d) => ({
                    day: d.weekday.slice(0, 3),
                    completed: d.completed,
                  }))}
                  margin={{ top: 8, right: 10, left: -24, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                  />
                  <XAxis
                    dataKey="day"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 12 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 12 }}
                  />
                  <Tooltip contentStyle={getTooltipStyle(isDark)} />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    fill={CHART_COLORS.sky}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="By priority & category" subtitle="Completion progress across buckets" />
          {productivity.totalTasks === 0 ? (
            <EmptyState
              compact
              title="No task breakdown available"
              description="Create tasks to compare High, Medium, Low priorities and categories."
            />
          ) : (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <p className="text-[12px] font-medium text-[var(--text-muted)]">Priority</p>
                {productivity.byPriority.map((bucket) => (
                  <div key={bucket.key}>
                    <div className="mb-1 flex items-center justify-between text-[12.5px]">
                      <span className="font-medium text-[var(--text-primary)]">{bucket.key}</span>
                      <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                        {bucket.completed}/{bucket.total} ({Math.round(bucket.completionRate)}%)
                      </span>
                    </div>
                    <LinearProgressBar
                      percent={bucket.completionRate}
                      color={
                        bucket.key === 'High'
                          ? CHART_COLORS.pink
                          : bucket.key === 'Medium'
                            ? CHART_COLORS.honey
                            : CHART_COLORS.mint
                      }
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-2.5 border-t border-[var(--divider)] pt-4">
                <p className="text-[12px] font-medium text-[var(--text-muted)]">Top categories</p>
                {productivity.byCategory.slice(0, 5).map((bucket, idx) => (
                  <div key={bucket.key}>
                    <div className="mb-1 flex items-center justify-between text-[12.5px]">
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {bucket.key}
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                        {bucket.completed}/{bucket.total} ({Math.round(bucket.completionRate)}%)
                      </span>
                    </div>
                    <LinearProgressBar
                      percent={bucket.completionRate}
                      color={ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// =============================================================================
// Tab C: Study & Focus
// =============================================================================

export function AnalyticsStudyTab({
  analytics,
  state,
  studySessions,
  isDark,
  onExport,
}: {
  analytics: AllAnalyticsResult;
  state: PlannerState;
  studySessions: readonly StudySessionRecord[];
  isDark: boolean;
  onExport: TriggerExportFn;
}) {
  const [trendGranularity, setTrendGranularity] = useState<'daily' | 'weekly'>('daily');
  const { study, range } = analytics;

  const subjectNameById = useMemo(
    () => new Map(state.studySubjects.map((s) => [s.id, s.subject])),
    [state.studySubjects]
  );

  const rangedSessions = useMemo(
    () => filterValidStudySessions(studySessions, range),
    [studySessions, range]
  );

  const activeTrend = useMemo(
    () =>
      trendGranularity === 'daily'
        ? study.dailyTrend.map((d) => ({
            period: d.date,
            minutes: d.minutes,
            hours: d.hours,
            sessions: d.sessions,
          }))
        : study.weeklyTrend.map((w) => ({
            period: w.weekStart,
            minutes: w.minutes,
            hours: w.hours,
            sessions: w.sessions,
          })),
    [trendGranularity, study.dailyTrend, study.weeklyTrend]
  );
  const hasTrendData = activeTrend.some((d) => d.minutes > 0);

  return (
    <div className="space-y-6">
      <TabSectionHeader
        title="Study & Focus"
        description={`Focus sessions and subject-wise hours in ${range.label.toLowerCase()}.`}
        actions={
          <ExportActionButton
            label="Export study CSV"
            onClick={() =>
              onExport('Study sessions', exportStudySessionsCsv(studySessions, state.studySubjects, range))
            }
          />
        }
      />

      <DataNote text={study.dataNote} />

      <KpiStrip
        items={[
          {
            label: 'Total study hours',
            value: `${study.totalFocusHours.toFixed(1)}h`,
            subtext: `${study.totalFocusMinutes} focus minutes`,
            icon: Clock,
            tone: 'lavender',
          },
          {
            label: 'Focus sessions',
            value: study.totalSessions,
            subtext: `${study.focusSessionCount} Pomodoro · ${study.studyLogCount} manual`,
            icon: Timer,
            tone: 'sky',
          },
          {
            label: 'Avg session length',
            value: `${Math.round(study.averageSessionMinutes)}m`,
            subtext: study.totalSessions > 0 ? 'Per logged session' : 'No sessions yet',
            icon: ListChecks,
            tone: 'mint',
          },
          {
            label: 'Study consistency',
            value: `${Math.round(study.consistencyRate)}%`,
            subtext: `${study.activeDays}/${study.rangeDays} active day${study.rangeDays === 1 ? '' : 's'}`,
            icon: TrendingUp,
            tone: 'honey',
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title={trendGranularity === 'daily' ? 'Daily study activity' : 'Weekly study activity'}
            subtitle="Hours logged from focus sessions and study logs"
            action={
              <SegmentedToggle
                ariaLabel="Study trend granularity"
                value={trendGranularity}
                onChange={setTrendGranularity}
                options={[
                  { value: 'daily', label: 'Daily' },
                  { value: 'weekly', label: 'Weekly' },
                ]}
              />
            }
          />
          {!hasTrendData ? (
            <div className="flex h-[260px] items-center justify-center">
              <EmptyState
                compact
                title="No study sessions in this range"
                description="Complete a Pomodoro focus block or log study hours in the Study Planner."
              />
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activeTrend} margin={{ top: 8, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                  />
                  <XAxis
                    dataKey="period"
                    tickFormatter={formatShortAxisDate}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={18}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                    unit="h"
                  />
                  <Tooltip
                    labelFormatter={(label) =>
                      trendGranularity === 'daily'
                        ? formatReadableDate(String(label), true)
                        : `Week of ${formatReadableDate(String(label), true)}`
                    }
                    contentStyle={getTooltipStyle(isDark)}
                  />
                  <Area
                    type="monotone"
                    dataKey="hours"
                    name="Study hours"
                    stroke={CHART_COLORS.sky}
                    fill={CHART_COLORS.sky}
                    fillOpacity={0.18}
                    strokeWidth={2.3}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader title="Subject-wise time" subtitle="Share of focus time by subject" />
          {study.subjectDistribution.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center">
              <EmptyState
                compact
                title="No subject session breakdown"
                description="Link study sessions to a subject to see how your focus time is distributed."
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="h-[180px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={study.subjectDistribution}
                      dataKey="hours"
                      nameKey="subject"
                      innerRadius={48}
                      outerRadius={74}
                      paddingAngle={2}
                    >
                      {study.subjectDistribution.map((entry, idx) => (
                        <Cell
                          key={entry.subjectId}
                          fill={ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => [`${Number(val).toFixed(2)}h`, 'Time']}
                      contentStyle={getTooltipStyle(isDark)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2">
                {study.subjectDistribution.slice(0, 6).map((item, idx) => (
                  <li key={item.subjectId} className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length] }}
                      />
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {item.subject}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                      {item.hours.toFixed(1)}h · {Math.round(item.sharePercent)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      {/* Subject Logged vs Target */}
      <Card>
        <CardHeader
          title="Study hours by subject (logged vs target)"
          subtitle={`Cumulative subject progress · ${study.totalTrackedSubjectHours.toFixed(1)} / ${study.totalTargetHours.toFixed(1)}h (${Math.round(study.targetCompletionRate)}%)`}
        />
        {study.subjectTargets.length === 0 ? (
          <EmptyState
            compact
            title="No study subjects yet"
            description="Add subjects in the Study Planner to compare logged hours against targets."
          />
        ) : (
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={study.subjectTargets}
                margin={{ top: 10, right: 12, left: -20, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                />
                <XAxis
                  dataKey="subject"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  unit="h"
                />
                <Tooltip contentStyle={getTooltipStyle(isDark)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar
                  dataKey="loggedHours"
                  name="Logged (h)"
                  fill={CHART_COLORS.lavender}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={28}
                />
                <Bar
                  dataKey="targetHours"
                  name="Target (h)"
                  fill={isDark ? CHART_COLORS.mutedDark : CHART_COLORS.mutedLight}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      {/* Pomodoro / Study Session History */}
      <Card>
        <CardHeader
          title="Pomodoro & study session history"
          subtitle={`${rangedSessions.length} valid session${rangedSessions.length === 1 ? '' : 's'} in ${range.label.toLowerCase()} (breaks excluded)`}
        />
        {rangedSessions.length === 0 ? (
          <EmptyState
            compact
            title="No focus sessions recorded in this range"
            description="Completed Pomodoro focus blocks and manual study hour entries appear here automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--divider)] text-[12px] font-medium text-[var(--text-muted)]">
                  <th className="pb-2.5 pr-4">Date</th>
                  <th className="pb-2.5 pr-4">Subject</th>
                  <th className="pb-2.5 pr-4">Type</th>
                  <th className="pb-2.5 pr-4 text-right">Duration</th>
                  <th className="pb-2.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider)]">
                {rangedSessions.slice(0, 25).map((s) => (
                  <tr key={s.id} className="transition-colors hover:bg-[var(--bg-subtle)]/50">
                    <td className="py-2.5 pr-4 font-mono text-[12px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                      {formatReadableDate(s.sessionDate, false)}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)]">
                      {subjectNameById.get(s.subjectId) ?? 'Archived Subject'}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`text-[12.5px] font-medium ${
                          s.sessionType === 'Focus'
                            ? 'text-[var(--accent-brand-text)]'
                            : 'text-[var(--semantic-info-text)]'
                        }`}
                      >
                        {s.sessionType}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-[12.5px] text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                      {formatDurationCompact(s.durationMinutes)}
                    </td>
                    <td className="max-w-[240px] truncate py-2.5 text-[12.5px] text-[var(--text-muted)]">
                      {s.notes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// =============================================================================
// Tab D: Habits & Goals
// =============================================================================

export function AnalyticsHabitsGoalsTab({
  analytics,
  state,
  isDark,
  onExport,
}: {
  analytics: AllAnalyticsResult;
  state: PlannerState;
  isDark: boolean;
  onExport: TriggerExportFn;
}) {
  const [habitGranularity, setHabitGranularity] = useState<'daily' | 'monthly'>('daily');
  const { habits, goals, range, todayISO } = analytics;

  const longestEverStreak = useMemo(
    () => habits.perHabit.reduce((max, h) => Math.max(max, h.longestStreak), 0),
    [habits.perHabit]
  );
  const bestCurrentStreak = useMemo(
    () => habits.perHabit.reduce((max, h) => Math.max(max, h.currentStreak), 0),
    [habits.perHabit]
  );

  const habitTrendData = useMemo(
    () =>
      habitGranularity === 'daily'
        ? habits.dailyCompletion.map((d) => ({
            date: d.date,
            completionRate: d.completionRate,
            completed: d.completed,
          }))
        : habits.monthlyConsistency.map((m) => ({
            date: m.period,
            completionRate: m.consistencyRate,
            completed: m.completed,
          })),
    [habitGranularity, habits.dailyCompletion, habits.monthlyConsistency]
  );

  const goalStatusData = useMemo(() => {
    const onTrackActive = Math.max(0, goals.activeGoals - goals.overdueGoals);
    return [
      { name: 'Completed', value: goals.completedGoals, color: CHART_COLORS.mint },
      { name: 'Active', value: onTrackActive, color: CHART_COLORS.lavender },
      { name: 'Overdue', value: goals.overdueGoals, color: CHART_COLORS.pink },
    ].filter((d) => d.value > 0);
  }, [goals.completedGoals, goals.activeGoals, goals.overdueGoals]);

  return (
    <div className="space-y-6">
      <TabSectionHeader
        title="Habits & Goals"
        description={`Consistency trends, streaks, and milestone progress in ${range.label.toLowerCase()}.`}
        actions={
          <>
            <ExportActionButton
              label="Export habits CSV"
              onClick={() => onExport('Habits', exportHabitsCsv(state.habits, range, todayISO))}
            />
            <ExportActionButton
              label="Export goals CSV"
              onClick={() => onExport('Goals', exportGoalsCsv(state.goals, todayISO))}
            />
          </>
        }
      />

      <KpiStrip
        items={[
          {
            label: 'Habit consistency',
            value: `${Math.round(habits.overallConsistencyRate)}%`,
            subtext: `${habits.totalCompletionsInRange} check-ins`,
            icon: Flame,
            tone: 'mint',
          },
          {
            label: 'Best current streak',
            value: `${bestCurrentStreak}d`,
            subtext: habits.totalHabits > 0 ? `${habits.totalHabits} active habits` : 'No habits yet',
            icon: TrendingUp,
            tone: 'lavender',
          },
          {
            label: 'Longest recorded streak',
            value: `${longestEverStreak}d`,
            subtext: 'From saved habit dates',
            icon: Trophy,
            tone: 'honey',
          },
          {
            label: 'Goal progress',
            value: `${Math.round(goals.averageProgress)}%`,
            subtext: `${goals.completedGoals} done · ${goals.activeGoals} active`,
            icon: Target,
            tone: 'sky',
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title={
              habitGranularity === 'daily'
                ? 'Daily habit completion rate'
                : 'Monthly habit consistency'
            }
            subtitle="Percentage of target habits completed"
            action={
              <SegmentedToggle
                ariaLabel="Habit consistency granularity"
                value={habitGranularity}
                onChange={setHabitGranularity}
                options={[
                  { value: 'daily', label: 'Daily' },
                  { value: 'monthly', label: 'Monthly' },
                ]}
              />
            }
          />
          {habits.totalHabits === 0 || habitTrendData.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center">
              <EmptyState
                compact
                title="No habit history in this range"
                description="Track daily check-ins in the Habit Tracker to view daily and monthly trends."
              />
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={habitTrendData} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={
                      habitGranularity === 'daily' ? formatShortAxisDate : formatShortMonth
                    }
                    axisLine={false}
                    tickLine={false}
                    minTickGap={20}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    unit="%"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <Tooltip
                    formatter={(val) => [`${Number(val).toFixed(1)}%`, 'Rate']}
                    labelFormatter={(label) =>
                      habitGranularity === 'daily'
                        ? formatReadableDate(String(label), true)
                        : formatYearMonthLabel(String(label))
                    }
                    contentStyle={getTooltipStyle(isDark)}
                  />
                  <Line
                    type="monotone"
                    dataKey="completionRate"
                    name="Completion %"
                    stroke={CHART_COLORS.mint}
                    strokeWidth={2.4}
                    dot={habitTrendData.length <= 35 ? { r: 3, fill: CHART_COLORS.mint } : false}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader title="Active vs completed goals" subtitle="Current goal status snapshot" />
          {goalStatusData.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center">
              <EmptyState
                compact
                title="No 2027 goals yet"
                description="Add goals in the Goals workspace to track completion progress here."
              />
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <div className="h-[195px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={goalStatusData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={54}
                      outerRadius={78}
                      paddingAngle={3}
                    >
                      {goalStatusData.map((item) => (
                        <Cell key={item.name} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={getTooltipStyle(isDark)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap justify-center gap-3 text-[12px]">
                {goalStatusData.map((entry) => (
                  <span key={entry.name} className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                    {entry.name}:{' '}
                    <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {entry.value}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Habit Streak & Consistency Table */}
      <Card>
        <CardHeader
          title="Per-habit performance & streaks"
          subtitle="Current and longest consecutive-day streaks calculated from recorded dates"
        />
        {habits.perHabit.length === 0 ? (
          <EmptyState
            compact
            title="No habits tracked yet"
            description="Create a habit in the Habit Tracker to compare streaks and completion rates."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--divider)] text-[12px] font-medium text-[var(--text-muted)]">
                  <th className="pb-2.5 pr-4">Habit</th>
                  <th className="pb-2.5 pr-4">Category</th>
                  <th className="pb-2.5 pr-4 text-right">In range</th>
                  <th className="pb-2.5 pr-4 text-right">Rate</th>
                  <th className="pb-2.5 pr-4 text-right">Current streak</th>
                  <th className="pb-2.5 text-right">Longest streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider)]">
                {habits.perHabit.map((h) => (
                  <tr key={h.habitId} className="transition-colors hover:bg-[var(--bg-subtle)]/50">
                    <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)]">{h.title}</td>
                    <td className="py-2.5 pr-4 text-[var(--text-muted)]">{h.category}</td>
                    <td className="py-2.5 pr-4 text-right font-mono text-[12px] text-[var(--text-secondary)] tabular-nums">
                      {h.completedInRange}/{Math.round(h.expectedInRange)}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {Math.round(h.consistencyRate)}%
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-[12.5px] text-[var(--semantic-success-text)] tabular-nums">
                      {h.currentStreak}d
                    </td>
                    <td className="py-2.5 text-right font-mono text-[12.5px] text-[var(--accent-brand-text)] tabular-nums">
                      {h.longestStreak}d
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Goals Progress (hairline grid, zero nested boxes) */}
      <Card>
        <CardHeader title="Goal completion progress" subtitle="Current progress across all 2027 goals" />
        {state.goals.length === 0 ? (
          <EmptyState
            compact
            title="No goals added yet"
            description="Create milestones in the Goals workspace to track percentage progress here."
          />
        ) : (
          <div className="space-y-4">
            <DataNote text={goals.dataNote} />
            <div className="grid grid-cols-1 divide-y divide-[var(--divider)] md:grid-cols-2 md:gap-x-8 md:divide-y-0">
              {state.goals.map((g, idx) => (
                <div key={g.id} className="py-3.5 md:border-b md:border-[var(--divider)]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                        {g.title}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                        {g.category} · Target {formatReadableDate(g.targetDate, true)}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {Math.round(g.progress)}%
                    </span>
                  </div>
                  <div className="mt-2.5">
                    <LinearProgressBar
                      percent={g.progress}
                      color={
                        g.progress >= 100
                          ? CHART_COLORS.mint
                          : ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
