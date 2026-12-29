import type {
  TravelExpenseCategory,
  TripChecklistCategory,
  TripChecklistItem,
  TripItem,
} from '../types/planner';
import { addDaysISO, formatReadableDate, isValidISODate } from './dateUtils';

export const TRIP_CHECKLIST_CATEGORIES: TripChecklistCategory[] = [
  'Documents',
  'Clothes',
  'Electronics',
  'Toiletries',
  'Medicines',
  'Essentials',
  'Other',
];

export const TRAVEL_EXPENSE_CATEGORIES: TravelExpenseCategory[] = [
  'Transport',
  'Accommodation',
  'Food',
  'Shopping',
  'Activities',
  'Tickets',
  'Other',
];

const INR_INT_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const INR_DEC_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function roundCurrency(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function formatINR(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  const rounded = roundCurrency(Math.abs(safe));
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.001;
  const formatted = isWhole
    ? INR_INT_FORMATTER.format(Math.round(rounded))
    : INR_DEC_FORMATTER.format(rounded);
  return safe < 0 && rounded > 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatTripDatesLabel(startDate?: string, endDate?: string): string {
  const hasStart = Boolean(startDate && isValidISODate(startDate));
  const hasEnd = Boolean(endDate && isValidISODate(endDate));

  if (hasStart && hasEnd) {
    if (startDate === endDate) {
      return formatReadableDate(startDate!, true);
    }
    const startYear = startDate!.slice(0, 4);
    const endYear = endDate!.slice(0, 4);
    return `${formatReadableDate(startDate!, startYear !== endYear)} – ${formatReadableDate(
      endDate!,
      true
    )}`;
  }
  if (hasStart) {
    return `Starts ${formatReadableDate(startDate!, true)}`;
  }
  if (hasEnd) {
    return `Ends ${formatReadableDate(endDate!, true)}`;
  }
  return 'Dates not set';
}

function diffDaysISO(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split('-').map(Number);
  const [ty, tm, td] = toISO.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export interface TripDateStatus {
  kind: 'no-dates' | 'upcoming' | 'ongoing' | 'completed';
  label: string;
  daysUntil?: number;
}

export function getTripDateStatus(
  trip: Pick<TripItem, 'startDate' | 'endDate'>,
  todayISO: string
): TripDateStatus {
  const hasStart = Boolean(trip.startDate && isValidISODate(trip.startDate));
  const hasEnd = Boolean(trip.endDate && isValidISODate(trip.endDate));

  if (!hasStart && !hasEnd) {
    return { kind: 'no-dates', label: 'Dates not set' };
  }

  const effectiveStart = hasStart ? trip.startDate! : trip.endDate!;
  const effectiveEnd = hasEnd ? trip.endDate! : trip.startDate!;

  if (todayISO > effectiveEnd) {
    return { kind: 'completed', label: 'Completed' };
  }
  if (todayISO >= effectiveStart && todayISO <= effectiveEnd) {
    if (!hasStart && hasEnd && todayISO < effectiveEnd) {
      const daysLeft = diffDaysISO(todayISO, effectiveEnd);
      return {
        kind: 'upcoming',
        label: daysLeft === 1 ? 'Ends tomorrow' : `Ends in ${daysLeft} days`,
        daysUntil: daysLeft,
      };
    }
    return { kind: 'ongoing', label: 'Ongoing', daysUntil: 0 };
  }

  const daysUntil = diffDaysISO(todayISO, effectiveStart);
  if (daysUntil === 0) return { kind: 'ongoing', label: 'Starts today', daysUntil: 0 };
  if (daysUntil === 1) return { kind: 'upcoming', label: 'Starts tomorrow', daysUntil: 1 };
  return { kind: 'upcoming', label: `Starts in ${daysUntil} days`, daysUntil };
}

export function getTripDurationDays(startDate?: string, endDate?: string): number | null {
  if (!startDate || !endDate || !isValidISODate(startDate) || !isValidISODate(endDate)) {
    return null;
  }
  if (endDate < startDate) return null;
  return diffDaysISO(startDate, endDate) + 1;
}

export function getDateForTripDay(startDate: string, day: number): string {
  const safeDay = Math.max(1, Math.round(day));
  return addDaysISO(startDate, safeDay - 1);
}

export function getTripDayFromDate(startDate: string, isoDate: string): number {
  return diffDaysISO(startDate, isoDate) + 1;
}

export function formatCalendarDateWithWeekday(isoDate: string): string {
  if (!isoDate || !isValidISODate(isoDate)) return isoDate || 'Date not set';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isDateInTripRange(isoDate: string, startDate?: string, endDate?: string): boolean {
  if (!isValidISODate(isoDate)) return false;
  const hasStart = Boolean(startDate && isValidISODate(startDate));
  const hasEnd = Boolean(endDate && isValidISODate(endDate));
  if (!hasStart && !hasEnd) return false;
  const s = hasStart ? startDate! : endDate!;
  const e = hasEnd ? endDate! : startDate!;
  return isoDate >= s && isoDate <= e;
}

export function sortTripsByStartDate(trips: TripItem[]): TripItem[] {
  return [...trips].sort((a, b) => {
    const aDate = a.startDate && isValidISODate(a.startDate) ? a.startDate : a.endDate && isValidISODate(a.endDate) ? a.endDate : '';
    const bDate = b.startDate && isValidISODate(b.startDate) ? b.startDate : b.endDate && isValidISODate(b.endDate) ? b.endDate : '';
    if (aDate && bDate) {
      const cmp = aDate.localeCompare(bDate);
      if (cmp !== 0) return cmp;
    } else if (aDate && !bDate) {
      return -1;
    } else if (!aDate && bDate) {
      return 1;
    }
    return a.destination.localeCompare(b.destination);
  });
}

export function getEffectiveChecklistCategory(item: TripChecklistItem): TripChecklistCategory {
  if (item.category && TRIP_CHECKLIST_CATEGORIES.includes(item.category)) {
    return item.category;
  }
  return 'Other';
}

export function getEffectiveChecklistType(item: TripChecklistItem): 'packing' | 'task' {
  return item.itemType === 'task' ? 'task' : 'packing';
}

export function getEffectiveChecklistQuantity(item: TripChecklistItem): number {
  const q = Number(item.quantity);
  if (!Number.isFinite(q) || q < 1) return 1;
  return Math.round(q);
}
