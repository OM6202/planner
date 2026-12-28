import React, { useState } from 'react';
import { Check, Edit3, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { JournalEntry, PastelColor, TripItem } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import { formatReadableDate, formatTime12h, getDayShortLabel, getLastNDays } from '../utils/dateUtils';
import { Card, CardHeader, EmptyState } from '../components/ui/Card';

/* 1. Daily Planner */
export function DailyPlannerView() {
  const { state, toggleTimeBlock, addTimeBlock, deleteTimeBlock, setDailyFocusText } = usePlanner();
  const [time, setTime] = useState('16:00');
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState('45 min');
  const [focus, setFocus] = useState(state.dailyFocusText);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addTimeBlock(time, title.trim(), duration, 'sky');
    setTitle('');
  };

  return (
    <div className="view-enter mx-auto max-w-[1040px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
          Daily Planner
        </h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Structure today into calm, focused time blocks.
        </p>
      </div>

      <Card>
        <CardHeader title="Main intention for today" subtitle="Updates your dashboard greeting subtitle" />
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="What is one thing that would make today feel complete?"
            className="min-w-0 flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <button
            type="button"
            onClick={() => setDailyFocusText(focus.trim())}
            className="rounded-xl bg-[#735BC4] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[#6149B0] whitespace-nowrap"
          >
            Save focus
          </button>
        </div>
      </Card>

      <Card>
        <CardHeader title="Time blocks" subtitle="Click a block to mark it done" />
        <form onSubmit={handleAdd} className="mb-5 flex flex-wrap gap-2">
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a focus block..."
            className="min-w-[180px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[13.5px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <select
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          >
            <option>30 min</option>
            <option>45 min</option>
            <option>60 min</option>
            <option>90 min</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-[#EFEBF9] px-3.5 py-2 text-[13px] font-medium text-[#4C3696] hover:bg-[#E2DAF6] dark:bg-[#2A2542] dark:text-[#DCD3FC]"
          >
            <Plus className="h-4 w-4" />
            Add block
          </button>
        </form>

        {state.timeBlocks.length === 0 ? (
          <EmptyState title="No time blocks yet" description="Add your first calm block above." />
        ) : (
          <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
            {state.timeBlocks.map((b) => {
              const st = PASTEL_STYLES[b.color];
              return (
                <li key={b.id} className="flex items-center gap-4 py-3.5">
                  <span className="w-16 shrink-0 font-mono text-[12.5px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                    {formatTime12h(b.time)}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleTimeBlock(b.id)}
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      b.done ? 'border-[#3E9B78] bg-[#3E9B78] text-white' : 'border-[#CBC5B8] dark:border-[#42465C]'
                    }`}
                    aria-label={`Toggle ${b.title}`}
                  >
                    {b.done && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[14px] font-medium ${
                        b.done ? 'text-[#8E889D] line-through' : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                      }`}
                    >
                      {b.title}
                    </p>
                    <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                      <span className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${st.dot}`} />
                      {b.duration}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteTimeBlock(b.id)}
                    aria-label={`Delete ${b.title}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

/* 2. Goals */
export function GoalsView() {
  const { state, addGoal, updateGoalProgress, deleteGoal } = usePlanner();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Personal');
  const [targetDate, setTargetDate] = useState('2027-06-30');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addGoal(title.trim(), category, targetDate, 'lavender');
    setTitle('');
  };

  return (
    <div className="view-enter mx-auto max-w-[1100px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
          2027 Goals
        </h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Longer milestones broken into gentle percentage steps.
        </p>
      </div>

      <Card className="p-4">
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a 2027 goal..."
            className="min-w-[200px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          >
            <option>Personal</option>
            <option>Learning</option>
            <option>Health</option>
            <option>Finance</option>
            <option>Reading</option>
          </select>
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0]"
          >
            Add goal
          </button>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {state.goals.map((goal) => {
          const st = PASTEL_STYLES[goal.color];
          return (
            <Card key={goal.id}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                    {goal.category} · Target {formatReadableDate(goal.targetDate)}
                  </p>
                  <h2 className="mt-1 text-[16px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                    {goal.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => deleteGoal(goal.id)}
                  aria-label={`Delete ${goal.title}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
                  <span className="font-mono font-semibold text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                    {goal.progress}%
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateGoalProgress(goal.id, goal.progress - 5)}
                      className="rounded-lg bg-[#F2F0EA] px-2 py-0.5 text-[12px] font-medium hover:bg-[#E6E2D8] dark:bg-[#242736] dark:text-[#F2F0F7]"
                    >
                      −5%
                    </button>
                    <button
                      type="button"
                      onClick={() => updateGoalProgress(goal.id, goal.progress + 5)}
                      className="rounded-lg bg-[#EFEBF9] px-2 py-0.5 text-[12px] font-medium text-[#4C3696] hover:bg-[#E2DAF6] dark:bg-[#2A2542] dark:text-[#DCD3FC]"
                    >
                      +5%
                    </button>
                  </div>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${goal.progress}%`, backgroundColor: st.barHex }}
                  />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/* 3. Study Planner */
export function StudyPlannerView() {
  const { state, updateStudyHours, addStudySubject } = usePlanner();
  const [subject, setSubject] = useState('');
  const [target, setTarget] = useState(5);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    addStudySubject(subject.trim(), Number(target) || 5, 'mint');
    setSubject('');
  };

  return (
    <div className="view-enter mx-auto max-w-[1040px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
          Study Planner
        </h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Log focused study blocks in 30-minute increments.
        </p>
      </div>

      <Card className="p-4">
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="New subject or skill..."
            className="min-w-[200px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <input
            type="number"
            min={1}
            max={40}
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
            aria-label="Weekly target hours"
            className="w-24 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <button
            type="submit"
            className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0]"
          >
            Add subject
          </button>
        </form>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {state.studySubjects.map((s) => {
          const pct = Math.min(100, Math.round((s.hours / s.targetHours) * 100));
          const st = PASTEL_STYLES[s.color];
          return (
            <Card key={s.id}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[16px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {s.subject}
                </h2>
                <span className="font-mono text-[13px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                  {s.hours.toFixed(1)} / {s.targetHours}h
                </span>
              </div>
              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: st.barHex }} />
              </div>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => updateStudyHours(s.id, -0.5)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E6E2D8] px-3 py-1.5 text-[12.5px] font-medium hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:hover:bg-[#242736]"
                >
                  <Minus className="h-3.5 w-3.5" /> 0.5h
                </button>
                <button
                  type="button"
                  onClick={() => updateStudyHours(s.id, 0.5)}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#EFEBF9] px-3 py-1.5 text-[12.5px] font-medium text-[#4C3696] hover:bg-[#E2DAF6] dark:bg-[#2A2542] dark:text-[#DCD3FC]"
                >
                  <Plus className="h-3.5 w-3.5" /> 0.5h
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/* 4. Health Tracker */
type HealthMetricKey = 'water' | 'sleep' | 'steps' | 'mindful';

export function HealthTrackerView() {
  const { state, updateHealthLog } = usePlanner();
  const h = state.healthLog;

  const [editingKey, setEditingKey] = useState<HealthMetricKey | 'all' | null>(null);
  const [draft, setDraft] = useState({
    waterCups: String(h.waterCups),
    waterGoal: String(h.waterGoal),
    sleepHours: String(h.sleepHours),
    sleepGoal: String(h.sleepGoal ?? 8),
    steps: String(h.steps),
    stepsGoal: String(h.stepsGoal),
    mindfulMinutes: String(h.mindfulMinutes),
    mindfulGoal: String(h.mindfulGoal ?? 20),
  });
  const [confirmReset, setConfirmReset] = useState(false);

  const openEdit = (key: HealthMetricKey | 'all') => {
    setDraft({
      waterCups: String(h.waterCups),
      waterGoal: String(h.waterGoal),
      sleepHours: String(h.sleepHours),
      sleepGoal: String(h.sleepGoal ?? 8),
      steps: String(h.steps),
      stepsGoal: String(h.stepsGoal),
      mindfulMinutes: String(h.mindfulMinutes),
      mindfulGoal: String(h.mindfulGoal ?? 20),
    });
    setEditingKey(key);
  };

  const toSafeNumber = (raw: string, fallback: number, min = 0, max = 1000000) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  const saveMetric = (key: HealthMetricKey | 'all') => {
    if (key === 'water' || key === 'all') {
      updateHealthLog({
        waterCups: Math.round(toSafeNumber(draft.waterCups, h.waterCups, 0, 100)),
        waterGoal: Math.round(toSafeNumber(draft.waterGoal, h.waterGoal, 1, 100)),
      });
    }
    if (key === 'sleep' || key === 'all') {
      updateHealthLog({
        sleepHours: Math.round(toSafeNumber(draft.sleepHours, h.sleepHours, 0, 24) * 10) / 10,
        sleepGoal: Math.round(toSafeNumber(draft.sleepGoal, h.sleepGoal ?? 8, 1, 24) * 10) / 10,
      });
    }
    if (key === 'steps' || key === 'all') {
      updateHealthLog({
        steps: Math.round(toSafeNumber(draft.steps, h.steps, 0, 200000)),
        stepsGoal: Math.round(toSafeNumber(draft.stepsGoal, h.stepsGoal, 100, 200000)),
      });
    }
    if (key === 'mindful' || key === 'all') {
      updateHealthLog({
        mindfulMinutes: Math.round(toSafeNumber(draft.mindfulMinutes, h.mindfulMinutes, 0, 1440)),
        mindfulGoal: Math.round(toSafeNumber(draft.mindfulGoal, h.mindfulGoal ?? 20, 1, 1440)),
      });
    }
    setEditingKey(null);
  };

  const metrics: Array<{
    key: HealthMetricKey;
    title: string;
    valueField: keyof typeof draft;
    goalField: keyof typeof draft;
    current: number;
    goal: number;
    unit: string;
    step: number;
    inputStep: string;
    barColor: string;
    btnClass: string;
    formatValue: (v: number) => string;
    decrementLabel: string;
    incrementLabel: string;
    onDecrement: () => void;
    onIncrement: () => void;
  }> = [
    {
      key: 'water',
      title: 'Water intake',
      valueField: 'waterCups',
      goalField: 'waterGoal',
      current: h.waterCups,
      goal: h.waterGoal,
      unit: 'cups',
      step: 1,
      inputStep: '1',
      barColor: '#63A1D6',
      btnClass:
        'bg-[#E5F1FA] text-[#2D679B] hover:bg-[#D5E8F7] dark:bg-[#1E2E3F] dark:text-[#A9D1F5] dark:hover:bg-[#273B52]',
      formatValue: (v) => String(v),
      decrementLabel: '−1 cup',
      incrementLabel: '+1 cup',
      onDecrement: () => updateHealthLog({ waterCups: Math.max(0, h.waterCups - 1) }),
      onIncrement: () => updateHealthLog({ waterCups: h.waterCups + 1 }),
    },
    {
      key: 'sleep',
      title: 'Sleep',
      valueField: 'sleepHours',
      goalField: 'sleepGoal',
      current: h.sleepHours,
      goal: h.sleepGoal ?? 8,
      unit: 'hrs',
      step: 0.5,
      inputStep: '0.1',
      barColor: '#8E78DB',
      btnClass:
        'bg-[#EFEBF9] text-[#4C3696] hover:bg-[#E2DAF6] dark:bg-[#2A2542] dark:text-[#DCD3FC] dark:hover:bg-[#363056]',
      formatValue: (v) => v.toFixed(1),
      decrementLabel: '−0.5h',
      incrementLabel: '+0.5h',
      onDecrement: () => updateHealthLog({ sleepHours: Math.max(0, Math.round((h.sleepHours - 0.5) * 10) / 10) }),
      onIncrement: () => updateHealthLog({ sleepHours: Math.min(24, Math.round((h.sleepHours + 0.5) * 10) / 10) }),
    },
    {
      key: 'steps',
      title: 'Daily steps',
      valueField: 'steps',
      goalField: 'stepsGoal',
      current: h.steps,
      goal: h.stepsGoal,
      unit: 'steps',
      step: 500,
      inputStep: '100',
      barColor: '#5BB693',
      btnClass:
        'bg-[#E3F4EC] text-[#236E52] hover:bg-[#D2EDDF] dark:bg-[#1C332B] dark:text-[#9BE0C4] dark:hover:bg-[#244238]',
      formatValue: (v) => v.toLocaleString(),
      decrementLabel: '−500',
      incrementLabel: '+500 steps',
      onDecrement: () => updateHealthLog({ steps: Math.max(0, h.steps - 500) }),
      onIncrement: () => updateHealthLog({ steps: h.steps + 500 }),
    },
    {
      key: 'mindful',
      title: 'Mindful minutes',
      valueField: 'mindfulMinutes',
      goalField: 'mindfulGoal',
      current: h.mindfulMinutes,
      goal: h.mindfulGoal ?? 20,
      unit: 'min',
      step: 5,
      inputStep: '1',
      barColor: '#D87A9E',
      btnClass:
        'bg-[#FAE8EF] text-[#A13E65] hover:bg-[#F5D8E4] dark:bg-[#382330] dark:text-[#F4B8CE] dark:hover:bg-[#492D3F]',
      formatValue: (v) => String(v),
      decrementLabel: '−5 min',
      incrementLabel: '+5 min',
      onDecrement: () => updateHealthLog({ mindfulMinutes: Math.max(0, h.mindfulMinutes - 5) }),
      onIncrement: () => updateHealthLog({ mindfulMinutes: h.mindfulMinutes + 5 }),
    },
  ];

  return (
    <div className="view-enter mx-auto max-w-[1040px] space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            Health Tracker
          </h1>
          <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
            Simple daily check-ins for hydration, rest, movement, and calm. Edit any value or goal directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editingKey === 'all' ? (
            <>
              <button
                type="button"
                onClick={() => setEditingKey(null)}
                className="h-10 rounded-xl border border-[#E6E2D8] bg-white px-3.5 text-[13px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => saveMetric('all')}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#735BC4] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#6149B0]"
              >
                <Check className="h-4 w-4" />
                Save all
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openEdit('all')}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#735BC4] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#6149B0] whitespace-nowrap"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit values &amp; goals
              </button>
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3.5 text-[13px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] whitespace-nowrap dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset today
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3 py-1.5 dark:border-[#4F3143] dark:bg-[#382330]">
                  <span className="text-[12.5px] font-medium text-[#A13E65] dark:text-[#F4B8CE]">
                    Reset counts?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      updateHealthLog({ waterCups: 0, sleepHours: 0, steps: 0, mindfulMinutes: 0 });
                      setConfirmReset(false);
                      setEditingKey(null);
                    }}
                    className="rounded-lg bg-[#A13E65] px-2.5 py-1 text-[12px] font-medium text-white"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="text-[12px] font-medium text-[#A13E65] underline dark:text-[#F4B8CE]"
                  >
                    No
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {metrics.map((m) => {
          const isEditing = editingKey === m.key || editingKey === 'all';
          const pct = m.goal > 0 ? Math.min(100, Math.round((m.current / m.goal) * 100)) : 0;

          return (
            <Card key={m.key}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-medium text-[#7B758A] dark:text-[#8E89A3]">{m.title}</p>
                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => openEdit(m.key)}
                    aria-label={`Edit ${m.title}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-[#7B758A] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                )}
              </div>

              {isEditing ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveMetric(editingKey === 'all' ? 'all' : m.key);
                  }}
                  className="mt-3 space-y-3"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                        Current ({m.unit})
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={m.inputStep}
                        value={draft[m.valueField]}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [m.valueField]: e.target.value }))}
                        className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[14px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                        Daily goal ({m.unit})
                      </label>
                      <input
                        type="number"
                        min={1}
                        step={m.inputStep}
                        value={draft[m.goalField]}
                        onChange={(e) => setDraft((prev) => ({ ...prev, [m.goalField]: e.target.value }))}
                        className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[14px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                      />
                    </div>
                  </div>
                  {editingKey !== 'all' && (
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingKey(null)}
                        className="rounded-xl border border-[#E6E2D8] px-3 py-1.5 text-[12.5px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-xl bg-[#735BC4] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[#6149B0]"
                      >
                        Save
                      </button>
                    </div>
                  )}
                </form>
              ) : (
                <>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <p className="font-mono text-[28px] font-semibold leading-none text-[#1E1B2E] tabular-nums dark:text-[#F2F0F7]">
                      {m.formatValue(m.current)}{' '}
                      <span className="text-[14px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
                        / {m.formatValue(m.goal)} {m.unit}
                      </span>
                    </p>
                    <span className="font-mono text-[12.5px] font-medium text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                      {pct}%
                    </span>
                  </div>

                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: m.barColor }}
                    />
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={m.onDecrement}
                      className="rounded-xl border border-[#E6E2D8] px-3.5 py-2 text-[13px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
                    >
                      {m.decrementLabel}
                    </button>
                    <button
                      type="button"
                      onClick={m.onIncrement}
                      className={`rounded-xl px-3.5 py-2 text-[13px] font-medium transition-colors ${m.btnClass}`}
                    >
                      {m.incrementLabel}
                    </button>
                  </div>
                </>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/* 5. Reading Tracker */
export function ReadingTrackerView() {
  const { state, addBook, updateBookProgress, deleteBook } = usePlanner();
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [pages, setPages] = useState(240);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addBook(title.trim(), author.trim() || 'Unknown author', Number(pages) || 200, 'lavender');
    setTitle('');
    setAuthor('');
  };

  return (
    <div className="view-enter mx-auto max-w-[1040px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight">Reading Tracker</h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Keep track of your 2027 bookshelf and page progress.
        </p>
      </div>
      <Card className="p-4">
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Book title..."
            className="min-w-[180px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <input
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Author"
            className="w-44 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <input
            type="number"
            min={1}
            value={pages}
            onChange={(e) => setPages(Number(e.target.value))}
            aria-label="Total pages"
            className="w-24 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <button type="submit" className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white">
            Add book
          </button>
        </form>
      </Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {state.books.map((book) => {
          const pct = Math.min(100, Math.round((book.pagesRead / book.totalPages) * 100));
          const st = PASTEL_STYLES[book.color];
          return (
            <Card key={book.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">{book.status}</p>
                  <h2 className="mt-0.5 text-[16px] font-semibold">{book.title}</h2>
                  <p className="text-[13px] text-[#5B556B] dark:text-[#B8B3C8]">{book.author}</p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteBook(book.id)}
                  aria-label={`Remove ${book.title}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: st.barHex }} />
              </div>
              <div className="mt-3 flex items-center justify-between text-[12.5px]">
                <span className="font-mono text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                  {book.pagesRead} / {book.totalPages} pages
                </span>
                <button
                  type="button"
                  onClick={() => updateBookProgress(book.id, book.pagesRead + 20)}
                  className="rounded-lg bg-[#EFEBF9] px-2.5 py-1 text-[12px] font-medium text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]"
                >
                  +20 pages
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/* 6. Notes */
export function NotesView() {
  const { state, addNote, deleteNote } = usePlanner();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('General');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    addNote(title.trim() || 'Untitled note', content.trim(), category, 'honey');
    setTitle('');
    setContent('');
  };

  return (
    <div className="view-enter mx-auto max-w-[1100px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight">Notes</h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Capture quick lists, thoughts, and reference snippets.
        </p>
      </div>
      <Card>
        <form onSubmit={handleAdd} className="space-y-3">
          <div className="flex flex-wrap gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Note title..."
              className="min-w-[200px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Folder"
              className="w-36 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={2}
            placeholder="Write your note..."
            className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <div className="flex justify-end">
            <button type="submit" className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white">
              Save note
            </button>
          </div>
        </form>
      </Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {state.notes.map((n) => (
          <Card key={n.id} className="flex flex-col justify-between">
            <div>
              <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                {n.category} · {formatReadableDate(n.updatedAt, false)}
              </p>
              <h2 className="mt-1 text-[15.5px] font-semibold">{n.title}</h2>
              <p className="mt-2 whitespace-pre-wrap text-[13.5px] leading-relaxed text-[#5B556B] dark:text-[#B8B3C8]">
                {n.content}
              </p>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => deleteNote(n.id)}
                className="text-[12px] font-medium text-[#A13E65] hover:underline dark:text-[#F4B8CE]"
              >
                Delete
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* 7. Journal */
export function JournalView() {
  const { state, addJournalEntry, deleteJournalEntry } = usePlanner();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mood, setMood] = useState<JournalEntry['mood']>('Calm');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    addJournalEntry(title.trim() || 'Daily reflection', body.trim(), mood);
    setTitle('');
    setBody('');
  };

  return (
    <div className="view-enter mx-auto max-w-[920px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight">Journal</h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          A quiet page for reflections and moods.
        </p>
      </div>
      <Card>
        <form onSubmit={handleAdd} className="space-y-3">
          <div className="flex flex-wrap gap-2.5">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Entry title..."
              className="min-w-[200px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
            <select
              value={mood}
              onChange={(e) => setMood(e.target.value as JournalEntry['mood'])}
              className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13.5px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            >
              <option>Calm</option>
              <option>Energized</option>
              <option>Grateful</option>
              <option>Reflective</option>
              <option>Tired</option>
            </select>
          </div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder="Write freely about your day..."
            className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <div className="flex justify-end">
            <button type="submit" className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white">
              Save entry
            </button>
          </div>
        </form>
      </Card>
      <div className="space-y-4">
        {state.journalEntries.map((entry) => (
          <Card key={entry.id}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[12px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                  {formatReadableDate(entry.date)} · {entry.mood}
                </p>
                <h2 className="mt-1 text-[17px] font-semibold">{entry.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => deleteJournalEntry(entry.id)}
                aria-label={`Delete ${entry.title}`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#FAE8EF] hover:text-[#A13E65]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#5B556B] dark:text-[#B8B3C8]">
              {entry.body}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
}

/* 8. Finance Tracker */
export function FinanceTrackerView() {
  const { state, addFinanceEntry, deleteFinanceEntry } = usePlanner();
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState('Living');

  const income = state.financeEntries.filter((f) => f.type === 'income').reduce((a, b) => a + b.amount, 0);
  const expense = state.financeEntries.filter((f) => f.type === 'expense').reduce((a, b) => a + b.amount, 0);
  const balance = income - expense;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!title.trim() || !Number.isFinite(num) || num <= 0) return;
    addFinanceEntry(title.trim(), num, type, category);
    setTitle('');
    setAmount('');
  };

  return (
    <div className="view-enter mx-auto max-w-[1040px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight">Finance Tracker</h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Clear overview of income, spending, and monthly balance.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="planner-card p-5">
          <p className="text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">Income</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold text-[#236E52] tabular-nums dark:text-[#9BE0C4]">
            +${income.toLocaleString()}
          </p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">Expenses</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold text-[#A13E65] tabular-nums dark:text-[#F4B8CE]">
            −${expense.toLocaleString()}
          </p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">Net balance</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold tabular-nums">
            ${balance.toLocaleString()}
          </p>
        </div>
      </div>
      <Card className="p-4">
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Description..."
            className="min-w-[180px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
            className="w-28 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value as 'income' | 'expense')}
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category"
            className="w-32 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <button type="submit" className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white">
            Log
          </button>
        </form>
      </Card>
      <Card>
        <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
          {state.financeEntries.map((entry) => (
            <li key={entry.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium">{entry.title}</p>
                <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                  {entry.category} · {formatReadableDate(entry.date, false)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`font-mono text-[14px] font-semibold tabular-nums ${
                    entry.type === 'income'
                      ? 'text-[#236E52] dark:text-[#9BE0C4]'
                      : 'text-[#A13E65] dark:text-[#F4B8CE]'
                  }`}
                >
                  {entry.type === 'income' ? '+' : '−'}${entry.amount.toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => deleteFinanceEntry(entry.id)}
                  aria-label={`Delete ${entry.title}`}
                  className="text-[#7B758A] hover:text-[#A13E65]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/* 9. Travel Planner */
export function TravelPlannerView() {
  const { state, addTrip, deleteTrip } = usePlanner();
  const [destination, setDestination] = useState('');
  const [dates, setDates] = useState('');
  const [budget, setBudget] = useState(1200);
  const [status, setStatus] = useState<TripItem['status']>('Dreaming');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination.trim()) return;
    addTrip(destination.trim(), dates.trim() || 'TBD 2027', Number(budget) || 0, status, 'sky' as PastelColor);
    setDestination('');
    setDates('');
  };

  return (
    <div className="view-enter mx-auto max-w-[1040px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight">Travel Planner</h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Map out 2027 getaways, dates, and travel budgets.
        </p>
      </div>
      <Card className="p-4">
        <form onSubmit={handleAdd} className="flex flex-wrap gap-2.5">
          <input
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Destination..."
            className="min-w-[180px] flex-1 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <input
            type="text"
            value={dates}
            onChange={(e) => setDates(e.target.value)}
            placeholder="Dates (e.g., May 2027)"
            className="w-40 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[14px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <input
            type="number"
            min={0}
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            aria-label="Trip budget"
            className="w-28 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as TripItem['status'])}
            className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
          >
            <option>Dreaming</option>
            <option>Planning</option>
            <option>Booked</option>
          </select>
          <button type="submit" className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white">
            Add trip
          </button>
        </form>
      </Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {state.trips.map((tr) => {
          const st = PASTEL_STYLES[tr.color];
          return (
            <Card key={tr.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">{tr.status}</p>
                  <h2 className="mt-1 text-[16px] font-semibold">{tr.destination}</h2>
                </div>
                <span className={`mt-1 h-2.5 w-2.5 rounded-full ${st.dot}`} />
              </div>
              <p className="mt-2 text-[13px] text-[#5B556B] dark:text-[#B8B3C8]">{tr.dates}</p>
              <div className="mt-4 flex items-center justify-between border-t border-[#EFECE4] pt-3 dark:border-[#262939]">
                <span className="font-mono text-[13.5px] font-semibold tabular-nums">
                  ${tr.budget.toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => deleteTrip(tr.id)}
                  className="text-[12px] font-medium text-[#A13E65] hover:underline dark:text-[#F4B8CE]"
                >
                  Remove
                </button>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/* 10. Statistics */
export function StatisticsView() {
  const { state, todayISO } = usePlanner();
  const isDark = state.theme === 'dark';
  const last7 = getLastNDays(7, todayISO);

  const habitSeries = last7.map((iso) => ({
    day: getDayShortLabel(iso),
    completed: state.habits.filter((h) => h.completedDates.includes(iso)).length,
  }));

  const studySeries = state.studySubjects.map((s) => ({
    subject: s.subject,
    hours: s.hours,
    target: s.targetHours,
  }));

  const completedTasks = state.tasks.filter((t) => t.completed).length;

  return (
    <div className="view-enter mx-auto max-w-[1160px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight">Statistics</h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Gentle visual overview of your tasks, habits, and study time.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="planner-card p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Total tasks</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold tabular-nums">{state.tasks.length}</p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Completed</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold tabular-nums">{completedTasks}</p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">Active habits</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold tabular-nums">{state.habits.length}</p>
        </div>
        <div className="planner-card p-5">
          <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">2027 events</p>
          <p className="mt-1.5 font-mono text-[24px] font-semibold tabular-nums">{state.events.length}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Habit consistency (7 days)" subtitle="Habits completed per day" />
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={habitSeries} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? '#2A2D3E' : '#ECE8DF'} />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 12 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                    backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                    color: isDark ? '#F2F0F7' : '#1E1B2E',
                  }}
                />
                <Area type="monotone" dataKey="completed" name="Habits done" stroke="#5BB693" fill="#5BB693" fillOpacity={0.22} strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Study hours by subject" subtitle="Logged vs weekly target" />
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={studySeries} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? '#2A2D3E' : '#ECE8DF'} />
                <XAxis dataKey="subject" axisLine={false} tickLine={false} tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 12 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
                    backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
                    color: isDark ? '#F2F0F7' : '#1E1B2E',
                  }}
                />
                <Bar dataKey="hours" name="Logged" fill="#8E78DB" radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="target" name="Target" fill={isDark ? '#2E3245' : '#E3DFD6'} radius={[6, 6, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
}
