import { isValidAnalyticsISODate } from './analyticsUtils';
import type { PeriodicReportData, ReportPeriodKind } from './reportInsightsUtils';
import { formatINR } from './travelUtils';

// =============================================================================
// Types (Strictly Aligned with POST /api/analytics/insights in server.ts)
// =============================================================================

export interface AiInsightsContent {
  summary: string;
  productivityAnalysis: string;
  studyAnalysis: string;
  studyRecommendations: string[];
  habitAnalysis: string;
  goalRecommendations: string[];
  strengths: string[];
  weaknesses: string[];
  nextPeriodActions: string[];
}

export interface InsightsRequestPeriod {
  kind: ReportPeriodKind;
  label: string;
  startDate: string;
  endDate: string;
  previousLabel: string | null;
}

export interface InsightsRequestPayload {
  includeFinance: boolean;
  period: InsightsRequestPeriod;
  metrics: {
    productivityScore: {
      current: number | null;
      previous: number | null;
      delta: number | null;
      activeDomains: number;
    };
    tasks: {
      total: number;
      completed: number;
      pending: number;
      overdue: number;
      completionRate: number;
      prevCompleted: number;
      percentChange: number | null;
      byPriority: Array<{ label: string; completed: number; total: number }>;
    };
    study: {
      totalHours: number;
      totalSessions: number;
      focusSessions: number;
      manualLogs: number;
      avgSessionMinutes: number;
      activeDays: number;
      prevHours: number;
      percentChange: number | null;
      topSubjects: Array<{
        subject: string;
        hours: number;
        sessions: number;
        sharePercent: number;
      }>;
    };
    habits: {
      totalHabits: number;
      completionsInRange: number;
      consistencyRate: number;
      prevConsistencyRate: number | null;
      bestCurrentStreak: number;
      longestStreak: number;
      topHabit: { title: string; rate: number } | null;
      weakestHabit: { title: string; rate: number } | null;
    };
    goals: {
      total: number;
      completed: number;
      active: number;
      overdue: number;
      averageProgress: number;
      snapshotOnly: true;
    };
    workouts: {
      count: number;
      totalMinutes: number;
      frequencyPerWeek: number;
      prevCount: number;
      prevMinutes: number;
      loggedHealthDays: number;
      avgSleepHours: number | null;
      avgWaterCups: number | null;
      avgSteps: number | null;
    };
    reading: {
      totalBooks: number;
      completedBooks: number;
      currentlyReading: number;
      wishlist: number;
      pagesRead: number;
      readingGoal: number;
      snapshotOnly: true;
    };
    garden: {
      level: number;
      totalXP: number;
      datedXP: number;
      exactXP: number;
      approxXP: number;
      undatedXP: number;
      prevDatedXP: number;
      dewDrops: number;
      wateringStreakDays: number;
      unlockedBadges: number;
      totalBadges: number;
    };
    finance?: {
      income: number;
      expenses: number;
      netSavings: number;
      savingsRate: number | null;
      transactionCount: number;
      incomeCount: number;
      expenseCount: number;
      prevIncome: number;
      prevExpenses: number;
      prevNetSavings: number;
      budgetAmount: number | null;
      budgetUsedPercent: number | null;
      topCategories: Array<{
        category: string;
        amount: number;
        prevAmount: number;
        delta: number;
      }>;
    };
  };
}

export interface CachedAiInsightsRecord {
  version: 2;
  source: 'gemini';
  model: string;
  includeFinance: boolean;
  period: InsightsRequestPeriod;
  generatedAt: string;
  expiresAt: string;
  insights: AiInsightsContent;
}

export interface LocalInsightsFallbackResult {
  source: 'local_fallback';
  label: 'Local Rule-Based Insights (Offline)';
  includeFinance: boolean;
  period: InsightsRequestPeriod;
  insights: AiInsightsContent;
}

export type GenerateAiInsightsErrorCode =
  | 'UNAUTHORIZED'
  | 'INVALID_PAYLOAD'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMITED'
  | 'API_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'SERVER_ERROR';

export type GenerateAiInsightsResult =
  | {
      ok: true;
      source: 'gemini';
      model: string;
      fromCache: boolean;
      includeFinance: boolean;
      period: InsightsRequestPeriod;
      generatedAt: string;
      insights: AiInsightsContent;
    }
  | {
      ok: false;
      code: GenerateAiInsightsErrorCode;
      status: number;
      error: string;
    };

// =============================================================================
// Constants & Safe Text / Number Helpers
// =============================================================================

const CACHE_PREFIX = 'my-2027-ai-insights:';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const CACHE_MAX_ENTRIES = 24;
const REQUEST_TIMEOUT_MS = 25_000;

export const LOCAL_FALLBACK_LABEL = 'Local Rule-Based Insights (Offline)' as const;

function cleanPlainText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function cleanStringArray(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => cleanPlainText(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function round2(val: number): number {
  return Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
}

function sanitizeKeySegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 64) || 'anon';
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

// =============================================================================
// 1. Privacy-First Payload Builder (Allowlist Only — Zero Raw Personal Content)
// =============================================================================

export interface BuildInsightsPayloadOptions {
  /** Must be explicitly true to include ordinary financial aggregates. Travel data is always excluded. Defaults to false. */
  includeFinance?: boolean;
}

/**
 * Constructs a compact, allowlist-only analytics aggregate payload matching
 * POST /api/analytics/insights.
 *
 * Never includes journal entries, task titles/descriptions, event titles,
 * personal notes, raw transactions, emails, usernames, or API credentials.
 */
export function buildInsightsPayload(
  report: PeriodicReportData,
  options: BuildInsightsPayloadOptions = {}
): InsightsRequestPayload {
  const includeFinance = options.includeFinance === true;
  const { current, previous, currentScore, previousScore, comparisons, categorySpendingDeltas } =
    report;

  const startDate = isValidAnalyticsISODate(current.productivity.dailyTrend[0]?.date)
    ? (report.currentRange.startDate ?? current.productivity.dailyTrend[0].date)
    : (report.currentRange.startDate ?? '');
  const endDate = report.currentRange.endDate ?? startDate;

  const period: InsightsRequestPeriod = {
    kind: report.kind,
    label: cleanPlainText(report.periodLabel, 80) || report.kind,
    startDate: isValidAnalyticsISODate(startDate) ? startDate : '',
    endDate: isValidAnalyticsISODate(endDate) ? endDate : '',
    previousLabel: cleanPlainText(report.previousPeriodLabel, 80) || null,
  };

  const bestCurrentStreak = current.habits.perHabit.reduce(
    (max, h) => Math.max(max, h.currentStreak),
    0
  );
  const longestStreak = current.habits.perHabit.reduce(
    (max, h) => Math.max(max, h.longestStreak),
    0
  );

  const loggedHealthDays = current.health.loggedDays;

  const metrics: InsightsRequestPayload['metrics'] = {
    productivityScore: {
      current: currentScore.score,
      previous: previousScore.score,
      delta: comparisons.productivityScore.hasHistoricalBaseline
        ? round2(comparisons.productivityScore.delta)
        : null,
      activeDomains: currentScore.components.length,
    },
    tasks: {
      total: current.productivity.totalTasks,
      completed: current.productivity.completedTasks,
      pending: current.productivity.pendingTasks,
      overdue: current.productivity.overdueTasks,
      completionRate: round2(current.productivity.completionRate),
      prevCompleted: previous.productivity.completedTasks,
      percentChange: comparisons.tasksCompleted.percentChange,
      byPriority: current.productivity.byPriority.slice(0, 5).map((b) => ({
        label: cleanPlainText(b.key, 48) || 'Unspecified',
        completed: b.completed,
        total: b.total,
      })),
    },
    study: {
      totalHours: round2(current.study.totalFocusHours),
      totalSessions: current.study.totalSessions,
      focusSessions: current.study.focusSessionCount,
      manualLogs: current.study.studyLogCount,
      avgSessionMinutes: round2(current.study.averageSessionMinutes),
      activeDays: current.study.activeDays,
      prevHours: round2(previous.study.totalFocusHours),
      percentChange: comparisons.studyHours.percentChange,
      topSubjects: current.study.subjectDistribution.slice(0, 10).map((s) => ({
        subject: cleanPlainText(s.subject, 48) || 'Subject',
        hours: round2(s.hours),
        sessions: s.sessions,
        sharePercent: round2(s.sharePercent),
      })),
    },
    habits: {
      totalHabits: current.habits.totalHabits,
      completionsInRange: current.habits.totalCompletionsInRange,
      consistencyRate: round2(current.habits.overallConsistencyRate),
      prevConsistencyRate:
        previous.habits.totalCompletionsInRange > 0
          ? round2(previous.habits.overallConsistencyRate)
          : null,
      bestCurrentStreak,
      longestStreak,
      topHabit: current.habits.bestHabit
        ? {
            title: cleanPlainText(current.habits.bestHabit.title, 60) || 'Top habit',
            rate: round2(current.habits.bestHabit.consistencyRate),
          }
        : null,
      weakestHabit:
        current.habits.weakestHabit &&
        current.habits.weakestHabit.habitId !== current.habits.bestHabit?.habitId
          ? {
              title: cleanPlainText(current.habits.weakestHabit.title, 60) || 'Habit',
              rate: round2(current.habits.weakestHabit.consistencyRate),
            }
          : null,
    },
    goals: {
      total: current.goals.totalGoals,
      completed: current.goals.completedGoals,
      active: current.goals.activeGoals,
      overdue: current.goals.overdueGoals,
      averageProgress: round2(current.goals.averageProgress),
      snapshotOnly: true,
    },
    workouts: {
      count: current.health.totalWorkouts,
      totalMinutes: current.health.totalWorkoutMinutes,
      frequencyPerWeek: round2(current.health.workoutFrequencyPerWeek),
      prevCount: previous.health.totalWorkouts,
      prevMinutes: previous.health.totalWorkoutMinutes,
      loggedHealthDays,
      // Missing health logs must NEVER be treated as zero
      avgSleepHours: loggedHealthDays > 0 ? round2(current.health.averages.sleepHours) : null,
      avgWaterCups: loggedHealthDays > 0 ? round2(current.health.averages.waterCups) : null,
      avgSteps: loggedHealthDays > 0 ? Math.round(current.health.averages.steps) : null,
    },
    reading: {
      totalBooks: current.reading.totalBooks,
      completedBooks: current.reading.completedBooks,
      currentlyReading: current.reading.currentlyReadingBooks,
      wishlist: current.reading.wishlistBooks,
      pagesRead: current.reading.totalPagesRead,
      readingGoal: current.reading.readingGoal,
      snapshotOnly: true,
    },
    garden: {
      level: current.gamification.level,
      totalXP: current.gamification.currentXP,
      datedXP: report.gardenDatedXPCurrent,
      exactXP: report.gardenExactXPCurrent,
      approxXP: report.gardenApproxXPCurrent,
      undatedXP: current.gamification.undatedXP,
      prevDatedXP: report.gardenDatedXPPrevious,
      dewDrops: current.gamification.dewDrops,
      wateringStreakDays: current.gamification.wateringStreakDays,
      unlockedBadges: current.gamification.unlockedBadgesCount,
      totalBadges: current.gamification.totalBadgesCount,
    },
  };

  // STRICT CONSENT GATE: Ordinary financial aggregates ONLY when explicitly opted in.
  // Travel data is permanently excluded regardless of finance consent.
  if (includeFinance) {
    const fin = current.finance;
    const prevFin = previous.finance;
    const bc = fin.budgetComparison;
    metrics.finance = {
      income: round2(fin.totalIncome),
      expenses: round2(fin.totalExpenses),
      netSavings: round2(fin.netSavings),
      savingsRate: fin.savingsRate !== null ? round2(fin.savingsRate) : null,
      transactionCount: fin.transactionCount,
      incomeCount: fin.incomeCount,
      expenseCount: fin.expenseCount,
      prevIncome: round2(prevFin.totalIncome),
      prevExpenses: round2(prevFin.totalExpenses),
      prevNetSavings: round2(prevFin.netSavings),
      budgetAmount:
        report.kind === 'monthly' && bc.overallBudget !== null ? round2(bc.overallBudget) : null,
      budgetUsedPercent:
        report.kind === 'monthly' && bc.overallUtilizationPercent !== null
          ? round2(bc.overallUtilizationPercent)
          : null,
      topCategories: categorySpendingDeltas.slice(0, 10).map((cat) => ({
        category: cleanPlainText(cat.category, 48) || 'Other',
        amount: round2(cat.currentAmount),
        prevAmount: round2(cat.previousAmount),
        delta: round2(cat.delta),
      })),
    };
  }

  return {
    includeFinance,
    period,
    metrics,
  };
}

// =============================================================================
// 2. Response Validator (All 9 Required Sections, Plain Text Only)
// =============================================================================

export function validateAiInsightsResponse(raw: unknown): AiInsightsContent | null {
  if (!isPlainObject(raw)) return null;

  const summary = cleanPlainText(raw.summary, 600);
  const productivityAnalysis = cleanPlainText(raw.productivityAnalysis, 700);
  const studyAnalysis = cleanPlainText(raw.studyAnalysis, 700);
  const habitAnalysis = cleanPlainText(raw.habitAnalysis, 700);

  if (!summary || !productivityAnalysis || !studyAnalysis || !habitAnalysis) {
    return null;
  }

  const requiredArrayKeys = [
    'studyRecommendations',
    'goalRecommendations',
    'strengths',
    'weaknesses',
    'nextPeriodActions',
  ] as const;

  for (const key of requiredArrayKeys) {
    if (!Array.isArray(raw[key])) {
      return null;
    }
  }

  return {
    summary,
    productivityAnalysis,
    studyAnalysis,
    studyRecommendations: cleanStringArray(raw.studyRecommendations, 6, 260),
    habitAnalysis,
    goalRecommendations: cleanStringArray(raw.goalRecommendations, 6, 260),
    strengths: cleanStringArray(raw.strengths, 6, 240),
    weaknesses: cleanStringArray(raw.weaknesses, 6, 240),
    nextPeriodActions: cleanStringArray(raw.nextPeriodActions, 6, 260),
  };
}

// =============================================================================
// 3. Bounded Local Storage Cache (No Tokens, No Raw Payloads, No Failed Runs)
// =============================================================================

export interface InsightsCacheKeyParams {
  userId: string;
  kind: ReportPeriodKind;
  startDate: string;
  endDate: string;
  includeFinance: boolean;
}

export function buildInsightsCacheKey(params: InsightsCacheKeyParams): string {
  const user = sanitizeKeySegment(params.userId);
  const start = isValidAnalyticsISODate(params.startDate) ? params.startDate : 'invalid-start';
  const end = isValidAnalyticsISODate(params.endDate) ? params.endDate : 'invalid-end';
  // `:notravel` isolates new caches from any pre-update entries generated when travel data could be shared.
  return `${CACHE_PREFIX}${user}:${params.kind}:${start}:${end}:fin${params.includeFinance ? '1' : '0'}:notravel`;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function pruneInsightsCache(storage?: Storage | null, nowMs = Date.now()): void {
  const store = storage ?? getStorage();
  if (!store) return;

  try {
    const entries: Array<{ key: string; generatedMs: number; expired: boolean }> = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (!key || !key.startsWith(CACHE_PREFIX)) continue;

      const raw = store.getItem(key);
      if (!raw) {
        entries.push({ key, generatedMs: 0, expired: true });
        continue;
      }

      try {
        const parsed = JSON.parse(raw) as Partial<CachedAiInsightsRecord>;
        const expMs = typeof parsed.expiresAt === 'string' ? Date.parse(parsed.expiresAt) : NaN;
        const genMs = typeof parsed.generatedAt === 'string' ? Date.parse(parsed.generatedAt) : 0;
        const invalid =
          parsed.version !== 2 ||
          parsed.source !== 'gemini' ||
          !Number.isFinite(expMs) ||
          expMs <= nowMs ||
          !validateAiInsightsResponse(parsed.insights);
        entries.push({ key, generatedMs: Number.isFinite(genMs) ? genMs : 0, expired: invalid });
      } catch {
        entries.push({ key, generatedMs: 0, expired: true });
      }
    }

    // Remove expired or corrupted entries
    const valid = entries.filter((e) => {
      if (e.expired) {
        store.removeItem(e.key);
        return false;
      }
      return true;
    });

    // Enforce bounded cache size (evict oldest first)
    if (valid.length > CACHE_MAX_ENTRIES) {
      valid.sort((a, b) => a.generatedMs - b.generatedMs);
      const excess = valid.length - CACHE_MAX_ENTRIES;
      for (let i = 0; i < excess; i += 1) {
        store.removeItem(valid[i].key);
      }
    }
  } catch {
    // Ignore storage quota / access errors
  }
}

export function readCachedAiInsights(
  params: InsightsCacheKeyParams,
  storage?: Storage | null,
  nowMs = Date.now()
): CachedAiInsightsRecord | null {
  const store = storage ?? getStorage();
  if (!store || !params.userId.trim()) return null;

  const key = buildInsightsCacheKey(params);
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAiInsightsRecord>;
    if (
      parsed.version !== 2 ||
      parsed.source !== 'gemini' ||
      typeof parsed.model !== 'string' ||
      typeof parsed.generatedAt !== 'string' ||
      typeof parsed.expiresAt !== 'string' ||
      typeof parsed.includeFinance !== 'boolean' ||
      parsed.includeFinance !== params.includeFinance ||
      !isPlainObject(parsed.period)
    ) {
      store.removeItem(key);
      return null;
    }

    const expMs = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      store.removeItem(key);
      return null;
    }

    const validatedInsights = validateAiInsightsResponse(parsed.insights);
    if (!validatedInsights) {
      store.removeItem(key);
      return null;
    }

    return {
      version: 2,
      source: 'gemini',
      model: cleanPlainText(parsed.model, 64) || 'gemini-helium',
      includeFinance: parsed.includeFinance,
      period: {
        kind: parsed.period.kind === 'monthly' ? 'monthly' : 'weekly',
        label: cleanPlainText(parsed.period.label, 80),
        startDate: isValidAnalyticsISODate(parsed.period.startDate) ? parsed.period.startDate : '',
        endDate: isValidAnalyticsISODate(parsed.period.endDate) ? parsed.period.endDate : '',
        previousLabel: cleanPlainText(parsed.period.previousLabel, 80) || null,
      },
      generatedAt: parsed.generatedAt,
      expiresAt: parsed.expiresAt,
      insights: validatedInsights,
    };
  } catch {
    try {
      store.removeItem(key);
    } catch {
      // Ignore removal error
    }
    return null;
  }
}

export function writeCachedAiInsights(
  params: InsightsCacheKeyParams,
  record: {
    model: string;
    period: InsightsRequestPeriod;
    insights: AiInsightsContent;
    generatedAt?: string;
  },
  storage?: Storage | null,
  nowMs = Date.now()
): CachedAiInsightsRecord | null {
  const store = storage ?? getStorage();
  if (!store || !params.userId.trim()) return null;

  const validated = validateAiInsightsResponse(record.insights);
  if (!validated) return null;

  const generatedAt = record.generatedAt ?? new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + CACHE_TTL_MS).toISOString();
  const entry: CachedAiInsightsRecord = {
    version: 2,
    source: 'gemini',
    model: cleanPlainText(record.model, 64) || 'gemini-helium',
    includeFinance: params.includeFinance === true,
    period: record.period,
    generatedAt,
    expiresAt,
    insights: validated,
  };

  try {
    store.setItem(buildInsightsCacheKey(params), JSON.stringify(entry));
    pruneInsightsCache(store, nowMs);
    return entry;
  } catch {
    return null;
  }
}

// =============================================================================
// 4. Secure API Request Helper (Uses Supabase Bearer Session, Never Logs PII)
// =============================================================================

export interface GenerateAiInsightsOptions {
  report: PeriodicReportData;
  userId?: string | null;
  accessToken?: string | null;
  includeFinance?: boolean;
  /** Set true when the user clicks Regenerate to bypass cached insights. */
  forceRefresh?: boolean;
  /** Optional injection for testing. */
  fetchFn?: typeof fetch;
  storage?: Storage | null;
}

async function resolveSupabaseAccessToken(explicit?: string | null): Promise<string | null> {
  if (explicit && explicit.trim()) return explicit.trim();
  try {
    const { supabase } = await import('../lib/supabase');
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

function mapHttpErrorCode(status: number, code?: string): GenerateAiInsightsErrorCode {
  if (status === 401 || code === 'UNAUTHORIZED') return 'UNAUTHORIZED';
  if (status === 429 || code === 'CLIENT_RATE_LIMITED' || code === 'RATE_LIMITED') {
    return 'RATE_LIMITED';
  }
  if (status === 503 || code === 'API_UNAVAILABLE' || code === 'AUTH_NOT_CONFIGURED') {
    return 'API_UNAVAILABLE';
  }
  if (code === 'PAYLOAD_TOO_LARGE') return 'PAYLOAD_TOO_LARGE';
  if (status === 400 || code === 'INVALID_PAYLOAD') return 'INVALID_PAYLOAD';
  if (status === 502 || code === 'INVALID_MODEL_OUTPUT') return 'INVALID_RESPONSE';
  return 'SERVER_ERROR';
}

export async function generateAiInsights(
  options: GenerateAiInsightsOptions
): Promise<GenerateAiInsightsResult> {
  const {
    report,
    userId,
    accessToken: explicitToken,
    includeFinance = false,
    forceRefresh = false,
    fetchFn = fetch,
    storage,
  } = options;

  const payload = buildInsightsPayload(report, { includeFinance });
  const cacheParams: InsightsCacheKeyParams | null =
    userId && userId.trim()
      ? {
          userId: userId.trim(),
          kind: payload.period.kind,
          startDate: payload.period.startDate,
          endDate: payload.period.endDate,
          includeFinance: payload.includeFinance,
        }
      : null;

  // Return cached insights unless user explicitly bypassed cache
  if (cacheParams && !forceRefresh) {
    const cached = readCachedAiInsights(cacheParams, storage);
    if (cached) {
      return {
        ok: true,
        source: 'gemini',
        model: cached.model,
        fromCache: true,
        includeFinance: cached.includeFinance,
        period: cached.period,
        generatedAt: cached.generatedAt,
        insights: cached.insights,
      };
    }
  }

  const token = await resolveSupabaseAccessToken(explicitToken);
  if (!token) {
    return {
      ok: false,
      code: 'UNAUTHORIZED',
      status: 401,
      error: 'Please sign in to your account to generate live AI insights.',
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetchFn('/api/analytics/insights', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as {
      insights?: unknown;
      source?: unknown;
      model?: unknown;
      includeFinance?: unknown;
      error?: unknown;
      code?: unknown;
    } | null;

    if (!res.ok) {
      const codeStr = typeof data?.code === 'string' ? data.code : undefined;
      const errorMsg =
        typeof data?.error === 'string' && data.error.trim()
          ? cleanPlainText(data.error, 260)
          : res.status === 401
            ? 'Your session has expired or is invalid. Please sign in again.'
            : res.status === 429
              ? 'Too many insights requests right now. Please wait a minute before retrying.'
              : res.status === 503
                ? 'AI insights are currently unavailable on the server.'
                : 'Could not generate AI insights right now.';
      return {
        ok: false,
        code: mapHttpErrorCode(res.status, codeStr),
        status: res.status,
        error: errorMsg,
      };
    }

    const validated = validateAiInsightsResponse(data?.insights);
    if (!validated || data?.source !== 'gemini') {
      return {
        ok: false,
        code: 'INVALID_RESPONSE',
        status: 502,
        error: 'Received an incomplete insights response from the server. Please try again.',
      };
    }

    const model =
      typeof data.model === 'string' && data.model.trim()
        ? cleanPlainText(data.model, 64)
        : 'gemini-helium';
    const generatedAt = new Date().toISOString();

    // Only cache validated, successful Gemini responses
    if (cacheParams) {
      writeCachedAiInsights(
        cacheParams,
        {
          model,
          period: payload.period,
          insights: validated,
          generatedAt,
        },
        storage
      );
    }

    return {
      ok: true,
      source: 'gemini',
      model,
      fromCache: false,
      includeFinance: payload.includeFinance,
      period: payload.period,
      generatedAt,
      insights: validated,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      status: 0,
      error: isAbort
        ? 'The insights request timed out. Please try again or view offline rule-based insights.'
        : 'Network error reaching the insights service. Check your connection or view offline rule-based insights.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

// =============================================================================
// 5. Deterministic Offline Fallback (Clearly Labelled — Never Masquerades as AI)
// =============================================================================

export function buildLocalInsightsFallback(
  report: PeriodicReportData,
  options: BuildInsightsPayloadOptions = {}
): LocalInsightsFallbackResult {
  const includeFinance = options.includeFinance === true;
  const { current, comparisons, currentScore, insights, categorySpendingDeltas } = report;
  const periodNoun = report.kind === 'weekly' ? 'this week' : 'this month';
  const nextNoun = report.kind === 'weekly' ? 'next week' : 'next month';
  const prevNoun = report.kind === 'weekly' ? 'last week' : 'last month';

  const summaryParts: string[] = [];
  if (!report.hasAnyDataInCurrent) {
    summaryParts.push(
      `No activity was logged for ${report.periodLabel}. Add tasks, study sessions, habits, or workouts to generate meaningful insights.`
    );
  } else {
    summaryParts.push(
      `${report.periodLabel}: ${current.productivity.completedTasks} task${current.productivity.completedTasks === 1 ? '' : 's'} completed, ${current.study.totalFocusHours.toFixed(1)} study hours, and ${current.habits.totalCompletionsInRange} habit check-ins.`
    );
    if (currentScore.score !== null) {
      summaryParts.push(`Composite productivity score: ${currentScore.score}/100.`);
    }
    if (!insights.hasAnyHistoricalComparison) {
      summaryParts.push('Not enough historical data for comparison.');
    }
  }

  // Productivity analysis
  const productivityAnalysis =
    current.productivity.totalTasks === 0
      ? `No tasks were scheduled or completed ${periodNoun}.`
      : `Completed ${current.productivity.completedTasks} of ${current.productivity.totalTasks} tasks (${Math.round(current.productivity.completionRate)}%) with ${current.productivity.pendingTasks} pending and ${current.productivity.overdueTasks} overdue. ${comparisons.tasksCompleted.displayText}`;

  // Study analysis & recommendations
  const studyAnalysis =
    current.study.totalSessions === 0
      ? `No focus or manual study sessions were recorded ${periodNoun}. Break durations are excluded from study totals.`
      : `Logged ${current.study.totalFocusHours.toFixed(1)} study hours across ${current.study.totalSessions} session${current.study.totalSessions === 1 ? '' : 's'} (${current.study.focusSessionCount} Pomodoro, ${current.study.studyLogCount} manual) over ${current.study.activeDays} active day${current.study.activeDays === 1 ? '' : 's'}. ${comparisons.studyHours.displayText}`;

  const studyRecommendations: string[] = [];
  if (current.study.totalSessions === 0) {
    studyRecommendations.push(
      `Schedule two short 25-minute focus blocks ${nextNoun} to rebuild study momentum.`
    );
  } else {
    const lowestSubject = [...current.study.subjectDistribution].sort(
      (a, b) => a.hours - b.hours
    )[0];
    if (lowestSubject && current.study.subjectDistribution.length > 1) {
      studyRecommendations.push(
        `Give ${lowestSubject.subject} (${lowestSubject.hours.toFixed(1)}h) an extra focused session ${nextNoun} to keep balance.`
      );
    }
    if (current.study.activeDays < (report.kind === 'weekly' ? 4 : 12)) {
      studyRecommendations.push(
        `Aim to spread sessions across more days ${nextNoun} rather than concentrating them.`
      );
    } else {
      studyRecommendations.push(
        `Maintain your steady ${current.study.activeDays}-day study rhythm ${nextNoun}.`
      );
    }
  }

  // Habit analysis
  let habitAnalysis: string;
  if (current.habits.totalHabits === 0) {
    habitAnalysis = 'No habits are currently tracked.';
  } else if (current.habits.totalCompletionsInRange === 0) {
    habitAnalysis = `No check-ins were logged across ${current.habits.totalHabits} tracked habits ${periodNoun}.`;
  } else {
    const bestStreak = current.habits.perHabit.reduce((m, h) => Math.max(m, h.currentStreak), 0);
    habitAnalysis = `Overall habit consistency reached ${Math.round(current.habits.overallConsistencyRate)}% (${current.habits.totalCompletionsInRange} check-ins), with a best current streak of ${bestStreak} days. ${comparisons.habitRate.displayText}`;
  }

  // Goal recommendations (strictly snapshot-aware)
  const goalRecommendations: string[] = [];
  if (current.goals.totalGoals === 0) {
    goalRecommendations.push('Add 1 to 3 clear goals to track long-term progress alongside daily tasks.');
  } else {
    goalRecommendations.push(
      `Goals reflect your current snapshot only (${current.goals.completedGoals} completed, ${current.goals.activeGoals} active, ${Math.round(current.goals.averageProgress)}% average progress) — historical progress changes are unavailable.`
    );
    if (current.goals.overdueGoals > 0) {
      goalRecommendations.push(
        `Review ${current.goals.overdueGoals} overdue goal${current.goals.overdueGoals === 1 ? '' : 's'} and update target dates or break each into one small action.`
      );
    } else if (current.goals.activeGoals > 0) {
      goalRecommendations.push(
        `Pick one concrete weekly milestone to move an active goal forward ${nextNoun}.`
      );
    }
  }

  // Strengths & Weaknesses (always exclude travel; exclude ordinary finance unless opted in)
  const filterSensitive = (lines: string[]) =>
    lines.filter((line) => {
      if (/\b(travel|trips?|destinations?|itinerar(?:y|ies))\b/i.test(line)) {
        return false;
      }
      if (!includeFinance && /(expense|income|saving|budget|spent|spending|₹|inr)/i.test(line)) {
        return false;
      }
      return true;
    });

  const strengths = filterSensitive([...insights.achievements]);
  const weaknesses = filterSensitive([...insights.improvements]);

  if (includeFinance && current.finance.transactionCount > 0) {
    const topRise = categorySpendingDeltas.find((c) => c.previousAmount > 0 && c.delta > 0);
    if (topRise && !weaknesses.some((w) => w.includes(topRise.category))) {
      weaknesses.push(
        `${topRise.category} spending increased by ${formatINR(topRise.delta)} compared with ${prevNoun}.`
      );
    }
  }

  if (current.health.loggedDays === 0 && report.hasAnyDataInCurrent) {
    weaknesses.push('No daily health logs were recorded in this period (missing logs are not counted as zero).');
  }

  const nextPeriodActions: string[] = [];
  if (current.productivity.overdueTasks > 0) {
    nextPeriodActions.push(
      `Close or reschedule ${current.productivity.overdueTasks} overdue task${current.productivity.overdueTasks === 1 ? '' : 's'} early ${nextNoun}.`
    );
  }
  if (current.study.totalSessions === 0) {
    nextPeriodActions.push(`Block at least two short focus sessions on your calendar for ${nextNoun}.`);
  }
  if (
    current.habits.weakestHabit &&
    current.habits.weakestHabit.consistencyRate < 60 &&
    current.habits.totalCompletionsInRange > 0
  ) {
    nextPeriodActions.push(
      `Lower friction for "${current.habits.weakestHabit.title}" with a quick daily cue ${nextNoun}.`
    );
  }
  if (includeFinance && current.finance.netSavings < 0) {
    nextPeriodActions.push(
      `Review ordinary expenses vs. income ${nextNoun} to bring net savings back into balance.`
    );
  }
  if (nextPeriodActions.length === 0) {
    nextPeriodActions.push(
      report.hasAnyDataInCurrent
        ? `Keep a calm, consistent rhythm across your top priorities ${nextNoun}.`
        : `Start ${nextNoun} by setting 2–3 key tasks and one daily habit check-in.`
    );
  }

  return {
    source: 'local_fallback',
    label: LOCAL_FALLBACK_LABEL,
    includeFinance,
    period: {
      kind: report.kind,
      label: cleanPlainText(report.periodLabel, 80) || report.kind,
      startDate: isValidAnalyticsISODate(report.currentRange.startDate)
        ? report.currentRange.startDate
        : '',
      endDate: isValidAnalyticsISODate(report.currentRange.endDate)
        ? report.currentRange.endDate
        : '',
      previousLabel: cleanPlainText(report.previousPeriodLabel, 80) || null,
    },
    insights: {
      summary: summaryParts.join(' '),
      productivityAnalysis,
      studyAnalysis,
      studyRecommendations: studyRecommendations.slice(0, 6),
      habitAnalysis,
      goalRecommendations: goalRecommendations.slice(0, 6),
      strengths: strengths.slice(0, 6),
      weaknesses: weaknesses.slice(0, 6),
      nextPeriodActions: nextPeriodActions.slice(0, 6),
    },
  };
}
