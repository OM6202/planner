export type ModuleId =
  | 'dashboard'
  | 'calendar'
  | 'daily-planner'
  | 'tasks'
  | 'goals'
  | 'habits'
  | 'study'
  | 'health'
  | 'reading'
  | 'notes'
  | 'journal'
  | 'finance'
  | 'travel'
  | 'statistics'
  | 'settings';

export type PastelColor = 'lavender' | 'sky' | 'pink' | 'mint' | 'honey';

export type Priority = 'High' | 'Medium' | 'Low';

export interface TaskItem {
  id: string;
  title: string;
  notes?: string;
  category: string;
  priority: Priority;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
  completed: boolean;
  color: PastelColor;
  createdAt: string;
}

export interface HabitItem {
  id: string;
  title: string;
  category: string;
  targetDaysPerWeek: number;
  reminderTime?: string;
  color: PastelColor;
  completedDates: string[]; // YYYY-MM-DD[]
  createdAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string;
  category: string;
  location?: string;
  notes?: string;
  color: PastelColor;
}

export interface StudySession {
  id: string;
  subject: string;
  hours: number;
  targetHours: number;
  color: PastelColor;
}

export interface GoalItem {
  id: string;
  title: string;
  category: string;
  progress: number; // 0-100
  targetDate: string;
  color: PastelColor;
}

export interface BookItem {
  id: string;
  title: string;
  author: string;
  pagesRead: number;
  totalPages: number;
  status: 'Reading' | 'Finished' | 'Up Next';
  color: PastelColor;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  category: string;
  updatedAt: string;
  color: PastelColor;
}

export interface JournalEntry {
  id: string;
  date: string;
  mood: 'Calm' | 'Energized' | 'Grateful' | 'Reflective' | 'Tired';
  title: string;
  body: string;
}

export interface FinanceEntry {
  id: string;
  title: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  date: string;
}

export interface TripItem {
  id: string;
  destination: string;
  dates: string;
  budget: number;
  status: 'Planning' | 'Booked' | 'Dreaming';
  color: PastelColor;
}

export interface PlannerState {
  theme: 'light' | 'dark';
  userName: string;
  dailyFocusText: string;
  quoteIndex: number;
  tasks: TaskItem[];
  habits: HabitItem[];
  events: CalendarEvent[];
  studySubjects: StudySession[];
  goals: GoalItem[];
  books: BookItem[];
  notes: NoteItem[];
  journalEntries: JournalEntry[];
  financeEntries: FinanceEntry[];
  trips: TripItem[];
  healthLog: {
    waterCups: number;
    waterGoal: number;
    sleepHours: number;
    sleepGoal: number;
    steps: number;
    stepsGoal: number;
    mindfulMinutes: number;
    mindfulGoal: number;
  };
  timeBlocks: Array<{
    id: string;
    time: string;
    title: string;
    duration: string;
    done: boolean;
    color: PastelColor;
  }>;
}
