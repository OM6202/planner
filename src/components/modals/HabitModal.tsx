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
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Habit name
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError('');
            }}
            placeholder="e.g., 15-minute afternoon walk"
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
              {HABIT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Days per week
            </label>
            <select
              value={targetDaysPerWeek}
              onChange={(e) => setTargetDaysPerWeek(Number(e.target.value))}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 font-mono text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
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
          <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
            Gentle reminder time (optional)
          </label>
          <input
            type="time"
            value={reminderTime}
            onChange={(e) => setReminderTime(e.target.value)}
            className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2.5 font-mono text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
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
            {editingHabit ? 'Save changes' : 'Create habit'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
