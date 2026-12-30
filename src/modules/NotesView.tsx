import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Loader2, Pin, Plus, Search, Trash2 } from 'lucide-react';
import type { PastelColor } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import { formatReadableDate } from '../utils/dateUtils';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';
import { Card, EmptyState, PastelColorPicker } from '../components/ui/Card';

const SUGGESTED_CATEGORIES = ['General', 'Routine', 'Work', 'Study', 'Travel', 'Reflection', 'Ideas'];

export function NotesView() {
  const {
    state,
    addNote,
    updateNote,
    togglePinNote,
    deleteNote,
    notesSaveStatus,
    notesLastSavedAt,
    notesSaveError,
    syncNow,
  } = usePlanner();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [selectedId, setSelectedId] = useState<string | null>(() => state.notes[0]?.id ?? null);
  const [mobileShowEditor, setMobileShowEditor] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>();
    state.notes.forEach((n) => {
      if (n.category.trim()) set.add(n.category.trim());
    });
    return ['All', ...Array.from(set).sort()];
  }, [state.notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.notes
      .filter((n) => {
        if (categoryFilter !== 'All' && n.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [state.notes, search, categoryFilter]);

  const selectedNote = useMemo(
    () => state.notes.find((n) => n.id === selectedId) ?? null,
    [state.notes, selectedId]
  );

  // Keep valid selection if selected note is deleted or list changes
  useEffect(() => {
    if (selectedId && !state.notes.some((n) => n.id === selectedId)) {
      setSelectedId(state.notes[0]?.id ?? null);
      setMobileShowEditor(false);
    }
  }, [state.notes, selectedId]);

  const handleCreateNote = () => {
    const newId = addNote(
      'Untitled note',
      '',
      categoryFilter !== 'All' ? categoryFilter : 'General',
      'honey',
      false
    );
    setSelectedId(newId);
    setMobileShowEditor(true);
    setConfirmDeleteId(null);
  };

  const handleAutoUpdate = (
    id: string,
    patch: Partial<{ title: string; content: string; category: string; color: PastelColor }>
  ) => {
    updateNote(id, patch);
  };

  const handleRetrySave = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await syncNow();
    } catch {
      // Error state is reflected directly via notesSaveStatus / notesSaveError
    } finally {
      setRetrying(false);
    }
  };

  const handleDelete = (id: string) => {
    deleteNote(id);
    setConfirmDeleteId(null);
    if (selectedId === id) {
      const remaining = state.notes.filter((n) => n.id !== id);
      setSelectedId(remaining[0]?.id ?? null);
      setMobileShowEditor(false);
    }
  };

  const pinnedNotes = filteredNotes.filter((n) => n.pinned);
  const regularNotes = filteredNotes.filter((n) => !n.pinned);

  const renderNoteRow = (note: (typeof state.notes)[number]) => {
    const active = note.id === selectedId;
    const style = PASTEL_STYLES[note.color];
    return (
      <button
        key={note.id}
        type="button"
        onClick={() => {
          setSelectedId(note.id);
          setMobileShowEditor(true);
          setConfirmDeleteId(null);
        }}
        className={`w-full rounded-[var(--radius-md)] border p-3.5 text-left transition-colors duration-[var(--duration-fast)] ${
          active
            ? `${style.softBg} ${style.borderSoft}`
            : 'border-transparent bg-transparent hover:bg-[var(--bg-subtle)]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
            <p className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
              {note.title || 'Untitled note'}
            </p>
          </div>
          {note.pinned && (
            <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--accent-brand-icon)]" />
          )}
        </div>
        <p className="mt-1 line-clamp-2 text-[12px] text-[var(--text-secondary)]">
          {note.content || 'Empty note — click to start writing.'}
        </p>
        <p className="mt-2 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
          {note.category || 'General'} · {formatReadableDate(note.updatedAt, false)}
        </p>
      </button>
    );
  };

  return (
    <PageContainer size="wide">
      <WorkspaceHeader
        editorial
        eyebrow="Ideas & capture"
        title="Notes"
        description={`${state.notes.length} note${state.notes.length === 1 ? '' : 's'} · ${state.notes.filter((n) => n.pinned).length} pinned`}
        action={
          <button type="button" onClick={handleCreateNote} className="planner-btn planner-btn-primary">
            <Plus className="h-4 w-4" />
            New note
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left List Column */}
        <Card className={`lg:col-span-4 ${mobileShowEditor ? 'hidden lg:block' : 'block'}`}>
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes..."
                aria-label="Search notes"
                className="planner-input py-2 pl-9 pr-3 text-[13px]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={categoryFilter === cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-[var(--radius-sm)] px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] ${
                    categoryFilter === cat
                      ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 max-h-[540px] space-y-4 overflow-y-auto pr-1">
            {filteredNotes.length === 0 ? (
              <EmptyState
                title={state.notes.length === 0 ? 'No notes yet' : 'No matching notes'}
                description={
                  state.notes.length === 0
                    ? 'Create your first note to capture ideas, checklists, and meeting takeaways.'
                    : 'Try a different keyword or category filter.'
                }
                actionLabel="New note"
                onAction={handleCreateNote}
              />
            ) : (
              <>
                {pinnedNotes.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="px-1 text-[12px] font-medium text-[var(--text-muted)]">
                      Pinned
                    </p>
                    {pinnedNotes.map(renderNoteRow)}
                  </div>
                )}
                {regularNotes.length > 0 && (
                  <div className="space-y-1.5">
                    {pinnedNotes.length > 0 && (
                      <p className="px-1 text-[12px] font-medium text-[var(--text-muted)]">
                        All notes
                      </p>
                    )}
                    {regularNotes.map(renderNoteRow)}
                  </div>
                )}
              </>
            )}
          </div>
        </Card>

        {/* Right Editor Pane */}
        <Card className={`lg:col-span-8 ${mobileShowEditor ? 'block' : 'hidden lg:block'}`}>
          {!selectedNote ? (
            <div className="flex min-h-[420px] items-center justify-center">
              <EmptyState
                title="Select or create a note"
                description="Edits sync automatically and confirm once saved."
                actionLabel="Create note"
                onAction={handleCreateNote}
              />
            </div>
          ) : (
            <div className="flex min-h-[500px] flex-col">
              {/* Editor Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--divider)] pb-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileShowEditor(false)}
                    className="planner-btn planner-btn-secondary h-9 w-9 p-0 lg:hidden"
                    aria-label="Back to notes list"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  {notesSaveStatus === 'saving' ? (
                    <span
                      role="status"
                      className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-muted)]"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-brand-icon)]" />
                      Saving...
                    </span>
                  ) : notesSaveStatus === 'saved' ? (
                    <span
                      role="status"
                      className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--semantic-success-text)]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Saved
                      {notesLastSavedAt
                        ? ` · ${new Date(notesLastSavedAt).toLocaleTimeString('en-US', {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}`
                        : ''}
                    </span>
                  ) : notesSaveStatus === 'error' ? (
                    <span
                      role="alert"
                      title={notesSaveError ?? 'Could not save note to cloud.'}
                      className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-[var(--semantic-danger-text)]"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Save failed</span>
                      <button
                        type="button"
                        disabled={retrying}
                        onClick={() => void handleRetrySave()}
                        className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--semantic-danger-text)] hover:opacity-90 disabled:opacity-60"
                      >
                        {retrying ? 'Retrying...' : 'Retry'}
                      </button>
                    </span>
                  ) : notesSaveStatus === 'local-only' ? (
                    <span
                      role="status"
                      className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]"
                    >
                      <Check className="h-3.5 w-3.5 text-[var(--semantic-warning-text)]" />
                      Saved locally
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-[12px] text-[var(--text-muted)]">
                      Updated {formatReadableDate(selectedNote.updatedAt)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={Boolean(selectedNote.pinned)}
                    onClick={() => togglePinNote(selectedNote.id)}
                    className={`planner-btn border px-3 py-1.5 text-[12px] ${
                      selectedNote.pinned
                        ? 'border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                    {selectedNote.pinned ? 'Pinned' : 'Pin note'}
                  </button>

                  {confirmDeleteId === selectedNote.id ? (
                    <div className="flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-2.5 py-1">
                      <span className="text-[12px] font-medium text-[var(--semantic-danger-text)]">
                        Delete?
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(selectedNote.id)}
                        className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger-text)] px-2 py-1 text-[11px] font-medium text-white"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-[var(--radius-sm)] px-1.5 py-1 text-[11px] text-[var(--text-secondary)]"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedNote.id)}
                      className="planner-btn border border-[var(--border-hairline)] px-3 py-1.5 text-[12px] text-[var(--semantic-danger-text)] hover:border-[var(--semantic-danger-border)] hover:bg-[var(--semantic-danger-soft)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>

              {/* Metadata Row */}
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="note-category-input"
                    className="text-[12px] font-medium text-[var(--text-muted)]"
                  >
                    Category
                  </label>
                  <input
                    id="note-category-input"
                    type="text"
                    value={selectedNote.category}
                    onChange={(e) => handleAutoUpdate(selectedNote.id, { category: e.target.value })}
                    list="note-categories"
                    placeholder="General"
                    className="planner-input w-36 rounded-[var(--radius-sm)] px-2.5 py-1 text-[13px]"
                  />
                  <datalist id="note-categories">
                    {SUGGESTED_CATEGORIES.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <PastelColorPicker
                  value={selectedNote.color}
                  onChange={(c) => handleAutoUpdate(selectedNote.id, { color: c })}
                />
              </div>

              {/* Title + Content */}
              <input
                type="text"
                value={selectedNote.title}
                onChange={(e) => handleAutoUpdate(selectedNote.id, { title: e.target.value })}
                placeholder="Note title..."
                aria-label="Note title"
                className="mt-5 w-full bg-transparent text-[22px] font-semibold tracking-tight text-[var(--text-primary)] outline-none placeholder:text-[var(--text-faint)]"
              />
              <textarea
                value={selectedNote.content}
                onChange={(e) => handleAutoUpdate(selectedNote.id, { content: e.target.value })}
                placeholder="Write freely — your note saves automatically as you type..."
                aria-label="Note content"
                className="mt-3 min-h-[340px] w-full flex-1 resize-none bg-transparent text-[15px] leading-relaxed text-[var(--text-secondary)] outline-none placeholder:text-[var(--text-faint)]"
              />
            </div>
          )}
        </Card>
      </div>
    </PageContainer>
  );
}
