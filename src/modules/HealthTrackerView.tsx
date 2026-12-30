import { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Dumbbell,
  Footprints,
  Loader2,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HealthDayRecord, PastelColor, WorkoutItem } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  addDaysISO,
  formatDurationCompact,
  formatReadableDate,
  getDayShortLabel,
  getLastNDays,
  isValidISODate,
} from '../utils/dateUtils';
import { Card, CardHeader, EmptyState, Modal } from '../components/ui/Card';

type MetricKey = 'water' | 'sleep' | 'exercise' | 'steps' | 'mindful';
type ValueKey = 'waterCups' | 'sleepHours' | 'exerciseMinutes' | 'steps' | 'mindfulMinutes';
type GoalKey = 'waterGoal' | 'sleepGoal' | 'exerciseGoal' | 'stepsGoal' | 'mindfulGoal';
type ChartRange = 'weekly' | 'monthly';
type WorkoutFilterMode = 'date' | 'all';

interface MetricConfig {
  key: MetricKey;
  label: string;
  shortLabel: string;
  unit: string;
  valueKey: ValueKey;
  goalKey: GoalKey;
  step: number;
  allowDecimal: boolean;
  color: PastelColor;
  icon: typeof Droplets;
}

const METRICS: MetricConfig[] = [
  {
    key: 'water',
    label: 'Water intake',
    shortLabel: 'Water',
    unit: 'cups',
    valueKey: 'waterCups',
    goalKey: 'waterGoal',
    step: 1,
    allowDecimal: false,
    color: 'sky',
    icon: Droplets,
  },
  {
    key: 'sleep',
    label: 'Sleep duration',
    shortLabel: 'Sleep',
    unit: 'hrs',
    valueKey: 'sleepHours',
    goalKey: 'sleepGoal',
    step: 0.5,
    allowDecimal: true,
    color: 'lavender',
    icon: Moon,
  },
  {
    key: 'exercise',
    label: 'Exercise',
    shortLabel: 'Exercise',
    unit: 'min',
    valueKey: 'exerciseMinutes',
    goalKey: 'exerciseGoal',
    step: 10,
    allowDecimal: false,
    color: 'pink',
    icon: Dumbbell,
  },
  {
    key: 'steps',
    label: 'Daily steps',
    shortLabel: 'Steps',
    unit: 'steps',
    valueKey: 'steps',
    goalKey: 'stepsGoal',
    step: 500,
    allowDecimal: false,
    color: 'mint',
    icon: Footprints,
  },
  {
    key: 'mindful',
    label: 'Mindful calm',
    shortLabel: 'Mindful',
    unit: 'min',
    valueKey: 'mindfulMinutes',
    goalKey: 'mindfulGoal',
    step: 5,
    allowDecimal: false,
    color: 'honey',
    icon: Sparkles,
  },
];

const WORKOUT_TYPES = [
  'Brisk Walk',
  'Running',
  'Pilates',
  'Yoga',
  'Strength',
  'Cycling',
  'Mobility & Stretch',
  'Swimming',
];
const INTENSITIES: WorkoutItem['intensity'][] = ['Light', 'Moderate', 'Vigorous'];

function getCalendarMonthDates(isoDate: string): { dates: string[]; label: string } {
  const [y, m] = isoDate.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const dates: string[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    dates.push(`${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  const label = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  return { dates, label };
}

function getRelativeDayTag(selectedDate: string, todayISO: string): string | null {
  if (selectedDate === todayISO) return 'Today';
  if (selectedDate === addDaysISO(todayISO, -1)) return 'Yesterday';
  if (selectedDate === addDaysISO(todayISO, 1)) return 'Tomorrow';
  return null;
}

export function HealthTrackerView() {
  const {
    state,
    todayISO,
    cloudStatus,
    cloudError,
    updateHealthLog,
    updateHealthRecordForDate,
    refreshHealthAndWorkouts,
    addWorkout,
    updateWorkout,
    deleteWorkout,
  } = usePlanner();

  const h = state.healthLog;
  const isDark = state.theme === 'dark';

  // Date selection (supports any valid calendar date, including outside 2027)
  const [selectedDate, setSelectedDate] = useState<string>(todayISO);
  const [dateError, setDateError] = useState('');

  // Cloud refresh state
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');

  // Inline metric editing state
  const [editingMetrics, setEditingMetrics] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [metricsError, setMetricsError] = useState('');

  // Chart range & active metric
  const [chartRange, setChartRange] = useState<ChartRange>('weekly');
  const [chartMetric, setChartMetric] = useState<ValueKey>('exerciseMinutes');

  // Workout filter & modal state
  const [workoutFilter, setWorkoutFilter] = useState<WorkoutFilterMode>('date');
  const [workoutModalOpen, setWorkoutModalOpen] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState<WorkoutItem | null>(null);
  const [wName, setWName] = useState('');
  const [wType, setWType] = useState('Brisk Walk');
  const [wDate, setWDate] = useState(todayISO);
  const [wDuration, setWDuration] = useState('30');
  const [wIntensity, setWIntensity] = useState<WorkoutItem['intensity']>('Moderate');
  const [wNotes, setWNotes] = useState('');
  const [wError, setWError] = useState('');
  const [deletingWorkoutId, setDeletingWorkoutId] = useState<string | null>(null);

  const isSelectedToday = selectedDate === todayISO;
  const relativeTag = getRelativeDayTag(selectedDate, todayISO);

  // Selected date's actual record (never silently substitutes another date's data)
  const historyByDate = useMemo(
    () => new Map(state.healthHistory.map((r) => [r.date, r])),
    [state.healthHistory]
  );

  const selectedHealthRecord = useMemo<HealthDayRecord>(() => {
    if (isSelectedToday) {
      return {
        date: todayISO,
        waterCups: h.waterCups,
        sleepHours: h.sleepHours,
        exerciseMinutes: h.exerciseMinutes,
        steps: h.steps,
        mindfulMinutes: h.mindfulMinutes,
      };
    }
    return (
      historyByDate.get(selectedDate) ?? {
        date: selectedDate,
        waterCups: 0,
        sleepHours: 0,
        exerciseMinutes: 0,
        steps: 0,
        mindfulMinutes: 0,
      }
    );
  }, [isSelectedToday, todayISO, h, historyByDate, selectedDate]);

  const hasSavedHealthRecord = useMemo(() => {
    if (isSelectedToday) {
      return (
        h.waterCups > 0 ||
        h.sleepHours > 0 ||
        h.exerciseMinutes > 0 ||
        h.steps > 0 ||
        h.mindfulMinutes > 0
      );
    }
    return historyByDate.has(selectedDate);
  }, [isSelectedToday, h, historyByDate, selectedDate]);

  const goalsMetCount = useMemo(
    () =>
      METRICS.filter(
        (m) => selectedHealthRecord[m.valueKey] >= h[m.goalKey] && h[m.goalKey] > 0
      ).length,
    [selectedHealthRecord, h]
  );

  // Workouts filtered for selected date vs all history
  const workoutsForSelectedDate = useMemo(
    () => state.workouts.filter((w) => w.date === selectedDate),
    [state.workouts, selectedDate]
  );

  const selectedDateWorkoutMinutes = useMemo(
    () => workoutsForSelectedDate.reduce((sum, w) => sum + w.durationMinutes, 0),
    [workoutsForSelectedDate]
  );

  const displayedWorkouts = useMemo(() => {
    const base = workoutFilter === 'date' ? workoutsForSelectedDate : state.workouts;
    return [...base].sort((a, b) => b.date.localeCompare(a.date));
  }, [workoutFilter, workoutsForSelectedDate, state.workouts]);

  // Date navigation helpers
  const changeSelectedDate = (nextISO: string) => {
    if (!nextISO) return;
    if (!isValidISODate(nextISO)) {
      setDateError('Please choose a valid calendar date.');
      return;
    }
    setDateError('');
    setSelectedDate(nextISO);
    setEditingMetrics(false);
    setConfirmReset(false);
    setMetricsError('');
    setDeletingWorkoutId(null);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      await refreshHealthAndWorkouts();
    } catch (err) {
      setRefreshError(
        err instanceof Error ? err.message : 'Could not refresh health records from Supabase.'
      );
    } finally {
      setRefreshing(false);
    }
  };

  // Metric editing (scoped strictly to selectedDate; goals stay shared on profiles)
  const startEditMetrics = () => {
    const initial: Record<string, string> = {};
    METRICS.forEach((m) => {
      initial[m.valueKey] = String(selectedHealthRecord[m.valueKey]);
      initial[m.goalKey] = String(h[m.goalKey]);
    });
    setDraftValues(initial);
    setMetricsError('');
    setEditingMetrics(true);
  };

  const saveEditMetrics = () => {
    const valuePatch: Partial<Omit<HealthDayRecord, 'date'>> = {};
    const goalPatch: Partial<Pick<typeof h, GoalKey>> = {};

    for (const m of METRICS) {
      const val = Number(draftValues[m.valueKey]);
      const goal = Number(draftValues[m.goalKey]);
      if (!Number.isFinite(val) || val < 0) {
        setMetricsError(`Please enter a valid number (0 or higher) for ${m.label}.`);
        return;
      }
      if (!Number.isFinite(goal) || goal <= 0) {
        setMetricsError(`Daily goal for ${m.label} must be greater than 0.`);
        return;
      }
      valuePatch[m.valueKey] = m.allowDecimal ? Math.round(val * 10) / 10 : Math.round(val);
      const nextGoal = m.allowDecimal ? Math.round(goal * 10) / 10 : Math.round(goal);
      if (nextGoal !== h[m.goalKey]) {
        goalPatch[m.goalKey] = nextGoal;
      }
    }

    updateHealthRecordForDate(selectedDate, valuePatch);
    if (Object.keys(goalPatch).length > 0) {
      // Only passes goal keys so today's metric values are untouched when editing another day
      updateHealthLog(goalPatch);
    }
    setMetricsError('');
    setEditingMetrics(false);
  };

  const adjustMetric = (m: MetricConfig, delta: number) => {
    const raw = selectedHealthRecord[m.valueKey] + delta;
    const clamped = Math.max(0, m.allowDecimal ? Math.round(raw * 10) / 10 : Math.round(raw));
    updateHealthRecordForDate(selectedDate, { [m.valueKey]: clamped });
  };

  const handleResetSelectedDay = () => {
    updateHealthRecordForDate(selectedDate, {
      waterCups: 0,
      sleepHours: 0,
      exerciseMinutes: 0,
      steps: 0,
      mindfulMinutes: 0,
    });
    setConfirmReset(false);
  };

  // Real progress chart data (weekly: 7 days ending on selectedDate; monthly: calendar month)
  const monthMeta = useMemo(() => getCalendarMonthDates(selectedDate), [selectedDate]);
  const chartDates = useMemo(
    () => (chartRange === 'weekly' ? getLastNDays(7, selectedDate) : monthMeta.dates),
    [chartRange, selectedDate, monthMeta.dates]
  );

  const workoutTotalsByDate = useMemo(() => {
    const map = new Map<string, { minutes: number; count: number }>();
    for (const w of state.workouts) {
      const prev = map.get(w.date) ?? { minutes: 0, count: 0 };
      map.set(w.date, { minutes: prev.minutes + w.durationMinutes, count: prev.count + 1 });
    }
    return map;
  }, [state.workouts]);

  const chartSeries = useMemo(() => {
    return chartDates.map((iso) => {
      const rec =
        iso === todayISO
          ? {
              waterCups: h.waterCups,
              sleepHours: h.sleepHours,
              exerciseMinutes: h.exerciseMinutes,
              steps: h.steps,
              mindfulMinutes: h.mindfulMinutes,
            }
          : historyByDate.get(iso);
      const wt = workoutTotalsByDate.get(iso);
      const shortDay =
        chartRange === 'weekly' ? getDayShortLabel(iso) : String(Number(iso.split('-')[2]));
      return {
        date: iso,
        label: shortDay,
        waterCups: rec?.waterCups ?? 0,
        sleepHours: rec?.sleepHours ?? 0,
        exerciseMinutes: rec?.exerciseMinutes ?? 0,
        steps: rec?.steps ?? 0,
        mindfulMinutes: rec?.mindfulMinutes ?? 0,
        workoutMinutes: wt?.minutes ?? 0,
        workoutCount: wt?.count ?? 0,
      };
    });
  }, [chartDates, todayISO, h, historyByDate, workoutTotalsByDate, chartRange]);

  const chartHasMetricData = useMemo(
    () => chartSeries.some((d) => d[chartMetric] > 0),
    [chartSeries, chartMetric]
  );
  const chartHasWorkoutData = useMemo(
    () => chartSeries.some((d) => d.workoutMinutes > 0),
    [chartSeries]
  );
  const chartHasSleepData = useMemo(
    () => chartSeries.some((d) => d.sleepHours > 0),
    [chartSeries]
  );
  const chartHasWaterData = useMemo(
    () => chartSeries.some((d) => d.waterCups > 0),
    [chartSeries]
  );

  const rangeStats = useMemo(() => {
    const totalWater = chartSeries.reduce((s, d) => s + d.waterCups, 0);
    const sleepDays = chartSeries.filter((d) => d.sleepHours > 0);
    const avgSleep = sleepDays.length
      ? sleepDays.reduce((s, d) => s + d.sleepHours, 0) / sleepDays.length
      : 0;
    const totalExercise = chartSeries.reduce((s, d) => s + d.exerciseMinutes, 0);
    const totalSteps = chartSeries.reduce((s, d) => s + d.steps, 0);
    const totalWorkoutMinutes = chartSeries.reduce((s, d) => s + d.workoutMinutes, 0);
    const totalWorkouts = chartSeries.reduce((s, d) => s + d.workoutCount, 0);
    return {
      totalWater,
      avgSleep,
      sleepLoggedDays: sleepDays.length,
      totalExercise,
      totalSteps,
      totalWorkoutMinutes,
      totalWorkouts,
    };
  }, [chartSeries]);

  const chartMeta = {
    waterCups: { label: 'Water intake', unit: 'cups', color: PASTEL_STYLES.sky.barHex },
    sleepHours: { label: 'Sleep duration', unit: 'hrs', color: PASTEL_STYLES.lavender.barHex },
    exerciseMinutes: { label: 'Exercise', unit: 'min', color: PASTEL_STYLES.pink.barHex },
    steps: { label: 'Steps', unit: 'steps', color: PASTEL_STYLES.mint.barHex },
    mindfulMinutes: { label: 'Mindful calm', unit: 'min', color: PASTEL_STYLES.honey.barHex },
  }[chartMetric];

  const chartWindowLabel =
    chartRange === 'weekly'
      ? `${formatReadableDate(chartDates[0], false)} – ${formatReadableDate(chartDates[chartDates.length - 1], false)}`
      : monthMeta.label;

  // Workout modal handlers
  const openNewWorkout = () => {
    setEditingWorkout(null);
    setWName('');
    setWType('Brisk Walk');
    setWDate(selectedDate);
    setWDuration('30');
    setWIntensity('Moderate');
    setWNotes('');
    setWError('');
    setWorkoutModalOpen(true);
  };

  const openEditWorkout = (w: WorkoutItem) => {
    setEditingWorkout(w);
    setWName(w.name && w.name.trim() ? w.name : w.type);
    setWType(w.type);
    setWDate(w.date);
    setWDuration(String(w.durationMinutes));
    setWIntensity(w.intensity);
    setWNotes(w.notes ?? '');
    setWError('');
    setWorkoutModalOpen(true);
  };

  const handleSaveWorkout = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = wName.trim();
    const cleanType = wType.trim();
    const duration = Number(wDuration);

    if (!cleanName) {
      setWError('Please enter a workout name.');
      return;
    }
    if (!cleanType) {
      setWError('Please enter or select a workout type.');
      return;
    }
    if (!wDate || !isValidISODate(wDate)) {
      setWError('Please choose a valid workout date.');
      return;
    }
    if (!Number.isFinite(duration) || duration <= 0 || Math.round(duration) > 1440) {
      setWError('Duration must be between 1 and 1440 minutes.');
      return;
    }

    if (editingWorkout) {
      updateWorkout(editingWorkout.id, {
        name: cleanName,
        type: cleanType,
        date: wDate,
        durationMinutes: Math.round(duration),
        intensity: wIntensity,
        notes: wNotes.trim() || undefined,
      });
    } else {
      addWorkout({
        name: cleanName,
        type: cleanType,
        date: wDate,
        durationMinutes: Math.round(duration),
        intensity: wIntensity,
        notes: wNotes.trim() || undefined,
      });
    }
    setWorkoutModalOpen(false);
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 view-enter">
      {/* Header & Action Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
              Health Tracker
            </h1>
            {cloudStatus === 'syncing' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EFEBF9] px-2.5 py-0.5 text-[11px] font-medium text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Saving…
              </span>
            )}
            {cloudStatus === 'loading' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F0EA] px-2.5 py-0.5 text-[11px] font-medium text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading…
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[14px] text-[#7B758A] dark:text-[#8E89A3]">
            {goalsMetCount} of {METRICS.length} daily health goals reached ·{' '}
            {formatReadableDate(selectedDate)}
            {relativeTag ? ` (${relativeTag})` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editingMetrics ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditingMetrics(false);
                  setMetricsError('');
                }}
                className="flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3.5 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736] whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEditMetrics}
                className="flex items-center gap-1.5 rounded-xl bg-[#735BC4] px-3.5 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0] whitespace-nowrap shrink-0"
              >
                <Check className="h-3.5 w-3.5" />
                Save changes
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing || cloudStatus === 'loading'}
                aria-label="Refresh health records"
                className="flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] disabled:opacity-50 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736] whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={startEditMetrics}
                className="flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3.5 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736] whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit values & goals
              </button>
              {confirmReset ? (
                <div className="flex items-center gap-1.5 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-2.5 py-1.5 dark:border-[#4F3143] dark:bg-[#382330]">
                  <span className="text-[12px] font-medium text-[#A13E65] dark:text-[#F4B8CE] whitespace-nowrap">
                    Reset {isSelectedToday ? 'today' : 'day'}?
                  </span>
                  <button
                    type="button"
                    onClick={handleResetSelectedDay}
                    className="rounded-lg bg-[#A13E65] px-2 py-1 text-[12px] font-medium text-white hover:bg-[#883254] whitespace-nowrap"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg px-2 py-1 text-[12px] font-medium text-[#5B556B] hover:bg-white/60 dark:text-[#D5D1E0] dark:hover:bg-white/10 whitespace-nowrap"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3.5 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset {isSelectedToday ? 'today' : 'day'}
                </button>
              )}
              <button
                type="button"
                onClick={openNewWorkout}
                className="flex items-center gap-1.5 rounded-xl bg-[#735BC4] px-3.5 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0] whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Log workout
              </button>
            </>
          )}
        </div>
      </div>

      {/* Date Selector Bar */}
      <Card className="p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => changeSelectedDate(addDaysISO(selectedDate, -1))}
              aria-label="Previous day"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="relative flex items-center">
              <Calendar className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#7B758A] dark:text-[#8E89A3]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => changeSelectedDate(e.target.value)}
                aria-label="Select health date"
                className="h-9 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] pl-8 pr-3 font-mono text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>

            <button
              type="button"
              onClick={() => changeSelectedDate(addDaysISO(selectedDate, 1))}
              aria-label="Next day"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => changeSelectedDate(todayISO)}
              disabled={isSelectedToday}
              className={`h-9 rounded-xl px-3.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                isSelectedToday
                  ? 'bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]'
                  : 'border border-[#E6E2D8] bg-white text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
              }`}
            >
              Today
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
              {formatReadableDate(selectedDate)}
            </span>
            {relativeTag && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isSelectedToday
                    ? 'bg-[#E3F4EC] text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]'
                    : 'bg-[#F2F0EA] text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]'
                }`}
              >
                {relativeTag}
              </span>
            )}
            {!hasSavedHealthRecord && (
              <span className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                · No health record logged yet
              </span>
            )}
          </div>
        </div>
        {dateError && (
          <p className="mt-2 text-[12px] text-[#A13E65] dark:text-[#F4B8CE]">{dateError}</p>
        )}
      </Card>

      {(cloudError || refreshError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-2.5 text-[13px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {refreshError || cloudError}
          </span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="text-[12px] font-medium underline underline-offset-2 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {metricsError && (
        <div className="rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-2.5 text-[13px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]">
          {metricsError}
        </div>
      )}

      {/* Daily Health Summary Card */}
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
              Daily Health Summary
            </h2>
            <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
              Actual recorded metrics for {formatReadableDate(selectedDate)}
            </p>
          </div>
          <span className="rounded-full bg-[#EFEBF9] px-2.5 py-1 font-mono text-[11.5px] font-medium text-[#5A42A8] tabular-nums dark:bg-[#2A2542] dark:text-[#CFC3FA]">
            {goalsMetCount} / {METRICS.length} goals met
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl bg-[#FAF9F6] p-3 dark:bg-[#181A24]">
            <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Water intake</p>
            <p className="mt-1 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {selectedHealthRecord.waterCups}
              <span className="ml-1 text-[11px] font-normal text-[#7B758A] dark:text-[#8E89A3]">/ {h.waterGoal} cups</span>
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF9F6] p-3 dark:bg-[#181A24]">
            <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Sleep duration</p>
            <p className="mt-1 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {selectedHealthRecord.sleepHours}
              <span className="ml-1 text-[11px] font-normal text-[#7B758A] dark:text-[#8E89A3]">/ {h.sleepGoal} hrs</span>
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF9F6] p-3 dark:bg-[#181A24]">
            <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Exercise</p>
            <p className="mt-1 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {selectedHealthRecord.exerciseMinutes}
              <span className="ml-1 text-[11px] font-normal text-[#7B758A] dark:text-[#8E89A3]">/ {h.exerciseGoal} min</span>
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF9F6] p-3 dark:bg-[#181A24]">
            <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Steps</p>
            <p className="mt-1 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {selectedHealthRecord.steps.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF9F6] p-3 dark:bg-[#181A24]">
            <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Mindful calm</p>
            <p className="mt-1 font-mono text-[16px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
              {selectedHealthRecord.mindfulMinutes}
              <span className="ml-1 text-[11px] font-normal text-[#7B758A] dark:text-[#8E89A3]">/ {h.mindfulGoal} min</span>
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF9F6] p-3 dark:bg-[#181A24]">
            <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Workouts</p>
            <p className="mt-1 font-mono text-[16px] font-semibold text-[#A13E65] tabular-nums dark:text-[#F4B8CE]">
              {workoutsForSelectedDate.length}
              <span className="ml-1 text-[11px] font-normal text-[#7B758A] dark:text-[#8E89A3]">
                ({formatDurationCompact(selectedDateWorkoutMinutes)})
              </span>
            </p>
          </div>
        </div>
      </Card>

      {/* Daily Health Metric Cards (scoped to selectedDate) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {METRICS.map((m) => {
          const Icon = m.icon;
          const style = PASTEL_STYLES[m.color];
          const value = selectedHealthRecord[m.valueKey];
          const goal = h[m.goalKey];
          const pct = goal > 0 ? Math.min(100, Math.round((value / goal) * 100)) : 0;

          return (
            <Card key={m.key} className="flex flex-col justify-between p-4 sm:p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${style.softBg} ${style.softText}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="font-mono text-[12px] font-medium tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                    {pct}%
                  </span>
                </div>
                <p className="mt-3 text-[13px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                  {m.label}
                </p>

                {editingMetrics ? (
                  <div className="mt-2 space-y-2">
                    <label className="block">
                      <span className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                        {relativeTag ?? formatReadableDate(selectedDate, false)} ({m.unit})
                      </span>
                      <input
                        type="number"
                        step={m.allowDecimal ? '0.5' : '1'}
                        min="0"
                        value={draftValues[m.valueKey] ?? ''}
                        onChange={(e) =>
                          setDraftValues((prev) => ({ ...prev, [m.valueKey]: e.target.value }))
                        }
                        className="mt-0.5 w-full rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-[13px] tabular-nums text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                        Daily goal (shared)
                      </span>
                      <input
                        type="number"
                        step={m.allowDecimal ? '0.5' : '1'}
                        min={m.allowDecimal ? '0.5' : '1'}
                        value={draftValues[m.goalKey] ?? ''}
                        onChange={(e) =>
                          setDraftValues((prev) => ({ ...prev, [m.goalKey]: e.target.value }))
                        }
                        className="mt-0.5 w-full rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-[13px] tabular-nums text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      />
                    </label>
                  </div>
                ) : (
                  <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
                    {m.key === 'steps' ? value.toLocaleString() : value}
                    <span className="ml-1 text-[12px] font-normal text-[#7B758A] dark:text-[#8E89A3]">
                      / {m.key === 'steps' ? goal.toLocaleString() : goal} {m.unit}
                    </span>
                  </p>
                )}
              </div>

              <div className="mt-4 space-y-3">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#242736]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct}%`, backgroundColor: style.barHex }}
                  />
                </div>
                {!editingMetrics && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => adjustMetric(m, -m.step)}
                      disabled={value <= 0}
                      className="flex-1 rounded-lg border border-[#E6E2D8] py-1.5 text-[12px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] disabled:opacity-40 dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
                    >
                      −{m.step}
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustMetric(m, m.step)}
                      className={`flex-1 rounded-lg py-1.5 text-[12px] font-medium transition-colors ${style.softBg} ${style.softText} hover:opacity-90`}
                    >
                      +{m.step}
                    </button>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Main Progress Charts & Workout Log */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title={`${chartRange === 'weekly' ? 'Weekly' : 'Monthly'} health progress`}
            subtitle={`${chartWindowLabel} · Real Supabase records only`}
            action={
              <div className="inline-flex rounded-xl bg-[#F2F0EA] p-1 dark:bg-[#242736]">
                {(['weekly', 'monthly'] as ChartRange[]).map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setChartRange(range)}
                    className={`rounded-lg px-2.5 py-1 text-[12px] font-medium capitalize transition-colors whitespace-nowrap ${
                      chartRange === range
                        ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                        : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8]'
                    }`}
                  >
                    {range}
                  </button>
                ))}
              </div>
            }
          />

          <div className="mb-3 flex flex-wrap items-center gap-1">
            {(
              [
                ['exerciseMinutes', 'Exercise'],
                ['waterCups', 'Water'],
                ['sleepHours', 'Sleep'],
                ['steps', 'Steps'],
                ['mindfulMinutes', 'Mindful'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setChartMetric(key)}
                className={`rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  chartMetric === key
                    ? 'bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]'
                    : 'text-[#7B758A] hover:bg-[#F2F0EA] dark:text-[#8E89A3] dark:hover:bg-[#242736]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {!chartHasMetricData ? (
            <div className="flex h-[250px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-4 text-center dark:border-[#2C2F40] dark:bg-[#181A24]">
              <Clock className="h-6 w-6 text-[#A39CB5] dark:text-[#66627A]" />
              <p className="mt-2 text-[13.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                No {chartMeta.label.toLowerCase()} logged in this period
              </p>
              <p className="mt-1 max-w-xs text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                Log values for {chartWindowLabel} to see your real progress chart here.
              </p>
            </div>
          ) : (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2C2F40' : '#ECE8DF'}
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    interval={chartRange === 'monthly' ? 2 : 0}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 }}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(115,91,196,0.06)' }}
                    labelFormatter={(_, payload) => {
                      const iso = payload?.[0]?.payload?.date;
                      return iso ? formatReadableDate(iso) : '';
                    }}
                    contentStyle={{
                      borderRadius: 12,
                      border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                      backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                      color: isDark ? '#F2F0F7' : '#1E1B2E',
                      fontSize: 12,
                    }}
                    formatter={(val) => [
                      `${Number(val).toLocaleString()} ${chartMeta.unit}`,
                      chartMeta.label,
                    ]}
                  />
                  <Bar
                    dataKey={chartMetric}
                    fill={chartMeta.color}
                    radius={[6, 6, 2, 2]}
                    maxBarSize={chartRange === 'weekly' ? 42 : 18}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#ECE8DF] pt-4 dark:border-[#2C2F40] sm:grid-cols-4">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                Water
              </p>
              <p className="mt-0.5 font-mono text-[16px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                {rangeStats.totalWater} cups
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                Avg sleep
              </p>
              <p className="mt-0.5 font-mono text-[16px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                {rangeStats.sleepLoggedDays > 0 ? `${rangeStats.avgSleep.toFixed(1)} hrs` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                Exercise
              </p>
              <p className="mt-0.5 font-mono text-[16px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                {rangeStats.totalExercise} min
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                Steps
              </p>
              <p className="mt-0.5 font-mono text-[16px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                {rangeStats.totalSteps.toLocaleString()}
              </p>
            </div>
          </div>
        </Card>

        {/* Workout Log Card (synced with public.workouts) */}
        <Card className="lg:col-span-5">
          <CardHeader
            title="Workout tracker"
            subtitle={`${workoutsForSelectedDate.length} workout${workoutsForSelectedDate.length === 1 ? '' : 's'} · ${selectedDateWorkoutMinutes} min on ${relativeTag ?? formatReadableDate(selectedDate, false)}`}
            action={
              <button
                type="button"
                onClick={openNewWorkout}
                className="flex items-center gap-1 rounded-xl bg-[#FAE8EF] px-3 py-1.5 text-[12px] font-medium text-[#A13E65] hover:opacity-90 dark:bg-[#382330] dark:text-[#F4B8CE] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            }
          />

          <div className="mb-4 inline-flex rounded-xl bg-[#F2F0EA] p-1 dark:bg-[#242736]">
            <button
              type="button"
              onClick={() => setWorkoutFilter('date')}
              className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                workoutFilter === 'date'
                  ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                  : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8]'
              }`}
            >
              {relativeTag ?? formatReadableDate(selectedDate, false)} ({workoutsForSelectedDate.length})
            </button>
            <button
              type="button"
              onClick={() => setWorkoutFilter('all')}
              className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                workoutFilter === 'all'
                  ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                  : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8]'
              }`}
            >
              All history ({state.workouts.length})
            </button>
          </div>

          {displayedWorkouts.length === 0 ? (
            <EmptyState
              title={
                workoutFilter === 'date'
                  ? `No workouts on ${formatReadableDate(selectedDate, false)}`
                  : 'No workouts logged yet'
              }
              description="Record walks, runs, strength sessions, or stretches synced safely to your account."
              actionLabel="Log workout"
              onAction={openNewWorkout}
            />
          ) : (
            <ul className="max-h-[340px] divide-y divide-[#ECE8DF] overflow-y-auto pr-1 dark:divide-[#2C2F40]">
              {displayedWorkouts.map((w) => {
                const displayName = w.name && w.name.trim() ? w.name : w.type;
                return (
                  <li
                    key={w.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 shrink-0 text-[#C95F86]" />
                        <p className="truncate text-[14px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                          {displayName}
                        </p>
                        {displayName !== w.type && (
                          <span className="rounded-md bg-[#F2F0EA] px-1.5 py-0.5 text-[10.5px] font-medium text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]">
                            {w.type}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[12px] tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                        {formatReadableDate(w.date, false)} · {w.durationMinutes} min · {w.intensity}
                      </p>
                      {w.notes && (
                        <p className="mt-1 text-[12px] text-[#5B556B] dark:text-[#B8B3C8]">
                          {w.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {deletingWorkoutId === w.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              deleteWorkout(w.id);
                              setDeletingWorkoutId(null);
                            }}
                            className="rounded-lg bg-[#A13E65] px-2 py-1 text-[11px] font-medium text-white"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingWorkoutId(null)}
                            className="rounded-lg px-1.5 py-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#F2F0EA] dark:hover:bg-[#242736]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditWorkout(w)}
                            aria-label={`Edit ${displayName}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingWorkoutId(w.id)}
                            aria-label={`Delete ${displayName}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Dedicated Workout Duration, Sleep & Water Progress Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Workout duration"
            subtitle={`${rangeStats.totalWorkouts} session${rangeStats.totalWorkouts === 1 ? '' : 's'} · ${rangeStats.totalWorkoutMinutes} min`}
          />
          {!chartHasWorkoutData ? (
            <div className="flex h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-4 text-center dark:border-[#2C2F40] dark:bg-[#181A24]">
              <Dumbbell className="h-5 w-5 text-[#A39CB5] dark:text-[#66627A]" />
              <p className="mt-2 text-[12.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                No workouts in this range
              </p>
              <p className="mt-0.5 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                {chartWindowLabel}
              </p>
            </div>
          ) : (
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartSeries} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2C2F40' : '#ECE8DF'}
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    interval={chartRange === 'monthly' ? 4 : 0}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 }}
                  />
                  <Tooltip
                    labelFormatter={(_, payload) => {
                      const row = payload?.[0]?.payload;
                      return row?.date
                        ? `${formatReadableDate(row.date)} (${row.workoutCount} session${row.workoutCount === 1 ? '' : 's'})`
                        : '';
                    }}
                    contentStyle={{
                      borderRadius: 12,
                      border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                      backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                      color: isDark ? '#F2F0F7' : '#1E1B2E',
                      fontSize: 12,
                    }}
                    formatter={(val) => [`${Number(val)} min`, 'Workout duration']}
                  />
                  <Bar
                    dataKey="workoutMinutes"
                    fill={PASTEL_STYLES.pink.barHex}
                    radius={[5, 5, 2, 2]}
                    maxBarSize={chartRange === 'weekly' ? 32 : 14}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Sleep progress"
            subtitle={
              rangeStats.sleepLoggedDays > 0
                ? `Avg ${rangeStats.avgSleep.toFixed(1)} hrs · Goal ${h.sleepGoal} hrs`
                : `Goal ${h.sleepGoal} hrs · ${chartWindowLabel}`
            }
          />
          {!chartHasSleepData ? (
            <div className="flex h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-4 text-center dark:border-[#2C2F40] dark:bg-[#181A24]">
              <Moon className="h-5 w-5 text-[#A39CB5] dark:text-[#66627A]" />
              <p className="mt-2 text-[12.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                No sleep logged in this range
              </p>
              <p className="mt-0.5 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                {chartWindowLabel}
              </p>
            </div>
          ) : (
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2C2F40' : '#ECE8DF'}
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    interval={chartRange === 'monthly' ? 4 : 0}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 }}
                  />
                  <ReferenceLine
                    y={h.sleepGoal}
                    stroke={isDark ? '#5C5482' : '#C3B6EE'}
                    strokeDasharray="4 4"
                  />
                  <Tooltip
                    labelFormatter={(_, payload) => {
                      const iso = payload?.[0]?.payload?.date;
                      return iso ? formatReadableDate(iso) : '';
                    }}
                    contentStyle={{
                      borderRadius: 12,
                      border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                      backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                      color: isDark ? '#F2F0F7' : '#1E1B2E',
                      fontSize: 12,
                    }}
                    formatter={(val) => [`${Number(val)} hrs`, 'Sleep']}
                  />
                  <Line
                    type="monotone"
                    dataKey="sleepHours"
                    stroke={PASTEL_STYLES.lavender.barHex}
                    strokeWidth={2.5}
                    dot={{ r: chartRange === 'weekly' ? 3.5 : 2 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Water progress"
            subtitle={`Total ${rangeStats.totalWater} cups · Goal ${h.waterGoal}/day`}
          />
          {!chartHasWaterData ? (
            <div className="flex h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-4 text-center dark:border-[#2C2F40] dark:bg-[#181A24]">
              <Droplets className="h-5 w-5 text-[#A39CB5] dark:text-[#66627A]" />
              <p className="mt-2 text-[12.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                No water intake in this range
              </p>
              <p className="mt-0.5 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                {chartWindowLabel}
              </p>
            </div>
          ) : (
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartSeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2C2F40' : '#ECE8DF'}
                  />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    interval={chartRange === 'monthly' ? 4 : 0}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 }}
                  />
                  <ReferenceLine
                    y={h.waterGoal}
                    stroke={isDark ? '#3D6285' : '#9CC4E8'}
                    strokeDasharray="4 4"
                  />
                  <Tooltip
                    labelFormatter={(_, payload) => {
                      const iso = payload?.[0]?.payload?.date;
                      return iso ? formatReadableDate(iso) : '';
                    }}
                    contentStyle={{
                      borderRadius: 12,
                      border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                      backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                      color: isDark ? '#F2F0F7' : '#1E1B2E',
                      fontSize: 12,
                    }}
                    formatter={(val) => [`${Number(val)} cups`, 'Water']}
                  />
                  <Bar
                    dataKey="waterCups"
                    fill={PASTEL_STYLES.sky.barHex}
                    radius={[5, 5, 2, 2]}
                    maxBarSize={chartRange === 'weekly' ? 32 : 14}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Add / Edit Workout Modal */}
      <Modal
        open={workoutModalOpen}
        title={editingWorkout ? 'Edit workout' : 'Log workout'}
        onClose={() => setWorkoutModalOpen(false)}
      >
        <form onSubmit={handleSaveWorkout} className="space-y-4">
          {wError && (
            <p className="rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3 py-2 text-[12px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]">
              {wError}
            </p>
          )}
          <div>
            <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Workout name
            </label>
            <input
              type="text"
              value={wName}
              onChange={(e) => setWName(e.target.value)}
              placeholder="e.g., Morning Park Walk"
              className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[14px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
          <div>
            <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Workout type
            </label>
            <input
              type="text"
              value={wType}
              onChange={(e) => setWType(e.target.value)}
              placeholder="e.g., Brisk Walk, Pilates, Strength"
              list="workout-type-suggestions"
              className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[14px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
            <datalist id="workout-type-suggestions">
              {WORKOUT_TYPES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                Date
              </label>
              <input
                type="date"
                value={wDate}
                onChange={(e) => setWDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>
            <div>
              <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                Duration (min)
              </label>
              <input
                type="number"
                min="1"
                max="1440"
                value={wDuration}
                onChange={(e) => setWDuration(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] tabular-nums text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>
          </div>
          <div>
            <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Intensity
            </label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {INTENSITIES.map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setWIntensity(level)}
                  className={`rounded-xl border py-2 text-[13px] font-medium transition-colors ${
                    wIntensity === level
                      ? 'border-[#DDD5F5] bg-[#EFEBF9] text-[#5A42A8] dark:border-[#3D3560] dark:bg-[#2A2542] dark:text-[#CFC3FA]'
                      : 'border-[#E6E2D8] text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={wNotes}
              onChange={(e) => setWNotes(e.target.value)}
              placeholder="How did the session feel?"
              className="mt-1 w-full resize-none rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setWorkoutModalOpen(false)}
              className="rounded-xl border border-[#E6E2D8] px-4 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0]"
            >
              {editingWorkout ? 'Save workout' : 'Log workout'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
