import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Clock,
  Droplets,
  Flame,
  Flower2,
  Lock,
  Plus,
  Sprout,
  Trash2,
} from 'lucide-react';
import type { GardenBadgeId, GardenPlantSpeciesId, GardenPlot } from '../types/planner';
import { useAuth } from '../context/AuthContext';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  BADGE_DEFINITIONS,
  GARDEN_XP_VALUES,
  getGrowthStageFromWater,
  getLevelProgress,
  GROWTH_STAGE_THRESHOLDS,
  isPlotResting,
  PLANT_CATALOG,
  PLANT_CATALOG_MAP,
} from '../utils/gardenUtils';
import { calculateHabitStreak, formatReadableDate, getLastNDays } from '../utils/dateUtils';
import {
  DECORATION_CATALOG,
  DECORATION_MAP,
  DecorationArtwork,
  PlantArtwork,
  type GardenDecorationId,
} from '../components/garden/GardenArt';
import { Card, CardHeader } from '../components/ui/Card';

type GardenTab = 'garden' | 'rewards' | 'achievements' | 'activity';

const DECORATION_SLOT_LABELS = [
  'North-West Corner',
  'North-East Corner',
  'South-West Corner',
  'South-East Corner',
] as const;

function decorationStorageKey(userId: string | null): string {
  return userId
    ? `my-2027-garden-decorations-user-${userId}`
    : 'my-2027-garden-decorations-local-v1';
}

function loadDecorations(userId: string | null): Array<GardenDecorationId | null> {
  try {
    const raw = localStorage.getItem(decorationStorageKey(userId));
    if (!raw) return ['pebble_path', null, null, null];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ['pebble_path', null, null, null];
    return [0, 1, 2, 3].map((idx) => {
      const val = parsed[idx];
      return typeof val === 'string' && val in DECORATION_MAP
        ? (val as GardenDecorationId)
        : null;
    });
  } catch {
    return ['pebble_path', null, null, null];
  }
}

const STAGE_LABELS: Record<'seed' | 'sprout' | 'bud' | 'bloom', string> = {
  seed: 'Seed',
  sprout: 'Sprout',
  bud: 'Bud',
  bloom: 'Bloom',
};

interface ActivityEntry {
  key: string;
  label: string;
  category: string;
  xp: number;
  detail: string;
}

export function GardenView() {
  const { user, isConfigured } = useAuth();
  const { state, todayISO, gardenProgress, waterGardenPlot, plantGardenSpecies } = usePlanner();
  const activeUserId = isConfigured ? user?.id ?? null : null;

  const [activeTab, setActiveTab] = useState<GardenTab>('garden');
  const [selectedPlotIndex, setSelectedPlotIndex] = useState<number>(0);
  const [selectedDecorSlot, setSelectedDecorSlot] = useState<number | null>(null);
  const [decorations, setDecorations] = useState<Array<GardenDecorationId | null>>(() =>
    loadDecorations(activeUserId)
  );
  const [waterRipplePlot, setWaterRipplePlot] = useState<number | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    tone: 'success' | 'info';
    text: string;
  } | null>(null);
  const [confirmReplant, setConfirmReplant] = useState(false);

  useEffect(() => {
    setDecorations(loadDecorations(activeUserId));
  }, [activeUserId]);

  const updateDecorSlot = (slotIdx: number, decorId: GardenDecorationId | null) => {
    setDecorations((prev) => {
      const next = prev.map((d, i) => (i === slotIdx ? decorId : d));
      try {
        localStorage.setItem(decorationStorageKey(activeUserId), JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const levelInfo = useMemo(() => getLevelProgress(gardenProgress.xp), [gardenProgress.xp]);
  const plantedPlots = useMemo(
    () => gardenProgress.gardenPlots.filter((p) => p.speciesId !== null),
    [gardenProgress.gardenPlots]
  );
  const bloomedCount = useMemo(
    () =>
      plantedPlots.filter((p) => getGrowthStageFromWater(p.waterCount) === 'bloom').length,
    [plantedPlots]
  );

  const selectedPlot: GardenPlot =
    gardenProgress.gardenPlots[selectedPlotIndex] ?? gardenProgress.gardenPlots[0];
  const selectedSpecies = selectedPlot?.speciesId
    ? PLANT_CATALOG_MAP[selectedPlot.speciesId]
    : null;
  const selectedStage = selectedPlot ? getGrowthStageFromWater(selectedPlot.waterCount) : 'seed';
  const selectedResting = selectedPlot ? isPlotResting(selectedPlot, todayISO) : false;

  const showNotice = (text: string, tone: 'success' | 'info' = 'success') => {
    setActionNotice({ tone, text });
    window.setTimeout(() => {
      setActionNotice((cur) => (cur?.text === text ? null : cur));
    }, 3200);
  };

  const handleWater = (plotIdx: number) => {
    const res = waterGardenPlot(plotIdx);
    if (!res.ok) {
      showNotice(res.error || 'Could not water this plot.', 'info');
      return;
    }
    setWaterRipplePlot(plotIdx);
    window.setTimeout(() => setWaterRipplePlot((cur) => (cur === plotIdx ? null : cur)), 550);
    const updatedPlot = res.progress.gardenPlots[plotIdx];
    const stage = getGrowthStageFromWater(updatedPlot.waterCount);
    const name = updatedPlot.speciesId ? PLANT_CATALOG_MAP[updatedPlot.speciesId].name : 'Plant';
    if (updatedPlot.waterCount === GROWTH_STAGE_THRESHOLDS.bloom) {
      showNotice(`${name} reached full Bloom!`, 'success');
    } else if (
      updatedPlot.waterCount === GROWTH_STAGE_THRESHOLDS.bud ||
      updatedPlot.waterCount === GROWTH_STAGE_THRESHOLDS.sprout
    ) {
      showNotice(`${name} grew into a ${STAGE_LABELS[stage]}!`, 'success');
    } else {
      showNotice(`Watered ${name}. Streak: ${res.progress.streakDays}d`, 'success');
    }
  };

  const handlePlant = (plotIdx: number, speciesId: GardenPlantSpeciesId) => {
    const res = plantGardenSpecies(plotIdx, speciesId);
    if (!res.ok) {
      showNotice(res.error || 'Unable to plant this seed.', 'info');
      return;
    }
    setConfirmReplant(false);
    showNotice(`Planted ${PLANT_CATALOG_MAP[speciesId].name} in plot ${plotIdx + 1}.`, 'success');
  };

  // Compute live progress details for all 8 achievement badges
  const badgeProgressMap = useMemo<
    Record<GardenBadgeId, { current: number; target: number; label: string }>
  >(() => {
    const bestHabitStreak = Math.max(
      gardenProgress.streakDays,
      ...state.habits.map((h) => calculateHabitStreak(h.completedDates, todayISO)),
      0
    );
    const totalStudyHours = Math.round(
      state.studySubjects.reduce((sum, s) => sum + Math.max(0, s.hours), 0) * 10
    ) / 10;
    const finishedGoals = state.goals.filter((g) => g.progress >= 100).length;
    const finishedBooks = state.books.filter((b) => b.status === 'Finished').length;

    const last7 = new Set(getLastNDays(7, todayISO));
    const areas = [
      state.tasks.some((t) => t.completed && ((t.completedAt && last7.has(t.completedAt)) || last7.has(t.dueDate))),
      state.habits.some((h) => h.completedDates.some((d) => last7.has(d))),
      state.workouts.some((w) => last7.has(w.date)),
      state.journalEntries.some((j) => last7.has(j.date)),
    ].filter(Boolean).length;

    return {
      first_seed: {
        current: gardenProgress.xp > 0 || plantedPlots.length > 0 ? 1 : 0,
        target: 1,
        label: gardenProgress.xp > 0 ? 'Earned XP' : 'Complete any action',
      },
      seven_day_rhythm: {
        current: Math.min(7, bestHabitStreak),
        target: 7,
        label: `${Math.min(7, bestHabitStreak)} / 7 day streak`,
      },
      focus_scholar: {
        current: Math.min(5, totalStudyHours),
        target: 5,
        label: `${Math.min(5, totalStudyHours)} / 5 study hrs`,
      },
      goal_finisher: {
        current: Math.min(1, finishedGoals),
        target: 1,
        label: `${finishedGoals} completed`,
      },
      balanced_week: {
        current: areas,
        target: 4,
        label: `${areas} / 4 areas active`,
      },
      bookworm: {
        current: Math.min(1, finishedBooks),
        target: 1,
        label: `${finishedBooks} finished`,
      },
      traveler: {
        current: Math.min(1, state.trips.length),
        target: 1,
        label: `${state.trips.length} trip${state.trips.length === 1 ? '' : 's'} planned`,
      },
      zen_gardener: {
        current: Math.min(3, bloomedCount),
        target: 3,
        label: `${Math.min(3, bloomedCount)} / 3 blooms`,
      },
    };
  }, [gardenProgress, state, todayISO, plantedPlots.length, bloomedCount]);

  // Build readable XP Activity log from awardedEvents (newest first)
  const activityFeed = useMemo<ActivityEntry[]>(() => {
    const taskMap = new Map(state.tasks.map((t) => [t.id, t]));
    const habitMap = new Map(state.habits.map((h) => [h.id, h]));
    const subjectMap = new Map(state.studySubjects.map((s) => [s.id, s]));
    const goalMap = new Map(state.goals.map((g) => [g.id, g]));
    const workoutMap = new Map(state.workouts.map((w) => [w.id, w]));
    const bookMap = new Map(state.books.map((b) => [b.id, b]));

    return [...gardenProgress.awardedEvents]
      .reverse()
      .map((key): ActivityEntry | null => {
        if (key.startsWith('task:')) {
          const id = key.slice(5);
          const item = taskMap.get(id);
          return {
            key,
            label: item ? item.title : 'Completed task',
            category: 'Task',
            xp: GARDEN_XP_VALUES.task,
            detail: item?.completedAt ? formatReadableDate(item.completedAt, false) : 'Task completion',
          };
        }
        if (key.startsWith('habit:')) {
          const [, id, date] = key.split(':');
          const item = habitMap.get(id);
          return {
            key,
            label: item ? item.title : 'Habit check-in',
            category: 'Habit',
            xp: GARDEN_XP_VALUES.habit,
            detail: date ? formatReadableDate(date, false) : 'Daily check-in',
          };
        }
        if (key.startsWith('study:') || key.startsWith('study_base:')) {
          const parts = key.split(':');
          const subjectId = parts[1];
          const item = subjectMap.get(subjectId);
          return {
            key,
            label: item ? `${item.subject} focus block` : 'Study focus block',
            category: 'Study',
            xp: GARDEN_XP_VALUES.study,
            detail: key.startsWith('study_base:') ? 'Initial history credit' : '25m+ milestone',
          };
        }
        if (key.startsWith('goal50:')) {
          const id = key.slice(7);
          const item = goalMap.get(id);
          return {
            key,
            label: item ? `${item.title} (50%)` : 'Goal reached 50%',
            category: 'Goal',
            xp: GARDEN_XP_VALUES.goal50,
            detail: 'Halfway milestone',
          };
        }
        if (key.startsWith('goal100:')) {
          const id = key.slice(8);
          const item = goalMap.get(id);
          return {
            key,
            label: item ? `${item.title} (100%)` : 'Goal completed',
            category: 'Goal',
            xp: GARDEN_XP_VALUES.goal100,
            detail: 'Goal finished',
          };
        }
        if (key.startsWith('workout:')) {
          const id = key.slice(8);
          const item = workoutMap.get(id);
          return {
            key,
            label: item ? `${item.name || item.type}` : 'Logged workout',
            category: 'Workout',
            xp: GARDEN_XP_VALUES.workout,
            detail: item ? `${item.durationMinutes} min · ${formatReadableDate(item.date, false)}` : 'Health activity',
          };
        }
        if (key.startsWith('book:')) {
          const id = key.slice(5);
          const item = bookMap.get(id);
          return {
            key,
            label: item ? `Finished "${item.title}"` : 'Finished book',
            category: 'Reading',
            xp: GARDEN_XP_VALUES.book,
            detail: item?.author || 'Book completion',
          };
        }
        if (key.startsWith('journal:')) {
          const date = key.slice(8);
          return {
            key,
            label: 'Daily journal reflection',
            category: 'Journal',
            xp: GARDEN_XP_VALUES.journal,
            detail: date ? formatReadableDate(date, false) : 'Journal entry',
          };
        }
        return null;
      })
      .filter((entry): entry is ActivityEntry => entry !== null);
  }, [gardenProgress.awardedEvents, state]);

  // Daily activity summary computed strictly for todayISO
  const todaySummary = useMemo(() => {
    const tasksToday = state.tasks.filter(
      (t) => t.completed && (t.completedAt ?? t.dueDate) === todayISO
    ).length;
    const habitsToday = state.habits.filter((h) => h.completedDates.includes(todayISO)).length;
    const workoutsToday = state.workouts.filter((w) => w.date === todayISO).length;
    const journalToday = state.journalEntries.some((j) => j.date === todayISO) ? 1 : 0;
    const estimatedTodayXP =
      tasksToday * GARDEN_XP_VALUES.task +
      habitsToday * GARDEN_XP_VALUES.habit +
      workoutsToday * GARDEN_XP_VALUES.workout +
      journalToday * GARDEN_XP_VALUES.journal;

    return { tasksToday, habitsToday, workoutsToday, journalToday, estimatedTodayXP };
  }, [state, todayISO]);

  const tabButtonClass = (tab: GardenTab) =>
    `rounded-lg px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
      activeTab === tab
        ? 'bg-white text-[#1E1B2E] shadow-sm dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
        : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]'
    }`;

  return (
    <div className="view-enter mx-auto max-w-[1220px] space-y-6">
      {/* Header & Level Hero */}
      <section className="planner-card overflow-hidden">
        <div className="bg-gradient-to-br from-[#E3F4EC]/80 via-[#FAF9F6] to-[#EFEBF9]/80 p-6 sm:p-7 dark:from-[#1B2B25] dark:via-[#1C1E2A] dark:to-[#242038]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[12.5px] font-medium text-[#2F8D6A] dark:text-[#9BE0C4]">
                Level {levelInfo.level} · {levelInfo.title}
              </p>
              <h1 className="mt-1 font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] sm:text-[32px] dark:text-[#F2F0F7]">
                Your Pastel Garden
              </h1>
              <p className="mt-1 max-w-xl text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
                Every task, habit, focus block, and reflection nurtures Dew Drops and calm growth. Plants rest gently if you miss a day—nothing is ever lost.
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-[#C6E8D9] bg-white/85 px-4 py-3 dark:border-[#2B4E42] dark:bg-[#13141B]/80">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E5F1FA] text-[#3F7FB8] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]">
                <Droplets className="h-5 w-5" />
              </div>
              <div>
                <p className="font-mono text-[20px] font-bold leading-none tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {gardenProgress.dewDrops}
                </p>
                <p className="mt-1 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">Dew Drops</p>
              </div>
            </div>
          </div>

          {/* XP Progress Bar */}
          <div className="mt-6 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <span className="font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                <span className="font-mono font-semibold tabular-nums">{gardenProgress.xp}</span> XP total
              </span>
              <span className="font-mono tabular-nums text-[#5B556B] dark:text-[#B8B3C8]">
                {levelInfo.xpIntoLevel} / {levelInfo.xpNeededForNext} XP to Level {levelInfo.level + 1}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/80 dark:bg-[#13141B]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#5BB693] to-[#8E78DB] transition-all duration-300"
                style={{ width: `${levelInfo.progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Garden Stats Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="planner-card flex items-center gap-3.5 p-4 sm:p-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]">
            <Sprout className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Level</p>
            <p className="font-mono text-[20px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
              {levelInfo.level}
            </p>
          </div>
        </div>

        <div className="planner-card flex items-center gap-3.5 p-4 sm:p-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F7F0DF] text-[#7F5C1E] dark:bg-[#332B1F] dark:text-[#EED096]">
            <Flame className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Watering streak</p>
            <p className="font-mono text-[20px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
              {gardenProgress.streakDays}d
            </p>
          </div>
        </div>

        <div className="planner-card flex items-center gap-3.5 p-4 sm:p-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E3F4EC] text-[#2F8D6A] dark:bg-[#1E332C] dark:text-[#9CE0C5]">
            <Flower2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Total plants</p>
            <p className="font-mono text-[20px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
              {plantedPlots.length} / {gardenProgress.gardenPlots.length}
            </p>
            <p className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
              {bloomedCount} blooming
            </p>
          </div>
        </div>

        <div className="planner-card flex items-center gap-3.5 p-4 sm:p-5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FAE8EF] text-[#C0567E] dark:bg-[#382330] dark:text-[#F4B8CE]">
            <Award className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Achievements</p>
            <p className="font-mono text-[20px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
              {gardenProgress.unlockedBadges.length} / {BADGE_DEFINITIONS.length}
            </p>
          </div>
        </div>
      </div>

      {/* Inline Action Feedback */}
      {actionNotice && (
        <div
          role="status"
          className={
            actionNotice.tone === 'success'
              ? 'rounded-xl border border-[#C6E8D9] bg-[#E3F4EC] px-4 py-2.5 text-[13px] font-medium text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]'
              : 'rounded-xl border border-[#EBDDC0] bg-[#F7F0DF] px-4 py-2.5 text-[13px] font-medium text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]'
          }
        >
          {actionNotice.text}
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#E6E2D8] bg-[#F2F0EA] p-1 dark:border-[#2C2F40] dark:bg-[#171923]">
        <button type="button" onClick={() => setActiveTab('garden')} className={tabButtonClass('garden')}>
          My Garden
        </button>
        <button type="button" onClick={() => setActiveTab('rewards')} className={tabButtonClass('rewards')}>
          Rewards &amp; Unlocks
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('achievements')}
          className={tabButtonClass('achievements')}
        >
          Achievements
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          className={tabButtonClass('activity')}
        >
          XP Activity
        </button>
      </div>

      {/* TAB 1: Interactive Pastel Garden */}
      {activeTab === 'garden' && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Garden Bed */}
          <Card className="lg:col-span-8">
            <CardHeader
              title="Sanctuary plots"
              subtitle="Select any plot to plant a seed or water with Dew Drops. Corner slots hold unlocked decorations."
            />

            <div className="rounded-2xl border border-[#D4E6DC] bg-gradient-to-b from-[#EDF6F0] to-[#F6F1E7] p-4 sm:p-5 dark:border-[#2C3F37] dark:bg-gradient-to-b dark:from-[#1B2621] dark:to-[#1F1D22]">
              {/* Top decoration row */}
              <div className="mb-3 flex items-center justify-between gap-2">
                {[0, 1].map((slotIdx) => {
                  const decorId = decorations[slotIdx];
                  const active = selectedDecorSlot === slotIdx;
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      onClick={() => setSelectedDecorSlot(active ? null : slotIdx)}
                      title={DECORATION_SLOT_LABELS[slotIdx]}
                      className={`flex h-12 min-w-[110px] items-center justify-center gap-2 rounded-xl border px-3 text-[11.5px] font-medium transition-colors ${
                        active
                          ? 'border-[#735BC4] bg-white text-[#4C3696] dark:border-[#9B85EC] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                          : decorId
                            ? 'border-[#D9E5DC] bg-white/75 text-[#5B556B] hover:bg-white dark:border-[#30423B] dark:bg-[#1C1E2A]/80 dark:text-[#B8B3C8]'
                            : 'border-dashed border-[#C7D7CE] bg-white/40 text-[#7B758A] hover:bg-white/70 dark:border-[#31423B] dark:bg-transparent dark:text-[#8E89A3]'
                      }`}
                    >
                      {decorId ? (
                        <>
                          <DecorationArtwork id={decorId} size={28} />
                          <span className="hidden truncate sm:inline">{DECORATION_MAP[decorId].name}</span>
                        </>
                      ) : (
                        <span>+ Decor</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 3x3 Interactive Plant Plots */}
              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                {gardenProgress.gardenPlots.map((plot) => {
                  const isSelected = plot.index === selectedPlotIndex && selectedDecorSlot === null;
                  const species = plot.speciesId ? PLANT_CATALOG_MAP[plot.speciesId] : null;
                  const stage = getGrowthStageFromWater(plot.waterCount);
                  const resting = isPlotResting(plot, todayISO);
                  const pct = Math.min(100, Math.round((plot.waterCount / GROWTH_STAGE_THRESHOLDS.bloom) * 100));

                  return (
                    <button
                      key={plot.index}
                      type="button"
                      onClick={() => {
                        setSelectedDecorSlot(null);
                        setConfirmReplant(false);
                        setSelectedPlotIndex(plot.index);
                      }}
                      className={`group relative flex min-h-[132px] flex-col items-center justify-between overflow-hidden rounded-2xl border p-2.5 text-center transition-all duration-150 sm:min-h-[154px] sm:p-3 ${
                        isSelected
                          ? 'border-[#735BC4] bg-white shadow-sm dark:border-[#A48EF2] dark:bg-[#232135]'
                          : species
                            ? 'border-[#D7DFD7] bg-white/80 hover:bg-white dark:border-[#323A3B] dark:bg-[#1C1E2A]/85 dark:hover:bg-[#222536]'
                            : 'border-dashed border-[#C7C1B2] bg-[#FAF7F0]/70 hover:bg-white/85 dark:border-[#35394A] dark:bg-[#171923]/60 dark:hover:bg-[#1E2130]'
                      }`}
                    >
                      {waterRipplePlot === plot.index && (
                        <span
                          aria-hidden="true"
                          className="garden-water-ripple pointer-events-none absolute inset-0 m-auto h-16 w-16 rounded-full border-2 border-[#63A1D6] bg-[#E5F1FA]/40"
                        />
                      )}

                      {species ? (
                        <>
                          <div className="garden-pop flex flex-1 items-center justify-center">
                            <PlantArtwork
                              speciesId={species.id}
                              stage={stage}
                              resting={resting}
                              size={74}
                            />
                          </div>
                          <div className="w-full space-y-1">
                            <p className="truncate text-[12px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                              {species.name}
                            </p>
                            <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-[#7B758A] dark:text-[#8E89A3]">
                              <span>{STAGE_LABELS[stage]}</span>
                              {resting && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#9E7442] dark:text-[#EED096]">Resting</span>
                                </>
                              )}
                            </div>
                            <div className="mx-auto h-1.5 w-full max-w-[92px] overflow-hidden rounded-full bg-[#ECE8DF] dark:bg-[#2C2F40]">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  width: `${pct}%`,
                                  backgroundColor: PASTEL_STYLES[species.color].barHex,
                                }}
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-[#7B758A] dark:text-[#8E89A3]">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-dashed border-[#CBC5B8] bg-white/70 transition-colors group-hover:border-[#735BC4] group-hover:text-[#735BC4] dark:border-[#3D4154] dark:bg-[#1C1E2A]">
                            <Plus className="h-4 w-4" />
                          </div>
                          <span className="text-[11.5px] font-medium">Plant seed</span>
                          <span className="text-[10.5px] opacity-75">Plot {plot.index + 1}</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Bottom decoration row */}
              <div className="mt-3 flex items-center justify-between gap-2">
                {[2, 3].map((slotIdx) => {
                  const decorId = decorations[slotIdx];
                  const active = selectedDecorSlot === slotIdx;
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      onClick={() => setSelectedDecorSlot(active ? null : slotIdx)}
                      title={DECORATION_SLOT_LABELS[slotIdx]}
                      className={`flex h-12 min-w-[110px] items-center justify-center gap-2 rounded-xl border px-3 text-[11.5px] font-medium transition-colors ${
                        active
                          ? 'border-[#735BC4] bg-white text-[#4C3696] dark:border-[#9B85EC] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                          : decorId
                            ? 'border-[#D9E5DC] bg-white/75 text-[#5B556B] hover:bg-white dark:border-[#30423B] dark:bg-[#1C1E2A]/80 dark:text-[#B8B3C8]'
                            : 'border-dashed border-[#C7D7CE] bg-white/40 text-[#7B758A] hover:bg-white/70 dark:border-[#31423B] dark:bg-transparent dark:text-[#8E89A3]'
                      }`}
                    >
                      {decorId ? (
                        <>
                          <DecorationArtwork id={decorId} size={28} />
                          <span className="hidden truncate sm:inline">{DECORATION_MAP[decorId].name}</span>
                        </>
                      ) : (
                        <span>+ Decor</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          {/* Right Inspector: Plot OR Decoration Slot */}
          <Card className="lg:col-span-4">
            {selectedDecorSlot !== null ? (
              <div className="space-y-4">
                <CardHeader
                  title={DECORATION_SLOT_LABELS[selectedDecorSlot]}
                  subtitle="Place an unlocked garden decoration in this corner."
                />
                <div className="space-y-2">
                  {DECORATION_CATALOG.map((decor) => {
                    const unlocked = levelInfo.level >= decor.unlockLevel;
                    const placedHere = decorations[selectedDecorSlot] === decor.id;
                    return (
                      <button
                        key={decor.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          updateDecorSlot(selectedDecorSlot, decor.id);
                          showNotice(`Placed ${decor.name} in ${DECORATION_SLOT_LABELS[selectedDecorSlot]}.`);
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                          placedHere
                            ? 'border-[#735BC4] bg-[#EFEBF9]/70 dark:border-[#A48EF2] dark:bg-[#2A2542]'
                            : unlocked
                              ? 'border-[#E6E2D8] hover:bg-[#FAF9F6] dark:border-[#2C2F40] dark:hover:bg-[#242736]'
                              : 'cursor-not-allowed border-[#E6E2D8] opacity-60 dark:border-[#2C2F40]'
                        }`}
                      >
                        <DecorationArtwork id={decor.id} size={38} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                            {decor.name}
                          </p>
                          <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                            {unlocked ? decor.description : `Unlocks at Level ${decor.unlockLevel}`}
                          </p>
                        </div>
                        {!unlocked && <Lock className="h-4 w-4 shrink-0 text-[#7B758A] dark:text-[#8E89A3]" />}
                        {placedHere && <Check className="h-4 w-4 shrink-0 text-[#735BC4]" />}
                      </button>
                    );
                  })}
                </div>

                {decorations[selectedDecorSlot] && (
                  <button
                    type="button"
                    onClick={() => {
                      updateDecorSlot(selectedDecorSlot, null);
                      showNotice('Decoration cleared from corner.', 'info');
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E6E2D8] px-3 py-2 text-[12.5px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:hover:bg-[#242736] dark:border-[#2C2F40] dark:text-[#B8B3C8]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear decoration
                  </button>
                )}
              </div>
            ) : selectedSpecies ? (
              <div className="space-y-4">
                <CardHeader
                  title={selectedSpecies.name}
                  subtitle={`Plot ${selectedPlot.index + 1} · Stage: ${STAGE_LABELS[selectedStage]}`}
                />

                <div className="flex flex-col items-center rounded-2xl border border-[#EFECE4] bg-[#FAF9F6] py-5 dark:border-[#262939] dark:bg-[#13141B]">
                  <PlantArtwork
                    speciesId={selectedSpecies.id}
                    stage={selectedStage}
                    resting={selectedResting}
                    size={112}
                  />
                  <p className="mt-2 max-w-[240px] text-center text-[12.5px] italic text-[#5B556B] dark:text-[#B8B3C8]">
                    {selectedSpecies.bloomNote}
                  </p>
                </div>

                {selectedResting && (
                  <div className="rounded-xl border border-[#EBDDC0] bg-[#F7F0DF] px-3.5 py-2.5 text-[12px] text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]">
                    Resting gently after a quiet pause. Water once whenever you return—your plant never disappears.
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                      Growth progress
                    </span>
                    <span className="font-mono tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                      {selectedPlot.waterCount} / {GROWTH_STAGE_THRESHOLDS.bloom} waterings
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.round((selectedPlot.waterCount / GROWTH_STAGE_THRESHOLDS.bloom) * 100))}%`,
                        backgroundColor: PASTEL_STYLES[selectedSpecies.color].barHex,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                    <span>Seed (0)</span>
                    <span>Sprout (1)</span>
                    <span>Bud (3)</span>
                    <span>Bloom (6)</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleWater(selectedPlot.index)}
                  disabled={gardenProgress.dewDrops < 1}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#3F7FB8] px-4 py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[#326B9E] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Droplets className="h-4 w-4" />
                  Water plant (-1 Dew Drop)
                </button>
                {gardenProgress.dewDrops < 1 && (
                  <p className="text-center text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                    Complete a task, habit, workout, or journal entry to earn Dew Drops.
                  </p>
                )}

                <div className="border-t border-[#EFECE4] pt-3 dark:border-[#262939]">
                  {!confirmReplant ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReplant(true)}
                      className="w-full rounded-xl border border-[#E6E2D8] px-3 py-2 text-[12.5px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:hover:bg-[#242736] dark:border-[#2C2F40] dark:text-[#B8B3C8]"
                    >
                      Change plant species
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-[12px] text-[#5B556B] dark:text-[#B8B3C8]">
                        Choose a new seed (resets this plot to Seed):
                      </p>
                      <div className="max-h-[200px] space-y-1.5 overflow-y-auto">
                        {PLANT_CATALOG.filter((p) => levelInfo.level >= p.unlockLevel).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handlePlant(selectedPlot.index, p.id)}
                            className="flex w-full items-center gap-2.5 rounded-xl border border-[#E6E2D8] p-2 text-left hover:bg-[#FAF9F6] dark:border-[#2C2F40] dark:hover:bg-[#242736]"
                          >
                            <PlantArtwork speciesId={p.id} stage="bloom" size={32} />
                            <span className="text-[12.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                              {p.name}
                            </span>
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmReplant(false)}
                        className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3] underline"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <CardHeader
                  title={`Plant in Plot ${selectedPlot.index + 1}`}
                  subtitle="Choose an unlocked seed to begin growing."
                />
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {PLANT_CATALOG.map((species) => {
                    const unlocked = levelInfo.level >= species.unlockLevel;
                    return (
                      <button
                        key={species.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => handlePlant(selectedPlot.index, species.id)}
                        className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                          unlocked
                            ? 'border-[#E6E2D8] bg-[#FAF9F6] hover:border-[#735BC4] hover:bg-white dark:border-[#2C2F40] dark:bg-[#13141B] dark:hover:border-[#9B85EC]'
                            : 'cursor-not-allowed border-[#E6E2D8] opacity-55 dark:border-[#2C2F40]'
                        }`}
                      >
                        <PlantArtwork speciesId={species.id} stage="bloom" size={44} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                            {species.name}
                          </p>
                          <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                            {unlocked ? species.description : `Unlocks at Level ${species.unlockLevel}`}
                          </p>
                        </div>
                        {!unlocked && <Lock className="h-4 w-4 shrink-0 text-[#7B758A] dark:text-[#8E89A3]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 2: Rewards & Unlocks */}
      {activeTab === 'rewards' && (
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Plant catalog"
              subtitle="Reach new levels by earning XP to unlock every pastel species."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PLANT_CATALOG.map((species) => {
                const unlocked = levelInfo.level >= species.unlockLevel;
                return (
                  <div
                    key={species.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 ${
                      unlocked
                        ? 'border-[#E6E2D8] bg-[#FAF9F6] dark:border-[#2C2F40] dark:bg-[#13141B]'
                        : 'border-[#E6E2D8] bg-[#F4F2EC]/60 opacity-75 dark:border-[#2C2F40] dark:bg-[#171923]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                        <span>Level {species.unlockLevel}</span>
                        {unlocked ? (
                          <span className="font-medium text-[#2F8D6A] dark:text-[#9BE0C4]">
                            Unlocked
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <Lock className="h-3 w-3" /> Locked
                          </span>
                        )}
                      </div>
                      <div className="my-3 flex justify-center">
                        <PlantArtwork
                          speciesId={species.id}
                          stage={unlocked ? 'bloom' : 'bud'}
                          resting={!unlocked}
                          size={78}
                        />
                      </div>
                      <p className="text-[14px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {species.name}
                      </p>
                      <p className="mt-1 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        {species.description}
                      </p>
                    </div>
                    {unlocked && (
                      <button
                        type="button"
                        onClick={() => {
                          const emptyPlot = gardenProgress.gardenPlots.find((p) => !p.speciesId);
                          setSelectedDecorSlot(null);
                          setSelectedPlotIndex(emptyPlot ? emptyPlot.index : 0);
                          setActiveTab('garden');
                        }}
                        className="mt-3 w-full rounded-xl bg-[#EFEBF9] px-3 py-1.5 text-[12px] font-medium text-[#4C3696] transition-colors hover:bg-[#E2DAF6] dark:bg-[#2A2542] dark:text-[#DCD3FC]"
                      >
                        Place in garden
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Garden decorations"
              subtitle="Decorate the four corners of your pastel sanctuary as you level up."
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DECORATION_CATALOG.map((decor) => {
                const unlocked = levelInfo.level >= decor.unlockLevel;
                return (
                  <div
                    key={decor.id}
                    className={`flex items-start gap-3.5 rounded-2xl border p-4 ${
                      unlocked
                        ? 'border-[#E6E2D8] bg-[#FAF9F6] dark:border-[#2C2F40] dark:bg-[#13141B]'
                        : 'border-[#E6E2D8] bg-[#F4F2EC]/60 opacity-75 dark:border-[#2C2F40] dark:bg-[#171923]'
                    }`}
                  >
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white dark:bg-[#1C1E2A]">
                      <DecorationArtwork id={decor.id} size={42} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                        <span>Level {decor.unlockLevel}</span>
                        <span>{unlocked ? 'Unlocked' : 'Locked'}</span>
                      </div>
                      <p className="mt-0.5 text-[14px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {decor.name}
                      </p>
                      <p className="mt-1 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        {decor.description}
                      </p>
                      {unlocked && (
                        <button
                          type="button"
                          onClick={() => {
                            const emptySlot = decorations.findIndex((d) => d === null);
                            const target = emptySlot >= 0 ? emptySlot : 0;
                            updateDecorSlot(target, decor.id);
                            setSelectedDecorSlot(target);
                            setActiveTab('garden');
                            showNotice(`Placed ${decor.name} in ${DECORATION_SLOT_LABELS[target]}.`);
                          }}
                          className="mt-2.5 text-[12px] font-medium text-[#735BC4] hover:underline dark:text-[#B9A7F8]"
                        >
                          Place in corner
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* TAB 3: Achievements */}
      {activeTab === 'achievements' && (
        <Card>
          <CardHeader
            title="Achievement badges"
            subtitle={`${gardenProgress.unlockedBadges.length} of ${BADGE_DEFINITIONS.length} unlocked across your 2027 journey.`}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {BADGE_DEFINITIONS.map((badge) => {
              const unlocked = gardenProgress.unlockedBadges.includes(badge.id);
              const prog = badgeProgressMap[badge.id];
              const pct =
                prog.target > 0 ? Math.min(100, Math.round((prog.current / prog.target) * 100)) : 0;
              const style = PASTEL_STYLES[badge.color];

              return (
                <div
                  key={badge.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 ${
                    unlocked
                      ? `${style.borderSoft} ${style.softBg}`
                      : 'border-[#E6E2D8] bg-[#FAF9F6] opacity-80 dark:border-[#2C2F40] dark:bg-[#13141B]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                          unlocked
                            ? 'bg-white/80 text-[#1E1B2E] dark:bg-[#13141B]/70 dark:text-[#F2F0F7]'
                            : 'bg-[#ECE8DF] text-[#7B758A] dark:bg-[#242736] dark:text-[#8E89A3]'
                        }`}
                      >
                        {unlocked ? <Award className="h-4.5 w-4.5" /> : <Lock className="h-4 w-4" />}
                      </div>
                      <span
                        className={`text-[11px] font-medium ${
                          unlocked ? style.softText : 'text-[#7B758A] dark:text-[#8E89A3]'
                        }`}
                      >
                        {unlocked ? 'Unlocked' : 'Locked'}
                      </span>
                    </div>
                    <p className="mt-3 text-[14.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                      {badge.title}
                    </p>
                    <p className="mt-1 text-[12px] text-[#5B556B] dark:text-[#B8B3C8]">
                      {badge.description}
                    </p>
                  </div>

                  <div className="mt-4 space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/70 dark:bg-[#242736]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${unlocked ? 100 : pct}%`,
                          backgroundColor: unlocked ? style.barHex : '#B7B1A3',
                        }}
                      />
                    </div>
                    <p className="font-mono text-[11px] tabular-nums text-[#5B556B] dark:text-[#B8B3C8]">
                      {unlocked ? 'Completed' : prog.label}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* TAB 4: XP Activity & Daily Summary */}
      {activeTab === 'activity' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-4">
            <CardHeader title="Today’s summary" subtitle={formatReadableDate(todayISO)} />
            <div className="space-y-3 text-[13.5px]">
              <div className="flex items-center justify-between border-b border-[#EFECE4] pb-2.5 dark:border-[#262939]">
                <span className="text-[#5B556B] dark:text-[#B8B3C8]">Estimated XP today</span>
                <span className="font-mono font-semibold tabular-nums text-[#2F8D6A] dark:text-[#9BE0C4]">
                  +{todaySummary.estimatedTodayXP} XP
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5B556B] dark:text-[#B8B3C8]">Tasks completed</span>
                <span className="font-mono tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {todaySummary.tasksToday}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5B556B] dark:text-[#B8B3C8]">Habits checked</span>
                <span className="font-mono tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {todaySummary.habitsToday}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5B556B] dark:text-[#B8B3C8]">Workouts logged</span>
                <span className="font-mono tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {todaySummary.workoutsToday}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5B556B] dark:text-[#B8B3C8]">Journal entry</span>
                <span className="font-mono tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {todaySummary.journalToday > 0 ? 'Done' : 'Not yet'}
                </span>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-3.5 text-[12px] text-[#5B556B] dark:border-[#262939] dark:bg-[#13141B] dark:text-[#B8B3C8]">
              <p className="font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">How XP is earned</p>
              <p className="mt-1.5 leading-relaxed">
                Task +{GARDEN_XP_VALUES.task} · Habit +{GARDEN_XP_VALUES.habit} · Study 25m+ +{GARDEN_XP_VALUES.study} · Workout +{GARDEN_XP_VALUES.workout} · Journal +{GARDEN_XP_VALUES.journal} · Goal 50% +{GARDEN_XP_VALUES.goal50} · Goal 100% +{GARDEN_XP_VALUES.goal100} · Book finished +{GARDEN_XP_VALUES.book}.
              </p>
            </div>
          </Card>

          <Card className="lg:col-span-8">
            <CardHeader
              title="Recently earned XP"
              subtitle="Each completed action awards XP once to keep growth calm and honest."
            />
            {activityFeed.length === 0 ? (
              <div className="py-10 text-center text-[13.5px] text-[#7B758A] dark:text-[#8E89A3]">
                Complete a task, habit, workout, study session, or journal entry to earn your first XP.
              </div>
            ) : (
              <ul className="max-h-[420px] divide-y divide-[#EFECE4] overflow-y-auto pr-1 dark:divide-[#262939]">
                {activityFeed.slice(0, 40).map((entry) => (
                  <li key={entry.key} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {entry.label}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        <span>{entry.category}</span>
                        <span aria-hidden="true">·</span>
                        <Clock className="h-3 w-3 shrink-0" />
                        <span>{entry.detail}</span>
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[13px] font-semibold tabular-nums text-[#2F8D6A] dark:text-[#9BE0C4]">
                      +{entry.xp} XP
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
