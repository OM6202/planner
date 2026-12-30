import { Check, Edit3, Plus, Trash2 } from 'lucide-react';
import type { HabitItem } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  calculateHabitStreak,
  formatReadableDate,
  formatTime12h,
  getCurrentWeekSunToSat,
  getDayNumber,
  getDayShortLabel,
} from '../utils/dateUtils';
import { Card, EmptyState } from '../components/ui/Card';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';

export function HabitTrackerView({
  onOpenNewHabit,
  onEditHabit,
}: {
  onOpenNewHabit: () => void;
  onEditHabit: (habit: HabitItem) => void;
}) {
  const { state, todayISO, toggleHabitDate, deleteHabit } = usePlanner();
  const weekDays = getCurrentWeekSunToSat(todayISO);

  const completedToday = state.habits.filter((h) => h.completedDates.includes(todayISO)).length;
  const totalCheckinsThisWeek = state.habits.reduce(
    (sum, h) => sum + weekDays.filter((iso) => h.completedDates.includes(iso)).length,
    0
  );
  const totalWeeklyTargets = state.habits.reduce((sum, h) => sum + h.targetDaysPerWeek, 0);
  const weeklyRate =
    totalWeeklyTargets > 0
      ? Math.min(100, Math.round((totalCheckinsThisWeek / totalWeeklyTargets) * 100))
      : 0;

  const rangeLabel = `${formatReadableDate(weekDays[0], false)} – ${formatReadableDate(
    weekDays[weekDays.length - 1],
    false
  )}`;

  return (
    <PageContainer size="default">
      <WorkspaceHeader
        editorial
        eyebrow={`${rangeLabel} · Sun–Sat`}
        title="Habit Tracker"
        description="Track your daily habits from Sunday through Saturday."
        action={
          <button
            type="button"
            onClick={onOpenNewHabit}
            className="planner-btn planner-btn-primary whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New habit
          </button>
        }
      />

      {/* Simplified weekly summary strip */}
      <section
        aria-label="Weekly habit summary"
        className="planner-card grid grid-cols-3 divide-x divide-[var(--divider)] overflow-hidden p-0"
      >
        <div className="px-4 py-4 sm:px-6 sm:py-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">Today</p>
          <p className="mt-1 font-mono text-[22px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[26px]">
            {completedToday}
            <span className="ml-0.5 text-[14px] font-normal text-[var(--text-faint)] sm:text-[16px]">
              /{state.habits.length}
            </span>
          </p>
        </div>

        <div className="px-4 py-4 sm:px-6 sm:py-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">This week</p>
          <p className="mt-1 font-mono text-[22px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[26px]">
            {weeklyRate}%
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="dashboard-bar-fill h-full rounded-full bg-[var(--semantic-success)]"
              style={{ width: `${weeklyRate}%` }}
            />
          </div>
        </div>

        <div className="px-4 py-4 sm:px-6 sm:py-5">
          <p className="text-[12px] font-medium text-[var(--text-muted)]">Check-ins</p>
          <p className="mt-1 font-mono text-[22px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[26px]">
            {totalCheckinsThisWeek}
          </p>
        </div>
      </section>

      {/* Sun–Sat Habit Grid */}
      <Card className="overflow-hidden p-0">
        {state.habits.length === 0 ? (
          <div className="p-6">
            <EmptyState
              compact
              actionVariant="secondary"
              title="No habits yet"
              description="Create a repeatable habit and check off each day as you go."
              actionLabel="Create first habit"
              onAction={onOpenNewHabit}
            />
          </div>
        ) : (
          <>
            {/* Desktop & tablet aligned Sun–Sat table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[680px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--divider)] bg-[var(--bg-subtle)]/35">
                    <th className="py-3 pl-6 pr-4 text-left text-[12px] font-medium text-[var(--text-muted)]">
                      Habit
                    </th>
                    {weekDays.map((iso) => {
                      const isToday = iso === todayISO;
                      return (
                        <th key={iso} className="w-[58px] py-3 text-center font-normal">
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={`text-[11px] font-medium ${
                                isToday ? 'text-[var(--accent-brand-text)]' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {getDayShortLabel(iso)}
                            </span>
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-[7px] font-mono text-[11.5px] font-semibold tabular-nums ${
                                isToday
                                  ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)] ring-1 ring-[var(--accent-brand-border)]'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {getDayNumber(iso)}
                            </span>
                          </div>
                        </th>
                      );
                    })}
                    <th className="w-[74px] py-3 pl-3 pr-2 text-right text-[12px] font-medium text-[var(--text-muted)]">
                      Week
                    </th>
                    <th className="w-[68px] py-3 pl-2 pr-2 text-right text-[12px] font-medium text-[var(--text-muted)]">
                      Streak
                    </th>
                    <th className="w-[84px] py-3 pl-2 pr-6 text-right text-[12px] font-medium text-[var(--text-muted)]">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider)]">
                  {state.habits.map((habit) => {
                    const style = PASTEL_STYLES[habit.color];
                    const streak = calculateHabitStreak(habit.completedDates, todayISO);
                    const weekDone = weekDays.filter((iso) => habit.completedDates.includes(iso)).length;

                    return (
                      <tr
                        key={habit.id}
                        className="group transition-colors hover:bg-[var(--bg-subtle)]/25"
                      >
                        <td className="py-3.5 pl-6 pr-4">
                          <div className="flex items-center gap-3">
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`} />
                            <div className="min-w-0">
                              <p className="truncate text-[14.5px] font-medium text-[var(--text-primary)]">
                                {habit.title}
                              </p>
                              <p className="text-[12px] text-[var(--text-muted)]">
                                {habit.category}
                                {habit.reminderTime && (
                                  <>
                                    <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="font-mono tabular-nums">
                                      {formatTime12h(habit.reminderTime)}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                        </td>

                        {weekDays.map((iso) => {
                          const done = habit.completedDates.includes(iso);
                          const isToday = iso === todayISO;
                          const isFuture = iso > todayISO;
                          return (
                            <td key={iso} className="py-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => toggleHabitDate(habit.id, iso)}
                                aria-pressed={done}
                                aria-label={`${habit.title} on ${getDayShortLabel(iso)} ${iso}: ${done ? 'completed' : 'not completed'}`}
                                className={`mx-auto flex h-9 w-9 items-center justify-center rounded-[10px] border transition-all duration-150 active:scale-[0.93] ${
                                  done
                                    ? `${style.softBg} ${style.borderSoft} ${style.softText} hover:brightness-[0.97]`
                                    : isToday
                                      ? 'border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)]/30 text-transparent hover:border-[var(--accent-brand)] hover:bg-[var(--accent-brand-soft)]/60'
                                      : isFuture
                                        ? 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-transparent hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]/40'
                                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-transparent hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]/50'
                                }`}
                              >
                                <Check className="h-4 w-4" strokeWidth={2.5} />
                              </button>
                            </td>
                          );
                        })}

                        <td className="py-3.5 pl-3 pr-2 text-right font-mono text-[13px] tabular-nums">
                          <span
                            className={
                              weekDone >= habit.targetDaysPerWeek
                                ? 'font-semibold text-[var(--semantic-success-text)]'
                                : 'text-[var(--text-secondary)]'
                            }
                          >
                            {weekDone}/{habit.targetDaysPerWeek}
                          </span>
                        </td>

                        <td className="py-3.5 pl-2 pr-2 text-right">
                          <span
                            className={`font-mono text-[13px] font-semibold tabular-nums ${
                              streak >= 3
                                ? 'text-[var(--semantic-success-text)]'
                                : streak > 0
                                  ? 'text-[var(--text-primary)]'
                                  : 'text-[var(--text-faint)]'
                            }`}
                          >
                            {streak}d
                          </span>
                        </td>

                        <td className="py-3.5 pl-2 pr-6 text-right">
                          <div className="inline-flex items-center gap-0.5 opacity-65 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => onEditHabit(habit)}
                              aria-label={`Edit ${habit.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteHabit(habit.id)}
                              aria-label={`Delete ${habit.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked Sun–Sat rows (zero horizontal overflow) */}
            <div className="divide-y divide-[var(--divider)] md:hidden">
              {state.habits.map((habit) => {
                const style = PASTEL_STYLES[habit.color];
                const streak = calculateHabitStreak(habit.completedDates, todayISO);
                const weekDone = weekDays.filter((iso) => habit.completedDates.includes(iso)).length;

                return (
                  <div key={habit.id} className="space-y-3 px-4 py-4 sm:px-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className={`mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`} />
                        <div className="min-w-0">
                          <p className="truncate text-[14.5px] font-medium text-[var(--text-primary)]">
                            {habit.title}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                            <span
                              className={`font-mono tabular-nums ${
                                weekDone >= habit.targetDaysPerWeek
                                  ? 'font-medium text-[var(--semantic-success-text)]'
                                  : ''
                              }`}
                            >
                              {weekDone}/{habit.targetDaysPerWeek}
                            </span>{' '}
                            wk
                            <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                              ·
                            </span>
                            <span
                              className={`font-mono font-medium tabular-nums ${
                                streak >= 3 ? 'text-[var(--semantic-success-text)]' : ''
                              }`}
                            >
                              {streak}d
                            </span>{' '}
                            streak
                            {habit.reminderTime && (
                              <>
                                <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                                  ·
                                </span>
                                <span className="font-mono tabular-nums">
                                  {formatTime12h(habit.reminderTime)}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onEditHabit(habit)}
                          aria-label={`Edit ${habit.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteHabit(habit.id)}
                          aria-label={`Delete ${habit.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-7 gap-1.5">
                      {weekDays.map((iso) => {
                        const done = habit.completedDates.includes(iso);
                        const isToday = iso === todayISO;
                        const isFuture = iso > todayISO;
                        return (
                          <button
                            key={iso}
                            type="button"
                            onClick={() => toggleHabitDate(habit.id, iso)}
                            aria-pressed={done}
                            aria-label={`${habit.title} on ${getDayShortLabel(iso)} ${iso}: ${done ? 'completed' : 'not completed'}`}
                            className="flex flex-col items-center gap-1 rounded-[10px] py-0.5 active:scale-[0.95]"
                          >
                            <span
                              className={`text-[10.5px] font-medium ${
                                isToday ? 'text-[var(--accent-brand-text)]' : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {getDayShortLabel(iso).slice(0, 2)}
                            </span>
                            <span
                              className={`flex h-9 w-full items-center justify-center rounded-[10px] border transition-all duration-150 ${
                                done
                                  ? `${style.softBg} ${style.borderSoft} ${style.softText}`
                                  : isToday
                                    ? 'border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)]/30 text-[var(--text-secondary)]'
                                    : isFuture
                                      ? 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[var(--text-faint)]'
                                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                              }`}
                            >
                              {done ? (
                                <Check className="h-4 w-4" strokeWidth={2.5} />
                              ) : (
                                <span className="font-mono text-[11px] tabular-nums">
                                  {getDayNumber(iso)}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>
    </PageContainer>
  );
}
