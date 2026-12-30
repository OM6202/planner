import { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  MapPin,
  Plane,
  Plus,
  Trash2,
} from 'lucide-react';
import type { CalendarEvent, TripItem } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  buildMonthGrid,
  formatReadableDate,
  formatTime12h,
  MONTHS_2027,
  WEEKDAYS_SHORT,
} from '../utils/dateUtils';
import { formatTripDatesLabel, isDateInTripRange, sortTripsByStartDate } from '../utils/travelUtils';
import { Card, CardHeader, EmptyState } from '../components/ui/Card';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';

export function CalendarView({
  onOpenNewEvent,
  onEditEvent,
}: {
  onOpenNewEvent: (defaultDate: string) => void;
  onEditEvent: (event: CalendarEvent) => void;
}) {
  const { state, todayISO, deleteEvent, toggleTask } = usePlanner();
  // Default to todayISO when inside 2027; otherwise start at January 2027 so selection stays inside the 2027 grid
  const isCurrentYear2027 = todayISO.startsWith('2027-');
  const todayMonthIndex = isCurrentYear2027
    ? Math.min(11, Math.max(0, Number(todayISO.slice(5, 7)) - 1))
    : 0;

  const [monthIndex, setMonthIndex] = useState(todayMonthIndex);
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    isCurrentYear2027 ? todayISO : '2027-01-01'
  );
  const year = 2027;

  const cells = useMemo(() => buildMonthGrid(year, monthIndex), [year, monthIndex]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of state.events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [state.events]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, typeof state.tasks>();
    for (const t of state.tasks) {
      const list = map.get(t.dueDate) ?? [];
      list.push(t);
      map.set(t.dueDate, list);
    }
    return map;
  }, [state.tasks]);

  const sortedTrips = useMemo(() => sortTripsByStartDate(state.trips), [state.trips]);

  const tripsByDate = useMemo(() => {
    const map = new Map<string, TripItem[]>();
    for (const cell of cells) {
      const matches = sortedTrips.filter((trip) =>
        isDateInTripRange(cell.isoDate, trip.startDate, trip.endDate)
      );
      if (matches.length > 0) {
        map.set(cell.isoDate, matches);
      }
    }
    return map;
  }, [cells, sortedTrips]);

  const selectedEvents = [...(eventsByDate.get(selectedDate) ?? [])].sort((a, b) =>
    a.startTime.localeCompare(b.startTime)
  );
  const selectedTasks = tasksByDate.get(selectedDate) ?? [];
  const selectedTrips = useMemo(
    () =>
      sortedTrips.filter((trip) =>
        isDateInTripRange(selectedDate, trip.startDate, trip.endDate)
      ),
    [sortedTrips, selectedDate]
  );

  const handlePrevMonth = () => setMonthIndex((prev) => (prev === 0 ? 11 : prev - 1));
  const handleNextMonth = () => setMonthIndex((prev) => (prev === 11 ? 0 : prev + 1));

  const handleJumpToday = () => {
    if (isCurrentYear2027) {
      setMonthIndex(todayMonthIndex);
      setSelectedDate(todayISO);
    } else {
      setMonthIndex(0);
      setSelectedDate('2027-01-01');
    }
  };

  const monthEventCount = useMemo(() => {
    const prefix = `2027-${String(monthIndex + 1).padStart(2, '0')}-`;
    return state.events.filter((e) => e.date.startsWith(prefix)).length;
  }, [state.events, monthIndex]);

  const monthHasTrip = (idx: number) => {
    const monthStart = `2027-${String(idx + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(2027, idx + 1, 0).getDate();
    const monthEnd = `2027-${String(idx + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return sortedTrips.some((trip) => {
      const s = trip.startDate || trip.endDate;
      const e = trip.endDate || trip.startDate;
      if (!s || !e) return false;
      return s <= monthEnd && e >= monthStart;
    });
  };

  const selectedSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedTrips.length > 0) {
      parts.push(`${selectedTrips.length} ${selectedTrips.length === 1 ? 'trip' : 'trips'}`);
    }
    if (selectedEvents.length > 0) {
      parts.push(`${selectedEvents.length} ${selectedEvents.length === 1 ? 'event' : 'events'}`);
    }
    if (selectedTasks.length > 0) {
      parts.push(`${selectedTasks.length} ${selectedTasks.length === 1 ? 'task' : 'tasks'}`);
    }
    return parts.length > 0 ? parts.join(' · ') : 'Open day';
  }, [selectedTrips.length, selectedEvents.length, selectedTasks.length]);

  return (
    <PageContainer size="wide">
      {/* Editorial Header */}
      <WorkspaceHeader
        editorial
        eyebrow="Full Year Planner · 2027"
        title={`${MONTHS_2027[monthIndex]} 2027`}
        description={`${monthEventCount} ${monthEventCount === 1 ? 'event' : 'events'} scheduled this month`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Month navigation"
              className="flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1"
            >
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                title="Previous month"
                className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="h-8 rounded-[var(--radius-sm)] px-3 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
              >
                {isCurrentYear2027 ? 'Today' : 'Jan 2027'}
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                title="Next month"
                className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onOpenNewEvent(selectedDate)}
              className="planner-btn planner-btn-primary h-10 px-4 text-[13.5px]"
            >
              <Plus className="h-4 w-4" />
              Add event
            </button>
          </div>
        }
      />

      {/* 12-Month Quick Navigation Strip */}
      <div
        role="tablist"
        aria-label="Months in 2027"
        className="flex gap-1 overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75 p-1"
      >
        {MONTHS_2027.map((name, idx) => {
          const active = idx === monthIndex;
          const prefix = `2027-${String(idx + 1).padStart(2, '0')}-`;
          const hasEvents = state.events.some((e) => e.date.startsWith(prefix));
          const hasTrips = monthHasTrip(idx);
          return (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMonthIndex(idx);
                setSelectedDate(`2027-${String(idx + 1).padStart(2, '0')}-01`);
              }}
              title={
                hasEvents && hasTrips
                  ? `${name} 2027 — has events and trips`
                  : hasEvents
                    ? `${name} 2027 — has events`
                    : hasTrips
                      ? `${name} 2027 — has trips`
                      : `${name} 2027`
              }
              className={`inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-[12.5px] font-medium transition-colors duration-[var(--duration-fast)] whitespace-nowrap ${
                active
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]/60 hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{name.slice(0, 3)}</span>
              {!active && (hasEvents || hasTrips) && (
                <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                  {hasEvents && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-brand)]" />}
                  {hasTrips && <span className="h-1.5 w-1.5 rounded-full bg-[var(--semantic-info)]" />}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Split: Calendar Grid + Selected Date Agenda */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="p-3 sm:p-5 xl:col-span-8">
          <div className="grid grid-cols-7 border-b border-[var(--border-hairline)] pb-2.5">
            {WEEKDAYS_SHORT.map((day) => (
              <div
                key={day}
                className="text-center text-[11.5px] font-medium tracking-wide text-[var(--text-muted)]"
              >
                {day}
              </div>
            ))}
          </div>

          <div
            key={`month-${monthIndex}`}
            className="view-enter mt-2 grid grid-cols-7 gap-1 sm:gap-1.5"
          >
            {cells.map((cell) => {
              const dayEvents = eventsByDate.get(cell.isoDate) ?? [];
              const dayTasks = tasksByDate.get(cell.isoDate) ?? [];
              const dayTrips = tripsByDate.get(cell.isoDate) ?? [];
              const isSelected = cell.isoDate === selectedDate;
              const isToday = cell.isoDate === todayISO;
              const totalChips = dayEvents.length + dayTrips.length;

              const cellSummaryParts = [formatReadableDate(cell.isoDate)];
              if (dayTrips.length > 0) {
                cellSummaryParts.push(`${dayTrips.length} ${dayTrips.length === 1 ? 'trip' : 'trips'}`);
              }
              if (dayEvents.length > 0) {
                cellSummaryParts.push(`${dayEvents.length} ${dayEvents.length === 1 ? 'event' : 'events'}`);
              }
              if (dayTasks.length > 0) {
                cellSummaryParts.push(`${dayTasks.length} ${dayTasks.length === 1 ? 'task' : 'tasks'}`);
              }

              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  onClick={() => setSelectedDate(cell.isoDate)}
                  aria-pressed={isSelected}
                  aria-label={cellSummaryParts.join(', ')}
                  className={`flex min-h-[60px] flex-col items-start rounded-[var(--radius-md)] border p-1.5 text-left transition-colors duration-[var(--duration-fast)] active:scale-[0.985] sm:min-h-[92px] sm:p-2 ${
                    isSelected
                      ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)]/55'
                      : dayTrips.length > 0
                        ? 'border-dashed border-[var(--semantic-info-border)] bg-[var(--semantic-info-soft)]/40 hover:bg-[var(--semantic-info-soft)]/70'
                        : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-canvas)]'
                  } ${!cell.inCurrentMonth ? 'opacity-40' : ''}`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <span
                      className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 font-mono text-[12px] font-semibold leading-none tabular-nums ${
                        isToday
                          ? 'bg-[var(--accent-brand)] text-white'
                          : isSelected
                            ? 'text-[var(--accent-brand-text)]'
                            : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {cell.day}
                    </span>

                    {dayTasks.length > 0 && (
                      <span
                        title={`${dayTasks.length} ${dayTasks.length === 1 ? 'task' : 'tasks'} due`}
                        className="hidden font-mono text-[10px] text-[var(--text-faint)] tabular-nums sm:inline"
                      >
                        {dayTasks.length}t
                      </span>
                    )}
                  </div>

                  <div className="mt-1.5 flex w-full flex-col gap-1 overflow-hidden">
                    {dayTrips.slice(0, 1).map((trip) => {
                      const st = PASTEL_STYLES[trip.color];
                      return (
                        <span
                          key={`trip-${trip.id}`}
                          className={`hidden items-center gap-1 truncate rounded-md border border-dashed px-1.5 py-0.5 text-[10.5px] font-medium sm:flex ${st.softBg} ${st.softText} ${st.borderSoft}`}
                          title={`Trip (read-only): ${trip.destination}`}
                        >
                          <Plane className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">{trip.destination}</span>
                        </span>
                      );
                    })}

                    {dayEvents.slice(0, dayTrips.length > 0 ? 1 : 2).map((ev) => {
                      const st = PASTEL_STYLES[ev.color];
                      return (
                        <span
                          key={ev.id}
                          className={`hidden truncate rounded-md px-1.5 py-0.5 text-[10.5px] font-medium sm:block ${st.softBg} ${st.softText}`}
                        >
                          {ev.title}
                        </span>
                      );
                    })}

                    {/* Compact indicators on mobile viewports */}
                    {(totalChips > 0 || dayTasks.length > 0) && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 sm:hidden" aria-hidden="true">
                        {dayTrips.slice(0, 1).map((trip) => (
                          <Plane
                            key={`trip-m-${trip.id}`}
                            className={`h-2.5 w-2.5 ${PASTEL_STYLES[trip.color].softText}`}
                          />
                        ))}
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span
                            key={ev.id}
                            className={`h-1.5 w-1.5 rounded-full ${PASTEL_STYLES[ev.color].dot}`}
                          />
                        ))}
                        {dayTasks.length > 0 && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[var(--text-faint)]" />
                        )}
                      </div>
                    )}

                    {totalChips > 2 && (
                      <span className="hidden font-mono text-[10px] font-medium text-[var(--text-muted)] tabular-nums sm:block">
                        +{totalChips - 2} more
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Selected Date Agenda Panel */}
        <Card className="flex flex-col xl:col-span-4">
          <CardHeader
            title={formatReadableDate(selectedDate)}
            subtitle={selectedSummary}
            action={
              <button
                type="button"
                onClick={() => onOpenNewEvent(selectedDate)}
                className="planner-btn planner-btn-secondary h-8 px-3 text-[12.5px]"
              >
                <Plus className="h-3.5 w-3.5" />
                Event
              </button>
            }
          />

          {selectedEvents.length === 0 && selectedTasks.length === 0 && selectedTrips.length === 0 ? (
            <EmptyState
              compact
              actionVariant="secondary"
              title="Open day"
              description="No events, trips, or tasks are planned for this date yet."
              actionLabel="Add an event"
              onAction={() => onOpenNewEvent(selectedDate)}
            />
          ) : (
            <div className="space-y-5">
              {selectedTrips.length > 0 && (
                <div>
                  <p className="mb-2 text-[12px] font-medium text-[var(--text-muted)]">
                    Trips (read-only)
                  </p>
                  <ul className="space-y-2">
                    {selectedTrips.map((trip) => {
                      const st = PASTEL_STYLES[trip.color];
                      return (
                        <li
                          key={trip.id}
                          className={`flex items-start gap-2.5 rounded-[var(--radius-md)] border border-dashed px-3 py-2.5 ${st.softBg} ${st.borderSoft}`}
                        >
                          <Plane
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${st.softText}`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className={`break-words text-[13.5px] font-semibold ${st.softText}`}>
                              {trip.destination}
                            </p>
                            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                              {formatTripDatesLabel(trip.startDate, trip.endDate)}
                              <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                                ·
                              </span>
                              {trip.status}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {selectedEvents.length > 0 && (
                <div>
                  <p className="mb-2 text-[12px] font-medium text-[var(--text-muted)]">Events</p>
                  <ul className="divide-y divide-[var(--divider)]">
                    {selectedEvents.map((ev) => {
                      const st = PASTEL_STYLES[ev.color];
                      return (
                        <li
                          key={ev.id}
                          className="group -mx-1.5 flex items-start gap-3 rounded-[var(--radius-md)] px-1.5 py-3 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-canvas)] first:pt-1.5 last:pb-1.5"
                        >
                          <span
                            className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${st.dot}`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-medium leading-snug text-[var(--text-primary)]">
                              {ev.title}
                            </p>
                            <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-[var(--text-muted)]">
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <Clock className="h-3 w-3 opacity-80" aria-hidden="true" />
                                {formatTime12h(ev.startTime)}
                                {ev.endTime ? ` – ${formatTime12h(ev.endTime)}` : ''}
                              </span>
                              <span className="text-[var(--text-separator)]" aria-hidden="true">
                                ·
                              </span>
                              <span>{ev.category}</span>
                            </p>
                            {ev.location && (
                              <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-[var(--text-muted)]">
                                <MapPin className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                                <span className="truncate">{ev.location}</span>
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-65 sm:transition-opacity sm:duration-[var(--duration-fast)] sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => onEditEvent(ev)}
                              aria-label={`Edit ${ev.title}`}
                              title="Edit event"
                              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteEvent(ev.id)}
                              aria-label={`Delete ${ev.title}`}
                              title="Delete event"
                              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)] active:scale-[0.96]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {selectedTasks.length > 0 && (
                <div>
                  <p className="mb-2 text-[12px] font-medium text-[var(--text-muted)]">Tasks due</p>
                  <ul className="divide-y divide-[var(--divider)]">
                    {selectedTasks.map((t) => (
                      <li key={t.id} className="flex items-start justify-between gap-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => toggleTask(t.id)}
                          aria-label={t.completed ? `Mark "${t.title}" active` : `Complete "${t.title}"`}
                          className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                        >
                          <span
                            className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors duration-[var(--duration-fast)] ${
                              t.completed
                                ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                                : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                            }`}
                          >
                            {t.completed && <Check className="h-3 w-3" />}
                          </span>
                          <span
                            className={`text-[13.5px] font-medium leading-snug ${
                              t.completed
                                ? 'text-[var(--text-muted)] line-through'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {t.title}
                          </span>
                        </button>
                        <span className="mt-0.5 shrink-0 text-[11.5px] text-[var(--text-muted)]">
                          {t.priority}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </PageContainer>
  );
}
