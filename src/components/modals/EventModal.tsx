import React, { useEffect, useState } from 'react';
import type { CalendarEvent, PastelColor } from '../../types/planner';
import { Modal, PastelColorPicker } from '../ui/Card';

const EVENT_CATEGORIES = ['Personal', 'Work', 'Study', 'Health', 'Creative', 'Social', 'Finance', 'Travel'];

export function EventModal({
  open,
  onClose,
  onSave,
  onDelete,
  editingEvent,
  defaultDate,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (data: Omit<CalendarEvent, 'id'>, editingId?: string) => void;
  onDelete?: (id: string) => void;
  editingEvent?: CalendarEvent | null;
  defaultDate: string;
}) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [category, setCategory] = useState('Personal');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [color, setColor] = useState<PastelColor>('sky');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingEvent) {
      setTitle(editingEvent.title);
      setDate(editingEvent.date);
      setStartTime(editingEvent.startTime);
      setEndTime(editingEvent.endTime ?? '');
      setCategory(editingEvent.category);
      setLocation(editingEvent.location ?? '');
      setNotes(editingEvent.notes ?? '');
      setColor(editingEvent.color);
    } else {
      setTitle('');
      setDate(defaultDate);
      setStartTime('10:00');
      setEndTime('11:00');
      setCategory('Personal');
      setLocation('');
      setNotes('');
      setColor('sky');
    }
    setError('');
  }, [open, editingEvent, defaultDate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter an event title.');
      return;
    }
    if (endTime && startTime && endTime < startTime) {
      setError('End time must be after start time.');
      return;
    }
    onSave(
      {
        title: title.trim(),
        date: date || defaultDate,
        startTime: startTime || '10:00',
        endTime: endTime || undefined,
        category,
        location: location.trim() || undefined,
        notes: notes.trim() || undefined,
        color,
      },
      editingEvent?.id
    );
    onClose();
  };

  const titleError = error === 'Please enter an event title.';
  const timeError = error === 'End time must be after start time.';

  return (
    <Modal open={open} title={editingEvent ? 'Edit event' : 'Add 2027 event'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4.5" noValidate>
        <div>
          <label
            htmlFor="event-modal-title"
            className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
          >
            Event title
          </label>
          <input
            id="event-modal-title"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError('');
            }}
            placeholder="e.g., Coffee catch-up with Sam"
            autoFocus
            aria-invalid={titleError}
            aria-describedby={titleError ? 'event-modal-error' : undefined}
            className={`planner-input ${
              titleError ? 'border-[var(--semantic-danger)] focus:border-[var(--semantic-danger)]' : ''
            }`}
          />
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="event-modal-date"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Date
            </label>
            <input
              id="event-modal-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="planner-input font-mono text-[13px] tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="event-modal-category"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Category
            </label>
            <select
              id="event-modal-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="planner-input"
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="event-modal-start-time"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Start time
            </label>
            <input
              id="event-modal-start-time"
              type="time"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                setError('');
              }}
              aria-invalid={timeError}
              aria-describedby={timeError ? 'event-modal-error' : undefined}
              className={`planner-input font-mono text-[13px] tabular-nums ${
                timeError ? 'border-[var(--semantic-danger)] focus:border-[var(--semantic-danger)]' : ''
              }`}
            />
          </div>
          <div>
            <label
              htmlFor="event-modal-end-time"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              End time (optional)
            </label>
            <input
              id="event-modal-end-time"
              type="time"
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value);
                setError('');
              }}
              aria-invalid={timeError}
              aria-describedby={timeError ? 'event-modal-error' : undefined}
              className={`planner-input font-mono text-[13px] tabular-nums ${
                timeError ? 'border-[var(--semantic-danger)] focus:border-[var(--semantic-danger)]' : ''
              }`}
            />
          </div>
        </div>

        {error && (
          <p
            id="event-modal-error"
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3 py-2 text-[12.5px] font-medium text-[var(--semantic-danger-text)]"
          >
            {error}
          </p>
        )}

        <div>
          <label
            htmlFor="event-modal-location"
            className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
          >
            Location (optional)
          </label>
          <input
            id="event-modal-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g., Public Library or Home Desk"
            className="planner-input"
          />
        </div>

        <div>
          <label
            htmlFor="event-modal-notes"
            className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
          >
            Notes (optional)
          </label>
          <textarea
            id="event-modal-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Details, links, or reminders..."
            className="planner-input resize-none leading-relaxed"
          />
        </div>

        <div>
          <span className="mb-2 block text-[12.5px] font-medium text-[var(--text-secondary)]">
            Pastel accent
          </span>
          <PastelColorPicker value={color} onChange={setColor} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--divider)] pt-4">
          <div>
            {editingEvent && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingEvent.id);
                  onClose();
                }}
                className="planner-btn h-9.5 border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3.5 text-[var(--semantic-danger-text)] hover:opacity-90"
              >
                Delete
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="planner-btn planner-btn-secondary h-9.5 px-4"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="planner-btn planner-btn-primary h-9.5 px-4"
            >
              {editingEvent ? 'Save changes' : 'Save event'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
