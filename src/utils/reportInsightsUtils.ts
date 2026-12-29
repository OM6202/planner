import type { FinanceBudget, GardenProgress, PlannerState } from '../types/planner';
import type { StudySessionRecord } from '../services/supabaseSync';
import {
  addDaysUTC,
  computeAllAnalytics,
  formatYearMonthLabel,
  getMondayWeekStartISO,
  getMonthBounds,
  isValidAnalyticsISODate,
  shiftYearMonth,
  type AllAnalyticsResult,
  type DateRangeBounds,
} from './analyticsUtils';
import { formatReadableDate } from './dateUtils';
import { formatINR, roundCurrency } from './travelUtils';

// =============================================================================
// Shared Composite Productivity Score (Single Source of Truth)
// =============================================================================

export interface ProductivityScoreComponent {
  label: string;
  score: number;
  weight: number;
  detail: string;
}

export interface ProductivityScoreResult {
  score: number | null; // null when no active data exists in any weighted component
  components: ProductivityScoreComponent[];
}

/**
 * Computes a transparent composite productivity score from real analytics outputs only.
 * Only domains that contain recorded data in the selected range participate in the average,
 * so empty modules never artificially inflate or penalize the score.
 */
export function computeCompositeProductivityScore(
  analytics: AllAnalyticsResult
): ProductivityScoreResult {
  const candidates: Array<ProductivityScoreComponent & { active: boolean }> = [
    {
      label: 'Tasks',
      score: analytics.productivity.completionRate,
      weight: 35,
      detail: `${analytics.productivity.completedTasks}/${analytics.productivity.totalTasks} completed`,
      active: analytics.productivity.totalTasks > 0,
    },
    {
      label: 'Habits',
      score: analytics.habits.overallConsistencyRate,
      weight: 30,
      detail: `${Math.round(analytics.habits.overallConsistencyRate)}% consistency`,
      active: analytics.habits.totalHabits > 0 && analytics.habits.rangeDays > 0,
    },
    {
      label: 'Study',
      score: analytics.study.totalSessions > 0 ? analytics.study.consistencyRate : 0,
      weight: 20,
      detail: `${analytics.study.activeDays}/${analytics.study.rangeDays} active days`,
      active: analytics.study.totalSessions > 0,
    },
    {
      label: 'Goals',
      score: analytics.goals.averageProgress,
      weight: 15,
      detail: `${Math.round(analytics.goals.averageProgress)}% avg progress`,
      active: analytics.goals.totalGoals > 0,
    },
  ];

  const active = candidates.filter((c) => c.active);
  if (active.length === 0) {
    return { score: null, components: [] };
  }

  const totalWeight = active.reduce((sum, c) => sum + c.weight, 0);
  const weightedSum = active.reduce((sum, c) => sum + c.score * c.weight, 0);
  return {
    score: Math.round(weightedSum / totalWeight),
    components: active.map(({ label, score, weight, detail }) => ({
      label,
      score: Math.round(score),
      weight: Math.round((weight / totalWeight) * 100),
      detail,
    })),
  };
}

// =============================================================================
// Period Bounds (Monday–Sunday Weeks & Full Calendar Months)
// =============================================================================

export type ReportPeriodKind = 'weekly' | 'monthly';

export function buildWeekPeriodBounds(mondayISO: string, todayISO: string): {
  current: DateRangeBounds;
  previous: DateRangeBounds;
  titleLabel: string;
  previousLabel: string;
} {
  const safeMonday = getMondayWeekStartISO(
    isValidAnalyticsISODate(mondayISO) ? mondayISO : todayISO
  );
  const sunday = addDaysUTC(safeMonday, 6);
  const prevMonday = addDaysUTC(safeMonday, -7);
  const prevSunday = addDaysUTC(safeMonday, -1);

  return {
    current: {
      preset: 'last_7_days',
      startDate: safeMonday,
      endDate: sunday,
      label: `${formatReadableDate(safeMonday, false)} – ${formatReadableDate(sunday, true)}`,
    },
    previous: {
      preset: 'last_7_days',
      startDate: prevMonday,
      endDate: prevSunday,
      label: `${formatReadableDate(prevMonday, false)} – ${formatReadableDate(prevSunday, true)}`,
    },
    titleLabel: `${formatReadableDate(safeMonday, false)} – ${formatReadableDate(sunday, true)}`,
    previousLabel: `${formatReadableDate(prevMonday, false)} – ${formatReadableDate(prevSunday, false)}`,
  };
}

export function buildMonthPeriodBounds(yearMonth: string, todayISO: string): {
  current: DateRangeBounds;
  previous: DateRangeBounds;
  titleLabel: string;
  previousLabel: string;
  currentMonthKey: string;
  previousMonthKey: string;
} {
  const safeMonth = /^\d{4}-\d{2}$/.test(yearMonth) ? yearMonth : todayISO.slice(0, 7);
  const prevMonth = shiftYearMonth(safeMonth, -1);
  const curBounds = getMonthBounds(safeMonth);
  const prevBounds = getMonthBounds(prevMonth);

  return {
    current: {
      preset: 'this_month',
      startDate: curBounds.startDate,
      endDate: curBounds.endDate,
      label: formatYearMonthLabel(safeMonth),
    },
    previous: {
      preset: 'last_month',
      startDate: prevBounds.startDate,
      endDate: prevBounds.endDate,
      label: formatYearMonthLabel(prevMonth),
    },
    titleLabel: formatYearMonthLabel(safeMonth),
    previousLabel: formatYearMonthLabel(prevMonth),
    currentMonthKey: safeMonth,
    previousMonthKey: prevMonth,
  };
}

// =============================================================================
// Comparison Metric & Rule-Based Insights Types
// =============================================================================

export type ComparisonSentiment = 'positive' | 'negative' | 'neutral' | 'unavailable';

export interface PeriodComparisonMetric {
  id: string;
  label: string;
  currentValue: number;
  previousValue: number;
  delta: number;
  /** Percentage change only when previousValue > 0 so percentages are always meaningful. */
  percentChange: number | null;
  hasHistoricalBaseline: boolean;
  unit: 'count' | 'hours' | 'percent' | 'currency' | 'minutes' | 'xp';
  higherIsBetter: boolean;
  displayText: string;
  sentiment: ComparisonSentiment;
}

export interface CategorySpendingDelta {
  category: string;
  currentAmount: number;
  previousAmount: number;
  delta: number;
  percentChange: number | null;
}

export interface ReportInsightBundle {
  observations: string[];
  achievements: string[];
  improvements: string[];
  hasAnyHistoricalComparison: boolean;
}

export interface PeriodicReportData {
  kind: ReportPeriodKind;
  periodLabel: string;
  previousPeriodLabel: string;
  currentRange: DateRangeBounds;
  previousRange: DateRangeBounds;
  current: AllAnalyticsResult;
  previous: AllAnalyticsResult;
  currentScore: ProductivityScoreResult;
  previousScore: ProductivityScoreResult;
  comparisons: {
    productivityScore: PeriodComparisonMetric;
    tasksCompleted: PeriodComparisonMetric;
    studyHours: PeriodComparisonMetric;
    habitRate: PeriodComparisonMetric;
    income: PeriodComparisonMetric;
    expenses: PeriodComparisonMetric;
    netSavings: PeriodComparisonMetric;
    workoutMinutes: PeriodComparisonMetric;
    workoutCount: PeriodComparisonMetric;
    gardenDatedXP: PeriodComparisonMetric;
  };
  categorySpendingDeltas: CategorySpendingDelta[];
  gardenDatedXPCurrent: number;
  gardenDatedXPPrevious: number;
  gardenExactXPCurrent: number;
  gardenApproxXPCurrent: number;
  insights: ReportInsightBundle;
  hasAnyDataInCurrent: boolean;
  hasAnyDataInPrevious: boolean;
}

// =============================================================================
// Helpers
// =============================================================================

function buildComparisonMetric(params: {
  id: string;
  label: string;
  currentValue: number;
  previousValue: number;
  unit: PeriodComparisonMetric['unit'];
  higherIsBetter: boolean;
  comparisonNoun: string;
  hasDomainData?: boolean;
}): PeriodComparisonMetric {
  const {
    id,
    label,
    currentValue,
    previousValue,
    unit,
    higherIsBetter,
    comparisonNoun,
    hasDomainData = true,
  } = params;

  const delta = Math.round((currentValue - previousValue) * 100) / 100;
  const hasHistoricalBaseline = hasDomainData && previousValue > 0;
  const percentChange =
    hasHistoricalBaseline ? Math.round(((currentValue - previousValue) / previousValue) * 100) : null;

  if (!hasDomainData || (currentValue === 0 && previousValue === 0)) {
    return {
      id,
      label,
      currentValue,
      previousValue,
      delta,
      percentChange: null,
      hasHistoricalBaseline: false,
      unit,
      higherIsBetter,
      displayText: 'Not enough historical data for comparison.',
      sentiment: 'unavailable',
    };
  }

  if (previousValue === 0 && currentValue > 0) {
    return {
      id,
      label,
      currentValue,
      previousValue,
      delta,
      percentChange: null,
      hasHistoricalBaseline: false,
      unit,
      higherIsBetter,
      displayText: `No prior ${comparisonNoun} data for % comparison`,
      sentiment: 'unavailable',
    };
  }

  if (delta === 0) {
    return {
      id,
      label,
      currentValue,
      previousValue,
      delta: 0,
      percentChange: 0,
      hasHistoricalBaseline: true,
      unit,
      higherIsBetter,
      displayText: `Same as ${comparisonNoun}`,
      sentiment: 'neutral',
    };
  }

  const isUp = delta > 0;
  const sentiment: ComparisonSentiment = isUp === higherIsBetter ? 'positive' : 'negative';

  let displayText: string;
  if (unit === 'percent') {
    displayText = `${isUp ? '+' : ''}${Math.round(delta)} pts vs ${comparisonNoun}`;
  } else if (unit === 'currency') {
    displayText = `${isUp ? '+' : '−'}${formatINR(Math.abs(delta))}${
      percentChange !== null ? ` (${isUp ? '+' : ''}${percentChange}%)` : ''
    } vs ${comparisonNoun}`;
  } else if (percentChange !== null) {
    displayText = `${isUp ? '+' : ''}${percentChange}% vs ${comparisonNoun}`;
  } else {
    displayText = `${isUp ? '+' : ''}${delta} vs ${comparisonNoun}`;
  }

  return {
    id,
    label,
    currentValue,
    previousValue,
    delta,
    percentChange,
    hasHistoricalBaseline,
    unit,
    higherIsBetter,
    displayText,
    sentiment,
  };
}

function sumDatedXPInTimeline(analytics: AllAnalyticsResult): {
  total: number;
  exact: number;
  approximate: number;
} {
  let exact = 0;
  let approximate = 0;
  for (const pt of analytics.gamification.xpTimeline) {
    exact += pt.exactXP;
    approximate += pt.approximateXP;
  }
  return { total: exact + approximate, exact, approximate };
}

function hasAnyDomainActivity(a: AllAnalyticsResult, datedXP: number): boolean {
  return (
    a.productivity.totalTasks > 0 ||
    a.study.totalSessions > 0 ||
    a.habits.totalCompletionsInRange > 0 ||
    a.finance.transactionCount > 0 ||
    a.travel.totalTravelExpenses > 0 ||
    a.health.totalWorkouts > 0 ||
    a.health.loggedDays > 0 ||
    datedXP > 0
  );
}

// =============================================================================
// Periodic Report Generator (Pure, Deterministic, Offline-Safe)
// =============================================================================

export interface BuildPeriodicReportInput {
  kind: ReportPeriodKind;
  /** For weekly: any ISO date in the target week (normalized to Monday). For monthly: YYYY-MM. */
  periodKey: string;
  state: PlannerState;
  financeBudgets: readonly FinanceBudget[];
  studySessions: readonly StudySessionRecord[];
  gardenProgress: GardenProgress;
  todayISO: string;
}

export function buildPeriodicReport(input: BuildPeriodicReportInput): PeriodicReportData {
  const { kind, periodKey, state, financeBudgets, studySessions, gardenProgress, todayISO } = input;
  const noun = kind === 'weekly' ? 'last week' : 'last month';
  const thisNoun = kind === 'weekly' ? 'this week' : 'this month';

  const bounds =
    kind === 'weekly'
      ? (() => {
          const w = buildWeekPeriodBounds(periodKey, todayISO);
          return {
            currentRange: w.current,
            previousRange: w.previous,
            periodLabel: w.titleLabel,
            previousPeriodLabel: w.previousLabel,
            currentFinanceMonth: w.current.endDate?.slice(0, 7),
            previousFinanceMonth: w.previous.endDate?.slice(0, 7),
          };
        })()
      : (() => {
          const m = buildMonthPeriodBounds(periodKey, todayISO);
          return {
            currentRange: m.current,
            previousRange: m.previous,
            periodLabel: m.titleLabel,
            previousPeriodLabel: m.previousLabel,
            currentFinanceMonth: m.currentMonthKey,
            previousFinanceMonth: m.previousMonthKey,
          };
        })();

  const current = computeAllAnalytics({
    state,
    financeBudgets,
    studySessions,
    gardenProgress,
    range: bounds.currentRange,
    selectedFinanceMonth: bounds.currentFinanceMonth,
    todayISO,
  });

  const previous = computeAllAnalytics({
    state,
    financeBudgets,
    studySessions,
    gardenProgress,
    range: bounds.previousRange,
    selectedFinanceMonth: bounds.previousFinanceMonth,
    todayISO,
  });

  const currentScore = computeCompositeProductivityScore(current);
  const previousScore = computeCompositeProductivityScore(previous);

  const curXP = sumDatedXPInTimeline(current);
  const prevXP = sumDatedXPInTimeline(previous);

  const hasAnyDataInCurrent = hasAnyDomainActivity(current, curXP.total);
  const hasAnyDataInPrevious = hasAnyDomainActivity(previous, prevXP.total);

  const comparisons = {
    productivityScore: buildComparisonMetric({
      id: 'score',
      label: 'Productivity score',
      currentValue: currentScore.score ?? 0,
      previousValue: previousScore.score ?? 0,
      unit: 'percent',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData: currentScore.score !== null && previousScore.score !== null,
    }),
    tasksCompleted: buildComparisonMetric({
      id: 'tasks',
      label: 'Tasks completed',
      currentValue: current.productivity.completedTasks,
      previousValue: previous.productivity.completedTasks,
      unit: 'count',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData: current.productivity.totalTasks > 0 || previous.productivity.totalTasks > 0,
    }),
    studyHours: buildComparisonMetric({
      id: 'study',
      label: 'Study hours',
      currentValue: current.study.totalFocusHours,
      previousValue: previous.study.totalFocusHours,
      unit: 'hours',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData: current.study.totalSessions > 0 || previous.study.totalSessions > 0,
    }),
    habitRate: buildComparisonMetric({
      id: 'habits',
      label: 'Habit completion',
      currentValue: Math.round(current.habits.overallConsistencyRate),
      previousValue: Math.round(previous.habits.overallConsistencyRate),
      unit: 'percent',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData:
        current.habits.totalHabits > 0 &&
        (current.habits.totalCompletionsInRange > 0 || previous.habits.totalCompletionsInRange > 0),
    }),
    income: buildComparisonMetric({
      id: 'income',
      label: 'Income',
      currentValue: current.finance.totalIncome,
      previousValue: previous.finance.totalIncome,
      unit: 'currency',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData: current.finance.incomeCount > 0 || previous.finance.incomeCount > 0,
    }),
    expenses: buildComparisonMetric({
      id: 'expenses',
      label: 'Expenses',
      currentValue: current.finance.totalExpenses,
      previousValue: previous.finance.totalExpenses,
      unit: 'currency',
      higherIsBetter: false,
      comparisonNoun: noun,
      hasDomainData: current.finance.expenseCount > 0 || previous.finance.expenseCount > 0,
    }),
    netSavings: buildComparisonMetric({
      id: 'savings',
      label: 'Net savings',
      currentValue: current.finance.netSavings,
      previousValue: previous.finance.netSavings,
      unit: 'currency',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData: current.finance.transactionCount > 0 || previous.finance.transactionCount > 0,
    }),
    workoutMinutes: buildComparisonMetric({
      id: 'workout-minutes',
      label: 'Workout duration',
      currentValue: current.health.totalWorkoutMinutes,
      previousValue: previous.health.totalWorkoutMinutes,
      unit: 'minutes',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData: current.health.totalWorkouts > 0 || previous.health.totalWorkouts > 0,
    }),
    workoutCount: buildComparisonMetric({
      id: 'workout-count',
      label: 'Workouts',
      currentValue: current.health.totalWorkouts,
      previousValue: previous.health.totalWorkouts,
      unit: 'count',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData: current.health.totalWorkouts > 0 || previous.health.totalWorkouts > 0,
    }),
    gardenDatedXP: buildComparisonMetric({
      id: 'garden-xp',
      label: 'Dated Garden XP',
      currentValue: curXP.total,
      previousValue: prevXP.total,
      unit: 'xp',
      higherIsBetter: true,
      comparisonNoun: noun,
      hasDomainData: curXP.total > 0 || prevXP.total > 0,
    }),
  };

  // Category spending comparison (ordinary finance only — travel strictly excluded)
  const curCatMap = new Map(current.finance.categorySpending.map((c) => [c.category, c.amount]));
  const prevCatMap = new Map(previous.finance.categorySpending.map((c) => [c.category, c.amount]));
  const allCats = new Set([...curCatMap.keys(), ...prevCatMap.keys()]);
  const categorySpendingDeltas: CategorySpendingDelta[] = Array.from(allCats)
    .map((category) => {
      const currentAmount = roundCurrency(curCatMap.get(category) ?? 0);
      const previousAmount = roundCurrency(prevCatMap.get(category) ?? 0);
      const delta = roundCurrency(currentAmount - previousAmount);
      const percentChange =
        previousAmount > 0 ? Math.round((delta / previousAmount) * 100) : null;
      return { category, currentAmount, previousAmount, delta, percentChange };
    })
    .sort((a, b) => b.currentAmount - a.currentAmount || a.category.localeCompare(b.category));

  // Deterministic Rule-Based Observations, Achievements & Improvements
  const observations: string[] = [];
  const achievements: string[] = [];
  const improvements: string[] = [];

  // 1. Tasks
  if (current.productivity.totalTasks > 0) {
    observations.push(
      `You completed ${current.productivity.completedTasks} task${current.productivity.completedTasks === 1 ? '' : 's'} ${thisNoun} (${Math.round(current.productivity.completionRate)}% of ${current.productivity.totalTasks} scheduled).`
    );
    if (comparisons.tasksCompleted.hasHistoricalBaseline && comparisons.tasksCompleted.percentChange !== null && comparisons.tasksCompleted.percentChange !== 0) {
      const verb = comparisons.tasksCompleted.delta > 0 ? 'increased' : 'decreased';
      observations.push(
        `Task completions ${verb} by ${Math.abs(comparisons.tasksCompleted.percentChange)}% compared with ${noun}.`
      );
    }
    if (current.productivity.completionRate >= 80 && current.productivity.completedTasks >= 3) {
      achievements.push(
        `Strong task follow-through: ${Math.round(current.productivity.completionRate)}% completion rate ${thisNoun}.`
      );
    }
    if (current.productivity.overdueTasks > 0) {
      improvements.push(
        `${current.productivity.overdueTasks} task${current.productivity.overdueTasks === 1 ? ' is' : 's are'} currently overdue in this period — consider rescheduling or closing them.`
      );
    }
  }

  // 2. Study & Focus
  if (current.study.totalSessions > 0) {
    observations.push(
      `You logged ${current.study.totalFocusHours.toFixed(1)} study hours across ${current.study.totalSessions} session${current.study.totalSessions === 1 ? '' : 's'} ${thisNoun}.`
    );
    if (comparisons.studyHours.hasHistoricalBaseline && comparisons.studyHours.percentChange !== null && comparisons.studyHours.percentChange !== 0) {
      const verb = comparisons.studyHours.delta > 0 ? 'increased' : 'decreased';
      observations.push(
        `Your study time ${verb} by ${Math.abs(comparisons.studyHours.percentChange)}% compared with ${noun}.`
      );
    }
    if (current.study.studyLogCount + current.study.focusSessionCount >= 4) {
      achievements.push(
        `Consistent focus rhythm: ${current.study.activeDays} active study day${current.study.activeDays === 1 ? '' : 's'} ${thisNoun}.`
      );
    }
  } else if (previous.study.totalSessions > 0) {
    improvements.push(
      `No study sessions were recorded ${thisNoun} (down from ${previous.study.totalFocusHours.toFixed(1)}h ${noun}).`
    );
  }

  // 3. Habits
  if (current.habits.totalHabits > 0 && current.habits.totalCompletionsInRange > 0) {
    observations.push(
      `Your habit completion rate was ${Math.round(current.habits.overallConsistencyRate)}% ${thisNoun} (${current.habits.totalCompletionsInRange} check-ins).`
    );
    const bestStreak = current.habits.perHabit.reduce((m, h) => Math.max(m, h.currentStreak), 0);
    if (bestStreak >= 3) {
      achievements.push(`Active habit momentum: longest current streak is ${bestStreak} days.`);
    }
    if (current.habits.bestHabit && current.habits.bestHabit.consistencyRate >= 80) {
      achievements.push(
        `Top habit: "${current.habits.bestHabit.title}" at ${Math.round(current.habits.bestHabit.consistencyRate)}% consistency.`
      );
    }
    if (
      current.habits.weakestHabit &&
      current.habits.weakestHabit.habitId !== current.habits.bestHabit?.habitId &&
      current.habits.weakestHabit.consistencyRate < 50
    ) {
      improvements.push(
        `"${current.habits.weakestHabit.title}" reached ${Math.round(current.habits.weakestHabit.consistencyRate)}% ${thisNoun} — consider a smaller daily step.`
      );
    }
  }

  // 4. Finance (strictly ordinary finance — travel excluded)
  if (current.finance.transactionCount > 0) {
    observations.push(
      `Ordinary finances ${thisNoun}: ${current.finance.totalIncomeFormatted} income, ${current.finance.totalExpensesFormatted} expenses, ${current.finance.netSavingsFormatted} net savings.`
    );
    if (current.finance.netSavings > 0 && current.finance.totalIncome > 0) {
      achievements.push(
        `Positive net savings of ${current.finance.netSavingsFormatted} (${(current.finance.savingsRate ?? 0).toFixed(1)}% savings rate).`
      );
    } else if (current.finance.netSavings < 0) {
      improvements.push(
        `Expenses exceeded income by ${formatINR(Math.abs(current.finance.netSavings))} ${thisNoun}.`
      );
    }

    // Highlight largest spending increase vs previous period when baseline exists
    const biggestIncrease = categorySpendingDeltas
      .filter((c) => c.previousAmount > 0 && c.delta > 0)
      .sort((a, b) => b.delta - a.delta)[0];
    if (biggestIncrease) {
      observations.push(
        `You spent ${formatINR(biggestIncrease.delta)} more on ${biggestIncrease.category} ${thisNoun} than ${noun}${biggestIncrease.percentChange !== null ? ` (+${biggestIncrease.percentChange}%)` : ''}.`
      );
      improvements.push(
        `${biggestIncrease.category} spending rose compared with ${noun} (${formatINR(biggestIncrease.previousAmount)} → ${formatINR(biggestIncrease.currentAmount)}).`
      );
    }

    if (kind === 'monthly' && current.finance.budgetComparison.isOverallOverBudget) {
      improvements.push(
        `Monthly spending exceeded your overall budget for ${bounds.periodLabel}.`
      );
    }
  }

  // 5. Workouts
  if (current.health.totalWorkouts > 0) {
    observations.push(
      `You logged ${current.health.totalWorkouts} workout${current.health.totalWorkouts === 1 ? '' : 's'} totaling ${current.health.totalWorkoutMinutes} minutes ${thisNoun}.`
    );
    if (current.health.totalWorkouts >= 3) {
      achievements.push(
        `Active movement ${thisNoun}: ${current.health.totalWorkouts} workouts (${current.health.workoutFrequencyPerWeek.toFixed(1)}/wk pace).`
      );
    }
    if (comparisons.workoutMinutes.hasHistoricalBaseline && comparisons.workoutMinutes.delta < 0) {
      improvements.push(
        `Total workout time dipped by ${Math.abs(comparisons.workoutMinutes.delta)} minutes compared with ${noun}.`
      );
    }
  }

  // 6. Garden XP (dated only)
  if (curXP.total > 0) {
    observations.push(
      `You earned ${curXP.total} dated Garden XP ${thisNoun} (${curXP.exact} exact, ${curXP.approximate} approximate).`
    );
  }

  const hasAnyHistoricalComparison = Object.values(comparisons).some((c) => c.hasHistoricalBaseline);
  if (!hasAnyHistoricalComparison) {
    observations.push('Not enough historical data for comparison.');
  }

  return {
    kind,
    periodLabel: bounds.periodLabel,
    previousPeriodLabel: bounds.previousPeriodLabel,
    currentRange: bounds.currentRange,
    previousRange: bounds.previousRange,
    current,
    previous,
    currentScore,
    previousScore,
    comparisons,
    categorySpendingDeltas,
    gardenDatedXPCurrent: curXP.total,
    gardenDatedXPPrevious: prevXP.total,
    gardenExactXPCurrent: curXP.exact,
    gardenApproxXPCurrent: curXP.approximate,
    insights: {
      observations,
      achievements,
      improvements,
      hasAnyHistoricalComparison,
    },
    hasAnyDataInCurrent,
    hasAnyDataInPrevious,
  };
}
