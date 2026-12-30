import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  Clock,
  Droplets,
  Edit3,
  Flame,
  Plane,
  Plus,
  RefreshCw,
  Sprout,
  Target,
  Trash2,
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
import type { CalendarEvent, ModuleId, TaskItem } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { useReminders } from '../context/ReminderContext';
import { HERO_STILLLIFE_URL, PASTEL_STYLES, QUOTES } from '../data/seedData';
import { PageContainer } from '../components/layout/WorkspaceLayout';
import { computeGoalAnalytics } from '../utils/analyticsUtils';
import {
  calculateHabitStreak,
  formatReadableDate,
  formatTime12h,
  getCurrentWeekSunToSat,
  getDayShortLabel,
  getGreetingByHour,
} from '../utils/dateUtils';
import {
  formatINR,
  formatTripDatesLabel,
  getTripDateStatus,
  sortTripsByStartDate,
} from '../utils/travelUtils';
import {
  BADGE_DEFINITIONS,
  getGrowthStageFromWater,
  getLevelProgress,
} from '../utils/gardenUtils';
import { Card, CardHeader, EmptyState } from '../components/ui/Card';
import { ProgressRing } from '../components/ui/ProgressRing';

export function DashboardView({
  now,
  onNavigate,
  onOpenNewTask,
  onEditTask,
  onOpenNewHabit,
  onOpenNewEvent,
  onOpenTrip,
}: {
  now: Date;
  onNavigate: (module: ModuleId) => void;
  onOpenNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onOpenNewHabit: () => void;
  onOpenNewEvent: (defaultDate?: string) => void;
  onOpenTrip?: (tripId: string) => void;
}) {
  const {
    state,
    todayISO,
    cloudStatus,
    nextQuote,
    toggleTask,
    addTask,
    deleteTask,
    toggleHabitDate,
    updateStudyHours,
    gardenProgress,
    notificationSettings,
  } = usePlanner();
  const {
    activeReminders,
    unreadCount,
    isQuietHoursActive,
    setPopoverOpen,
    markTaskDone,
    snooze,
  } = useReminders();

  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [heroImgError, setHeroImgError] = useState(false);

  const greeting = getGreetingByHour(now.getHours());
  const fullDateLabel = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const liveClockLabel = now.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  const activeQuote = QUOTES[state.quoteIndex % QUOTES.length];

  // Strictly tasks due today so completion percentage and card count are always honest
  const todaysTasks = useMemo(() => {
    return state.tasks.filter((t) => t.dueDate === todayISO);
  }, [state.tasks, todayISO]);

  const completedTasksCount = todaysTasks.filter((t) => t.completed).length;
  const remainingTasksCount = todaysTasks.length - completedTasksCount;
  const taskCompletionPct =
    todaysTasks.length > 0 ? Math.round((completedTasksCount / todaysTasks.length) * 100) : 0;

  const completedHabitsToday = state.habits.filter((h) => h.completedDates.includes(todayISO)).length;
  const habitCompletionPct =
    state.habits.length > 0 ? Math.round((completedHabitsToday / state.habits.length) * 100) : 0;

  const totalCheckItems = todaysTasks.length + state.habits.length;
  const completedCheckItems = completedTasksCount + completedHabitsToday;
  const dailyProgress =
    totalCheckItems > 0 ? Math.round((completedCheckItems / totalCheckItems) * 100) : 0;

  // Study totals
  const totalStudyHours = state.studySubjects.reduce((acc, s) => acc + s.hours, 0);
  const totalStudyTarget = state.studySubjects.reduce((acc, s) => acc + s.targetHours, 0);
  const studyPct =
    totalStudyTarget > 0 ? Math.min(100, Math.round((totalStudyHours / totalStudyTarget) * 100)) : 0;

  // Existing reusable goal analytics (zero duplicate calculation)
  const goalAnalytics = useMemo(
    () => computeGoalAnalytics(state.goals, todayISO),
    [state.goals, todayISO]
  );
  const previewGoals = useMemo(() => {
    const active = state.goals.filter((g) => g.progress < 100);
    const source = active.length > 0 ? active : state.goals;
    return [...source].sort((a, b) => b.progress - a.progress).slice(0, 4);
  }, [state.goals]);

  // Upcoming events sorted chronologically
  const upcomingEvents = useMemo<CalendarEvent[]>(() => {
    return [...state.events]
      .filter((ev) => ev.date >= todayISO)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
      .slice(0, 5);
  }, [state.events, todayISO]);

  // Upcoming or ongoing trips sorted by start date
  const upcomingTrips = useMemo(() => {
    const sorted = sortTripsByStartDate(state.trips);
    return sorted
      .filter((trip) => {
        const ds = getTripDateStatus(trip, todayISO);
        return ds.kind === 'upcoming' || ds.kind === 'ongoing' || ds.kind === 'no-dates';
      })
      .slice(0, 3);
  }, [state.trips, todayISO]);

  // Garden snapshot metrics
  const gardenLevel = useMemo(() => getLevelProgress(gardenProgress.xp), [gardenProgress.xp]);
  const gardenCounts = useMemo(() => {
    const planted = gardenProgress.gardenPlots.filter((p) => p.speciesId !== null).length;
    const bloomed = gardenProgress.gardenPlots.filter(
      (p) => p.speciesId !== null && getGrowthStageFromWater(p.waterCount) === 'bloom'
    ).length;
    return { planted, bloomed };
  }, [gardenProgress.gardenPlots]);

  // Top reminders preview for dashboard
  const dueRemindersPreview = useMemo(() => activeReminders.slice(0, 4), [activeReminders]);

  // Weekly overview chart data derived strictly from stored task completions and habit logs
  const weeklyData = useMemo(() => {
    const days = getCurrentWeekSunToSat(todayISO);
    return days.map((iso) => {
      const habitsDone = state.habits.filter((h) => h.completedDates.includes(iso)).length;
      const tasksDone = state.tasks.filter(
        (t) => t.completed && (t.completedAt ?? t.dueDate) === iso
      ).length;
      return {
        day: getDayShortLabel(iso),
        habits: habitsDone,
        tasks: tasksDone,
      };
    });
  }, [state.habits, state.tasks, todayISO]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTaskTitle.trim()) return;
    addTask({
      title: quickTaskTitle.trim(),
      category: 'Personal',
      priority: 'Medium',
      dueDate: todayISO,
      color: 'lavender',
    });
    setQuickTaskTitle('');
  };

  const isDark = state.theme === 'dark';

  const momentumNote =
    totalCheckItems === 0
      ? 'Add a task or habit to begin tracking today.'
      : completedCheckItems === totalCheckItems
        ? 'Every scheduled task and habit for today is complete.'
        : `${totalCheckItems - completedCheckItems} item${
            totalCheckItems - completedCheckItems === 1 ? '' : 's'
          } remaining today`;

  const isInitialCloudLoad =
    cloudStatus === 'loading' &&
    state.tasks.length === 0 &&
    state.habits.length === 0 &&
    state.events.length === 0 &&
    state.studySubjects.length === 0;

  if (isInitialCloudLoad) {
    return (
      <PageContainer size="wide">
        <section
          aria-label="Loading dashboard"
          className="planner-card overflow-hidden p-6 sm:p-8"
        >
          <div className="planner-skeleton h-3.5 w-48" />
          <div className="planner-skeleton mt-4 h-10 w-72 max-w-full" />
          <div className="planner-skeleton mt-3 h-4 w-96 max-w-full" />
          <div className="mt-6 flex gap-3">
            <div className="planner-skeleton h-9 w-28" />
            <div className="planner-skeleton h-9 w-32" />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="planner-card p-6 lg:col-span-5">
            <div className="planner-skeleton h-20 w-full" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
            <div className="planner-card p-5">
              <div className="planner-skeleton h-16 w-full" />
            </div>
            <div className="planner-card p-5">
              <div className="planner-skeleton h-16 w-full" />
            </div>
            <div className="planner-card p-5">
              <div className="planner-skeleton h-16 w-full" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="planner-card p-6 lg:col-span-7">
            <div className="planner-skeleton h-56 w-full" />
          </div>
          <div className="planner-card p-6 lg:col-span-5">
            <div className="planner-skeleton h-56 w-full" />
          </div>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer size="wide">
      {/* Editorial Hero Section */}
      <section className="planner-card dashboard-hero-surface overflow-hidden">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex min-w-0 flex-col justify-between p-6 sm:p-8 lg:col-span-7 lg:p-9">
            <div>
              <p className="font-mono text-[12px] tracking-wide text-[var(--text-muted)] tabular-nums">
                {fullDateLabel}
                <span className="mx-2 text-[var(--text-separator)]" aria-hidden="true">
                  ·
                </span>
                {liveClockLabel}
              </p>

              <h1 className="font-editorial mt-3 text-[34px] font-medium leading-[1.08] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[42px]">
                {greeting}, {state.userName || 'Maya'}
              </h1>

              <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-[var(--text-secondary)]">
                {state.dailyFocusText || 'Shape today with calm priorities and gentle momentum.'}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenNewTask}
                  className="planner-btn planner-btn-primary h-10 px-4 text-[13.5px]"
                >
                  <Plus className="h-4 w-4" />
                  Add task
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('daily-planner')}
                  className="planner-btn planner-btn-secondary h-10 px-4 text-[13.5px]"
                >
                  Daily Planner
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewEvent(todayISO)}
                  className="planner-btn planner-btn-tertiary h-10 px-3 text-[13.5px]"
                >
                  <CalendarDays className="h-4 w-4" />
                  Add event
                </button>
              </div>
            </div>

            <div className="mt-7 flex items-center justify-between gap-4 border-t border-[var(--divider)] pt-5">
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] italic leading-relaxed text-[var(--text-secondary)]">
                  &ldquo;{activeQuote.text}&rdquo;
                </p>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">{activeQuote.author}</p>
              </div>
              <button
                type="button"
                onClick={nextQuote}
                title="Show another quote"
                aria-label="Show another motivational quote"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.97]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="relative min-h-[210px] overflow-hidden bg-[var(--bg-subtle)] lg:col-span-5 lg:min-h-[300px]">
            {!heroImgError ? (
              <>
                <img
                  src={HERO_STILLLIFE_URL}
                  alt="Minimalist linen 2027 planner notebook with a lavender ceramic mug and fresh mint sprig"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="h-full w-full object-cover transition-transform duration-500 ease-out dark:brightness-[0.86] dark:contrast-[1.03]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none hidden lg:block absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[var(--bg-surface)]/80 to-transparent"
                />
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center p-8 text-center">
                <p className="font-editorial text-[24px] font-medium text-[var(--accent-brand-text)]">
                  MY 2027
                </p>
                <p className="mt-1 text-[13px] text-[var(--text-muted)]">Calm personal workspace</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Asymmetric Daily Overview: Dominant Momentum Anchor + Supporting Metrics */}
      <section aria-label="Daily overview" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="planner-card flex items-center gap-5 p-5 sm:p-6 lg:col-span-5">
          <div className="shrink-0">
            <ProgressRing
              percentage={dailyProgress}
              size={86}
              strokeWidth={8}
              accentColor="var(--accent-brand)"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium text-[var(--text-muted)]">Today&rsquo;s progress</p>
            <p className="mt-1 font-mono text-[24px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums">
              {completedCheckItems} / {totalCheckItems}
            </p>
            <p className="mt-2 text-[12.5px] leading-snug text-[var(--text-secondary)]">
              {momentumNote}
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => setPopoverOpen(true)}
                className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent-brand-text)] hover:underline whitespace-nowrap"
              >
                <Bell className="h-3.5 w-3.5" />
                {unreadCount} active reminder{unreadCount === 1 ? '' : 's'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:col-span-7">
          <button
            type="button"
            onClick={() => onNavigate('tasks')}
            className="planner-card planner-card-interactive flex flex-col justify-between p-5 text-left active:scale-[0.99]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">
                Tasks left
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--text-faint)]" aria-hidden="true" />
            </div>
            <div className="mt-3">
              <p className="font-mono text-[28px] font-semibold leading-none text-[var(--text-primary)] tabular-nums">
                {remainingTasksCount}
              </p>
              <p className="mt-1.5 text-[12px] text-[var(--text-muted)] tabular-nums">
                {completedTasksCount} of {todaysTasks.length} completed
              </p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="dashboard-bar-fill h-full rounded-full bg-[var(--semantic-info)]"
                  style={{ width: `${taskCompletionPct}%` }}
                />
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('habits')}
            className="planner-card planner-card-interactive flex flex-col justify-between p-5 text-left active:scale-[0.99]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">Habits</span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--text-faint)]" aria-hidden="true" />
            </div>
            <div className="mt-3">
              <p className="font-mono text-[28px] font-semibold leading-none text-[var(--text-primary)] tabular-nums">
                {completedHabitsToday}
                <span className="text-[16px] font-normal text-[var(--text-muted)]">
                  /{state.habits.length}
                </span>
              </p>
              <p className="mt-1.5 text-[12px] text-[var(--text-muted)] tabular-nums">
                {state.habits.length > 0 ? `${habitCompletionPct}% checked today` : 'No habits yet'}
              </p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="dashboard-bar-fill h-full rounded-full bg-[var(--semantic-success)]"
                  style={{ width: `${habitCompletionPct}%` }}
                />
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('study')}
            className="planner-card planner-card-interactive flex flex-col justify-between p-5 text-left active:scale-[0.99]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[var(--text-muted)]">Study</span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--text-faint)]" aria-hidden="true" />
            </div>
            <div className="mt-3">
              <p className="font-mono text-[28px] font-semibold leading-none text-[var(--text-primary)] tabular-nums">
                {totalStudyHours.toFixed(1)}h
              </p>
              <p className="mt-1.5 text-[12px] text-[var(--text-muted)] tabular-nums">
                {totalStudyTarget > 0
                  ? `${studyPct}% of ${totalStudyTarget}h target`
                  : 'Set a weekly target'}
              </p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="dashboard-bar-fill h-full rounded-full bg-[var(--semantic-danger)]"
                  style={{ width: `${studyPct}%` }}
                />
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Primary Workspace: Today's Tasks + Habit Check-in */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="flex flex-col lg:col-span-7">
          <CardHeader
            title="Today’s tasks"
            subtitle={
              todaysTasks.length > 0
                ? `${completedTasksCount} of ${todaysTasks.length} completed · Check off or add a priority`
                : 'Quick capture and daily priorities'
            }
            action={
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent-brand-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />

          <form onSubmit={handleQuickAdd} className="mb-4 flex gap-2">
            <input
              type="text"
              value={quickTaskTitle}
              onChange={(e) => setQuickTaskTitle(e.target.value)}
              placeholder="Add a quick task for today..."
              aria-label="Quick task title"
              className="planner-input min-w-0 flex-1"
            />
            <button
              type="submit"
              disabled={!quickTaskTitle.trim()}
              className="planner-btn planner-btn-secondary shrink-0 px-3.5"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>

          {todaysTasks.length === 0 ? (
            <EmptyState
              compact
              actionVariant="secondary"
              title="No tasks scheduled for today"
              description="Add a calm priority above or create a detailed task with a time and category."
              actionLabel="Create task"
              onAction={onOpenNewTask}
            />
          ) : (
            <ul className="divide-y divide-[var(--divider)]">
              {todaysTasks.map((task) => (
                <li
                  key={task.id}
                  className="group flex items-start gap-3 py-3.5 first:pt-1 last:pb-1 transition-colors duration-[var(--duration-fast)]"
                >
                  <button
                    type="button"
                    onClick={() => toggleTask(task.id)}
                    aria-label={
                      task.completed
                        ? `Mark "${task.title}" incomplete`
                        : `Complete "${task.title}"`
                    }
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-[var(--duration-fast)] ${
                      task.completed
                        ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-brand)]'
                    }`}
                  >
                    {task.completed && <Check className="h-3.5 w-3.5" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[14px] font-medium leading-snug ${
                        task.completed
                          ? 'text-[var(--text-faint)] line-through'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--text-muted)]">
                      <span>{task.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{task.priority} priority</span>
                      {task.dueTime && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatTime12h(task.dueTime)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:duration-[var(--duration-fast)] sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                    <button
                      type="button"
                      onClick={() => onEditTask(task)}
                      aria-label={`Edit ${task.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTask(task.id)}
                      aria-label={`Delete ${task.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col lg:col-span-5">
          <CardHeader
            title="Habit tracker"
            subtitle="Tap any ritual to check in for today"
            action={
              <button
                type="button"
                onClick={onOpenNewHabit}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--semantic-success-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add habit
              </button>
            }
          />

          {state.habits.length === 0 ? (
            <EmptyState
              compact
              actionVariant="secondary"
              title="No habits tracked yet"
              description="Start with one gentle daily ritual like stretching, reading, or hydration."
              actionLabel="Create habit"
              onAction={onOpenNewHabit}
            />
          ) : (
            <ul className="divide-y divide-[var(--divider)]">
              {state.habits.map((habit) => {
                const checked = habit.completedDates.includes(todayISO);
                const streak = calculateHabitStreak(habit.completedDates, todayISO);
                const style = PASTEL_STYLES[habit.color];
                return (
                  <li key={habit.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
                    <button
                      type="button"
                      onClick={() => toggleHabitDate(habit.id, todayISO)}
                      aria-label={checked ? `Uncheck ${habit.title}` : `Check off ${habit.title}`}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border transition-colors duration-[var(--duration-fast)] active:scale-[0.96] ${
                        checked
                          ? `${style.softBg} ${style.borderSoft} ${style.softText}`
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-transparent hover:border-[var(--accent-brand)]'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-[14px] font-medium ${
                          checked ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {habit.title}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                        {habit.category}
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">{streak}</span> day streak
                      </p>
                    </div>

                    <span className="shrink-0 text-[11.5px] font-medium text-[var(--text-muted)]">
                      {checked ? 'Done' : 'Open'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-auto border-t border-[var(--divider)] pt-3.5">
            <button
              type="button"
              onClick={() => onNavigate('habits')}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
            >
              Open weekly habit tracker
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </Card>
      </div>

      {/* Rhythm & Schedule: Weekly Overview + Upcoming Events */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Weekly overview"
            subtitle="Completed tasks and habits for this week (Sun–Sat)"
            action={
              <button
                type="button"
                onClick={() => onNavigate('statistics')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent-brand-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
              >
                Analytics Hub
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={weeklyData}
                margin={{ top: 10, right: 6, left: -24, bottom: 0 }}
                barGap={5}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={isDark ? '#2A2D3E' : '#ECE8DF'}
                />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isDark ? '#928CA8' : '#767085', fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isDark ? '#928CA8' : '#767085', fontSize: 12 }}
                />
                <Tooltip
                  cursor={{
                    fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(115,91,196,0.055)',
                  }}
                  contentStyle={{
                    borderRadius: 12,
                    border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                    backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                    color: isDark ? '#F2F0F7' : '#1E1B2E',
                    fontSize: 12.5,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                  }}
                />
                <Bar
                  dataKey="tasks"
                  name="Tasks completed"
                  fill="#8E78DB"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="habits"
                  name="Habits checked"
                  fill="#5BB693"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-5 text-[12px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#8E78DB]" aria-hidden="true" />
              Tasks completed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#5BB693]" aria-hidden="true" />
              Habits checked
            </span>
          </div>
        </Card>

        <Card className="flex flex-col lg:col-span-5">
          <CardHeader
            title="Upcoming events"
            subtitle="From your 2027 calendar"
            action={
              <button
                type="button"
                onClick={() => onOpenNewEvent(todayISO)}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--semantic-info-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            }
          />

          {upcomingEvents.length === 0 ? (
            <EmptyState
              compact
              actionVariant="secondary"
              title="Clear schedule ahead"
              description="Add your next 2027 appointment, milestone, or focused time block."
              actionLabel="Add event"
              onAction={() => onOpenNewEvent(todayISO)}
            />
          ) : (
            <ul className="divide-y divide-[var(--divider)]">
              {upcomingEvents.map((ev) => {
                const style = PASTEL_STYLES[ev.color];
                const [monthPart, dayPart] = formatReadableDate(ev.date, false).split(' ');
                return (
                  <li key={ev.id} className="flex items-start gap-3.5 py-3 first:pt-1 last:pb-1">
                    <div
                      className={`mt-0.5 flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-[var(--radius-md)] ${style.softBg} ${style.softText}`}
                    >
                      <span className="font-mono text-[10px] font-medium leading-none uppercase">
                        {monthPart}
                      </span>
                      <span className="mt-1 font-mono text-[14px] font-semibold leading-none tabular-nums">
                        {dayPart}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                        {ev.title}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-[var(--text-muted)]">
                        <span className="font-mono tabular-nums">{formatTime12h(ev.startTime)}</span>
                        <span className="mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        {ev.location || ev.category}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-auto border-t border-[var(--divider)] pt-3.5">
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--text-primary)]"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Open 2027 calendar
            </button>
          </div>
        </Card>
      </div>

      {/* Deep Progress: Study Focus + Goals */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Study progress"
            subtitle={
              totalStudyTarget > 0
                ? `${totalStudyHours.toFixed(1)} of ${totalStudyTarget}h weekly focus target`
                : 'Weekly focus hours by subject'
            }
            action={
              <button
                type="button"
                onClick={() => onNavigate('study')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--semantic-danger-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
              >
                Manage
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          {state.studySubjects.length === 0 ? (
            <EmptyState
              compact
              actionVariant="secondary"
              title="No study subjects yet"
              description="Add subjects in Study Planner to track weekly focus hours."
              actionLabel="Open Study Planner"
              onAction={() => onNavigate('study')}
            />
          ) : (
            <div className="space-y-4">
              {state.studySubjects.map((s) => {
                const pct =
                  s.targetHours > 0
                    ? Math.min(100, Math.round((s.hours / s.targetHours) * 100))
                    : 0;
                const style = PASTEL_STYLES[s.color];
                return (
                  <div key={s.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                        {s.subject}
                      </span>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                          {s.hours.toFixed(1)} / {s.targetHours}h
                        </span>
                        <button
                          type="button"
                          onClick={() => updateStudyHours(s.id, 0.5)}
                          title={`Log 30 minutes for ${s.subject}`}
                          aria-label={`Add 30 minutes to ${s.subject}`}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96]"
                        >
                          +0.5h
                        </button>
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="dashboard-bar-fill h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: style.barHex }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Goal progress"
            subtitle={
              goalAnalytics.totalGoals > 0
                ? `${Math.round(goalAnalytics.averageProgress)}% average · ${goalAnalytics.completedGoals} of ${goalAnalytics.totalGoals} completed`
                : 'Long-term milestones for 2027'
            }
            action={
              <button
                type="button"
                onClick={() => onNavigate('goals')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent-brand-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
              >
                Open Goals
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          {previewGoals.length === 0 ? (
            <EmptyState
              compact
              actionVariant="secondary"
              title="No goals set yet"
              description="Define meaningful 2027 milestones and track steady progress here."
              actionLabel="Create goal"
              onAction={() => onNavigate('goals')}
            />
          ) : (
            <div className="space-y-4">
              {previewGoals.map((goal) => {
                const style = PASTEL_STYLES[goal.color];
                const pct = Math.min(100, Math.max(0, Math.round(goal.progress)));
                return (
                  <div key={goal.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Target
                          className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]"
                          aria-hidden="true"
                        />
                        <span className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                          {goal.title}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="dashboard-bar-fill h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: style.barHex }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Reminders & Garden Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader
            title="Reminders due today"
            subtitle={
              !notificationSettings.enabled
                ? 'Reminders are currently paused'
                : isQuietHoursActive
                  ? 'Quiet hours active — alerts paused'
                  : unreadCount > 0
                    ? `${unreadCount} active reminder${unreadCount === 1 ? '' : 's'}`
                    : 'All caught up for now'
            }
            action={
              <button
                type="button"
                onClick={() => setPopoverOpen(true)}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--accent-brand-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
              >
                <Bell className="h-3.5 w-3.5" />
                Open center
              </button>
            }
          />

          {!notificationSettings.enabled ? (
            <EmptyState
              compact
              actionVariant="secondary"
              title="Reminders are paused"
              description="Re-enable notifications anytime in Settings to keep gentle nudges active."
              actionLabel="Reminder settings"
              onAction={() => onNavigate('settings')}
            />
          ) : dueRemindersPreview.length === 0 ? (
            <EmptyState
              compact
              actionVariant="secondary"
              title="No active reminders right now"
              description="Upcoming tasks, habits, events, and goal deadlines will appear here when due."
              actionLabel="Notification Center"
              onAction={() => setPopoverOpen(true)}
            />
          ) : (
            <ul className="divide-y divide-[var(--divider)]">
              {dueRemindersPreview.map((r) => (
                <li
                  key={r.key}
                  className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                      {r.title}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-[var(--text-muted)]">
                      <span className="capitalize">{r.sourceType}</span>
                      {r.scheduledTime && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {formatTime12h(r.scheduledTime)}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          r.urgency === 'overdue'
                            ? 'font-medium text-[var(--semantic-danger-text)]'
                            : r.urgency === 'due_now'
                              ? 'font-medium text-[var(--semantic-success-text)]'
                              : ''
                        }
                      >
                        {r.urgency === 'overdue'
                          ? 'Overdue'
                          : r.urgency === 'due_now'
                            ? 'Due now'
                            : 'Upcoming'}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {r.sourceType === 'task' && (
                      <button
                        type="button"
                        onClick={() => markTaskDone(r.sourceId, r.key)}
                        aria-label={`Mark "${r.title}" done`}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--semantic-success-soft)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--semantic-success-text)] transition-opacity duration-[var(--duration-fast)] hover:opacity-85 whitespace-nowrap"
                      >
                        <Check className="h-3 w-3" />
                        Done
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => snooze(r.key, 15)}
                      aria-label={`Snooze "${r.title}" for 15 minutes`}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                    >
                      15m
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader
            title="Garden snapshot"
            subtitle={`Level ${gardenLevel.level} · ${gardenLevel.title}`}
            action={
              <button
                type="button"
                onClick={() => onNavigate('garden')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--semantic-success-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
              >
                Open Garden
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />

          <div className="space-y-5">
            <div>
              <div className="flex items-end justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)]">
                    <Sprout className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-mono text-[22px] font-semibold leading-none text-[var(--text-primary)] tabular-nums">
                      {gardenProgress.xp} XP
                    </p>
                    <p className="mt-1 text-[12px] text-[var(--text-muted)] tabular-nums">
                      {gardenLevel.xpIntoLevel} / {gardenLevel.xpNeededForNext} XP to Level{' '}
                      {gardenLevel.level + 1}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[13px] font-semibold text-[var(--semantic-success-text)] tabular-nums">
                  {gardenLevel.progressPercent}%
                </span>
              </div>

              <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="dashboard-bar-fill h-full rounded-full bg-[var(--semantic-success)]"
                  style={{ width: `${gardenLevel.progressPercent}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 divide-x divide-[var(--divider)] border-y border-[var(--divider)] py-3.5">
              <div className="pr-3">
                <p className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                  <Droplets className="h-3.5 w-3.5 text-[var(--semantic-info)]" aria-hidden="true" />
                  Dew drops
                </p>
                <p className="mt-1 font-mono text-[18px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {gardenProgress.dewDrops}
                </p>
              </div>
              <div className="px-3">
                <p className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                  <Flame className="h-3.5 w-3.5 text-[var(--semantic-warning)]" aria-hidden="true" />
                  Streak
                </p>
                <p className="mt-1 font-mono text-[18px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {gardenProgress.streakDays}d
                </p>
              </div>
              <div className="pl-3">
                <p className="text-[12px] text-[var(--text-muted)]">Badges</p>
                <p className="mt-1 font-mono text-[18px] font-semibold text-[var(--text-primary)] tabular-nums">
                  {gardenProgress.unlockedBadges.length}/{BADGE_DEFINITIONS.length}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--text-secondary)]">
              <span>
                <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                  {gardenCounts.planted}
                </span>{' '}
                planted
                <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                  {gardenCounts.bloomed}
                </span>{' '}
                in bloom
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                Plants rest gently — never deleted
              </span>
            </div>
          </div>
        </Card>
      </div>

      {/* Upcoming Trips */}
      <Card>
        <CardHeader
          title="Upcoming trips"
          subtitle="Next destinations from your Travel Planner"
          action={
            <button
              type="button"
              onClick={() => onNavigate('travel')}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--semantic-info-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
            >
              Open Travel Planner
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          }
        />

        {upcomingTrips.length === 0 ? (
          <EmptyState
            compact
            actionVariant="secondary"
            title="No upcoming trips planned"
            description="Plan your next getaway with dates, itineraries, checklists, and INR expenses."
            actionLabel="Open Travel Planner"
            onAction={() => onNavigate('travel')}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {upcomingTrips.map((trip) => {
              const st = PASTEL_STYLES[trip.color];
              const ds = getTripDateStatus(trip, todayISO);
              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => (onOpenTrip ? onOpenTrip(trip.id) : onNavigate('travel'))}
                  className="group flex flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-left transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]/60 active:scale-[0.99]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] ${st.softBg} ${st.softText}`}
                        >
                          <Plane className="h-4 w-4" />
                        </span>
                        <p className="break-words text-[14.5px] font-semibold text-[var(--text-primary)]">
                          {trip.destination}
                        </p>
                      </div>
                      <ArrowRight
                        className="mt-1.5 h-3.5 w-3.5 shrink-0 text-[var(--text-faint)] transition-transform duration-[var(--duration-fast)] group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="mt-2.5 text-[12.5px] text-[var(--text-muted)]">
                      {formatTripDatesLabel(trip.startDate, trip.endDate)}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider)] pt-3">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      {trip.status}
                      <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          ds.kind === 'ongoing'
                            ? 'font-medium text-[var(--semantic-success-text)]'
                            : ds.kind === 'upcoming'
                              ? 'font-medium text-[var(--semantic-info-text)]'
                              : 'font-medium text-[var(--semantic-warning-text)]'
                        }
                      >
                        {ds.label}
                      </span>
                    </span>
                    <span className="font-mono text-[12.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {formatINR(trip.budget)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </PageContainer>
  );
}
