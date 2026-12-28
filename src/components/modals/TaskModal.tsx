import React, { useEffect, useState } from 'react';
import type { PastelColor, Priority, TaskItem } from '../../types/planner';
import { Modal, PastelColorPicker } from '../ui/Card';
import { getTodayISO } from '../../utils/dateUtils';

const CATEGORIES = ['Work', 'Planning', 'Study', 'Personal', 'Health', 'Finance', 'Travel'];

export function TaskModal({
  open,
  onClose,
  onSave,
  editingTask,
  defaultDate,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (data: Omit<TaskItem, 'id' | 'createdAt' | 'completed'>, editingId?: string) => void;
  editingTask?: TaskItem | null;
  defaultDate?: string;
}) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState('Personal');
  const [priority, setPriority] = useState<Priority>('Medium');
  const [dueDate, setDueDate] = useState(defaultDate ?? getTodayISO());
  const [dueTime, setDueTime] = useState('');
  const [color, setColor] = useState<PastelColor>('lavender');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setNotes(editingTask.notes ?? '');
      setCategory(editingTask.category);
      setPriority(editingTask.priority);
      setDueDate(editingTask.dueDate);
      setDueTime(editingTask.dueTime ?? '');
      setColor(editingTask.color);
    } else {
      setTitle('');
      setNotes('');
      setCategory('Personal');
      setPriority('Medium');
      setDueDate(defaultDate ?? getTodayISO());
      setDueTime('');
      setColor('lavender');
    }
    setError('');
  }, [open, editingTask, defaultDate]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a task title.');
      return;
    }
    onSave(
      {
        title: title.trim(),
        notes: notes.trim() || undefined,
        category,
        priority,
        dueDate: dueDate || getTodayISO(),
        dueTime: dueTime || undefined,
        color,
      },
      editingTask?.id
    );
    onClose();
  };

  return (
    <Modal open={open} title={editingTask ? 'Edit task' : 'Create new task'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError('');
            }}
            placeholder="e.g., Outline February study schedule"
            autoFocus
            className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] placeholder:text-[#9690A4] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:placeholder:text-[#666279]"
          />
          {error && <p className="mt-1 text-[12px] text-[#C0567E]">{error}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            >
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Due date
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 font-mono text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Time (optional)
            </label>
            <input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 font-mono text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Notes (optional)
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Any helpful context or link..."
            className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] placeholder:text-[#9690A4] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:placeholder:text-[#666279]"
          />
        </div>

        <div>
          <label className="mb-2 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Pastel accent
          </label>
          <PastelColorPicker value={color} onChange={setColor} />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2">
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
            {editingTask ? 'Save changes' : 'Add task'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
