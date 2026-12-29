// Shared browser notification and gentle Web Audio chime helpers.
// Matches the existing Pomodoro notification behavior without altering PomodoroTimer.tsx.

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

/**
 * Safely returns the current browser Notification permission status.
 */
export function getBrowserNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const perm = window.Notification.permission;
  if (perm === 'granted' || perm === 'denied' || perm === 'default') {
    return perm;
  }
  return 'default';
}

/**
 * Requests browser Notification permission safely. Returns 'unsupported' when unavailable.
 */
export async function requestBrowserNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (window.Notification.permission === 'granted') {
    return 'granted';
  }
  if (window.Notification.permission === 'denied') {
    return 'denied';
  }
  try {
    const result = await window.Notification.requestPermission();
    return result === 'granted' || result === 'denied' ? result : 'default';
  } catch {
    return 'default';
  }
}

export interface SendBrowserNotificationOptions {
  title: string;
  body: string;
  tag?: string;
  silent?: boolean;
  onClick?: () => void;
}

/**
 * Sends a browser notification if supported and permission is granted.
 * Focuses the planner window when clicked and swallows runtime errors gracefully.
 */
export function sendBrowserNotification(options: SendBrowserNotificationOptions): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }

  try {
    const notification = new window.Notification(options.title, {
      body: options.body,
      tag: options.tag,
      silent: options.silent ?? true,
    });

    notification.onclick = () => {
      try {
        window.focus();
        options.onClick?.();
      } catch {
        // Ignore window focus restrictions
      }
      notification.close();
    };

    return true;
  } catch {
    // Some browsers disallow Notification constructor outside a service worker context
    return false;
  }
}

/**
 * Plays a gentle two-note pastel chime matching the Pomodoro timer (C5 -> E5).
 * Autoplay-safe: silently no-ops when AudioContext is unavailable or blocked.
 */
export function playGentleChime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25]; // C5, E5 — matches PomodoroTimer

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.22);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.22 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.22 + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.22);
      osc.stop(now + idx * 0.22 + 0.6);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);

    return true;
  } catch {
    return false;
  }
}
