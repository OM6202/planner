export type ModuleId =
  | 'dashboard'
  | 'calendar'
  | 'assistant'
  | 'daily-planner'
  | 'tasks'
  | 'goals'
  | 'habits'
  | 'study'
  | 'health'
  | 'reading'
  | 'garden'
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
  completedAt?: string; // YYYY-MM-DD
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
  coverUrl?: string;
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
  pinned?: boolean;
  updatedAt: string;
  color: PastelColor;
}

export interface JournalEntry {
  id: string;
  date: string;
  mood: 'Calm' | 'Energized' | 'Grateful' | 'Reflective' | 'Tired';
  title: string;
  body: string;
  gratitude?: string;
  highlight?: string;
  intention?: string;
}

export interface FinanceEntry {
  id: string;
  title: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  date: string;
  notes?: string;
}

export interface FinanceBudget {
  id: string;
  budgetMonth: string; // YYYY-MM-01 (first day of month)
  category: string | null; // null = overall monthly budget
  amount: number;
}

export type TripChecklistCategory =
  | 'Documents'
  | 'Clothes'
  | 'Electronics'
  | 'Toiletries'
  | 'Medicines'
  | 'Essentials'
  | 'Other';

export type TravelExpenseCategory =
  | 'Transport'
  | 'Accommodation'
  | 'Food'
  | 'Shopping'
  | 'Activities'
  | 'Tickets'
  | 'Other';

export interface TravelExpense {
  id: string;
  tripId: string;
  title: string;
  amount: number;
  category: TravelExpenseCategory | string;
  date: string; // YYYY-MM-DD (maps to travel_expenses.expense_date)
  notes?: string;
  isPaid: boolean; // maps to travel_expenses.is_paid
}

export interface TripActivity {
  id: string;
  day: number;
  time: string;
  title: string;
  location?: string;
  notes?: string;
  done?: boolean;
}

export interface TripChecklistItem {
  id: string;
  text: string;
  done: boolean;
  category?: TripChecklistCategory;
  quantity?: number;
  itemType?: 'packing' | 'task';
}

export interface TripItem {
  id: string;
  destination: string;
  dates: string;
  startDate?: string;
  endDate?: string;
  budget: number;
  status: 'Planning' | 'Booked' | 'Dreaming';
  color: PastelColor;
  notes?: string;
  activities?: TripActivity[];
  checklist?: TripChecklistItem[];
}

export interface WorkoutItem {
  id: string;
  date: string; // YYYY-MM-DD (maps to workouts.workout_date)
  name?: string; // maps to workouts.name (falls back to type for legacy local records)
  type: string; // maps to workouts.type
  durationMinutes: number; // maps to workouts.duration_minutes
  intensity: 'Light' | 'Moderate' | 'Vigorous'; // maps to workouts.intensity
  notes?: string; // maps to workouts.notes
}

export interface HealthDayRecord {
  date: string; // YYYY-MM-DD
  waterCups: number;
  sleepHours: number;
  exerciseMinutes: number;
  steps: number;
  mindfulMinutes: number;
}

export interface TimeBlock {
  id: string;
  date?: string; // YYYY-MM-DD (maps to daily_activities.activity_date)
  time: string; // HH:mm (maps to daily_activities.start_time)
  title: string;
  duration: string; // e.g., '45 min', '90 min' (maps to daily_activities.duration)
  done: boolean;
  color: PastelColor;
}

export interface PlannerState {
  theme: 'light' | 'dark';
  userName: string;
  dailyFocusText: string;
  quoteIndex: number;
  readingGoal: number;
  monthlyBudget: number;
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
  travelExpenses: TravelExpense[];
  healthLog: {
    waterCups: number;
    waterGoal: number;
    sleepHours: number;
    sleepGoal: number;
    exerciseMinutes: number;
    exerciseGoal: number;
    steps: number;
    stepsGoal: number;
    mindfulMinutes: number;
    mindfulGoal: number;
  };
  healthHistory: HealthDayRecord[];
  workouts: WorkoutItem[];
  timeBlocks: TimeBlock[];
}

// =============================================================================
// Phase 3: Gamified Garden & Notifications/Reminders (Stage 1 Data Layer)
// =============================================================================

export type GardenPlantSpeciesId =
  | 'lavender_sprig'
  | 'sky_bellflower'
  | 'sakura_blossom'
  | 'mint_fern'
  | 'honey_sunflower'
  | 'moon_lily'
  | 'peony_bud'
  | 'clover_cluster';

export type GardenGrowthStage = 'seed' | 'sprout' | 'bud' | 'bloom';

export type GardenBadgeId =
  | 'first_seed'
  | 'seven_day_rhythm'
  | 'focus_scholar'
  | 'goal_finisher'
  | 'balanced_week'
  | 'bookworm'
  | 'traveler'
  | 'zen_gardener';

export interface GardenPlot {
  index: number; // 0-based slot in garden grid
  speciesId: GardenPlantSpeciesId | null;
  waterCount: number; // total waterings applied to this plot
  plantedDate: string | null; // YYYY-MM-DD
  lastWateredDate: string | null; // YYYY-MM-DD
}

export interface GardenProgress {
  xp: number;
  dewDrops: number;
  streakDays: number;
  lastWateredDate: string | null; // YYYY-MM-DD
  unlockedBadges: GardenBadgeId[];
  gardenPlots: GardenPlot[];
  awardedEvents: string[]; // deterministic anti-farming keys e.g. task:<id>, habit:<id>:<date>
  initializedFromHistory: boolean;
}

export type AllowedEventLeadMinutes = 0 | 5 | 10 | 15 | 30 | 60;

export interface NotificationSettings {
  enabled: boolean;
  browserNotifications: boolean;
  soundEnabled: boolean;
  remindTasks: boolean;
  remindHabits: boolean;
  remindEvents: boolean;
  remindGoals: boolean;
  eventLeadMinutes: AllowedEventLeadMinutes;
  goalLeadDays: number; // 0–30
  dailyDigestTime: string; // HH:mm
  quietHoursStart: string | null; // HH:mm or null
  quietHoursEnd: string | null; // HH:mm or null
}

export type ReminderSourceType = 'task' | 'habit' | 'event' | 'goal';

export type ReminderUrgency = 'upcoming' | 'due_now' | 'overdue';

export interface ActiveReminder {
  key: string; // deterministic duplicate-prevention key
  sourceType: ReminderSourceType;
  sourceId: string;
  title: string;
  body: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime?: string; // HH:mm
  triggerAtISO: string; // ISO date-time string for display/sorting
  urgency: ReminderUrgency;
  color: PastelColor;
}

