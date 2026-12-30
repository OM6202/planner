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
      <form onSubmit={handleSubmit} className="space-y-4.5" noValidate>
        <div>
          <label
            htmlFor="task-modal-title"
            className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
          >
            Title
          </label>
          <input
            id="task-modal-title"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError('');
            }}
            placeholder="e.g., Outline February study schedule"
            autoFocus
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'task-modal-title-error' : undefined}
            className={`planner-input ${
              error ? 'border-[var(--semantic-danger)] focus:border-[var(--semantic-danger)]' : ''
            }`}
          />
          {error && (
            <p
              id="task-modal-title-error"
              role="alert"
              className="mt-1.5 text-[12px] font-medium text-[var(--semantic-danger-text)]"
            >
              {error}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="task-modal-category"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Category
            </label>
            <select
              id="task-modal-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="planner-input"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="task-modal-priority"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Priority
            </label>
            <select
              id="task-modal-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="planner-input"
            >
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="task-modal-due-date"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Due date
            </label>
            <input
              id="task-modal-due-date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="planner-input font-mono text-[13px] tabular-nums"
            />
          </div>
          <div>
            <label
              htmlFor="task-modal-due-time"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Time (optional)
            </label>
            <input
              id="task-modal-due-time"
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="planner-input font-mono text-[13px] tabular-nums"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="task-modal-notes"
            className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
          >
            Notes (optional)
          </label>
          <textarea
            id="task-modal-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Any helpful context, checklist note, or link..."
            className="planner-input resize-none leading-relaxed"
          />
        </div>

        <div>
          <span className="mb-2 block text-[12.5px] font-medium text-[var(--text-secondary)]">
            Pastel accent
          </span>
          <PastelColorPicker value={color} onChange={setColor} />
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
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
            {editingTask ? 'Save changes' : 'Add task'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
