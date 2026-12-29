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
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PastelColor, TaskItem, TimeBlock } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  addDaysISO,
  formatDurationCompact,
  formatDurationLabel,
  formatReadableDate,
  formatTime12h,
  getDayShortLabel,
  getLastNDays,
  isValidISODate,
  minutesToTime24,
  parseDurationMinutes,
  parseTimeToMinutes,
} from '../utils/dateUtils';
import { Card, CardHeader, EmptyState } from '../components/ui/Card';
import { PomodoroTimer } from '../components/study/PomodoroTimer';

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
    <div className="view-enter mx-auto max-w-[1140px] space-y-6">
      {/* Header + Date Selector */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
              Daily Planner
            </h1>
            <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
              Plan any day into focused hourly blocks from 5 AM to 12 AM.
            </p>
          </div>
          {loadingDate && (
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#735BC4] dark:text-[#B9A7F8]" />
              Loading day...
            </span>
          )}
        </div>

        {/* Date Selector Bar */}
        <Card className="p-4 sm:p-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigateToDate(addDaysISO(selectedDate, -1))}
                aria-label="Previous day"
                title="Previous day"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <input
                type="date"
                value={dateInput}
                onChange={(e) => handleDateInputChange(e.target.value)}
                aria-label="Select planner date"
                className={`h-9 min-w-[148px] rounded-xl border bg-[#FAF9F6] px-3 font-mono text-[13px] text-[#1E1B2E] focus:outline-none dark:bg-[#13141B] dark:text-[#F2F0F7] ${
                  dateError
                    ? 'border-[#C0567E]'
                    : isToday
                      ? 'border-[#735BC4] dark:border-[#9E8CE8]'
                      : 'border-[#E6E2D8] dark:border-[#2C2F40]'
                }`}
              />

              <button
                type="button"
                onClick={() => navigateToDate(addDaysISO(selectedDate, 1))}
                aria-label="Next day"
                title="Next day"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => navigateToDate(todayISO)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                  isToday
                    ? 'bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                    : 'border border-[#E6E2D8] bg-[#FAF9F6] text-[#5B556B] hover:bg-[#EFEBF9] hover:text-[#4C3696] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8] dark:hover:bg-[#2A2542] dark:hover:text-[#DCD3FC]'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Today
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 md:justify-end">
              <span className="font-display text-[15px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                {formatFullDateHeading(selectedDate)}
              </span>
              {relativeTag && (
                <span
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ${
                    isToday
                      ? 'bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                      : 'bg-[#F2F0EA] text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]'
                  }`}
                >
                  {relativeTag}
                </span>
              )}
            </div>
          </div>
          {dateError && (
            <p role="alert" className="mt-2 text-[12px] font-medium text-[#A13E65] dark:text-[#F4B8CE]">
              {dateError}
            </p>
          )}
          {dateLoadError && (
            <p role="alert" className="mt-2 text-[12px] font-medium text-[#A13E65] dark:text-[#F4B8CE]">
              {dateLoadError}
            </p>
          )}
        </Card>
      </div>

      {/* Daily Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="planner-card p-4">
          <p className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Planned hours</p>
          <p className="mt-1 font-mono text-[20px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {formatDurationCompact(summary.plannedMinutes)}
          </p>
        </div>
        <div className="planner-card p-4">
          <p className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Completed hours</p>
          <p className="mt-1 font-mono text-[20px] font-semibold text-[#2F8D6A] tabular-nums dark:text-[#9BE0C4]">
            {formatDurationCompact(summary.completedMinutes)}
          </p>
        </div>
        <div className="planner-card p-4">
          <p className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Remaining hours</p>
          <p className="mt-1 font-mono text-[20px] font-semibold text-[#3F7FB8] tabular-nums dark:text-[#A9D1F5]">
            {formatDurationCompact(summary.remainingMinutes)}
          </p>
        </div>
        <div className="planner-card p-4">
          <p className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Activities</p>
          <p className="mt-1 font-mono text-[20px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {summary.completedCount} / {summary.totalCount}
          </p>
        </div>
        <div className="planner-card col-span-2 p-4 sm:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">Completion</p>
            <span className="font-mono text-[13px] font-semibold text-[#735BC4] tabular-nums dark:text-[#CFC3FA]">
              {summary.completionPct}%
            </span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
            <div
              className="h-full rounded-full bg-[#735BC4] transition-all duration-300"
              style={{ width: `${summary.completionPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Add Activity + Timeline / List */}
        <Card className="min-w-0 lg:col-span-8">
          <CardHeader
            title={`Schedule for ${relativeTag ?? formatReadableDate(selectedDate, true)}`}
            subtitle="5:00 AM – 12:00 AM hourly timeline"
            action={
              <div className="inline-flex items-center rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] p-0.5 dark:border-[#2C2F40] dark:bg-[#13141B]">
                <button
                  type="button"
                  onClick={() => setViewMode('timeline')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    viewMode === 'timeline'
                      ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                      : 'text-[#7B758A] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:text-[#F2F0F7]'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  Timeline
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    viewMode === 'list'
                      ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                      : 'text-[#7B758A] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:text-[#F2F0F7]'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  List
                </button>
              </div>
            }
          />

          {/* Add Activity Form */}
          <form onSubmit={handleAdd} className="mb-3 space-y-2.5 rounded-2xl border border-[#ECE8DF] bg-[#FAF9F6]/70 p-3.5 dark:border-[#262939] dark:bg-[#13141B]/70">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (blockError) setBlockError('');
                }}
                placeholder="Add an activity title..."
                aria-label="Activity title"
                className="min-w-0 rounded-xl border border-[#E6E2D8] bg-white px-3.5 py-2 text-[13.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none sm:col-span-6 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
              />
              <input
                type="date"
                value={activityDate}
                onChange={(e) => {
                  setActivityDate(e.target.value);
                  if (blockError) setBlockError('');
                }}
                aria-label="Activity date"
                className="min-w-0 rounded-xl border border-[#E6E2D8] bg-white px-3 py-2 font-mono text-[12.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none sm:col-span-3 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
              />
              <select
                value={blockColor}
                onChange={(e) => setBlockColor(e.target.value as PastelColor)}
                aria-label="Activity color"
                className="min-w-0 rounded-xl border border-[#E6E2D8] bg-white px-2.5 py-2 text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none sm:col-span-3 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
              >
                <option value="sky">Blue</option>
                <option value="lavender">Lavender</option>
                <option value="mint">Mint</option>
                <option value="pink">Pink</option>
                <option value="honey">Cream</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label htmlFor="dp-start" className="text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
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
                  className="rounded-xl border border-[#E6E2D8] bg-white px-2.5 py-1.5 font-mono text-[12.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="dp-end" className="text-[11.5px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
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
                  className="rounded-xl border border-[#E6E2D8] bg-white px-2.5 py-1.5 font-mono text-[12.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                />
              </div>

              <button
                type="submit"
                className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-[#735BC4] px-4 py-1.5 text-[13px] font-medium text-white transition-colors hover:bg-[#6149B0] whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                Add activity
              </button>
            </div>

            {blockError && (
              <p role="alert" className="text-[12px] font-medium text-[#A13E65] dark:text-[#F4B8CE]">
                {blockError}
              </p>
            )}
          </form>

          {/* Inline Edit Panel (works smoothly from both Timeline and List views) */}
          {editingBlock && (
            <form
              onSubmit={handleSaveEditBlock}
              className="mb-4 space-y-2.5 rounded-2xl border border-[#DDD5F5] bg-[#EFEBF9]/60 p-3.5 dark:border-[#3D3560] dark:bg-[#2A2542]/60"
            >
              <p className="text-[12px] font-semibold text-[#4C3696] dark:text-[#DCD3FC]">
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
                  className="min-w-0 rounded-xl border border-[#DDD5F5] bg-white px-3 py-1.5 text-[13.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none sm:col-span-6 dark:border-[#3D3560] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                />
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => {
                    setEditDate(e.target.value);
                    if (editError) setEditError('');
                  }}
                  aria-label="Edit activity date"
                  className="min-w-0 rounded-xl border border-[#DDD5F5] bg-white px-2.5 py-1.5 font-mono text-[12.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none sm:col-span-3 dark:border-[#3D3560] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                />
                <select
                  value={editColor}
                  onChange={(e) => setEditColor(e.target.value as PastelColor)}
                  aria-label="Edit activity color"
                  className="min-w-0 rounded-xl border border-[#DDD5F5] bg-white px-2.5 py-1.5 text-[12.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none sm:col-span-3 dark:border-[#3D3560] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                >
                  <option value="sky">Blue</option>
                  <option value="lavender">Lavender</option>
                  <option value="mint">Mint</option>
                  <option value="pink">Pink</option>
                  <option value="honey">Cream</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">Start</span>
                  <input
                    type="time"
                    value={editStartTime}
                    onChange={(e) => {
                      setEditStartTime(e.target.value);
                      if (editError) setEditError('');
                    }}
                    className="rounded-xl border border-[#DDD5F5] bg-white px-2.5 py-1.5 font-mono text-[12.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#3D3560] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">End</span>
                  <input
                    type="time"
                    value={editEndTime}
                    onChange={(e) => {
                      setEditEndTime(e.target.value);
                      if (editError) setEditError('');
                    }}
                    className="rounded-xl border border-[#DDD5F5] bg-white px-2.5 py-1.5 font-mono text-[12.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#3D3560] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                  />
                </div>
                <div className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBlockId(null);
                      setEditError('');
                    }}
                    className="rounded-xl border border-[#DDD5F5] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#5B556B] dark:border-[#3D3560] dark:bg-[#1C1E2A] dark:text-[#B8B3C8]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#735BC4] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#6149B0]"
                  >
                    Save changes
                  </button>
                </div>
              </div>
              {editError && (
                <p role="alert" className="text-[12px] font-medium text-[#A13E65] dark:text-[#F4B8CE]">
                  {editError}
                </p>
              )}
            </form>
          )}

          {/* Activities Content */}
          {dayActivities.length === 0 ? (
            <EmptyState
              title={`No activities scheduled for ${relativeTag?.toLowerCase() ?? formatReadableDate(selectedDate, true)}`}
              description="Add a timed activity above to see it on your 5 AM – 12 AM schedule."
            />
          ) : viewMode === 'list' ? (
            <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
              {dayActivities.map((b) => {
                const st = PASTEL_STYLES[b.color];
                const startMin = parseTimeToMinutes(b.time) ?? 9 * 60;
                const durMin = parseDurationMinutes(b.duration);
                const endLabel = formatTime12h(minutesToTime24(Math.min(1440, startMin + durMin)));
                return (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 py-3.5 sm:flex-nowrap">
                    <span className="w-[126px] shrink-0 font-mono text-[12px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                      {formatTime12h(b.time)} – {endLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleTimeBlock(b.id)}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        b.done
                          ? 'border-[#3E9B78] bg-[#3E9B78] text-white'
                          : 'border-[#CBC5B8] dark:border-[#42465C]'
                      }`}
                      aria-label={b.done ? `Mark ${b.title} incomplete` : `Complete ${b.title}`}
                    >
                      {b.done && <Check className="h-3.5 w-3.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-[14px] font-medium ${
                          b.done ? 'text-[#8E889D] line-through' : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                        }`}
                      >
                        {b.title}
                      </p>
                      <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${st.dot}`} />
                        {formatDurationCompact(durMin)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditBlock(b)}
                        aria-label={`Edit ${b.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {confirmDeleteId === b.id ? (
                        <div className="flex items-center gap-1 rounded-lg bg-[#FAE8EF] px-2 py-1 dark:bg-[#382330]">
                          <button
                            type="button"
                            onClick={() => {
                              deleteTimeBlock(b.id);
                              setConfirmDeleteId(null);
                            }}
                            className="text-[11px] font-semibold text-[#A13E65] dark:text-[#F4B8CE]"
                          >
                            Yes
                          </button>
                          <span className="text-[11px] text-[#7B758A]">/</span>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[11px] text-[#5B556B] dark:text-[#B8B3C8]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(b.id)}
                          aria-label={`Delete ${b.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330]"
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
            <div className="space-y-3">
              {/* Legacy activities ending before 5 AM */}
              {earlyBlocks.length > 0 && (
                <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-3 dark:border-[#262939] dark:bg-[#13141B]">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#7B758A] dark:text-[#8E89A3]">
                    Earlier than 5 AM
                  </p>
                  <div className="space-y-2">
                    {earlyBlocks.map(({ block, startMin, durationMin }) => {
                      const st = PASTEL_STYLES[block.color];
                      const endLabel = formatTime12h(minutesToTime24(startMin + durationMin));
                      return (
                        <div
                          key={block.id}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${st.softBg} ${st.borderSoft}`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleTimeBlock(block.id)}
                            className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border ${
                              block.done ? 'border-[#3E9B78] bg-[#3E9B78] text-white' : 'border-[#CBC5B8] bg-white dark:bg-[#1C1E2A]'
                            }`}
                          >
                            {block.done && <Check className="h-3 w-3" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <p className={`truncate text-[13px] font-medium ${block.done ? 'line-through opacity-70' : st.softText}`}>
                              {block.title}
                            </p>
                            <p className="font-mono text-[11px] text-[#7B758A] tabular-nums dark:text-[#B8B3C8]">
                              {formatTime12h(block.time)} – {endLabel} ({formatDurationCompact(durationMin)})
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => startEditBlock(block)}
                            aria-label={`Edit ${block.title}`}
                            className="rounded-lg p-1 text-[#5B556B] hover:bg-white/60 dark:text-[#D5D1E0]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(block.id)}
                            aria-label={`Delete ${block.title}`}
                            className="rounded-lg p-1 text-[#A13E65] hover:bg-white/60 dark:text-[#F4B8CE]"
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
              <div className="relative overflow-hidden rounded-2xl border border-[#ECE8DF] bg-[#FAF9F6]/50 dark:border-[#262939] dark:bg-[#13141B]/50">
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
                        <span className="w-13 shrink-0 pr-2 text-right font-mono text-[10.5px] leading-none text-[#7B758A] tabular-nums sm:w-16 sm:pr-3 sm:text-[11px] dark:text-[#8E89A3]">
                          {formatHourGutter(hour)}
                        </span>
                        <div className="relative flex-1">
                          <div className="border-t border-[#E6E2D8] dark:border-[#262939]" />
                          {!isLast && (
                            <div
                              className="border-t border-dashed border-[#EFECE4] dark:border-[#1E2130]"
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

                      return (
                        <div
                          key={block.id}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                          }}
                          className={`group absolute flex min-w-0 flex-col justify-between overflow-hidden rounded-xl border px-2.5 py-1.5 shadow-2xs transition-shadow hover:z-20 hover:shadow-sm ${st.softBg} ${st.borderSoft} ${
                            block.done ? 'opacity-70' : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-2">
                            <button
                              type="button"
                              onClick={() => toggleTimeBlock(block.id)}
                              aria-label={block.done ? `Mark ${block.title} incomplete` : `Complete ${block.title}`}
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                block.done
                                  ? 'border-[#3E9B78] bg-[#3E9B78] text-white'
                                  : 'border-[#B8B2A5] bg-white/80 hover:border-[#735BC4] dark:border-[#4B4F66] dark:bg-[#1C1E2A]'
                              }`}
                            >
                              {block.done && <Check className="h-3 w-3" />}
                            </button>

                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-[12.5px] font-semibold leading-tight sm:text-[13px] ${
                                  block.done ? 'text-[#7B758A] line-through dark:text-[#9893AB]' : st.softText
                                }`}
                              >
                                {block.title}
                              </p>
                              {!compact && (
                                <p className="mt-0.5 truncate font-mono text-[10.5px] text-[#5B556B] tabular-nums dark:text-[#C5C0D6]">
                                  {formatTime12h(block.time)} – {endLabel} · {formatDurationCompact(durationMin)}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-0.5">
                              {isDeleting ? (
                                <div className="flex items-center gap-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[10.5px] dark:bg-[#1C1E2A]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      deleteTimeBlock(block.id);
                                      setConfirmDeleteId(null);
                                    }}
                                    className="font-semibold text-[#A13E65] dark:text-[#F4B8CE]"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-[#5B556B] dark:text-[#B8B3C8]"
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
                                    className="flex h-6 w-6 items-center justify-center rounded-md text-[#5B556B] hover:bg-white/70 dark:text-[#D5D1E0] dark:hover:bg-black/20"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(block.id)}
                                    aria-label={`Delete ${block.title}`}
                                    className="flex h-6 w-6 items-center justify-center rounded-md text-[#7B758A] hover:bg-white/70 hover:text-[#A13E65] dark:text-[#D5D1E0] dark:hover:bg-black/20 dark:hover:text-[#F4B8CE]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {compact && (
                            <p className="truncate pl-6 font-mono text-[10px] leading-none text-[#5B556B] tabular-nums dark:text-[#C5C0D6]">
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
                        <span className="-ml-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#C0567E] ring-2 ring-white dark:ring-[#13141B]" />
                        <div className="h-[1.5px] w-full bg-[#C0567E]" />
                        <span className="ml-1 shrink-0 rounded-md bg-[#C0567E] px-1.5 py-0.5 font-mono text-[10px] font-medium text-white tabular-nums">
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
        <div className="space-y-6 lg:col-span-4">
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
                placeholder="One focus that makes today feel complete..."
                className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[13.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
              <button
                type="button"
                onClick={handleSaveFocus}
                className="w-full rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#6149B0]"
              >
                {focusSaved ? 'Saved' : 'Save focus'}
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
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-[#735BC4] hover:text-[#5842A6] whitespace-nowrap dark:text-[#B9A7F8]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New
                  </button>
                )
              }
            />
            {selectedDateTasks.length === 0 ? (
              <EmptyState
                title={`No tasks due ${relativeTag?.toLowerCase() ?? 'on this date'}`}
                description="Tasks scheduled for this date appear right beside your timeline."
                actionLabel={onOpenNewTask ? 'Add task' : undefined}
                onAction={onOpenNewTask}
              />
            ) : (
              <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
                {selectedDateTasks.map((t) => (
                  <li key={t.id} className="flex items-start gap-3 py-3 first:pt-1 last:pb-1">
                    <button
                      type="button"
                      onClick={() => toggleTask(t.id)}
                      aria-label={t.completed ? `Mark ${t.title} incomplete` : `Complete ${t.title}`}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        t.completed
                          ? 'border-[#3E9B78] bg-[#3E9B78] text-white'
                          : 'border-[#CBC5B8] dark:border-[#42465C]'
                      }`}
                    >
                      {t.completed && <Check className="h-3.5 w-3.5" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[13.5px] font-medium ${
                          t.completed ? 'text-[#8E889D] line-through' : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                        }`}
                      >
                        {t.title}
                      </p>
                      <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        {t.priority} priority
                        {t.dueTime ? ` · ${formatTime12h(t.dueTime)}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {onEditTask && (
                        <button
                          type="button"
                          onClick={() => onEditTask(t)}
                          aria-label={`Edit ${t.title}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#F2F0EA] dark:hover:bg-[#242736]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteTask(t.id)}
                        aria-label={`Delete ${t.title}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330]"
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
    </div>
  );
}

/* 2. Goals */
export function GoalsView() {
  const { state, addGoal, updateGoal, updateGoalProgress, deleteGoal } = usePlanner();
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

  const completedGoals = state.goals.filter((g) => g.progress >= 100).length;
  const averageProgress =
    state.goals.length > 0
      ? Math.round(state.goals.reduce((sum, g) => sum + g.progress, 0) / state.goals.length)
      : 0;

  return (
    <div className="view-enter mx-auto max-w-[1100px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
          2027 Goals
        </h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Longer milestones broken into gentle percentage steps.
        </p>
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="planner-card p-4 sm:p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Total goals</p>
          <p className="mt-1 font-mono text-[22px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {state.goals.length}
          </p>
        </div>
        <div className="planner-card p-4 sm:p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Completed</p>
          <p className="mt-1 font-mono text-[22px] font-semibold text-[#2F8D6A] tabular-nums dark:text-[#8FE0BE]">
            {completedGoals}
          </p>
        </div>
        <div className="planner-card p-4 sm:p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Average progress</p>
          <p className="mt-1 font-mono text-[22px] font-semibold text-[#735BC4] tabular-nums dark:text-[#B9A7F8]">
            {averageProgress}%
          </p>
        </div>
      </div>

      <Card className="p-4">
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError('');
            }}
            placeholder="Add a 2027 goal..."
            className="min-w-[200px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Goal category"
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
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
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <select
            value={color}
            onChange={(e) => setColor(e.target.value as PastelColor)}
            aria-label="Goal color"
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-2 text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          >
            <option value="lavender">Lavender</option>
            <option value="sky">Blue</option>
            <option value="mint">Mint</option>
            <option value="pink">Pink</option>
            <option value="honey">Cream</option>
          </select>
          <button
            type="submit"
            className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0] whitespace-nowrap"
          >
            Add goal
          </button>
        </form>
        {error && <p className="mt-2 text-[12px] text-[#C0567E] dark:text-[#F4B8CE]">{error}</p>}
      </Card>

      {state.goals.length === 0 ? (
        <Card>
          <EmptyState
            title="No 2027 goals yet"
            description="Add your first milestone above to track progress throughout the year."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {state.goals.map((goal) => {
            const st = PASTEL_STYLES[goal.color];
            if (editingId === goal.id) {
              return (
                <Card key={goal.id}>
                  <form onSubmit={handleSaveEdit} className="space-y-3">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      aria-label="Edit goal title"
                      className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[14px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <select
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        aria-label="Edit goal category"
                        className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      >
                        <option>Personal</option>
                        <option>Learning</option>
                        <option>Health</option>
                        <option>Finance</option>
                        <option>Reading</option>
                        <option>Travel</option>
                      </select>
                      <select
                        value={editColor}
                        onChange={(e) => setEditColor(e.target.value as PastelColor)}
                        aria-label="Edit goal color"
                        className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      >
                        <option value="lavender">Lavender</option>
                        <option value="sky">Blue</option>
                        <option value="mint">Mint</option>
                        <option value="pink">Pink</option>
                        <option value="honey">Cream</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="date"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        aria-label="Edit target date"
                        className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[12.5px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={editProgress}
                          onChange={(e) =>
                            setEditProgress(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                          }
                          aria-label="Edit goal progress percent"
                          className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[12.5px] text-[#1E1B2E] tabular-nums dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                        />
                        <span className="text-[12.5px] text-[#7B758A]">%</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={editProgress}
                      onChange={(e) => setEditProgress(Number(e.target.value))}
                      aria-label="Progress slider"
                      className="w-full accent-[#735BC4]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-xl border border-[#E6E2D8] px-3 py-1.5 text-[12.5px] font-medium text-[#5B556B] dark:border-[#2C2F40] dark:text-[#B8B3C8]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl bg-[#735BC4] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#6149B0]"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                </Card>
              );
            }

            return (
              <Card key={goal.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                      {goal.category} · Target {formatReadableDate(goal.targetDate)}
                    </p>
                    <h2 className="mt-1 text-[16px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {goal.title}
                    </h2>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {confirmDeleteId === goal.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            deleteGoal(goal.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-[#FAE8EF] px-2.5 py-1 text-[12px] font-medium text-[#A13E65] dark:bg-[#382330] dark:text-[#F4B8CE]"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg px-2 py-1 text-[12px] text-[#7B758A] hover:bg-[#F2F0EA] dark:hover:bg-[#242736]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(goal)}
                          aria-label={`Edit ${goal.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(goal.id)}
                          aria-label={`Delete ${goal.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
                    <span className="font-mono font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                      {goal.progress}%
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateGoalProgress(goal.id, goal.progress - 5)}
                        className="rounded-lg bg-[#F2F0EA] px-2 py-0.5 text-[12px] font-medium hover:bg-[#E6E2D8] dark:bg-[#242736] dark:text-[#F2F0F7]"
                      >
                        −5%
                      </button>
                      <button
                        type="button"
                        onClick={() => updateGoalProgress(goal.id, goal.progress + 5)}
                        className="rounded-lg bg-[#EFEBF9] px-2 py-0.5 text-[12px] font-medium text-[#4C3696] hover:bg-[#E2DAF6] dark:bg-[#2A2542] dark:text-[#DCD3FC]"
                      >
                        +5%
                      </button>
                    </div>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${goal.progress}%`, backgroundColor: st.barHex }}
                    />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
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
    <div className="view-enter mx-auto max-w-[1040px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
          Study Planner
        </h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Stay focused with the Pomodoro timer and log weekly study blocks.
        </p>
      </div>

      {/* Pomodoro Timer */}
      <PomodoroTimer />

      {/* Weekly Summary Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="planner-card p-4 sm:p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Subjects</p>
          <p className="mt-1 font-mono text-[22px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {state.studySubjects.length}
          </p>
        </div>
        <div className="planner-card p-4 sm:p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Logged / Target</p>
          <p className="mt-1 font-mono text-[20px] font-semibold text-[#1E1B2E] tabular-nums sm:text-[22px] dark:text-[#F2F0F7]">
            {totalLogged.toFixed(1)} / {totalTarget}h
          </p>
        </div>
        <div className="planner-card p-4 sm:p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Weekly progress</p>
          <p className="mt-1 font-mono text-[22px] font-semibold text-[#2F8D6A] tabular-nums dark:text-[#8FE0BE]">
            {totalPct}%
          </p>
        </div>
      </div>

      <Card className="p-4">
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              if (error) setError('');
            }}
            placeholder="New subject or skill..."
            className="min-w-[200px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <input
            type="number"
            min={1}
            max={100}
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
            aria-label="Weekly target hours"
            title="Weekly target hours"
            className="w-24 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <select
            value={color}
            onChange={(e) => setColor(e.target.value as PastelColor)}
            aria-label="Subject color"
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-2 text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          >
            <option value="mint">Mint</option>
            <option value="lavender">Lavender</option>
            <option value="sky">Blue</option>
            <option value="pink">Pink</option>
            <option value="honey">Cream</option>
          </select>
          <button
            type="submit"
            className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0] whitespace-nowrap"
          >
            Add subject
          </button>
        </form>
        {error && <p className="mt-2 text-[12px] text-[#C0567E] dark:text-[#F4B8CE]">{error}</p>}
      </Card>

      {state.studySubjects.length === 0 ? (
        <Card>
          <EmptyState
            title="No study subjects yet"
            description="Add a subject above to start logging weekly hours or auto-log Pomodoro sessions."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {state.studySubjects.map((s) => {
            const pct = s.targetHours > 0 ? Math.min(100, Math.round((s.hours / s.targetHours) * 100)) : 0;
            const st = PASTEL_STYLES[s.color];

            if (editingId === s.id) {
              return (
                <Card key={s.id}>
                  <form onSubmit={handleSaveEdit} className="space-y-3">
                    <input
                      type="text"
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                      aria-label="Edit subject name"
                      className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[14px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={editTarget}
                        onChange={(e) => setEditTarget(Number(e.target.value))}
                        aria-label="Edit weekly target hours"
                        className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      />
                      <select
                        value={editColor}
                        onChange={(e) => setEditColor(e.target.value as PastelColor)}
                        aria-label="Edit subject color"
                        className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      >
                        <option value="mint">Mint</option>
                        <option value="lavender">Lavender</option>
                        <option value="sky">Blue</option>
                        <option value="pink">Pink</option>
                        <option value="honey">Cream</option>
                      </select>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-xl border border-[#E6E2D8] px-3 py-1.5 text-[12.5px] font-medium text-[#5B556B] dark:border-[#2C2F40] dark:text-[#B8B3C8]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl bg-[#735BC4] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#6149B0]"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                </Card>
              );
            }

            return (
              <Card key={s.id}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-[16px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                    {s.subject}
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[13px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                      {s.hours.toFixed(1)} / {s.targetHours}h
                    </span>
                    {confirmDeleteId === s.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            deleteStudySubject(s.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-[#FAE8EF] px-2 py-0.5 text-[11.5px] font-medium text-[#A13E65] dark:bg-[#382330] dark:text-[#F4B8CE]"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg px-1.5 py-0.5 text-[11.5px] text-[#7B758A]"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(s)}
                          aria-label={`Edit ${s.subject}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          aria-label={`Delete ${s.subject}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: st.barHex }}
                  />
                </div>
                <div className="mt-4 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateStudyHours(s.id, -0.5)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E6E2D8] px-3 py-1.5 text-[12.5px] font-medium text-[#1E1B2E] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
                    >
                      <Minus className="h-3.5 w-3.5" /> 0.5h
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStudyHours(s.id, 0.5)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#EFEBF9] px-3 py-1.5 text-[12.5px] font-medium text-[#4C3696] hover:bg-[#E2DAF6] dark:bg-[#2A2542] dark:text-[#DCD3FC]"
                    >
                      <Plus className="h-3.5 w-3.5" /> 0.5h
                    </button>
                  </div>
                  <span className="font-mono text-[12px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                    {pct}%
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* 4. Statistics */
export function StatisticsView() {
  const { state, todayISO } = usePlanner();
  const isDark = state.theme === 'dark';
  const last7 = getLastNDays(7, todayISO);

  const habitSeries = last7.map((iso) => ({
    day: getDayShortLabel(iso),
    completed: state.habits.filter((h) => h.completedDates.includes(iso)).length,
  }));

  const studySeries = state.studySubjects.map((s) => ({
    subject: s.subject,
    hours: s.hours,
    target: s.targetHours,
  }));

  const completedTasks = state.tasks.filter((t) => t.completed).length;

  return (
    <div className="view-enter mx-auto max-w-[1160px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
          Statistics
        </h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Gentle visual overview of your tasks, habits, and study time.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="planner-card p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Total tasks</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {state.tasks.length}
          </p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Completed</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {completedTasks}
          </p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Active habits</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {state.habits.length}
          </p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">2027 events</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {state.events.length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Habit consistency (7 days)" subtitle="Habits completed per day" />
          {state.habits.length === 0 ? (
            <EmptyState
              title="No habits tracked yet"
              description="Add habits in the Habit Tracker to see your 7-day consistency chart."
            />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={habitSeries} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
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
                    contentStyle={{
                      borderRadius: 12,
                      border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                      backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                      color: isDark ? '#F2F0F7' : '#1E1B2E',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="completed"
                    name="Habits done"
                    stroke="#5BB693"
                    fill="#5BB693"
                    fillOpacity={0.22}
                    strokeWidth={2.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Study hours by subject" subtitle="Logged vs weekly target" />
          {state.studySubjects.length === 0 ? (
            <EmptyState
              title="No study subjects yet"
              description="Add subjects in the Study Planner to compare logged hours against targets."
            />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={studySeries} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2A2D3E' : '#ECE8DF'}
                  />
                  <XAxis
                    dataKey="subject"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 12 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 12 }}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                      backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                      color: isDark ? '#F2F0F7' : '#1E1B2E',
                    }}
                  />
                  <Bar
                    dataKey="hours"
                    name="Logged"
                    fill="#8E78DB"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                  />
                  <Bar
                    dataKey="target"
                    name="Target"
                    fill={isDark ? '#2E3245' : '#E3DFD6'}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
