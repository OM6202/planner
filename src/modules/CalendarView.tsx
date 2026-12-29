import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Edit3, Plane, Plus, Trash2 } from 'lucide-react';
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

export function CalendarView({
  onOpenNewEvent,
  onEditEvent,
}: {
  onOpenNewEvent: (defaultDate: string) => void;
  onEditEvent: (event: CalendarEvent) => void;
}) {
  const { state, todayISO, deleteEvent, toggleTask } = usePlanner();
  // Default strictly to 2027 calendar (January 2027)
  const [monthIndex, setMonthIndex] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string>('2027-01-01');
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

  const selectedEvents = (eventsByDate.get(selectedDate) ?? []).sort((a, b) =>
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

  return (
    <div className="view-enter mx-auto max-w-[1260px] space-y-6">
      {/* Header & Month Strip */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[12.5px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
            Full Year Planner · 2027
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            {MONTHS_2027[monthIndex]} 2027
          </h1>
          <p className="mt-0.5 text-[13.5px] text-[#5B556B] dark:text-[#B8B3C8]">
            {monthEventCount} {monthEventCount === 1 ? 'event' : 'events'} scheduled this month
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Previous month"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setMonthIndex(0);
              setSelectedDate('2027-01-01');
            }}
            className="h-10 rounded-xl border border-[#E6E2D8] bg-white px-3.5 text-[13px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] whitespace-nowrap dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
          >
            Jan 2027
          </button>
          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Next month"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onOpenNewEvent(selectedDate)}
            className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#3F7FB8] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#336B9E] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add event
          </button>
        </div>
      </div>

      {/* Interactive 12-Month Quick Picker */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {MONTHS_2027.map((name, idx) => {
          const active = idx === monthIndex;
          const prefix = `2027-${String(idx + 1).padStart(2, '0')}-`;
          const hasEvents = state.events.some((e) => e.date.startsWith(prefix));
          const hasTrips = monthHasTrip(idx);
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                setMonthIndex(idx);
                setSelectedDate(`2027-${String(idx + 1).padStart(2, '0')}-01`);
              }}
              className={`relative shrink-0 rounded-xl px-3 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                  : 'text-[#5B556B] hover:bg-[#EFECE4] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
              }`}
            >
              {name.slice(0, 3)}
              {hasEvents && !active && (
                <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[#735BC4] align-middle" />
              )}
              {hasTrips && !active && (
                <span
                  title="Includes a planned trip"
                  className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-[#3F7FB8] align-middle"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Main Grid: Calendar + Selected Date Panel */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="p-3 sm:p-5 xl:col-span-8">
          <div className="grid grid-cols-7 border-b border-[#EFECE4] pb-2.5 dark:border-[#262939]">
            {WEEKDAYS_SHORT.map((day) => (
              <div
                key={day}
                className="text-center text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]"
              >
                {day}
              </div>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1 sm:gap-1.5">
            {cells.map((cell) => {
              const dayEvents = eventsByDate.get(cell.isoDate) ?? [];
              const dayTasks = tasksByDate.get(cell.isoDate) ?? [];
              const dayTrips = tripsByDate.get(cell.isoDate) ?? [];
              const isSelected = cell.isoDate === selectedDate;
              const isToday = cell.isoDate === todayISO;

              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  onClick={() => setSelectedDate(cell.isoDate)}
                  className={`flex min-h-[68px] flex-col items-start rounded-xl border p-1.5 text-left transition-colors sm:min-h-[86px] sm:p-2 ${
                    isSelected
                      ? 'border-[#735BC4] bg-[#EFEBF9]/70 dark:border-[#9E8CE8] dark:bg-[#2A2542]/70'
                      : dayTrips.length > 0
                        ? 'border-dashed border-[#A9C7E3] bg-[#F2F8FD]/50 hover:bg-[#EBF4FC] dark:border-[#345170] dark:bg-[#192432]/40 dark:hover:bg-[#1E2E3F]'
                        : 'border-transparent hover:bg-[#F5F3ED] dark:hover:bg-[#242736]'
                  } ${!cell.inCurrentMonth ? 'opacity-40' : ''}`}
                >
                  <span
                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-lg px-1 font-mono text-[12px] font-semibold tabular-nums ${
                      isToday
                        ? 'bg-[#735BC4] text-white'
                        : isSelected
                          ? 'text-[#4C3696] dark:text-[#DCD3FC]'
                          : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                    }`}
                  >
                    {cell.day}
                  </span>

                  <div className="mt-1 flex w-full flex-col gap-1 overflow-hidden">
                    {dayTrips.slice(0, 1).map((trip) => {
                      const st = PASTEL_STYLES[trip.color];
                      return (
                        <span
                          key={`trip-${trip.id}`}
                          className={`hidden items-center gap-1 truncate rounded-md border border-dashed px-1.5 py-0.5 text-[10px] font-medium sm:flex ${st.softBg} ${st.softText} ${st.borderSoft}`}
                          title={`Trip (read-only): ${trip.destination}`}
                        >
                          <Plane className="h-2.5 w-2.5 shrink-0" />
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
                    {/* Compact dots on mobile */}
                    {(dayEvents.length > 0 || dayTasks.length > 0 || dayTrips.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1 sm:hidden">
                        {dayTrips.slice(0, 1).map((trip) => (
                          <Plane
                            key={`trip-m-${trip.id}`}
                            className={`h-2.5 w-2.5 ${PASTEL_STYLES[trip.color].softText}`}
                          />
                        ))}
                        {dayEvents.slice(0, 3).map((ev) => (
                          <span key={ev.id} className={`h-1.5 w-1.5 rounded-full ${PASTEL_STYLES[ev.color].dot}`} />
                        ))}
                        {dayTasks.length > 0 && (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#7B758A]" />
                        )}
                      </div>
                    )}
                    {dayEvents.length + dayTrips.length > 2 && (
                      <span className="hidden text-[10px] font-medium text-[#7B758A] sm:block dark:text-[#8E89A3]">
                        +{dayEvents.length + dayTrips.length - 2} more
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Selected Date Agenda Panel */}
        <Card className="xl:col-span-4">
          <CardHeader
            title={formatReadableDate(selectedDate)}
            subtitle="Events & scheduled tasks"
            action={
              <button
                type="button"
                onClick={() => onOpenNewEvent(selectedDate)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#E5F1FA] px-3 py-1.5 text-[12.5px] font-medium text-[#2D679B] transition-colors hover:bg-[#D5E8F7] dark:bg-[#1E2E3F] dark:text-[#A9D1F5]"
              >
                <Plus className="h-3.5 w-3.5" />
                Event
              </button>
            }
          />

          {selectedEvents.length === 0 && selectedTasks.length === 0 && selectedTrips.length === 0 ? (
            <EmptyState
              title="Open day"
              description="No events, trips, or tasks are planned for this date yet."
              actionLabel="Add an event"
              onAction={() => onOpenNewEvent(selectedDate)}
            />
          ) : (
            <div className="space-y-5">
              {selectedTrips.length > 0 && (
                <div>
                  <p className="mb-2 text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                    Trips (read-only)
                  </p>
                  <ul className="space-y-2">
                    {selectedTrips.map((trip) => {
                      const st = PASTEL_STYLES[trip.color];
                      return (
                        <li
                          key={trip.id}
                          className={`flex items-start gap-2.5 rounded-xl border border-dashed px-3 py-2.5 ${st.softBg} ${st.borderSoft}`}
                        >
                          <Plane className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${st.softText}`} />
                          <div className="min-w-0 flex-1">
                            <p className={`break-words text-[13.5px] font-semibold ${st.softText}`}>
                              {trip.destination}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-[#5B556B] dark:text-[#B8B3C8]">
                              {formatTripDatesLabel(trip.startDate, trip.endDate)} · {trip.status}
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
                  <p className="mb-2 text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                    Events
                  </p>
                  <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
                    {selectedEvents.map((ev) => {
                      const st = PASTEL_STYLES[ev.color];
                      return (
                        <li key={ev.id} className="group flex items-start gap-3 py-3 first:pt-1">
                          <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${st.dot}`} />
                          <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                              {ev.title}
                            </p>
                            <p className="mt-0.5 font-mono text-[12px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                              {formatTime12h(ev.startTime)}
                              {ev.endTime ? ` – ${formatTime12h(ev.endTime)}` : ''}
                            </p>
                            <p className="mt-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                              {ev.category}
                              {ev.location ? ` · ${ev.location}` : ''}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEditEvent(ev)}
                              aria-label={`Edit ${ev.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteEvent(ev.id)}
                              aria-label={`Delete ${ev.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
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
                  <p className="mb-2 text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                    Tasks due
                  </p>
                  <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
                    {selectedTasks.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => toggleTask(t.id)}
                          className={`text-left text-[13.5px] font-medium ${
                            t.completed
                              ? 'text-[#8E889D] line-through'
                              : 'text-[#1E1B2E] hover:text-[#735BC4] dark:text-[#F2F0F7]'
                          }`}
                        >
                          {t.title}
                        </button>
                        <span className="shrink-0 text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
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
    </div>
  );
}
