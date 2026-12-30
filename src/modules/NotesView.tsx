import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Check, Loader2, Pin, Plus, Search, Trash2 } from 'lucide-react';
import type { PastelColor } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import { formatReadableDate } from '../utils/dateUtils';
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
        className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
          active
            ? `${style.softBg} ${style.borderSoft}`
            : 'border-transparent bg-transparent hover:bg-[#F4F2EC] dark:hover:bg-[#232634]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} />
            <p className="truncate text-[14px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
              {note.title || 'Untitled note'}
            </p>
          </div>
          {note.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-[#735BC4] dark:text-[#CFC3FA]" />}
        </div>
        <p className="mt-1 line-clamp-2 text-[12px] text-[#5B556B] dark:text-[#B8B3C8]">
          {note.content || 'Empty note — click to start writing.'}
        </p>
        <p className="mt-2 font-mono text-[11px] tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
          {note.category || 'General'} · {formatReadableDate(note.updatedAt, false)}
        </p>
      </button>
    );
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 view-enter">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            Notes
          </h1>
          <p className="mt-0.5 text-[14px] text-[#7B758A] dark:text-[#8E89A3]">
            {state.notes.length} note{state.notes.length === 1 ? '' : 's'} · {state.notes.filter((n) => n.pinned).length} pinned
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateNote}
          className="flex items-center gap-1.5 rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          New note
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left List Column */}
        <Card className={`lg:col-span-4 ${mobileShowEditor ? 'hidden lg:block' : 'block'}`}>
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes..."
                className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-2 pl-9 pr-3 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]'
                      : 'text-[#7B758A] hover:bg-[#F2F0EA] dark:text-[#8E89A3] dark:hover:bg-[#242736]'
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
                    <p className="px-1 text-[11px] font-medium uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                      Pinned
                    </p>
                    {pinnedNotes.map(renderNoteRow)}
                  </div>
                )}
                {regularNotes.length > 0 && (
                  <div className="space-y-1.5">
                    {pinnedNotes.length > 0 && (
                      <p className="px-1 text-[11px] font-medium uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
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
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECE8DF] pb-4 dark:border-[#2C2F40]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileShowEditor(false)}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] text-[#5B556B] lg:hidden dark:border-[#2C2F40] dark:text-[#B8B3C8]"
                    aria-label="Back to notes list"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  {notesSaveStatus === 'saving' ? (
                    <span
                      role="status"
                      className="flex items-center gap-1.5 text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]"
                    >
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#735BC4] dark:text-[#B9A7F8]" />
                      Saving...
                    </span>
                  ) : notesSaveStatus === 'saved' ? (
                    <span
                      role="status"
                      className="flex items-center gap-1.5 text-[12px] font-medium text-[#2F8D6A] dark:text-[#9BE0C4]"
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
                      className="flex flex-wrap items-center gap-1.5 text-[12px] font-medium text-[#A13E65] dark:text-[#F4B8CE]"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Save failed</span>
                      <button
                        type="button"
                        disabled={retrying}
                        onClick={() => void handleRetrySave()}
                        className="rounded-md bg-[#FAE8EF] px-2 py-0.5 text-[11px] font-semibold text-[#A13E65] hover:bg-[#F5D8E4] disabled:opacity-60 dark:bg-[#382330] dark:text-[#F4B8CE]"
                      >
                        {retrying ? 'Retrying...' : 'Retry'}
                      </button>
                    </span>
                  ) : notesSaveStatus === 'local-only' ? (
                    <span
                      role="status"
                      className="flex items-center gap-1.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]"
                    >
                      <Check className="h-3.5 w-3.5 text-[#7F5C1E] dark:text-[#EED096]" />
                      Saved locally
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                      Updated {formatReadableDate(selectedNote.updatedAt)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      togglePinNote(selectedNote.id);
                    }}
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                      selectedNote.pinned
                        ? 'border-[#DDD5F5] bg-[#EFEBF9] text-[#5A42A8] dark:border-[#3D3560] dark:bg-[#2A2542] dark:text-[#CFC3FA]'
                        : 'border-[#E6E2D8] text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                    {selectedNote.pinned ? 'Pinned' : 'Pin note'}
                  </button>

                  {confirmDeleteId === selectedNote.id ? (
                    <div className="flex items-center gap-1.5 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-2.5 py-1 dark:border-[#4F3143] dark:bg-[#382330]">
                      <span className="text-[12px] font-medium text-[#A13E65] dark:text-[#F4B8CE]">Delete?</span>
                      <button
                        type="button"
                        onClick={() => handleDelete(selectedNote.id)}
                        className="rounded-lg bg-[#A13E65] px-2 py-1 text-[11px] font-medium text-white"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg px-1.5 py-1 text-[11px] text-[#5B556B] dark:text-[#D5D1E0]"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedNote.id)}
                      className="flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] px-3 py-1.5 text-[12px] font-medium text-[#A13E65] hover:bg-[#FAE8EF] dark:border-[#2C2F40] dark:text-[#F4B8CE] dark:hover:bg-[#382330] whitespace-nowrap"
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
                  <label className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                    Category
                  </label>
                  <input
                    type="text"
                    value={selectedNote.category}
                    onChange={(e) => handleAutoUpdate(selectedNote.id, { category: e.target.value })}
                    list="note-categories"
                    placeholder="General"
                    className="w-36 rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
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
                className="mt-5 w-full bg-transparent text-[22px] font-semibold tracking-tight text-[#1E1B2E] outline-none placeholder:text-[#A49EB4] dark:text-[#F2F0F7]"
              />
              <textarea
                value={selectedNote.content}
                onChange={(e) => handleAutoUpdate(selectedNote.id, { content: e.target.value })}
                placeholder="Write freely — your note saves automatically as you type..."
                className="mt-3 min-h-[340px] w-full flex-1 resize-none bg-transparent text-[15px] leading-relaxed text-[#3F3A4D] outline-none placeholder:text-[#A49EB4] dark:text-[#D5D1E0]"
              />
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
