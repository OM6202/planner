import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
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
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';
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
const QUICK_WORKOUT_TYPES = ['Brisk Walk', 'Running', 'Strength', 'Yoga', 'Cycling'];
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

  // Shared Recharts theme props matching light/dark surface tokens
  const gridStroke = isDark ? '#262939' : '#ECE8DF';
  const axisTick = { fill: isDark ? '#928CA8' : '#767085', fontSize: 11 };
  const tooltipStyle = {
    borderRadius: 12,
    border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
    backgroundColor: isDark ? '#212433' : '#FFFFFF',
    color: isDark ? '#F2F0F7' : '#1E1B2E',
    fontSize: 12,
    boxShadow: isDark
      ? '0 10px 28px rgba(0, 0, 0, 0.38)'
      : '0 8px 24px rgba(30, 27, 46, 0.08)',
  };
  const barCursor = { fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(115,91,196,0.06)' };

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

  const headerEyebrow = `${formatReadableDate(selectedDate)}${relativeTag ? ` · ${relativeTag}` : ''}`;

  return (
    <PageContainer size="wide">
      {/* Editorial Header */}
      <WorkspaceHeader
        editorial
        eyebrow={headerEyebrow}
        title="Health Tracker"
        description={`${goalsMetCount} of ${METRICS.length} daily goals reached · ${workoutsForSelectedDate.length} workout${workoutsForSelectedDate.length === 1 ? '' : 's'} (${formatDurationCompact(selectedDateWorkoutMinutes)})`}
        action={
          <>
            {(cloudStatus === 'syncing' || cloudStatus === 'loading') && (
              <span className="inline-flex items-center gap-1.5 pr-1 text-[12.5px] text-[var(--text-muted)] whitespace-nowrap">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-brand)]" />
                {cloudStatus === 'syncing' ? 'Saving…' : 'Loading…'}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing || cloudStatus === 'loading'}
              aria-label="Refresh health records"
              className="planner-btn planner-btn-secondary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={openNewWorkout}
              className="planner-btn planner-btn-primary"
            >
              <Plus className="h-4 w-4" />
              Log workout
            </button>
          </>
        }
      />

      {/* Lightweight Date Navigation & Day Actions Toolbar */}
      <div className="border-b border-[var(--divider)] pb-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => changeSelectedDate(addDaysISO(selectedDate, -1))}
                aria-label="Previous day"
                className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <div className="relative flex items-center">
                <Calendar className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => changeSelectedDate(e.target.value)}
                  aria-label="Select health date"
                  className="planner-input h-9 w-auto py-1.5 pl-8 pr-3 font-mono text-[13px] tabular-nums"
                />
              </div>

              <button
                type="button"
                onClick={() => changeSelectedDate(addDaysISO(selectedDate, 1))}
                aria-label="Next day"
                className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => changeSelectedDate(todayISO)}
              disabled={isSelectedToday}
              className={`planner-btn h-9 px-3.5 ${
                isSelectedToday
                  ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)] opacity-100!'
                  : 'planner-btn-secondary py-0'
              }`}
            >
              Today
            </button>

            {!hasSavedHealthRecord && (
              <span className="text-[12.5px] text-[var(--text-muted)]">
                No metrics logged for this day yet
              </span>
            )}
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
                  className="planner-btn planner-btn-secondary h-9 py-0"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveEditMetrics}
                  className="planner-btn planner-btn-primary h-9 py-0"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save changes
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={startEditMetrics}
                  className="planner-btn planner-btn-secondary h-9 py-0"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit values & goals
                </button>

                {confirmReset ? (
                  <div className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3">
                    <span className="text-[12.5px] font-medium text-[var(--semantic-danger-text)] whitespace-nowrap">
                      Reset {isSelectedToday ? 'today' : 'day'}?
                    </span>
                    <button
                      type="button"
                      onClick={handleResetSelectedDay}
                      className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger)] px-2.5 py-1 text-[12px] font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded-[var(--radius-sm)] px-2 py-1 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="planner-btn planner-btn-tertiary h-9 py-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset {isSelectedToday ? 'today' : 'day'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {dateError && (
          <p role="alert" className="mt-2 text-[12.5px] text-[var(--semantic-danger-text)]">
            {dateError}
          </p>
        )}
      </div>

      {/* Errors */}
      {(cloudError || refreshError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-4 py-2.5 text-[13px] text-[var(--semantic-danger-text)]"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {refreshError || cloudError}
          </span>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="text-[12.5px] font-medium underline underline-offset-2 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {metricsError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-4 py-2.5 text-[13px] text-[var(--semantic-danger-text)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {metricsError}
        </div>
      )}

      {/* Unified Daily Health Metrics Surface (replaces duplicate summary + 5 separate cards) */}
      <section className="planner-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--divider)] px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <h2 className="font-semibold text-[var(--text-primary)]">Daily metrics</h2>
            <span className="text-[var(--text-separator)]" aria-hidden="true">
              ·
            </span>
            <span className="text-[var(--text-muted)]">
              {relativeTag ?? formatReadableDate(selectedDate, false)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
            <span>
              {goalsMetCount} / {METRICS.length} goals met
            </span>
            <span className="text-[var(--text-separator)]" aria-hidden="true">
              ·
            </span>
            <span>
              {workoutsForSelectedDate.length} workout{workoutsForSelectedDate.length === 1 ? '' : 's'} ({formatDurationCompact(selectedDateWorkoutMinutes)})
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-px bg-[var(--divider)] sm:grid-cols-2 lg:grid-cols-5">
          {METRICS.map((m, idx) => {
            const Icon = m.icon;
            const style = PASTEL_STYLES[m.color];
            const value = selectedHealthRecord[m.valueKey];
            const goal = h[m.goalKey];
            const pct = goal > 0 ? Math.min(100, Math.round((value / goal) * 100)) : 0;
            const goalReached = goal > 0 && value >= goal;
            const isLast = idx === METRICS.length - 1;

            return (
              <div
                key={m.key}
                className={`flex flex-col justify-between bg-[var(--bg-surface)] p-5 ${
                  isLast ? 'sm:col-span-2 lg:col-span-1' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon className={`h-4 w-4 shrink-0 ${style.softText}`} aria-hidden="true" />
                      <span className="truncate text-[13px] font-medium text-[var(--text-secondary)]">
                        {m.label}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[12px] font-medium tabular-nums whitespace-nowrap ${
                        goalReached ? 'text-[var(--semantic-success-text)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {goalReached ? 'Goal met' : `${pct}%`}
                    </span>
                  </div>

                  {editingMetrics ? (
                    <div className="mt-3.5 space-y-2.5">
                      <div>
                        <label
                          htmlFor={`metric-val-${m.key}`}
                          className="block text-[11.5px] font-medium text-[var(--text-muted)]"
                        >
                          {relativeTag ?? formatReadableDate(selectedDate, false)} ({m.unit})
                        </label>
                        <input
                          id={`metric-val-${m.key}`}
                          type="number"
                          step={m.allowDecimal ? '0.5' : '1'}
                          min="0"
                          value={draftValues[m.valueKey] ?? ''}
                          onChange={(e) =>
                            setDraftValues((prev) => ({ ...prev, [m.valueKey]: e.target.value }))
                          }
                          className="planner-input mt-1 py-1.5 font-mono text-[13px] tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`metric-goal-${m.key}`}
                          className="block text-[11.5px] font-medium text-[var(--text-muted)]"
                        >
                          Daily goal (shared)
                        </label>
                        <input
                          id={`metric-goal-${m.key}`}
                          type="number"
                          step={m.allowDecimal ? '0.5' : '1'}
                          min={m.allowDecimal ? '0.5' : '1'}
                          value={draftValues[m.goalKey] ?? ''}
                          onChange={(e) =>
                            setDraftValues((prev) => ({ ...prev, [m.goalKey]: e.target.value }))
                          }
                          className="planner-input mt-1 py-1.5 font-mono text-[13px] tabular-nums"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3.5">
                      <p className="font-mono text-[24px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                        {m.key === 'steps' ? value.toLocaleString() : value}
                      </p>
                      <p className="mt-1.5 font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                        of {m.key === 'steps' ? goal.toLocaleString() : goal} {m.unit}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-3">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="dashboard-bar-fill h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: style.barHex }}
                    />
                  </div>
                  {!editingMetrics && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => adjustMetric(m, -m.step)}
                        disabled={value <= 0}
                        aria-label={`Decrease ${m.label} by ${m.step} ${m.unit}`}
                        className="flex-1 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] py-1.5 font-mono text-[12px] font-medium tabular-nums text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-40"
                      >
                        −{m.step}
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustMetric(m, m.step)}
                        aria-label={`Increase ${m.label} by ${m.step} ${m.unit}`}
                        className={`flex-1 rounded-[var(--radius-sm)] py-1.5 font-mono text-[12px] font-medium tabular-nums transition-opacity hover:opacity-90 ${style.softBg} ${style.softText}`}
                      >
                        +{m.step}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main Progress Visualization & Workout History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title={`${chartRange === 'weekly' ? 'Weekly' : 'Monthly'} progress`}
            subtitle={chartWindowLabel}
            action={
              <div className="inline-flex rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1">
                {(['weekly', 'monthly'] as ChartRange[]).map((range) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setChartRange(range)}
                    className={`rounded-[var(--radius-sm)] px-3 py-1 text-[12px] font-medium capitalize transition-colors whitespace-nowrap ${
                      chartRange === range
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {range}
                  </button>
                ))}
              </div>
            }
          />

          <div
            className="mb-4 flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1 w-fit"
            role="tablist"
            aria-label="Select health metric chart"
          >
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
                role="tab"
                aria-selected={chartMetric === key}
                onClick={() => setChartMetric(key)}
                className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                  chartMetric === key
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {!chartHasMetricData ? (
            <div className="flex h-[250px] items-center justify-center">
              <EmptyState
                compact
                title={`No ${chartMeta.label.toLowerCase()} logged in this period`}
                description={`Log values for ${chartWindowLabel} to visualize your progress trend.`}
              />
            </div>
          ) : (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartSeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    interval={chartRange === 'monthly' ? 2 : 0}
                    tick={axisTick}
                  />
                  <YAxis axisLine={false} tickLine={false} tick={axisTick} />
                  <Tooltip
                    cursor={barCursor}
                    labelFormatter={(_, payload) => {
                      const iso = payload?.[0]?.payload?.date;
                      return iso ? formatReadableDate(iso) : '';
                    }}
                    contentStyle={tooltipStyle}
                    formatter={(val) => [
                      `${Number(val).toLocaleString()} ${chartMeta.unit}`,
                      chartMeta.label,
                    ]}
                  />
                  <Bar
                    dataKey={chartMetric}
                    fill={chartMeta.color}
                    radius={[6, 6, 2, 2]}
                    maxBarSize={chartRange === 'weekly' ? 40 : 18}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Hairline-divided Range Totals */}
          <div className="mt-5 -mx-5 -mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-b-[var(--radius-card)] border-t border-[var(--divider)] bg-[var(--divider)] sm:-mx-6 sm:-mb-6 sm:grid-cols-4">
            <div className="bg-[var(--bg-surface)] px-5 py-3.5">
              <p className="text-[12px] text-[var(--text-muted)]">Water total</p>
              <p className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                {rangeStats.totalWater} cups
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] px-5 py-3.5">
              <p className="text-[12px] text-[var(--text-muted)]">Avg sleep</p>
              <p className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                {rangeStats.sleepLoggedDays > 0 ? `${rangeStats.avgSleep.toFixed(1)} hrs` : '—'}
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] px-5 py-3.5">
              <p className="text-[12px] text-[var(--text-muted)]">Exercise</p>
              <p className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                {rangeStats.totalExercise} min
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] px-5 py-3.5">
              <p className="text-[12px] text-[var(--text-muted)]">Steps total</p>
              <p className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                {rangeStats.totalSteps.toLocaleString()}
              </p>
            </div>
          </div>
        </Card>

        {/* Workout History Card */}
        <Card className="flex flex-col lg:col-span-5">
          <CardHeader
            title="Workouts"
            subtitle={`${workoutsForSelectedDate.length} session${workoutsForSelectedDate.length === 1 ? '' : 's'} · ${selectedDateWorkoutMinutes} min on ${relativeTag ?? formatReadableDate(selectedDate, false)}`}
            action={
              <button
                type="button"
                onClick={openNewWorkout}
                className="planner-btn planner-btn-secondary py-1.5 px-3"
              >
                <Plus className="h-3.5 w-3.5" />
                Log
              </button>
            }
          />

          <div
            className="mb-4 inline-flex w-fit rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1"
            role="tablist"
            aria-label="Filter workout history"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workoutFilter === 'date'}
              onClick={() => setWorkoutFilter('date')}
              className={`rounded-[var(--radius-sm)] px-3 py-1 text-[12px] font-medium transition-colors whitespace-nowrap tabular-nums ${
                workoutFilter === 'date'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {relativeTag ?? formatReadableDate(selectedDate, false)} ({workoutsForSelectedDate.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workoutFilter === 'all'}
              onClick={() => setWorkoutFilter('all')}
              className={`rounded-[var(--radius-sm)] px-3 py-1 text-[12px] font-medium transition-colors whitespace-nowrap tabular-nums ${
                workoutFilter === 'all'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              All history ({state.workouts.length})
            </button>
          </div>

          {displayedWorkouts.length === 0 ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                compact
                title={
                  workoutFilter === 'date'
                    ? `No workouts on ${formatReadableDate(selectedDate, false)}`
                    : 'No workouts logged yet'
                }
                description="Record walks, runs, strength sessions, or stretches to track your movement."
                actionLabel="Log workout"
                onAction={openNewWorkout}
                actionVariant="secondary"
              />
            </div>
          ) : (
            <ul className="max-h-[348px] divide-y divide-[var(--divider)] overflow-y-auto pr-1">
              {displayedWorkouts.map((w) => {
                const displayName = w.name && w.name.trim() ? w.name : w.type;
                return (
                  <li
                    key={w.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                        {displayName}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] text-[var(--text-muted)]">
                        {displayName !== w.type && (
                          <>
                            <span>{w.type}</span>
                            <span className="text-[var(--text-separator)]" aria-hidden="true">
                              ·
                            </span>
                          </>
                        )}
                        <span className="font-mono tabular-nums">
                          {formatReadableDate(w.date, false)}
                        </span>
                        <span className="text-[var(--text-separator)]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">{w.durationMinutes} min</span>
                        <span className="text-[var(--text-separator)]" aria-hidden="true">
                          ·
                        </span>
                        <span>{w.intensity}</span>
                      </div>
                      {w.notes && (
                        <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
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
                            className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger)] px-2.5 py-1 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingWorkoutId(null)}
                            className="rounded-[var(--radius-sm)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditWorkout(w)}
                            aria-label={`Edit ${displayName}`}
                            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingWorkoutId(w.id)}
                            aria-label={`Delete ${displayName}`}
                            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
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

      {/* Unified Detailed Trends Panel (Workout duration, Sleep, Water) */}
      <section className="planner-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--divider)] px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <h2 className="font-semibold text-[var(--text-primary)]">Detailed trends</h2>
            <span className="text-[var(--text-separator)]" aria-hidden="true">
              ·
            </span>
            <span className="text-[var(--text-muted)]">{chartWindowLabel}</span>
          </div>
          <span className="font-mono text-[12px] tabular-nums text-[var(--text-secondary)]">
            {rangeStats.totalWorkouts} session{rangeStats.totalWorkouts === 1 ? '' : 's'} ·{' '}
            {rangeStats.totalWorkoutMinutes} min
          </span>
        </div>

        <div className="grid grid-cols-1 gap-px bg-[var(--divider)] lg:grid-cols-3">
          {/* Workout Duration Trend */}
          <div className="bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="mb-4">
              <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                Workout duration
              </h3>
              <p className="mt-0.5 font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                {rangeStats.totalWorkouts} session{rangeStats.totalWorkouts === 1 ? '' : 's'} ·{' '}
                {rangeStats.totalWorkoutMinutes} min
              </p>
            </div>
            {!chartHasWorkoutData ? (
              <div className="flex h-[196px] items-center justify-center">
                <EmptyState
                  compact
                  title="No workouts in this range"
                  description={chartWindowLabel}
                />
              </div>
            ) : (
              <div className="h-[196px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartSeries} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      interval={chartRange === 'monthly' ? 4 : 0}
                      tick={axisTick}
                    />
                    <YAxis axisLine={false} tickLine={false} tick={axisTick} />
                    <Tooltip
                      cursor={barCursor}
                      labelFormatter={(_, payload) => {
                        const row = payload?.[0]?.payload;
                        return row?.date
                          ? `${formatReadableDate(row.date)} (${row.workoutCount} session${row.workoutCount === 1 ? '' : 's'})`
                          : '';
                      }}
                      contentStyle={tooltipStyle}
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
          </div>

          {/* Sleep Progress Trend */}
          <div className="bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="mb-4">
              <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                Sleep progress
              </h3>
              <p className="mt-0.5 font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                {rangeStats.sleepLoggedDays > 0
                  ? `Avg ${rangeStats.avgSleep.toFixed(1)} hrs · Goal ${h.sleepGoal} hrs`
                  : `Goal ${h.sleepGoal} hrs/night`}
              </p>
            </div>
            {!chartHasSleepData ? (
              <div className="flex h-[196px] items-center justify-center">
                <EmptyState
                  compact
                  title="No sleep logged in this range"
                  description={chartWindowLabel}
                />
              </div>
            ) : (
              <div className="h-[196px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartSeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      interval={chartRange === 'monthly' ? 4 : 0}
                      tick={axisTick}
                    />
                    <YAxis axisLine={false} tickLine={false} tick={axisTick} />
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
                      contentStyle={tooltipStyle}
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
          </div>

          {/* Water Progress Trend */}
          <div className="bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="mb-4">
              <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                Water progress
              </h3>
              <p className="mt-0.5 font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                Total {rangeStats.totalWater} cups · Goal {h.waterGoal}/day
              </p>
            </div>
            {!chartHasWaterData ? (
              <div className="flex h-[196px] items-center justify-center">
                <EmptyState
                  compact
                  title="No water logged in this range"
                  description={chartWindowLabel}
                />
              </div>
            ) : (
              <div className="h-[196px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartSeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      interval={chartRange === 'monthly' ? 4 : 0}
                      tick={axisTick}
                    />
                    <YAxis axisLine={false} tickLine={false} tick={axisTick} />
                    <ReferenceLine
                      y={h.waterGoal}
                      stroke={isDark ? '#3D6285' : '#9CC4E8'}
                      strokeDasharray="4 4"
                    />
                    <Tooltip
                      cursor={barCursor}
                      labelFormatter={(_, payload) => {
                        const iso = payload?.[0]?.payload?.date;
                        return iso ? formatReadableDate(iso) : '';
                      }}
                      contentStyle={tooltipStyle}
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
          </div>
        </div>
      </section>

      {/* Add / Edit Workout Modal */}
      <Modal
        open={workoutModalOpen}
        title={editingWorkout ? 'Edit workout' : 'Log workout'}
        onClose={() => setWorkoutModalOpen(false)}
      >
        <form onSubmit={handleSaveWorkout} className="space-y-4">
          {wError && (
            <p
              role="alert"
              className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3.5 py-2.5 text-[12.5px] text-[var(--semantic-danger-text)]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              {wError}
            </p>
          )}

          <div>
            <label
              htmlFor="workout-name"
              className="block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Workout name
            </label>
            <input
              id="workout-name"
              type="text"
              value={wName}
              onChange={(e) => setWName(e.target.value)}
              placeholder="e.g., Morning Park Walk"
              className="planner-input mt-1.5"
            />
          </div>

          <div>
            <label
              htmlFor="workout-type"
              className="block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Workout type
            </label>
            <input
              id="workout-type"
              type="text"
              value={wType}
              onChange={(e) => setWType(e.target.value)}
              placeholder="e.g., Brisk Walk, Pilates, Strength"
              list="workout-type-suggestions"
              className="planner-input mt-1.5"
            />
            <datalist id="workout-type-suggestions">
              {WORKOUT_TYPES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_WORKOUT_TYPES.map((preset) => {
                const active = wType === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setWType(preset)}
                    className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="workout-date"
                className="block text-[12.5px] font-medium text-[var(--text-secondary)]"
              >
                Date
              </label>
              <input
                id="workout-date"
                type="date"
                value={wDate}
                onChange={(e) => setWDate(e.target.value)}
                className="planner-input mt-1.5 font-mono text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="workout-duration"
                className="block text-[12.5px] font-medium text-[var(--text-secondary)]"
              >
                Duration (min)
              </label>
              <input
                id="workout-duration"
                type="number"
                min="1"
                max="1440"
                value={wDuration}
                onChange={(e) => setWDuration(e.target.value)}
                className="planner-input mt-1.5 font-mono text-[13px] tabular-nums"
              />
            </div>
          </div>

          <div>
            <span className="block text-[12.5px] font-medium text-[var(--text-secondary)]">
              Intensity
            </span>
            <div
              className="mt-1.5 grid grid-cols-3 gap-1 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1"
              role="radiogroup"
              aria-label="Workout intensity"
            >
              {INTENSITIES.map((level) => {
                const active = wIntensity === level;
                return (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setWIntensity(level)}
                    className={`rounded-[var(--radius-sm)] py-2 text-[13px] font-medium transition-colors ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="workout-notes"
              className="block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Notes (optional)
            </label>
            <textarea
              id="workout-notes"
              rows={2}
              value={wNotes}
              onChange={(e) => setWNotes(e.target.value)}
              placeholder="How did the session feel?"
              className="planner-input mt-1.5 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--divider)] pt-4">
            <button
              type="button"
              onClick={() => setWorkoutModalOpen(false)}
              className="planner-btn planner-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="planner-btn planner-btn-primary">
              {editingWorkout ? 'Save workout' : 'Log workout'}
            </button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}
