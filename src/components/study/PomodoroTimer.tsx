import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  SkipForward,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../ui/Card';
import {
  fetchStudySessionHistory,
  markPomodoroStudyHourDelta,
  recordPomodoroFocusSession,
  type StudySessionRecord,
} from '../../services/supabaseSync';
import {
  addDaysISO,
  formatDurationCompact,
  formatReadableDate,
  isValidISODate,
} from '../../utils/dateUtils';

type PomodoroMode = 'focus' | 'short' | 'long';
type NotificationStatus = 'unsupported' | 'default' | 'granted' | 'denied';
type HistoryFilterMode = 'all' | 'today' | 'week' | 'date';

interface LocalCompletedFocus {
  id: string;
  phaseId: string;
  subjectId: string | null;
  subjectName: string;
  sessionDate: string;
  durationMinutes: number;
  createdAt: string;
  syncPending: boolean;
}

interface PomodoroPrefs {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  autoStartBreak: boolean;
  autoStartFocus: boolean;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  autoLogSubjectId: string;
  sessionsToday: number;
  totalSessions: number;
  lastSessionDate: string;
  loggedPhaseIds: string[];
  localSessions: LocalCompletedFocus[];
}

interface PomodoroRuntime {
  mode: PomodoroMode;
  isRunning: boolean;
  secondsLeft: number;
  endTime: number | null;
  activePhaseId: string | null;
  phaseDurationMinutes: number | null;
}

interface PersistedPomodoroState {
  prefs: PomodoroPrefs;
  runtime: PomodoroRuntime;
}

interface DisplaySessionItem {
  id: string;
  subjectName: string;
  sessionDate: string;
  durationMinutes: number;
  sessionType: 'Focus' | 'Study Log';
  createdAt: string;
  source: 'cloud' | 'local';
  syncPending: boolean;
  raw?: LocalCompletedFocus;
}

const MAX_LOGGED_PHASE_IDS = 120;
const MAX_LOCAL_SESSIONS = 100;
const SLEEP_AUTOSTART_GRACE_MS = 60_000;

function getPomodoroStorageKey(userId?: string): string {
  return userId ? `my-2027-pomodoro-user-${userId}` : 'my-2027-pomodoro-guest-v1';
}

function makePhaseId(): string {
  return `pomo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getBrowserNotificationPermission(): NotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const perm = Notification.permission;
  if (perm === 'granted' || perm === 'denied') return perm;
  return 'default';
}

/**
 * Computes the Monday..Sunday ISO date range for the week containing `refISO`.
 */
function getCurrentWeekRange(refISO: string): { start: string; end: string } {
  const [y, m, d] = refISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const start = addDaysISO(refISO, diffToMonday);
  const end = addDaysISO(start, 6);
  return { start, end };
}

const DEFAULT_PREFS: PomodoroPrefs = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakInterval: 4,
  autoStartBreak: false,
  autoStartFocus: false,
  soundEnabled: true,
  notificationsEnabled: true,
  autoLogSubjectId: '',
  sessionsToday: 0,
  totalSessions: 0,
  lastSessionDate: '',
  loggedPhaseIds: [],
  localSessions: [],
};

const MODE_META: Record<
  PomodoroMode,
  {
    label: string;
    shortLabel: string;
    stroke: string;
    softBg: string;
    softText: string;
    ringTint: string;
    accentBorder: string;
    buttonBg: string;
    buttonHover: string;
    dotBg: string;
  }
> = {
  focus: {
    label: 'Focus',
    shortLabel: 'Deep Focus',
    stroke: '#735BC4',
    softBg: 'bg-[#EFEBF9] dark:bg-[#2A2542]',
    softText: 'text-[#4C3696] dark:text-[#DCD3FC]',
    ringTint: 'bg-[#F8F6FD] dark:bg-[#1E1C2D]',
    accentBorder: 'border-t-[#735BC4] dark:border-t-[#957FEF]',
    buttonBg: 'bg-[#735BC4]',
    buttonHover: 'hover:bg-[#6149B0]',
    dotBg: 'bg-[#735BC4] dark:bg-[#957FEF]',
  },
  short: {
    label: 'Short Break',
    shortLabel: 'Rest & Stretch',
    stroke: '#2F8D6A',
    softBg: 'bg-[#E3F4EC] dark:bg-[#1E332C]',
    softText: 'text-[#1F6A4E] dark:text-[#9CE0C5]',
    ringTint: 'bg-[#F3FAF6] dark:bg-[#172621]',
    accentBorder: 'border-t-[#2F8D6A] dark:border-t-[#5CC29A]',
    buttonBg: 'bg-[#2F8D6A]',
    buttonHover: 'hover:bg-[#267557]',
    dotBg: 'bg-[#2F8D6A] dark:bg-[#5CC29A]',
  },
  long: {
    label: 'Long Break',
    shortLabel: 'Recharge',
    stroke: '#3F7FB8',
    softBg: 'bg-[#E5F1FA] dark:bg-[#1E2E3F]',
    softText: 'text-[#285B89] dark:text-[#A9D1F2]',
    ringTint: 'bg-[#F3F8FC] dark:bg-[#172330]',
    accentBorder: 'border-t-[#3F7FB8] dark:border-t-[#6EB0EA]',
    buttonBg: 'bg-[#3F7FB8]',
    buttonHover: 'hover:bg-[#326898]',
    dotBg: 'bg-[#3F7FB8] dark:bg-[#6EB0EA]',
  },
};

function getDurationSeconds(m: PomodoroMode, p: PomodoroPrefs): number {
  if (m === 'focus') return p.focusMinutes * 60;
  if (m === 'short') return p.shortBreakMinutes * 60;
  return p.longBreakMinutes * 60;
}

function getDurationMinutes(m: PomodoroMode, p: PomodoroPrefs): number {
  if (m === 'focus') return p.focusMinutes;
  if (m === 'short') return p.shortBreakMinutes;
  return p.longBreakMinutes;
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v)
    ? Math.min(max, Math.max(min, Math.round(v)))
    : fallback;
}

function isValidMode(val: unknown): val is PomodoroMode {
  return val === 'focus' || val === 'short' || val === 'long';
}

function sanitizeLocalSessions(raw: unknown): LocalCompletedFocus[] {
  if (!Array.isArray(raw)) return [];
  const deduped = new Map<string, LocalCompletedFocus>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<LocalCompletedFocus>;
    if (typeof rec.id !== 'string' || !rec.id) continue;
    if (typeof rec.phaseId !== 'string' || !rec.phaseId) continue;
    if (typeof rec.sessionDate !== 'string' || !isValidISODate(rec.sessionDate)) continue;
    const durationMinutes = clampInt(rec.durationMinutes, 1, 240, 0);
    if (durationMinutes <= 0) continue;
    deduped.set(rec.id, {
      id: rec.id,
      phaseId: rec.phaseId,
      subjectId: typeof rec.subjectId === 'string' && rec.subjectId ? rec.subjectId : null,
      subjectName:
        typeof rec.subjectName === 'string' && rec.subjectName.trim()
          ? rec.subjectName.trim()
          : 'Unassigned focus',
      sessionDate: rec.sessionDate,
      durationMinutes,
      createdAt:
        typeof rec.createdAt === 'string' && rec.createdAt
          ? rec.createdAt
          : new Date().toISOString(),
      syncPending: Boolean(rec.syncPending),
    });
  }
  return Array.from(deduped.values())
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_LOCAL_SESSIONS);
}

function loadStateForKey(storageKey: string, todayISO: string): PersistedPomodoroState {
  const defaultPrefs: PomodoroPrefs = {
    ...DEFAULT_PREFS,
    lastSessionDate: todayISO,
    loggedPhaseIds: [],
    localSessions: [],
  };
  const defaultRuntime: PomodoroRuntime = {
    mode: 'focus',
    isRunning: false,
    secondsLeft: defaultPrefs.focusMinutes * 60,
    endTime: null,
    activePhaseId: null,
    phaseDurationMinutes: null,
  };

  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { prefs: defaultPrefs, runtime: defaultRuntime };
    const parsed = JSON.parse(raw) as Partial<PersistedPomodoroState> & Partial<PomodoroPrefs>;

    // Support both { prefs, runtime } and legacy flat shapes strictly within the same user key
    const rawPrefs: Partial<PomodoroPrefs> =
      parsed && typeof parsed === 'object' && parsed.prefs && typeof parsed.prefs === 'object'
        ? parsed.prefs
        : parsed;

    const isSameDay = rawPrefs.lastSessionDate === todayISO;
    const prefs: PomodoroPrefs = {
      focusMinutes: clampInt(rawPrefs.focusMinutes, 1, 120, 25),
      shortBreakMinutes: clampInt(rawPrefs.shortBreakMinutes, 1, 30, 5),
      longBreakMinutes: clampInt(rawPrefs.longBreakMinutes, 5, 60, 15),
      longBreakInterval: clampInt(rawPrefs.longBreakInterval, 2, 12, 4),
      autoStartBreak: typeof rawPrefs.autoStartBreak === 'boolean' ? rawPrefs.autoStartBreak : false,
      autoStartFocus: typeof rawPrefs.autoStartFocus === 'boolean' ? rawPrefs.autoStartFocus : false,
      soundEnabled: typeof rawPrefs.soundEnabled === 'boolean' ? rawPrefs.soundEnabled : true,
      notificationsEnabled:
        typeof rawPrefs.notificationsEnabled === 'boolean' ? rawPrefs.notificationsEnabled : true,
      autoLogSubjectId:
        typeof rawPrefs.autoLogSubjectId === 'string' ? rawPrefs.autoLogSubjectId : '',
      sessionsToday: isSameDay ? clampInt(rawPrefs.sessionsToday, 0, 200, 0) : 0,
      totalSessions: clampInt(rawPrefs.totalSessions, 0, 100000, 0),
      lastSessionDate: todayISO,
      loggedPhaseIds: Array.isArray(rawPrefs.loggedPhaseIds)
        ? rawPrefs.loggedPhaseIds
            .filter((id): id is string => typeof id === 'string')
            .slice(-MAX_LOGGED_PHASE_IDS)
        : [],
      localSessions: sanitizeLocalSessions(rawPrefs.localSessions),
    };

    const rawRuntime =
      parsed && typeof parsed === 'object' && parsed.runtime && typeof parsed.runtime === 'object'
        ? parsed.runtime
        : null;

    if (!rawRuntime) {
      return {
        prefs,
        runtime: {
          ...defaultRuntime,
          secondsLeft: getDurationSeconds('focus', prefs),
        },
      };
    }

    const mode: PomodoroMode = isValidMode(rawRuntime.mode) ? rawRuntime.mode : 'focus';
    const maxSec = getDurationSeconds(mode, prefs);
    const activePhaseId =
      typeof rawRuntime.activePhaseId === 'string' && rawRuntime.activePhaseId.trim()
        ? rawRuntime.activePhaseId
        : null;
    const phaseDurationMinutes =
      typeof rawRuntime.phaseDurationMinutes === 'number' &&
      Number.isFinite(rawRuntime.phaseDurationMinutes)
        ? clampInt(rawRuntime.phaseDurationMinutes, 1, 120, getDurationMinutes(mode, prefs))
        : null;

    const storedEndTime =
      typeof rawRuntime.endTime === 'number' && Number.isFinite(rawRuntime.endTime)
        ? rawRuntime.endTime
        : null;

    if (rawRuntime.isRunning && storedEndTime !== null) {
      const remaining = Math.max(0, (storedEndTime - Date.now()) / 1000);
      return {
        prefs,
        runtime: {
          mode,
          isRunning: true,
          secondsLeft: Math.min(maxSec, remaining),
          endTime: storedEndTime,
          activePhaseId,
          phaseDurationMinutes,
        },
      };
    }

    const storedSeconds =
      typeof rawRuntime.secondsLeft === 'number' && Number.isFinite(rawRuntime.secondsLeft)
        ? Math.min(maxSec, Math.max(0, rawRuntime.secondsLeft))
        : maxSec;

    return {
      prefs,
      runtime: {
        mode,
        isRunning: false,
        secondsLeft: storedSeconds,
        endTime: null,
        activePhaseId,
        phaseDurationMinutes,
      },
    };
  } catch {
    return { prefs: defaultPrefs, runtime: defaultRuntime };
  }
}

function saveStateForKey(storageKey: string, data: PersistedPomodoroState): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.16;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Gracefully ignore audio errors (e.g. autoplay restrictions)
  }
}

function sendBrowserNotification(title: string, body: string, tag: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const notification = new Notification(title, {
      body,
      tag,
      renotify: false,
      silent: false,
    } as NotificationOptions);
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      notification.close();
    };
  } catch {
    // Ignore environments that restrict Notification constructor
  }
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function PomodoroTimer() {
  const { state, todayISO, cloudStatus, updateStudyHours } = usePlanner();
  const { user } = useAuth();

  const userId = user?.id;
  const storageKey = getPomodoroStorageKey(userId);

  const initial = useMemo(() => loadStateForKey(storageKey, todayISO), [storageKey, todayISO]);
  const [loadedKey, setLoadedKey] = useState<string>(storageKey);
  const [prefs, setPrefs] = useState<PomodoroPrefs>(initial.prefs);
  const [mode, setMode] = useState<PomodoroMode>(initial.runtime.mode);
  const [isRunning, setIsRunning] = useState<boolean>(initial.runtime.isRunning);
  const [secondsLeft, setSecondsLeft] = useState<number>(initial.runtime.secondsLeft);
  const [showSettings, setShowSettings] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus>(() =>
    getBrowserNotificationPermission()
  );

  // Study session history state (backed by existing Supabase study_sessions table)
  const [cloudSessions, setCloudSessions] = useState<StudySessionRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilterMode>('all');
  const [filterDate, setFilterDate] = useState<string>(todayISO);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const endTimeRef = useRef<number | null>(initial.runtime.endTime);
  const activePhaseIdRef = useRef<string | null>(initial.runtime.activePhaseId);
  const phaseDurationMinutesRef = useRef<number | null>(initial.runtime.phaseDurationMinutes);
  const completedPhaseIdsRef = useRef<Set<string>>(new Set(initial.prefs.loggedPhaseIds));
  const isCompletingRef = useRef<boolean>(false);
  const activeUserIdRef = useRef<string | undefined>(userId);
  const historyReqVersionRef = useRef<number>(0);
  const originalTitleRef = useRef<string>(typeof document !== 'undefined' ? document.title : '');

  useEffect(() => {
    activeUserIdRef.current = userId;
  }, [userId]);

  // Keep browser notification permission indicator in sync when user returns from browser settings
  useEffect(() => {
    const syncPermission = () => {
      setNotificationStatus(getBrowserNotificationPermission());
    };
    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  // Update document title while running so users can monitor remaining time from other tabs
  const formattedClock = formatClock(secondsLeft);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!originalTitleRef.current) {
      originalTitleRef.current = document.title;
    }
    if (isRunning) {
      document.title = `${formattedClock} · ${MODE_META[mode].label} | MY 2027`;
    } else {
      document.title = originalTitleRef.current;
    }
  }, [isRunning, formattedClock, mode]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined' && originalTitleRef.current) {
        document.title = originalTitleRef.current;
      }
    };
  }, []);

  // Switch timer state strictly when the authenticated user changes (no cross-account sharing)
  useEffect(() => {
    if (loadedKey === storageKey) return;
    const loaded = loadStateForKey(storageKey, todayISO);
    setPrefs(loaded.prefs);
    setMode(loaded.runtime.mode);
    setIsRunning(loaded.runtime.isRunning);
    setSecondsLeft(loaded.runtime.secondsLeft);
    endTimeRef.current = loaded.runtime.endTime;
    activePhaseIdRef.current = loaded.runtime.activePhaseId;
    phaseDurationMinutesRef.current = loaded.runtime.phaseDurationMinutes;
    completedPhaseIdsRef.current = new Set(loaded.prefs.loggedPhaseIds);
    isCompletingRef.current = false;
    setCloudSessions([]);
    setHistoryError(null);
    setHistoryFilter('all');
    setNotice(null);
    setErrorNotice(null);
    setShowSettings(false);
    setLoadedKey(storageKey);
  }, [storageKey, loadedKey, todayISO]);

  // Load study_sessions history from Supabase for the authenticated user
  const loadSessionHistory = useCallback(async () => {
    if (!userId) {
      historyReqVersionRef.current += 1;
      setCloudSessions([]);
      setHistoryLoading(false);
      setHistoryError(null);
      return;
    }
    const reqVersion = ++historyReqVersionRef.current;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const rows = await fetchStudySessionHistory(userId, 300);
      if (reqVersion !== historyReqVersionRef.current || activeUserIdRef.current !== userId) return;
      setCloudSessions(rows);
    } catch (err) {
      if (reqVersion !== historyReqVersionRef.current || activeUserIdRef.current !== userId) return;
      setHistoryError(err instanceof Error ? err.message : 'Unable to load study session history.');
    } finally {
      if (reqVersion === historyReqVersionRef.current) {
        setHistoryLoading(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    if (loadedKey !== storageKey) return;
    if (!userId) {
      setCloudSessions([]);
      setHistoryLoading(false);
      setHistoryError(null);
      return;
    }
    if (cloudStatus === 'loading') return;
    void loadSessionHistory();
  }, [userId, loadedKey, storageKey, cloudStatus, loadSessionHistory]);

  const persistCurrent = useCallback(
    (nextPrefs: PomodoroPrefs, runtimePatch?: Partial<PomodoroRuntime>) => {
      if (loadedKey !== storageKey) return;
      const runtime: PomodoroRuntime = {
        mode: runtimePatch?.mode ?? mode,
        isRunning: runtimePatch?.isRunning ?? isRunning,
        secondsLeft: runtimePatch?.secondsLeft ?? secondsLeft,
        endTime:
          runtimePatch && 'endTime' in runtimePatch
            ? (runtimePatch.endTime ?? null)
            : endTimeRef.current,
        activePhaseId:
          runtimePatch && 'activePhaseId' in runtimePatch
            ? (runtimePatch.activePhaseId ?? null)
            : activePhaseIdRef.current,
        phaseDurationMinutes:
          runtimePatch && 'phaseDurationMinutes' in runtimePatch
            ? (runtimePatch.phaseDurationMinutes ?? null)
            : phaseDurationMinutesRef.current,
      };
      saveStateForKey(storageKey, { prefs: nextPrefs, runtime });
    },
    [loadedKey, storageKey, mode, isRunning, secondsLeft]
  );

  // Persist preference changes cleanly under the active user key
  useEffect(() => {
    if (loadedKey !== storageKey) return;
    persistCurrent(prefs);
  }, [prefs, mode, isRunning, loadedKey, storageKey, persistCurrent]);

  // If the linked subject was deleted, clear the selection cleanly
  const activeSubjectId = useMemo(() => {
    if (!prefs.autoLogSubjectId) return '';
    return state.studySubjects.some((s) => s.id === prefs.autoLogSubjectId)
      ? prefs.autoLogSubjectId
      : '';
  }, [prefs.autoLogSubjectId, state.studySubjects]);

  const subjectNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of state.studySubjects) {
      map.set(s.id, s.subject);
    }
    return map;
  }, [state.studySubjects]);

  const totalSeconds = getDurationSeconds(mode, prefs);
  const progressRatio =
    totalSeconds > 0 ? Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds)) : 0;

  const notifyIfAllowed = useCallback(
    (currentPrefs: PomodoroPrefs, title: string, body: string, tag: string) => {
      if (!currentPrefs.notificationsEnabled) return;
      if (getBrowserNotificationPermission() !== 'granted') return;
      sendBrowserNotification(title, body, tag);
    },
    []
  );

  const persistCompletedFocusToCloud = useCallback(
    async (entry: LocalCompletedFocus, targetUserId: string, expectedStorageKey: string) => {
      if (!entry.subjectId) return;
      try {
        const record = await recordPomodoroFocusSession(targetUserId, {
          phaseId: entry.phaseId,
          subjectId: entry.subjectId,
          subjectName: entry.subjectName,
          sessionDate: entry.sessionDate,
          durationMinutes: entry.durationMinutes,
        });
        if (activeUserIdRef.current !== targetUserId) return;
        setCloudSessions((prev) => {
          const map = new Map(prev.map((item) => [item.id, item]));
          map.set(record.id, record);
          return Array.from(map.values()).sort(
            (a, b) =>
              b.sessionDate.localeCompare(a.sessionDate) || b.createdAt.localeCompare(a.createdAt)
          );
        });
        // Remove the pending local copy once confirmed in Supabase
        setPrefs((prev) => {
          const filtered = prev.localSessions.filter((item) => item.id !== entry.id);
          if (filtered.length === prev.localSessions.length) return prev;
          const next = { ...prev, localSessions: filtered };
          saveStateForKey(expectedStorageKey, {
            prefs: next,
            runtime: {
              mode,
              isRunning,
              secondsLeft,
              endTime: endTimeRef.current,
              activePhaseId: activePhaseIdRef.current,
              phaseDurationMinutes: phaseDurationMinutesRef.current,
            },
          });
          return next;
        });
      } catch (err) {
        if (activeUserIdRef.current !== targetUserId) return;
        setErrorNotice(
          err instanceof Error
            ? `Session saved locally, but cloud sync failed: ${err.message}`
            : 'Session saved locally, but cloud sync failed. Use Retry in Session History.'
        );
      }
    },
    [isRunning, mode, secondsLeft]
  );

  const completePhase = useCallback(
    (finishedMode: PomodoroMode, currentPrefs: PomodoroPrefs) => {
      if (isCompletingRef.current) return;
      isCompletingRef.current = true;

      const phaseId = activePhaseIdRef.current;
      const recordedEndTime = endTimeRef.current;
      const elapsedPastEndMs = recordedEndTime !== null ? Date.now() - recordedEndTime : 0;
      const shouldAllowAutoStart = elapsedPastEndMs <= SLEEP_AUTOSTART_GRACE_MS;
      const durationMinutes =
        phaseDurationMinutesRef.current ?? getDurationMinutes(finishedMode, currentPrefs);

      setIsRunning(false);
      endTimeRef.current = null;
      activePhaseIdRef.current = null;
      phaseDurationMinutesRef.current = null;
      setErrorNotice(null);

      try {
        if (finishedMode === 'focus') {
          const safeInterval = Math.max(2, currentPrefs.longBreakInterval || 4);
          // Idempotent guard: prevent duplicate session counts or duplicate study_sessions rows
          const alreadyLogged = Boolean(
            phaseId &&
              (completedPhaseIdsRef.current.has(phaseId) ||
                currentPrefs.loggedPhaseIds.includes(phaseId))
          );

          if (alreadyLogged) {
            const nextMode: PomodoroMode =
              currentPrefs.sessionsToday > 0 && currentPrefs.sessionsToday % safeInterval === 0
                ? 'long'
                : 'short';
            const nextSec = getDurationSeconds(nextMode, currentPrefs);
            setMode(nextMode);
            setSecondsLeft(nextSec);
            saveStateForKey(storageKey, {
              prefs: currentPrefs,
              runtime: {
                mode: nextMode,
                isRunning: false,
                secondsLeft: nextSec,
                endTime: null,
                activePhaseId: null,
                phaseDurationMinutes: null,
              },
            });
            return;
          }

          if (currentPrefs.soundEnabled) {
            playGentleChime();
          }

          const recordedPhaseId = phaseId ?? makePhaseId();
          completedPhaseIdsRef.current.add(recordedPhaseId);
          const updatedPhaseIds = [...currentPrefs.loggedPhaseIds, recordedPhaseId].slice(
            -MAX_LOGGED_PHASE_IDS
          );

          const isSameDay = currentPrefs.lastSessionDate === todayISO;
          const nextToday = (isSameDay ? currentPrefs.sessionsToday : 0) + 1;
          const nextTotal = currentPrefs.totalSessions + 1;
          const nextMode: PomodoroMode = nextToday % safeInterval === 0 ? 'long' : 'short';
          const nextSec = getDurationSeconds(nextMode, currentPrefs);
          const matched = state.studySubjects.find((s) => s.id === activeSubjectId);
          const shouldAutoStart = Boolean(currentPrefs.autoStartBreak && shouldAllowAutoStart);
          const nextPhaseId = shouldAutoStart ? makePhaseId() : null;
          const nextEndTime = shouldAutoStart ? Date.now() + nextSec * 1000 : null;
          const nextPhaseDuration = shouldAutoStart ? getDurationMinutes(nextMode, currentPrefs) : null;

          const localEntry: LocalCompletedFocus = {
            id: `pomo_${recordedPhaseId}`,
            phaseId: recordedPhaseId,
            subjectId: matched?.id ?? null,
            subjectName: matched?.subject ?? 'Unassigned focus',
            sessionDate: todayISO,
            durationMinutes: Math.max(1, Math.round(durationMinutes)),
            createdAt: new Date().toISOString(),
            syncPending: Boolean(userId && matched),
          };

          const nextPrefs: PomodoroPrefs = {
            ...currentPrefs,
            sessionsToday: nextToday,
            totalSessions: nextTotal,
            lastSessionDate: todayISO,
            loggedPhaseIds: updatedPhaseIds,
            localSessions: [
              localEntry,
              ...currentPrefs.localSessions.filter((item) => item.id !== localEntry.id),
            ].slice(0, MAX_LOCAL_SESSIONS),
          };

          // Persist synchronously BEFORE calling async Supabase writes so refresh cannot double-log
          if (shouldAutoStart) {
            activePhaseIdRef.current = nextPhaseId;
            endTimeRef.current = nextEndTime;
            phaseDurationMinutesRef.current = nextPhaseDuration;
          }

          saveStateForKey(storageKey, {
            prefs: nextPrefs,
            runtime: {
              mode: nextMode,
              isRunning: shouldAutoStart,
              secondsLeft: nextSec,
              endTime: nextEndTime,
              activePhaseId: nextPhaseId,
              phaseDurationMinutes: nextPhaseDuration,
            },
          });

          setPrefs(nextPrefs);
          setMode(nextMode);
          setSecondsLeft(nextSec);
          if (shouldAutoStart) {
            setIsRunning(true);
          }

          const breakLabel = nextMode === 'long' ? 'long break' : 'short break';
          const notifBody = matched
            ? `Completed ${localEntry.durationMinutes} min on ${matched.subject}. Time for a ${breakLabel}.`
            : `Completed ${localEntry.durationMinutes} min of focus. Time for a ${breakLabel}.`;
          notifyIfAllowed(
            nextPrefs,
            'Focus session complete',
            notifBody,
            `my-2027-pomo-focus-${recordedPhaseId}`
          );

          if (matched) {
            const hoursDelta = Math.round((localEntry.durationMinutes / 60) * 10) / 10;
            if (hoursDelta > 0) {
              markPomodoroStudyHourDelta(matched.id, hoursDelta);
              updateStudyHours(matched.id, hoursDelta);
            }
            if (userId) {
              void persistCompletedFocusToCloud(localEntry, userId, storageKey);
              setNotice(
                `Focus complete — logged ${localEntry.durationMinutes} min to ${matched.subject}. Time for a ${breakLabel}.`
              );
            } else {
              setNotice(
                `Focus complete — saved ${localEntry.durationMinutes} min locally for ${matched.subject}. Sign in to sync to Supabase.`
              );
            }
          } else {
            setNotice(
              `Focus complete (${localEntry.durationMinutes} min). Select a subject to sync future sessions to Study History.`
            );
          }
        } else {
          // Break finished (Short or Long). Never log breaks as study hours or study_sessions!
          if (currentPrefs.soundEnabled) {
            playGentleChime();
          }

          const breakTitle =
            finishedMode === 'long' ? 'Long break finished' : 'Short break finished';
          const nextSec = getDurationSeconds('focus', currentPrefs);
          const shouldAutoStart = Boolean(currentPrefs.autoStartFocus && shouldAllowAutoStart);
          const nextPhaseId = shouldAutoStart ? makePhaseId() : null;
          const nextEndTime = shouldAutoStart ? Date.now() + nextSec * 1000 : null;
          const nextPhaseDuration = shouldAutoStart ? currentPrefs.focusMinutes : null;

          if (shouldAutoStart) {
            activePhaseIdRef.current = nextPhaseId;
            endTimeRef.current = nextEndTime;
            phaseDurationMinutesRef.current = nextPhaseDuration;
          }

          saveStateForKey(storageKey, {
            prefs: currentPrefs,
            runtime: {
              mode: 'focus',
              isRunning: shouldAutoStart,
              secondsLeft: nextSec,
              endTime: nextEndTime,
              activePhaseId: nextPhaseId,
              phaseDurationMinutes: nextPhaseDuration,
            },
          });

          notifyIfAllowed(
            currentPrefs,
            breakTitle,
            shouldAutoStart
              ? 'Your next focus session has started.'
              : 'Ready when you are for your next focus session.',
            `my-2027-pomo-break-${phaseId ?? Date.now()}`
          );

          setNotice(
            shouldAutoStart
              ? `${breakTitle} — next focus session started.`
              : `${breakTitle}. Ready when you are for the next focus block.`
          );
          setMode('focus');
          setSecondsLeft(nextSec);
          if (shouldAutoStart) {
            setIsRunning(true);
          }
        }
      } finally {
        isCompletingRef.current = false;
      }
    },
    [
      activeSubjectId,
      notifyIfAllowed,
      persistCompletedFocusToCloud,
      state.studySubjects,
      storageKey,
      todayISO,
      updateStudyHours,
      userId,
    ]
  );

  // Accurate endTime-driven ticker with visibilitychange, focus, and timeout recovery
  useEffect(() => {
    if (!isRunning || loadedKey !== storageKey) return;
    if (cloudStatus === 'loading') return;

    if (endTimeRef.current === null) {
      endTimeRef.current = Date.now() + secondsLeft * 1000;
      persistCurrent(prefs, { isRunning: true, endTime: endTimeRef.current });
    }

    const checkTick = () => {
      if (endTimeRef.current === null) return false;
      const remaining = Math.max(0, (endTimeRef.current - Date.now()) / 1000);
      setSecondsLeft(remaining);
      if (remaining <= 0.15) {
        completePhase(mode, prefs);
        return true;
      }
      return false;
    };

    if (checkTick()) return;

    const intervalId = window.setInterval(() => {
      if (checkTick()) {
        window.clearInterval(intervalId);
      }
    }, 250);

    const remainingMs = Math.max(0, (endTimeRef.current ?? Date.now()) - Date.now());
    const timeoutId = window.setTimeout(() => {
      checkTick();
    }, remainingMs + 50);

    const handleWakeOrTabChange = () => {
      checkTick();
    };

    document.addEventListener('visibilitychange', handleWakeOrTabChange);
    window.addEventListener('focus', handleWakeOrTabChange);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', handleWakeOrTabChange);
      window.removeEventListener('focus', handleWakeOrTabChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, mode, prefs, loadedKey, storageKey, cloudStatus, completePhase]);

  const handleToggleRun = () => {
    setNotice(null);
    setErrorNotice(null);
    if (isRunning) {
      const remaining =
        endTimeRef.current !== null
          ? Math.max(0, (endTimeRef.current - Date.now()) / 1000)
          : secondsLeft;
      endTimeRef.current = null;
      setSecondsLeft(remaining);
      setIsRunning(false);
      persistCurrent(prefs, {
        isRunning: false,
        secondsLeft: remaining,
        endTime: null,
      });
    } else {
      const fullSec = getDurationSeconds(mode, prefs);
      const startSeconds = secondsLeft <= 0 ? fullSec : secondsLeft;
      const nextEndTime = Date.now() + startSeconds * 1000;
      if (!activePhaseIdRef.current || secondsLeft <= 0 || secondsLeft >= fullSec - 0.5) {
        activePhaseIdRef.current = makePhaseId();
        phaseDurationMinutesRef.current = getDurationMinutes(mode, prefs);
      }
      endTimeRef.current = nextEndTime;
      setSecondsLeft(startSeconds);
      setIsRunning(true);
      persistCurrent(prefs, {
        isRunning: true,
        secondsLeft: startSeconds,
        endTime: nextEndTime,
        activePhaseId: activePhaseIdRef.current,
        phaseDurationMinutes: phaseDurationMinutesRef.current,
      });
    }
  };

  const handleSwitchMode = (nextMode: PomodoroMode) => {
    const nextSec = getDurationSeconds(nextMode, prefs);
    setIsRunning(false);
    endTimeRef.current = null;
    activePhaseIdRef.current = null;
    phaseDurationMinutesRef.current = null;
    setNotice(null);
    setErrorNotice(null);
    setMode(nextMode);
    setSecondsLeft(nextSec);
    persistCurrent(prefs, {
      mode: nextMode,
      isRunning: false,
      secondsLeft: nextSec,
      endTime: null,
      activePhaseId: null,
      phaseDurationMinutes: null,
    });
  };

  const handleReset = () => {
    const nextSec = getDurationSeconds(mode, prefs);
    setIsRunning(false);
    endTimeRef.current = null;
    activePhaseIdRef.current = null;
    phaseDurationMinutesRef.current = null;
    setNotice(null);
    setErrorNotice(null);
    setSecondsLeft(nextSec);
    persistCurrent(prefs, {
      isRunning: false,
      secondsLeft: nextSec,
      endTime: null,
      activePhaseId: null,
      phaseDurationMinutes: null,
    });
  };

  const handleSkip = () => {
    // Skipping never logs an incomplete session as completed
    setIsRunning(false);
    endTimeRef.current = null;
    activePhaseIdRef.current = null;
    phaseDurationMinutesRef.current = null;
    setNotice(null);
    setErrorNotice(null);
    const safeInterval = Math.max(2, prefs.longBreakInterval || 4);
    const nextMode: PomodoroMode =
      mode === 'focus' ? ((prefs.sessionsToday + 1) % safeInterval === 0 ? 'long' : 'short') : 'focus';
    const nextSec = getDurationSeconds(nextMode, prefs);
    setMode(nextMode);
    setSecondsLeft(nextSec);
    persistCurrent(prefs, {
      mode: nextMode,
      isRunning: false,
      secondsLeft: nextSec,
      endTime: null,
      activePhaseId: null,
      phaseDurationMinutes: null,
    });
  };

  const handleNotificationAction = async () => {
    const current = getBrowserNotificationPermission();
    setNotificationStatus(current);
    if (current === 'unsupported' || current === 'denied') return;

    if (current === 'granted') {
      setPrefs((p) => ({ ...p, notificationsEnabled: !p.notificationsEnabled }));
      return;
    }

    // Request permission ONLY when user explicitly clicks Enable Notifications
    try {
      const result = await Notification.requestPermission();
      const normalized: NotificationStatus =
        result === 'granted' || result === 'denied' ? result : 'default';
      setNotificationStatus(normalized);
      if (normalized === 'granted') {
        setPrefs((p) => ({ ...p, notificationsEnabled: true }));
        setNotice('Browser notifications enabled for focus sessions and breaks.');
      }
    } catch {
      setNotificationStatus(getBrowserNotificationPermission());
    }
  };

  const handleRetrySync = async (entry: LocalCompletedFocus) => {
    if (!userId || !entry.subjectId) return;
    setRetryingId(entry.id);
    setErrorNotice(null);
    try {
      await persistCompletedFocusToCloud(entry, userId, storageKey);
    } finally {
      setRetryingId(null);
    }
  };

  const updateDuration = (
    key: 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes' | 'longBreakInterval',
    raw: number
  ) => {
    const bounds =
      key === 'focusMinutes'
        ? [1, 120]
        : key === 'shortBreakMinutes'
          ? [1, 30]
          : key === 'longBreakMinutes'
            ? [5, 60]
            : [2, 12];
    const safe = Number.isFinite(raw)
      ? Math.min(bounds[1], Math.max(bounds[0], Math.round(raw)))
      : bounds[0];
    const nextPrefs = { ...prefs, [key]: safe };
    setPrefs(nextPrefs);
    if (
      !isRunning &&
      ((key === 'focusMinutes' && mode === 'focus') ||
        (key === 'shortBreakMinutes' && mode === 'short') ||
        (key === 'longBreakMinutes' && mode === 'long'))
    ) {
      setSecondsLeft(safe * 60);
      persistCurrent(nextPrefs, { secondsLeft: safe * 60 });
    } else {
      persistCurrent(nextPrefs);
    }
  };

  // Combine Supabase study_sessions (source of truth) with deduplicated local unlinked/pending focus sessions
  const allDisplaySessions = useMemo<DisplaySessionItem[]>(() => {
    const cloudIds = new Set(cloudSessions.map((r) => r.id));
    const combined: DisplaySessionItem[] = cloudSessions.map((r) => ({
      id: r.id,
      subjectName: subjectNameMap.get(r.subjectId) ?? 'Archived Subject',
      sessionDate: r.sessionDate,
      durationMinutes: r.durationMinutes,
      sessionType: r.sessionType,
      createdAt: r.createdAt,
      source: 'cloud',
      syncPending: false,
    }));

    for (const local of prefs.localSessions) {
      if (cloudIds.has(local.id)) continue;
      combined.push({
        id: local.id,
        subjectName: local.subjectId
          ? (subjectNameMap.get(local.subjectId) ?? local.subjectName)
          : local.subjectName,
        sessionDate: local.sessionDate,
        durationMinutes: local.durationMinutes,
        sessionType: 'Focus',
        createdAt: local.createdAt,
        source: 'local',
        syncPending: Boolean(local.syncPending && local.subjectId && userId),
        raw: local,
      });
    }

    return combined.sort(
      (a, b) =>
        b.sessionDate.localeCompare(a.sessionDate) || b.createdAt.localeCompare(a.createdAt)
    );
  }, [cloudSessions, prefs.localSessions, subjectNameMap, userId]);

  const weekRange = useMemo(() => getCurrentWeekRange(todayISO), [todayISO]);

  // Statistics derived strictly from actual completed sessions (never timer starts, never breaks)
  const stats = useMemo(() => {
    let todayMinutes = 0;
    let todayFocusCount = 0;
    let weekMinutes = 0;
    let weekFocusCount = 0;
    let totalFocusCount = 0;
    let totalFocusMinutes = 0;

    for (const item of allDisplaySessions) {
      if (item.sessionDate === todayISO) {
        todayMinutes += item.durationMinutes;
        if (item.sessionType === 'Focus') todayFocusCount += 1;
      }
      if (item.sessionDate >= weekRange.start && item.sessionDate <= weekRange.end) {
        weekMinutes += item.durationMinutes;
        if (item.sessionType === 'Focus') weekFocusCount += 1;
      }
      if (item.sessionType === 'Focus') {
        totalFocusCount += 1;
        totalFocusMinutes += item.durationMinutes;
      }
    }

    const averageFocusMinutes =
      totalFocusCount > 0 ? Math.round(totalFocusMinutes / totalFocusCount) : 0;
    const safeInterval = Math.max(2, prefs.longBreakInterval || 4);
    const completedTodayForCycle = Math.max(todayFocusCount, prefs.sessionsToday);
    const cyclePosition =
      completedTodayForCycle === 0
        ? 0
        : ((completedTodayForCycle - 1) % safeInterval) + 1;

    return {
      todayMinutes,
      todayFocusCount,
      weekMinutes,
      weekHours: Math.round((weekMinutes / 60) * 10) / 10,
      weekFocusCount,
      totalFocusCount,
      averageFocusMinutes,
      cyclePosition,
      cycleLength: safeInterval,
      completedTodayDisplay: todayFocusCount,
    };
  }, [allDisplaySessions, prefs.longBreakInterval, prefs.sessionsToday, todayISO, weekRange]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'today') {
      return allDisplaySessions.filter((item) => item.sessionDate === todayISO);
    }
    if (historyFilter === 'week') {
      return allDisplaySessions.filter(
        (item) => item.sessionDate >= weekRange.start && item.sessionDate <= weekRange.end
      );
    }
    if (historyFilter === 'date' && isValidISODate(filterDate)) {
      return allDisplaySessions.filter((item) => item.sessionDate === filterDate);
    }
    return allDisplaySessions;
  }, [allDisplaySessions, historyFilter, filterDate, todayISO, weekRange]);

  const meta = MODE_META[mode];
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progressRatio);
  const notificationsActive = notificationStatus === 'granted' && prefs.notificationsEnabled;

  return (
    <div className="space-y-4">
      <Card className={`border-t-2 ${meta.accentBorder}`}>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Timer Ring + Controls */}
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
            <div
              className={`relative flex h-[144px] w-[144px] shrink-0 items-center justify-center rounded-full transition-colors ${meta.ringTint}`}
            >
              <svg className="h-full w-full -rotate-90" viewBox="0 0 144 144" aria-hidden="true">
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  className="text-[#EFECE4] dark:text-[#262939]"
                />
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke={meta.stroke}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-linear"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-[28px] font-semibold tracking-tight text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                  {formatClock(secondsLeft)}
                </span>
                <span className={`mt-0.5 text-[11px] font-medium ${meta.softText}`}>
                  {meta.label}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center gap-3 sm:items-start">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <Timer className="h-4 w-4 text-[#735BC4] dark:text-[#B9A7F8]" />
                <h2 className="text-[16px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                  Pomodoro Focus Timer
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${meta.softBg} ${meta.softText}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dotBg}`} />
                  {meta.shortLabel}
                </span>
              </div>

              <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl bg-[#F2F0EA] p-1 dark:bg-[#242736]">
                {(['focus', 'short', 'long'] as PomodoroMode[]).map((m) => {
                  const active = mode === m;
                  const itemMeta = MODE_META[m];
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleSwitchMode(m)}
                      className={`rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? `bg-white shadow-xs dark:bg-[#1C1E2A] ${itemMeta.softText}`
                          : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]'
                      }`}
                    >
                      {itemMeta.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <button
                  type="button"
                  onClick={handleToggleRun}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium text-white transition-colors whitespace-nowrap ${meta.buttonBg} ${meta.buttonHover}`}
                >
                  {isRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isRunning
                    ? 'Pause'
                    : secondsLeft < totalSeconds && secondsLeft > 0
                      ? 'Resume'
                      : 'Start'}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Reset timer"
                  title="Reset timer"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleSkip}
                  aria-label="Skip to next phase"
                  title="Skip to next phase (not logged)"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, soundEnabled: !p.soundEnabled }))}
                  aria-label={prefs.soundEnabled ? 'Mute completion chime' : 'Enable completion chime'}
                  title={prefs.soundEnabled ? 'Sound enabled' : 'Sound muted'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                >
                  {prefs.soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings((s) => !s)}
                  aria-label="Customize timer settings"
                  title="Customize timer settings"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                    showSettings
                      ? 'border-[#735BC4] bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                      : 'border-[#E6E2D8] text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
                  }`}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Notification status + explicit Enable control */}
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                {notificationStatus === 'default' && (
                  <button
                    type="button"
                    onClick={handleNotificationAction}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1 text-[11.5px] font-medium text-[#5B556B] transition-colors hover:border-[#735BC4] hover:text-[#4C3696] dark:border-[#2C2F40] dark:bg-[#181A24] dark:text-[#B8B3C8] dark:hover:text-[#DCD3FC]"
                  >
                    <Bell className="h-3 w-3" />
                    Enable Notifications
                  </button>
                )}

                {notificationStatus === 'granted' && (
                  <button
                    type="button"
                    onClick={handleNotificationAction}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      notificationsActive
                        ? 'border-[#C7E6D8] bg-[#E3F4EC] text-[#1F6A4E] dark:border-[#2C4A3E] dark:bg-[#1E332C] dark:text-[#9CE0C5]'
                        : 'border-[#E6E2D8] bg-[#FAF9F6] text-[#7B758A] dark:border-[#2C2F40] dark:bg-[#181A24] dark:text-[#8E89A3]'
                    }`}
                    title={
                      notificationsActive
                        ? 'Click to pause browser notifications'
                        : 'Click to resume browser notifications'
                    }
                  >
                    {notificationsActive ? (
                      <BellRing className="h-3 w-3" />
                    ) : (
                      <BellOff className="h-3 w-3" />
                    )}
                    Notifications: {notificationsActive ? 'On' : 'Paused'}
                  </button>
                )}

                {notificationStatus === 'denied' && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F2CFD7] bg-[#FCEEF1] px-2.5 py-1 text-[11.5px] font-medium text-[#9E324D] dark:border-[#4F2D37] dark:bg-[#331F26] dark:text-[#F4AEBF]">
                    <BellOff className="h-3 w-3" />
                    Notifications: Blocked
                  </span>
                )}

                {notificationStatus === 'unsupported' && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1 text-[11.5px] text-[#7B758A] dark:border-[#2C2F40] dark:bg-[#181A24] dark:text-[#8E89A3]">
                    <BellOff className="h-3 w-3" />
                    Notifications unsupported
                  </span>
                )}

                {/* Cycle dots */}
                <div
                  className="inline-flex items-center gap-1.5 pl-1"
                  aria-label={`Cycle ${stats.cyclePosition} of ${stats.cycleLength}`}
                >
                  <span className="text-[11px] text-[#7B758A] dark:text-[#8E89A3]">Cycle</span>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.min(stats.cycleLength, 8) }).map((_, idx) => {
                      const filled = idx < stats.cyclePosition;
                      return (
                        <span
                          key={idx}
                          className={`h-2 w-2 rounded-full transition-colors ${
                            filled
                              ? 'bg-[#735BC4] dark:bg-[#B9A7F8]'
                              : 'bg-[#E6E2D8] dark:bg-[#2C2F40]'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="font-mono text-[11px] text-[#5B556B] tabular-nums dark:text-[#B8B3C8]">
                    {stats.cyclePosition}/{stats.cycleLength}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Subject Auto-Log & Compact Today Counter */}
          <div className="flex flex-col gap-3 border-t border-[#EFECE4] pt-4 lg:min-w-[270px] lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6 dark:border-[#262939]">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                  Focus sessions today
                </p>
                <p className="font-mono text-[20px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                  {stats.completedTodayDisplay}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                  Focus time today
                </p>
                <p className="font-mono text-[20px] font-semibold text-[#735BC4] tabular-nums dark:text-[#C5B6FA]">
                  {formatDurationCompact(stats.todayMinutes)}
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="pomodoro-subject"
                className="mb-1 block text-[11.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]"
              >
                Auto-log completed focus to
              </label>
              <select
                id="pomodoro-subject"
                value={activeSubjectId}
                onChange={(e) => setPrefs((p) => ({ ...p, autoLogSubjectId: e.target.value }))}
                className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              >
                <option value="">Do not auto-log (local only)</option>
                {state.studySubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subject}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Denied notification guidance (never repeatedly prompts) */}
        {notificationStatus === 'denied' && (
          <div className="mt-4 rounded-xl border border-[#F2CFD7] bg-[#FCEEF1] px-3.5 py-2.5 text-[12.5px] text-[#8E2B44] dark:border-[#4F2D37] dark:bg-[#331F26] dark:text-[#F4AEBF]">
            Browser notifications are blocked for this site. To enable them, click the lock or site
            settings icon in your browser&apos;s address bar, set <strong>Notifications</strong> to{' '}
            <strong>Allow</strong>, and refresh this page.
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#C7E6D8] bg-[#E3F4EC] px-3.5 py-2.5 text-[13px] text-[#1F6A4E] dark:border-[#2C4A3E] dark:bg-[#1E332C] dark:text-[#9CE0C5]"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {notice}
            </span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-[12px] font-medium underline-offset-2 hover:underline whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorNotice && (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#F2CFD7] bg-[#FCEEF1] px-3.5 py-2.5 text-[13px] text-[#9E324D] dark:border-[#4F2D37] dark:bg-[#331F26] dark:text-[#F4AEBF]"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorNotice}
            </span>
            <button
              type="button"
              onClick={() => setErrorNotice(null)}
              className="text-[12px] font-medium underline-offset-2 hover:underline whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {showSettings && (
          <div className="mt-4 space-y-4 border-t border-[#EFECE4] pt-4 dark:border-[#262939]">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                  Focus (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={prefs.focusMinutes}
                  onChange={(e) => updateDuration('focusMinutes', Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-1.5 font-mono text-[13px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                  Short break (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={prefs.shortBreakMinutes}
                  onChange={(e) => updateDuration('shortBreakMinutes', Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-1.5 font-mono text-[13px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                  Long break (min)
                </label>
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={prefs.longBreakMinutes}
                  onChange={(e) => updateDuration('longBreakMinutes', Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-1.5 font-mono text-[13px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                  Long break every
                </label>
                <input
                  type="number"
                  min={2}
                  max={12}
                  value={prefs.longBreakInterval}
                  onChange={(e) => updateDuration('longBreakInterval', Number(e.target.value))}
                  className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-1.5 font-mono text-[13px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[12.5px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#181A24] dark:text-[#F2F0F7]">
                <span>Auto-start breaks</span>
                <input
                  type="checkbox"
                  checked={prefs.autoStartBreak}
                  onChange={(e) => setPrefs((p) => ({ ...p, autoStartBreak: e.target.checked }))}
                  className="h-4 w-4 rounded accent-[#735BC4]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[12.5px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#181A24] dark:text-[#F2F0F7]">
                <span>Auto-start focus</span>
                <input
                  type="checkbox"
                  checked={prefs.autoStartFocus}
                  onChange={(e) => setPrefs((p) => ({ ...p, autoStartFocus: e.target.checked }))}
                  className="h-4 w-4 rounded accent-[#735BC4]"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[12.5px] text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#181A24] dark:text-[#F2F0F7]">
                <span>Completion sound</span>
                <input
                  type="checkbox"
                  checked={prefs.soundEnabled}
                  onChange={(e) => setPrefs((p) => ({ ...p, soundEnabled: e.target.checked }))}
                  className="h-4 w-4 rounded accent-[#735BC4]"
                />
              </label>
            </div>
          </div>
        )}
      </Card>

      {/* Study Statistics (completed sessions only — never timer starts or breaks) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="planner-card p-3.5 sm:p-4">
          <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">Today&apos;s focus</p>
          <p className="mt-1 font-mono text-[19px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {stats.todayMinutes} min
          </p>
        </div>
        <div className="planner-card p-3.5 sm:p-4">
          <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">This week</p>
          <p className="mt-1 font-mono text-[19px] font-semibold text-[#2F8D6A] tabular-nums dark:text-[#8FE0BE]">
            {stats.weekHours.toFixed(1)}h
          </p>
        </div>
        <div className="planner-card p-3.5 sm:p-4">
          <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">Completed focus</p>
          <p className="mt-1 font-mono text-[19px] font-semibold text-[#735BC4] tabular-nums dark:text-[#C5B6FA]">
            {stats.totalFocusCount}
          </p>
        </div>
        <div className="planner-card p-3.5 sm:p-4">
          <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">Pomodoro cycle</p>
          <p className="mt-1 font-mono text-[19px] font-semibold text-[#3F7FB8] tabular-nums dark:text-[#A9D1F2]">
            {stats.cyclePosition} / {stats.cycleLength}
          </p>
        </div>
        <div className="planner-card col-span-2 p-3.5 sm:col-span-1 sm:p-4">
          <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">Avg duration</p>
          <p className="mt-1 font-mono text-[19px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
            {stats.averageFocusMinutes > 0 ? `${stats.averageFocusMinutes} min` : '—'}
          </p>
        </div>
      </div>

      {/* Study Session History Card (existing Supabase study_sessions table) */}
      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#735BC4] dark:text-[#B9A7F8]" />
            <div>
              <h3 className="text-[15px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                Study Session History
              </h3>
              <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                {stats.todayFocusCount} today ({stats.todayMinutes} min) · {stats.weekHours.toFixed(1)}h this week ({formatReadableDate(weekRange.start, false)} – {formatReadableDate(weekRange.end, false)})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadSessionHistory()}
            disabled={!userId || historyLoading}
            className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 self-start rounded-xl border border-[#E6E2D8] px-3 text-[12px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] disabled:opacity-50 sm:self-auto dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Filter bar */}
        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-fit flex-wrap items-center gap-1 rounded-xl bg-[#F2F0EA] p-1 dark:bg-[#242736]">
            {(
              [
                ['all', 'All'],
                ['today', 'Today'],
                ['week', 'This Week'],
                ['date', 'By Date'],
              ] as Array<[HistoryFilterMode, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHistoryFilter(key)}
                className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  historyFilter === key
                    ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                    : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {historyFilter === 'date' && (
            <div className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-[#7B758A] dark:text-[#8E89A3]" />
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                aria-label="Filter study sessions by date"
                className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-1.5 font-mono text-[12.5px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>
          )}
        </div>

        {historyError && (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#F2CFD7] bg-[#FCEEF1] px-3.5 py-2.5 text-[12.5px] text-[#9E324D] dark:border-[#4F2D37] dark:bg-[#331F26] dark:text-[#F4AEBF]"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {historyError}
            </span>
            <button
              type="button"
              onClick={() => void loadSessionHistory()}
              className="text-[12px] font-medium underline underline-offset-2 whitespace-nowrap"
            >
              Retry
            </button>
          </div>
        )}

        <div className="mt-4">
          {historyLoading && allDisplaySessions.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-[13px] text-[#7B758A] dark:text-[#8E89A3]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading study sessions…
            </div>
          ) : filteredHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-4 py-8 text-center dark:border-[#2C2F40] dark:bg-[#181A24]">
              <Clock className="h-6 w-6 text-[#A39CB5] dark:text-[#66627A]" />
              <p className="mt-2 text-[13.5px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                {historyFilter === 'today'
                  ? 'No completed focus sessions yet today'
                  : historyFilter === 'date'
                    ? `No sessions recorded for ${formatReadableDate(filterDate)}`
                    : historyFilter === 'week'
                      ? 'No completed sessions yet this week'
                      : 'No completed study sessions yet'}
              </p>
              <p className="mt-1 max-w-[380px] text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                {userId
                  ? 'Complete a Pomodoro focus session to record it here. Breaks and skipped sessions are never logged as study time.'
                  : 'Complete a focus session to track it locally, or sign in to sync history with Supabase.'}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop / Tablet table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#EFECE4] text-[11.5px] font-medium text-[#7B758A] dark:border-[#262939] dark:text-[#8E89A3]">
                      <th className="pb-2.5 pr-3">Subject</th>
                      <th className="pb-2.5 pr-3">Date</th>
                      <th className="pb-2.5 pr-3">Duration</th>
                      <th className="pb-2.5 pr-3">Type</th>
                      <th className="pb-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
                    {filteredHistory.slice(0, 30).map((item) => (
                      <tr key={item.id} className="text-[#1E1B2E] dark:text-[#F2F0F7]">
                        <td className="py-2.5 pr-3 font-medium">
                          {item.subjectName}
                          {item.source === 'local' && (
                            <span className="ml-2 rounded-md bg-[#F2F0EA] px-1.5 py-0.5 text-[10.5px] font-normal text-[#7B758A] dark:bg-[#242736] dark:text-[#8E89A3]">
                              Local
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[12px] text-[#5B556B] tabular-nums dark:text-[#B8B3C8]">
                          {item.sessionDate === todayISO
                            ? 'Today'
                            : formatReadableDate(item.sessionDate)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[12.5px] tabular-nums">
                          {item.durationMinutes} min
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              item.sessionType === 'Focus'
                                ? 'bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                                : 'bg-[#E5F1FA] text-[#285B89] dark:bg-[#1E2E3F] dark:text-[#A9D1F2]'
                            }`}
                          >
                            {item.sessionType}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          {item.syncPending && item.raw ? (
                            <button
                              type="button"
                              onClick={() => void handleRetrySync(item.raw!)}
                              disabled={retryingId === item.id}
                              className="inline-flex items-center gap-1 rounded-full bg-[#FCEEF1] px-2 py-0.5 text-[11px] font-medium text-[#9E324D] hover:underline disabled:opacity-60 dark:bg-[#331F26] dark:text-[#F4AEBF]"
                            >
                              {retryingId === item.id ? 'Syncing…' : 'Retry sync'}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F4EC] px-2 py-0.5 text-[11px] font-medium text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]">
                              <CheckCircle2 className="h-3 w-3" />
                              Completed
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile stacked list (zero horizontal overflow) */}
              <div className="space-y-2.5 sm:hidden">
                {filteredHistory.slice(0, 30).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-3 dark:border-[#262939] dark:bg-[#181A24]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {item.subjectName}
                      </p>
                      <span className="font-mono text-[12.5px] font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                        {item.durationMinutes}m
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-[#7B758A] dark:text-[#8E89A3]">
                        {item.sessionDate === todayISO
                          ? 'Today'
                          : formatReadableDate(item.sessionDate)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 font-medium ${
                            item.sessionType === 'Focus'
                              ? 'bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                              : 'bg-[#E5F1FA] text-[#285B89] dark:bg-[#1E2E3F] dark:text-[#A9D1F2]'
                          }`}
                        >
                          {item.sessionType}
                        </span>
                        {item.syncPending && item.raw ? (
                          <button
                            type="button"
                            onClick={() => void handleRetrySync(item.raw!)}
                            disabled={retryingId === item.id}
                            className="rounded-full bg-[#FCEEF1] px-2 py-0.5 font-medium text-[#9E324D] dark:bg-[#331F26] dark:text-[#F4AEBF]"
                          >
                            {retryingId === item.id ? 'Syncing…' : 'Retry'}
                          </button>
                        ) : (
                          <span className="rounded-full bg-[#E3F4EC] px-2 py-0.5 font-medium text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]">
                            Completed
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
