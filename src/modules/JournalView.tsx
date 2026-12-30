import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { JournalEntry, PastelColor } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import { addDaysISO, formatReadableDate } from '../utils/dateUtils';
import { Card, EmptyState } from '../components/ui/Card';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';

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
  const [showPrompts, setShowPrompts] = useState(false);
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
    setShowPrompts(false);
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
    setShowPrompts(Boolean(entry.gratitude || entry.highlight || entry.intention));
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

  const totalEntries = state.journalEntries.length;
  const activeMoodMeta = MOODS.find((m) => m.value === mood) ?? MOODS[0];
  const activeMoodStyle = PASTEL_STYLES[activeMoodMeta.color];
  const hasFilters = Boolean(search.trim()) || moodFilter !== 'All';

  const shiftDate = (delta: number) => {
    const base = date || todayISO;
    setDate(addDaysISO(base, delta));
  };

  return (
    <PageContainer size="wide">
      <WorkspaceHeader
        editorial
        eyebrow="Private Reflections"
        title="Journal"
        description={`${totalEntries} ${totalEntries === 1 ? 'entry' : 'entries'} · Calm reflections, mood check-ins, and daily intentions.`}
        action={
          editingId ? (
            <button
              type="button"
              onClick={() => resetForm(todayISO)}
              className="planner-btn planner-btn-secondary whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              New entry
            </button>
          ) : undefined
        }
      />

      {/* Scannable Mood History & Filter Strip */}
      <section aria-label="Mood history" className="planner-card overflow-hidden p-0">
        {totalEntries > 0 && (
          <div className="flex h-2 w-full overflow-hidden bg-[var(--bg-subtle)]" aria-hidden="true">
            {MOODS.map((m) => {
              const count = moodCounts[m.value];
              if (count === 0) return null;
              const style = PASTEL_STYLES[m.color];
              const pct = (count / totalEntries) * 100;
              return (
                <div
                  key={m.value}
                  style={{ width: `${pct}%`, backgroundColor: style.barHex }}
                  className="h-full transition-all duration-300"
                  title={`${m.value}: ${count}`}
                />
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <p className="text-[12.5px] font-medium text-[var(--text-muted)]">Mood history</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMoodFilter('All')}
              aria-pressed={moodFilter === 'All'}
              className={`rounded-[var(--radius-sm)] border px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                moodFilter === 'All'
                  ? 'border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              All <span className="ml-1 font-mono text-[11px] tabular-nums opacity-75">{totalEntries}</span>
            </button>
            {MOODS.map((m) => {
              const style = PASTEL_STYLES[m.color];
              const active = moodFilter === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMoodFilter(m.value)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? `${style.softBg} ${style.softText} ${style.borderSoft}`
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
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
      </section>

      {/* Main Two-Column Calm Writing Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Distraction-Free Entry Composer */}
        <Card className="self-start overflow-hidden p-0 lg:sticky lg:top-20 lg:col-span-5">
          <div
            className="h-[3px] w-full transition-colors duration-300"
            style={{ backgroundColor: activeMoodStyle.barHex }}
          />

          <form onSubmit={handleSubmit} className="space-y-4.5 p-5 sm:p-6">
            <div>
              <h2 className="font-editorial text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
                {editingId ? 'Edit reflection' : 'Write reflection'}
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                {editingId
                  ? `Updating ${formatReadableDate(date)}`
                  : 'Private to your journal · Take a quiet moment.'}
              </p>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3.5 py-2 text-[12.5px] text-[var(--semantic-danger-text)]"
              >
                {error}
              </p>
            )}
            {statusMessage && (
              <p
                role="status"
                className="rounded-[var(--radius-md)] border border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] px-3.5 py-2 text-[12.5px] text-[var(--semantic-success-text)]"
              >
                {statusMessage}
              </p>
            )}

            {/* Date Navigation */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="journal-date"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Date
                </label>
                {date !== todayISO && (
                  <button
                    type="button"
                    onClick={() => setDate(todayISO)}
                    className="text-[12px] font-medium text-[var(--accent-brand-text)] hover:underline"
                  >
                    Today
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftDate(-1)}
                  aria-label="Previous day"
                  className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <input
                  id="journal-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="planner-input h-[38px] py-0 font-mono text-[13px] tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => shiftDate(1)}
                  aria-label="Next day"
                  className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Simplified Mood Selector */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <p className="text-[12px] font-medium text-[var(--text-secondary)]">Mood</p>
                <span className="text-[11.5px] text-[var(--text-muted)]">{activeMoodMeta.desc}</span>
              </div>
              <div
                role="group"
                aria-label="Select mood"
                className="grid grid-cols-3 gap-1.5 sm:grid-cols-5"
              >
                {MOODS.map((m) => {
                  const style = PASTEL_STYLES[m.color];
                  const active = mood === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setMood(m.value)}
                      aria-pressed={active}
                      title={m.desc}
                      className={`flex flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border px-2 py-2 text-[11.5px] font-medium transition-all duration-150 active:scale-[0.97] ${
                        active
                          ? `${style.softBg} ${style.softText} ${style.borderSoft}`
                          : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full ${style.dot}`} />
                      <span className="truncate">{m.value}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quiet Writing Surface */}
            <div className="space-y-3 border-t border-[var(--divider)] pt-4">
              <div>
                <label htmlFor="journal-title" className="sr-only">
                  Entry title
                </label>
                <input
                  id="journal-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Title your day..."
                  className="font-editorial w-full border-b border-[var(--divider)] bg-transparent pb-2 text-[19px] font-semibold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent-brand)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="journal-body" className="sr-only">
                  Journal reflection
                </label>
                <textarea
                  id="journal-body"
                  rows={6}
                  value={body}
                  onChange={(e) => {
                    setBody(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="What stayed on your mind today?"
                  className="planner-input min-h-[144px] resize-y bg-[var(--bg-canvas)]/70 leading-[1.68]"
                />
              </div>
            </div>

            {/* Collapsible Optional Daily Prompts */}
            <div className="border-t border-[var(--divider)] pt-3">
              <button
                type="button"
                onClick={() => setShowPrompts((prev) => !prev)}
                aria-expanded={showPrompts}
                className="flex w-full items-center justify-between py-1 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
              >
                <span>
                  Optional prompts{' '}
                  <span className="font-normal text-[var(--text-muted)]">
                    (gratitude, highlight, intention)
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 ${
                    showPrompts ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showPrompts && (
                <div className="mt-3 space-y-2.5">
                  <div>
                    <label htmlFor="journal-gratitude" className="sr-only">
                      One thing I’m grateful for
                    </label>
                    <input
                      id="journal-gratitude"
                      type="text"
                      value={gratitude}
                      onChange={(e) => setGratitude(e.target.value)}
                      placeholder="One thing I’m grateful for..."
                      className="planner-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="journal-highlight" className="sr-only">
                      Today’s highlight
                    </label>
                    <input
                      id="journal-highlight"
                      type="text"
                      value={highlight}
                      onChange={(e) => setHighlight(e.target.value)}
                      placeholder="Today’s highlight..."
                      className="planner-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="journal-intention" className="sr-only">
                      Intention for tomorrow
                    </label>
                    <input
                      id="journal-intention"
                      type="text"
                      value={intention}
                      onChange={(e) => setIntention(e.target.value)}
                      placeholder="Intention for tomorrow..."
                      className="planner-input"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
              {editingId && (
                <button
                  type="button"
                  onClick={() => resetForm(todayISO)}
                  className="planner-btn planner-btn-secondary"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                className={`planner-btn planner-btn-primary ${editingId ? '' : 'w-full'}`}
              >
                {editingId ? 'Save changes' : 'Save entry'}
              </button>
            </div>
          </form>
        </Card>

        {/* Right: Searchable Journal Entries Timeline */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search journal entries"
                placeholder="Search entries, dates, or prompts..."
                className="planner-input pl-10 pr-9"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {hasFilters && (
              <div className="flex shrink-0 items-center justify-between gap-2 text-[12px] text-[var(--text-muted)] sm:justify-end">
                <span className="font-mono tabular-nums">
                  {filteredEntries.length} / {totalEntries}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setMoodFilter('All');
                  }}
                  className="font-medium text-[var(--accent-brand-text)] hover:underline whitespace-nowrap"
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>

          {filteredEntries.length === 0 ? (
            <Card>
              <EmptyState
                compact
                actionVariant="secondary"
                title={totalEntries === 0 ? 'Your journal is waiting' : 'No matching entries'}
                description={
                  totalEntries === 0
                    ? 'Write your first reflection in the editor to begin tracking moods and highlights.'
                    : 'Try clearing your search or selecting another mood filter.'
                }
                actionLabel={hasFilters ? 'Clear filters' : undefined}
                onAction={
                  hasFilters
                    ? () => {
                        setSearch('');
                        setMoodFilter('All');
                      }
                    : undefined
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredEntries.map((entry) => {
                const style = PASTEL_STYLES[MOOD_COLOR_MAP[entry.mood] ?? 'lavender'];
                const isEditing = editingId === entry.id;
                const isToday = entry.date === todayISO;
                return (
                  <article
                    key={entry.id}
                    className={`planner-card group overflow-hidden border-l-[3px] p-5 transition-shadow hover:shadow-[var(--shadow-popover)] sm:p-6 ${
                      isEditing ? 'ring-2 ring-[var(--accent-brand)]/25' : ''
                    }`}
                    style={{ borderLeftColor: style.barHex }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-y-0.5 text-[12px] text-[var(--text-muted)]">
                          <span className="font-mono tabular-nums">
                            {isToday ? `Today · ${formatReadableDate(entry.date, false)}` : formatReadableDate(entry.date)}
                          </span>
                          <span className="mx-1.5 text-[var(--text-separator)]" aria-hidden="true">
                            ·
                          </span>
                          <span className={`inline-flex items-center gap-1.5 font-medium ${style.softText}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
                            {entry.mood}
                          </span>
                        </div>
                        <h3 className="font-editorial mt-1.5 text-[19px] font-semibold leading-snug tracking-tight text-[var(--text-primary)]">
                          {entry.title}
                        </h3>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        {confirmDeleteId === entry.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                deleteJournalEntry(entry.id);
                                if (editingId === entry.id) resetForm(todayISO);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--semantic-danger-text)] transition-colors hover:brightness-[0.97]"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-[var(--radius-sm)] px-2 py-1 text-[12px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => loadEntryForEdit(entry)}
                              aria-label={`Edit ${entry.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              aria-label={`Delete ${entry.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {entry.body && (
                      <p className="mt-3 max-w-prose whitespace-pre-wrap text-[14.5px] leading-[1.68] text-[var(--text-secondary)]">
                        {entry.body}
                      </p>
                    )}

                    {(entry.gratitude || entry.highlight || entry.intention) && (
                      <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-[var(--divider)] pt-3.5 sm:grid-cols-3">
                        {entry.gratitude && (
                          <div>
                            <dt className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Grateful for
                            </dt>
                            <dd className="mt-0.5 text-[13px] leading-snug text-[var(--text-primary)]">
                              {entry.gratitude}
                            </dd>
                          </div>
                        )}
                        {entry.highlight && (
                          <div>
                            <dt className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Highlight
                            </dt>
                            <dd className="mt-0.5 text-[13px] leading-snug text-[var(--text-primary)]">
                              {entry.highlight}
                            </dd>
                          </div>
                        )}
                        {entry.intention && (
                          <div>
                            <dt className="text-[11.5px] font-medium text-[var(--text-muted)]">
                              Next intention
                            </dt>
                            <dd className="mt-0.5 text-[13px] leading-snug text-[var(--text-primary)]">
                              {entry.intention}
                            </dd>
                          </div>
                        )}
                      </dl>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
