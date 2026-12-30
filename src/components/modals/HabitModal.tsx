import React, { useEffect, useState } from 'react';
import type { HabitItem, PastelColor } from '../../types/planner';
import { Modal, PastelColorPicker } from '../ui/Card';

const HABIT_CATEGORIES = ['Health', 'Mindfulness', 'Learning', 'Study', 'Creativity', 'Home'];

export function HabitModal({
  open,
  onClose,
  onSave,
  editingHabit,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (data: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>, editingId?: string) => void;
  editingHabit?: HabitItem | null;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Health');
  const [targetDaysPerWeek, setTargetDaysPerWeek] = useState(5);
  const [reminderTime, setReminderTime] = useState('');
  const [color, setColor] = useState<PastelColor>('mint');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingHabit) {
      setTitle(editingHabit.title);
      setCategory(editingHabit.category);
      setTargetDaysPerWeek(editingHabit.targetDaysPerWeek);
      setReminderTime(editingHabit.reminderTime ?? '');
      setColor(editingHabit.color);
    } else {
      setTitle('');
      setCategory('Health');
      setTargetDaysPerWeek(5);
      setReminderTime('08:00');
      setColor('mint');
    }
    setError('');
  }, [open, editingHabit]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a habit name.');
      return;
    }
    onSave(
      {
        title: title.trim(),
        category,
        targetDaysPerWeek: Math.min(7, Math.max(1, targetDaysPerWeek)),
        reminderTime: reminderTime || undefined,
        color,
      },
      editingHabit?.id
    );
    onClose();
  };

  return (
    <Modal open={open} title={editingHabit ? 'Edit habit' : 'Create new habit'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4.5">
        <div>
          <label
            htmlFor="habit-modal-title"
            className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
          >
            Habit name
          </label>
          <input
            id="habit-modal-title"
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError('');
            }}
            placeholder="e.g., 15-minute afternoon walk"
            autoFocus
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'habit-modal-title-error' : undefined}
            className="planner-input"
          />
          {error && (
            <p
              id="habit-modal-title-error"
              role="alert"
              className="mt-1.5 text-[12px] text-[var(--semantic-danger-text)]"
            >
              {error}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="habit-modal-category"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Category
            </label>
            <select
              id="habit-modal-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="planner-input"
            >
              {HABIT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="habit-modal-days"
              className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
            >
              Days per week
            </label>
            <select
              id="habit-modal-days"
              value={targetDaysPerWeek}
              onChange={(e) => setTargetDaysPerWeek(Number(e.target.value))}
              className="planner-input font-mono text-[13px] tabular-nums"
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'day' : 'days'} / week
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="habit-modal-reminder"
            className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
          >
            Gentle reminder time <span className="font-normal text-[var(--text-muted)]">(optional)</span>
          </label>
          <input
            id="habit-modal-reminder"
            type="time"
            value={reminderTime}
            onChange={(e) => setReminderTime(e.target.value)}
            className="planner-input font-mono text-[13px] tabular-nums"
          />
        </div>

        <div>
          <p className="mb-2 text-[12.5px] font-medium text-[var(--text-secondary)]">Pastel accent</p>
          <PastelColorPicker value={color} onChange={setColor} />
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
          <button type="button" onClick={onClose} className="planner-btn planner-btn-secondary">
            Cancel
          </button>
          <button type="submit" className="planner-btn planner-btn-primary">
            {editingHabit ? 'Save changes' : 'Create habit'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
