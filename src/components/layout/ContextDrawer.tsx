import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  Clock,
  Pin,
  Plus,
  Sparkles,
  Sprout,
  StickyNote,
  X,
} from 'lucide-react';
import type { ModuleId } from '../../types/planner';
import { usePlanner } from '../../context/PlannerContext';
import { useReminders } from '../../context/ReminderContext';
import { PASTEL_STYLES } from '../../data/seedData';
import { formatTime12h } from '../../utils/dateUtils';

type DrawerTab = 'today' | 'notes' | 'assistant';

const PINNED_SHORTCUTS: Array<{ id: ModuleId; label: string; icon: React.ElementType }> = [
  { id: 'daily-planner', label: 'Daily Planner', icon: Clock },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'statistics', label: 'Analytics Hub', icon: BarChart3 },
  { id: 'garden', label: 'Garden', icon: Sprout },
];

export function ContextDrawer({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (module: ModuleId) => void;
}) {
  const {
    state,
    todayISO,
    toggleTask,
    toggleHabitDate,
    addNote,
    updateNote,
    togglePinNote,
    notesSaveStatus,
  } = usePlanner();
  const { activeReminders } = useReminders();

  const [tab, setTab] = useState<DrawerTab>('today');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBody, setQuickBody] = useState('');

  // Close slide-over drawer with Escape key
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const sortedNotes = useMemo(
    () =>
      [...state.notes].sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      }),
    [state.notes]
  );

  useEffect(() => {
    if (selectedNoteId && !state.notes.some((n) => n.id === selectedNoteId)) {
      setSelectedNoteId(null);
    }
  }, [state.notes, selectedNoteId]);

  const selectedNote = selectedNoteId
    ? state.notes.find((n) => n.id === selectedNoteId) ?? null
    : null;

  const openTodayTasks = useMemo(
    () => state.tasks.filter((t) => !t.completed && t.dueDate === todayISO).slice(0, 5),
    [state.tasks, todayISO]
  );

  const totalOpenTasks = useMemo(
    () => state.tasks.filter((t) => !t.completed).length,
    [state.tasks]
  );

  const habitsRemainingToday = useMemo(
    () => state.habits.filter((h) => !h.completedDates.includes(todayISO)),
    [state.habits, todayISO]
  );

  const activeGoalsCount = useMemo(
    () => state.goals.filter((g) => g.progress < 100).length,
    [state.goals]
  );

  const handleQuickAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    const body = quickBody.trim();
    if (!title && !body) return;
    const id = addNote(title || 'Quick note', body, 'General', 'honey', false);
    setQuickTitle('');
    setQuickBody('');
    setSelectedNoteId(id);
  };

  if (!open) return null;

  const drawerBody = (
    <div className="flex h-full flex-col bg-[var(--bg-surface)] text-[var(--text-primary)]">
      {/* Drawer Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-4 sm:h-[var(--space-topbar-h)]">
        <span className="font-display text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
          Workspace Panel
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close contextual panel"
          title="Close panel (Esc)"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Segmented Tab Switcher */}
      <div className="shrink-0 border-b border-[var(--border-subtle)] px-4 py-2.5">
        <div
          role="tablist"
          aria-label="Contextual panel sections"
          className="grid grid-cols-3 gap-1 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1"
        >
          {(
            [
              { id: 'today', label: 'Today' },
              { id: 'notes', label: 'Notes' },
              { id: 'assistant', label: 'Assistant' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[12px] font-medium transition-colors duration-[var(--duration-fast)] whitespace-nowrap ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {tab === 'today' && (
          <div className="space-y-6">
            {/* Due Today Tasks */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  Tasks due today
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="text-[12px] font-medium text-[var(--accent-brand-text)] hover:underline whitespace-nowrap"
                >
                  View all
                </button>
              </div>
              {openTodayTasks.length === 0 ? (
                <p className="rounded-[var(--radius-md)] bg-[var(--bg-canvas)] px-3 py-3 text-[12.5px] text-[var(--text-muted)]">
                  No open tasks scheduled for today.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--divider)]">
                  {openTodayTasks.map((task) => (
                    <li key={task.id} className="flex items-start gap-2.5 py-2.5 first:pt-0.5">
                      <button
                        type="button"
                        onClick={() => toggleTask(task.id)}
                        aria-label={`Complete task ${task.title}`}
                        className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--accent-brand)]"
                      >
                        {task.completed && <Check className="h-3 w-3 text-[var(--accent-brand)]" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {task.title}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                          {task.priority}
                          {task.dueTime && (
                            <>
                              <span className="mx-1" aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{formatTime12h(task.dueTime)}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Open Habits */}
            <section className="space-y-2.5 border-t border-[var(--divider)] pt-5">
              <div className="flex items-center justify-between">
                <h2 className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  Remaining habits
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('habits')}
                  className="text-[12px] font-medium text-[var(--accent-brand-text)] hover:underline whitespace-nowrap"
                >
                  Open tracker
                </button>
              </div>
              {habitsRemainingToday.length === 0 ? (
                <p className="rounded-[var(--radius-md)] bg-[var(--semantic-success-soft)] px-3 py-2.5 text-[12.5px] text-[var(--semantic-success-text)]">
                  All habits checked in for today.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {habitsRemainingToday.slice(0, 4).map((habit) => {
                    const style = PASTEL_STYLES[habit.color];
                    return (
                      <li key={habit.id}>
                        <button
                          type="button"
                          onClick={() => toggleHabitDate(habit.id, todayISO)}
                          className="flex w-full items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                        >
                          <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                            {habit.title}
                          </span>
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--text-faint)]" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Reminders Summary */}
            {activeReminders.length > 0 && (
              <section className="space-y-2 border-t border-[var(--divider)] pt-5">
                <h2 className="text-[12px] font-semibold text-[var(--text-secondary)]">
                  Active reminders ({activeReminders.length})
                </h2>
                <ul className="space-y-1.5">
                  {activeReminders.slice(0, 3).map((r) => (
                    <li
                      key={r.key}
                      className="rounded-[var(--radius-md)] bg-[var(--bg-canvas)] px-3 py-2 text-[12.5px]"
                    >
                      <p className="truncate font-medium text-[var(--text-primary)]">{r.title}</p>
                      <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-muted)]">{r.body}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Pinned Shortcuts */}
            <section className="space-y-2.5 border-t border-[var(--divider)] pt-5">
              <h2 className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Quick shortcuts
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {PINNED_SHORTCUTS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onNavigate(id)}
                    className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left text-[12px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap"
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === 'notes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-[var(--text-muted)]">
                {state.notes.length} {state.notes.length === 1 ? 'note' : 'notes'}
                {notesSaveStatus === 'saving' && ' · Saving...'}
                {notesSaveStatus === 'saved' && ' · Synced'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('notes')}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-brand-text)] hover:underline whitespace-nowrap"
              >
                Full Notes
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            {selectedNote ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedNoteId(null)}
                    className="text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    ← Back to list
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePinNote(selectedNote.id)}
                    aria-label={selectedNote.pinned ? 'Unpin note' : 'Pin note'}
                    className={`rounded-[var(--radius-sm)] p-1.5 transition-colors duration-[var(--duration-fast)] ${
                      selectedNote.pinned
                        ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  value={selectedNote.title}
                  onChange={(e) => updateNote(selectedNote.id, { title: e.target.value })}
                  aria-label="Note title"
                  placeholder="Note title..."
                  className="planner-input font-medium"
                />
                <textarea
                  value={selectedNote.content}
                  onChange={(e) => updateNote(selectedNote.id, { content: e.target.value })}
                  aria-label="Note content"
                  placeholder="Write a thought..."
                  rows={10}
                  className="planner-input resize-none leading-relaxed"
                />
              </div>
            ) : (
              <>
                <form onSubmit={handleQuickAddNote} className="space-y-2">
                  <input
                    type="text"
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="Quick note title..."
                    aria-label="Quick note title"
                    className="planner-input"
                  />
                  <textarea
                    value={quickBody}
                    onChange={(e) => setQuickBody(e.target.value)}
                    placeholder="Capture an idea..."
                    aria-label="Quick note content"
                    rows={3}
                    className="planner-input resize-none"
                  />
                  <button
                    type="submit"
                    disabled={!quickTitle.trim() && !quickBody.trim()}
                    className="planner-btn planner-btn-primary w-full"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Save note
                  </button>
                </form>

                {sortedNotes.length === 0 ? (
                  <p className="py-4 text-center text-[12.5px] text-[var(--text-muted)]">
                    No notes yet. Save your first quick note above.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--divider)] border-t border-[var(--divider)]">
                    {sortedNotes.slice(0, 8).map((note) => (
                      <li key={note.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedNoteId(note.id)}
                          className="w-full py-2.5 text-left transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-canvas)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                              {note.title || 'Untitled note'}
                            </p>
                            {note.pinned && (
                              <Pin className="h-3 w-3 shrink-0 text-[var(--accent-brand-icon)]" aria-label="Pinned" />
                            )}
                          </div>
                          {note.content && (
                            <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-[var(--text-muted)]">
                              {note.content}
                            </p>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'assistant' && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    AI Assistant
                  </p>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    Uses your existing assistant workspace
                  </p>
                </div>
              </div>
              <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                Plan your day, prioritize open tasks, and build balanced study schedules using your live planner snapshot. Notes, journals, finance, and travel stay excluded from assistant context.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="planner-btn planner-btn-primary mt-4 w-full"
              >
                Open AI Assistant
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <section className="space-y-2 border-t border-[var(--divider)] pt-4">
              <h2 className="text-[12px] font-semibold text-[var(--text-secondary)]">
                Current snapshot
              </h2>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <p className="text-[11.5px] text-[var(--text-muted)]">Open tasks</p>
                  <p className="mt-0.5 font-mono text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {totalOpenTasks}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <p className="text-[11.5px] text-[var(--text-muted)]">Active goals</p>
                  <p className="mt-0.5 font-mono text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {activeGoalsCount}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <p className="text-[11.5px] text-[var(--text-muted)]">Habits left today</p>
                  <p className="mt-0.5 font-mono text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {habitsRemainingToday.length}
                  </p>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <p className="text-[11.5px] text-[var(--text-muted)]">Reminders</p>
                  <p className="mt-0.5 font-mono text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                    {activeReminders.length}
                  </p>
                </div>
              </div>
            </section>

            <button
              type="button"
              onClick={() => setTab('notes')}
              className="flex w-full items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-2.5 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <span className="inline-flex items-center gap-2">
                <StickyNote className="h-3.5 w-3.5" />
                Switch to Quick Notes
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Docked panel on wide desktop screens (xl+) */}
      <aside
        aria-label="Contextual workspace panel"
        className="hidden shrink-0 border-l border-[var(--border-hairline)] xl:sticky xl:top-0 xl:block xl:h-screen xl:w-[340px]"
      >
        {drawerBody}
      </aside>

      {/* Slide-over overlay on tablet & mobile (< xl) */}
      <div
        className="fixed inset-0 z-50 xl:hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Contextual workspace panel"
      >
        <div
          className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px]"
          onClick={onClose}
        />
        <aside className="view-enter fixed inset-y-0 right-0 w-[340px] max-w-[92vw] border-l border-[var(--border-hairline)] shadow-[var(--shadow-modal)]">
          {drawerBody}
        </aside>
      </div>
    </>
  );
}
