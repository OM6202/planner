import { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronUp, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import {
  analyzeHabitWeekdays,
  type DataConfidence,
  type IntelligenceHabit,
} from '../../utils/productivityIntelligenceUtils';
import { Card, CardHeader, EmptyState } from '../ui/Card';

const DEFAULT_VISIBLE_HABITS = 5;

const CONFIDENCE_STYLES: Record<DataConfidence, { label: string; className: string }> = {
  insufficient: {
    label: 'Gathering data',
    className: 'bg-[#F2F0EA] text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]',
  },
  low: {
    label: 'Low confidence',
    className: 'bg-[#F7F0DF] text-[#7F5C1E] dark:bg-[#332B1F] dark:text-[#EED096]',
  },
  moderate: {
    label: 'Moderate confidence',
    className: 'bg-[#E5F1FA] text-[#2D679B] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]',
  },
  high: {
    label: 'High confidence',
    className: 'bg-[#E3F4EC] text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]',
  },
};

export interface HabitWeekdayInsightsPanelProps {
  habits: readonly IntelligenceHabit[];
  todayISO: string;
}

/**
 * Pure read-only habit weekday intelligence panel powered by Phase 5A
 * `analyzeHabitWeekdays`. Accepts strictly allowlisted habit fields.
 */
export function HabitWeekdayInsightsPanel({
  habits,
  todayISO,
}: HabitWeekdayInsightsPanelProps) {
  const [showAllHabits, setShowAllHabits] = useState(false);

  const analysis = useMemo(
    () =>
      analyzeHabitWeekdays({
        habits,
        todayISO,
        lookbackDays: 56,
      }),
    [habits, todayISO]
  );

  const overallConfidence: DataConfidence = useMemo(() => {
    const maxTracked = analysis.perHabit.reduce((m, h) => Math.max(m, h.totalTrackedDays), 0);
    if (analysis.totalHabits === 0 || maxTracked < 7) return 'insufficient';
    if (maxTracked < 14) return 'low';
    if (maxTracked < 28) return 'moderate';
    return 'high';
  }, [analysis]);

  const confidenceBadge = CONFIDENCE_STYLES[overallConfidence];
  const visibleHabits = showAllHabits
    ? analysis.perHabit
    : analysis.perHabit.slice(0, DEFAULT_VISIBLE_HABITS);
  const hiddenCount = Math.max(0, analysis.perHabit.length - DEFAULT_VISIBLE_HABITS);

  return (
    <Card className="min-w-0">
      <CardHeader
        title="Weekday Patterns"
        subtitle="Monday–Sunday consistency over the last 8 weeks"
        action={
          analysis.totalHabits > 0 ? (
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${confidenceBadge.className}`}
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              {confidenceBadge.label}
            </span>
          ) : undefined
        }
      />

      {!analysis.isValidDate ? (
        <EmptyState
          title="Invalid date"
          description="Unable to calculate habit weekday patterns without a valid reference date."
        />
      ) : analysis.totalHabits === 0 ? (
        <EmptyState
          title="No habit patterns yet"
          description="Add a habit and check in across a few weeks to see which weekdays work best."
        />
      ) : (
        <div className="space-y-5">
          {/* Overall Strongest / Weakest Callouts */}
          {(analysis.overallStrongestWeekday || analysis.overallWeakestWeekday) && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {analysis.overallStrongestWeekday && (
                <div className="flex items-center gap-3 rounded-xl border border-[#C7E6D8] bg-[#E3F4EC]/70 px-3.5 py-2.5 dark:border-[#2C4A3E] dark:bg-[#1E332C]/70">
                  <TrendingUp className="h-4 w-4 shrink-0 text-[#1F6A4E] dark:text-[#9CE0C5]" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[#1F6A4E] dark:text-[#9CE0C5]">
                      Strongest weekday
                    </p>
                    <p className="truncate text-[13.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {analysis.overallStrongestWeekday.weekdayName}{' '}
                      <span className="font-mono font-medium tabular-nums text-[#1F6A4E] dark:text-[#9CE0C5]">
                        ({analysis.overallStrongestWeekday.completionRatePercent}%)
                      </span>
                    </p>
                  </div>
                </div>
              )}

              {analysis.overallWeakestWeekday && (
                <div className="flex items-center gap-3 rounded-xl border border-[#EBDDC0] bg-[#F7F0DF]/70 px-3.5 py-2.5 dark:border-[#4B3F2C] dark:bg-[#332B1F]/70">
                  <TrendingDown className="h-4 w-4 shrink-0 text-[#7F5C1E] dark:text-[#EED096]" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[#7F5C1E] dark:text-[#EED096]">
                      Needs gentler support
                    </p>
                    <p className="truncate text-[13.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {analysis.overallWeakestWeekday.weekdayName}{' '}
                      <span className="font-mono font-medium tabular-nums text-[#7F5C1E] dark:text-[#EED096]">
                        ({analysis.overallWeakestWeekday.completionRatePercent}%)
                      </span>
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mon–Sun Completion Strip (scroll-safe on 320px screens) */}
          <div className="overflow-x-auto pb-1">
            <div className="grid min-w-[440px] grid-cols-7 gap-2">
              {analysis.overallWeekdays.map((day) => {
                const rate = day.completionRatePercent ?? 0;
                const isStrong =
                  analysis.overallStrongestWeekday?.orderIndex === day.orderIndex;
                const isWeak =
                  analysis.overallWeakestWeekday?.orderIndex === day.orderIndex;

                return (
                  <div
                    key={day.weekdayName}
                    className={`flex flex-col items-center rounded-xl border px-2 py-2.5 text-center ${
                      isStrong
                        ? 'border-[#C7E6D8] bg-[#E3F4EC]/50 dark:border-[#2C4A3E] dark:bg-[#1E332C]/40'
                        : isWeak
                          ? 'border-[#EBDDC0] bg-[#F7F0DF]/50 dark:border-[#4B3F2C] dark:bg-[#332B1F]/40'
                          : 'border-[#EFECE4] bg-[#FAF9F6] dark:border-[#262939] dark:bg-[#13141B]'
                    }`}
                  >
                    <span className="text-[11px] font-semibold text-[#5B556B] dark:text-[#B8B3C8]">
                      {day.shortName}
                    </span>
                    <div className="mt-2 flex h-12 w-3 items-end overflow-hidden rounded-full bg-[#E6E2D8]/80 dark:bg-[#262939]">
                      <div
                        className={`w-full rounded-full transition-all duration-300 ${
                          isStrong
                            ? 'bg-[#2F8D6A] dark:bg-[#6CC9A3]'
                            : isWeak
                              ? 'bg-[#C48E2B] dark:bg-[#EED096]'
                              : 'bg-[#735BC4] dark:bg-[#9E8CE8]'
                        }`}
                        style={{ height: `${day.completionRatePercent !== null ? rate : 0}%` }}
                      />
                    </div>
                    <span className="mt-1.5 font-mono text-[12px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                      {day.completionRatePercent !== null ? `${rate}%` : '—'}
                    </span>
                    <span className="font-mono text-[10px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                      {day.completions}/{day.opportunities}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Per-Habit Breakdown */}
          <div className="space-y-2 border-t border-[#EFECE4] pt-4 dark:border-[#262939]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                <CalendarDays className="h-3.5 w-3.5 text-[#735BC4] dark:text-[#B9A7F8]" />
                Per-habit weekday breakdown
              </h3>
              <span className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                {analysis.totalHabits} {analysis.totalHabits === 1 ? 'habit' : 'habits'}
              </span>
            </div>

            <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
              {visibleHabits.map((habit) => {
                const hConf = CONFIDENCE_STYLES[habit.confidence];
                return (
                  <li
                    key={habit.habitId}
                    className="flex flex-col gap-2 py-3 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[13.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                          {habit.title}
                        </p>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${hConf.className}`}
                        >
                          {hConf.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                        {habit.category} · {habit.totalCompletions}/{habit.totalTrackedDays} days
                        tracked
                        {habit.overallRatePercent !== null ? ` (${habit.overallRatePercent}%)` : ''}
                        {habit.weeklyTargetRatePercent !== null
                          ? ` · ${habit.weeklyTargetRatePercent}% of ${habit.targetDaysPerWeek}d/wk target`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {habit.strongestWeekday ? (
                        <span className="rounded-md bg-[#E3F4EC] px-2 py-0.5 text-[11px] font-medium text-[#1F6A4E] whitespace-nowrap dark:bg-[#1E332C] dark:text-[#9CE0C5]">
                          Best: {habit.strongestWeekday.shortName}{' '}
                          {habit.strongestWeekday.completionRatePercent}%
                        </span>
                      ) : (
                        <span className="rounded-md bg-[#F2F0EA] px-2 py-0.5 text-[11px] text-[#7B758A] whitespace-nowrap dark:bg-[#242736] dark:text-[#8E89A3]">
                          Not enough data yet
                        </span>
                      )}
                      {habit.weakestWeekday && (
                        <span className="rounded-md bg-[#F7F0DF] px-2 py-0.5 text-[11px] font-medium text-[#7F5C1E] whitespace-nowrap dark:bg-[#332B1F] dark:text-[#EED096]">
                          Low: {habit.weakestWeekday.shortName}{' '}
                          {habit.weakestWeekday.completionRatePercent}%
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllHabits((prev) => !prev)}
                className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-[#E6E2D8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
              >
                {showAllHabits ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Show fewer habits
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    Show {hiddenCount} more {hiddenCount === 1 ? 'habit' : 'habits'}
                  </>
                )}
              </button>
            )}
          </div>

          <p className="border-t border-[#EFECE4] pt-3 text-[11px] leading-relaxed text-[#7B758A] dark:border-[#262939] dark:text-[#8E89A3]">
            {analysis.dataNote}
          </p>
        </div>
      )}
    </Card>
  );
}
