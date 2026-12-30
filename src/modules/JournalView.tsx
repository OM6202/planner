import { useMemo, useState } from 'react';
import { CalendarDays, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { JournalEntry, PastelColor } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import { formatReadableDate } from '../utils/dateUtils';
import { Card, CardHeader, EmptyState } from '../components/ui/Card';

const MOODS: Array<{ value: JournalEntry['mood']; color: PastelColor; desc: string }> = [
  { value: 'Calm', color: 'mint', desc: 'Grounded and steady' },
  { value: 'Energized', color: 'sky', desc: 'Focused and motivated' },
  { value: 'Grateful', color: 'pink', desc: 'Warm and appreciative' },
  { value: 'Reflective', color: 'lavender', desc: 'Thoughtful and observant' },
  { value: 'Tired', color: 'honey', desc: 'Ready for quiet rest' },
];

const MOOD_COLOR_MAP = Object.fromEntries(MOODS.map((m) => [m.value, m.color])) as Record<
  JournalEntry['mood'],
  PastelColor
>;

export function JournalView() {
  const { state, todayISO, addJournalEntry, updateJournalEntry, deleteJournalEntry } = usePlanner();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(todayISO);
  const [mood, setMood] = useState<JournalEntry['mood']>('Calm');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [gratitude, setGratitude] = useState('');
  const [highlight, setHighlight] = useState('');
  const [intention, setIntention] = useState('');
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [moodFilter, setMoodFilter] = useState<'All' | JournalEntry['mood']>('All');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resetForm = (nextDate = todayISO) => {
    setEditingId(null);
    setDate(nextDate);
    setMood('Calm');
    setTitle('');
    setBody('');
    setGratitude('');
    setHighlight('');
    setIntention('');
    setError('');
  };

  const loadEntryForEdit = (entry: JournalEntry) => {
    setEditingId(entry.id);
    setDate(entry.date);
    setMood(entry.mood);
    setTitle(entry.title);
    setBody(entry.body);
    setGratitude(entry.gratitude ?? '');
    setHighlight(entry.highlight ?? '');
    setIntention(entry.intention ?? '');
    setError('');
    setStatusMessage('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Please choose a date for your journal entry.');
      return;
    }
    if (!title.trim() && !body.trim()) {
      setError('Add a title or write a short reflection before saving.');
      return;
    }

    const payload = {
      date,
      mood,
      title: title.trim() || `Journal entry · ${formatReadableDate(date, false)}`,
      body: body.trim(),
      gratitude: gratitude.trim() || undefined,
      highlight: highlight.trim() || undefined,
      intention: intention.trim() || undefined,
    };

    if (editingId) {
      updateJournalEntry(editingId, payload);
      setStatusMessage('Journal entry updated.');
    } else {
      addJournalEntry(payload);
      setStatusMessage('Journal entry saved.');
    }
    resetForm(todayISO);
    window.setTimeout(() => setStatusMessage(''), 2500);
  };

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...state.journalEntries]
      .filter((j) => {
        if (moodFilter !== 'All' && j.mood !== moodFilter) return false;
        if (!q) return true;
        return (
          j.title.toLowerCase().includes(q) ||
          j.body.toLowerCase().includes(q) ||
          j.date.includes(q) ||
          (j.gratitude ?? '').toLowerCase().includes(q) ||
          (j.highlight ?? '').toLowerCase().includes(q) ||
          (j.intention ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.journalEntries, search, moodFilter]);

  const moodCounts = useMemo(() => {
    const counts: Record<JournalEntry['mood'], number> = {
      Calm: 0,
      Energized: 0,
      Grateful: 0,
      Reflective: 0,
      Tired: 0,
    };
    state.journalEntries.forEach((j) => {
      counts[j.mood] = (counts[j.mood] ?? 0) + 1;
    });
    return counts;
  }, [state.journalEntries]);

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 view-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            Journal
          </h1>
          <p className="mt-0.5 text-[14px] text-[#7B758A] dark:text-[#8E89A3]">
            {state.journalEntries.length} reflection{state.journalEntries.length === 1 ? '' : 's'} · Track daily moods, gratitude, and intentions
          </p>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={() => resetForm(todayISO)}
            className="flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3.5 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            New entry
          </button>
        )}
      </div>

      {/* Mood Summary Bar */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Mood check-in history
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMoodFilter('All')}
              className={`rounded-xl px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                moodFilter === 'All'
                  ? 'bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]'
                  : 'text-[#7B758A] hover:bg-[#F2F0EA] dark:text-[#8E89A3] dark:hover:bg-[#242736]'
              }`}
            >
              All ({state.journalEntries.length})
            </button>
            {MOODS.map((m) => {
              const style = PASTEL_STYLES[m.color];
              const active = moodFilter === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMoodFilter(m.value)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? `${style.softBg} ${style.softText} ${style.borderSoft}`
                      : 'border-transparent text-[#7B758A] hover:bg-[#F2F0EA] dark:text-[#8E89A3] dark:hover:bg-[#242736]'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                  {m.value}
                  <span className="font-mono text-[11px] tabular-nums opacity-75">
                    {moodCounts[m.value]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Entry Editor */}
        <Card className="lg:col-span-5">
          <CardHeader
            title={editingId ? 'Edit journal entry' : 'Write today’s reflection'}
            subtitle={editingId ? `Editing ${formatReadableDate(date)}` : 'Choose a date and capture how the day felt'}
          />

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <p className="rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3 py-2 text-[12px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]">
                {error}
              </p>
            )}
            {statusMessage && (
              <p className="rounded-xl border border-[#C6E8D9] bg-[#E3F4EC] px-3 py-2 text-[12px] text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]">
                {statusMessage}
              </p>
            )}

            <div>
              <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                Entry date
              </label>
              <div className="relative mt-1">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-2 pl-9 pr-3 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
              </div>
            </div>

            <div>
              <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                How are you feeling?
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {MOODS.map((m) => {
                  const style = PASTEL_STYLES[m.color];
                  const active = mood === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setMood(m.value)}
                      title={m.desc}
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                        active
                          ? `${style.softBg} ${style.softText} ${style.borderSoft}`
                          : 'border-[#E6E2D8] text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                      {m.value}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                Entry title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., A steady, unhurried Tuesday"
                className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[14px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>

            <div>
              <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                Journal reflection
              </label>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="What stayed on your mind today?"
                className="mt-1 w-full resize-none rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] leading-relaxed text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>

            <div className="space-y-3 border-t border-[#ECE8DF] pt-3 dark:border-[#2C2F40]">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                Daily reflection prompts (optional)
              </p>
              <input
                type="text"
                value={gratitude}
                onChange={(e) => setGratitude(e.target.value)}
                placeholder="One thing I’m grateful for..."
                className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
              <input
                type="text"
                value={highlight}
                onChange={(e) => setHighlight(e.target.value)}
                placeholder="Today’s highlight..."
                className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
              <input
                type="text"
                value={intention}
                onChange={(e) => setIntention(e.target.value)}
                placeholder="Intention for tomorrow..."
                className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetForm(todayISO)}
                  className="rounded-xl border border-[#E6E2D8] px-4 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className="flex-1 rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0]"
              >
                {editingId ? 'Save changes' : 'Save entry'}
              </button>
            </div>
          </form>
        </Card>

        {/* Past Entries */}
        <div className="space-y-4 lg:col-span-7">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search past entries, dates, or reflections..."
              className="w-full rounded-xl border border-[#E6E2D8] bg-white py-2.5 pl-10 pr-4 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
            />
          </div>

          {filteredEntries.length === 0 ? (
            <Card>
              <EmptyState
                title={state.journalEntries.length === 0 ? 'Your journal is waiting' : 'No matching entries'}
                description={
                  state.journalEntries.length === 0
                    ? 'Write your first reflection on the left to start tracking moods and highlights.'
                    : 'Try clearing your search or selecting another mood filter.'
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredEntries.map((entry) => {
                const style = PASTEL_STYLES[MOOD_COLOR_MAP[entry.mood] ?? 'lavender'];
                const isEditing = editingId === entry.id;
                return (
                  <Card
                    key={entry.id}
                    className={isEditing ? 'ring-2 ring-[#735BC4]/30' : ''}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[12px]">
                          <span className="font-mono tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                            {formatReadableDate(entry.date)}
                          </span>
                          <span className="text-[#CBC5B7] dark:text-[#3A3D52]">·</span>
                          <span className={`font-medium ${style.softText}`}>{entry.mood}</span>
                        </div>
                        <h3 className="mt-1 text-[17px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
                          {entry.title}
                        </h3>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {confirmDeleteId === entry.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                deleteJournalEntry(entry.id);
                                if (editingId === entry.id) resetForm(todayISO);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-[#A13E65] px-2.5 py-1 text-[11px] font-medium text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-2 py-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => loadEntryForEdit(entry)}
                              aria-label={`Edit ${entry.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              aria-label={`Delete ${entry.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {entry.body && (
                      <p className="mt-2.5 whitespace-pre-wrap text-[14px] leading-relaxed text-[#454055] dark:text-[#CEC9DB]">
                        {entry.body}
                      </p>
                    )}

                    {(entry.gratitude || entry.highlight || entry.intention) && (
                      <dl className="mt-4 grid grid-cols-1 gap-2.5 border-t border-[#ECE8DF] pt-3.5 dark:border-[#2C2F40] sm:grid-cols-3">
                        {entry.gratitude && (
                          <div>
                            <dt className="text-[11px] font-medium uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                              Grateful for
                            </dt>
                            <dd className="mt-0.5 text-[12px] text-[#3F3A4D] dark:text-[#D5D1E0]">
                              {entry.gratitude}
                            </dd>
                          </div>
                        )}
                        {entry.highlight && (
                          <div>
                            <dt className="text-[11px] font-medium uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                              Highlight
                            </dt>
                            <dd className="mt-0.5 text-[12px] text-[#3F3A4D] dark:text-[#D5D1E0]">
                              {entry.highlight}
                            </dd>
                          </div>
                        )}
                        {entry.intention && (
                          <div>
                            <dt className="text-[11px] font-medium uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                              Next intention
                            </dt>
                            <dd className="mt-0.5 text-[12px] text-[#3F3A4D] dark:text-[#D5D1E0]">
                              {entry.intention}
                            </dd>
                          </div>
                        )}
                      </dl>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
