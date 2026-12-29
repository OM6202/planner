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

  return (
    <Modal open={open} title={editingEvent ? 'Edit event' : 'Add 2027 event'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Event title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError('');
            }}
            placeholder="e.g., Coffee catch-up with Sam"
            autoFocus
            className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] placeholder:text-[#9690A4] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:placeholder:text-[#666279]"
          />
          {error && <p className="mt-1 text-[12px] text-[#C0567E]">{error}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 font-mono text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Start time
            </label>
            <input
              type="time"
              value={startTime}
              onChange={(e) => {
                setStartTime(e.target.value);
                setError('');
              }}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 font-mono text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              End time (optional)
            </label>
            <input
              type="time"
              value={endTime}
              onChange={(e) => {
                setEndTime(e.target.value);
                setError('');
              }}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 font-mono text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Location (optional)
          </label>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g., Public Library or Home Desk"
            className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] placeholder:text-[#9690A4] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:placeholder:text-[#666279]"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Notes (optional)
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Details, links, or reminders..."
            className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] placeholder:text-[#9690A4] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:placeholder:text-[#666279]"
          />
        </div>

        <div>
          <label className="mb-2 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Pastel accent
          </label>
          <PastelColorPicker value={color} onChange={setColor} />
        </div>

        <div className="flex items-center justify-between gap-2.5 pt-2">
          <div>
            {editingEvent && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingEvent.id);
                  onClose();
                }}
                className="rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3.5 py-2 text-[13px] font-medium text-[#A13E65] transition-colors hover:bg-[#F5D8E4] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
              >
                Delete
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E6E2D8] px-4 py-2 text-[13px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#6149B0]"
            >
              {editingEvent ? 'Save changes' : 'Save event'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
