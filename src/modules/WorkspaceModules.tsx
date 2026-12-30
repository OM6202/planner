import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  List,
  Loader2,
  Minus,
  Plus,
  Trash2,
} from 'lucide-react';
import type { PastelColor, TaskItem, TimeBlock } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  addDaysISO,
  formatDurationCompact,
  formatDurationLabel,
  formatReadableDate,
  formatTime12h,
  isValidISODate,
  minutesToTime24,
  parseDurationMinutes,
  parseTimeToMinutes,
} from '../utils/dateUtils';
import { Card, CardHeader, EmptyState } from '../components/ui/Card';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';
import { PomodoroTimer } from '../components/study/PomodoroTimer';
import { AnalyticsHubView } from './AnalyticsHubView';
import { computeGoalAnalytics, isValidAnalyticsISODate } from '../utils/analyticsUtils';

const TIMELINE_START_HOUR = 5; // 5 AM
const TIMELINE_END_HOUR = 24; // 12 AM (midnight)
const TIMELINE_START_MIN = TIMELINE_START_HOUR * 60; // 300
const TIMELINE_END_MIN = TIMELINE_END_HOUR * 60; // 1440
const HOUR_HEIGHT_PX = 56;
const TIMELINE_HOURS = Array.from(
  { length: TIMELINE_END_HOUR - TIMELINE_START_HOUR + 1 },
  (_, i) => TIMELINE_START_HOUR + i
);

function formatHourGutter(hour24: number): string {
  if (hour24 === 24 || hour24 === 0) return '12 AM';
  if (hour24 === 12) return '12 PM';
  return hour24 > 12 ? `${hour24 - 12} PM` : `${hour24} AM`;
}

function formatFullDateHeading(isoDate: string): string {
  if (!isValidISODate(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function computeEndMinutes(startTime: string, endTime: string): { startMin: number; endMin: number } | { error: string } {
  const startMin = parseTimeToMinutes(startTime);
  if (startMin === null) {
    return { error: 'Please enter a valid start time.' };
  }
  const rawEndMin = parseTimeToMinutes(endTime);
  if (rawEndMin === null) {
    return { error: 'Please enter a valid end time.' };
  }
  // Treat 00:00 as 24:00 (midnight end of day) when paired with a non-midnight start time
  const endMin = rawEndMin === 0 && startMin > 0 ? 1440 : rawEndMin;
  if (endMin <= startMin) {
    return { error: 'End time must be later than start time.' };
  }
  return { startMin, endMin };
}

interface PositionedBlock {
  block: TimeBlock;
  startMin: number;
  endMin: number;
  durationMin: number;
  column: number;
  totalColumns: number;
}

/**
 * Computes side-by-side lane placement for overlapping activities on the 5 AM–12 AM timeline
 * so concurrent events remain completely legible without covering each other.
 */
function computeTimelineLayout(blocks: TimeBlock[]): {
  earlyBlocks: Array<{ block: TimeBlock; startMin: number; endMin: number; durationMin: number }>;
  positioned: PositionedBlock[];
} {
  const earlyBlocks: Array<{ block: TimeBlock; startMin: number; endMin: number; durationMin: number }> = [];
  const timelineItems: Array<{ block: TimeBlock; startMin: number; endMin: number; durationMin: number }> = [];

  for (const block of blocks) {
    const startMin = parseTimeToMinutes(block.time) ?? 9 * 60;
    const durationMin = parseDurationMinutes(block.duration);
    const endMin = startMin + durationMin;

    if (endMin <= TIMELINE_START_MIN) {
      earlyBlocks.push({ block, startMin, endMin, durationMin });
    } else {
      timelineItems.push({ block, startMin, endMin, durationMin });
    }
  }

  // Sort chronologically, longest first on ties
  timelineItems.sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  // Partition into transitively overlapping clusters
  const clusters: Array<typeof timelineItems> = [];
  let currentCluster: typeof timelineItems = [];
  let clusterEnd = -1;

  for (const item of timelineItems) {
    const visStart = Math.max(TIMELINE_START_MIN, item.startMin);
    const visEnd = Math.min(TIMELINE_END_MIN, item.endMin);
    if (currentCluster.length === 0) {
      currentCluster = [item];
      clusterEnd = visEnd;
    } else if (visStart < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, visEnd);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = visEnd;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedBlock[] = [];
  for (const cluster of clusters) {
    const columnEnds: number[] = [];
    const assigned: Array<{ item: (typeof timelineItems)[number]; column: number }> = [];

    for (const item of cluster) {
      const visStart = Math.max(TIMELINE_START_MIN, item.startMin);
      const visEnd = Math.min(TIMELINE_END_MIN, item.endMin);
      let placedCol = columnEnds.findIndex((end) => end <= visStart);
      if (placedCol === -1) {
        placedCol = columnEnds.length;
        columnEnds.push(visEnd);
      } else {
        columnEnds[placedCol] = visEnd;
      }
      assigned.push({ item, column: placedCol });
    }

    const totalColumns = Math.max(1, columnEnds.length);
    for (const entry of assigned) {
      positioned.push({
        block: entry.item.block,
        startMin: entry.item.startMin,
        endMin: entry.item.endMin,
        durationMin: entry.item.durationMin,
        column: entry.column,
        totalColumns,
      });
    }
  }

  return { earlyBlocks, positioned };
}

/* 1. Daily Planner */
export function DailyPlannerView({
  onOpenNewTask,
  onEditTask,
}: {
  onOpenNewTask?: () => void;
  onEditTask?: (task: TaskItem) => void;
}) {
  const {
    state,
    todayISO,
    cloudStatus,
    toggleTimeBlock,
    addTimeBlock,
    updateTimeBlock,
    deleteTimeBlock,
    refreshActivitiesForDate,
    setDailyFocusText,
    toggleTask,
    deleteTask,
  } = usePlanner();

  const [selectedDate, setSelectedDate] = useState<string>(todayISO);
  const [dateInput, setDateInput] = useState<string>(todayISO);
  const [dateError, setDateError] = useState<string>('');
  const [loadingDate, setLoadingDate] = useState<boolean>(false);
  const [dateLoadError, setDateLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'timeline' | 'list'>('timeline');
  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  // Add activity form state
  const [activityDate, setActivityDate] = useState<string>(todayISO);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('09:45');
  const [title, setTitle] = useState('');
  const [blockColor, setBlockColor] = useState<PastelColor>('sky');
  const [blockError, setBlockError] = useState('');

  // Edit activity state
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState<string>(todayISO);
  const [editStartTime, setEditStartTime] = useState('09:00');
  const [editEndTime, setEditEndTime] = useState('09:45');
  const [editTitle, setEditTitle] = useState('');
  const [editColor, setEditColor] = useState<PastelColor>('sky');
  const [editError, setEditError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Main intention state
  const [focus, setFocus] = useState(state.dailyFocusText);
  const [focusSaved, setFocusSaved] = useState(false);

  useEffect(() => {
    setFocus(state.dailyFocusText);
  }, [state.dailyFocusText]);

  // Keep the add form date aligned whenever the selected date changes
  useEffect(() => {
    setActivityDate(selectedDate);
    setDateInput(selectedDate);
    setEditingBlockId(null);
    setConfirmDeleteId(null);
    setEditError('');
  }, [selectedDate]);

  // Keep current-time line live when viewing today
  useEffect(() => {
    const updateClock = () => {
      const n = new Date();
      setNowMinutes(n.getHours() * 60 + n.getMinutes());
    };
    updateClock();
    const id = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Fetch date-specific records from Supabase when switching dates
  useEffect(() => {
    if (!isValidISODate(selectedDate)) return;
    if (cloudStatus === 'offline' || cloudStatus === 'loading' || cloudStatus === 'schema-missing') {
      return;
    }
    let cancelled = false;
    setLoadingDate(true);
    setDateLoadError(null);
    refreshActivitiesForDate(selectedDate)
      .catch((err) => {
        if (!cancelled) {
          setDateLoadError(err instanceof Error ? err.message : 'Could not load activities for this date.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDate(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDate, cloudStatus, refreshActivitiesForDate]);

  const navigateToDate = (nextISO: string) => {
    if (!isValidISODate(nextISO)) {
      setDateError('Please choose a valid calendar date.');
      return;
    }
    setDateError('');
    setSelectedDate(nextISO);
  };

  const handleDateInputChange = (raw: string) => {
    setDateInput(raw);
    if (!raw) {
      setDateError('Date cannot be empty.');
      return;
    }
    if (!isValidISODate(raw)) {
      setDateError('Please enter a valid date (YYYY-MM-DD).');
      return;
    }
    setDateError('');
    setSelectedDate(raw);
  };

  const handleSaveFocus = () => {
    setDailyFocusText(focus.trim());
    setFocusSaved(true);
    window.setTimeout(() => setFocusSaved(false), 2200);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidISODate(activityDate)) {
      setBlockError('Please select a valid date for this activity.');
      return;
    }
    if (!title.trim()) {
      setBlockError('Activity title cannot be empty.');
      return;
    }
    const range = computeEndMinutes(startTime, endTime);
    if ('error' in range) {
      setBlockError(range.error);
      return;
    }
    const durationMin = range.endMin - range.startMin;
    addTimeBlock(startTime, title.trim(), formatDurationLabel(durationMin), blockColor, activityDate);
    setTitle('');
    setBlockError('');
    if (activityDate !== selectedDate) {
      setSelectedDate(activityDate);
    }
  };

  const startEditBlock = (block: TimeBlock) => {
    const startMin = parseTimeToMinutes(block.time) ?? 9 * 60;
    const durationMin = parseDurationMinutes(block.duration);
    const computedEnd = Math.min(1440, startMin + durationMin);
    setEditingBlockId(block.id);
    setEditDate(block.date && isValidISODate(block.date) ? block.date : todayISO);
    setEditStartTime(block.time);
    setEditEndTime(minutesToTime24(computedEnd));
    setEditTitle(block.title);
    setEditColor(block.color);
    setEditError('');
    setConfirmDeleteId(null);
  };

  const handleSaveEditBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBlockId) return;
    if (!isValidISODate(editDate)) {
      setEditError('Please choose a valid date.');
      return;
    }
    if (!editTitle.trim()) {
      setEditError('Activity title cannot be empty.');
      return;
    }
    const range = computeEndMinutes(editStartTime, editEndTime);
    if ('error' in range) {
      setEditError(range.error);
      return;
    }
    const durationMin = range.endMin - range.startMin;
    updateTimeBlock(editingBlockId, {
      date: editDate,
      time: editStartTime,
      title: editTitle.trim(),
      duration: formatDurationLabel(durationMin),
      color: editColor,
    });
    setEditingBlockId(null);
    setEditError('');
  };

  // Strictly filter activities belonging to the selected date (legacy undated records belong only to todayISO)
  const dayActivities = useMemo(() => {
    const seen = new Set<string>();
    return state.timeBlocks
      .filter((b) => {
        if (seen.has(b.id)) return false;
        const effectiveDate = b.date && isValidISODate(b.date) ? b.date : todayISO;
        if (effectiveDate !== selectedDate) return false;
        seen.add(b.id);
        return true;
      })
      .sort((a, b) => a.time.localeCompare(b.time));
  }, [state.timeBlocks, selectedDate, todayISO]);

  // Daily summary calculations
  const summary = useMemo(() => {
    let plannedMinutes = 0;
    let completedMinutes = 0;
    let completedCount = 0;
    for (const act of dayActivities) {
      const mins = parseDurationMinutes(act.duration);
      plannedMinutes += mins;
      if (act.done) {
        completedMinutes += mins;
        completedCount += 1;
      }
    }
    const remainingMinutes = Math.max(0, plannedMinutes - completedMinutes);
    const completionPct =
      plannedMinutes > 0
        ? Math.round((completedMinutes / plannedMinutes) * 100)
        : dayActivities.length > 0
          ? Math.round((completedCount / dayActivities.length) * 100)
          : 0;
    return {
      plannedMinutes,
      completedMinutes,
      remainingMinutes,
      completedCount,
      totalCount: dayActivities.length,
      completionPct,
    };
  }, [dayActivities]);

  const { earlyBlocks, positioned } = useMemo(
    () => computeTimelineLayout(dayActivities),
    [dayActivities]
  );

  const selectedDateTasks = useMemo(
    () => state.tasks.filter((t) => t.dueDate === selectedDate),
    [state.tasks, selectedDate]
  );

  const isToday = selectedDate === todayISO;
  const isYesterday = selectedDate === addDaysISO(todayISO, -1);
  const isTomorrow = selectedDate === addDaysISO(todayISO, 1);
  const relativeTag = isToday ? 'Today' : isYesterday ? 'Yesterday' : isTomorrow ? 'Tomorrow' : null;
  const showCurrentTimeLine =
    isToday && nowMinutes >= TIMELINE_START_MIN && nowMinutes <= TIMELINE_END_MIN;
  const currentTimeTopPx = ((nowMinutes - TIMELINE_START_MIN) / 60) * HOUR_HEIGHT_PX;
  const currentTimeLabel = formatTime12h(minutesToTime24(nowMinutes));

  const editingBlock = editingBlockId
    ? dayActivities.find((b) => b.id === editingBlockId) ?? null
    : null;

  return (
    <PageContainer size="default">
      {/* Editorial Header with Integrated Date Controls */}
      <div className="space-y-3">
        <WorkspaceHeader
          editorial
          eyebrow={`${relativeTag ? `${relativeTag} · ` : ''}${formatFullDateHeading(selectedDate)}`}
          title="Daily Planner"
          description="Plan your day in calm hourly blocks from 5 AM to 12 AM."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {loadingDate && (
                <span className="inline-flex items-center gap-1.5 pr-1 text-[12px] text-[var(--text-muted)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-brand-icon)]" />
                  Loading...
                </span>
              )}

              <div
                role="group"
                aria-label="Date navigation"
                className="flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1"
              >
                <button
                  type="button"
                  onClick={() => navigateToDate(addDaysISO(selectedDate, -1))}
                  aria-label="Previous day"
                  title="Previous day"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <input
                  type="date"
                  value={dateInput}
                  onChange={(e) => handleDateInputChange(e.target.value)}
                  aria-label="Select planner date"
                  className={`h-8 min-w-[138px] rounded-[var(--radius-sm)] border bg-[var(--bg-canvas)] px-2.5 font-mono text-[12.5px] text-[var(--text-primary)] tabular-nums transition-colors duration-[var(--duration-fast)] focus:border-[var(--accent-brand)] focus:outline-none ${
                    dateError
                      ? 'border-[var(--semantic-danger)]'
                      : isToday
                        ? 'border-[var(--accent-brand-border)]'
                        : 'border-[var(--border-subtle)]'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => navigateToDate(addDaysISO(selectedDate, 1))}
                  aria-label="Next day"
                  title="Next day"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => navigateToDate(todayISO)}
                className={`planner-btn h-10 px-3.5 text-[13px] ${
                  isToday ? 'planner-btn-secondary border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]' : 'planner-btn-secondary'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Today
              </button>
            </div>
          }
        />

        {(dateError || dateLoadError) && (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--semantic-danger-text)]"
          >
            {dateError || dateLoadError}
          </div>
        )}
      </div>

      {/* Single-Surface Daily Summary Strip */}
      <section aria-label="Daily overview" className="planner-card overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
          <div className="border-r border-b border-[var(--divider)] p-4 lg:border-b-0">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Planned</p>
            <p className="mt-1 font-mono text-[20px] font-semibold leading-none text-[var(--text-primary)] tabular-nums">
              {formatDurationCompact(summary.plannedMinutes)}
            </p>
          </div>
          <div className="border-b border-[var(--divider)] p-4 sm:border-r lg:border-b-0">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Completed</p>
            <p className="mt-1 font-mono text-[20px] font-semibold leading-none text-[var(--semantic-success-text)] tabular-nums">
              {formatDurationCompact(summary.completedMinutes)}
            </p>
          </div>
          <div className="border-r border-b border-[var(--divider)] p-4 lg:border-b-0">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Remaining</p>
            <p className="mt-1 font-mono text-[20px] font-semibold leading-none text-[var(--semantic-info-text)] tabular-nums">
              {formatDurationCompact(summary.remainingMinutes)}
            </p>
          </div>
          <div className="border-b border-[var(--divider)] p-4 sm:border-r sm:border-b-0">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Activities</p>
            <p className="mt-1 font-mono text-[20px] font-semibold leading-none text-[var(--text-primary)] tabular-nums">
              {summary.completedCount}
              <span className="text-[14px] font-normal text-[var(--text-muted)]">
                /{summary.totalCount}
              </span>
            </p>
          </div>
          <div className="col-span-2 p-4 sm:col-span-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-medium text-[var(--text-muted)]">Completion</p>
              <span className="font-mono text-[13px] font-semibold text-[var(--accent-brand-text)] tabular-nums">
                {summary.completionPct}%
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="dashboard-bar-fill h-full rounded-full bg-[var(--accent-brand)]"
                style={{ width: `${summary.completionPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Add Activity + Timeline / List */}
        <Card className="min-w-0 lg:col-span-8">
          <CardHeader
            title={`Schedule for ${relativeTag ?? formatReadableDate(selectedDate, true)}`}
            subtitle="5:00 AM – 12:00 AM hourly timeline"
            action={
              <div
                role="group"
                aria-label="Schedule view mode"
                className="inline-flex items-center gap-0.5 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('timeline')}
                  aria-pressed={viewMode === 'timeline'}
                  className={`inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-[12px] font-medium transition-colors duration-[var(--duration-fast)] whitespace-nowrap ${
                    viewMode === 'timeline'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Timeline
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-pressed={viewMode === 'list'}
                  className={`inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-[12px] font-medium transition-colors duration-[var(--duration-fast)] whitespace-nowrap ${
                    viewMode === 'list'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  List
                </button>
              </div>
            }
          />

          {/* Add Activity Composer */}
          <form
            onSubmit={handleAdd}
            className="mb-4 space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (blockError) setBlockError('');
                }}
                placeholder="Add a focused time block..."
                aria-label="Activity title"
                className="planner-input h-9.5 py-0 text-[13.5px] sm:col-span-6"
              />
              <input
                type="date"
                value={activityDate}
                onChange={(e) => {
                  setActivityDate(e.target.value);
                  if (blockError) setBlockError('');
                }}
                aria-label="Activity date"
                className="planner-input h-9.5 py-0 font-mono text-[12.5px] tabular-nums sm:col-span-3"
              />
              <select
                value={blockColor}
                onChange={(e) => setBlockColor(e.target.value as PastelColor)}
                aria-label="Activity color"
                className="planner-input h-9.5 py-0 text-[13px] sm:col-span-3"
              >
                <option value="sky">Blue</option>
                <option value="lavender">Lavender</option>
                <option value="mint">Mint</option>
                <option value="pink">Pink</option>
                <option value="honey">Cream</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="dp-start"
                  className="text-[12px] font-medium text-[var(--text-muted)]"
                >
                  Start
                </label>
                <input
                  id="dp-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => {
                    setStartTime(e.target.value);
                    if (blockError) setBlockError('');
                  }}
                  className="planner-input h-9 w-auto py-0 px-2.5 font-mono text-[12.5px] tabular-nums"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="dp-end"
                  className="text-[12px] font-medium text-[var(--text-muted)]"
                >
                  End
                </label>
                <input
                  id="dp-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => {
                    setEndTime(e.target.value);
                    if (blockError) setBlockError('');
                  }}
                  className="planner-input h-9 w-auto py-0 px-2.5 font-mono text-[12.5px] tabular-nums"
                />
              </div>

              <button
                type="submit"
                className="planner-btn planner-btn-primary ml-auto h-9 px-4 text-[13px]"
              >
                <Plus className="h-4 w-4" />
                Add activity
              </button>
            </div>

            {blockError && (
              <p
                role="alert"
                className="text-[12px] font-medium text-[var(--semantic-danger-text)]"
              >
                {blockError}
              </p>
            )}
          </form>

          {/* Inline Edit Panel */}
          {editingBlock && (
            <form
              onSubmit={handleSaveEditBlock}
              className="mb-4 space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)]/70 p-3.5"
            >
              <p className="text-[12px] font-semibold text-[var(--accent-brand-text)]">
                Editing activity
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => {
                    setEditTitle(e.target.value);
                    if (editError) setEditError('');
                  }}
                  aria-label="Edit activity title"
                  className="planner-input h-9 bg-[var(--bg-surface)] py-0 text-[13.5px] sm:col-span-6"
                />
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => {
                    setEditDate(e.target.value);
                    if (editError) setEditError('');
                  }}
                  aria-label="Edit activity date"
                  className="planner-input h-9 bg-[var(--bg-surface)] py-0 font-mono text-[12.5px] tabular-nums sm:col-span-3"
                />
                <select
                  value={editColor}
                  onChange={(e) => setEditColor(e.target.value as PastelColor)}
                  aria-label="Edit activity color"
                  className="planner-input h-9 bg-[var(--bg-surface)] py-0 text-[12.5px] sm:col-span-3"
                >
                  <option value="sky">Blue</option>
                  <option value="lavender">Lavender</option>
                  <option value="mint">Mint</option>
                  <option value="pink">Pink</option>
                  <option value="honey">Cream</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="dp-edit-start"
                    className="text-[12px] font-medium text-[var(--text-secondary)]"
                  >
                    Start
                  </label>
                  <input
                    id="dp-edit-start"
                    type="time"
                    value={editStartTime}
                    onChange={(e) => {
                      setEditStartTime(e.target.value);
                      if (editError) setEditError('');
                    }}
                    className="planner-input h-8.5 w-auto bg-[var(--bg-surface)] py-0 px-2.5 font-mono text-[12.5px] tabular-nums"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="dp-edit-end"
                    className="text-[12px] font-medium text-[var(--text-secondary)]"
                  >
                    End
                  </label>
                  <input
                    id="dp-edit-end"
                    type="time"
                    value={editEndTime}
                    onChange={(e) => {
                      setEditEndTime(e.target.value);
                      if (editError) setEditError('');
                    }}
                    className="planner-input h-8.5 w-auto bg-[var(--bg-surface)] py-0 px-2.5 font-mono text-[12.5px] tabular-nums"
                  />
                </div>
                <div className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBlockId(null);
                      setEditError('');
                    }}
                    className="planner-btn planner-btn-secondary h-8.5 px-3 text-[12.5px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="planner-btn planner-btn-primary h-8.5 px-3.5 text-[12.5px]"
                  >
                    Save changes
                  </button>
                </div>
              </div>
              {editError && (
                <p
                  role="alert"
                  className="text-[12px] font-medium text-[var(--semantic-danger-text)]"
                >
                  {editError}
                </p>
              )}
            </form>
          )}

          {/* Activities Content */}
          {dayActivities.length === 0 ? (
            <EmptyState
              compact
              title={`No activities scheduled for ${relativeTag?.toLowerCase() ?? formatReadableDate(selectedDate, true)}`}
              description="Add a timed activity above to see it on your 5 AM – 12 AM schedule."
            />
          ) : viewMode === 'list' ? (
            <ul className="view-enter divide-y divide-[var(--divider)]">
              {dayActivities.map((b) => {
                const st = PASTEL_STYLES[b.color];
                const startMin = parseTimeToMinutes(b.time) ?? 9 * 60;
                const durMin = parseDurationMinutes(b.duration);
                const endLabel = formatTime12h(minutesToTime24(Math.min(1440, startMin + durMin)));
                return (
                  <li
                    key={b.id}
                    className="group -mx-2 flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] px-2 py-3.5 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-canvas)] sm:flex-nowrap"
                  >
                    <span className="w-[132px] shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                      {formatTime12h(b.time)} – {endLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleTimeBlock(b.id)}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-[var(--duration-fast)] active:scale-[0.94] ${
                        b.done
                          ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-brand)]'
                      }`}
                      aria-label={b.done ? `Mark ${b.title} incomplete` : `Complete ${b.title}`}
                    >
                      {b.done && <Check className="h-3.5 w-3.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-[14px] font-medium ${
                          b.done
                            ? 'text-[var(--text-muted)] line-through'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {b.title}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                        <span className={`h-2 w-2 rounded-full ${st.dot}`} aria-hidden="true" />
                        <span className="font-mono tabular-nums">{formatDurationCompact(durMin)}</span>
                        {b.done && (
                          <>
                            <span className="text-[var(--text-separator)]" aria-hidden="true">·</span>
                            <span className="text-[var(--semantic-success-text)]">Done</span>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditBlock(b)}
                        aria-label={`Edit ${b.title}`}
                        title="Edit activity"
                        className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {confirmDeleteId === b.id ? (
                        <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--semantic-danger-soft)] px-2.5 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              deleteTimeBlock(b.id);
                              setConfirmDeleteId(null);
                            }}
                            className="text-[11.5px] font-semibold text-[var(--semantic-danger-text)]"
                          >
                            Yes
                          </button>
                          <span className="text-[11px] text-[var(--text-faint)]">/</span>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[11.5px] text-[var(--text-secondary)]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(b.id)}
                          aria-label={`Delete ${b.title}`}
                          title="Delete activity"
                          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)] active:scale-[0.96]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="view-enter space-y-3">
              {/* Legacy activities ending before 5 AM */}
              {earlyBlocks.length > 0 && (
                <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <p className="mb-2 text-[11.5px] font-medium text-[var(--text-muted)]">
                    Earlier than 5:00 AM
                  </p>
                  <div className="space-y-2">
                    {earlyBlocks.map(({ block, startMin, durationMin }) => {
                      const st = PASTEL_STYLES[block.color];
                      const endLabel = formatTime12h(minutesToTime24(startMin + durationMin));
                      return (
                        <div
                          key={block.id}
                          className={`flex items-center gap-2.5 rounded-[var(--radius-md)] border px-3 py-2 ${st.softBg} ${st.borderSoft}`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleTimeBlock(block.id)}
                            aria-label={block.done ? `Mark ${block.title} incomplete` : `Complete ${block.title}`}
                            className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition-colors duration-[var(--duration-fast)] ${
                              block.done
                                ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                                : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                            }`}
                          >
                            {block.done && <Check className="h-3 w-3" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-[13px] font-medium ${
                                block.done ? 'text-[var(--text-muted)] line-through' : st.softText
                              }`}
                            >
                              {block.title}
                            </p>
                            <p className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                              {formatTime12h(block.time)} – {endLabel} ({formatDurationCompact(durationMin)})
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => startEditBlock(block)}
                            aria-label={`Edit ${block.title}`}
                            className="rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]/70"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(block.id)}
                            aria-label={`Delete ${block.title}`}
                            className="rounded-[var(--radius-sm)] p-1 text-[var(--semantic-danger-text)] hover:bg-[var(--bg-surface)]/70"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 5 AM – 12 AM Hourly Timeline Grid */}
              <div className="relative overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70">
                <div
                  className="relative w-full"
                  style={{ height: `${(TIMELINE_END_HOUR - TIMELINE_START_HOUR) * HOUR_HEIGHT_PX + 24}px` }}
                >
                  {/* Hour gridlines & labels */}
                  {TIMELINE_HOURS.map((hour, idx) => {
                    const top = idx * HOUR_HEIGHT_PX + 10;
                    const isLast = hour === TIMELINE_END_HOUR;
                    return (
                      <div
                        key={hour}
                        className="pointer-events-none absolute inset-x-0 flex items-start"
                        style={{ top: `${top}px` }}
                      >
                        <span className="w-13 shrink-0 -translate-y-1.5 pr-2 text-right font-mono text-[10.5px] leading-none text-[var(--text-muted)] tabular-nums sm:w-16 sm:pr-3 sm:text-[11px]">
                          {formatHourGutter(hour)}
                        </span>
                        <div className="relative flex-1">
                          <div className="border-t border-[var(--border-hairline)]" />
                          {!isLast && (
                            <div
                              className="border-t border-dashed border-[var(--divider)]"
                              style={{ marginTop: `${HOUR_HEIGHT_PX / 2 - 1}px` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Positioned Activity Cards Layer */}
                  <div className="absolute top-[10px] right-2 bottom-[14px] left-13 sm:right-3 sm:left-16">
                    {positioned.map(({ block, startMin, endMin, durationMin, column, totalColumns }) => {
                      const st = PASTEL_STYLES[block.color];
                      const clampedStart = Math.max(TIMELINE_START_MIN, startMin);
                      const clampedEnd = Math.min(TIMELINE_END_MIN, endMin);
                      const topPx = ((clampedStart - TIMELINE_START_MIN) / 60) * HOUR_HEIGHT_PX;
                      const rawHeight = ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT_PX;
                      const heightPx = Math.max(38, rawHeight - 2);
                      const leftPct = (column / totalColumns) * 100;
                      const widthPct = 100 / totalColumns;
                      const endLabel = formatTime12h(minutesToTime24(Math.min(1440, endMin)));
                      const compact = heightPx < 54;
                      const isDeleting = confirmDeleteId === block.id;
                      const isOverlapping = totalColumns > 1;

                      return (
                        <div
                          key={block.id}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                          className={`group absolute flex min-w-0 flex-col justify-between overflow-hidden rounded-[var(--radius-md)] border px-2.5 py-1.5 transition-shadow duration-[var(--duration-fast)] hover:z-20 hover:shadow-[var(--shadow-card)] ${st.softBg} ${st.borderSoft} ${
                            isOverlapping ? 'ring-1 ring-[var(--border-strong)]/25' : ''
                          } ${block.done ? 'opacity-70' : ''}`}
                        >
                          <div className="flex min-w-0 items-start gap-2">
                            <button
                              type="button"
                              onClick={() => toggleTimeBlock(block.id)}
                              aria-label={block.done ? `Mark ${block.title} incomplete` : `Complete ${block.title}`}
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors duration-[var(--duration-fast)] active:scale-[0.94] ${
                                block.done
                                  ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)]/85 hover:border-[var(--accent-brand)]'
                              }`}
                            >
                              {block.done && <Check className="h-3 w-3" />}
                            </button>

                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-[12.5px] font-semibold leading-tight sm:text-[13px] ${
                                  block.done
                                    ? 'text-[var(--text-muted)] line-through'
                                    : st.softText
                                }`}
                              >
                                {block.title}
                              </p>
                              {!compact && (
                                <p className="mt-0.5 truncate font-mono text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                                  {formatTime12h(block.time)} – {endLabel} · {formatDurationCompact(durationMin)}
                                  {isOverlapping ? ' · Overlap' : ''}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-0.5">
                              {isDeleting ? (
                                <div className="flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface)]/95 px-1.5 py-0.5 text-[10.5px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      deleteTimeBlock(block.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="font-semibold text-[var(--semantic-danger-text)]"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-[var(--text-secondary)]"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditBlock(block)}
                                    aria-label={`Edit ${block.title}`}
                                    title="Edit activity"
                                    className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-surface)]/75 hover:text-[var(--text-primary)]"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(block.id)}
                                    aria-label={`Delete ${block.title}`}
                                    title="Delete activity"
                                    className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-surface)]/75 hover:text-[var(--semantic-danger-text)]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {compact && (
                            <p className="truncate pl-6 font-mono text-[10px] leading-none text-[var(--text-secondary)] tabular-nums">
                              {formatTime12h(block.time)} – {endLabel}
                            </p>
                          )}
                        </div>
                      );
                    })}

                    {/* Current Time Indicator (only when viewing today) */}
                    {showCurrentTimeLine && (
                      <div
                        className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
                        style={{ top: `${currentTimeTopPx}px` }}
                        aria-label={`Current time ${currentTimeLabel}`}
                      >
                        <span className="-ml-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--semantic-danger)] ring-2 ring-[var(--bg-canvas)]" />
                        <div className="h-[1.5px] w-full bg-[var(--semantic-danger)]" />
                        <span className="ml-1 shrink-0 rounded-[var(--radius-sm)] bg-[var(--semantic-danger)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-white tabular-nums">
                          {currentTimeLabel}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Right: Main Intention + Tasks for Selected Date */}
        <div className="space-y-5 lg:col-span-4">
          <Card>
            <CardHeader
              title="Main intention"
              subtitle="Updates your dashboard greeting subtitle"
            />
            <div className="space-y-2.5">
              <input
                type="text"
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveFocus();
                }}
                aria-label="Daily main intention"
                placeholder="One focus that makes today feel complete..."
                className="planner-input text-[13.5px]"
              />
              <button
                type="button"
                onClick={handleSaveFocus}
                className={`planner-btn h-9.5 w-full ${
                  focusSaved
                    ? 'border border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)]'
                    : 'planner-btn-secondary'
                }`}
              >
                {focusSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Saved
                  </>
                ) : (
                  'Save focus'
                )}
              </button>
            </div>
          </Card>

          <Card>
            <CardHeader
              title={`Tasks due ${relativeTag?.toLowerCase() ?? formatReadableDate(selectedDate, false)}`}
              subtitle="Linked from Task Manager"
              action={
                onOpenNewTask && (
                  <button
                    type="button"
                    onClick={onOpenNewTask}
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent-brand-text)] transition-colors duration-[var(--duration-fast)] hover:underline whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </button>
                )
              }
            />
            {selectedDateTasks.length === 0 ? (
              <EmptyState
                compact
                actionVariant="secondary"
                title={`No tasks due ${relativeTag?.toLowerCase() ?? 'on this date'}`}
                description="Tasks scheduled for this date appear right beside your timeline."
                actionLabel={onOpenNewTask ? 'Add task' : undefined}
                onAction={onOpenNewTask}
              />
            ) : (
              <ul className="divide-y divide-[var(--divider)]">
                {selectedDateTasks.map((t) => (
                  <li key={t.id} className="group flex items-start gap-3 py-3 first:pt-1 last:pb-1">
                    <button
                      type="button"
                      onClick={() => toggleTask(t.id)}
                      aria-label={t.completed ? `Mark ${t.title} incomplete` : `Complete ${t.title}`}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-[var(--duration-fast)] active:scale-[0.94] ${
                        t.completed
                          ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-brand)]'
                      }`}
                    >
                      {t.completed && <Check className="h-3.5 w-3.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[13.5px] font-medium leading-snug ${
                          t.completed
                            ? 'text-[var(--text-muted)] line-through'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {t.title}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                        {t.priority} priority
                        {t.dueTime ? (
                          <>
                            <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatTime12h(t.dueTime)}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-65 sm:transition-opacity sm:duration-[var(--duration-fast)] sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      {onEditTask && (
                        <button
                          type="button"
                          onClick={() => onEditTask(t)}
                          aria-label={`Edit ${t.title}`}
                          title="Edit task"
                          className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteTask(t.id)}
                        aria-label={`Delete ${t.title}`}
                        title="Delete task"
                        className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}

/* 2. Goals */
export function GoalsView() {
  const { state, todayISO, addGoal, updateGoal, updateGoalProgress, deleteGoal } = usePlanner();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Personal');
  const [targetDate, setTargetDate] = useState('2027-06-30');
  const [color, setColor] = useState<PastelColor>('lavender');
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('Personal');
  const [editDate, setEditDate] = useState('2027-06-30');
  const [editProgress, setEditProgress] = useState(0);
  const [editColor, setEditColor] = useState<PastelColor>('lavender');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const goalAnalytics = useMemo(
    () => computeGoalAnalytics(state.goals, todayISO),
    [state.goals, todayISO]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a goal title.');
      return;
    }
    addGoal(title.trim(), category, targetDate || '2027-12-31', color);
    setTitle('');
    setError('');
  };

  const startEdit = (goal: (typeof state.goals)[number]) => {
    setEditingId(goal.id);
    setEditTitle(goal.title);
    setEditCategory(goal.category);
    setEditDate(goal.targetDate);
    setEditProgress(goal.progress);
    setEditColor(goal.color);
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editTitle.trim()) return;
    updateGoal(editingId, {
      title: editTitle.trim(),
      category: editCategory,
      targetDate: editDate || '2027-12-31',
      progress: editProgress,
      color: editColor,
    });
    setEditingId(null);
  };

  const avgPct = Math.round(goalAnalytics.averageProgress);

  return (
    <PageContainer size="default">
      <WorkspaceHeader
        editorial
        eyebrow="2027 Horizon"
        title="Goals"
        description="Long-horizon milestones measured in gentle, steady percentage steps."
      />

      {/* Unified hairline-divided goal analytics strip (reuses computeGoalAnalytics) */}
      <section
        aria-label="Goals overview"
        className="planner-card grid grid-cols-1 divide-y divide-[var(--divider)] overflow-hidden p-0 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x"
      >
        <div className="px-5 py-4 sm:border-b sm:border-r sm:border-[var(--divider)] sm:px-6 sm:py-5 lg:border-b-0 lg:border-r-0">
          <p className="text-[12.5px] font-medium text-[var(--text-muted)]">Total goals</p>
          <p className="mt-1.5 font-mono text-[26px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums">
            {goalAnalytics.totalGoals}
          </p>
          <p className="mt-2 text-[12px] text-[var(--text-muted)]">
            Across {goalAnalytics.byCategory.length}{' '}
            {goalAnalytics.byCategory.length === 1 ? 'category' : 'categories'}
          </p>
        </div>

        <div className="px-5 py-4 sm:border-b sm:border-[var(--divider)] sm:px-6 sm:py-5 lg:border-b-0">
          <p className="text-[12.5px] font-medium text-[var(--text-muted)]">Active</p>
          <p className="mt-1.5 font-mono text-[26px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums">
            {goalAnalytics.activeGoals}
          </p>
          <p
            className={`mt-2 text-[12px] ${
              goalAnalytics.overdueGoals > 0
                ? 'text-[var(--semantic-warning-text)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {goalAnalytics.overdueGoals > 0
              ? `${goalAnalytics.overdueGoals} past target date`
              : 'All within target window'}
          </p>
        </div>

        <div className="px-5 py-4 sm:border-r sm:border-[var(--divider)] sm:px-6 sm:py-5 lg:border-r-0">
          <p className="text-[12.5px] font-medium text-[var(--text-muted)]">Completed</p>
          <p
            className={`mt-1.5 font-mono text-[26px] font-semibold leading-none tracking-tight tabular-nums ${
              goalAnalytics.completedGoals > 0
                ? 'text-[var(--semantic-success-text)]'
                : 'text-[var(--text-primary)]'
            }`}
          >
            {goalAnalytics.completedGoals}
          </p>
          <p className="mt-2 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
            {Math.round(goalAnalytics.completionRate)}% completion rate
          </p>
        </div>

        <div className="px-5 py-4 sm:px-6 sm:py-5">
          <p className="text-[12.5px] font-medium text-[var(--text-muted)]">Average progress</p>
          <p className="mt-1.5 font-mono text-[26px] font-semibold leading-none tracking-tight text-[var(--accent-brand-text)] tabular-nums">
            {avgPct}%
          </p>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="dashboard-bar-fill h-full rounded-full bg-[var(--accent-brand)]"
              style={{ width: `${avgPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Quick creation surface */}
      <Card className="p-4 sm:p-5">
        <form onSubmit={handleAdd} className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <label htmlFor="new-goal-title" className="sr-only">
              Goal title
            </label>
            <input
              id="new-goal-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="Add a 2027 goal..."
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'new-goal-title-error' : undefined}
              className="planner-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:flex lg:shrink-0 lg:items-center">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Goal category"
              className="planner-input lg:w-[132px]"
            >
              <option>Personal</option>
              <option>Learning</option>
              <option>Health</option>
              <option>Finance</option>
              <option>Reading</option>
              <option>Travel</option>
            </select>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              aria-label="Goal target date"
              className="planner-input font-mono text-[13px] tabular-nums lg:w-[152px]"
            />
            <select
              value={color}
              onChange={(e) => setColor(e.target.value as PastelColor)}
              aria-label="Goal color"
              className="planner-input col-span-2 sm:col-span-1 lg:w-[120px]"
            >
              <option value="lavender">Lavender</option>
              <option value="sky">Blue</option>
              <option value="mint">Mint</option>
              <option value="pink">Pink</option>
              <option value="honey">Cream</option>
            </select>
          </div>

          <button
            type="submit"
            className="planner-btn planner-btn-primary w-full whitespace-nowrap lg:w-auto"
          >
            <Plus className="h-4 w-4" />
            Add goal
          </button>
        </form>
        {error && (
          <p
            id="new-goal-title-error"
            role="alert"
            className="mt-2 text-[12px] text-[var(--semantic-danger-text)]"
          >
            {error}
          </p>
        )}
      </Card>

      {state.goals.length === 0 ? (
        <Card>
          <EmptyState
            compact
            title="No 2027 goals yet"
            description="Add your first milestone above to track progress throughout the year."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5">
          {state.goals.map((goal) => {
            const st = PASTEL_STYLES[goal.color];
            const isCompleted = goal.progress >= 100;
            const isOverdue =
              !isCompleted &&
              isValidAnalyticsISODate(goal.targetDate) &&
              goal.targetDate.trim() < todayISO;

            if (editingId === goal.id) {
              return (
                <Card key={goal.id} className="overflow-hidden p-0">
                  <div className="h-[3px] w-full" style={{ backgroundColor: st.barHex }} />
                  <form onSubmit={handleSaveEdit} className="space-y-3.5 p-5 sm:p-6">
                    <div>
                      <label
                        htmlFor={`edit-goal-title-${goal.id}`}
                        className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                      >
                        Goal title
                      </label>
                      <input
                        id={`edit-goal-title-${goal.id}`}
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        aria-label="Edit goal title"
                        className="planner-input"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`edit-goal-category-${goal.id}`}
                          className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                        >
                          Category
                        </label>
                        <select
                          id={`edit-goal-category-${goal.id}`}
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value)}
                          aria-label="Edit goal category"
                          className="planner-input"
                        >
                          <option>Personal</option>
                          <option>Learning</option>
                          <option>Health</option>
                          <option>Finance</option>
                          <option>Reading</option>
                          <option>Travel</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-goal-color-${goal.id}`}
                          className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                        >
                          Accent color
                        </label>
                        <select
                          id={`edit-goal-color-${goal.id}`}
                          value={editColor}
                          onChange={(e) => setEditColor(e.target.value as PastelColor)}
                          aria-label="Edit goal color"
                          className="planner-input"
                        >
                          <option value="lavender">Lavender</option>
                          <option value="sky">Blue</option>
                          <option value="mint">Mint</option>
                          <option value="pink">Pink</option>
                          <option value="honey">Cream</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`edit-goal-date-${goal.id}`}
                          className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                        >
                          Target date
                        </label>
                        <input
                          id={`edit-goal-date-${goal.id}`}
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          aria-label="Edit target date"
                          className="planner-input font-mono text-[13px] tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-goal-progress-${goal.id}`}
                          className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                        >
                          Progress (%)
                        </label>
                        <input
                          id={`edit-goal-progress-${goal.id}`}
                          type="number"
                          min={0}
                          max={100}
                          value={editProgress}
                          onChange={(e) =>
                            setEditProgress(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                          }
                          aria-label="Edit goal progress percent"
                          className="planner-input font-mono text-[13px] tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="pt-0.5">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={editProgress}
                        onChange={(e) => setEditProgress(Number(e.target.value))}
                        aria-label="Progress slider"
                        className="w-full cursor-pointer accent-[var(--accent-brand)]"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-[var(--divider)] pt-3.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="planner-btn planner-btn-secondary"
                      >
                        Cancel
                      </button>
                      <button type="submit" className="planner-btn planner-btn-primary">
                        Save
                      </button>
                    </div>
                  </form>
                </Card>
              );
            }

            return (
              <Card
                key={goal.id}
                className="group flex flex-col overflow-hidden p-0 transition-shadow hover:shadow-[var(--shadow-popover)]"
              >
                <div className="h-[3px] w-full" style={{ backgroundColor: st.barHex }} />

                <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-y-0.5 text-[12px] text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`} />
                          {goal.category}
                        </span>
                        <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          Target {formatReadableDate(goal.targetDate)}
                        </span>
                        {isCompleted && (
                          <>
                            <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-medium text-[var(--semantic-success-text)]">
                              Completed
                            </span>
                          </>
                        )}
                        {isOverdue && (
                          <>
                            <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-medium text-[var(--semantic-warning-text)]">
                              Past target
                            </span>
                          </>
                        )}
                      </p>
                      <h2 className="mt-1.5 text-[16.5px] font-semibold leading-snug tracking-tight text-[var(--text-primary)]">
                        {goal.title}
                      </h2>
                    </div>

                    <div className="flex shrink-0 items-center gap-0.5">
                      {confirmDeleteId === goal.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              deleteGoal(goal.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--semantic-danger-text)] transition-colors hover:brightness-[0.97]"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-[var(--radius-sm)] px-2 py-1 text-[12px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-0.5 opacity-75 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => startEdit(goal)}
                            aria-label={`Edit ${goal.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(goal.id)}
                            aria-label={`Delete ${goal.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-5">
                    <div className="mb-2 flex items-end justify-between gap-3">
                      <span
                        className={`font-mono text-[22px] font-semibold leading-none tabular-nums ${
                          isCompleted
                            ? 'text-[var(--semantic-success-text)]'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {goal.progress}%
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateGoalProgress(goal.id, goal.progress - 5)}
                          disabled={goal.progress <= 0}
                          aria-label={`Decrease ${goal.title} progress by 5 percent`}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-[12px] font-medium text-[var(--text-secondary)] tabular-nums transition-all hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          −5%
                        </button>
                        <button
                          type="button"
                          onClick={() => updateGoalProgress(goal.id, goal.progress + 5)}
                          disabled={goal.progress >= 100}
                          aria-label={`Increase ${goal.title} progress by 5 percent`}
                          className="rounded-[var(--radius-sm)] border border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] px-2.5 py-1 font-mono text-[12px] font-medium text-[var(--accent-brand-text)] tabular-nums transition-all hover:brightness-[0.97] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          +5%
                        </button>
                      </div>
                    </div>

                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="dashboard-bar-fill h-full rounded-full"
                        style={{ width: `${goal.progress}%`, backgroundColor: st.barHex }}
                      />
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}

/* 3. Study Planner */
export function StudyPlannerView() {
  const { state, updateStudyHours, addStudySubject, updateStudySubject, deleteStudySubject } =
    usePlanner();
  const [subject, setSubject] = useState('');
  const [target, setTarget] = useState(5);
  const [color, setColor] = useState<PastelColor>('mint');
  const [error, setError] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editTarget, setEditTarget] = useState(5);
  const [editColor, setEditColor] = useState<PastelColor>('mint');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) {
      setError('Please enter a subject or skill name.');
      return;
    }
    const safeTarget = Math.max(1, Math.min(100, Number(target) || 5));
    addStudySubject(subject.trim(), safeTarget, color);
    setSubject('');
    setError('');
  };

  const startEdit = (item: (typeof state.studySubjects)[number]) => {
    setEditingId(item.id);
    setEditSubject(item.subject);
    setEditTarget(item.targetHours);
    setEditColor(item.color);
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editSubject.trim()) return;
    updateStudySubject(editingId, {
      subject: editSubject.trim(),
      targetHours: Math.max(1, Math.min(100, Number(editTarget) || 5)),
      color: editColor,
    });
    setEditingId(null);
  };

  const totalLogged = state.studySubjects.reduce((sum, s) => sum + s.hours, 0);
  const totalTarget = state.studySubjects.reduce((sum, s) => sum + s.targetHours, 0);
  const totalPct = totalTarget > 0 ? Math.min(100, Math.round((totalLogged / totalTarget) * 100)) : 0;

  return (
    <PageContainer size="default">
      <WorkspaceHeader
        editorial
        eyebrow="Focus & Learning"
        title="Study Planner"
        description="Run focused Pomodoro sessions and track weekly progress across your subjects."
      />

      {/* Primary Visual Focus: Pomodoro Timer & Session History */}
      <PomodoroTimer />

      {/* Subjects & Weekly Hour Targets */}
      <section aria-label="Study subjects" className="space-y-4 pt-2">
        <div>
          <h2 className="text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">
            Subjects
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
            Weekly hour targets updated automatically by Pomodoro sessions or manual adjustments.
          </p>
        </div>

        {/* Unified hairline-divided subjects summary strip */}
        <div className="planner-card grid grid-cols-3 divide-x divide-[var(--divider)] overflow-hidden p-0">
          <div className="px-4 py-4 sm:px-6 sm:py-5">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Subjects</p>
            <p className="mt-1 font-mono text-[22px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[24px]">
              {state.studySubjects.length}
            </p>
          </div>
          <div className="px-4 py-4 sm:px-6 sm:py-5">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Logged / Target</p>
            <p className="mt-1 font-mono text-[18px] font-semibold leading-none tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[24px]">
              {totalLogged.toFixed(1)}
              <span className="ml-0.5 text-[13px] font-normal text-[var(--text-faint)] sm:text-[16px]">
                /{totalTarget}h
              </span>
            </p>
          </div>
          <div className="px-4 py-4 sm:px-6 sm:py-5">
            <p className="text-[12px] font-medium text-[var(--text-muted)]">Weekly progress</p>
            <p className="mt-1 font-mono text-[22px] font-semibold leading-none tracking-tight text-[var(--semantic-success-text)] tabular-nums sm:text-[24px]">
              {totalPct}%
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                className="dashboard-bar-fill h-full rounded-full bg-[var(--semantic-success)]"
                style={{ width: `${totalPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Add Subject Surface */}
        <Card className="p-4 sm:p-5">
          <form onSubmit={handleAdd} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <label htmlFor="new-study-subject" className="sr-only">
                Subject or skill name
              </label>
              <input
                id="new-study-subject"
                type="text"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  if (error) setError('');
                }}
                placeholder="New subject or skill..."
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'new-study-subject-error' : undefined}
                className="planner-input"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:shrink-0 sm:items-center">
              <input
                type="number"
                min={1}
                max={100}
                value={target}
                onChange={(e) => setTarget(Number(e.target.value))}
                aria-label="Weekly target hours"
                title="Weekly target hours"
                className="planner-input font-mono text-[13px] tabular-nums sm:w-[92px]"
              />
              <select
                value={color}
                onChange={(e) => setColor(e.target.value as PastelColor)}
                aria-label="Subject color"
                className="planner-input sm:w-[120px]"
              >
                <option value="mint">Mint</option>
                <option value="lavender">Lavender</option>
                <option value="sky">Blue</option>
                <option value="pink">Pink</option>
                <option value="honey">Cream</option>
              </select>
            </div>

            <button
              type="submit"
              className="planner-btn planner-btn-primary w-full whitespace-nowrap sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              Add subject
            </button>
          </form>
          {error && (
            <p
              id="new-study-subject-error"
              role="alert"
              className="mt-2 text-[12px] text-[var(--semantic-danger-text)]"
            >
              {error}
            </p>
          )}
        </Card>

        {state.studySubjects.length === 0 ? (
          <Card>
            <EmptyState
              compact
              title="No study subjects yet"
              description="Add a subject above to start logging weekly hours or auto-log Pomodoro sessions."
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5">
            {state.studySubjects.map((s) => {
              const pct =
                s.targetHours > 0 ? Math.min(100, Math.round((s.hours / s.targetHours) * 100)) : 0;
              const st = PASTEL_STYLES[s.color];
              const isMet = pct >= 100;

              if (editingId === s.id) {
                return (
                  <Card key={s.id} className="overflow-hidden p-0">
                    <div className="h-[3px] w-full" style={{ backgroundColor: st.barHex }} />
                    <form onSubmit={handleSaveEdit} className="space-y-3.5 p-5 sm:p-6">
                      <div>
                        <label
                          htmlFor={`edit-subject-name-${s.id}`}
                          className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                        >
                          Subject name
                        </label>
                        <input
                          id={`edit-subject-name-${s.id}`}
                          type="text"
                          value={editSubject}
                          onChange={(e) => setEditSubject(e.target.value)}
                          aria-label="Edit subject name"
                          className="planner-input"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor={`edit-subject-target-${s.id}`}
                            className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                          >
                            Weekly target (h)
                          </label>
                          <input
                            id={`edit-subject-target-${s.id}`}
                            type="number"
                            min={1}
                            max={100}
                            value={editTarget}
                            onChange={(e) => setEditTarget(Number(e.target.value))}
                            aria-label="Edit weekly target hours"
                            className="planner-input font-mono text-[13px] tabular-nums"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-subject-color-${s.id}`}
                            className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]"
                          >
                            Accent color
                          </label>
                          <select
                            id={`edit-subject-color-${s.id}`}
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value as PastelColor)}
                            aria-label="Edit subject color"
                            className="planner-input"
                          >
                            <option value="mint">Mint</option>
                            <option value="lavender">Lavender</option>
                            <option value="sky">Blue</option>
                            <option value="pink">Pink</option>
                            <option value="honey">Cream</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 border-t border-[var(--divider)] pt-3.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="planner-btn planner-btn-secondary"
                        >
                          Cancel
                        </button>
                        <button type="submit" className="planner-btn planner-btn-primary">
                          Save
                        </button>
                      </div>
                    </form>
                  </Card>
                );
              }

              return (
                <Card
                  key={s.id}
                  className="group overflow-hidden p-0 transition-shadow hover:shadow-[var(--shadow-popover)]"
                >
                  <div className="h-[3px] w-full" style={{ backgroundColor: st.barHex }} />

                  <div className="p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${st.dot}`} />
                        <h3 className="truncate text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
                          {s.subject}
                        </h3>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {confirmDeleteId === s.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                deleteStudySubject(s.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--semantic-danger-text)] transition-colors hover:brightness-[0.97]"
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-[var(--radius-sm)] px-2 py-1 text-[12px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => startEdit(s)}
                              aria-label={`Edit ${s.subject}`}
                              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(s.id)}
                              aria-label={`Delete ${s.subject}`}
                              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex items-baseline justify-between gap-2">
                      <span className="font-mono text-[14px] font-semibold text-[var(--text-primary)] tabular-nums">
                        {s.hours.toFixed(1)}
                        <span className="ml-0.5 font-normal text-[var(--text-muted)]">
                          / {s.targetHours}h
                        </span>
                      </span>
                      <span
                        className={`font-mono text-[12.5px] font-semibold tabular-nums ${
                          isMet ? 'text-[var(--semantic-success-text)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>

                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="dashboard-bar-fill h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: st.barHex }}
                      />
                    </div>

                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateStudyHours(s.id, -0.5)}
                        disabled={s.hours <= 0}
                        aria-label={`Subtract 0.5 hours from ${s.subject}`}
                        className="inline-flex h-8.5 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 font-mono text-[12.5px] font-medium text-[var(--text-secondary)] tabular-nums transition-all hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Minus className="h-3.5 w-3.5" /> 0.5h
                      </button>
                      <button
                        type="button"
                        onClick={() => updateStudyHours(s.id, 0.5)}
                        aria-label={`Add 0.5 hours to ${s.subject}`}
                        className="inline-flex h-8.5 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] px-3 font-mono text-[12.5px] font-medium text-[var(--accent-brand-text)] tabular-nums transition-all hover:brightness-[0.97] active:scale-[0.96]"
                      >
                        <Plus className="h-3.5 w-3.5" /> 0.5h
                      </button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </PageContainer>
  );
}

/* 4. Statistics / Analytics Hub */
export function StatisticsView() {
  return <AnalyticsHubView />;
}
