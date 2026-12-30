import { useMemo } from 'react';
import {
  CalendarRange,
  Minus,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  buildRollingFourWeekPlan,
  type DataConfidence,
  type IntelligenceCalendarEvent,
  type IntelligenceHabit,
  type IntelligenceQuietHours,
  type IntelligenceStudySession,
  type IntelligenceTask,
  type IntelligenceTimeBlock,
  type RollingFourWeekPlanResult,
} from '../../utils/productivityIntelligenceUtils';
import { formatDurationCompact, formatReadableDate } from '../../utils/dateUtils';
import { Card, CardHeader, EmptyState } from '../ui/Card';

/**
 * Strictly notes-free study session type for the UI panel boundary.
 * Break logs must be filtered out before passing sessions into this component.
 */
export type RollingPlanStudySession = Omit<IntelligenceStudySession, 'notes'>;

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

const TREND_STYLES: Record<
  RollingFourWeekPlanResult['trend'],
  { label: string; className: string; icon: 'up' | 'down' | 'flat' }
> = {
  improving: {
    label: 'Improving trend',
    className: 'bg-[#E3F4EC] text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]',
    icon: 'up',
  },
  steady: {
    label: 'Steady trend',
    className: 'bg-[#E5F1FA] text-[#2D679B] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]',
    icon: 'flat',
  },
  declining: {
    label: 'Declining trend',
    className: 'bg-[#F7F0DF] text-[#7F5C1E] dark:bg-[#332B1F] dark:text-[#EED096]',
    icon: 'down',
  },
  insufficient_data: {
    label: 'Limited trend data',
    className: 'bg-[#F2F0EA] text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]',
    icon: 'flat',
  },
};

export interface RollingFourWeekPlanPanelProps {
  referenceDate: string;
  tasks: readonly IntelligenceTask[];
  habits: readonly IntelligenceHabit[];
  studySessions: readonly RollingPlanStudySession[];
  events: readonly IntelligenceCalendarEvent[];
  timeBlocks: readonly IntelligenceTimeBlock[];
  quietHours?: IntelligenceQuietHours | null;
}

/**
 * Pure read-only Rolling Four-Week Plan panel for Weekly Reports mode.
 * Receives strictly allowlisted, notes-free planner records.
 */
export function RollingFourWeekPlanPanel({
  referenceDate,
  tasks,
  habits,
  studySessions,
  events,
  timeBlocks,
  quietHours,
}: RollingFourWeekPlanPanelProps) {
  const plan = useMemo(
    () =>
      buildRollingFourWeekPlan({
        referenceDate,
        tasks,
        habits,
        studySessions,
        events,
        timeBlocks,
        quietHours,
      }),
    [referenceDate, tasks, habits, studySessions, events, timeBlocks, quietHours]
  );

  const confidenceBadge = CONFIDENCE_STYLES[plan.confidence];
  const trendBadge = TREND_STYLES[plan.trend];
  const TrendIcon =
    trendBadge.icon === 'up'
      ? TrendingUp
      : trendBadge.icon === 'down'
        ? TrendingDown
        : Minus;

  const { capacityTargets } = plan;

  return (
    <Card className="min-w-0">
      <CardHeader
        title="Rolling 4-Week Plan"
        subtitle={
          plan.isValidDate
            ? `${formatReadableDate(plan.windowStartDate, false)} – ${formatReadableDate(plan.windowEndDate, true)} (4 Monday–Sunday weeks)`
            : 'Four-week capacity overview'
        }
        action={
          plan.isValidDate ? (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${trendBadge.className}`}
              >
                <TrendIcon className="h-3 w-3 shrink-0" />
                {trendBadge.label}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${confidenceBadge.className}`}
              >
                <Sparkles className="h-3 w-3 shrink-0" />
                {confidenceBadge.label}
              </span>
            </div>
          ) : undefined
        }
      />

      {!plan.isValidDate ? (
        <EmptyState
          title="Invalid report week"
          description="Select a valid week to generate rolling four-week capacity targets."
        />
      ) : (
        <div className="space-y-5">
          {/* Capacity Targets Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
            <div className="min-w-0 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
              <p className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                Target tasks/wk
              </p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                {capacityTargets.recommendedWeeklyTasks !== null
                  ? capacityTargets.recommendedWeeklyTasks
                  : '—'}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
              <p className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                Target study/wk
              </p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold text-[#735BC4] tabular-nums dark:text-[#B9A7F8]">
                {capacityTargets.recommendedWeeklyStudyMinutes !== null
                  ? formatDurationCompact(capacityTargets.recommendedWeeklyStudyMinutes)
                  : '—'}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
              <p className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                Habit target
              </p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold text-[#2F8D6A] tabular-nums dark:text-[#9BE0C4]">
                {capacityTargets.recommendedWeeklyHabitRatePercent !== null
                  ? `${capacityTargets.recommendedWeeklyHabitRatePercent}%`
                  : '—'}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
              <p className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                Next-wk open time
              </p>
              <p className="mt-0.5 font-mono text-[18px] font-semibold text-[#3F7FB8] tabular-nums dark:text-[#A9D1F5]">
                {capacityTargets.nextWeekEstimatedFreeMinutes !== null
                  ? formatDurationCompact(capacityTargets.nextWeekEstimatedFreeMinutes)
                  : '—'}
              </p>
            </div>
          </div>

          {plan.activeWeeksWithData === 0 ? (
            <EmptyState
              title="No activity in these 4 weeks"
              description="Log tasks, focus sessions, or habit check-ins to calibrate personalized weekly capacity targets."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#EFECE4] dark:border-[#262939]">
                    <th className="pb-2.5 pr-3 text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                      Week (Mon–Sun)
                    </th>
                    <th className="pb-2.5 px-2 text-right text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                      Tasks done
                    </th>
                    <th className="pb-2.5 px-2 text-right text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                      Study
                    </th>
                    <th className="pb-2.5 px-2 text-right text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                      Habits
                    </th>
                    <th className="pb-2.5 pl-2 text-right text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                      Active days
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
                  {plan.weeks.map((week) => {
                    const isLatest = week.weekIndex === 3;
                    return (
                      <tr
                        key={week.weekStart}
                        className={
                          isLatest
                            ? 'bg-[#EFEBF9]/45 dark:bg-[#2A2542]/45'
                            : ''
                        }
                      >
                        <td className="py-2.5 pr-3 text-[12.5px] font-medium text-[#1E1B2E] whitespace-nowrap dark:text-[#F2F0F7]">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarRange className="h-3.5 w-3.5 shrink-0 text-[#735BC4] dark:text-[#B9A7F8]" />
                            {formatReadableDate(week.weekStart, false)} –{' '}
                            {formatReadableDate(week.weekEnd, true)}
                          </span>
                          {isLatest && (
                            <span className="ml-2 rounded-md bg-[#EFEBF9] px-1.5 py-0.5 text-[10px] font-semibold text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]">
                              Selected
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-[12.5px] text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                          {week.tasksCompletedByCompletionDate}
                          {week.tasksDue > 0 && (
                            <span className="ml-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                              / {week.tasksDue}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-[12.5px] text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                          {week.studyMinutes > 0
                            ? formatDurationCompact(week.studyMinutes)
                            : '0m'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-[12.5px] text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                          {week.habitConsistencyPercent !== null
                            ? `${week.habitConsistencyPercent}%`
                            : '—'}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-[12.5px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                          {week.activeDaysCount}/7
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Deterministic Suggestions */}
          {plan.suggestions.length > 0 && (
            <div className="space-y-2 border-t border-[#EFECE4] pt-3.5 dark:border-[#262939]">
              <h3 className="text-[12.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                Weekly planning suggestions
              </h3>
              <ul className="space-y-1.5 text-[12.5px] leading-relaxed text-[#5B556B] dark:text-[#B8B3C8]">
                {plan.suggestions.map((line, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#735BC4] dark:bg-[#B9A7F8]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="border-t border-[#EFECE4] pt-3 text-[11px] leading-relaxed text-[#7B758A] dark:border-[#262939] dark:text-[#8E89A3]">
            {plan.dataNote}
          </p>
        </div>
      )}
    </Card>
  );
}
