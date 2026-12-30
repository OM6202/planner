import { useMemo, useState } from 'react';
import { BookOpen, Check, Pencil, Plus, Search, Trash2, Trophy } from 'lucide-react';
import type { BookItem, PastelColor } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';
import { Card, EmptyState, Modal, PastelColorPicker } from '../components/ui/Card';

type FilterTab = 'All' | BookItem['status'];

const STATUS_LABELS: Record<BookItem['status'], string> = {
  Reading: 'Currently Reading',
  Finished: 'Completed',
  'Up Next': 'Wishlist',
};

function BookCover({ book }: { book: BookItem }) {
  const [imgFailed, setImgFailed] = useState(false);
  const style = PASTEL_STYLES[book.color];

  if (book.coverUrl && !imgFailed) {
    return (
      <img
        src={book.coverUrl}
        alt={`Cover of ${book.title}`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-28 w-20 shrink-0 rounded-[var(--radius-md)] border border-[var(--divider)] object-cover shadow-[var(--shadow-xs)]"
      />
    );
  }

  return (
    <div
      className={`flex h-28 w-20 shrink-0 flex-col justify-between rounded-[var(--radius-md)] border p-2.5 ${style.softBg} ${style.borderSoft}`}
    >
      <BookOpen className={`h-4 w-4 ${style.softText}`} />
      <div className="min-w-0">
        <p className={`line-clamp-3 text-[10.5px] font-semibold leading-tight ${style.softText}`}>
          {book.title}
        </p>
      </div>
    </div>
  );
}

export function ReadingTrackerView() {
  const { state, setReadingGoal, addBook, updateBook, updateBookProgress, deleteBook } = usePlanner();

  const [filter, setFilter] = useState<FilterTab>('All');
  const [search, setSearch] = useState('');

  // Yearly challenge editing
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(String(state.readingGoal));

  // Book modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<BookItem | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [totalPages, setTotalPages] = useState('250');
  const [pagesRead, setPagesRead] = useState('0');
  const [status, setStatus] = useState<BookItem['status']>('Reading');
  const [color, setColor] = useState<PastelColor>('lavender');
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const completedCount = useMemo(
    () => state.books.filter((b) => b.status === 'Finished').length,
    [state.books]
  );
  const readingCount = useMemo(
    () => state.books.filter((b) => b.status === 'Reading').length,
    [state.books]
  );
  const wishlistCount = useMemo(
    () => state.books.filter((b) => b.status === 'Up Next').length,
    [state.books]
  );
  const totalPagesRead = useMemo(
    () => state.books.reduce((sum, b) => sum + b.pagesRead, 0),
    [state.books]
  );

  const challengePct =
    state.readingGoal > 0 ? Math.min(100, Math.round((completedCount / state.readingGoal) * 100)) : 0;

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.books.filter((b) => {
      if (filter !== 'All' && b.status !== filter) return false;
      if (!q) return true;
      return b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q);
    });
  }, [state.books, filter, search]);

  const openAddModal = () => {
    setEditingBook(null);
    setTitle('');
    setAuthor('');
    setCoverUrl('');
    setTotalPages('250');
    setPagesRead('0');
    setStatus('Up Next');
    setColor('lavender');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (book: BookItem) => {
    setEditingBook(book);
    setTitle(book.title);
    setAuthor(book.author);
    setCoverUrl(book.coverUrl ?? '');
    setTotalPages(String(book.totalPages));
    setPagesRead(String(book.pagesRead));
    setStatus(book.status);
    setColor(book.color);
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveBook = (e: React.FormEvent) => {
    e.preventDefault();
    const total = Number(totalPages);
    const done = Number(pagesRead);
    if (!title.trim()) {
      setFormError('Please enter a book title.');
      return;
    }
    if (!Number.isFinite(total) || total <= 0) {
      setFormError('Total pages must be greater than 0.');
      return;
    }
    if (!Number.isFinite(done) || done < 0) {
      setFormError('Completed pages cannot be negative.');
      return;
    }
    if (coverUrl.trim() && !/^https?:\/\//i.test(coverUrl.trim())) {
      setFormError('Cover URL must start with http:// or https://, or leave it blank.');
      return;
    }

    const payload = {
      title: title.trim(),
      author: author.trim() || 'Unknown Author',
      coverUrl: coverUrl.trim() || undefined,
      totalPages: Math.round(total),
      pagesRead: status === 'Finished' ? Math.round(total) : Math.min(Math.round(total), Math.round(done)),
      status,
      color,
    };

    if (editingBook) {
      updateBook(editingBook.id, payload);
    } else {
      addBook(payload);
    }
    setModalOpen(false);
  };

  const saveReadingGoal = () => {
    const val = Number(goalInput);
    if (Number.isFinite(val) && val >= 1) {
      setReadingGoal(Math.min(365, Math.round(val)));
    } else {
      setGoalInput(String(state.readingGoal));
    }
    setEditingGoal(false);
  };

  return (
    <PageContainer size="wide">
      <WorkspaceHeader
        editorial
        eyebrow="Personal library"
        title="Reading Tracker"
        description={`${readingCount} reading · ${completedCount} completed · ${wishlistCount} wishlist`}
        action={
          <button type="button" onClick={openAddModal} className="planner-btn planner-btn-primary">
            <Plus className="h-4 w-4" />
            Add book
          </button>
        }
      />

      {/* Yearly Reading Challenge */}
      <Card>
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-icon)]">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
                2027 Yearly Reading Challenge
              </h2>
              <p className="mt-0.5 font-mono text-[13px] tabular-nums text-[var(--text-muted)]">
                {completedCount} of {state.readingGoal} books completed · {totalPagesRead.toLocaleString()} total pages logged
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {editingGoal ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveReadingGoal();
                  }}
                  aria-label="Yearly book target"
                  className="planner-input w-20 py-1.5 font-mono text-[13px] tabular-nums"
                />
                <button
                  type="button"
                  onClick={saveReadingGoal}
                  className="planner-btn planner-btn-primary px-3 py-1.5 text-[12px]"
                >
                  Save
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setGoalInput(String(state.readingGoal));
                  setEditingGoal(true);
                }}
                className="planner-btn planner-btn-secondary px-3 py-1.5 text-[12px]"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit target
              </button>
            )}
            <span className="font-mono text-[20px] font-semibold tabular-nums text-[var(--accent-brand-text)]">
              {challengePct}%
            </span>
          </div>
        </div>
        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div
            className="dashboard-bar-fill h-full rounded-full bg-[var(--accent-brand)]"
            style={{ width: `${challengePct}%` }}
          />
        </div>
      </Card>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', 'Reading', 'Finished', 'Up Next'] as FilterTab[]).map((tab) => {
            const label =
              tab === 'All'
                ? `All (${state.books.length})`
                : `${STATUS_LABELS[tab]} (${tab === 'Reading' ? readingCount : tab === 'Finished' ? completedCount : wishlistCount})`;
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={filter === tab}
                onClick={() => setFilter(tab)}
                className={`rounded-[var(--radius-md)] px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] ${
                  filter === tab
                    ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or author..."
            aria-label="Search books"
            className="planner-input bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-[13px]"
          />
        </div>
      </div>

      {/* Book Shelf */}
      {filteredBooks.length === 0 ? (
        <Card>
          <EmptyState
            title={state.books.length === 0 ? 'Your reading shelf is empty' : 'No matching books'}
            description={
              state.books.length === 0
                ? 'Add a book you are currently reading, finished, or keeping on your wishlist.'
                : 'Try adjusting your search or switching shelf categories.'
            }
            actionLabel="Add book"
            onAction={openAddModal}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredBooks.map((b) => {
            const pct = b.totalPages > 0 ? Math.min(100, Math.round((b.pagesRead / b.totalPages) * 100)) : 0;
            const style = PASTEL_STYLES[b.color];

            return (
              <Card key={b.id} className="flex flex-col justify-between p-5 sm:p-5">
                <div className="flex items-start gap-4">
                  <BookCover book={b} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className={`text-[11.5px] font-medium ${style.softText}`}>
                        {STATUS_LABELS[b.status]}
                      </span>
                      <div className="flex items-center gap-0.5">
                        {confirmDeleteId === b.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                deleteBook(b.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-[var(--radius-sm)] bg-[var(--semantic-danger-text)] px-2 py-0.5 text-[11px] font-medium text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(b)}
                              aria-label={`Edit ${b.title}`}
                              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(b.id)}
                              aria-label={`Delete ${b.title}`}
                              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <h3 className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--text-primary)]">
                      {b.title}
                    </h3>
                    <p className="mt-0.5 truncate text-[13px] text-[var(--text-muted)]">
                      {b.author}
                    </p>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="mb-1.5 flex items-center justify-between text-[12px]">
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      {b.pagesRead} / {b.totalPages} pages
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      {pct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="dashboard-bar-fill h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: style.barHex }}
                    />
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={b.pagesRead <= 0}
                      onClick={() => updateBookProgress(b.id, b.pagesRead - 20)}
                      className="planner-btn planner-btn-secondary px-2.5 py-1.5 text-[12px]"
                    >
                      −20
                    </button>
                    <button
                      type="button"
                      disabled={b.pagesRead >= b.totalPages}
                      onClick={() => updateBookProgress(b.id, b.pagesRead + 20)}
                      className={`planner-btn flex-1 px-2.5 py-1.5 text-[12px] ${style.softBg} ${style.softText} hover:opacity-90`}
                    >
                      +20 pages
                    </button>
                    {b.status !== 'Finished' && (
                      <button
                        type="button"
                        onClick={() => updateBookProgress(b.id, b.totalPages)}
                        title="Mark completed"
                        className="planner-btn border border-[var(--border-hairline)] px-2.5 py-1.5 text-[12px] text-[var(--semantic-success-text)] hover:border-[var(--semantic-success-border)] hover:bg-[var(--semantic-success-soft)]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Done
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editingBook ? 'Edit book' : 'Add book'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveBook} className="space-y-4">
          {formError && (
            <p
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3 py-2 text-[12.5px] text-[var(--semantic-danger-text)]"
            >
              {formError}
            </p>
          )}
          <div>
            <label
              htmlFor="book-title-input"
              className="text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Book title
            </label>
            <input
              id="book-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Slow Productivity"
              className="planner-input mt-1"
            />
          </div>
          <div>
            <label
              htmlFor="book-author-input"
              className="text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Author
            </label>
            <input
              id="book-author-input"
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="e.g., Cal Newport"
              className="planner-input mt-1"
            />
          </div>
          <div>
            <label
              htmlFor="book-cover-input"
              className="text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Cover image URL (optional)
            </label>
            <input
              id="book-cover-input"
              type="url"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder="https://..."
              className="planner-input mt-1 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="book-total-pages"
                className="text-[12.5px] font-medium text-[var(--text-secondary)]"
              >
                Total pages
              </label>
              <input
                id="book-total-pages"
                type="number"
                min="1"
                value={totalPages}
                onChange={(e) => setTotalPages(e.target.value)}
                className="planner-input mt-1 font-mono text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="book-pages-read"
                className="text-[12.5px] font-medium text-[var(--text-secondary)]"
              >
                Completed pages
              </label>
              <input
                id="book-pages-read"
                type="number"
                min="0"
                value={pagesRead}
                onChange={(e) => setPagesRead(e.target.value)}
                className="planner-input mt-1 font-mono text-[13px] tabular-nums"
              />
            </div>
          </div>
          <div>
            <p className="text-[12.5px] font-medium text-[var(--text-secondary)]">
              Shelf category
            </p>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(['Reading', 'Finished', 'Up Next'] as BookItem['status'][]).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={status === s}
                  onClick={() => setStatus(s)}
                  className={`rounded-[var(--radius-md)] border py-2 text-[12px] font-medium transition-colors duration-[var(--duration-fast)] ${
                    status === s
                      ? 'border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                      : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {STATUS_LABELS[s]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-[12.5px] font-medium text-[var(--text-secondary)]">
              Accent color
            </p>
            <div className="mt-1.5">
              <PastelColorPicker value={color} onChange={setColor} />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="planner-btn planner-btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" className="planner-btn planner-btn-primary">
              {editingBook ? 'Save book' : 'Add book'}
            </button>
          </div>
        </form>
      </Modal>
    </PageContainer>
  );
}
