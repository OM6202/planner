export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  return toISODate(new Date());
}

export function addDaysISO(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return toISODate(dt);
}

export function getLastNDays(n: number, referenceISO: string = getTodayISO()): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    days.push(addDaysISO(referenceISO, -i));
  }
  return days;
}

/**
 * Returns the 7 ISO dates (YYYY-MM-DD) for the calendar week containing `referenceISO`,
 * ordered strictly from Sunday (index 0) through Saturday (index 6).
 */
export function getCurrentWeekSunToSat(referenceISO: string = getTodayISO()): string[] {
  const [y, m, d] = referenceISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dayOfWeek = dt.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const sundayISO = addDaysISO(referenceISO, -dayOfWeek);
  return Array.from({ length: 7 }, (_, i) => addDaysISO(sundayISO, i));
}

export function getDayShortLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { weekday: 'short' });
}

export function getDayNumber(isoDate: string): number {
  return Number(isoDate.split('-')[2]);
}

export function formatReadableDate(isoDate: string, includeYear = true): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

export function formatTime12h(time24?: string): string {
  if (!time24) return '';
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr || 0);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function getGreetingByHour(hour: number): string {
  if (hour < 5) return 'Quiet evening';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 21) return 'Good evening';
  return 'Good night';
}

export function calculateHabitStreak(completedDates: string[], todayISO: string = getTodayISO()): number {
  const set = new Set(completedDates);
  let cursor = set.has(todayISO) ? todayISO : addDaysISO(todayISO, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = addDaysISO(cursor, -1);
  }
  return streak;
}

export const MONTHS_2027 = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface CalendarCell {
  isoDate: string;
  day: number;
  inCurrentMonth: boolean;
}

export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = firstDay.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();

  const cells: CalendarCell[] = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const dt = new Date(year, monthIndex - 1, prevMonthDays - i);
    cells.push({
      isoDate: toISODate(dt),
      day: dt.getDate(),
      inCurrentMonth: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthIndex, d);
    cells.push({
      isoDate: toISODate(dt),
      day: d,
      inCurrentMonth: true,
    });
  }

  const remaining = 42 - cells.length;
  for (let d = 1; d <= remaining; d++) {
    const dt = new Date(year, monthIndex + 1, d);
    cells.push({
      isoDate: toISODate(dt),
      day: d,
      inCurrentMonth: false,
    });
  }

  return cells;
}

export function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function isValidISODate(value: string): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d
  );
}

export function parseTimeToMinutes(time24: string): number | null {
  if (!time24 || typeof time24 !== 'string') return null;
  const trimmed = time24.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h === 24 && m === 0) return 1440;
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function minutesToTime24(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(totalMinutes)));
  if (clamped === 1440) return '00:00';
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseDurationMinutes(duration: string): number {
  if (!duration || typeof duration !== 'string') return 45;
  const lower = duration.trim().toLowerCase();
  // Match compound "1 hr 30 min" / "1h 15m"
  const compound = lower.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\s*(\d+)\s*(?:m|min|mins|minute|minutes)?/);
  if (compound) {
    const total = Math.round(Number(compound[1]) * 60 + Number(compound[2]));
    return total > 0 ? total : 45;
  }
  const hoursOnly = lower.match(/^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)$/);
  if (hoursOnly) {
    const total = Math.round(Number(hoursOnly[1]) * 60);
    return total > 0 ? total : 45;
  }
  const minsOnly = lower.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)?/);
  if (minsOnly) {
    const total = Math.round(Number(minsOnly[1]));
    return total > 0 ? total : 45;
  }
  return 45;
}

export function formatDurationLabel(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  return `${safe} min`;
}

export function formatDurationCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe === 0) return '0h';
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

