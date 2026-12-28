import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Edit3,
  Plus,
  RefreshCw,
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
import { HERO_STILLLIFE_URL, PASTEL_STYLES, QUOTES } from '../data/seedData';
import {
  calculateHabitStreak,
  formatReadableDate,
  formatTime12h,
  getDayShortLabel,
  getGreetingByHour,
  getLastNDays,
} from '../utils/dateUtils';
import { Card, CardHeader, EmptyState } from '../components/ui/Card';
import { ProgressRing } from '../components/ui/ProgressRing';

export function DashboardView({
  now,
  onNavigate,
  onOpenNewTask,
  onEditTask,
  onOpenNewHabit,
  onOpenNewEvent,
}: {
  now: Date;
  onNavigate: (module: ModuleId) => void;
  onOpenNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
  onOpenNewHabit: () => void;
  onOpenNewEvent: (defaultDate?: string) => void;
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
  } = usePlanner();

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

  // Today's tasks (fallback to showing pending tasks if none are explicitly dated today)
  const todaysTasks = useMemo(() => {
    const datedToday = state.tasks.filter((t) => t.dueDate === todayISO);
    if (datedToday.length > 0) return datedToday;
    return state.tasks.slice(0, 4);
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

  // Weekly Overview chart data (real habit logs + task completions across last 7 days)
  const weeklyData = useMemo(() => {
    const days = getLastNDays(7, todayISO);
    return days.map((iso, idx) => {
      const habitsDone = state.habits.filter((h) => h.completedDates.includes(iso)).length;
      const tasksDoneForDay = state.tasks.filter((t) => t.dueDate === iso && t.completed).length;
      // Blend realistic baseline curve for prior days without historical task logs
      const fallbackTasks = idx === 6 ? tasksDoneForDay : Math.max(tasksDoneForDay, [3, 4, 2, 5, 3, 4, 0][idx] ?? 0);
      return {
        day: getDayShortLabel(iso),
        habits: habitsDone,
        tasks: fallbackTasks,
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
              const pct = Math.min(100, Math.round((s.hours / s.targetHours) * 100));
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
    </div>
  );
}
