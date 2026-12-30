import { useMemo } from 'react';
import { Check, Edit3, Plus, Trash2 } from 'lucide-react';
import type { HabitItem } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  calculateHabitStreak,
  formatTime12h,
  getDayNumber,
  getDayShortLabel,
  getLastNDays,
} from '../utils/dateUtils';
import { Card, EmptyState } from '../components/ui/Card';
import { HabitWeekdayInsightsPanel } from '../components/habits/HabitWeekdayInsightsPanel';
import type { IntelligenceHabit } from '../utils/productivityIntelligenceUtils';

export function HabitTrackerView({
  onOpenNewHabit,
  onEditHabit,
}: {
  onOpenNewHabit: () => void;
  onEditHabit: (habit: HabitItem) => void;
}) {
  const { state, todayISO, toggleHabitDate, deleteHabit } = usePlanner();
  const last7Days = getLastNDays(7, todayISO);

  const intelligenceHabits = useMemo<IntelligenceHabit[]>(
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

  const completedToday = state.habits.filter((h) => h.completedDates.includes(todayISO)).length;
  const totalCheckins7d = state.habits.reduce(
    (sum, h) => sum + last7Days.filter((iso) => h.completedDates.includes(iso)).length,
    0
  );
  const totalWeeklyTargets = state.habits.reduce((sum, h) => sum + h.targetDaysPerWeek, 0);
  const weeklyRate = totalWeeklyTargets > 0 ? Math.min(100, Math.round((totalCheckins7d / totalWeeklyTargets) * 100)) : 0;

  return (
    <div className="view-enter mx-auto max-w-[1160px] space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            Habit Tracker
          </h1>
          <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
            Steady routines tracked over the last 7 days
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewHabit}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#2F8D6A] px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-[#257255] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          New habit
        </button>
      </div>

      {/* Summary Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="planner-card p-5">
          <p className="text-[12.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Checked today</p>
          <p className="mt-2 font-mono text-[26px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {completedToday} / {state.habits.length}
          </p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Weekly consistency</p>
          <p className="mt-2 font-mono text-[26px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {weeklyRate}%
          </p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">7-day check-ins</p>
          <p className="mt-2 font-mono text-[26px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {totalCheckins7d}
          </p>
        </div>
      </div>

      {/* Interactive 7-Day Grid */}
      <Card>
        {state.habits.length === 0 ? (
          <EmptyState
            title="Start building your 2027 rhythm"
            description="Create a small, repeatable habit and tap each day as you complete it."
            actionLabel="Create first habit"
            onAction={onOpenNewHabit}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse">
              <thead>
                <tr className="border-b border-[#EFECE4] dark:border-[#262939]">
                  <th className="pb-3 pr-4 text-left text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                    Habit
                  </th>
                  {last7Days.map((iso) => {
                    const isToday = iso === todayISO;
                    return (
                      <th key={iso} className="pb-3 text-center">
                        <div className="flex flex-col items-center gap-0.5">
                          <span className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                            {getDayShortLabel(iso)}
                          </span>
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-lg font-mono text-[12px] font-semibold tabular-nums ${
                              isToday
                                ? 'bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                                : 'text-[#5B556B] dark:text-[#B8B3C8]'
                            }`}
                          >
                            {getDayNumber(iso)}
                          </span>
                        </div>
                      </th>
                    );
                  })}
                  <th className="pb-3 pl-4 text-right text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                    Streak
                  </th>
                  <th className="pb-3 pl-4 text-right text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
                {state.habits.map((habit) => {
                  const style = PASTEL_STYLES[habit.color];
                  const streak = calculateHabitStreak(habit.completedDates, todayISO);
                  const weekDone = last7Days.filter((iso) => habit.completedDates.includes(iso)).length;

                  return (
                    <tr key={habit.id} className="group">
                      <td className="py-4 pr-4">
                        <div className="flex items-start gap-2.5">
                          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`} />
                          <div>
                            <p className="text-[14px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                              {habit.title}
                            </p>
                            <p className="mt-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                              {habit.category} · {weekDone}/{habit.targetDaysPerWeek} this week
                              {habit.reminderTime ? ` · ${formatTime12h(habit.reminderTime)}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>

                      {last7Days.map((iso) => {
                        const done = habit.completedDates.includes(iso);
                        return (
                          <td key={iso} className="py-4 text-center">
                            <button
                              type="button"
                              onClick={() => toggleHabitDate(habit.id, iso)}
                              aria-label={`${habit.title} on ${iso}: ${done ? 'completed' : 'not completed'}`}
                              className={`mx-auto flex h-9 w-9 items-center justify-center rounded-xl border transition-all ${
                                done
                                  ? `${style.softBg} ${style.borderSoft} ${style.softText}`
                                  : 'border-[#E6E2D8] bg-[#FAF9F6] text-transparent hover:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B]'
                              }`}
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          </td>
                        );
                      })}

                      <td className="py-4 pl-4 text-right font-mono text-[13.5px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                        {streak}d
                      </td>

                      <td className="py-4 pl-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditHabit(habit)}
                            aria-label={`Edit ${habit.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteHabit(habit.id)}
                            aria-label={`Delete ${habit.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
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
        )}
      </Card>

      {state.habits.length > 0 && (
        <HabitWeekdayInsightsPanel habits={intelligenceHabits} todayISO={todayISO} />
      )}
    </div>
  );
}
