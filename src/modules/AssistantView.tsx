import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Flame,
  Lightbulb,
  ListOrdered,
  RefreshCw,
  Send,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { usePlanner } from '../context/PlannerContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { buildPlannerSnapshot, generateDemoReply } from '../utils/assistantContext';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';
import { Card } from '../components/ui/Card';

function getChatStorageKey(userId?: string): string {
  return userId ? `my-2027-assistant-chat-${userId}` : 'my-2027-assistant-chat-v1';
}

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  source?: 'gemini' | 'demo';
  model?: string;
}

type ConnectionState = 'checking' | 'live' | 'unavailable';

const QUICK_PROMPTS: Array<{
  id: string;
  label: string;
  prompt: string;
  icon: typeof Sparkles;
}> = [
  {
    id: 'daily-plan',
    label: 'Daily plan',
    prompt: 'Create a calm, realistic daily plan for today using my tasks, events, time blocks, and open habits.',
    icon: CalendarClock,
  },
  {
    id: 'priorities',
    label: 'Task priorities',
    prompt: 'Suggest how I should prioritize my open tasks right now and what to tackle first.',
    icon: ListOrdered,
  },
  {
    id: 'study-schedule',
    label: 'Weekly study schedule',
    prompt: 'Generate a balanced weekly study schedule based on my study subjects and remaining target hours.',
    icon: BookOpen,
  },
  {
    id: 'completed-summary',
    label: 'Completed tasks',
    prompt: 'Summarize my completed tasks and progress so far.',
    icon: CheckCircle2,
  },
  {
    id: 'habit-analysis',
    label: 'Analyze habits',
    prompt: 'Analyze my habit progress over the last 7 days, highlighting streaks and what needs gentle focus.',
    icon: Flame,
  },
  {
    id: 'productivity',
    label: 'Productivity tips',
    prompt: 'Suggest practical productivity improvements tailored to my current planner data.',
    icon: Lightbulb,
  },
  {
    id: 'goals',
    label: 'Review 2027 goals',
    prompt: 'Answer how my 2027 personal goals are progressing and suggest one small next step for each.',
    icon: Target,
  },
];

function loadChatHistory(storageKey: string): AssistantMessage[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is AssistantMessage =>
          Boolean(m) &&
          typeof m === 'object' &&
          typeof m.id === 'string' &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string'
      )
      .slice(-60);
  } catch {
    return [];
  }
}

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[var(--text-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function SafeMarkdown({ content }: { content: string }) {
  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^#{1,3}\s+/.test(trimmed)) {
      const text = trimmed.replace(/^#{1,3}\s+/, '');
      blocks.push(
        <h4
          key={`h-${i}`}
          className="pt-2 text-[14px] font-semibold tracking-tight text-[var(--text-primary)] first:pt-0"
        >
          {renderInlineBold(text)}
        </h4>
      );
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineBold(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-5 text-[13.5px] leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineBold(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-[13.5px] leading-relaxed">
        {renderInlineBold(trimmed)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-2">{blocks}</div>;
}

export function AssistantView() {
  const { state, todayISO } = usePlanner();
  const { user, session } = useAuth();
  const storageKey = getChatStorageKey(user?.id);

  const [messages, setMessages] = useState<AssistantMessage[]>(() => loadChatHistory(storageKey));
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [includeContext, setIncludeContext] = useState(true);
  const [connectionState, setConnectionState] = useState<ConnectionState>('checking');
  const [useDemoMode, setUseDemoMode] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [loadedKey, setLoadedKey] = useState<string>(storageKey);
  const endOfChatRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (loadedKey !== storageKey) {
      setMessages(loadChatHistory(storageKey));
      setLoadedKey(storageKey);
      setInput('');
      setLastError(null);
      setConfirmClear(false);
    }
  }, [storageKey, loadedKey]);

  useEffect(() => {
    if (loadedKey !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-60)));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages, storageKey, loadedKey]);

  useEffect(() => {
    endOfChatRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [messages.length, loading]);

  const checkStatus = useCallback(async () => {
    setConnectionState('checking');
    try {
      const res = await fetch('/api/assistant/status');
      if (!res.ok) {
        setConnectionState('unavailable');
        setUseDemoMode(true);
        return;
      }
      const data = (await res.json()) as { available?: boolean };
      if (data.available) {
        setConnectionState('live');
        setUseDemoMode(false);
        setLastError(null);
      } else {
        setConnectionState('unavailable');
        setUseDemoMode(true);
      }
    } catch {
      setConnectionState('unavailable');
      setUseDemoMode(true);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const plannerSnapshot = useMemo(
    () => buildPlannerSnapshot(state, todayISO),
    [state, todayISO]
  );

  const sendMessage = useCallback(
    async (rawText: string, forceDemo = false) => {
      const text = rawText.trim();
      if (!text || loading) return;

      const timeLabel = new Date().toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });

      const userMsg: AssistantMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: text,
        timestamp: timeLabel,
      };

      const priorHistory = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setLastError(null);
      setLoading(true);

      const shouldRunDemo = forceDemo || useDemoMode || connectionState === 'unavailable';

      if (shouldRunDemo) {
        const reply = generateDemoReply(text, state, todayISO);
        const demoMsg: AssistantMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: reply,
          timestamp: new Date().toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
          }),
          source: 'demo',
        };
        setMessages((prev) => [...prev, demoMsg]);
        setLoading(false);
        return;
      }

      try {
        let accessToken = session?.access_token ?? null;
        if (!accessToken && supabase) {
          const { data: sessionData } = await supabase.auth.getSession();
          accessToken = sessionData.session?.access_token ?? null;
        }

        if (!accessToken) {
          setLastError(
            'Please sign in to your account to send live Gemini requests, or use Demo Mode.'
          );
          setLoading(false);
          return;
        }

        const res = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            message: text,
            history: priorHistory,
            plannerContext: includeContext ? plannerSnapshot : undefined,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          reply?: string;
          model?: string;
          error?: string;
          code?: string;
        };

        if (!res.ok || !data.reply) {
          const message =
            data.error ||
            (res.status === 401
              ? 'Your session has expired or is invalid. Please sign in again, or switch to Demo Mode.'
              : 'Could not reach the Gemini assistant right now. You can retry or switch to Demo Mode.');
          setLastError(message);
          if (data.code === 'API_UNAVAILABLE' || data.code === 'API_KEY_INVALID') {
            setConnectionState('unavailable');
          }
          setLoading(false);
          return;
        }

        const aiMsg: AssistantMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: data.reply,
          timestamp: new Date().toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit',
          }),
          source: 'gemini',
          model: data.model,
        };
        setMessages((prev) => [...prev, aiMsg]);
      } catch {
        setLastError(
          'Network error reaching the server. Check your connection, or use Demo Mode to analyze your local planner data.'
        );
      } finally {
        setLoading(false);
      }
    },
    [loading, messages, useDemoMode, connectionState, state, todayISO, includeContext, plannerSnapshot, session?.access_token]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleClear = () => {
    setMessages([]);
    setConfirmClear(false);
    setLastError(null);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  };

  const openTaskCount = state.tasks.filter((t) => !t.completed).length;
  const doneTaskCount = state.tasks.filter((t) => t.completed).length;

  return (
    <PageContainer size="default">
      <WorkspaceHeader
        editorial
        eyebrow="Planning companion"
        title="AI Personal Assistant"
        description={`${doneTaskCount} completed · ${openTaskCount} open · ${state.habits.length} habits · ${state.studySubjects.length} subjects · ${state.goals.length} goals`}
        action={
          <>
            <button
              type="button"
              onClick={() => void checkStatus()}
              disabled={connectionState === 'checking'}
              className="planner-btn planner-btn-secondary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${connectionState === 'checking' ? 'animate-spin' : ''}`} />
              {connectionState === 'live'
                ? 'Gemini connected'
                : connectionState === 'checking'
                ? 'Checking...'
                : 'Retry Gemini'}
            </button>

            {messages.length > 0 &&
              (confirmClear ? (
                <div className="flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-2.5 py-1.5">
                  <span className="text-[12px] font-medium text-[var(--semantic-danger-text)]">
                    Clear history?
                  </span>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger-text)] px-2 py-0.5 text-[11px] font-medium text-white"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="planner-btn planner-btn-secondary hover:border-[var(--semantic-danger-border)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear chat
                </button>
              ))}
          </>
        }
      />

      {/* Explicit Mode Banner when in Demo Mode / API Unavailable */}
      {(connectionState === 'unavailable' || useDemoMode) && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] px-4 py-3.5 text-[13px] text-[var(--semantic-warning-text)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Demo Mode (Offline Preview)</p>
              <p className="mt-0.5 text-[12.5px] opacity-90">
                {connectionState === 'unavailable'
                  ? 'Live Gemini API access is unavailable right now. Replies in Demo Mode are generated locally from your real MY 2027 planner data with zero invented statistics.'
                  : 'You switched to local Demo Mode. Replies are computed directly from your real planner data.'}
              </p>
            </div>
          </div>
          {connectionState === 'live' && (
            <button
              type="button"
              onClick={() => setUseDemoMode(false)}
              className="planner-btn shrink-0 bg-[var(--semantic-warning-text)] px-3 py-1.5 text-[12px] text-white hover:opacity-90"
            >
              Switch to Gemini
            </button>
          )}
        </div>
      )}

      {/* Error banner */}
      {lastError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-4 py-3 text-[13px] text-[var(--semantic-danger-text)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{lastError}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              const lastUser = [...messages].reverse().find((m) => m.role === 'user');
              setUseDemoMode(true);
              setLastError(null);
              if (lastUser) {
                const reply = generateDemoReply(lastUser.content, state, todayISO);
                setMessages((prev) => [
                  ...prev,
                  {
                    id: `a-${Date.now()}-demo`,
                    role: 'assistant',
                    content: reply,
                    timestamp: new Date().toLocaleTimeString('en-US', {
                      hour: 'numeric',
                      minute: '2-digit',
                    }),
                    source: 'demo',
                  },
                ]);
              }
            }}
            className="planner-btn shrink-0 bg-[var(--semantic-danger-text)] px-3 py-1.5 text-[12px] text-white hover:opacity-90"
          >
            Answer in Demo Mode
          </button>
        </div>
      )}

      {/* Main Chat Card */}
      <Card className="flex min-h-[540px] flex-col overflow-hidden p-0 sm:p-0">
        {/* Quick Prompts Strip */}
        <div className="border-b border-[var(--divider)] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_PROMPTS.map((qp) => {
              const Icon = qp.icon;
              return (
                <button
                  key={qp.id}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendMessage(qp.prompt)}
                  className="planner-btn border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] text-[var(--text-secondary)] hover:border-[var(--accent-brand-border)] hover:bg-[var(--accent-brand-soft)] hover:text-[var(--accent-brand-text)]"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {qp.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Message History */}
        <div className="max-h-[520px] flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
          {messages.length === 0 ? (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-icon)]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
                How can I help plan your day, {state.userName || 'Maya'}?
              </h2>
              <p className="mt-1.5 max-w-md text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                Pick a quick prompt above or ask anything about your daily schedule, task priorities, study plan, habits, completed tasks, or 2027 goals. Every insight uses your real planner data.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isDemo = msg.source === 'demo';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className="mb-1 flex items-center gap-2 px-1 text-[11.5px] text-[var(--text-muted)]">
                    <span className="font-medium">
                      {isUser
                        ? 'You'
                        : isDemo
                        ? 'Demo Mode · Offline Preview'
                        : 'Gemini Assistant'}
                    </span>
                    <span className="font-mono tabular-nums">{msg.timestamp}</span>
                  </div>
                  <div
                    className={`max-w-[92%] rounded-[var(--radius-lg)] px-4 py-3 sm:max-w-[82%] ${
                      isUser
                        ? 'bg-[var(--accent-brand)] text-white'
                        : isDemo
                        ? 'border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)]/50 text-[var(--text-primary)]'
                        : 'border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{msg.content}</p>
                    ) : (
                      <SafeMarkdown content={msg.content} />
                    )}
                  </div>
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex flex-col items-start">
              <span className="mb-1 px-1 text-[11.5px] text-[var(--text-muted)]">
                {useDemoMode || connectionState === 'unavailable'
                  ? 'Analyzing local planner...'
                  : 'Gemini is thinking...'}
              </span>
              <div className="rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-[13px] text-[var(--text-muted)]">
                Drafting your response...
              </div>
            </div>
          )}
          <div ref={endOfChatRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[var(--divider)] bg-[var(--bg-canvas)]/70 px-4 py-3.5 sm:px-5"
        >
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              aria-label="Message assistant"
              placeholder="Ask for a daily plan, priority advice, study schedule, or goal check-in..."
              className="planner-input max-h-32 min-h-[46px] flex-1 resize-none bg-[var(--bg-surface)]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="planner-btn planner-btn-primary h-[46px] shrink-0 px-4"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
            <label className="flex cursor-pointer items-center gap-2 select-none">
              <input
                type="checkbox"
                checked={includeContext}
                onChange={(e) => setIncludeContext(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--accent-brand)]"
              />
              Include my live planner data (tasks, habits, study, goals)
            </label>
            <span className="text-[11.5px]">
              {connectionState === 'live' && !useDemoMode
                ? 'Server-side Gemini active · Enter to send'
                : 'Demo Mode active · Enter to send'}
            </span>
          </div>
        </form>
      </Card>
    </PageContainer>
  );
}
