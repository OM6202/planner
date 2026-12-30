import { useMemo } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flame,
  NotebookPen,
  Plane,
  Sprout,
  Target,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardHeader, EmptyState } from '../ui/Card';
import { ProgressRing } from '../ui/ProgressRing';
import type { PlannerState } from '../../types/planner';
import type { StudySessionRecord } from '../../services/supabaseSync';
import {
  isDateInRange,
  isValidAnalyticsISODate,
  normalizeAnalyticsISODate,
  type AllAnalyticsResult,
} from '../../utils/analyticsUtils';
import { formatReadableDate } from '../../utils/dateUtils';
import { formatINR } from '../../utils/travelUtils';
import {
  CHART_COLORS,
  KpiStrip,
  LinearProgressBar,
  computeCompositeProductivityScore,
  formatShortAxisDate,
  getTooltipStyle,
} from './analyticsShared';

interface ActivityItem {
  id: string;
  date: string;
  title: string;
  meta: string;
  kind: 'task' | 'study' | 'habit' | 'workout' | 'finance' | 'journal' | 'travel';
}

const ACTIVITY_META: Record<
  ActivityItem['kind'],
  { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  task: {
    label: 'Task',
    icon: CheckCircle2,
    tone: 'text-[var(--accent-brand-icon)]',
  },
  study: {
    label: 'Study',
    icon: Clock,
    tone: 'text-[var(--semantic-info-text)]',
  },
  habit: {
    label: 'Habit',
    icon: Flame,
    tone: 'text-[var(--semantic-success-text)]',
  },
  workout: {
    label: 'Workout',
    icon: Dumbbell,
    tone: 'text-[var(--semantic-danger-text)]',
  },
  finance: {
    label: 'Finance',
    icon: Wallet,
    tone: 'text-[var(--semantic-warning-text)]',
  },
  journal: {
    label: 'Journal',
    icon: NotebookPen,
    tone: 'text-[var(--accent-brand-icon)]',
  },
  travel: {
    label: 'Travel',
    icon: Plane,
    tone: 'text-[var(--semantic-info-text)]',
  },
};

export function AnalyticsOverviewTab({
  analytics,
  state,
  studySessions,
  isDark,
  onSelectTab,
}: {
  analytics: AllAnalyticsResult;
  state: PlannerState;
  studySessions: readonly StudySessionRecord[];
  isDark: boolean;
  onSelectTab: (tab: 'productivity' | 'study' | 'habits' | 'finance' | 'health' | 'garden') => void;
}) {
  const scoreInfo = useMemo(() => computeCompositeProductivityScore(analytics), [analytics]);

  const momentumSeries = useMemo(() => {
    const map = new Map<string, { date: string; tasks: number; habits: number; studyHours: number }>();

    for (const p of analytics.productivity.dailyTrend) {
      map.set(p.date, {
        date: p.date,
        tasks: p.completed,
        habits: 0,
        studyHours: 0,
      });
    }
    for (const h of analytics.habits.dailyCompletion) {
      const existing = map.get(h.date) ?? { date: h.date, tasks: 0, habits: 0, studyHours: 0 };
      existing.habits = h.completed;
      map.set(h.date, existing);
    }
    for (const s of analytics.study.dailyTrend) {
      const existing = map.get(s.date) ?? { date: s.date, tasks: 0, habits: 0, studyHours: 0 };
      existing.studyHours = s.hours;
      map.set(s.date, existing);
    }

    const sorted = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    return sorted.slice(-60);
  }, [analytics.productivity.dailyTrend, analytics.habits.dailyCompletion, analytics.study.dailyTrend]);

  const hasMomentumActivity = momentumSeries.some(
    (d) => d.tasks > 0 || d.habits > 0 || d.studyHours > 0
  );

  const recentActivity = useMemo<ActivityItem[]>(() => {
    const items: ActivityItem[] = [];
    const subjectNames = new Map(state.studySubjects.map((s) => [s.id, s.subject]));
    const range = analytics.range;

    for (const t of state.tasks) {
      if (!t.completed) continue;
      const date =
        normalizeAnalyticsISODate(t.completedAt) ??
        (isValidAnalyticsISODate(t.dueDate) ? t.dueDate.trim() : '');
      if (!date || !isDateInRange(date, range)) continue;
      items.push({
        id: `task-${t.id}`,
        date,
        title: t.title,
        meta: `${t.category} · Completed task`,
        kind: 'task',
      });
    }

    for (const s of studySessions) {
      if (!isDateInRange(s.sessionDate, range)) continue;
      items.push({
        id: `study-${s.id}`,
        date: s.sessionDate,
        title: subjectNames.get(s.subjectId) ?? 'Study session',
        meta: `${s.durationMinutes} min · ${s.sessionType}`,
        kind: 'study',
      });
    }

    for (const h of state.habits) {
      const latest = (h.completedDates ?? [])
        .filter((d) => isDateInRange(d, range))
        .sort()
        .pop();
      if (!latest) continue;
      items.push({
        id: `habit-${h.id}-${latest}`,
        date: latest,
        title: h.title,
        meta: `${h.category} · Habit check-in`,
        kind: 'habit',
      });
    }

    for (const w of state.workouts) {
      if (!isDateInRange(w.date, range)) continue;
      items.push({
        id: `workout-${w.id}`,
        date: w.date,
        title: w.name || w.type,
        meta: `${w.durationMinutes} min · ${w.intensity}`,
        kind: 'workout',
      });
    }

    for (const f of state.financeEntries) {
      if (!isDateInRange(f.date, range)) continue;
      items.push({
        id: `finance-${f.id}`,
        date: f.date,
        title: f.title,
        meta: `${f.type === 'income' ? '+' : '−'}${formatINR(f.amount)} · ${f.category}`,
        kind: 'finance',
      });
    }

    for (const j of state.journalEntries) {
      if (!isDateInRange(j.date, range)) continue;
      items.push({
        id: `journal-${j.id}`,
        date: j.date,
        title: j.title || 'Journal reflection',
        meta: `Mood: ${j.mood}`,
        kind: 'journal',
      });
    }

    for (const tr of state.travelExpenses) {
      if (!isDateInRange(tr.date, range)) continue;
      items.push({
        id: `travel-${tr.id}`,
        date: tr.date,
        title: tr.title,
        meta: `${formatINR(tr.amount)} · Travel (${tr.category})`,
        kind: 'travel',
      });
    }

    return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  }, [
    analytics.range,
    state.tasks,
    state.studySubjects,
    state.habits,
    state.workouts,
    state.financeEntries,
    state.journalEntries,
    state.travelExpenses,
    studySessions,
  ]);

  const { productivity, study, habits, goals, finance, health, reading, travel, gamification } =
    analytics;

  return (
    <div className="space-y-6">
      {/* Unified KPI Strip */}
      <KpiStrip
        items={[
          {
            label: 'Productivity score',
            value: scoreInfo.score !== null ? `${scoreInfo.score}` : '—',
            subtext:
              scoreInfo.score !== null
                ? `Across ${scoreInfo.components.length} active domains`
                : 'No data in range',
            icon: Activity,
            tone: 'lavender',
          },
          {
            label: 'Completed tasks',
            value: productivity.completedTasks,
            subtext:
              productivity.totalTasks > 0
                ? `${Math.round(productivity.completionRate)}% of ${productivity.totalTasks} tasks`
                : 'No tasks in range',
            icon: CheckCircle2,
            tone: 'sky',
          },
          {
            label: 'Study hours',
            value: `${study.totalFocusHours.toFixed(1)}h`,
            subtext: `${study.totalSessions} session${study.totalSessions === 1 ? '' : 's'} logged`,
            icon: Clock,
            tone: 'mint',
          },
          {
            label: 'Habit consistency',
            value: `${Math.round(habits.overallConsistencyRate)}%`,
            subtext: `${habits.totalCompletionsInRange} check-ins`,
            icon: Flame,
            tone: 'pink',
          },
        ]}
      />

      {/* Productivity Score Breakdown + Daily Momentum Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader
            title="Productivity score breakdown"
            subtitle="Weighted only across domains with data"
          />
          {scoreInfo.score === null ? (
            <EmptyState
              compact
              title="Not enough activity yet"
              description="Complete tasks, habits, study blocks, or update goals to generate your composite score."
            />
          ) : (
            <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
              <div className="shrink-0">
                <ProgressRing
                  percentage={scoreInfo.score}
                  size={124}
                  strokeWidth={11}
                  accentColor={CHART_COLORS.lavender}
                  label="Score"
                />
              </div>
              <div className="w-full min-w-0 flex-1 space-y-3">
                {scoreInfo.components.map((comp) => (
                  <div key={comp.label}>
                    <div className="mb-1 flex items-center justify-between text-[12.5px]">
                      <span className="font-medium text-[var(--text-primary)]">
                        {comp.label}{' '}
                        <span className="font-normal text-[var(--text-muted)]">
                          ({comp.weight}%)
                        </span>
                      </span>
                      <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)] tabular-nums">
                        {comp.score}%
                      </span>
                    </div>
                    <LinearProgressBar
                      percent={comp.score}
                      color={
                        comp.label === 'Tasks'
                          ? CHART_COLORS.lavender
                          : comp.label === 'Habits'
                            ? CHART_COLORS.mint
                            : comp.label === 'Study'
                              ? CHART_COLORS.sky
                              : CHART_COLORS.honey
                      }
                    />
                    <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">{comp.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader
            title="Daily momentum"
            subtitle={`Completed tasks and habits in ${analytics.range.label.toLowerCase()}`}
          />
          {!hasMomentumActivity ? (
            <div className="flex h-[240px] items-center justify-center">
              <EmptyState
                compact
                title="No daily trend data in this range"
                description="Try expanding the date filter or logging tasks, habits, and study sessions."
              />
            </div>
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={momentumSeries} margin={{ top: 8, right: 10, left: -24, bottom: 0 }}>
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
                    minTickGap={22}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <Tooltip
                    labelFormatter={(label) => formatReadableDate(String(label), true)}
                    contentStyle={getTooltipStyle(isDark)}
                  />
                  <Area
                    type="monotone"
                    dataKey="tasks"
                    name="Tasks completed"
                    stroke={CHART_COLORS.lavender}
                    fill={CHART_COLORS.lavender}
                    fillOpacity={0.16}
                    strokeWidth={2.2}
                  />
                  <Area
                    type="monotone"
                    dataKey="habits"
                    name="Habits done"
                    stroke={CHART_COLORS.mint}
                    fill={CHART_COLORS.mint}
                    fillOpacity={0.12}
                    strokeWidth={2.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Unified Domain Summary Strip (clickable drill-down) */}
      <section className="planner-card overflow-hidden">
        <div className="grid grid-cols-1 gap-px bg-[var(--divider)] sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onSelectTab('finance')}
            className="flex flex-col bg-[var(--bg-surface)] p-5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Financial summary
              </span>
              <Wallet className="h-4 w-4 text-[var(--semantic-warning-text)]" aria-hidden="true" />
            </div>
            <p className="mt-2 font-mono text-[20px] font-semibold text-[var(--text-primary)] tabular-nums">
              {finance.netSavingsFormatted}
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              In: {finance.totalIncomeFormatted} · Out: {finance.totalExpensesFormatted}
            </p>
            <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
              Travel separate: {travel.totalTravelExpensesFormatted}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('health')}
            className="flex flex-col bg-[var(--bg-surface)] p-5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Workout summary
              </span>
              <Dumbbell className="h-4 w-4 text-[var(--semantic-danger-text)]" aria-hidden="true" />
            </div>
            <p className="mt-2 font-mono text-[20px] font-semibold text-[var(--text-primary)] tabular-nums">
              {health.totalWorkouts} workout{health.totalWorkouts === 1 ? '' : 's'}
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              {health.totalWorkoutMinutes} min total · {health.workoutFrequencyPerWeek.toFixed(1)}/wk
            </p>
            <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
              {health.loggedDays} health day{health.loggedDays === 1 ? '' : 's'} logged
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('habits')}
            className="flex flex-col bg-[var(--bg-surface)] p-5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Goals & reading
              </span>
              <Target className="h-4 w-4 text-[var(--semantic-info-text)]" aria-hidden="true" />
            </div>
            <p className="mt-2 font-mono text-[20px] font-semibold text-[var(--text-primary)] tabular-nums">
              {Math.round(goals.averageProgress)}% goals
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              {goals.completedGoals} done · {goals.activeGoals} active
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              {reading.completedBooks} finished · {reading.currentlyReadingBooks} reading
            </p>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('garden')}
            className="flex flex-col bg-[var(--bg-surface)] p-5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Garden progress
              </span>
              <Sprout className="h-4 w-4 text-[var(--semantic-success-text)]" aria-hidden="true" />
            </div>
            <p className="mt-2 font-mono text-[20px] font-semibold text-[var(--text-primary)] tabular-nums">
              Level {gamification.level}
            </p>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              {gamification.currentXP} XP · {gamification.dewDrops} Dew Drops
            </p>
            <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
              {gamification.unlockedBadgesCount}/{gamification.totalBadgesCount} badges unlocked
            </p>
          </button>
        </div>
      </section>

      {/* Recent Activity */}
      <Card>
        <CardHeader
          title="Recent activity"
          subtitle={`Latest recorded events in ${analytics.range.label.toLowerCase()}`}
        />
        {recentActivity.length === 0 ? (
          <EmptyState
            compact
            title="No recorded activity in this range"
            description="Complete a task, habit, workout, study session, journal entry, or transaction to see it appear here."
          />
        ) : (
          <ul className="divide-y divide-[var(--divider)]">
            {recentActivity.map((item) => {
              const meta = ACTIVITY_META[item.kind];
              const Icon = meta.icon;
              return (
                <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                  <Icon className={`h-4 w-4 shrink-0 ${meta.tone}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                      {item.title}
                    </p>
                    <p className="truncate text-[12px] text-[var(--text-muted)]">{item.meta}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                    {formatReadableDate(item.date, false)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
