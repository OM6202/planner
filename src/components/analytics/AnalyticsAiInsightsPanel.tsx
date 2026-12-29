import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Flame,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  LOCAL_FALLBACK_LABEL,
  buildInsightsPayload,
  buildLocalInsightsFallback,
  generateAiInsights,
  validateAiInsightsResponse,
  type AiInsightsContent,
} from '../../utils/aiInsightsUtils';
import type { PeriodicReportData } from '../../utils/reportInsightsUtils';

type ConnectionStatus = 'checking' | 'configured' | 'unconfigured' | 'error';

type PanelResult =
  | {
      kind: 'gemini';
      periodIdentity: string;
      includeFinance: boolean;
      model: string;
      fromCache: boolean;
      generatedAt: string;
      insights: AiInsightsContent;
    }
  | {
      kind: 'offline';
      periodIdentity: string;
      includeFinance: boolean;
      label: typeof LOCAL_FALLBACK_LABEL;
      reason: string;
      insights: AiInsightsContent;
    };

export interface AnalyticsAiInsightsPanelProps {
  report: PeriodicReportData;
}

export function getInsightsPeriodIdentity(report: PeriodicReportData): string {
  return `${report.kind}:${report.currentRange.startDate ?? ''}:${report.currentRange.endDate ?? ''}`;
}

export function getNextPeriodActionsTitle(kind: PeriodicReportData['kind']): string {
  return kind === 'weekly' ? 'Next Week Actions' : 'Next Month Actions';
}

function formatGeneratedTime(iso: string): string {
  try {
    const dt = new Date(iso);
    if (!Number.isFinite(dt.getTime())) return '';
    return dt.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getConnectionCopy(status: ConnectionStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'checking':
      return {
        label: 'Checking Gemini configuration…',
        className: 'text-[#7B758A] dark:text-[#8E89A3]',
      };
    case 'configured':
      return {
        label: 'Gemini configured on server',
        className: 'text-[#257355] dark:text-[#8FE0BE]',
      };
    case 'unconfigured':
      return {
        label: 'Gemini not configured on server (offline insights available)',
        className: 'text-[#855F1F] dark:text-[#EED096]',
      };
    case 'error':
      return {
        label: 'Could not verify server AI status',
        className: 'text-[#A13E65] dark:text-[#F4B8CE]',
      };
  }
}

function InsightSectionHeading({
  icon: Icon,
  title,
  toneClass = 'text-[#735BC4] dark:text-[#B9A7F8]',
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  toneClass?: string;
}) {
  return (
    <h4 className="mb-2 flex items-center gap-2 text-[14px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
      <Icon className={`h-4 w-4 shrink-0 ${toneClass}`} />
      <span>{title}</span>
    </h4>
  );
}

function BulletList({
  items,
  emptyText,
  bulletClass = 'bg-[#735BC4] dark:bg-[#B9A7F8]',
}: {
  items: readonly string[];
  emptyText: string;
  bulletClass?: string;
}) {
  if (items.length === 0) {
    return <p className="text-[13px] leading-relaxed text-[#7B758A] dark:text-[#8E89A3]">{emptyText}</p>;
  }
  return (
    <ul className="space-y-2 text-[13.5px] leading-relaxed text-[#4B465B] dark:text-[#C5C0D4]">
      {items.map((item, idx) => (
        <li key={`${idx}-${item.slice(0, 16)}`} className="flex items-start gap-2.5">
          <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${bulletClass}`} aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function AnalyticsAiInsightsPanel({ report }: AnalyticsAiInsightsPanelProps) {
  const { user, session, isConfigured } = useAuth();
  const consentCheckboxId = useId();
  const periodIdentity = useMemo(() => getInsightsPeriodIdentity(report), [report]);

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('checking');
  // Consent is strictly OFF by default and never loaded from or persisted to localStorage.
  const [includeFinance, setIncludeFinance] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<PanelResult | null>(null);

  const inFlightRef = useRef(false);
  const requestEpochRef = useRef(0);
  const prevPeriodRef = useRef(periodIdentity);

  // Check whether Gemini is configured on the server (does not generate insights or guarantee live success).
  const checkServerStatus = useCallback(async () => {
    setConnectionStatus('checking');
    try {
      const res = await fetch('/api/assistant/status', { method: 'GET' });
      if (!res.ok) {
        setConnectionStatus('error');
        return;
      }
      const data = (await res.json().catch(() => null)) as { available?: unknown } | null;
      if (data && data.available === true) {
        setConnectionStatus('configured');
      } else {
        setConnectionStatus('unconfigured');
      }
    } catch {
      setConnectionStatus('error');
    }
  }, []);

  useEffect(() => {
    void checkServerStatus();
  }, [checkServerStatus]);

  // Reset panel state whenever the selected weekly/monthly report period changes so stale insights never show.
  useEffect(() => {
    if (prevPeriodRef.current === periodIdentity) return;
    prevPeriodRef.current = periodIdentity;
    requestEpochRef.current += 1;
    inFlightRef.current = false;
    setIncludeFinance(false);
    setIsGenerating(false);
    setErrorMessage(null);
    setResult(null);
  }, [periodIdentity]);

  const handleToggleFinanceConsent = (checked: boolean) => {
    // Cancel any in-flight request so toggling consent mid-flight cannot display mismatched finance data.
    if (inFlightRef.current) {
      requestEpochRef.current += 1;
      inFlightRef.current = false;
      setIsGenerating(false);
    }
    setIncludeFinance(checked);
    setErrorMessage(null);
    // Clear displayed result if its consent state no longer matches the checkbox.
    setResult((prev) => (prev && prev.includeFinance !== checked ? null : prev));
  };

  const showOfflineFallback = useCallback(
    (reason: string, financeConsent: boolean) => {
      const fallback = buildLocalInsightsFallback(report, { includeFinance: financeConsent });
      setErrorMessage(null);
      setResult({
        kind: 'offline',
        periodIdentity,
        includeFinance: fallback.includeFinance,
        label: LOCAL_FALLBACK_LABEL,
        reason,
        insights: fallback.insights,
      });
    },
    [report, periodIdentity]
  );

  const handleGenerate = useCallback(
    async (forceRefresh: boolean) => {
      if (inFlightRef.current) return;

      const epoch = requestEpochRef.current + 1;
      requestEpochRef.current = epoch;
      const activePeriod = periodIdentity;
      const consentForRun = includeFinance;

      // 1. Validate authentication before making live AI requests.
      const accessToken = session?.access_token ?? null;
      const userId = user?.id ?? null;
      if (!isConfigured || !userId || !accessToken) {
        setErrorMessage(
          'Sign in to your account to generate live AI insights. You can still view Local Rule-Based Insights (Offline) below.'
        );
        setResult(null);
        return;
      }

      // 2. Build the privacy-filtered payload (ensures allowlist-only payload with current consent).
      buildInsightsPayload(report, { includeFinance: consentForRun });

      inFlightRef.current = true;
      setIsGenerating(true);
      setErrorMessage(null);

      try {
        // 3 & 4. Check cache & call POST /api/analytics/insights via utility layer.
        const response = await generateAiInsights({
          report,
          userId,
          accessToken,
          includeFinance: consentForRun,
          forceRefresh,
        });

        // Ignore stale completions after period switch or consent toggle.
        if (requestEpochRef.current !== epoch || prevPeriodRef.current !== activePeriod) {
          return;
        }

        if (!response.ok) {
          if (response.code === 'API_UNAVAILABLE') {
            setConnectionStatus('unconfigured');
            showOfflineFallback(
              'Live AI generation requires the Gemini server configuration (GEMINI_API_KEY). Showing deterministic local insights instead.',
              consentForRun
            );
            return;
          }
          if (response.code === 'NETWORK_ERROR') {
            showOfflineFallback(
              response.error ||
                'Could not reach the AI insights service right now. Showing deterministic local insights instead.',
              consentForRun
            );
            return;
          }
          setErrorMessage(
            response.code === 'UNAUTHORIZED'
              ? 'Your session expired or could not be verified. Please sign in again to generate live AI insights.'
              : response.error
          );
          setResult(null);
          return;
        }

        // 5 & 6. Display AI-generated insights ONLY when source === 'gemini' and schema validates.
        const validated = validateAiInsightsResponse(response.insights);
        if (response.source !== 'gemini' || !validated) {
          setErrorMessage(
            'Received an incomplete response from the AI service. Please try regenerating or view offline rule-based insights.'
          );
          setResult(null);
          return;
        }

        setConnectionStatus('configured');
        setResult({
          kind: 'gemini',
          periodIdentity: activePeriod,
          includeFinance: response.includeFinance,
          model: response.model,
          fromCache: response.fromCache,
          generatedAt: response.generatedAt,
          insights: validated,
        });
      } catch {
        if (requestEpochRef.current !== epoch || prevPeriodRef.current !== activePeriod) {
          return;
        }
        showOfflineFallback(
          'Unable to contact the AI insights service. Showing deterministic local insights instead.',
          consentForRun
        );
      } finally {
        if (requestEpochRef.current === epoch) {
          inFlightRef.current = false;
          setIsGenerating(false);
        }
      }
    },
    [report, periodIdentity, includeFinance, session?.access_token, user?.id, isConfigured, showOfflineFallback]
  );

  const visibleResult =
    result &&
    result.periodIdentity === periodIdentity &&
    result.includeFinance === includeFinance
      ? result
      : null;

  const hasGeminiSuccess = visibleResult?.kind === 'gemini';
  const connectionCopy = getConnectionCopy(connectionStatus);
  const nextActionsTitle = getNextPeriodActionsTitle(report.kind);
  const periodTypeLabel = report.kind === 'weekly' ? 'Weekly report' : 'Monthly report';

  return (
    <section
      className="planner-card p-5 sm:p-6"
      aria-labelledby="analytics-ai-insights-heading"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]"
              aria-hidden="true"
            >
              <Sparkles className="h-4 w-4" />
            </span>
            <h3
              id="analytics-ai-insights-heading"
              className="font-display text-[18px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]"
            >
              AI Insights
            </h3>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">
            <span className="font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              {report.periodLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span>{periodTypeLabel}</span>
            <span aria-hidden="true">·</span>
            <span className={connectionCopy.className}>{connectionCopy.label}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void checkServerStatus()}
            disabled={connectionStatus === 'checking' || isGenerating}
            aria-label="Recheck Gemini configuration status"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3 py-2 text-[12px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#735BC4] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${connectionStatus === 'checking' ? 'animate-spin' : ''}`}
            />
            <span>Recheck</span>
          </button>

          {hasGeminiSuccess ? (
            <button
              type="button"
              onClick={() => void handleGenerate(true)}
              disabled={isGenerating}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#735BC4] px-4 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-[#6149B0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#735BC4] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>{isGenerating ? 'Regenerating…' : 'Regenerate'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGenerate(false)}
              disabled={isGenerating}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#735BC4] px-4 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-[#6149B0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#735BC4] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
            >
              {isGenerating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{isGenerating ? 'Generating…' : 'Generate AI Insights'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Finance Consent Gate */}
      <div className="mt-5 border-t border-[#EFECE4] pt-4 dark:border-[#262939]">
        <label
          htmlFor={consentCheckboxId}
          className="flex min-h-[40px] cursor-pointer items-start gap-3 select-none"
        >
          <input
            id={consentCheckboxId}
            type="checkbox"
            checked={includeFinance}
            onChange={(e) => handleToggleFinanceConsent(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#CFC9BC] accent-[#735BC4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#735BC4] dark:border-[#3D4158]"
          />
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
              Allow AI to analyze my ordinary financial summaries for this report.
            </span>
            <span className="mt-0.5 block text-[12px] leading-relaxed text-[#7B758A] dark:text-[#8E89A3]">
              {includeFinance
                ? 'Ordinary financial summaries may be shared. Travel data and journal entries are always excluded.'
                : 'Financial and travel data are excluded.'}
            </span>
          </span>
        </label>
      </div>

      {/* Configuration Honesty Note when unconfigured */}
      {connectionStatus === 'unconfigured' && !visibleResult && !isGenerating && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#EBDFC2] bg-[#FAF6EB] px-4 py-3 text-[12.5px] text-[#7A561B] sm:flex-row sm:items-center sm:justify-between dark:border-[#4A3D26] dark:bg-[#2A241A] dark:text-[#EED096]">
          <span className="flex items-start gap-2">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Live AI generation requires the Gemini server configuration. Checking status only reports whether the server key is set—it does not guarantee generation succeeds. You can view deterministic offline insights right away.
            </span>
          </span>
          <button
            type="button"
            onClick={() =>
              showOfflineFallback(
                'Live AI generation requires the Gemini server configuration (GEMINI_API_KEY).',
                includeFinance
              )
            }
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl border border-[#D8C79F] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#6B4A14] transition-colors hover:bg-[#F5EEDB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#735BC4] whitespace-nowrap dark:border-[#5D4C2D] dark:bg-[#1C1E2A] dark:text-[#EED096] dark:hover:bg-[#332B1F]"
          >
            View Offline Insights
          </button>
        </div>
      )}

      {/* Loading State */}
      {isGenerating && (
        <div
          className="mt-5 border-t border-[#EFECE4] pt-5 dark:border-[#262939]"
          role="status"
          aria-live="polite"
        >
          <div className="mb-4 flex items-center gap-2 text-[13px] font-medium text-[#5A42A8] dark:text-[#CFC3FA]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Analyzing aggregated metrics for {report.periodLabel}…</span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-hidden="true">
            <div className="h-20 animate-pulse rounded-xl bg-[#F2F0EA] md:col-span-2 dark:bg-[#242736]" />
            <div className="h-24 animate-pulse rounded-xl bg-[#F2F0EA] dark:bg-[#242736]" />
            <div className="h-24 animate-pulse rounded-xl bg-[#F2F0EA] dark:bg-[#242736]" />
            <div className="h-24 animate-pulse rounded-xl bg-[#F2F0EA] dark:bg-[#242736]" />
            <div className="h-24 animate-pulse rounded-xl bg-[#F2F0EA] dark:bg-[#242736]" />
          </div>
        </div>
      )}

      {/* Error State */}
      {!isGenerating && errorMessage && (
        <div
          role="alert"
          className="mt-5 flex flex-col gap-3 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-3.5 text-[13px] text-[#8E3256] sm:flex-row sm:items-center sm:justify-between dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
        >
          <span className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </span>
          <button
            type="button"
            onClick={() =>
              showOfflineFallback(
                'Live AI insights could not be generated right now. Showing deterministic offline insights instead.',
                includeFinance
              )
            }
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl border border-[#E6B4C8] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#8E3256] transition-colors hover:bg-[#FDF2F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#735BC4] whitespace-nowrap dark:border-[#6A4058] dark:bg-[#1C1E2A] dark:text-[#F4B8CE] dark:hover:bg-[#44293A]"
          >
            View Offline Insights
          </button>
        </div>
      )}

      {/* Idle Prompt */}
      {!isGenerating && !errorMessage && !visibleResult && (
        <div className="mt-5 flex flex-col gap-2 border-t border-[#EFECE4] pt-4 text-[13px] text-[#5B556B] sm:flex-row sm:items-center sm:justify-between dark:border-[#262939] dark:text-[#B8B3C8]">
          <p className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#735BC4] dark:text-[#B9A7F8]" />
            <span>
              Nothing is sent until you click <strong className="font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">Generate AI Insights</strong>. Only compact computed summaries for {report.periodLabel} are analyzed.
            </span>
          </p>
        </div>
      )}

      {/* Generated Insights (Live Gemini OR Clearly Labeled Offline Fallback) */}
      {!isGenerating && visibleResult && (
        <div className="mt-5 space-y-6 border-t border-[#EFECE4] pt-5 dark:border-[#262939]">
          {/* Source Attribution Banner */}
          {visibleResult.kind === 'gemini' ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5B556B] dark:text-[#B8B3C8]"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-[#257355] dark:text-[#8FE0BE]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>AI-generated summary</span>
              </span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#7B758A] dark:text-[#8E89A3]">
                <span>{visibleResult.fromCache ? 'Loaded from local cache' : 'Freshly generated'}</span>
                {formatGeneratedTime(visibleResult.generatedAt) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatGeneratedTime(visibleResult.generatedAt)}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  {visibleResult.includeFinance
                    ? 'Ordinary financial summaries may be shared · Travel data excluded'
                    : 'Financial and travel data are excluded'}
                </span>
              </span>
            </div>
          ) : (
            <div
              role="status"
              className="flex flex-col gap-1.5 rounded-xl border border-[#EBDFC2] bg-[#FAF6EB] px-4 py-3 dark:border-[#4A3D26] dark:bg-[#2A241A]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#7A561B] dark:text-[#EED096]">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  <span>{visibleResult.label}</span>
                </span>
                <span className="text-[11.5px] text-[#7A561B]/90 dark:text-[#EED096]/90">
                  {visibleResult.includeFinance
                    ? 'Ordinary financial summaries included · Travel data excluded'
                    : 'Financial and travel data are excluded'}
                </span>
              </div>
              <p className="text-[12px] leading-relaxed text-[#7A561B] dark:text-[#EED096]">
                {visibleResult.reason} This summary is computed deterministically in your browser and is not AI-generated.
              </p>
            </div>
          )}

          {/* 1. Overall Summary */}
          <div>
            <InsightSectionHeading icon={Sparkles} title="Overall Summary" />
            <p className="max-w-3xl text-[14.5px] leading-relaxed text-[#1E1B2E] dark:text-[#F2F0F7]">
              {visibleResult.insights.summary}
            </p>
          </div>

          {/* 2–8. Structured Insights Grid */}
          <div className="grid grid-cols-1 gap-x-8 gap-y-6 border-t border-[#EFECE4] pt-5 md:grid-cols-2 dark:border-[#262939]">
            <div>
              <InsightSectionHeading
                icon={TrendingUp}
                title="Productivity Analysis"
                toneClass="text-[#735BC4] dark:text-[#B9A7F8]"
              />
              <p className="text-[13.5px] leading-relaxed text-[#4B465B] dark:text-[#C5C0D4]">
                {visibleResult.insights.productivityAnalysis}
              </p>
            </div>

            <div>
              <InsightSectionHeading
                icon={BookOpen}
                title="Study Analysis"
                toneClass="text-[#3F7FB8] dark:text-[#98C8F2]"
              />
              <p className="text-[13.5px] leading-relaxed text-[#4B465B] dark:text-[#C5C0D4]">
                {visibleResult.insights.studyAnalysis}
              </p>
            </div>

            <div>
              <InsightSectionHeading
                icon={ClipboardList}
                title="Study Recommendations"
                toneClass="text-[#3F7FB8] dark:text-[#98C8F2]"
              />
              <BulletList
                items={visibleResult.insights.studyRecommendations}
                emptyText="No additional study recommendations for this period."
                bulletClass="bg-[#3F7FB8] dark:bg-[#98C8F2]"
              />
            </div>

            <div>
              <InsightSectionHeading
                icon={Flame}
                title="Habit Consistency"
                toneClass="text-[#2F8D6A] dark:text-[#8FE0BE]"
              />
              <p className="text-[13.5px] leading-relaxed text-[#4B465B] dark:text-[#C5C0D4]">
                {visibleResult.insights.habitAnalysis}
              </p>
            </div>

            <div className="md:col-span-2">
              <InsightSectionHeading
                icon={Target}
                title="Goal Recommendations"
                toneClass="text-[#735BC4] dark:text-[#B9A7F8]"
              />
              <BulletList
                items={visibleResult.insights.goalRecommendations}
                emptyText="No goal recommendations for this period."
              />
            </div>

            <div>
              <InsightSectionHeading
                icon={CheckCircle2}
                title="Strengths"
                toneClass="text-[#257355] dark:text-[#8FE0BE]"
              />
              <BulletList
                items={visibleResult.insights.strengths}
                emptyText="Log more activity during this period to surface key strengths."
                bulletClass="bg-[#2F8D6A] dark:bg-[#8FE0BE]"
              />
            </div>

            <div>
              <InsightSectionHeading
                icon={AlertTriangle}
                title="Weaknesses"
                toneClass="text-[#A13E65] dark:text-[#F4B8CE]"
              />
              <BulletList
                items={visibleResult.insights.weaknesses}
                emptyText="No major gaps flagged for this period."
                bulletClass="bg-[#C0567E] dark:bg-[#F4B8CE]"
              />
            </div>
          </div>

          {/* 9. Next Week / Next Month Actions */}
          <div className="border-t border-[#EFECE4] pt-5 dark:border-[#262939]">
            <InsightSectionHeading
              icon={ArrowRight}
              title={nextActionsTitle}
              toneClass="text-[#735BC4] dark:text-[#B9A7F8]"
            />
            {visibleResult.insights.nextPeriodActions.length === 0 ? (
              <p className="text-[13px] text-[#7B758A] dark:text-[#8E89A3]">
                Keep a calm, consistent rhythm across your top priorities.
              </p>
            ) : (
              <ol className="space-y-2 text-[13.5px] leading-relaxed text-[#4B465B] dark:text-[#C5C0D4]">
                {visibleResult.insights.nextPeriodActions.map((action, idx) => (
                  <li key={`${idx}-${action.slice(0, 16)}`} className="flex items-start gap-2.5">
                    <span className="mt-0.5 w-5 shrink-0 font-mono text-[12px] font-semibold text-[#735BC4] tabular-nums dark:text-[#B9A7F8]">
                      {idx + 1}.
                    </span>
                    <span>{action}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
