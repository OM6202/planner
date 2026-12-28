import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type {
  BookItem,
  CalendarEvent,
  FinanceEntry,
  GoalItem,
  HabitItem,
  JournalEntry,
  NoteItem,
  PastelColor,
  PlannerState,
  StudySession,
  TaskItem,
  TripItem,
} from '../types/planner';
import { createSeedState, QUOTES } from '../data/seedData';
import { generateId, getTodayISO } from '../utils/dateUtils';

const STORAGE_KEY = 'my-2027-life-planner-v1';

interface PlannerContextValue {
  state: PlannerState;
  todayISO: string;
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  setUserName: (name: string) => void;
  setDailyFocusText: (text: string) => void;
  nextQuote: () => void;

  // Tasks
  addTask: (task: Omit<TaskItem, 'id' | 'createdAt' | 'completed'>) => void;
  updateTask: (id: string, patch: Partial<TaskItem>) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;

  // Habits
  addHabit: (habit: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => void;
  updateHabit: (id: string, patch: Partial<HabitItem>) => void;
  toggleHabitDate: (id: string, isoDate: string) => void;
  deleteHabit: (id: string) => void;

  // Events
  addEvent: (event: Omit<CalendarEvent, 'id'>) => void;
  updateEvent: (id: string, patch: Partial<CalendarEvent>) => void;
  deleteEvent: (id: string) => void;

  // Study
  updateStudyHours: (id: string, delta: number) => void;
  addStudySubject: (subject: string, targetHours: number, color: PastelColor) => void;

  // Time blocks
  toggleTimeBlock: (id: string) => void;
  addTimeBlock: (time: string, title: string, duration: string, color: PastelColor) => void;
  deleteTimeBlock: (id: string) => void;

  // Goals
  addGoal: (title: string, category: string, targetDate: string, color: PastelColor) => void;
  updateGoalProgress: (id: string, progress: number) => void;
  deleteGoal: (id: string) => void;

  // Health
  updateHealthLog: (patch: Partial<PlannerState['healthLog']>) => void;

  // Books
  addBook: (title: string, author: string, totalPages: number, color: PastelColor) => void;
  updateBookProgress: (id: string, pagesRead: number) => void;
  deleteBook: (id: string) => void;

  // Notes
  addNote: (title: string, content: string, category: string, color: PastelColor) => void;
  deleteNote: (id: string) => void;

  // Journal
  addJournalEntry: (title: string, body: string, mood: JournalEntry['mood']) => void;
  deleteJournalEntry: (id: string) => void;

  // Finance
  addFinanceEntry: (title: string, amount: number, type: 'income' | 'expense', category: string) => void;
  deleteFinanceEntry: (id: string) => void;

  // Trips
  addTrip: (destination: string, dates: string, budget: number, status: TripItem['status'], color: PastelColor) => void;
  deleteTrip: (id: string) => void;

  // Data management
  exportData: () => string;
  importData: (rawJson: string) => boolean;
  resetSampleData: () => void;
  clearAllData: () => void;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);

function loadInitialState(): PlannerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as Partial<PlannerState>;
    const seed = createSeedState();
    return {
      ...seed,
      ...parsed,
      healthLog: { ...seed.healthLog, ...(parsed.healthLog ?? {}) },
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : seed.tasks,
      habits: Array.isArray(parsed.habits) ? parsed.habits : seed.habits,
      events: Array.isArray(parsed.events) ? parsed.events : seed.events,
      studySubjects: Array.isArray(parsed.studySubjects) ? parsed.studySubjects : seed.studySubjects,
      goals: Array.isArray(parsed.goals) ? parsed.goals : seed.goals,
      books: Array.isArray(parsed.books) ? parsed.books : seed.books,
      notes: Array.isArray(parsed.notes) ? parsed.notes : seed.notes,
      journalEntries: Array.isArray(parsed.journalEntries) ? parsed.journalEntries : seed.journalEntries,
      financeEntries: Array.isArray(parsed.financeEntries) ? parsed.financeEntries : seed.financeEntries,
      trips: Array.isArray(parsed.trips) ? parsed.trips : seed.trips,
      timeBlocks: Array.isArray(parsed.timeBlocks) ? parsed.timeBlocks : seed.timeBlocks,
    };
  } catch {
    return createSeedState();
  }
}

export function PlannerProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PlannerState>(loadInitialState);
  const todayISO = getTodayISO();

  // Persist to localStorage whenever state changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [state]);

  // Sync Tailwind v4 class-based dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  const setTheme = useCallback((theme: 'light' | 'dark') => {
    setState((prev) => ({ ...prev, theme }));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((prev) => ({ ...prev, theme: prev.theme === 'light' ? 'dark' : 'light' }));
  }, []);

  const setUserName = useCallback((userName: string) => {
    setState((prev) => ({ ...prev, userName }));
  }, []);

  const setDailyFocusText = useCallback((dailyFocusText: string) => {
    setState((prev) => ({ ...prev, dailyFocusText }));
  }, []);

  const nextQuote = useCallback(() => {
    setState((prev) => ({ ...prev, quoteIndex: (prev.quoteIndex + 1) % QUOTES.length }));
  }, []);

  // Tasks
  const addTask = useCallback(
    (task: Omit<TaskItem, 'id' | 'createdAt' | 'completed'>) => {
      const item: TaskItem = {
        ...task,
        id: generateId('t'),
        completed: false,
        createdAt: todayISO,
      };
      setState((prev) => ({ ...prev, tasks: [item, ...prev.tasks] }));
    },
    [todayISO]
  );

  const updateTask = useCallback((id: string, patch: Partial<TaskItem>) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  }, []);

  const toggleTask = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)),
    }));
  }, []);

  const deleteTask = useCallback((id: string) => {
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== id) }));
  }, []);

  // Habits
  const addHabit = useCallback(
    (habit: Omit<HabitItem, 'id' | 'createdAt' | 'completedDates'>) => {
      const item: HabitItem = {
        ...habit,
        id: generateId('h'),
        completedDates: [],
        createdAt: todayISO,
      };
      setState((prev) => ({ ...prev, habits: [...prev.habits, item] }));
    },
    [todayISO]
  );

  const updateHabit = useCallback((id: string, patch: Partial<HabitItem>) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)),
    }));
  }, []);

  const toggleHabitDate = useCallback((id: string, isoDate: string) => {
    setState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => {
        if (h.id !== id) return h;
        const exists = h.completedDates.includes(isoDate);
        return {
          ...h,
          completedDates: exists
            ? h.completedDates.filter((d) => d !== isoDate)
            : [...h.completedDates, isoDate],
        };
      }),
    }));
  }, []);

  const deleteHabit = useCallback((id: string) => {
    setState((prev) => ({ ...prev, habits: prev.habits.filter((h) => h.id !== id) }));
  }, []);

  // Events
  const addEvent = useCallback((event: Omit<CalendarEvent, 'id'>) => {
    const item: CalendarEvent = { ...event, id: generateId('e') };
    setState((prev) => ({ ...prev, events: [...prev.events, item] }));
  }, []);

  const updateEvent = useCallback((id: string, patch: Partial<CalendarEvent>) => {
    setState((prev) => ({
      ...prev,
      events: prev.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  }, []);

  const deleteEvent = useCallback((id: string) => {
    setState((prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== id) }));
  }, []);

  // Study
  const updateStudyHours = useCallback((id: string, delta: number) => {
    setState((prev) => ({
      ...prev,
      studySubjects: prev.studySubjects.map((s) =>
        s.id === id ? { ...s, hours: Math.max(0, Math.round((s.hours + delta) * 10) / 10) } : s
      ),
    }));
  }, []);

  const addStudySubject = useCallback((subject: string, targetHours: number, color: PastelColor) => {
    const item: StudySession = {
      id: generateId('s'),
      subject,
      hours: 0,
      targetHours: Math.max(1, targetHours),
      color,
    };
    setState((prev) => ({ ...prev, studySubjects: [...prev.studySubjects, item] }));
  }, []);

  // Time blocks
  const toggleTimeBlock = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      timeBlocks: prev.timeBlocks.map((b) => (b.id === id ? { ...b, done: !b.done } : b)),
    }));
  }, []);

  const addTimeBlock = useCallback((time: string, title: string, duration: string, color: PastelColor) => {
    setState((prev) => ({
      ...prev,
      timeBlocks: [...prev.timeBlocks, { id: generateId('tb'), time, title, duration, done: false, color }].sort((a, b) =>
        a.time.localeCompare(b.time)
      ),
    }));
  }, []);

  const deleteTimeBlock = useCallback((id: string) => {
    setState((prev) => ({ ...prev, timeBlocks: prev.timeBlocks.filter((b) => b.id !== id) }));
  }, []);

  // Goals
  const addGoal = useCallback((title: string, category: string, targetDate: string, color: PastelColor) => {
    const item: GoalItem = { id: generateId('g'), title, category, targetDate, progress: 0, color };
    setState((prev) => ({ ...prev, goals: [...prev.goals, item] }));
  }, []);

  const updateGoalProgress = useCallback((id: string, progress: number) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === id ? { ...g, progress: Math.min(100, Math.max(0, progress)) } : g)),
    }));
  }, []);

  const deleteGoal = useCallback((id: string) => {
    setState((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== id) }));
  }, []);

  // Health
  const updateHealthLog = useCallback((patch: Partial<PlannerState['healthLog']>) => {
    setState((prev) => ({ ...prev, healthLog: { ...prev.healthLog, ...patch } }));
  }, []);

  // Books
  const addBook = useCallback((title: string, author: string, totalPages: number, color: PastelColor) => {
    const item: BookItem = {
      id: generateId('b'),
      title,
      author,
      pagesRead: 0,
      totalPages: Math.max(1, totalPages),
      status: 'Up Next',
      color,
    };
    setState((prev) => ({ ...prev, books: [item, ...prev.books] }));
  }, []);

  const updateBookProgress = useCallback((id: string, pagesRead: number) => {
    setState((prev) => ({
      ...prev,
      books: prev.books.map((b) => {
        if (b.id !== id) return b;
        const clamped = Math.min(b.totalPages, Math.max(0, pagesRead));
        const status: BookItem['status'] =
          clamped === 0 ? 'Up Next' : clamped >= b.totalPages ? 'Finished' : 'Reading';
        return { ...b, pagesRead: clamped, status };
      }),
    }));
  }, []);

  const deleteBook = useCallback((id: string) => {
    setState((prev) => ({ ...prev, books: prev.books.filter((b) => b.id !== id) }));
  }, []);

  // Notes
  const addNote = useCallback(
    (title: string, content: string, category: string, color: PastelColor) => {
      const item: NoteItem = { id: generateId('n'), title, content, category, updatedAt: todayISO, color };
      setState((prev) => ({ ...prev, notes: [item, ...prev.notes] }));
    },
    [todayISO]
  );

  const deleteNote = useCallback((id: string) => {
    setState((prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) }));
  }, []);

  // Journal
  const addJournalEntry = useCallback(
    (title: string, body: string, mood: JournalEntry['mood']) => {
      const item: JournalEntry = { id: generateId('j'), date: todayISO, title, body, mood };
      setState((prev) => ({ ...prev, journalEntries: [item, ...prev.journalEntries] }));
    },
    [todayISO]
  );

  const deleteJournalEntry = useCallback((id: string) => {
    setState((prev) => ({ ...prev, journalEntries: prev.journalEntries.filter((j) => j.id !== id) }));
  }, []);

  // Finance
  const addFinanceEntry = useCallback(
    (title: string, amount: number, type: 'income' | 'expense', category: string) => {
      const item: FinanceEntry = {
        id: generateId('f'),
        title,
        amount: Math.max(0, amount),
        type,
        category,
        date: todayISO,
      };
      setState((prev) => ({ ...prev, financeEntries: [item, ...prev.financeEntries] }));
    },
    [todayISO]
  );

  const deleteFinanceEntry = useCallback((id: string) => {
    setState((prev) => ({ ...prev, financeEntries: prev.financeEntries.filter((f) => f.id !== id) }));
  }, []);

  // Trips
  const addTrip = useCallback(
    (destination: string, dates: string, budget: number, status: TripItem['status'], color: PastelColor) => {
      const item: TripItem = { id: generateId('tr'), destination, dates, budget, status, color };
      setState((prev) => ({ ...prev, trips: [...prev.trips, item] }));
    },
    []
  );

  const deleteTrip = useCallback((id: string) => {
    setState((prev) => ({ ...prev, trips: prev.trips.filter((tr) => tr.id !== id) }));
  }, []);

  // Data management
  const exportData = useCallback(() => JSON.stringify(state, null, 2), [state]);

  const importData = useCallback((rawJson: string) => {
    try {
      const parsed = JSON.parse(rawJson) as Partial<PlannerState>;
      if (!parsed || typeof parsed !== 'object') return false;
      const seed = createSeedState();
      setState({
        ...seed,
        ...parsed,
        healthLog: { ...seed.healthLog, ...(parsed.healthLog ?? {}) },
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetSampleData = useCallback(() => {
    setState((prev) => ({ ...createSeedState(), theme: prev.theme }));
  }, []);

  const clearAllData = useCallback(() => {
    setState((prev) => ({
      theme: prev.theme,
      userName: prev.userName || 'Friend',
      dailyFocusText: '',
      quoteIndex: 0,
      tasks: [],
      habits: [],
      events: [],
      studySubjects: [],
      goals: [],
      books: [],
      notes: [],
      journalEntries: [],
      financeEntries: [],
      trips: [],
      healthLog: {
        waterCups: 0,
        waterGoal: 8,
        sleepHours: 0,
        sleepGoal: 8,
        steps: 0,
        stepsGoal: 9000,
        mindfulMinutes: 0,
        mindfulGoal: 20,
      },
      timeBlocks: [],
    }));
  }, []);

  return (
    <PlannerContext.Provider
      value={{
        state,
        todayISO,
        setTheme,
        toggleTheme,
        setUserName,
        setDailyFocusText,
        nextQuote,
        addTask,
        updateTask,
        toggleTask,
        deleteTask,
        addHabit,
        updateHabit,
        toggleHabitDate,
        deleteHabit,
        addEvent,
        updateEvent,
        deleteEvent,
        updateStudyHours,
        addStudySubject,
        toggleTimeBlock,
        addTimeBlock,
        deleteTimeBlock,
        addGoal,
        updateGoalProgress,
        deleteGoal,
        updateHealthLog,
        addBook,
        updateBookProgress,
        deleteBook,
        addNote,
        deleteNote,
        addJournalEntry,
        deleteJournalEntry,
        addFinanceEntry,
        deleteFinanceEntry,
        addTrip,
        deleteTrip,
        exportData,
        importData,
        resetSampleData,
        clearAllData,
      }}
    >
      {children}
    </PlannerContext.Provider>
  );
}

export function usePlanner(): PlannerContextValue {
  const ctx = useContext(PlannerContext);
  if (!ctx) throw new Error('usePlanner must be used inside PlannerProvider');
  return ctx;
}
