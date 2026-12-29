import type {
  GardenBadgeId,
  GardenGrowthStage,
  GardenPlantSpeciesId,
  GardenPlot,
  GardenProgress,
  PastelColor,
  PlannerState,
} from '../types/planner';
import { addDaysISO, calculateHabitStreak, getLastNDays, getTodayISO, isValidISODate } from './dateUtils';

// =============================================================================
// Approved XP Rules & Level Curve
// =============================================================================

export const GARDEN_XP_VALUES = {
  task: 15,
  habit: 10,
  study: 20, // awarded per 25m+ (~0.4h+) study milestone block
  goal50: 30,
  goal100: 100,
  workout: 15,
  book: 60,
  journal: 10,
} as const;

export type GardenXPActionType = keyof typeof GARDEN_XP_VALUES;

/** Minimum study increment (hours) to count as a 25-minute focus milestone. */
export const STUDY_XP_BLOCK_HOURS = 25 / 60; // ~0.4167h

/** Number of interactive garden plots shown in the cozy pastel garden. */
export const GARDEN_PLOT_COUNT = 9;

/** Waterings required per growth stage (seed -> sprout -> bud -> bloom). */
export const GROWTH_STAGE_THRESHOLDS = {
  seed: 0,
  sprout: 1,
  bud: 3,
  bloom: 6,
} as const;

/** Safety cap on stored event deduplication keys to keep JSONB payload compact. */
const MAX_AWARDED_EVENTS = 5000;

/**
 * Cumulative XP required to reach `level` (1-indexed).
 * Progression curve: L1 = 0, L2 = 100 (+100), L3 = 220 (+120), L4 = 360 (+140), L5 = 520 (+160)...
 */
export function xpForLevel(level: number): number {
  const n = Math.max(1, Math.floor(level));
  if (n === 1) return 0;
  return 10 * (n - 1) * (n + 8);
}

/**
 * Returns the player's current level (>= 1) for a given total XP amount.
 */
export function getLevelFromXP(xp: number): number {
  const safeXP = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  let level = 1;
  while (xpForLevel(level + 1) <= safeXP) {
    level += 1;
    if (level >= 100) break;
  }
  return level;
}

/**
 * Cumulative XP threshold required to reach the next level.
 */
export function getXPForNextLevel(xp: number): number {
  const level = getLevelFromXP(xp);
  return xpForLevel(level + 1);
}

export interface LevelProgressInfo {
  level: number;
  currentLevelXP: number;
  nextLevelXP: number;
  xpIntoLevel: number;
  xpNeededForNext: number;
  progressPercent: number;
  title: string;
}

const LEVEL_TITLES: Array<{ minLevel: number; title: string }> = [
  { minLevel: 1, title: 'Seedling Keeper' },
  { minLevel: 3, title: 'Morning Gardener' },
  { minLevel: 5, title: 'Sunlit Cultivator' },
  { minLevel: 8, title: 'Blossom Steward' },
  { minLevel: 12, title: 'Sanctuary Curator' },
  { minLevel: 16, title: 'Zen Botanist' },
];

export function getLevelTitle(level: number): string {
  let matched = LEVEL_TITLES[0].title;
  for (const tier of LEVEL_TITLES) {
    if (level >= tier.minLevel) matched = tier.title;
  }
  return matched;
}

export function getLevelProgress(xp: number): LevelProgressInfo {
  const safeXP = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  const level = getLevelFromXP(safeXP);
  const currentLevelXP = xpForLevel(level);
  const nextLevelXP = xpForLevel(level + 1);
  const xpIntoLevel = safeXP - currentLevelXP;
  const xpNeededForNext = Math.max(1, nextLevelXP - currentLevelXP);
  const progressPercent = Math.min(100, Math.max(0, Math.round((xpIntoLevel / xpNeededForNext) * 100)));

  return {
    level,
    currentLevelXP,
    nextLevelXP,
    xpIntoLevel,
    xpNeededForNext,
    progressPercent,
    title: getLevelTitle(level),
  };
}

// =============================================================================
// Plant Catalog & Growth Stages
// =============================================================================

export interface GardenPlantDefinition {
  id: GardenPlantSpeciesId;
  name: string;
  color: PastelColor;
  unlockLevel: number;
  description: string;
  bloomNote: string;
}

export const PLANT_CATALOG: readonly GardenPlantDefinition[] = [
  {
    id: 'lavender_sprig',
    name: 'Lavender Sprig',
    color: 'lavender',
    unlockLevel: 1,
    description: 'Calming purple spikes that thrive on steady daily focus.',
    bloomNote: 'Symbol of clarity and gentle consistency.',
  },
  {
    id: 'mint_fern',
    name: 'Mint Fern',
    color: 'mint',
    unlockLevel: 1,
    description: 'Fresh feathery fronds that love daily wellness check-ins.',
    bloomNote: 'Symbol of renewal and quiet strength.',
  },
  {
    id: 'sky_bellflower',
    name: 'Sky Bellflower',
    color: 'sky',
    unlockLevel: 2,
    description: 'Soft periwinkle bells inspired by calm morning routines.',
    bloomNote: 'Symbol of open skies and fresh ideas.',
  },
  {
    id: 'honey_sunflower',
    name: 'Honey Sunflower',
    color: 'honey',
    unlockLevel: 3,
    description: 'Warm golden petals that tilt toward finished milestones.',
    bloomNote: 'Symbol of warmth and momentum.',
  },
  {
    id: 'sakura_blossom',
    name: 'Sakura Blossom',
    color: 'pink',
    unlockLevel: 4,
    description: 'Delicate blush petals rewarding mindful study and reflection.',
    bloomNote: 'Symbol of grace and presence.',
  },
  {
    id: 'clover_cluster',
    name: 'Clover Cluster',
    color: 'mint',
    unlockLevel: 5,
    description: 'Lush pastel greens celebrating balanced weekly rhythms.',
    bloomNote: 'Symbol of harmony and steady progress.',
  },
  {
    id: 'peony_bud',
    name: 'Peony Bloom',
    color: 'pink',
    unlockLevel: 6,
    description: 'Layered rose-pink blossoms for dedicated goal finishers.',
    bloomNote: 'Symbol of patience and celebration.',
  },
  {
    id: 'moon_lily',
    name: 'Moon Lily',
    color: 'lavender',
    unlockLevel: 8,
    description: 'Serene luminous blooms reserved for sanctuary masters.',
    bloomNote: 'Symbol of serenity and lasting peace.',
  },
] as const;

export const PLANT_CATALOG_MAP: Record<GardenPlantSpeciesId, GardenPlantDefinition> =
  PLANT_CATALOG.reduce(
    (acc, plant) => {
      acc[plant.id] = plant;
      return acc;
    },
    {} as Record<GardenPlantSpeciesId, GardenPlantDefinition>
  );

export function getUnlockedPlantsForLevel(level: number): GardenPlantDefinition[] {
  return PLANT_CATALOG.filter((p) => level >= p.unlockLevel);
}

export function getGrowthStageFromWater(waterCount: number): GardenGrowthStage {
  const safe = Math.max(0, Math.floor(Number.isFinite(waterCount) ? waterCount : 0));
  if (safe >= GROWTH_STAGE_THRESHOLDS.bloom) return 'bloom';
  if (safe >= GROWTH_STAGE_THRESHOLDS.bud) return 'bud';
  if (safe >= GROWTH_STAGE_THRESHOLDS.sprout) return 'sprout';
  return 'seed';
}

export function isPlotResting(plot: GardenPlot, todayISO: string = getTodayISO()): boolean {
  if (!plot.speciesId || !plot.lastWateredDate) return false;
  if (!isValidISODate(plot.lastWateredDate) || !isValidISODate(todayISO)) return false;
  // Gentle resting state if not watered for 3+ days — plants NEVER die or get deleted.
  const cutoff = addDaysISO(todayISO, -2);
  return plot.lastWateredDate < cutoff;
}

// =============================================================================
// Achievement Badge Definitions
// =============================================================================

export interface GardenBadgeDefinition {
  id: GardenBadgeId;
  title: string;
  description: string;
  color: PastelColor;
}

export const BADGE_DEFINITIONS: readonly GardenBadgeDefinition[] = [
  {
    id: 'first_seed',
    title: 'First Seed',
    description: 'Earned your very first XP or planted a seed in your garden.',
    color: 'mint',
  },
  {
    id: 'seven_day_rhythm',
    title: '7-Day Rhythm',
    description: 'Maintained a 7-day habit or garden watering streak.',
    color: 'lavender',
  },
  {
    id: 'focus_scholar',
    title: 'Focus Scholar',
    description: 'Logged 5+ hours of study or 5 focus blocks.',
    color: 'sky',
  },
  {
    id: 'goal_finisher',
    title: 'Goal Finisher',
    description: 'Reached 100% completion on at least one goal.',
    color: 'honey',
  },
  {
    id: 'balanced_week',
    title: 'Balanced Week',
    description: 'Stayed active across tasks, habits, workouts, and journaling this week.',
    color: 'pink',
  },
  {
    id: 'bookworm',
    title: 'Bookworm',
    description: 'Finished reading at least one book.',
    color: 'lavender',
  },
  {
    id: 'traveler',
    title: 'Traveler',
    description: 'Planned or booked an adventure in Travel Planner.',
    color: 'sky',
  },
  {
    id: 'zen_gardener',
    title: 'Zen Gardener',
    description: 'Grew 3 plants to full bloom in your pastel garden.',
    color: 'mint',
  },
] as const;

export const VALID_BADGE_IDS = new Set<GardenBadgeId>(BADGE_DEFINITIONS.map((b) => b.id));
export const VALID_SPECIES_IDS = new Set<GardenPlantSpeciesId>(PLANT_CATALOG.map((p) => p.id));

// =============================================================================
// Default Factory & Sanitization
// =============================================================================

export function createEmptyGardenPlots(count: number = GARDEN_PLOT_COUNT): GardenPlot[] {
  return Array.from({ length: count }, (_, index) => ({
    index,
    speciesId: null,
    waterCount: 0,
    plantedDate: null,
    lastWateredDate: null,
  }));
}

export function createDefaultGardenProgress(): GardenProgress {
  return {
    xp: 0,
    dewDrops: 0,
    streakDays: 0,
    lastWateredDate: null,
    unlockedBadges: [],
    gardenPlots: createEmptyGardenPlots(GARDEN_PLOT_COUNT),
    awardedEvents: [],
    initializedFromHistory: false,
  };
}

export function sanitizeGardenPlots(raw: unknown): GardenPlot[] {
  const defaults = createEmptyGardenPlots(GARDEN_PLOT_COUNT);
  if (!Array.isArray(raw)) return defaults;

  const byIndex = new Map<number, GardenPlot>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const idx = Number(item.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= GARDEN_PLOT_COUNT) continue;
    const rawSpecies = typeof item.speciesId === 'string' ? item.speciesId : null;
    const speciesId =
      rawSpecies && VALID_SPECIES_IDS.has(rawSpecies as GardenPlantSpeciesId)
        ? (rawSpecies as GardenPlantSpeciesId)
        : null;
    const waterCount = Math.max(0, Math.floor(Number(item.waterCount) || 0));
    const plantedDate =
      typeof item.plantedDate === 'string' && isValidISODate(item.plantedDate)
        ? item.plantedDate
        : null;
    const lastWateredDate =
      typeof item.lastWateredDate === 'string' && isValidISODate(item.lastWateredDate)
        ? item.lastWateredDate
        : null;

    byIndex.set(idx, {
      index: idx,
      speciesId,
      waterCount,
      plantedDate,
      lastWateredDate,
    });
  }

  return defaults.map((fallback) => byIndex.get(fallback.index) ?? fallback);
}

export function sanitizeGardenProgress(raw: unknown): GardenProgress {
  if (!raw || typeof raw !== 'object') return createDefaultGardenProgress();
  const obj = raw as Record<string, unknown>;

  const xp = Math.max(0, Math.floor(Number(obj.xp) || 0));
  const dewDrops = Math.max(0, Math.floor(Number(obj.dewDrops ?? obj.dew_drops) || 0));
  const streakDays = Math.max(0, Math.floor(Number(obj.streakDays ?? obj.streak_days) || 0));
  const rawLastWatered = obj.lastWateredDate ?? obj.last_watered_date;
  const lastWateredDate =
    typeof rawLastWatered === 'string' && isValidISODate(rawLastWatered.slice(0, 10))
      ? rawLastWatered.slice(0, 10)
      : null;

  const rawBadges = obj.unlockedBadges ?? obj.unlocked_badges;
  const badgeSet = new Set<GardenBadgeId>();
  if (Array.isArray(rawBadges)) {
    for (const b of rawBadges) {
      if (typeof b === 'string' && VALID_BADGE_IDS.has(b as GardenBadgeId)) {
        badgeSet.add(b as GardenBadgeId);
      }
    }
  }

  const gardenPlots = sanitizeGardenPlots(obj.gardenPlots ?? obj.garden_plots);

  const rawEvents = obj.awardedEvents ?? obj.awarded_events;
  const eventSet = new Set<string>();
  if (Array.isArray(rawEvents)) {
    for (const ev of rawEvents) {
      if (typeof ev === 'string' && ev.trim()) {
        eventSet.add(ev.trim());
      }
    }
  }
  const awardedEvents = Array.from(eventSet).slice(-MAX_AWARDED_EVENTS);

  const initializedFromHistory = Boolean(
    obj.initializedFromHistory ?? obj.initialized_from_history ?? false
  );

  return {
    xp,
    dewDrops,
    streakDays,
    lastWateredDate,
    unlockedBadges: Array.from(badgeSet),
    gardenPlots,
    awardedEvents,
    initializedFromHistory,
  };
}

// =============================================================================
// Deterministic Event Keys (Anti-Farming Deduplication)
// =============================================================================

export const buildGardenEventKey = {
  task: (taskId: string) => `task:${taskId.trim()}`,
  habit: (habitId: string, isoDate: string) => `habit:${habitId.trim()}:${isoDate.trim()}`,
  studyBlock: (subjectId: string, isoDate: string, bucketIndex: number) =>
    `study:${subjectId.trim()}:${isoDate.trim()}:${Math.max(0, Math.floor(bucketIndex))}`,
  studyBaseline: (subjectId: string, blockIndex: number) =>
    `study_base:${subjectId.trim()}:${Math.max(0, Math.floor(blockIndex))}`,
  goal50: (goalId: string) => `goal50:${goalId.trim()}`,
  goal100: (goalId: string) => `goal100:${goalId.trim()}`,
  workout: (workoutId: string) => `workout:${workoutId.trim()}`,
  book: (bookId: string) => `book:${bookId.trim()}`,
  journal: (isoDate: string) => `journal:${isoDate.trim()}`,
};

// =============================================================================
// Badge Evaluation
// =============================================================================

export function evaluateUnlockedBadges(
  progress: GardenProgress,
  state?: Partial<PlannerState>,
  todayISO: string = getTodayISO()
): GardenBadgeId[] {
  const badges = new Set<GardenBadgeId>(progress.unlockedBadges);

  // First Seed: earned any XP or planted at least one seed
  if (progress.xp > 0 || progress.gardenPlots.some((p) => p.speciesId !== null)) {
    badges.add('first_seed');
  }

  // 7-Day Rhythm: garden watering streak OR any habit streak >= 7
  const hasHabit7Day = (state?.habits ?? []).some(
    (h) => calculateHabitStreak(h.completedDates, todayISO) >= 7
  );
  if (progress.streakDays >= 7 || hasHabit7Day) {
    badges.add('seven_day_rhythm');
  }

  // Focus Scholar: >= 5 study hours total OR >= 5 awarded study blocks
  const totalStudyHours = (state?.studySubjects ?? []).reduce(
    (sum, s) => sum + Math.max(0, Number(s.hours) || 0),
    0
  );
  const studyEvents = progress.awardedEvents.filter(
    (k) => k.startsWith('study:') || k.startsWith('study_base:')
  ).length;
  if (totalStudyHours >= 5 || studyEvents >= 5) {
    badges.add('focus_scholar');
  }

  // Goal Finisher: at least one goal at 100% OR goal100 event recorded
  const hasFinishedGoal =
    (state?.goals ?? []).some((g) => g.progress >= 100) ||
    progress.awardedEvents.some((k) => k.startsWith('goal100:'));
  if (hasFinishedGoal) {
    badges.add('goal_finisher');
  }

  // Balanced Week: activity across tasks, habits, workouts, and journal in the last 7 days
  if (state) {
    const last7 = new Set(getLastNDays(7, todayISO));
    const didTask = (state.tasks ?? []).some(
      (t) => t.completed && ((t.completedAt && last7.has(t.completedAt)) || last7.has(t.dueDate))
    );
    const didHabit = (state.habits ?? []).some((h) => h.completedDates.some((d) => last7.has(d)));
    const didWorkout = (state.workouts ?? []).some((w) => last7.has(w.date));
    const didJournal = (state.journalEntries ?? []).some((j) => last7.has(j.date));
    if (didTask && didHabit && didWorkout && didJournal) {
      badges.add('balanced_week');
    }
  }

  // Bookworm: at least one finished book
  const hasFinishedBook =
    (state?.books ?? []).some((b) => b.status === 'Finished') ||
    progress.awardedEvents.some((k) => k.startsWith('book:'));
  if (hasFinishedBook) {
    badges.add('bookworm');
  }

  // Traveler: at least one trip planned or booked
  if ((state?.trips ?? []).length > 0) {
    badges.add('traveler');
  }

  // Zen Gardener: 3+ plants in full bloom
  const bloomedCount = progress.gardenPlots.filter(
    (p) => p.speciesId !== null && getGrowthStageFromWater(p.waterCount) === 'bloom'
  ).length;
  if (bloomedCount >= 3) {
    badges.add('zen_gardener');
  }

  return Array.from(badges);
}

// =============================================================================
// XP Awarding (Pure, Anti-Farming)
// =============================================================================

export interface AwardXPResult {
  progress: GardenProgress;
  awarded: boolean;
  xpAdded: number;
  dewDropsAdded: number;
  leveledUp: boolean;
  previousLevel: number;
  newLevel: number;
  newlyUnlockedBadges: GardenBadgeId[];
}

export function awardGardenXP(
  current: GardenProgress,
  params: {
    eventKey: string;
    amount: number;
    state?: Partial<PlannerState>;
    todayISO?: string;
    dewDropsBonus?: number;
  }
): AwardXPResult {
  const key = params.eventKey.trim();
  const safeAmount = Math.max(0, Math.round(params.amount));
  const previousLevel = getLevelFromXP(current.xp);

  if (!key || safeAmount <= 0 || current.awardedEvents.includes(key)) {
    return {
      progress: current,
      awarded: false,
      xpAdded: 0,
      dewDropsAdded: 0,
      leveledUp: false,
      previousLevel,
      newLevel: previousLevel,
      newlyUnlockedBadges: [],
    };
  }

  // Grant +1 Dew Drop per completed action (plus any optional bonus) to keep watering rewarding.
  const dewDropsAdded = 1 + Math.max(0, Math.floor(params.dewDropsBonus ?? 0));
  const nextEvents = [...current.awardedEvents, key];
  const cappedEvents =
    nextEvents.length > MAX_AWARDED_EVENTS
      ? nextEvents.slice(nextEvents.length - MAX_AWARDED_EVENTS)
      : nextEvents;

  const tentative: GardenProgress = {
    ...current,
    xp: current.xp + safeAmount,
    dewDrops: current.dewDrops + dewDropsAdded,
    awardedEvents: cappedEvents,
  };

  const todayISO = params.todayISO ?? getTodayISO();
  const prevBadgeSet = new Set(current.unlockedBadges);
  const nextBadges = evaluateUnlockedBadges(tentative, params.state, todayISO);
  const newlyUnlockedBadges = nextBadges.filter((id) => !prevBadgeSet.has(id));
  const newLevel = getLevelFromXP(tentative.xp);

  return {
    progress: {
      ...tentative,
      unlockedBadges: nextBadges,
    },
    awarded: true,
    xpAdded: safeAmount,
    dewDropsAdded,
    leveledUp: newLevel > previousLevel,
    previousLevel,
    newLevel,
    newlyUnlockedBadges,
  };
}

// =============================================================================
// Garden Plot Actions: Plant & Water
// =============================================================================

export interface GardenActionResult {
  ok: boolean;
  progress: GardenProgress;
  error?: string;
}

export function plantGardenSpecies(
  current: GardenProgress,
  plotIndex: number,
  speciesId: GardenPlantSpeciesId,
  todayISO: string = getTodayISO()
): GardenActionResult {
  if (!Number.isInteger(plotIndex) || plotIndex < 0 || plotIndex >= GARDEN_PLOT_COUNT) {
    return { ok: false, progress: current, error: 'Invalid garden plot selected.' };
  }
  const species = PLANT_CATALOG_MAP[speciesId];
  if (!species) {
    return { ok: false, progress: current, error: 'Unknown plant species.' };
  }
  const level = getLevelFromXP(current.xp);
  if (level < species.unlockLevel) {
    return {
      ok: false,
      progress: current,
      error: `${species.name} unlocks at Level ${species.unlockLevel}.`,
    };
  }

  const nextPlots = current.gardenPlots.map((plot) =>
    plot.index === plotIndex
      ? {
          index: plot.index,
          speciesId,
          waterCount: 0,
          plantedDate: todayISO,
          lastWateredDate: null,
        }
      : plot
  );

  const tentative: GardenProgress = {
    ...current,
    gardenPlots: nextPlots,
  };
  return {
    ok: true,
    progress: {
      ...tentative,
      unlockedBadges: evaluateUnlockedBadges(tentative, undefined, todayISO),
    },
  };
}

export function waterGardenPlot(
  current: GardenProgress,
  plotIndex: number,
  todayISO: string = getTodayISO()
): GardenActionResult {
  if (!Number.isInteger(plotIndex) || plotIndex < 0 || plotIndex >= GARDEN_PLOT_COUNT) {
    return { ok: false, progress: current, error: 'Invalid garden plot selected.' };
  }
  const plot = current.gardenPlots.find((p) => p.index === plotIndex);
  if (!plot || !plot.speciesId) {
    return { ok: false, progress: current, error: 'Plant a seed in this plot before watering.' };
  }
  if (current.dewDrops < 1) {
    return {
      ok: false,
      progress: current,
      error: 'Complete a task, habit, study block, or journal entry to collect Dew Drops.',
    };
  }

  const yesterdayISO = addDaysISO(todayISO, -1);
  let nextStreak = current.streakDays;
  if (current.lastWateredDate === todayISO) {
    nextStreak = Math.max(1, current.streakDays);
  } else if (current.lastWateredDate === yesterdayISO) {
    nextStreak = current.streakDays + 1;
  } else {
    nextStreak = 1;
  }

  const nextPlots = current.gardenPlots.map((p) =>
    p.index === plotIndex
      ? {
          ...p,
          waterCount: p.waterCount + 1,
          lastWateredDate: todayISO,
        }
      : p
  );

  const tentative: GardenProgress = {
    ...current,
    dewDrops: current.dewDrops - 1,
    streakDays: nextStreak,
    lastWateredDate: todayISO,
    gardenPlots: nextPlots,
  };

  return {
    ok: true,
    progress: {
      ...tentative,
      unlockedBadges: evaluateUnlockedBadges(tentative, undefined, todayISO),
    },
  };
}

// =============================================================================
// Safe One-Time Baseline Initialization from Existing Planner History
// =============================================================================

/**
 * Computes a gentle, read-only baseline XP award from existing completed records.
 * Strictly guarded by `initializedFromHistory` so it runs at most once per account.
 * Never mutates the passed `state`.
 */
export function initializeGardenBaseline(
  current: GardenProgress,
  state: Partial<PlannerState>,
  todayISO: string = getTodayISO()
): GardenProgress {
  if (current.initializedFromHistory) {
    return current;
  }

  const events = new Set<string>(current.awardedEvents);
  let addedXP = 0;

  // Completed tasks
  for (const task of state.tasks ?? []) {
    if (task.completed) {
      const key = buildGardenEventKey.task(task.id);
      if (!events.has(key)) {
        events.add(key);
        addedXP += GARDEN_XP_VALUES.task;
      }
    }
  }

  // Habit check-ins
  for (const habit of state.habits ?? []) {
    for (const date of habit.completedDates ?? []) {
      if (isValidISODate(date)) {
        const key = buildGardenEventKey.habit(habit.id, date);
        if (!events.has(key)) {
          events.add(key);
          addedXP += GARDEN_XP_VALUES.habit;
        }
      }
    }
  }

  // Study blocks (1 block per ~25 minutes / 0.42h accumulated per subject)
  for (const subject of state.studySubjects ?? []) {
    const blocks = Math.floor(Math.max(0, Number(subject.hours) || 0) / STUDY_XP_BLOCK_HOURS);
    const cappedBlocks = Math.min(blocks, 50); // gentle safety ceiling on historical import
    for (let i = 0; i < cappedBlocks; i++) {
      const key = buildGardenEventKey.studyBaseline(subject.id, i);
      if (!events.has(key)) {
        events.add(key);
        addedXP += GARDEN_XP_VALUES.study;
      }
    }
  }

  // Goals at 50% and 100%
  for (const goal of state.goals ?? []) {
    if (goal.progress >= 50) {
      const key50 = buildGardenEventKey.goal50(goal.id);
      if (!events.has(key50)) {
        events.add(key50);
        addedXP += GARDEN_XP_VALUES.goal50;
      }
    }
    if (goal.progress >= 100) {
      const key100 = buildGardenEventKey.goal100(goal.id);
      if (!events.has(key100)) {
        events.add(key100);
        addedXP += GARDEN_XP_VALUES.goal100;
      }
    }
  }

  // Workouts
  for (const workout of state.workouts ?? []) {
    const key = buildGardenEventKey.workout(workout.id);
    if (!events.has(key)) {
      events.add(key);
      addedXP += GARDEN_XP_VALUES.workout;
    }
  }

  // Finished books
  for (const book of state.books ?? []) {
    if (book.status === 'Finished') {
      const key = buildGardenEventKey.book(book.id);
      if (!events.has(key)) {
        events.add(key);
        addedXP += GARDEN_XP_VALUES.book;
      }
    }
  }

  // Journal entries (deduplicated per date)
  for (const entry of state.journalEntries ?? []) {
    if (isValidISODate(entry.date)) {
      const key = buildGardenEventKey.journal(entry.date);
      if (!events.has(key)) {
        events.add(key);
        addedXP += GARDEN_XP_VALUES.journal;
      }
    }
  }

  // Starter Dew Drops proportional to baseline XP (at least 3 welcome drops, capped gently)
  const welcomeDewDrops = Math.max(3, Math.min(25, Math.floor(addedXP / 40)));
  const allEvents = Array.from(events);
  const cappedEvents =
    allEvents.length > MAX_AWARDED_EVENTS
      ? allEvents.slice(allEvents.length - MAX_AWARDED_EVENTS)
      : allEvents;

  // Give brand-new gardens a single starter lavender seed in plot 0 if every plot is empty
  const hasAnyPlant = current.gardenPlots.some((p) => p.speciesId !== null);
  const nextPlots = hasAnyPlant
    ? current.gardenPlots
    : current.gardenPlots.map((plot, i) =>
        i === 0
          ? {
              index: 0,
              speciesId: 'lavender_sprig' as GardenPlantSpeciesId,
              waterCount: 0,
              plantedDate: todayISO,
              lastWateredDate: null,
            }
          : plot
      );

  const tentative: GardenProgress = {
    ...current,
    xp: current.xp + addedXP,
    dewDrops: Math.max(current.dewDrops, welcomeDewDrops),
    gardenPlots: nextPlots,
    awardedEvents: cappedEvents,
    initializedFromHistory: true,
  };

  return {
    ...tentative,
    unlockedBadges: evaluateUnlockedBadges(tentative, state, todayISO),
  };
}
