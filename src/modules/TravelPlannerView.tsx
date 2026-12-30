import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Check,
  CheckSquare,
  CloudOff,
  ListChecks,
  MapPin,
  Package,
  Pencil,
  Plane,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  PastelColor,
  TravelExpense,
  TravelExpenseCategory,
  TripActivity,
  TripChecklistCategory,
  TripChecklistItem,
  TripItem,
} from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import { formatReadableDate, formatTime12h, isValidISODate } from '../utils/dateUtils';
import {
  formatCalendarDateWithWeekday,
  formatINR,
  formatTripDatesLabel,
  getDateForTripDay,
  getEffectiveChecklistCategory,
  getEffectiveChecklistQuantity,
  getEffectiveChecklistType,
  getTripDateStatus,
  getTripDayFromDate,
  getTripDurationDays,
  roundCurrency,
  sortTripsByStartDate,
  TRAVEL_EXPENSE_CATEGORIES,
  TRIP_CHECKLIST_CATEGORIES,
} from '../utils/travelUtils';
import { Card, CardHeader, EmptyState, Modal, PastelColorPicker } from '../components/ui/Card';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';

const STATUS_OPTIONS: TripItem['status'][] = ['Dreaming', 'Planning', 'Booked'];
const STATUS_FILTER_OPTIONS: Array<'All' | TripItem['status']> = [
  'All',
  'Dreaming',
  'Planning',
  'Booked',
];
const DATE_FILTER_OPTIONS = ['All', 'Upcoming', 'Ongoing', 'Completed', 'Past'] as const;
type DateFilterOption = (typeof DATE_FILTER_OPTIONS)[number];
type SortOption = 'startDate' | 'budget' | 'destination' | 'status';
type DetailTab = 'itinerary' | 'checklist' | 'expenses';
type ChecklistSubTab = 'packing' | 'task';

const STATUS_RANK: Record<TripItem['status'], number> = {
  Booked: 0,
  Planning: 1,
  Dreaming: 2,
};

function getDateBadgeClasses(kind: 'no-dates' | 'upcoming' | 'ongoing' | 'completed'): string {
  switch (kind) {
    case 'ongoing':
      return 'text-[var(--semantic-success-text)]';
    case 'upcoming':
      return 'text-[var(--semantic-info-text)]';
    case 'completed':
      return 'text-[var(--text-muted)]';
    default:
      return 'text-[var(--semantic-warning-text)]';
  }
}

function getDateDotColor(kind: 'no-dates' | 'upcoming' | 'ongoing' | 'completed'): string {
  switch (kind) {
    case 'ongoing':
      return 'bg-[var(--semantic-success)]';
    case 'upcoming':
      return 'bg-[var(--semantic-info)]';
    case 'completed':
      return 'bg-[var(--text-faint)]';
    default:
      return 'bg-[var(--semantic-warning)]';
  }
}

export function TravelPlannerView({
  initialSelectedTripId,
  onConsumeInitialTrip,
}: {
  initialSelectedTripId?: string | null;
  onConsumeInitialTrip?: () => void;
}) {
  const {
    state,
    todayISO,
    cloudStatus,
    cloudError,
    lastSyncedAt,
    addTrip,
    updateTrip,
    deleteTrip,
    addTripActivity,
    updateTripActivity,
    toggleTripActivity,
    deleteTripActivity,
    addTripChecklistItem,
    updateTripChecklistItem,
    toggleTripChecklistItem,
    deleteTripChecklistItem,
    addTravelExpense,
    updateTravelExpense,
    deleteTravelExpense,
    refreshTravelData,
  } = usePlanner();

  const detailRef = useRef<HTMLDivElement | null>(null);

  const [selectedTripId, setSelectedTripId] = useState<string | null>(
    () => initialSelectedTripId ?? sortTripsByStartDate(state.trips)[0]?.id ?? null
  );
  const [mobileShowDetail, setMobileShowDetail] = useState(Boolean(initialSelectedTripId));
  const [detailTab, setDetailTab] = useState<DetailTab>('itinerary');

  // Search, filters, sort
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | TripItem['status']>('All');
  const [dateFilter, setDateFilter] = useState<DateFilterOption>('All');
  const [sortBy, setSortBy] = useState<SortOption>('startDate');

  // Sync / refresh UI feedback
  const [refreshing, setRefreshing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Trip modal
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<TripItem | null>(null);
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [budget, setBudget] = useState('');
  const [status, setStatus] = useState<TripItem['status']>('Planning');
  const [color, setColor] = useState<PastelColor>('sky');
  const [notes, setNotes] = useState('');
  const [tripError, setTripError] = useState('');
  const [confirmDeleteTripId, setConfirmDeleteTripId] = useState<string | null>(null);

  // Activity modal & confirm delete
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<TripActivity | null>(null);
  const [actDay, setActDay] = useState('1');
  const [actDate, setActDate] = useState('');
  const [actTime, setActTime] = useState('10:00');
  const [actTitle, setActTitle] = useState('');
  const [actLocation, setActLocation] = useState('');
  const [actNotes, setActNotes] = useState('');
  const [actError, setActError] = useState('');
  const [confirmDeleteActivityId, setConfirmDeleteActivityId] = useState<string | null>(null);

  // Checklist controls
  const [checklistTab, setChecklistTab] = useState<ChecklistSubTab>('packing');
  const [newCheckText, setNewCheckText] = useState('');
  const [newCheckCategory, setNewCheckCategory] = useState<TripChecklistCategory>('Essentials');
  const [newCheckQty, setNewCheckQty] = useState('1');
  const [checkAddError, setCheckAddError] = useState('');
  const [confirmDeleteCheckId, setConfirmDeleteCheckId] = useState<string | null>(null);

  // Checklist edit modal
  const [editingCheckItem, setEditingCheckItem] = useState<TripChecklistItem | null>(null);
  const [editCheckText, setEditCheckText] = useState('');
  const [editCheckCategory, setEditCheckCategory] = useState<TripChecklistCategory>('Other');
  const [editCheckQty, setEditCheckQty] = useState('1');
  const [editCheckType, setEditCheckType] = useState<ChecklistSubTab>('packing');
  const [editCheckError, setEditCheckError] = useState('');

  // Expense modal & filters
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<TravelExpense | null>(null);
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<TravelExpenseCategory>('Food');
  const [expDate, setExpDate] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [expIsPaid, setExpIsPaid] = useState(true);
  const [expError, setExpError] = useState('');
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);
  const [expensePaidFilter, setExpensePaidFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<string>('All');

  // Consume deep-link from Dashboard Upcoming Trips
  useEffect(() => {
    if (!initialSelectedTripId) return;
    const found = state.trips.some((t) => t.id === initialSelectedTripId);
    if (found) {
      setSelectedTripId(initialSelectedTripId);
      setMobileShowDetail(true);
      onConsumeInitialTrip?.();
    } else if (cloudStatus !== 'loading') {
      onConsumeInitialTrip?.();
    }
  }, [initialSelectedTripId, state.trips, cloudStatus, onConsumeInitialTrip]);

  // Sorted base trips (fixes inconsistent ordering across reloads)
  const baseSortedTrips = useMemo(() => sortTripsByStartDate(state.trips), [state.trips]);

  // Auto-select first trip when trips load asynchronously or selected trip was deleted
  useEffect(() => {
    if (baseSortedTrips.length === 0) {
      if (selectedTripId !== null) setSelectedTripId(null);
      return;
    }
    if (!selectedTripId || !baseSortedTrips.some((t) => t.id === selectedTripId)) {
      setSelectedTripId(baseSortedTrips[0].id);
    }
  }, [baseSortedTrips, selectedTripId]);

  // Reset per-trip transient UI state when switching trips
  useEffect(() => {
    setConfirmDeleteTripId(null);
    setConfirmDeleteActivityId(null);
    setConfirmDeleteCheckId(null);
    setConfirmDeleteExpenseId(null);
    setCheckAddError('');
    setExpensePaidFilter('all');
    setExpenseCategoryFilter('All');
  }, [selectedTripId]);

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = baseSortedTrips.filter((trip) => {
      if (q) {
        const hay = `${trip.destination} ${trip.notes ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== 'All' && trip.status !== statusFilter) return false;
      if (dateFilter !== 'All') {
        const ds = getTripDateStatus(trip, todayISO);
        if (dateFilter === 'Upcoming' && ds.kind !== 'upcoming') return false;
        if (dateFilter === 'Ongoing' && ds.kind !== 'ongoing') return false;
        if (dateFilter === 'Completed' && ds.kind !== 'completed') return false;
        if (dateFilter === 'Past') {
          const isPast = Boolean(
            (trip.endDate && isValidISODate(trip.endDate) && trip.endDate < todayISO) ||
              (trip.startDate && isValidISODate(trip.startDate) && trip.startDate < todayISO)
          );
          if (!isPast) return false;
        }
      }
      return true;
    });

    if (sortBy === 'startDate') return list;
    return [...list].sort((a, b) => {
      if (sortBy === 'budget') return b.budget - a.budget;
      if (sortBy === 'destination') return a.destination.localeCompare(b.destination);
      const cmp = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      return cmp !== 0 ? cmp : a.destination.localeCompare(b.destination);
    });
  }, [baseSortedTrips, searchQuery, statusFilter, dateFilter, sortBy, todayISO]);

  const selectedTrip = useMemo(
    () => state.trips.find((t) => t.id === selectedTripId) ?? null,
    [state.trips, selectedTripId]
  );

  // Expenses lookup by tripId
  const expensesByTrip = useMemo(() => {
    const map = new Map<string, TravelExpense[]>();
    for (const exp of state.travelExpenses) {
      const list = map.get(exp.tripId) ?? [];
      list.push(exp);
      map.set(exp.tripId, list);
    }
    return map;
  }, [state.travelExpenses]);

  const totalEstimatedBudget = useMemo(
    () => roundCurrency(state.trips.reduce((sum, t) => sum + (Number.isFinite(t.budget) ? t.budget : 0), 0)),
    [state.trips]
  );

  const totalAllExpenses = useMemo(
    () =>
      roundCurrency(
        state.travelExpenses.reduce((sum, e) => sum + (Number.isFinite(e.amount) ? e.amount : 0), 0)
      ),
    [state.travelExpenses]
  );

  const selectedTripExpenses = useMemo(() => {
    if (!selectedTrip) return [];
    return [...(expensesByTrip.get(selectedTrip.id) ?? [])].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [expensesByTrip, selectedTrip]);

  const expenseStats = useMemo(() => {
    let actual = 0;
    let paid = 0;
    let unpaid = 0;
    const byCategory = new Map<string, number>();

    for (const exp of selectedTripExpenses) {
      const amt = Number.isFinite(exp.amount) ? exp.amount : 0;
      actual += amt;
      if (exp.isPaid) paid += amt;
      else unpaid += amt;
      byCategory.set(exp.category, roundCurrency((byCategory.get(exp.category) ?? 0) + amt));
    }

    const budgetAmt = selectedTrip?.budget ?? 0;
    actual = roundCurrency(actual);
    paid = roundCurrency(paid);
    unpaid = roundCurrency(unpaid);
    const remaining = roundCurrency(budgetAmt - actual);
    const pct = budgetAmt > 0 ? Math.round((actual / budgetAmt) * 100) : actual > 0 ? 100 : 0;
    const isOverBudget = actual > budgetAmt && (budgetAmt > 0 || actual > 0);

    const categoryRows = Array.from(byCategory.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        share: actual > 0 ? Math.round((amount / actual) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    return { actual, paid, unpaid, remaining, pct, isOverBudget, categoryRows };
  }, [selectedTripExpenses, selectedTrip]);

  const filteredExpenses = useMemo(() => {
    return selectedTripExpenses.filter((exp) => {
      if (expensePaidFilter === 'paid' && !exp.isPaid) return false;
      if (expensePaidFilter === 'unpaid' && exp.isPaid) return false;
      if (expenseCategoryFilter !== 'All' && exp.category !== expenseCategoryFilter) return false;
      return true;
    });
  }, [selectedTripExpenses, expensePaidFilter, expenseCategoryFilter]);

  const expenseCategoryFilterOptions = useMemo(() => {
    const set = new Set<string>(TRAVEL_EXPENSE_CATEGORIES);
    for (const exp of selectedTripExpenses) {
      if (exp.category) set.add(exp.category);
    }
    return ['All', ...Array.from(set)];
  }, [selectedTripExpenses]);

  // Itinerary grouping & progress
  const groupedActivities = useMemo(() => {
    const acts = selectedTrip?.activities ?? [];
    const groups = new Map<number, TripActivity[]>();
    acts.forEach((a) => {
      const list = groups.get(a.day) ?? [];
      list.push(a);
      groups.set(a.day, list);
    });
    return Array.from(groups.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([day, items]) => ({
        day,
        items: [...items].sort((a, b) => (a.time || '').localeCompare(b.time || '')),
      }));
  }, [selectedTrip]);

  const activityCounts = useMemo(() => {
    const acts = selectedTrip?.activities ?? [];
    const completed = acts.filter((a) => Boolean(a.done)).length;
    return { total: acts.length, completed, remaining: Math.max(0, acts.length - completed) };
  }, [selectedTrip]);

  // Checklist breakdown (packing vs pre-trip tasks, safe legacy migration)
  const checklistStats = useMemo(() => {
    const all = selectedTrip?.checklist ?? [];
    const packing = all.filter((c) => getEffectiveChecklistType(c) === 'packing');
    const tasks = all.filter((c) => getEffectiveChecklistType(c) === 'task');
    const doneAll = all.filter((c) => c.done).length;
    const donePacking = packing.filter((c) => c.done).length;
    const doneTasks = tasks.filter((c) => c.done).length;
    return {
      all,
      packing,
      tasks,
      doneAll,
      donePacking,
      doneTasks,
      pctAll: all.length > 0 ? Math.round((doneAll / all.length) * 100) : 0,
      pctPacking: packing.length > 0 ? Math.round((donePacking / packing.length) * 100) : 0,
      pctTasks: tasks.length > 0 ? Math.round((doneTasks / tasks.length) * 100) : 0,
    };
  }, [selectedTrip]);

  const groupedPackingItems = useMemo(() => {
    const map = new Map<TripChecklistCategory, TripChecklistItem[]>();
    for (const item of checklistStats.packing) {
      const cat = getEffectiveChecklistCategory(item);
      const list = map.get(cat) ?? [];
      list.push(item);
      map.set(cat, list);
    }
    return TRIP_CHECKLIST_CATEGORIES.filter((cat) => (map.get(cat)?.length ?? 0) > 0).map(
      (cat) => ({ category: cat, items: map.get(cat)! })
    );
  }, [checklistStats.packing]);

  const tripDurationDays = useMemo(
    () => (selectedTrip ? getTripDurationDays(selectedTrip.startDate, selectedTrip.endDate) : null),
    [selectedTrip]
  );

  // Handlers
  const handleSelectTrip = (tripId: string) => {
    setSelectedTripId(tripId);
    setMobileShowDetail(true);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.setTimeout(() => {
        detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setSyncMessage(null);
    try {
      await refreshTravelData();
      setSyncMessage({ type: 'ok', text: 'Travel plans & expenses refreshed.' });
    } catch (err) {
      setSyncMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to refresh travel data.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const openNewTrip = () => {
    setEditingTrip(null);
    setDestination('');
    setStartDate('');
    setEndDate('');
    setBudget('25000');
    setStatus('Planning');
    setColor('sky');
    setNotes('');
    setTripError('');
    setTripModalOpen(true);
  };

  const openEditTrip = (trip: TripItem) => {
    setEditingTrip(trip);
    setDestination(trip.destination);
    setStartDate(trip.startDate ?? '');
    setEndDate(trip.endDate ?? '');
    setBudget(String(roundCurrency(trip.budget)));
    setStatus(trip.status);
    setColor(trip.color);
    setNotes(trip.notes ?? '');
    setTripError('');
    setTripModalOpen(true);
  };

  const handleSaveTrip = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDest = destination.trim();
    const trimmedBudget = budget.trim();
    const numericBudget = trimmedBudget === '' ? NaN : Number(trimmedBudget);

    if (!trimmedDest) {
      setTripError('Please enter a destination name.');
      return;
    }
    if (startDate && !isValidISODate(startDate)) {
      setTripError('Please enter a valid start date.');
      return;
    }
    if (endDate && !isValidISODate(endDate)) {
      setTripError('Please enter a valid end date.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setTripError('End date cannot be earlier than start date.');
      return;
    }
    if (!Number.isFinite(numericBudget) || numericBudget < 0) {
      setTripError('Estimated budget must be a valid number of ₹0 or greater.');
      return;
    }

    const cleanBudget = roundCurrency(numericBudget);
    const cleanStart = startDate || undefined;
    const cleanEnd = endDate || undefined;
    const datesLabel = formatTripDatesLabel(cleanStart, cleanEnd);

    if (editingTrip) {
      updateTrip(editingTrip.id, {
        destination: trimmedDest,
        dates: datesLabel,
        startDate: cleanStart,
        endDate: cleanEnd,
        budget: cleanBudget,
        status,
        color,
        notes: notes.trim() || undefined,
      });
    } else {
      const id = addTrip({
        destination: trimmedDest,
        dates: datesLabel,
        startDate: cleanStart,
        endDate: cleanEnd,
        budget: cleanBudget,
        status,
        color,
        notes: notes.trim() || undefined,
        activities: [],
        checklist: [],
      });
      setSelectedTripId(id);
      setMobileShowDetail(true);
    }
    setTripModalOpen(false);
  };

  const openNewActivity = (defaultDay = 1) => {
    if (!selectedTrip) return;
    setEditingActivity(null);
    const safeDay =
      tripDurationDays && defaultDay > tripDurationDays ? tripDurationDays : Math.max(1, defaultDay);
    setActDay(String(safeDay));
    setActDate(
      selectedTrip.startDate && isValidISODate(selectedTrip.startDate)
        ? getDateForTripDay(selectedTrip.startDate, safeDay)
        : ''
    );
    setActTime('10:00');
    setActTitle('');
    setActLocation('');
    setActNotes('');
    setActError('');
    setActivityModalOpen(true);
  };

  const openEditActivity = (act: TripActivity) => {
    if (!selectedTrip) return;
    setEditingActivity(act);
    setActDay(String(act.day));
    setActDate(
      selectedTrip.startDate && isValidISODate(selectedTrip.startDate)
        ? getDateForTripDay(selectedTrip.startDate, act.day)
        : ''
    );
    setActTime(act.time || '09:00');
    setActTitle(act.title);
    setActLocation(act.location ?? '');
    setActNotes(act.notes ?? '');
    setActError('');
    setActivityModalOpen(true);
  };

  const handleSaveActivity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrip) return;
    if (!actTitle.trim()) {
      setActError('Please enter an activity title.');
      return;
    }

    let resolvedDay = 1;
    const hasStart = Boolean(selectedTrip.startDate && isValidISODate(selectedTrip.startDate));
    const hasEnd = Boolean(selectedTrip.endDate && isValidISODate(selectedTrip.endDate));

    if (hasStart) {
      if (!actDate || !isValidISODate(actDate)) {
        setActError('Please choose a valid date for this activity.');
        return;
      }
      if (actDate < selectedTrip.startDate!) {
        setActError(`Activity date cannot be before trip start (${formatReadableDate(selectedTrip.startDate!, true)}).`);
        return;
      }
      if (hasEnd && actDate > selectedTrip.endDate!) {
        setActError(`Activity date cannot be after trip end (${formatReadableDate(selectedTrip.endDate!, true)}).`);
        return;
      }
      resolvedDay = getTripDayFromDate(selectedTrip.startDate!, actDate);
    } else {
      const dayNum = Number(actDay);
      if (!Number.isFinite(dayNum) || dayNum < 1) {
        setActError('Day number must be 1 or higher.');
        return;
      }
      resolvedDay = Math.round(dayNum);
    }

    const payload = {
      day: resolvedDay,
      time: actTime || '09:00',
      title: actTitle.trim(),
      location: actLocation.trim() || undefined,
      notes: actNotes.trim() || undefined,
      done: editingActivity?.done ?? false,
    };

    if (editingActivity) {
      updateTripActivity(selectedTrip.id, editingActivity.id, payload);
    } else {
      addTripActivity(selectedTrip.id, payload);
    }
    setActivityModalOpen(false);
  };

  const handleAddChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrip) return;
    const trimmed = newCheckText.trim();
    if (!trimmed) {
      setCheckAddError(
        checklistTab === 'packing'
          ? 'Please enter an item name before adding.'
          : 'Please enter a pre-trip task before adding.'
      );
      return;
    }
    const qtyNum = checklistTab === 'packing' ? Number(newCheckQty) : 1;
    if (checklistTab === 'packing' && (!Number.isFinite(qtyNum) || qtyNum < 1)) {
      setCheckAddError('Quantity must be at least 1.');
      return;
    }
    addTripChecklistItem(selectedTrip.id, trimmed, {
      category: checklistTab === 'packing' ? newCheckCategory : 'Other',
      quantity: checklistTab === 'packing' ? Math.round(qtyNum) : 1,
      itemType: checklistTab,
    });
    setNewCheckText('');
    setNewCheckQty('1');
    setCheckAddError('');
  };

  const openEditChecklistItem = (item: TripChecklistItem) => {
    setEditingCheckItem(item);
    setEditCheckText(item.text);
    setEditCheckCategory(getEffectiveChecklistCategory(item));
    setEditCheckQty(String(getEffectiveChecklistQuantity(item)));
    setEditCheckType(getEffectiveChecklistType(item));
    setEditCheckError('');
  };

  const handleSaveChecklistEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrip || !editingCheckItem) return;
    const trimmed = editCheckText.trim();
    if (!trimmed) {
      setEditCheckError('Item text cannot be empty.');
      return;
    }
    const qty = editCheckType === 'packing' ? Number(editCheckQty) : 1;
    if (editCheckType === 'packing' && (!Number.isFinite(qty) || qty < 1)) {
      setEditCheckError('Quantity must be at least 1.');
      return;
    }
    updateTripChecklistItem(selectedTrip.id, editingCheckItem.id, {
      text: trimmed,
      itemType: editCheckType,
      category: editCheckType === 'packing' ? editCheckCategory : 'Other',
      quantity: editCheckType === 'packing' ? Math.round(qty) : 1,
    });
    setEditingCheckItem(null);
  };

  const openNewExpense = () => {
    if (!selectedTrip) return;
    setEditingExpense(null);
    setExpTitle('');
    setExpAmount('');
    setExpCategory('Food');
    setExpDate(
      selectedTrip.startDate && isValidISODate(selectedTrip.startDate)
        ? selectedTrip.startDate
        : todayISO
    );
    setExpNotes('');
    setExpIsPaid(true);
    setExpError('');
    setExpenseModalOpen(true);
  };

  const openEditExpense = (exp: TravelExpense) => {
    setEditingExpense(exp);
    setExpTitle(exp.title);
    setExpAmount(String(roundCurrency(exp.amount)));
    setExpCategory(
      TRAVEL_EXPENSE_CATEGORIES.includes(exp.category as TravelExpenseCategory)
        ? (exp.category as TravelExpenseCategory)
        : 'Other'
    );
    setExpDate(exp.date);
    setExpNotes(exp.notes ?? '');
    setExpIsPaid(exp.isPaid);
    setExpError('');
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrip) return;
    const trimmedTitle = expTitle.trim();
    const numericAmt = expAmount.trim() === '' ? NaN : Number(expAmount);

    if (!trimmedTitle) {
      setExpError('Please enter an expense title.');
      return;
    }
    if (!Number.isFinite(numericAmt) || numericAmt < 0) {
      setExpError('Amount must be a valid number of ₹0 or greater.');
      return;
    }
    if (!expDate || !isValidISODate(expDate)) {
      setExpError('Please choose a valid expense date.');
      return;
    }

    const payload = {
      tripId: selectedTrip.id,
      title: trimmedTitle,
      amount: roundCurrency(numericAmt),
      category: expCategory,
      date: expDate,
      notes: expNotes.trim() || undefined,
      isPaid: expIsPaid,
    };

    if (editingExpense) {
      updateTravelExpense(editingExpense.id, payload);
    } else {
      addTravelExpense(payload);
    }
    setExpenseModalOpen(false);
  };

  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('All');
    setDateFilter('All');
    setSortBy('startDate');
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'All' ||
    dateFilter !== 'All' ||
    sortBy !== 'startDate';

  const syncLabel =
    cloudStatus === 'loading'
      ? 'Loading…'
      : cloudStatus === 'syncing'
        ? 'Syncing…'
        : cloudStatus === 'error'
          ? 'Sync error'
          : cloudStatus === 'offline'
            ? 'Local mode'
            : lastSyncedAt
              ? `Synced ${new Date(lastSyncedAt).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : 'Synced';

  const selectedDateStatus = selectedTrip ? getTripDateStatus(selectedTrip, todayISO) : null;
  const selectedTripStyle = selectedTrip ? PASTEL_STYLES[selectedTrip.color] : null;
  const selectedTripBudgetBarWidth = Math.min(100, Math.max(0, expenseStats.pct));

  return (
    <PageContainer size="wide">
      {/* Header */}
      <WorkspaceHeader
        editorial
        eyebrow={`${state.trips.length} trip${state.trips.length === 1 ? '' : 's'} · ${formatINR(totalEstimatedBudget)} est. budget · ${formatINR(totalAllExpenses)} spent`}
        title="Travel Planner"
        description="Organize destinations, day-by-day itineraries, packing lists, and trip expenses in INR."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span
              title={cloudError ?? syncLabel}
              className={`inline-flex items-center gap-1.5 px-2 py-1 text-[12px] font-medium whitespace-nowrap ${
                cloudStatus === 'error'
                  ? 'text-[var(--semantic-danger-text)]'
                  : cloudStatus === 'offline'
                  ? 'text-[var(--text-muted)]'
                  : 'text-[var(--semantic-success-text)]'
              }`}
            >
              {cloudStatus === 'error' || cloudStatus === 'offline' ? (
                <CloudOff className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    cloudStatus === 'syncing' || cloudStatus === 'loading'
                      ? 'animate-pulse bg-[var(--semantic-info)]'
                      : 'bg-[var(--semantic-success)]'
                  }`}
                />
              )}
              {syncLabel}
            </span>

            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="planner-btn planner-btn-secondary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={openNewTrip}
              className="planner-btn planner-btn-primary shrink-0"
            >
              <Plus className="h-4 w-4" />
              Create trip
            </button>
          </div>
        }
      />

      {/* Transient refresh / error feedback */}
      {syncMessage && (
        <div
          role={syncMessage.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-[13px] ${
            syncMessage.type === 'error'
              ? 'border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] text-[var(--semantic-danger-text)]'
              : 'border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)]'
          }`}
        >
          <span>{syncMessage.text}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            aria-label="Dismiss message"
            className="shrink-0 rounded-lg p-1 hover:opacity-80"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {cloudStatus === 'error' && cloudError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-4 py-3 text-[13px] text-[var(--semantic-danger-text)]"
        >
          <span className="min-w-0 break-words">
            Travel sync issue: {cloudError}. Changes remain stored locally until synced.
          </span>
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            className="shrink-0 font-medium underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {/* Search, Filter & Sort Toolbar */}
      {state.trips.length > 0 && (
        <Card className="p-3.5 sm:p-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search destination or notes..."
                aria-label="Search trips"
                className="planner-input py-2 pl-9 pr-8 text-[13.5px]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'All' | TripItem['status'])}
                className="planner-input w-full px-3 py-2 text-[13px] lg:w-auto"
              >
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'All' ? 'Status: All' : opt}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by trip date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as DateFilterOption)}
                className="planner-input w-full px-3 py-2 text-[13px] lg:w-auto"
              >
                {DATE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'All' ? 'Dates: All' : opt}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sort trips"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="planner-input w-full px-3 py-2 text-[13px] lg:w-auto"
              >
                <option value="startDate">Sort: Start Date</option>
                <option value="budget">Sort: Budget</option>
                <option value="destination">Sort: Destination</option>
                <option value="status">Sort: Status</option>
              </select>
            </div>
          </div>
          {hasActiveFilters && (
            <div className="mt-2.5 flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
              <span className="font-mono tabular-nums">
                Showing {filteredTrips.length} of {state.trips.length} trip
                {state.trips.length === 1 ? '' : 's'}
              </span>
              <button
                type="button"
                onClick={clearFilters}
                className="font-medium text-[var(--accent-brand-text)] hover:underline"
              >
                Reset filters
              </button>
            </div>
          )}
        </Card>
      )}

      {/* Main Content */}
      {cloudStatus === 'loading' && state.trips.length === 0 ? (
        <Card>
          <div className="py-10 text-center text-[13.5px] text-[var(--text-muted)]">
            Loading your trips and travel expenses…
          </div>
        </Card>
      ) : state.trips.length === 0 ? (
        <Card>
          <EmptyState
            title="No trips planned yet"
            description="Create a destination to organize dates, itineraries, packing lists, pre-trip tasks, and expenses in INR."
            actionLabel="Create your first trip"
            actionVariant="primary"
            onAction={openNewTrip}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Trip List */}
          <div
            className={`space-y-3 lg:col-span-4 ${mobileShowDetail && selectedTrip ? 'hidden lg:block' : 'block'}`}
          >
            {filteredTrips.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  title="No matching trips"
                  description="Try clearing your search or changing the status and date filters."
                  actionLabel="Clear filters"
                  onAction={clearFilters}
                />
              </Card>
            ) : (
              filteredTrips.map((trip) => {
                const st = PASTEL_STYLES[trip.color];
                const active = trip.id === selectedTripId;
                const ds = getTripDateStatus(trip, todayISO);
                const tripExps = expensesByTrip.get(trip.id) ?? [];
                const spent = roundCurrency(
                  tripExps.reduce((sum, e) => sum + (Number.isFinite(e.amount) ? e.amount : 0), 0)
                );
                const actCount = trip.activities?.length ?? 0;
                const checkTotal = trip.checklist?.length ?? 0;
                const checkDone = (trip.checklist ?? []).filter((c) => c.done).length;
                const over = spent > trip.budget && (trip.budget > 0 || spent > 0);
                const spendPct =
                  trip.budget > 0 ? Math.min(100, Math.round((spent / trip.budget) * 100)) : spent > 0 ? 100 : 0;

                return (
                  <div
                    key={trip.id}
                    className={`planner-card overflow-hidden border-l-[3px] p-4 transition-colors ${
                      active
                        ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)]/45'
                        : 'hover:border-[var(--border-strong)]'
                    }`}
                    style={{ borderLeftColor: st.barHex }}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectTrip(trip.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3 className="font-editorial break-words text-[17px] font-semibold leading-snug text-[var(--text-primary)]">
                            {trip.destination}
                          </h3>
                          <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                            {formatTripDatesLabel(trip.startDate, trip.endDate)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${st.softBg} ${st.softText}`}
                        >
                          {trip.status}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] font-medium">
                        <span className={`inline-flex items-center gap-1.5 ${getDateBadgeClasses(ds.kind)}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${getDateDotColor(ds.kind)}`} />
                          {ds.label}
                        </span>
                        {over && (
                          <span className="inline-flex items-center gap-1 text-[var(--semantic-danger-text)]">
                            <AlertTriangle className="h-3 w-3" />
                            Over budget
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex items-baseline justify-between gap-x-3 font-mono text-[12px] tabular-nums">
                        <span className="font-medium text-[var(--text-primary)]">
                          {formatINR(trip.budget)}
                        </span>
                        <span
                          className={
                            over
                              ? 'font-medium text-[var(--semantic-danger-text)]'
                              : 'text-[var(--text-muted)]'
                          }
                        >
                          Spent {formatINR(spent)}
                        </span>
                      </div>

                      {(trip.budget > 0 || spent > 0) && (
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="dashboard-bar-fill h-full rounded-full"
                            style={{
                              width: `${spendPct}%`,
                              backgroundColor: over
                                ? 'var(--semantic-danger)'
                                : spendPct >= 80
                                ? 'var(--semantic-warning)'
                                : st.barHex,
                            }}
                          />
                        </div>
                      )}

                      <p className="mt-2.5 font-mono text-[11.5px] tabular-nums text-[var(--text-muted)]">
                        {actCount} activit{actCount === 1 ? 'y' : 'ies'} · {checkDone}/{checkTotal}{' '}
                        checklist
                      </p>
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Selected Trip Detail Pane */}
          <div
            ref={detailRef}
            className={`min-w-0 space-y-5 lg:col-span-8 ${mobileShowDetail || !selectedTrip ? 'block' : 'hidden lg:block'}`}
          >
            {selectedTrip && selectedTripStyle && selectedDateStatus ? (
              <>
                <button
                  type="button"
                  onClick={() => setMobileShowDetail(false)}
                  className="planner-btn planner-btn-secondary py-1.5 lg:hidden"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to all trips
                </button>

                {/* Overview Header Card */}
                <Card className="overflow-hidden p-0">
                  <div
                    className="h-[3px] w-full"
                    style={{ backgroundColor: selectedTripStyle.barHex }}
                  />
                  <div className="p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span
                            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${selectedTripStyle.softBg} ${selectedTripStyle.softText}`}
                          >
                            <Plane className="h-4 w-4" />
                          </span>
                          <h2 className="font-editorial break-words text-[24px] font-semibold tracking-tight text-[var(--text-primary)] sm:text-[26px]">
                            {selectedTrip.destination}
                          </h2>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11.5px] font-medium ${selectedTripStyle.softBg} ${selectedTripStyle.softText}`}
                          >
                            {selectedTrip.status}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${getDateBadgeClasses(
                              selectedDateStatus.kind
                            )}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${getDateDotColor(
                                selectedDateStatus.kind
                              )}`}
                            />
                            {selectedDateStatus.label}
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            {formatTripDatesLabel(selectedTrip.startDate, selectedTrip.endDate)}
                            {tripDurationDays
                              ? ` (${tripDurationDays} day${tripDurationDays === 1 ? '' : 's'})`
                              : ''}
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                            <Wallet className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            {formatINR(selectedTrip.budget)} budget
                          </span>
                        </div>

                        {selectedTrip.notes && (
                          <p className="mt-3 max-w-prose break-words text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                            {selectedTrip.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditTrip(selectedTrip)}
                          className="planner-btn planner-btn-secondary py-1.5 text-[12.5px]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {confirmDeleteTripId === selectedTrip.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                deleteTrip(selectedTrip.id);
                                setConfirmDeleteTripId(null);
                                setMobileShowDetail(false);
                              }}
                              className="rounded-lg bg-[var(--semantic-danger-text)] px-2.5 py-1.5 text-[12px] font-medium text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTripId(null)}
                              className="planner-btn planner-btn-secondary py-1.5 text-[12px]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTripId(selectedTrip.id)}
                            aria-label={`Delete trip ${selectedTrip.destination}`}
                            className="planner-btn planner-btn-secondary h-8 w-8 p-0 text-[var(--text-muted)] hover:border-[var(--semantic-danger-border)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Unified 4-cell hairline KPI strip */}
                    <div className="mt-5 grid grid-cols-2 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] sm:grid-cols-4">
                      <div className="px-4 py-3">
                        <p className="text-[11.5px] text-[var(--text-muted)]">Itinerary</p>
                        <p className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {activityCounts.completed}/{activityCounts.total}
                        </p>
                      </div>
                      <div className="border-l border-[var(--divider)] px-4 py-3">
                        <p className="text-[11.5px] text-[var(--text-muted)]">Checklist</p>
                        <p className="mt-0.5 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {checklistStats.doneAll}/{checklistStats.all.length}
                        </p>
                      </div>
                      <div className="border-t border-[var(--divider)] px-4 py-3 sm:border-l sm:border-t-0">
                        <p className="text-[11.5px] text-[var(--text-muted)]">Spent</p>
                        <p
                          className={`mt-0.5 font-mono text-[15px] font-semibold tabular-nums ${
                            expenseStats.isOverBudget
                              ? 'text-[var(--semantic-danger-text)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {formatINR(expenseStats.actual)}
                        </p>
                      </div>
                      <div className="border-l border-t border-[var(--divider)] px-4 py-3 sm:border-t-0">
                        <p className="text-[11.5px] text-[var(--text-muted)]">Remaining</p>
                        <p
                          className={`mt-0.5 font-mono text-[15px] font-semibold tabular-nums ${
                            expenseStats.remaining < 0
                              ? 'text-[var(--semantic-danger-text)]'
                              : 'text-[var(--semantic-success-text)]'
                          }`}
                        >
                          {formatINR(expenseStats.remaining)}
                        </p>
                      </div>
                    </div>

                    {/* Segmented Detail Tabs */}
                    <div className="mt-5 inline-flex w-full flex-wrap gap-1 rounded-xl bg-[var(--bg-subtle)] p-1 sm:w-auto">
                      <button
                        type="button"
                        onClick={() => setDetailTab('itinerary')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-all sm:flex-initial ${
                          detailTab === 'itinerary'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <CalendarDays className="h-3.5 w-3.5" />
                        Itinerary ({activityCounts.total})
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailTab('checklist')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-all sm:flex-initial ${
                          detailTab === 'checklist'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <CheckSquare className="h-3.5 w-3.5" />
                        Packing &amp; Tasks ({checklistStats.doneAll}/{checklistStats.all.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailTab('expenses')}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-medium transition-all sm:flex-initial ${
                          detailTab === 'expenses'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Expenses ({selectedTripExpenses.length})
                      </button>
                    </div>
                  </div>
                </Card>

                {/* TAB 1: ITINERARY */}
                {detailTab === 'itinerary' && (
                  <Card>
                    <CardHeader
                      title="Day-by-day itinerary"
                      subtitle={
                        activityCounts.total > 0
                          ? `${activityCounts.completed} completed · ${activityCounts.remaining} remaining`
                          : selectedTrip.startDate
                          ? 'Activities map to real trip dates'
                          : 'Set a start date to see calendar dates and weekdays'
                      }
                      action={
                        <button
                          type="button"
                          onClick={() => openNewActivity(1)}
                          className="planner-btn planner-btn-primary py-1.5 text-[12.5px]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add activity
                        </button>
                      }
                    />

                    {groupedActivities.length === 0 ? (
                      <EmptyState
                        compact
                        title="No activities scheduled yet"
                        description="Plan flights, check-ins, dining, or sightseeing day by day."
                        actionLabel="Add Day 1 activity"
                        onAction={() => openNewActivity(1)}
                      />
                    ) : (
                      <div className="space-y-5">
                        {groupedActivities.map(({ day, items }) => {
                          const hasStart = Boolean(
                            selectedTrip.startDate && isValidISODate(selectedTrip.startDate)
                          );
                          const calDate = hasStart
                            ? getDateForTripDay(selectedTrip.startDate!, day)
                            : null;
                          const outOfRange = Boolean(
                            calDate &&
                              selectedTrip.endDate &&
                              isValidISODate(selectedTrip.endDate) &&
                              calDate > selectedTrip.endDate
                          );

                          return (
                            <div key={day}>
                              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-md bg-[var(--accent-brand-soft)] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--accent-brand-text)]">
                                    Day {day}
                                  </span>
                                  {calDate && (
                                    <span className="text-[13px] font-medium text-[var(--text-primary)]">
                                      {formatCalendarDateWithWeekday(calDate)}
                                    </span>
                                  )}
                                  {outOfRange && (
                                    <span className="text-[11.5px] font-medium text-[var(--semantic-warning-text)]">
                                      · Outside trip dates
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openNewActivity(day)}
                                  className="text-[12px] font-medium text-[var(--accent-brand-text)] hover:underline"
                                >
                                  + Add to Day {day}
                                </button>
                              </div>

                              <ul className="divide-y divide-[var(--divider)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                                {items.map((act) => {
                                  const isDone = Boolean(act.done);
                                  return (
                                    <li
                                      key={act.id}
                                      className="flex flex-wrap items-start gap-3 px-4 py-3 sm:flex-nowrap"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => toggleTripActivity(selectedTrip.id, act.id)}
                                        aria-label={
                                          isDone
                                            ? `Mark "${act.title}" incomplete`
                                            : `Mark "${act.title}" completed`
                                        }
                                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                          isDone
                                            ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-brand)]'
                                        }`}
                                      >
                                        {isDone && <Check className="h-3.5 w-3.5" />}
                                      </button>

                                      <span className="mt-0.5 w-[72px] shrink-0 font-mono text-[12px] tabular-nums text-[var(--text-muted)]">
                                        {formatTime12h(act.time) || '—'}
                                      </span>

                                      <div className="min-w-0 flex-1">
                                        <p
                                          className={`break-words text-[14px] font-medium ${
                                            isDone
                                              ? 'text-[var(--text-muted)] line-through'
                                              : 'text-[var(--text-primary)]'
                                          }`}
                                        >
                                          {act.title}
                                        </p>
                                        {act.location && (
                                          <p className="mt-0.5 flex items-center gap-1 break-words text-[12px] text-[var(--text-muted)]">
                                            <MapPin className="h-3 w-3 shrink-0" />
                                            <span>{act.location}</span>
                                          </p>
                                        )}
                                        {act.notes && (
                                          <p className="mt-0.5 break-words text-[12px] text-[var(--text-secondary)]">
                                            {act.notes}
                                          </p>
                                        )}
                                      </div>

                                      <div className="ml-auto flex shrink-0 items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => openEditActivity(act)}
                                          aria-label={`Edit ${act.title}`}
                                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                        {confirmDeleteActivityId === act.id ? (
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                deleteTripActivity(selectedTrip.id, act.id);
                                                setConfirmDeleteActivityId(null);
                                              }}
                                              className="rounded-lg bg-[var(--semantic-danger-text)] px-2 py-1 text-[11px] font-medium text-white"
                                            >
                                              Delete
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteActivityId(null)}
                                              className="rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                                            >
                                              No
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteActivityId(act.id)}
                                            aria-label={`Delete ${act.title}`}
                                            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                )}

                {/* TAB 2: PACKING CHECKLIST & PRE-TRIP TASKS */}
                {detailTab === 'checklist' && (
                  <Card>
                    <CardHeader
                      title="Packing checklist & pre-trip tasks"
                      subtitle={`Overall: ${checklistStats.doneAll} of ${checklistStats.all.length} done (${checklistStats.pctAll}%)`}
                    />

                    {/* Overall progress bar */}
                    <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="dashboard-bar-fill h-full rounded-full bg-[var(--semantic-success)]"
                        style={{ width: `${checklistStats.pctAll}%` }}
                      />
                    </div>

                    {/* Segmented Sub-tabs */}
                    <div className="mb-4 inline-flex flex-wrap gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setChecklistTab('packing');
                          setCheckAddError('');
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-all ${
                          checklistTab === 'packing'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Package className="h-3.5 w-3.5" />
                        Packing items ({checklistStats.donePacking}/{checklistStats.packing.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChecklistTab('task');
                          setCheckAddError('');
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-all ${
                          checklistTab === 'task'
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <ListChecks className="h-3.5 w-3.5" />
                        Pre-trip tasks ({checklistStats.doneTasks}/{checklistStats.tasks.length})
                      </button>
                    </div>

                    {/* Add form */}
                    <form onSubmit={handleAddChecklist} className="mb-4 space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={newCheckText}
                          onChange={(e) => {
                            setNewCheckText(e.target.value);
                            if (checkAddError) setCheckAddError('');
                          }}
                          placeholder={
                            checklistTab === 'packing'
                              ? 'Add packing item (e.g., Passport, Chargers)...'
                              : 'Add pre-trip task (e.g., Book airport cab)...'
                          }
                          aria-label={checklistTab === 'packing' ? 'New packing item' : 'New pre-trip task'}
                          className="planner-input min-w-0 flex-1 py-2 text-[13.5px]"
                        />
                        {checklistTab === 'packing' && (
                          <div className="flex gap-2">
                            <select
                              aria-label="Packing category"
                              value={newCheckCategory}
                              onChange={(e) =>
                                setNewCheckCategory(e.target.value as TripChecklistCategory)
                              }
                              className="planner-input min-w-0 flex-1 px-2.5 py-2 text-[13px] sm:w-[140px]"
                            >
                              {TRIP_CHECKLIST_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              aria-label="Item quantity"
                              value={newCheckQty}
                              onChange={(e) => setNewCheckQty(e.target.value)}
                              className="planner-input w-[72px] px-2.5 py-2 font-mono text-[13px] tabular-nums"
                              title="Quantity"
                            />
                          </div>
                        )}
                        <button type="submit" className="planner-btn planner-btn-primary shrink-0">
                          <Plus className="h-4 w-4" />
                          Add
                        </button>
                      </div>
                      {checkAddError && (
                        <p role="alert" className="text-[12px] font-medium text-[var(--semantic-danger-text)]">
                          {checkAddError}
                        </p>
                      )}
                    </form>

                    {/* Checklist items */}
                    {checklistTab === 'packing' ? (
                      checklistStats.packing.length === 0 ? (
                        <p className="py-6 text-center text-[13px] text-[var(--text-muted)]">
                          No packing items yet. Add essentials grouped by category above.
                        </p>
                      ) : (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                            <span>Packing progress</span>
                            <span className="font-mono tabular-nums">{checklistStats.pctPacking}%</span>
                          </div>
                          {groupedPackingItems.map(({ category, items }) => (
                            <div key={category}>
                              <p className="mb-1.5 text-[12px] font-semibold text-[var(--text-muted)]">
                                {category} ({items.filter((i) => i.done).length}/{items.length})
                              </p>
                              <ul className="divide-y divide-[var(--divider)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                                {items.map((item) => {
                                  const qty = getEffectiveChecklistQuantity(item);
                                  return (
                                    <li
                                      key={item.id}
                                      className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 sm:flex-nowrap"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          toggleTripChecklistItem(selectedTrip.id, item.id)
                                        }
                                        aria-label={
                                          item.done
                                            ? `Uncheck "${item.text}"`
                                            : `Check "${item.text}"`
                                        }
                                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                          item.done
                                            ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                                            : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-brand)]'
                                        }`}
                                      >
                                        {item.done && <Check className="h-3.5 w-3.5" />}
                                      </button>
                                      <div className="min-w-0 flex-1">
                                        <span
                                          className={`break-words text-[13.5px] ${
                                            item.done
                                              ? 'text-[var(--text-muted)] line-through'
                                              : 'text-[var(--text-primary)]'
                                          }`}
                                        >
                                          {item.text}
                                        </span>
                                        {qty > 1 && (
                                          <span className="ml-2 font-mono text-[11.5px] font-medium tabular-nums text-[var(--text-muted)]">
                                            ×{qty}
                                          </span>
                                        )}
                                      </div>
                                      <div className="ml-auto flex shrink-0 items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => openEditChecklistItem(item)}
                                          aria-label={`Edit ${item.text}`}
                                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                        {confirmDeleteCheckId === item.id ? (
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                deleteTripChecklistItem(selectedTrip.id, item.id);
                                                setConfirmDeleteCheckId(null);
                                              }}
                                              className="rounded-lg bg-[var(--semantic-danger-text)] px-2 py-1 text-[11px] font-medium text-white"
                                            >
                                              Delete
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteCheckId(null)}
                                              className="rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                                            >
                                              No
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteCheckId(item.id)}
                                            aria-label={`Delete ${item.text}`}
                                            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )
                    ) : checklistStats.tasks.length === 0 ? (
                      <p className="py-6 text-center text-[13px] text-[var(--text-muted)]">
                        No pre-trip tasks yet. Add bookings, visa reminders, or check-ins above.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                          <span>Pre-trip task progress</span>
                          <span className="font-mono tabular-nums">{checklistStats.pctTasks}%</span>
                        </div>
                        <ul className="divide-y divide-[var(--divider)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                          {checklistStats.tasks.map((item) => (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 sm:flex-nowrap"
                            >
                              <button
                                type="button"
                                onClick={() => toggleTripChecklistItem(selectedTrip.id, item.id)}
                                aria-label={
                                  item.done ? `Uncheck "${item.text}"` : `Check "${item.text}"`
                                }
                                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                                  item.done
                                    ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-brand)]'
                                }`}
                              >
                                {item.done && <Check className="h-3.5 w-3.5" />}
                              </button>
                              <span
                                className={`min-w-0 flex-1 break-words text-[13.5px] ${
                                  item.done
                                    ? 'text-[var(--text-muted)] line-through'
                                    : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {item.text}
                              </span>
                              <div className="ml-auto flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditChecklistItem(item)}
                                  aria-label={`Edit ${item.text}`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {confirmDeleteCheckId === item.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        deleteTripChecklistItem(selectedTrip.id, item.id);
                                        setConfirmDeleteCheckId(null);
                                      }}
                                      className="rounded-lg bg-[var(--semantic-danger-text)] px-2 py-1 text-[11px] font-medium text-white"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCheckId(null)}
                                      className="rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCheckId(item.id)}
                                    aria-label={`Delete ${item.text}`}
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </Card>
                )}

                {/* TAB 3: TRAVEL EXPENSES */}
                {detailTab === 'expenses' && (
                  <Card>
                    <CardHeader
                      title="Trip expenses"
                      subtitle="Track paid and unpaid costs in INR for this trip"
                      action={
                        <button
                          type="button"
                          onClick={openNewExpense}
                          className="planner-btn planner-btn-primary py-1.5 text-[12.5px]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add expense
                        </button>
                      }
                    />

                    {/* Over-budget alert */}
                    {expenseStats.isOverBudget && (
                      <div
                        role="alert"
                        className="mb-4 flex items-start gap-2.5 rounded-xl border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3.5 py-2.5 text-[13px] text-[var(--semantic-danger-text)]"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span className="min-w-0 break-words">
                          Over budget by{' '}
                          <strong className="font-mono tabular-nums">
                            {formatINR(Math.abs(expenseStats.remaining))}
                          </strong>
                          . Actual spending ({formatINR(expenseStats.actual)}) exceeds the estimated{' '}
                          {formatINR(selectedTrip.budget)} budget.
                        </span>
                      </div>
                    )}

                    {/* Unified 5-cell hairline KPI strip */}
                    <div className="mb-4 grid grid-cols-2 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] sm:grid-cols-3 lg:grid-cols-5">
                      <div className="px-3.5 py-3">
                        <p className="text-[11px] text-[var(--text-muted)]">Estimated</p>
                        <p className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {formatINR(selectedTrip.budget)}
                        </p>
                      </div>
                      <div className="border-l border-[var(--divider)] px-3.5 py-3">
                        <p className="text-[11px] text-[var(--text-muted)]">Actual</p>
                        <p className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {formatINR(expenseStats.actual)}
                        </p>
                      </div>
                      <div className="border-t border-[var(--divider)] px-3.5 py-3 sm:border-l sm:border-t-0">
                        <p className="text-[11px] text-[var(--text-muted)]">Remaining</p>
                        <p
                          className={`mt-0.5 font-mono text-[14px] font-semibold tabular-nums ${
                            expenseStats.remaining < 0
                              ? 'text-[var(--semantic-danger-text)]'
                              : 'text-[var(--semantic-success-text)]'
                          }`}
                        >
                          {formatINR(expenseStats.remaining)}
                        </p>
                      </div>
                      <div className="border-l border-t border-[var(--divider)] px-3.5 py-3 sm:border-l-0 lg:border-l lg:border-t-0">
                        <p className="text-[11px] text-[var(--text-muted)]">Paid</p>
                        <p className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-[var(--semantic-success-text)]">
                          {formatINR(expenseStats.paid)}
                        </p>
                      </div>
                      <div className="col-span-2 border-t border-[var(--divider)] px-3.5 py-3 sm:col-span-2 sm:border-l lg:col-span-1 lg:border-t-0">
                        <p className="text-[11px] text-[var(--text-muted)]">Unpaid</p>
                        <p className="mt-0.5 font-mono text-[14px] font-semibold tabular-nums text-[var(--semantic-warning-text)]">
                          {formatINR(expenseStats.unpaid)}
                        </p>
                      </div>
                    </div>

                    {/* Budget vs Actual Progress Bar */}
                    <div className="mb-5">
                      <div className="mb-1.5 flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                        <span>Budget used</span>
                        <span className="font-mono font-medium tabular-nums">
                          {expenseStats.pct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className="dashboard-bar-fill h-full rounded-full"
                          style={{
                            width: `${selectedTripBudgetBarWidth}%`,
                            backgroundColor: expenseStats.isOverBudget
                              ? 'var(--semantic-danger)'
                              : expenseStats.pct >= 80
                              ? 'var(--semantic-warning)'
                              : 'var(--accent-brand)',
                          }}
                        />
                      </div>
                    </div>

                    {/* Category Breakdown */}
                    {expenseStats.categoryRows.length > 0 && (
                      <div className="mb-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                        <p className="mb-3 text-[12.5px] font-semibold text-[var(--text-primary)]">
                          Category breakdown
                        </p>
                        <div className="space-y-2.5">
                          {expenseStats.categoryRows.map((row) => (
                            <div key={row.category}>
                              <div className="mb-1 flex items-center justify-between gap-2 text-[12.5px]">
                                <span className="text-[var(--text-secondary)]">{row.category}</span>
                                <span className="font-mono tabular-nums text-[var(--text-primary)]">
                                  {formatINR(row.amount)}{' '}
                                  <span className="text-[var(--text-muted)]">({row.share}%)</span>
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
                                <div
                                  className="dashboard-bar-fill h-full rounded-full bg-[var(--semantic-info)]"
                                  style={{ width: `${Math.min(100, row.share)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Expense Filters */}
                    {selectedTripExpenses.length > 0 && (
                      <div className="mb-4 flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
                          {(['all', 'paid', 'unpaid'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setExpensePaidFilter(opt)}
                              className={`rounded-lg px-3 py-1.5 text-[12px] font-medium capitalize transition-all ${
                                expensePaidFilter === opt
                                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                        <select
                          aria-label="Filter expenses by category"
                          value={expenseCategoryFilter}
                          onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                          className="planner-input ml-auto w-auto px-2.5 py-1.5 text-[12px]"
                        >
                          {expenseCategoryFilterOptions.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat === 'All' ? 'All categories' : cat}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Expense List */}
                    {selectedTripExpenses.length === 0 ? (
                      <EmptyState
                        compact
                        title="No expenses logged for this trip"
                        description="Record transport, stay, food, tickets, and shopping costs to compare against your budget."
                        actionLabel="Log first expense"
                        onAction={openNewExpense}
                      />
                    ) : filteredExpenses.length === 0 ? (
                      <p className="py-6 text-center text-[13px] text-[var(--text-muted)]">
                        No expenses match the selected filters.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--divider)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                        {filteredExpenses.map((exp) => (
                          <li
                            key={exp.id}
                            className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                <p className="break-words text-[14px] font-medium text-[var(--text-primary)]">
                                  {exp.title}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTravelExpense(exp.id, { isPaid: !exp.isPaid })
                                  }
                                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                    exp.isPaid
                                      ? 'bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)] hover:opacity-85'
                                      : 'bg-[var(--semantic-warning-soft)] text-[var(--semantic-warning-text)] hover:opacity-85'
                                  }`}
                                  title="Toggle Paid / Unpaid"
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      exp.isPaid
                                        ? 'bg-[var(--semantic-success)]'
                                        : 'bg-[var(--semantic-warning)]'
                                    }`}
                                  />
                                  {exp.isPaid ? 'Paid' : 'Unpaid'}
                                </button>
                              </div>
                              <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                                <span className="font-mono tabular-nums">
                                  {formatReadableDate(exp.date, true)}
                                </span>{' '}
                                · {exp.category}
                                {exp.notes ? ` · ${exp.notes}` : ''}
                              </p>
                            </div>

                            <div className="flex items-center justify-between gap-3 sm:justify-end">
                              <span className="font-mono text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                                {formatINR(exp.amount)}
                              </span>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditExpense(exp)}
                                  aria-label={`Edit expense ${exp.title}`}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {confirmDeleteExpenseId === exp.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        deleteTravelExpense(exp.id);
                                        setConfirmDeleteExpenseId(null);
                                      }}
                                      className="rounded-lg bg-[var(--semantic-danger-text)] px-2 py-1 text-[11px] font-medium text-white"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteExpenseId(null)}
                                      className="rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                                    >
                                      No
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteExpenseId(exp.id)}
                                    aria-label={`Delete expense ${exp.title}`}
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                )}
              </>
            ) : (
              <Card>
                <EmptyState
                  compact
                  title="Select a trip"
                  description="Choose a trip from the list to inspect its itinerary, checklist, and expenses."
                />
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Trip Modal */}
      <Modal
        open={tripModalOpen}
        title={editingTrip ? 'Edit trip' : 'Create trip'}
        onClose={() => setTripModalOpen(false)}
      >
        <form onSubmit={handleSaveTrip} className="space-y-4">
          <div>
            <label
              htmlFor="travel-trip-destination"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Destination
            </label>
            <input
              id="travel-trip-destination"
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="e.g., Goa, Ladakh, Kyoto"
              className="planner-input text-[14px]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="travel-trip-start"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Start date
                </label>
                {startDate && (
                  <button
                    type="button"
                    onClick={() => setStartDate('')}
                    className="text-[11px] text-[var(--text-muted)] hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                id="travel-trip-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="planner-input text-[13.5px]"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="travel-trip-end"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  End date
                </label>
                {endDate && (
                  <button
                    type="button"
                    onClick={() => setEndDate('')}
                    className="text-[11px] text-[var(--text-muted)] hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                id="travel-trip-end"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className="planner-input text-[13.5px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="travel-trip-budget"
                className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Estimated budget (₹ INR)
              </label>
              <input
                id="travel-trip-budget"
                type="number"
                min="0"
                step="0.01"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g., 25000.50"
                className="planner-input font-mono text-[14px] tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="travel-trip-status"
                className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Status
              </label>
              <select
                id="travel-trip-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TripItem['status'])}
                className="planner-input text-[14px]"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
              Accent color
            </span>
            <PastelColorPicker value={color} onChange={setColor} />
          </div>

          <div>
            <label
              htmlFor="travel-trip-notes"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Notes <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            </label>
            <textarea
              id="travel-trip-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bookings, travel companions, stay details..."
              className="planner-input text-[13.5px]"
            />
          </div>

          {tripError && (
            <p role="alert" className="text-[12.5px] font-medium text-[var(--semantic-danger-text)]">
              {tripError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--divider)] pt-4">
            <button
              type="button"
              onClick={() => setTripModalOpen(false)}
              className="planner-btn planner-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="planner-btn planner-btn-primary">
              {editingTrip ? 'Save changes' : 'Create trip'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Activity Modal */}
      <Modal
        open={activityModalOpen}
        title={editingActivity ? 'Edit activity' : 'Add itinerary activity'}
        onClose={() => setActivityModalOpen(false)}
      >
        <form onSubmit={handleSaveActivity} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {selectedTrip?.startDate && isValidISODate(selectedTrip.startDate) ? (
              <div>
                <label
                  htmlFor="travel-act-date"
                  className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Activity date
                </label>
                <input
                  id="travel-act-date"
                  type="date"
                  value={actDate}
                  min={selectedTrip.startDate}
                  max={
                    selectedTrip.endDate && isValidISODate(selectedTrip.endDate)
                      ? selectedTrip.endDate
                      : undefined
                  }
                  onChange={(e) => setActDate(e.target.value)}
                  className="planner-input text-[13.5px]"
                />
                {actDate && isValidISODate(actDate) && actDate >= selectedTrip.startDate && (
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    Day {getTripDayFromDate(selectedTrip.startDate, actDate)} ·{' '}
                    {formatCalendarDateWithWeekday(actDate)}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <label
                  htmlFor="travel-act-day"
                  className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Day number
                </label>
                <input
                  id="travel-act-day"
                  type="number"
                  min="1"
                  step="1"
                  value={actDay}
                  onChange={(e) => setActDay(e.target.value)}
                  className="planner-input font-mono text-[13.5px] tabular-nums"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="travel-act-time"
                className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Time
              </label>
              <input
                id="travel-act-time"
                type="time"
                value={actTime}
                onChange={(e) => setActTime(e.target.value)}
                className="planner-input text-[13.5px]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="travel-act-title"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Activity title
            </label>
            <input
              id="travel-act-title"
              type="text"
              value={actTitle}
              onChange={(e) => setActTitle(e.target.value)}
              placeholder="e.g., Check into hotel, Sunset beach walk"
              className="planner-input text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="travel-act-location"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Location <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            </label>
            <input
              id="travel-act-location"
              type="text"
              value={actLocation}
              onChange={(e) => setActLocation(e.target.value)}
              placeholder="e.g., Old Town, Terminal 2"
              className="planner-input text-[13.5px]"
            />
          </div>

          <div>
            <label
              htmlFor="travel-act-notes"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Notes <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            </label>
            <textarea
              id="travel-act-notes"
              rows={2}
              value={actNotes}
              onChange={(e) => setActNotes(e.target.value)}
              placeholder="Confirmation number or tips..."
              className="planner-input text-[13.5px]"
            />
          </div>

          {actError && (
            <p role="alert" className="text-[12.5px] font-medium text-[var(--semantic-danger-text)]">
              {actError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--divider)] pt-4">
            <button
              type="button"
              onClick={() => setActivityModalOpen(false)}
              className="planner-btn planner-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="planner-btn planner-btn-primary">
              {editingActivity ? 'Save activity' : 'Add activity'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Checklist Item Modal */}
      <Modal
        open={Boolean(editingCheckItem)}
        title="Edit checklist item"
        onClose={() => setEditingCheckItem(null)}
      >
        <form onSubmit={handleSaveChecklistEdit} className="space-y-4">
          <div>
            <label
              htmlFor="travel-check-text"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Item name
            </label>
            <input
              id="travel-check-text"
              type="text"
              value={editCheckText}
              onChange={(e) => setEditCheckText(e.target.value)}
              className="planner-input text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="travel-check-type"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              List type
            </label>
            <select
              id="travel-check-type"
              value={editCheckType}
              onChange={(e) => setEditCheckType(e.target.value as ChecklistSubTab)}
              className="planner-input text-[13.5px]"
            >
              <option value="packing">Packing item</option>
              <option value="task">Pre-trip task</option>
            </select>
          </div>

          {editCheckType === 'packing' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="travel-check-category"
                  className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Category
                </label>
                <select
                  id="travel-check-category"
                  value={editCheckCategory}
                  onChange={(e) => setEditCheckCategory(e.target.value as TripChecklistCategory)}
                  className="planner-input text-[13.5px]"
                >
                  {TRIP_CHECKLIST_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="travel-check-qty"
                  className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Quantity
                </label>
                <input
                  id="travel-check-qty"
                  type="number"
                  min="1"
                  step="1"
                  value={editCheckQty}
                  onChange={(e) => setEditCheckQty(e.target.value)}
                  className="planner-input font-mono text-[13.5px] tabular-nums"
                />
              </div>
            </div>
          )}

          {editCheckError && (
            <p role="alert" className="text-[12.5px] font-medium text-[var(--semantic-danger-text)]">
              {editCheckError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--divider)] pt-4">
            <button
              type="button"
              onClick={() => setEditingCheckItem(null)}
              className="planner-btn planner-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="planner-btn planner-btn-primary">
              Save item
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Travel Expense Modal */}
      <Modal
        open={expenseModalOpen}
        title={editingExpense ? 'Edit travel expense' : 'Add travel expense'}
        onClose={() => setExpenseModalOpen(false)}
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div>
            <label
              htmlFor="travel-exp-title"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Title
            </label>
            <input
              id="travel-exp-title"
              type="text"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="e.g., Flight tickets, Hotel deposit"
              className="planner-input text-[14px]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="travel-exp-amount"
                className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Amount (₹ INR)
              </label>
              <input
                id="travel-exp-amount"
                type="number"
                min="0"
                step="0.01"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder="0.00"
                className="planner-input font-mono text-[14px] tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="travel-exp-category"
                className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Category
              </label>
              <select
                id="travel-exp-category"
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value as TravelExpenseCategory)}
                className="planner-input text-[14px]"
              >
                {TRAVEL_EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="travel-exp-date"
                className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Expense date
              </label>
              <input
                id="travel-exp-date"
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="planner-input text-[13.5px]"
              />
            </div>

            <div>
              <span className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]">
                Payment status
              </span>
              <div className="grid h-[42px] grid-cols-2 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => setExpIsPaid(true)}
                  className={`rounded-lg text-[13px] font-medium transition-all ${
                    expIsPaid
                      ? 'bg-[var(--bg-surface)] text-[var(--semantic-success-text)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Paid
                </button>
                <button
                  type="button"
                  onClick={() => setExpIsPaid(false)}
                  className={`rounded-lg text-[13px] font-medium transition-all ${
                    !expIsPaid
                      ? 'bg-[var(--bg-surface)] text-[var(--semantic-warning-text)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Unpaid
                </button>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="travel-exp-notes"
              className="mb-1 block text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Notes <span className="font-normal text-[var(--text-muted)]">(optional)</span>
            </label>
            <textarea
              id="travel-exp-notes"
              rows={2}
              value={expNotes}
              onChange={(e) => setExpNotes(e.target.value)}
              placeholder="Receipt reference, split details, card used..."
              className="planner-input text-[13.5px]"
            />
          </div>

          {expError && (
            <p role="alert" className="text-[12.5px] font-medium text-[var(--semantic-danger-text)]">
              {expError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-[var(--divider)] pt-4">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="planner-btn planner-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="planner-btn planner-btn-primary">
              {editingExpense ? 'Save expense' : 'Add expense'}
            </button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}
