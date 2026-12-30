import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Target } from 'lucide-react';
import {
  estimateGoalPace,
  type GoalDeadlineStatus,
  type IntelligenceGoal,
} from '../../utils/productivityIntelligenceUtils';
import { formatReadableDate } from '../../utils/dateUtils';
import { Card, CardHeader, EmptyState } from '../ui/Card';

const STATUS_META: Record<
  GoalDeadlineStatus,
  { label: string; rank: number; badgeClass: string; barClass: string }
> = {
  overdue: {
    label: 'Overdue',
    rank: 0,
    badgeClass: 'bg-[#FAE8EF] text-[#A13E65] dark:bg-[#382330] dark:text-[#F4B8CE]',
    barClass: 'bg-[#C0567E] dark:bg-[#E07FA4]',
  },
  due_today: {
    label: 'Due today',
    rank: 1,
    badgeClass: 'bg-[#F5D8E4] text-[#7A2A4A] dark:bg-[#4A2334] dark:text-[#F7C6D9]',
    barClass: 'bg-[#C0567E] dark:bg-[#E07FA4]',
  },
  tight_deadline: {
    label: 'Tight deadline',
    rank: 2,
    badgeClass: 'bg-[#F7F0DF] text-[#7F5C1E] dark:bg-[#332B1F] dark:text-[#EED096]',
    barClass: 'bg-[#C48E2B] dark:bg-[#EED096]',
  },
  active: {
    label: 'Active',
    rank: 3,
    badgeClass: 'bg-[#E5F1FA] text-[#2D679B] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]',
    barClass: 'bg-[#3F7FB8] dark:bg-[#7BB4E8]',
  },
  no_valid_deadline: {
    label: 'No deadline',
    rank: 4,
    badgeClass: 'bg-[#F2F0EA] text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]',
    barClass: 'bg-[#735BC4] dark:bg-[#9E8CE8]',
  },
  completed: {
    label: 'Completed',
    rank: 5,
    badgeClass: 'bg-[#E3F4EC] text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]',
    barClass: 'bg-[#2F8D6A] dark:bg-[#6CC9A3]',
  },
};

export interface GoalPaceInsightsPanelProps {
  goals: readonly IntelligenceGoal[];
  todayISO: string;
}

/**
 * Pure read-only Goal Pace & Deadlines panel powered by Phase 5A
 * `estimateGoalPace`. Explicitly shows required pace only and never claims
 * historical velocity or predicts completion dates.
 */
export function GoalPaceInsightsPanel({
  goals,
  todayISO,
}: GoalPaceInsightsPanelProps) {
  const pace = useMemo(
    () => estimateGoalPace({ goals, todayISO }),
    [goals, todayISO]
  );

  const orderedEstimates = useMemo(
    () =>
      [...pace.estimates].sort(
        (a, b) =>
          STATUS_META[a.status].rank - STATUS_META[b.status].rank ||
          (a.daysRemaining ?? Number.POSITIVE_INFINITY) -
            (b.daysRemaining ?? Number.POSITIVE_INFINITY) ||
          a.title.localeCompare(b.title)
      ),
    [pace.estimates]
  );

  return (
    <Card className="min-w-0">
      <CardHeader
        title="Goal Pace & Deadlines"
        subtitle="Required pace from current progress to each target date"
        action={
          pace.totalGoals > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#EFEBF9] px-2.5 py-1 text-[11px] font-semibold text-[#4C3696] whitespace-nowrap dark:bg-[#2A2542] dark:text-[#DCD3FC]">
              <Target className="h-3 w-3 shrink-0" />
              Required pace only
            </span>
          ) : undefined
        }
      />

      {!pace.isValidDate ? (
        <EmptyState
          title="Invalid reference date"
          description="Unable to calculate goal pace without a valid date."
        />
      ) : pace.totalGoals === 0 ? (
        <EmptyState
          title="No goal pace estimates yet"
          description="Add a goal with a target date to calculate the required daily and weekly pace."
        />
      ) : (
        <div className="space-y-4">
          {/* Status Summary Strip */}
          <div className="flex flex-wrap gap-2">
            {pace.overdueCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAE8EF] px-2.5 py-1 text-[11.5px] font-semibold text-[#A13E65] dark:bg-[#382330] dark:text-[#F4B8CE]">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                {pace.overdueCount} overdue
              </span>
            )}
            {pace.dueTodayCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#F5D8E4] px-2.5 py-1 text-[11.5px] font-semibold text-[#7A2A4A] dark:bg-[#4A2334] dark:text-[#F7C6D9]">
                <Clock className="h-3 w-3 shrink-0" />
                {pace.dueTodayCount} due today
              </span>
            )}
            {pace.tightDeadlineCount > 0 && (
              <span className="rounded-lg bg-[#F7F0DF] px-2.5 py-1 text-[11.5px] font-semibold text-[#7F5C1E] dark:bg-[#332B1F] dark:text-[#EED096]">
                {pace.tightDeadlineCount} tight deadline
              </span>
            )}
            {pace.activeCount > 0 && (
              <span className="rounded-lg bg-[#E5F1FA] px-2.5 py-1 text-[11.5px] font-semibold text-[#2D679B] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]">
                {pace.activeCount} active
              </span>
            )}
            {pace.noValidDeadlineCount > 0 && (
              <span className="rounded-lg bg-[#F2F0EA] px-2.5 py-1 text-[11.5px] font-semibold text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]">
                {pace.noValidDeadlineCount} no valid deadline
              </span>
            )}
            {pace.completedCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#E3F4EC] px-2.5 py-1 text-[11.5px] font-semibold text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]">
                <CheckCircle2 className="h-3 w-3 shrink-0" />
                {pace.completedCount} completed
              </span>
            )}
          </div>

          {/* Goal Pace List */}
          <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
            {orderedEstimates.map((item) => {
              const meta = STATUS_META[item.status];
              return (
                <li
                  key={item.goalId}
                  className="flex flex-col gap-2.5 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[13.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {item.title}
                      </p>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                      <span>{item.category}</span>
                      <span>·</span>
                      <span>
                        {item.targetDate
                          ? `Target ${formatReadableDate(item.targetDate)}`
                          : 'No valid target date'}
                      </span>
                      {item.daysRemaining !== null && item.status !== 'completed' && (
                        <>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {item.daysRemaining < 0
                              ? `${Math.abs(item.daysRemaining)}d past due`
                              : item.daysRemaining === 0
                                ? 'Today'
                                : `${item.daysRemaining}d left`}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${meta.barClass}`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  </div>

                  {/* Right Numeric Pace Readout */}
                  <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-1">
                    <div className="text-left sm:text-right">
                      <p className="text-[10.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                        Remaining
                      </p>
                      <p className="font-mono text-[13px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                        {item.remainingProgress}%
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-[10.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                        Required pace
                      </p>
                      <p className="font-mono text-[12.5px] font-semibold text-[#4C3696] tabular-nums dark:text-[#DCD3FC]">
                        {item.status === 'completed'
                          ? 'Done'
                          : item.requiredWeeklyPace !== null && item.requiredDailyPace !== null
                            ? `${item.requiredWeeklyPace}%/wk · ${item.requiredDailyPace}%/d`
                            : item.requiredDailyPace !== null
                              ? `${item.requiredDailyPace}% today`
                              : '—'}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <p className="border-t border-[#EFECE4] pt-3 text-[11px] leading-relaxed text-[#7B758A] dark:border-[#262939] dark:text-[#8E89A3]">
            {pace.dataNote}
          </p>
        </div>
      )}
    </Card>
  );
}
