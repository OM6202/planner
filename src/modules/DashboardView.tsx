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
import {
  calculateHabitStreak,
  formatReadableDate,
  formatTime12h,
  getDayShortLabel,
  getGreetingByHour,
  getLastNDays,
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
  const completedHabitsToday = state.habits.filter((h) => h.completedDates.includes(todayISO)).length;
  const totalCheckItems = todaysTasks.length + state.habits.length;
  const completedCheckItems = completedTasksCount + completedHabitsToday;
  const dailyProgress = totalCheckItems > 0 ? Math.round((completedCheckItems / totalCheckItems) * 100) : 0;

  // Study totals
  const totalStudyHours = state.studySubjects.reduce((acc, s) => acc + s.hours, 0);
  const totalStudyTarget = state.studySubjects.reduce((acc, s) => acc + s.targetHours, 0);
  const studyPct = totalStudyTarget > 0 ? Math.min(100, Math.round((totalStudyHours / totalStudyTarget) * 100)) : 0;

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

  // Phase 3 Garden Snapshot metrics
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

  // Weekly Overview chart data derived strictly from stored task completions and habit logs
  const weeklyData = useMemo(() => {
    const days = getLastNDays(7, todayISO);
    return days.map((iso) => {
      const habitsDone = state.habits.filter((h) => h.completedDates.includes(iso)).length;
      const tasksDone = state.tasks.filter((t) => t.completed && (t.completedAt ?? t.dueDate) === iso).length;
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

  return (
    <div className="view-enter mx-auto max-w-[1260px] space-y-6">
      {/* Hero Greeting + Still Life Split */}
      <section className="planner-card overflow-hidden">
        <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
            <div>
              <p className="font-mono text-[12.5px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                {fullDateLabel} <span className="mx-1.5" aria-hidden="true">·</span> {liveClockLabel}
              </p>
              <h1 className="mt-2 font-display text-[28px] font-bold leading-tight tracking-tight text-[#1E1B2E] sm:text-[34px] dark:text-[#F2F0F7]">
                {greeting}, {state.userName || 'Maya'}
              </h1>
              <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-[#5B556B] dark:text-[#B8B3C8]">
                {state.dailyFocusText || 'Shape today with calm priorities and gentle momentum.'}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E6E2D8] pt-5 dark:border-[#2C2F40]">
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] italic leading-relaxed text-[#5B556B] dark:text-[#B8B3C8]">
                  &ldquo;{activeQuote.text}&rdquo;
                </p>
                <p className="mt-1 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                  {activeQuote.author}
                </p>
              </div>
              <button
                type="button"
                onClick={nextQuote}
                title="Show another quote"
                aria-label="Show another motivational quote"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] text-[#5B556B] transition-colors hover:bg-[#EFEBF9] hover:text-[#5A42A8] dark:border-[#2C2F40] dark:bg-[#242736] dark:text-[#B8B3C8] dark:hover:bg-[#2A2542] dark:hover:text-[#CFC3FA]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="relative min-h-[200px] bg-gradient-to-br from-[#EFEBF9] via-[#FAF9F6] to-[#E3F4EC] dark:from-[#242136] dark:via-[#1C1E2A] dark:to-[#1C332B] lg:col-span-5">
            {!heroImgError ? (
              <img
                src={HERO_STILLLIFE_URL}
                alt="Minimalist linen 2027 planner notebook with a lavender ceramic mug and fresh mint sprig"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center p-8 text-center">
                <p className="font-display text-[20px] font-semibold text-[#5A42A8] dark:text-[#CFC3FA]">
                  2027 Calm Workspace
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="planner-card flex items-center gap-4 p-5">
          <ProgressRing percentage={dailyProgress} size={74} strokeWidth={8} accentColor="#735BC4" />
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Daily progress</p>
            <p className="mt-0.5 font-mono text-[18px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {completedCheckItems} / {totalCheckItems}
            </p>
            <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Tasks &amp; habits done</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="planner-card flex flex-col justify-between p-5 text-left transition-colors hover:border-[#CBC4F0] dark:hover:border-[#4B407A]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Today&rsquo;s tasks</span>
            <span className="h-2.5 w-2.5 rounded-full bg-[#4A8AC2]" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p className="font-mono text-[26px] font-semibold leading-none text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {completedTasksCount} / {todaysTasks.length}
            </p>
            <p className="mt-1.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
              {todaysTasks.length - completedTasksCount} remaining today
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('habits')}
          className="planner-card flex flex-col justify-between p-5 text-left transition-colors hover:border-[#B6E2CF] dark:hover:border-[#2F5D4D]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Habits checked</span>
            <span className="h-2.5 w-2.5 rounded-full bg-[#3E9B78]" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p className="font-mono text-[26px] font-semibold leading-none text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {completedHabitsToday} / {state.habits.length}
            </p>
            <p className="mt-1.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
              {state.habits.length > 0
                ? `${Math.round((completedHabitsToday / state.habits.length) * 100)}% completed today`
                : 'Add your first habit'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('study')}
          className="planner-card flex flex-col justify-between p-5 text-left transition-colors hover:border-[#ECC3D4] dark:hover:border-[#5D384D]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Study progress</span>
            <span className="h-2.5 w-2.5 rounded-full bg-[#C95F86]" aria-hidden="true" />
          </div>
          <div className="mt-3">
            <p className="font-mono text-[26px] font-semibold leading-none text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {totalStudyHours.toFixed(1)}h
            </p>
            <p className="mt-1.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
              {studyPct}% of {totalStudyTarget}h weekly target
            </p>
          </div>
        </button>
      </div>

      {/* Main Workspace Grid: Today's Tasks + Habit Tracker */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Today's Tasks */}
        <Card className="lg:col-span-7">
          <CardHeader
            title="Today’s tasks"
            subtitle="Check off items as you go or add a quick priority"
            action={
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#735BC4] transition-colors hover:text-[#5842A6] whitespace-nowrap dark:text-[#B9A7F8]"
              >
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />

          {/* Quick Inline Add Form */}
          <form onSubmit={handleQuickAdd} className="mb-4 flex gap-2">
            <input
              type="text"
              value={quickTaskTitle}
              onChange={(e) => setQuickTaskTitle(e.target.value)}
              placeholder="Add a quick task for today..."
              className="min-w-0 flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[13.5px] text-[#1E1B2E] placeholder:text-[#9690A4] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:placeholder:text-[#666279]"
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#EFEBF9] px-3.5 py-2.5 text-[13px] font-medium text-[#4C3696] transition-colors hover:bg-[#E2DAF6] dark:bg-[#2A2542] dark:text-[#DCD3FC] dark:hover:bg-[#352F54]"
            >
              <Plus className="h-4 w-4" />
              Add
            </button>
          </form>

          {todaysTasks.length === 0 ? (
            <EmptyState
              title="No tasks scheduled for today"
              description="Add a calm priority above or create a detailed task with a time and category."
              actionLabel="Create task"
              onAction={onOpenNewTask}
            />
          ) : (
            <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
              {todaysTasks.map((task) => {
                const style = PASTEL_STYLES[task.color];
                return (
                  <li key={task.id} className="group flex items-start gap-3 py-3.5 first:pt-1 last:pb-1">
                    <button
                      type="button"
                      onClick={() => toggleTask(task.id)}
                      aria-label={task.completed ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        task.completed
                          ? 'border-[#3E9B78] bg-[#3E9B78] text-white'
                          : 'border-[#CBC5B8] hover:border-[#735BC4] dark:border-[#42465C] dark:hover:border-[#B9A7F8]'
                      }`}
                    >
                      {task.completed && <Check className="h-3.5 w-3.5" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[14px] font-medium leading-snug ${
                          task.completed
                            ? 'text-[#8E889D] line-through dark:text-[#6D6980]'
                            : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                        }`}
                      >
                        {task.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
                          {task.category}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{task.priority} priority</span>
                        {task.dueTime && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatTime12h(task.dueTime)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        aria-label={`Edit ${task.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTask(task.id)}
                        aria-label={`Delete ${task.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:text-[#8E89A3] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Habit Tracker */}
        <Card className="lg:col-span-5">
          <CardHeader
            title="Habit tracker"
            subtitle="Tap to check in for today"
            action={
              <button
                type="button"
                onClick={onOpenNewHabit}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#2F8D6A] transition-colors hover:text-[#236E52] whitespace-nowrap dark:text-[#9BE0C4]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add habit
              </button>
            }
          />

          {state.habits.length === 0 ? (
            <EmptyState
              title="No habits tracked yet"
              description="Start with one gentle daily ritual like stretching, reading, or hydration."
              actionLabel="Create habit"
              onAction={onOpenNewHabit}
            />
          ) : (
            <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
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
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                        checked
                          ? `${style.softBg} ${style.borderSoft} ${style.softText}`
                          : 'border-[#E6E2D8] bg-[#FAF9F6] text-transparent hover:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B]'
                      }`}
                    >
                      <Check className="h-4 w-4" />
                    </button>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {habit.title}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        {habit.category} <span className="mx-1" aria-hidden="true">·</span>{' '}
                        <span className="font-mono tabular-nums">{streak}</span> day streak
                      </p>
                    </div>

                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${checked ? style.dot : 'bg-[#DDD8CC] dark:bg-[#323548]'}`}
                      title={checked ? 'Completed today' : 'Pending today'}
                    />
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-4 border-t border-[#EFECE4] pt-3 dark:border-[#262939]">
            <button
              type="button"
              onClick={() => onNavigate('habits')}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-[#5B556B] transition-colors hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]"
            >
              Open 7-day habit grid
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </Card>
      </div>

      {/* Weekly Overview Chart + Upcoming Events + Study Progress */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Weekly Overview Chart */}
        <Card className="lg:col-span-5">
          <CardHeader
            title="Weekly overview"
            subtitle="Completed tasks & habits over the last 7 days"
            action={
              <button
                type="button"
                onClick={() => onNavigate('statistics')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#735BC4] hover:text-[#5842A6] whitespace-nowrap dark:text-[#B9A7F8]"
              >
                Statistics
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyData} margin={{ top: 8, right: 6, left: -24, bottom: 0 }} barGap={4}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={isDark ? '#2A2D3E' : '#ECE8DF'}
                />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 12 }}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(115,91,196,0.06)' }}
                  contentStyle={{
                    borderRadius: 12,
                    border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                    backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                    color: isDark ? '#F2F0F7' : '#1E1B2E',
                    fontSize: 12.5,
                  }}
                />
                <Bar dataKey="tasks" name="Tasks" fill="#8E78DB" radius={[6, 6, 0, 0]} maxBarSize={18} />
                <Bar dataKey="habits" name="Habits" fill="#5BB693" radius={[6, 6, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex items-center gap-5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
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

        {/* Upcoming Events */}
        <Card className="lg:col-span-4">
          <CardHeader
            title="Upcoming events"
            subtitle="From your 2027 calendar"
            action={
              <button
                type="button"
                onClick={() => onOpenNewEvent('2027-01-01')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#3F7FB8] hover:text-[#2D679B] whitespace-nowrap dark:text-[#A9D1F5]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            }
          />

          {upcomingEvents.length === 0 ? (
            <EmptyState
              title="Clear schedule ahead"
              description="Add your next 2027 appointment, trip, or milestone."
              actionLabel="Add event"
              onAction={() => onOpenNewEvent('2027-01-01')}
            />
          ) : (
            <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
              {upcomingEvents.map((ev) => {
                const style = PASTEL_STYLES[ev.color];
                return (
                  <li key={ev.id} className="flex items-start gap-3 py-3 first:pt-1 last:pb-1">
                    <div
                      className={`mt-0.5 flex h-10 w-11 shrink-0 flex-col items-center justify-center rounded-xl ${style.softBg} ${style.softText}`}
                    >
                      <span className="font-mono text-[10px] font-medium uppercase leading-none">
                        {formatReadableDate(ev.date, false).split(' ')[0]}
                      </span>
                      <span className="mt-0.5 font-mono text-[14px] font-semibold leading-none tabular-nums">
                        {formatReadableDate(ev.date, false).split(' ')[1]}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {ev.title}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        <span className="font-mono tabular-nums">{formatTime12h(ev.startTime)}</span>
                        {ev.location ? ` · ${ev.location}` : ` · ${ev.category}`}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-4 border-t border-[#EFECE4] pt-3 dark:border-[#262939]">
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Open 2027 calendar
            </button>
          </div>
        </Card>

        {/* Study Progress */}
        <Card className="lg:col-span-3">
          <CardHeader
            title="Study progress"
            subtitle="Weekly focus hours"
            action={
              <button
                type="button"
                onClick={() => onNavigate('study')}
                className="text-[13px] font-medium text-[#C0567E] hover:text-[#A13E65] whitespace-nowrap dark:text-[#F4B8CE]"
              >
                Manage
              </button>
            }
          />
          <div className="space-y-4">
            {state.studySubjects.map((s) => {
              const pct =
                s.targetHours > 0 ? Math.min(100, Math.round((s.hours / s.targetHours) * 100)) : 0;
              const style = PASTEL_STYLES[s.color];
              return (
                <div key={s.id}>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {s.subject}
                    </span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono text-[12px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                        {s.hours.toFixed(1)}/{s.targetHours}h
                      </span>
                      <button
                        type="button"
                        onClick={() => updateStudyHours(s.id, 0.5)}
                        title={`Log 30 minutes for ${s.subject}`}
                        aria-label={`Add 30 minutes to ${s.subject}`}
                        className="rounded-md bg-[#F2F0EA] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#5B556B] transition-colors hover:bg-[#E6E2D8] dark:bg-[#242736] dark:text-[#B8B3C8] dark:hover:bg-[#32364A]"
                      >
                        +0.5
                      </button>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: style.barHex }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Garden Snapshot + Reminders Due Today */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Garden Snapshot */}
        <Card className="lg:col-span-6">
          <CardHeader
            title="Garden snapshot"
            subtitle={`Level ${gardenLevel.level} · ${gardenLevel.title}`}
            action={
              <button
                type="button"
                onClick={() => onNavigate('garden')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#2F8D6A] transition-colors hover:text-[#236E52] whitespace-nowrap dark:text-[#9BE0C4]"
              >
                Open Garden
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />

          <div className="space-y-4">
            <div className="rounded-xl border border-[#C6E8D9] bg-[#E3F4EC]/60 p-4 dark:border-[#2B4E42] dark:bg-[#1C332B]/55">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/85 text-[#2F8D6A] dark:bg-[#13141B]/70 dark:text-[#9BE0C4]">
                    <Sprout className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <p className="font-mono text-[18px] font-semibold leading-none text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                      {gardenProgress.xp} XP
                    </p>
                    <p className="mt-1 text-[12px] text-[#3B6D59] dark:text-[#A8DFCA]">
                      {gardenLevel.xpIntoLevel} / {gardenLevel.xpNeededForNext} XP to Level{' '}
                      {gardenLevel.level + 1}
                    </p>
                  </div>
                </div>
                <span className="rounded-lg bg-white/80 px-2.5 py-1 font-mono text-[11.5px] font-medium text-[#236E52] tabular-nums dark:bg-[#13141B]/70 dark:text-[#9BE0C4]">
                  {gardenLevel.progressPercent}%
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/80 dark:bg-[#13141B]/60">
                <div
                  className="h-full rounded-full bg-[#3E9B78] transition-all duration-300 dark:bg-[#6CC9A3]"
                  style={{ width: `${gardenLevel.progressPercent}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
              <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
                <p className="flex items-center gap-1 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                  <Droplets className="h-3.5 w-3.5 text-[#4A8AC2] dark:text-[#A9D1F5]" />
                  Dew drops
                </p>
                <p className="mt-1 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                  {gardenProgress.dewDrops}
                </p>
              </div>

              <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
                <p className="flex items-center gap-1 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                  <Flame className="h-3.5 w-3.5 text-[#C48E2B] dark:text-[#EED096]" />
                  Streak
                </p>
                <p className="mt-1 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                  {gardenProgress.streakDays}d
                </p>
              </div>

              <div className="col-span-2 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 sm:col-span-1 dark:border-[#262939] dark:bg-[#13141B]">
                <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">Badges</p>
                <p className="mt-1 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                  {gardenProgress.unlockedBadges.length}/{BADGE_DEFINITIONS.length}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#5B556B] dark:text-[#B8B3C8]">
              <span>
                <span className="font-mono font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {gardenCounts.planted}
                </span>{' '}
                planted ·{' '}
                <span className="font-mono font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {gardenCounts.bloomed}
                </span>{' '}
                in bloom
              </span>
              <span className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                Plants rest gently — never deleted
              </span>
            </div>
          </div>
        </Card>

        {/* Reminders Due Today */}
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
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#735BC4] transition-colors hover:text-[#5842A6] whitespace-nowrap dark:text-[#B9A7F8]"
              >
                <Bell className="h-3.5 w-3.5" />
                Open center
              </button>
            }
          />

          {!notificationSettings.enabled ? (
            <EmptyState
              title="Reminders are paused"
              description="Re-enable notifications anytime in Settings to keep gentle nudges active."
              actionLabel="Reminder settings"
              onAction={() => onNavigate('settings')}
            />
          ) : dueRemindersPreview.length === 0 ? (
            <EmptyState
              title="No active reminders right now"
              description="Upcoming tasks, habits, events, and goal deadlines will appear here when due."
              actionLabel="Open Notification Center"
              onAction={() => setPopoverOpen(true)}
            />
          ) : (
            <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
              {dueRemindersPreview.map((r) => {
                const st = PASTEL_STYLES[r.color];
                return (
                  <li key={r.key} className="flex items-start gap-3 py-2.5 first:pt-0.5 last:pb-0.5">
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${st.dot}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {r.title}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                        <span className="capitalize">{r.sourceType}</span>
                        {r.scheduledTime && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                              <Clock className="h-3 w-3" />
                              {formatTime12h(r.scheduledTime)}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            r.urgency === 'overdue'
                              ? 'font-medium text-[#A13E65] dark:text-[#F4B8CE]'
                              : r.urgency === 'due_now'
                                ? 'font-medium text-[#236E52] dark:text-[#9BE0C4]'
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
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E3F4EC] px-2 py-1 text-[11px] font-medium text-[#236E52] transition-colors hover:bg-[#D0ECDF] whitespace-nowrap dark:bg-[#1C332B] dark:text-[#9BE0C4] dark:hover:bg-[#244238]"
                        >
                          <Check className="h-3 w-3" />
                          Done
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => snooze(r.key, 15)}
                        aria-label={`Snooze "${r.title}" for 15 minutes`}
                        className="rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] px-2 py-1 font-mono text-[11px] font-medium text-[#5B556B] transition-colors hover:bg-[#EFECE4] whitespace-nowrap dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
                      >
                        15m
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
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
              className="inline-flex items-center gap-1 text-[13px] font-medium text-[#3F7FB8] transition-colors hover:text-[#2D679B] whitespace-nowrap dark:text-[#A9D1F5]"
            >
              Open Travel Planner
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          }
        />

        {upcomingTrips.length === 0 ? (
          <EmptyState
            title="No upcoming trips planned"
            description="Plan your next getaway with dates, itineraries, checklists, and INR expenses."
            actionLabel="Open Travel Planner"
            onAction={() => onNavigate('travel')}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {upcomingTrips.map((trip) => {
              const st = PASTEL_STYLES[trip.color];
              const ds = getTripDateStatus(trip, todayISO);
              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => (onOpenTrip ? onOpenTrip(trip.id) : onNavigate('travel'))}
                  className="flex flex-col justify-between rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-4 text-left transition-colors hover:border-[#CBC4F0] dark:border-[#262939] dark:bg-[#13141B] dark:hover:border-[#4B407A]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${st.softBg} ${st.softText}`}
                        >
                          <Plane className="h-3.5 w-3.5" />
                        </span>
                        <p className="break-words text-[14.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                          {trip.destination}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${st.softBg} ${st.softText}`}
                      >
                        {trip.status}
                      </span>
                    </div>
                    <p className="mt-2 text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">
                      {formatTripDatesLabel(trip.startDate, trip.endDate)}
                    </p>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] pt-2.5 dark:border-[#262939]">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                        ds.kind === 'ongoing'
                          ? 'bg-[#E3F4EC] text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]'
                          : ds.kind === 'upcoming'
                            ? 'bg-[#E5F1FA] text-[#2D679B] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]'
                            : 'bg-[#F7F0DF] text-[#7F5C1E] dark:bg-[#332B1F] dark:text-[#EED096]'
                      }`}
                    >
                      {ds.label}
                    </span>
                    <span className="font-mono text-[12.5px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {formatINR(trip.budget)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
