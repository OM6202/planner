import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Loader2,
  Moon,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { Priority } from '../../types/planner';
import {
  computeWorkloadForecast,
  findDailyFreeSlots,
  type IntelligenceCalendarEvent,
  type IntelligenceQuietHours,
  type IntelligenceTask,
  type IntelligenceTimeBlock,
  type OverloadRisk,
  type TimeInterval,
} from '../../utils/productivityIntelligenceUtils';
import {
  formatDurationCompact,
  formatReadableDate,
  formatTime12h,
} from '../../utils/dateUtils';
import { normalizeTimeHHMM } from '../../utils/reminderUtils';
import { Card, CardHeader, EmptyState } from '../ui/Card';

const TIMELINE_START_TIME = '05:00';
const TIMELINE_END_TIME = '24:00';
const DEFAULT_VISIBLE_SLOTS = 5;
const MAX_OVERDUE_SUGGESTIONS = 3;

const PRIORITY_RANK: Record<Priority, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

const RISK_BADGE_STYLES: Record<OverloadRisk, { label: string; className: string }> = {
  none: {
    label: 'Clear',
    className:
      'bg-[#E3F4EC] text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]',
  },
  low: {
    label: 'Light',
    className:
      'bg-[#E5F1FA] text-[#2D679B] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]',
  },
  moderate: {
    label: 'Moderate',
    className:
      'bg-[#F7F0DF] text-[#7F5C1E] dark:bg-[#332B1F] dark:text-[#EED096]',
  },
  high: {
    label: 'Heavy',
    className:
      'bg-[#FAE8EF] text-[#A13E65] dark:bg-[#382330] dark:text-[#F4B8CE]',
  },
  overbooked: {
    label: 'Overbooked',
    className:
      'bg-[#F5D8E4] text-[#7A2A4A] dark:bg-[#4A2334] dark:text-[#F7C6D9]',
  },
};

const PRIORITY_BADGE_STYLES: Record<Priority, string> = {
  High: 'bg-[#FAE8EF] text-[#A13E65] dark:bg-[#382330] dark:text-[#F4B8CE]',
  Medium: 'bg-[#F7F0DF] text-[#7F5C1E] dark:bg-[#332B1F] dark:text-[#EED096]',
  Low: 'bg-[#E5F1FA] text-[#2D679B] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]',
};

function formatSlotBoundary(time24: string): string {
  if (time24 === '24:00') return '12:00 AM';
  return formatTime12h(time24);
}

function toSafeInputEndTime(endTime: string): string {
  // HTML <input type="time"> rejects "24:00"; clamp to 23:59 when prefilling
  return endTime === '24:00' ? '23:59' : endTime;
}

export interface SmartDailyPlanningPanelProps {
  selectedDate: string;
  relativeTag?: string | null;
  events: readonly IntelligenceCalendarEvent[];
  timeBlocks: readonly IntelligenceTimeBlock[];
  tasks: readonly IntelligenceTask[];
  quietHours?: IntelligenceQuietHours | null;
  isLoading?: boolean;
  loadError?: string | null;
  onSelectFreeSlot?: (startTime: string, endTime: string) => void;
  onToggleTask: (taskId: string) => void;
  onEditTask?: (taskId: string) => void;
  onOpenNewTask?: () => void;
}

/**
 * Local-first Smart Daily Planning panel powered strictly by the Phase 5A
 * deterministic intelligence engine and narrow allowlisted planner inputs.
 * Never reads or renders journals, private notes, travel, finance, or raw descriptions.
 */
export function SmartDailyPlanningPanel({
  selectedDate,
  relativeTag,
  events,
  timeBlocks,
  tasks,
  quietHours,
  isLoading = false,
  loadError = null,
  onSelectFreeSlot,
  onToggleTask,
  onEditTask,
  onOpenNewTask,
}: SmartDailyPlanningPanelProps) {
  const [showAllSlots, setShowAllSlots] = useState(false);

  const freeSlotsResult = useMemo(
    () =>
      findDailyFreeSlots({
        targetDate: selectedDate,
        events,
        timeBlocks,
        quietHours,
        dayStartTime: TIMELINE_START_TIME,
        dayEndTime: TIMELINE_END_TIME,
        minFreeSlotMinutes: 15,
        includeCompletedTimeBlocks: true,
      }),
    [selectedDate, events, timeBlocks, quietHours]
  );

  const forecast = useMemo(
    () =>
      computeWorkloadForecast({
        startDate: selectedDate,
        horizonDays: 1,
        tasks,
        events,
        timeBlocks,
        quietHours,
        dayStartTime: TIMELINE_START_TIME,
        dayEndTime: TIMELINE_END_TIME,
      }),
    [selectedDate, tasks, events, timeBlocks, quietHours]
  );

  const todayForecast = forecast.days[0] ?? null;
  const riskBadge = RISK_BADGE_STYLES[todayForecast?.overloadRisk ?? 'none'];

  const { dueTodayPriorities, overduePriorities } = useMemo(() => {
    const due: IntelligenceTask[] = [];
    const overdue: IntelligenceTask[] = [];

    for (const t of tasks) {
      if (!t || t.completed) continue;
      if (t.dueDate === selectedDate) {
        due.push(t);
      } else if (t.dueDate && t.dueDate < selectedDate) {
        overdue.push(t);
      }
    }

    due.sort(
      (a, b) =>
        (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) ||
        (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99') ||
        a.title.localeCompare(b.title)
    );

    overdue.sort(
      (a, b) =>
        (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) ||
        a.dueDate.localeCompare(b.dueDate) ||
        a.title.localeCompare(b.title)
    );

    return {
      dueTodayPriorities: due,
      overduePriorities: overdue.slice(0, MAX_OVERDUE_SUGGESTIONS),
    };
  }, [tasks, selectedDate]);

  const activeQuietStart = normalizeTimeHHMM(quietHours?.quietHoursStart);
  const activeQuietEnd = normalizeTimeHHMM(quietHours?.quietHoursEnd);
  const hasQuietHours = Boolean(
    activeQuietStart && activeQuietEnd && activeQuietStart !== activeQuietEnd
  );

  const visibleSlots: TimeInterval[] = showAllSlots
    ? freeSlotsResult.freeSlots
    : freeSlotsResult.freeSlots.slice(0, DEFAULT_VISIBLE_SLOTS);
  const hiddenSlotCount = Math.max(0, freeSlotsResult.freeSlots.length - DEFAULT_VISIBLE_SLOTS);

  const dateSubtitle = relativeTag ?? formatReadableDate(selectedDate, false);
  const hasSuggestedTasks = dueTodayPriorities.length > 0 || overduePriorities.length > 0;
  const isCompletelyEmpty =
    freeSlotsResult.totalCommitmentMinutes === 0 && !hasSuggestedTasks;

  return (
    <Card className="min-w-0">
      <CardHeader
        title="Smart Daily Planning"
        subtitle={`Open windows & workload for ${dateSubtitle}`}
        action={
          freeSlotsResult.isValidDate ? (
            <span
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${riskBadge.className}`}
              title="Estimated workload risk for this date"
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              {riskBadge.label}
            </span>
          ) : undefined
        }
      />

      {/* Loading & Sync Error Banners */}
      {isLoading && (
        <div
          role="status"
          className="mb-3 flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[12px] text-[#5B556B] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8]"
        >
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#735BC4] dark:text-[#B9A7F8]" />
          <span>Syncing schedule for this date...</span>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="mb-3 flex items-start gap-2 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3 py-2 text-[12px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Could not refresh cloud activities. Showing currently loaded records.</span>
        </div>
      )}

      {!freeSlotsResult.isValidDate ? (
        <EmptyState
          title="Invalid date selected"
          description="Choose a valid YYYY-MM-DD date to calculate open windows and workload."
        />
      ) : (
        <div className="space-y-4">
          {/* Compact 2x2 Summary Strip */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="min-w-0 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
              <p className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                Open time
              </p>
              <p className="mt-0.5 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                {formatDurationCompact(freeSlotsResult.totalFreeMinutes)}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
              <p className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                Longest slot
              </p>
              <p className="mt-0.5 font-mono text-[16px] font-semibold text-[#3F7FB8] tabular-nums dark:text-[#A9D1F5]">
                {formatDurationCompact(freeSlotsResult.longestFreeSlotMinutes)}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
              <p className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                Est. task load
              </p>
              <p className="mt-0.5 font-mono text-[16px] font-semibold text-[#735BC4] tabular-nums dark:text-[#B9A7F8]">
                {formatDurationCompact(todayForecast?.estimatedTaskMinutes ?? 0)}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2.5 dark:border-[#262939] dark:bg-[#13141B]">
              <p className="text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                Overdue
              </p>
              <p
                className={`mt-0.5 font-mono text-[16px] font-semibold tabular-nums ${
                  forecast.overdueSummary.count > 0
                    ? 'text-[#A13E65] dark:text-[#F4B8CE]'
                    : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                }`}
              >
                {forecast.overdueSummary.count}
              </p>
            </div>
          </div>

          {/* Quiet Hours Indicator */}
          {hasQuietHours && activeQuietStart && activeQuietEnd && (
            <div className="flex items-center gap-1.5 rounded-xl border border-[#DDD5F5] bg-[#EFEBF9]/60 px-3 py-2 text-[11.5px] font-medium text-[#4C3696] dark:border-[#3D3560] dark:bg-[#2A2542]/60 dark:text-[#DCD3FC]">
              <Moon className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 truncate">
                Quiet hours respected ({formatTime12h(activeQuietStart)} –{' '}
                {formatTime12h(activeQuietEnd)})
              </span>
            </div>
          )}

          {/* Overlapping Commitments Alert */}
          {freeSlotsResult.hasOverlaps && (
            <div
              role="status"
              className="space-y-1.5 rounded-xl border border-[#EBDDC0] bg-[#F7F0DF] px-3 py-2.5 text-[12px] text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]"
            >
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {freeSlotsResult.overlappingCommitments.length}{' '}
                {freeSlotsResult.overlappingCommitments.length === 1
                  ? 'overlapping commitment'
                  : 'overlapping commitments'}
              </p>
              <ul className="space-y-0.5 text-[11.5px]">
                {freeSlotsResult.overlappingCommitments.slice(0, 3).map((ov, i) => (
                  <li key={`${ov.firstId ?? ov.firstLabel}-${ov.secondId ?? ov.secondLabel}-${i}`} className="truncate">
                    <span className="font-medium">{ov.firstLabel}</span> &amp;{' '}
                    <span className="font-medium">{ov.secondLabel}</span>{' '}
                    <span className="font-mono tabular-nums">
                      ({formatSlotBoundary(ov.overlapStartTime)}–{formatSlotBoundary(ov.overlapEndTime)})
                    </span>
                  </li>
                ))}
                {freeSlotsResult.overlappingCommitments.length > 3 && (
                  <li className="opacity-80">
                    +{freeSlotsResult.overlappingCommitments.length - 3} more overlap
                    {freeSlotsResult.overlappingCommitments.length - 3 === 1 ? '' : 's'}
                  </li>
                )}
              </ul>
            </div>
          )}

          {/* Available Time Slots */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                Available time slots
              </h3>
              <span className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                {freeSlotsResult.freeSlots.length}{' '}
                {freeSlotsResult.freeSlots.length === 1 ? 'window' : 'windows'}
              </span>
            </div>

            {freeSlotsResult.freeSlots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-3 py-3 text-center text-[12.5px] text-[#5B556B] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8]">
                <p className="font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                  Fully booked schedule
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                  No open windows of 15+ min remain between 5:00 AM and 12:00 AM
                  {hasQuietHours ? ' outside quiet hours' : ''}.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {visibleSlots.map((slot) => (
                  <button
                    key={`${slot.startMinutes}-${slot.endMinutes}`}
                    type="button"
                    onClick={() =>
                      onSelectFreeSlot?.(slot.startTime, toSafeInputEndTime(slot.endTime))
                    }
                    disabled={!onSelectFreeSlot}
                    title={
                      onSelectFreeSlot
                        ? 'Click to prefill the Add Activity form with this time window'
                        : undefined
                    }
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2 text-left transition-colors hover:border-[#C7B8EE] hover:bg-[#EFEBF9]/60 disabled:cursor-default disabled:hover:border-[#EFECE4] disabled:hover:bg-[#FAF9F6] dark:border-[#262939] dark:bg-[#13141B] dark:hover:border-[#4B3F7A] dark:hover:bg-[#2A2542]/60 dark:disabled:hover:border-[#262939] dark:disabled:hover:bg-[#13141B]"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 font-mono text-[12px] font-medium text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#3F7FB8] dark:text-[#A9D1F5]" />
                      <span className="truncate">
                        {formatSlotBoundary(slot.startTime)} – {formatSlotBoundary(slot.endTime)}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#5B556B] tabular-nums dark:bg-[#1C1E2A] dark:text-[#B8B3C8]">
                      {formatDurationCompact(slot.durationMinutes)}
                    </span>
                  </button>
                ))}

                {hiddenSlotCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSlots((prev) => !prev)}
                    className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-[#E6E2D8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
                  >
                    {showAllSlots ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        Show fewer slots
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        Show {hiddenSlotCount} more {hiddenSlotCount === 1 ? 'slot' : 'slots'}
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Suggested Priorities (Pending Due Today + Top 3 Overdue) */}
          <div className="space-y-2 border-t border-[#EFECE4] pt-3.5 dark:border-[#262939]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                Suggested priorities
              </h3>
              {onOpenNewTask && (
                <button
                  type="button"
                  onClick={onOpenNewTask}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#735BC4] hover:text-[#5842A6] whitespace-nowrap dark:text-[#B9A7F8]"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              )}
            </div>

            {!hasSuggestedTasks ? (
              <div className="rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-3 py-3 text-center dark:border-[#2C2F40] dark:bg-[#13141B]">
                <p className="text-[12.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {isCompletelyEmpty ? 'Open day ahead' : 'No pending priorities'}
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                  {isCompletelyEmpty
                    ? 'Select an open slot above to add a block or create a task.'
                    : 'All tasks for this date are clear with no overdue items.'}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
                {[
                  ...overduePriorities.map((task) => ({ task, isOverdue: true })),
                  ...dueTodayPriorities.map((task) => ({ task, isOverdue: false })),
                ].map(({ task, isOverdue }) => (
                  <li
                    key={`${isOverdue ? 'ov' : 'due'}-${task.id}`}
                    className="flex items-start gap-2.5 py-2.5 first:pt-0.5 last:pb-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleTask(task.id)}
                      aria-label={`Complete ${task.title}`}
                      className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border border-[#CBC5B8] transition-colors hover:border-[#3E9B78] dark:border-[#42465C]"
                    >
                      <Check className="h-3 w-3 text-transparent" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {task.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10.5px] font-medium ${PRIORITY_BADGE_STYLES[task.priority]}`}
                        >
                          {task.priority}
                        </span>
                        {isOverdue && (
                          <span className="rounded-md bg-[#F5D8E4] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#7A2A4A] dark:bg-[#4A2334] dark:text-[#F7C6D9]">
                            Overdue · {formatReadableDate(task.dueDate, false)}
                          </span>
                        )}
                        {!isOverdue && task.dueTime && (
                          <span className="font-mono text-[10.5px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                            {formatTime12h(task.dueTime)}
                          </span>
                        )}
                      </div>
                    </div>
                    {onEditTask && (
                      <button
                        type="button"
                        onClick={() => onEditTask(task.id)}
                        aria-label={`Edit ${task.title}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#7B758A] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Transparent Assumptions & Legacy Undated Notice */}
          <div className="space-y-1 border-t border-[#EFECE4] pt-3 text-[11px] leading-relaxed text-[#7B758A] dark:border-[#262939] dark:text-[#8E89A3]">
            <p>{forecast.durationAssumptionNote}</p>
            {freeSlotsResult.assumptions.ignoredUndatedTimeBlockCount > 0 && (
              <p>
                {freeSlotsResult.assumptions.ignoredUndatedTimeBlockCount} legacy undated{' '}
                {freeSlotsResult.assumptions.ignoredUndatedTimeBlockCount === 1
                  ? 'activity is'
                  : 'activities are'}{' '}
                excluded from date-specific open time.
              </p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
