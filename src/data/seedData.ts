import type { ModuleId, PastelColor, PlannerState } from '../types/planner';
import { addDaysISO, getTodayISO } from '../utils/dateUtils';

export const USER_AVATAR_URL = '/src/assets/images/planner_user_avatar_1798476558294.jpg';
export const HERO_STILLLIFE_URL = '/src/assets/images/planner_hero_stilllife_1798476559769.jpg';

export interface NavItemConfig {
  id: ModuleId;
  label: string;
  section: 'Overview' | 'Planning' | 'Wellbeing' | 'Workspace';
  description: string;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: 'Dashboard', section: 'Overview', description: 'Your daily command center and rhythm.' },
  { id: 'calendar', label: 'Calendar', section: 'Overview', description: 'Plan every month, week, and milestone across 2027.' },
  { id: 'daily-planner', label: 'Daily Planner', section: 'Planning', description: 'Shape today with calm time blocks and priorities.' },
  { id: 'tasks', label: 'Task Manager', section: 'Planning', description: 'Capture, organize, edit, and complete your to-dos.' },
  { id: 'goals', label: 'Goals', section: 'Planning', description: 'Track meaningful milestones for 2027.' },
  { id: 'habits', label: 'Habit Tracker', section: 'Wellbeing', description: 'Build steady routines with streaks and weekly grids.' },
  { id: 'study', label: 'Study Planner', section: 'Wellbeing', description: 'Monitor focused learning hours across subjects.' },
  { id: 'health', label: 'Health Tracker', section: 'Wellbeing', description: 'Hydration, sleep, movement, and calm check-ins.' },
  { id: 'reading', label: 'Reading Tracker', section: 'Wellbeing', description: 'Log books, page progress, and reading intentions.' },
  { id: 'notes', label: 'Notes', section: 'Workspace', description: 'Quick ideas, meeting notes, and reference snippets.' },
  { id: 'journal', label: 'Journal', section: 'Workspace', description: 'Reflect on your days, moods, and small wins.' },
  { id: 'finance', label: 'Finance Tracker', section: 'Workspace', description: 'Track monthly income, expenses, and savings goals.' },
  { id: 'travel', label: 'Travel Planner', section: 'Workspace', description: 'Map out 2027 trips, bookings, and budgets.' },
  { id: 'statistics', label: 'Statistics', section: 'Workspace', description: 'Visual trends across your tasks, habits, and focus.' },
  { id: 'settings', label: 'Settings', section: 'Workspace', description: 'Theme, profile, backups, and workspace preferences.' },
];

export const QUOTES = [
  {
    text: 'Small, gentle progress repeated daily builds the year you dream about.',
    author: 'Morning Reflection',
  },
  {
    text: 'Clarity comes from choosing what matters today, not from doing everything at once.',
    author: 'Calm Productivity',
  },
  {
    text: 'You do not need a louder schedule—you need a kinder rhythm that leaves room to breathe.',
    author: '2027 Intention',
  },
  {
    text: 'Discipline feels lighter when it is rooted in curiosity and self-respect.',
    author: 'Weekly Note',
  },
  {
    text: 'Every finished task is a quiet promise kept to your future self.',
    author: 'Focus Journal',
  },
];

export const PASTEL_STYLES: Record<
  PastelColor,
  {
    label: string;
    softBg: string;
    softText: string;
    dot: string;
    barHex: string;
    borderSoft: string;
  }
> = {
  lavender: {
    label: 'Lavender',
    softBg: 'bg-[#EFEBF9] dark:bg-[#2A2542]',
    softText: 'text-[#5A42A8] dark:text-[#CFC3FA]',
    dot: 'bg-[#7C65C9]',
    barHex: '#8E78DB',
    borderSoft: 'border-[#DDD5F5] dark:border-[#3D3560]',
  },
  sky: {
    label: 'Light Blue',
    softBg: 'bg-[#E5F1FA] dark:bg-[#1E2E3F]',
    softText: 'text-[#2D679B] dark:text-[#A9D1F5]',
    dot: 'bg-[#4A8AC2]',
    barHex: '#63A1D6',
    borderSoft: 'border-[#CCE2F4] dark:border-[#2C445D]',
  },
  pink: {
    label: 'Soft Pink',
    softBg: 'bg-[#FAE8EF] dark:bg-[#382330]',
    softText: 'text-[#A13E65] dark:text-[#F4B8CE]',
    dot: 'bg-[#C95F86]',
    barHex: '#D87A9E',
    borderSoft: 'border-[#F2D0DE] dark:border-[#4F3143]',
  },
  mint: {
    label: 'Mint Green',
    softBg: 'bg-[#E3F4EC] dark:bg-[#1C332B]',
    softText: 'text-[#236E52] dark:text-[#9BE0C4]',
    dot: 'bg-[#3E9B78]',
    barHex: '#5BB693',
    borderSoft: 'border-[#C6E8D9] dark:border-[#2B4E42]',
  },
  honey: {
    label: 'Warm Cream',
    softBg: 'bg-[#F7F0DF] dark:bg-[#332B1F]',
    softText: 'text-[#7F5C1E] dark:text-[#EED096]',
    dot: 'bg-[#B58A3D]',
    barHex: '#CFA558',
    borderSoft: 'border-[#EBDDC0] dark:border-[#4B3F2C]',
  },
};

export function createSeedState(): PlannerState {
  const today = getTodayISO();
  const d = (offset: number) => addDaysISO(today, offset);

  return {
    theme: 'light',
    userName: 'Maya',
    dailyFocusText: 'Draft Q1 creative roadmap & keep a steady afternoon study block.',
    quoteIndex: 0,
    tasks: [
      {
        id: 't-1',
        title: 'Finalize January 2027 priorities & weekly rhythm',
        notes: 'Keep top 3 outcomes clear and realistic.',
        category: 'Planning',
        priority: 'High',
        dueDate: today,
        dueTime: '09:30',
        completed: true,
        color: 'lavender',
        createdAt: d(-2),
      },
      {
        id: 't-2',
        title: 'Review product design notes with Alex',
        notes: 'Share updated Figma link before standup.',
        category: 'Work',
        priority: 'High',
        dueDate: today,
        dueTime: '11:00',
        completed: false,
        color: 'sky',
        createdAt: d(-1),
      },
      {
        id: 't-3',
        title: 'Complete UX research chapter summary',
        notes: 'Focus on synthesis frameworks and interview cadence.',
        category: 'Study',
        priority: 'Medium',
        dueDate: today,
        dueTime: '14:30',
        completed: false,
        color: 'mint',
        createdAt: d(-1),
      },
      {
        id: 't-4',
        title: 'Pick up fresh groceries & chamomile tea',
        notes: 'Oats, spinach, blueberries, herbal tea.',
        category: 'Personal',
        priority: 'Low',
        dueDate: today,
        dueTime: '17:30',
        completed: false,
        color: 'pink',
        createdAt: today,
      },
      {
        id: 't-5',
        title: 'Update monthly savings sheet for January',
        notes: 'Allocate emergency fund transfer.',
        category: 'Finance',
        priority: 'Medium',
        dueDate: d(1),
        dueTime: '10:00',
        completed: false,
        color: 'honey',
        createdAt: today,
      },
      {
        id: 't-6',
        title: 'Book Kyoto spring rail pass reminder',
        notes: 'Compare JR Pass vs point-to-point tickets.',
        category: 'Travel',
        priority: 'Low',
        dueDate: d(3),
        dueTime: '19:00',
        completed: false,
        color: 'sky',
        createdAt: today,
      },
      {
        id: 't-7',
        title: 'Write Sunday weekly reflection entry',
        notes: 'Three highlights and one adjustment.',
        category: 'Personal',
        priority: 'Low',
        dueDate: d(-1),
        dueTime: '20:00',
        completed: true,
        color: 'lavender',
        createdAt: d(-3),
      },
    ],
    habits: [
      {
        id: 'h-1',
        title: 'Morning stretch & breathwork',
        category: 'Health',
        targetDaysPerWeek: 7,
        reminderTime: '07:30',
        color: 'mint',
        completedDates: [d(-6), d(-5), d(-4), d(-3), d(-2), d(-1), today],
        createdAt: d(-30),
      },
      {
        id: 'h-2',
        title: 'Read 20 pages',
        category: 'Learning',
        targetDaysPerWeek: 6,
        reminderTime: '21:15',
        color: 'lavender',
        completedDates: [d(-5), d(-4), d(-2), d(-1), today],
        createdAt: d(-30),
      },
      {
        id: 'h-3',
        title: 'Hydrate (8 cups of water)',
        category: 'Health',
        targetDaysPerWeek: 7,
        reminderTime: '15:00',
        color: 'sky',
        completedDates: [d(-6), d(-4), d(-3), d(-2), d(-1)],
        createdAt: d(-25),
      },
      {
        id: 'h-4',
        title: 'Japanese vocabulary practice',
        category: 'Study',
        targetDaysPerWeek: 5,
        reminderTime: '18:30',
        color: 'pink',
        completedDates: [d(-6), d(-5), d(-3), d(-1), today],
        createdAt: d(-20),
      },
      {
        id: 'h-5',
        title: 'Evening gratitude note',
        category: 'Mindfulness',
        targetDaysPerWeek: 7,
        reminderTime: '21:45',
        color: 'honey',
        completedDates: [d(-4), d(-3), d(-2), d(-1)],
        createdAt: d(-14),
      },
    ],
    events: [
      {
        id: 'e-1',
        title: 'Design critique & coffee',
        date: d(1),
        startTime: '10:30',
        endTime: '11:30',
        category: 'Work',
        location: 'Studio Room B',
        notes: 'Bring printed wireframes.',
        color: 'sky',
      },
      {
        id: 'e-2',
        title: 'New Year reset & vision planning',
        date: '2027-01-01',
        startTime: '10:00',
        endTime: '12:00',
        category: 'Personal',
        location: 'Home Desk',
        notes: 'Map top 5 themes for 2027.',
        color: 'lavender',
      },
      {
        id: 'e-3',
        title: 'Pottery workshop trial',
        date: '2027-01-04',
        startTime: '18:00',
        endTime: '20:00',
        category: 'Creative',
        location: 'Clay & Calm Studio',
        color: 'pink',
      },
      {
        id: 'e-4',
        title: 'Monthly study check-in',
        date: '2027-01-08',
        startTime: '15:00',
        endTime: '16:00',
        category: 'Study',
        location: 'Public Library',
        color: 'mint',
      },
      {
        id: 'e-5',
        title: 'Weekend hike at Cedar Ridge',
        date: '2027-01-16',
        startTime: '08:30',
        endTime: '12:30',
        category: 'Health',
        location: 'Cedar Ridge Trailhead',
        color: 'mint',
      },
      {
        id: 'e-6',
        title: 'Dinner with Hannah & Sam',
        date: '2027-01-22',
        startTime: '19:30',
        endTime: '21:30',
        category: 'Social',
        location: 'Olive & Hearth',
        color: 'honey',
      },
      {
        id: 'e-7',
        title: 'Q1 Budget Review',
        date: '2027-01-31',
        startTime: '16:00',
        endTime: '17:00',
        category: 'Finance',
        location: 'Home Desk',
        color: 'honey',
      },
      {
        id: 'e-8',
        title: 'Kyoto trip planning call',
        date: '2027-02-12',
        startTime: '19:00',
        endTime: '20:00',
        category: 'Travel',
        location: 'Video Call',
        color: 'sky',
      },
      {
        id: 'e-9',
        title: 'Cherry blossom trip departure',
        date: '2027-04-03',
        startTime: '09:15',
        category: 'Travel',
        location: 'International Terminal',
        color: 'pink',
      },
    ],
    studySubjects: [
      { id: 's-1', subject: 'UX Research', hours: 6.5, targetHours: 8, color: 'lavender' },
      { id: 's-2', subject: 'TypeScript', hours: 5.0, targetHours: 6, color: 'sky' },
      { id: 's-3', subject: 'Japanese N4', hours: 3.5, targetHours: 5, color: 'pink' },
      { id: 's-4', subject: 'Design Systems', hours: 4.5, targetHours: 5, color: 'mint' },
    ],
    goals: [
      { id: 'g-1', title: 'Complete Japanese N4 conversational track', category: 'Learning', progress: 42, targetDate: '2027-06-30', color: 'pink' },
      { id: 'g-2', title: 'Read 24 thoughtful books in 2027', category: 'Reading', progress: 21, targetDate: '2027-12-20', color: 'lavender' },
      { id: 'g-3', title: 'Build a 6-month calm emergency fund', category: 'Finance', progress: 68, targetDate: '2027-09-30', color: 'honey' },
      { id: 'g-4', title: 'Run a relaxed 10K along the river path', category: 'Health', progress: 55, targetDate: '2027-05-15', color: 'mint' },
    ],
    books: [
      { id: 'b-1', title: 'Slow Productivity', author: 'Cal Newport', pagesRead: 148, totalPages: 256, status: 'Reading', color: 'lavender' },
      { id: 'b-2', title: 'The Things You Can See Only When You Slow Down', author: 'Haemin Sunim', pagesRead: 288, totalPages: 288, status: 'Finished', color: 'mint' },
      { id: 'b-3', title: 'Sweet Bean Paste', author: 'Durian Sukegawa', pagesRead: 0, totalPages: 212, status: 'Up Next', color: 'pink' },
    ],
    notes: [
      { id: 'n-1', title: 'Morning desk reset checklist', content: 'Clear yesterday’s cups, open notebook to today’s top three priorities, put phone on Do Not Disturb until 11 AM.', category: 'Routine', updatedAt: today, color: 'honey' },
      { id: 'n-2', title: 'Kyoto café & stationery list', content: 'Kakimori Tokyo, Weekenders Coffee, Kurasu Kyoto, Travellers Factory.', category: 'Travel', updatedAt: d(-2), color: 'sky' },
      { id: 'n-3', title: '2027 word of the year: Steadiness', content: 'Choose gentle consistency over dramatic sprints.', category: 'Reflection', updatedAt: d(-5), color: 'lavender' },
    ],
    journalEntries: [
      {
        id: 'j-1',
        date: today,
        mood: 'Calm',
        title: 'A quiet start before the new year turns',
        body: 'Made warm tea before opening the laptop. Setting fewer, kinder goals for January already feels lighter than last year’s long list.',
      },
      {
        id: 'j-2',
        date: d(-2),
        mood: 'Grateful',
        title: 'Long walk under pale winter sun',
        body: 'Spoke with Mom on the phone for forty minutes and came back feeling grounded and clear-headed.',
      },
    ],
    financeEntries: [
      { id: 'f-1', title: 'Monthly salary deposit', amount: 4200, type: 'income', category: 'Income', date: d(-3) },
      { id: 'f-2', title: 'Apartment rent & utilities', amount: 1450, type: 'expense', category: 'Housing', date: d(-2) },
      { id: 'f-3', title: 'Groceries & farmers market', amount: 128, type: 'expense', category: 'Food', date: d(-1) },
      { id: 'f-4', title: 'Design books & stationery', amount: 46, type: 'expense', category: 'Learning', date: today },
      { id: 'f-5', title: 'High-yield savings transfer', amount: 750, type: 'expense', category: 'Savings', date: today },
    ],
    trips: [
      { id: 'tr-1', destination: 'Kyoto & Uji, Japan', dates: 'Apr 3 – Apr 14, 2027', budget: 3200, status: 'Booked', color: 'pink' },
      { id: 'tr-2', destination: 'Vancouver Island Coast', dates: 'Aug 18 – Aug 24, 2027', budget: 1150, status: 'Planning', color: 'mint' },
      { id: 'tr-3', destination: 'Lisbon Autumn Retreat', dates: 'October 2027', budget: 2400, status: 'Dreaming', color: 'sky' },
    ],
    healthLog: {
      waterCups: 5,
      waterGoal: 8,
      sleepHours: 7.5,
      sleepGoal: 8,
      steps: 6420,
      stepsGoal: 9000,
      mindfulMinutes: 15,
      mindfulGoal: 20,
    },
    timeBlocks: [
      { id: 'tb-1', time: '08:00', title: 'Morning stretch, tea & daily review', duration: '45 min', done: true, color: 'mint' },
      { id: 'tb-2', time: '09:30', title: 'Deep work: January 2027 roadmap', duration: '90 min', done: true, color: 'lavender' },
      { id: 'tb-3', time: '11:30', title: 'Design sync with Alex', duration: '45 min', done: false, color: 'sky' },
      { id: 'tb-4', time: '14:00', title: 'Study block: UX research notes', duration: '75 min', done: false, color: 'pink' },
      { id: 'tb-5', time: '17:30', title: 'Neighborhood walk & grocery run', duration: '50 min', done: false, color: 'honey' },
    ],
  };
}
