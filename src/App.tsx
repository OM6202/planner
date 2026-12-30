import { useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckSquare,
  CloudUpload,
  Database,
  Flame,
  LayoutDashboard,
  Menu,
  X,
} from 'lucide-react';
import type { CalendarEvent, HabitItem, ModuleId, TaskItem } from './types/planner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PlannerProvider, usePlanner } from './context/PlannerContext';
import { ReminderProvider } from './context/ReminderContext';
import { AuthView } from './components/auth/AuthView';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { ContextDrawer } from './components/layout/ContextDrawer';
import { TaskModal } from './components/modals/TaskModal';
import { HabitModal } from './components/modals/HabitModal';
import { EventModal } from './components/modals/EventModal';
import { DashboardView } from './modules/DashboardView';
import { CalendarView } from './modules/CalendarView';
import { TaskManagerView } from './modules/TaskManagerView';
import { HabitTrackerView } from './modules/HabitTrackerView';
import { SettingsView } from './modules/SettingsView';
import { HealthTrackerView } from './modules/HealthTrackerView';
import { ReadingTrackerView } from './modules/ReadingTrackerView';
import { GardenView } from './modules/GardenView';
import { NotesView } from './modules/NotesView';
import { JournalView } from './modules/JournalView';
import { FinanceTrackerView } from './modules/FinanceTrackerView';
import { TravelPlannerView } from './modules/TravelPlannerView';
import { AssistantView } from './modules/AssistantView';
import {
  DailyPlannerView,
  GoalsView,
  StatisticsView,
  StudyPlannerView,
} from './modules/WorkspaceModules';

const ACTIVE_MODULE_KEY = 'my-2027-active-module';
const SIDEBAR_COLLAPSED_KEY = 'my-2027-sidebar-collapsed';

const MOBILE_QUICK_NAV: Array<{
  id: Extract<ModuleId, 'dashboard' | 'tasks' | 'calendar' | 'habits'>;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'habits', label: 'Habits', icon: Flame },
];

function loadSidebarCollapsed(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    if (saved === 'false') return false;
    if (saved === 'true') return true;
  } catch {
    // Ignore storage read errors
  }
  return true;
}

const VALID_MODULES: ModuleId[] = [
  'dashboard',
  'calendar',
  'assistant',
  'daily-planner',
  'tasks',
  'goals',
  'habits',
  'study',
  'health',
  'reading',
  'garden',
  'notes',
  'journal',
  'finance',
  'travel',
  'statistics',
  'settings',
];

function loadActiveModule(): ModuleId {
  try {
    const saved = localStorage.getItem(ACTIVE_MODULE_KEY) as ModuleId | null;
    if (saved && VALID_MODULES.includes(saved)) return saved;
  } catch {
    // Ignore storage read errors
  }
  return 'dashboard';
}

function PlannerShell() {
  const {
    todayISO,
    addTask,
    updateTask,
    addHabit,
    updateHabit,
    addEvent,
    updateEvent,
    deleteEvent,
    cloudStatus,
    cloudError,
    hasPendingMigration,
    localBackupCount,
    migrateLocalToCloud,
    dismissMigrationPrompt,
    syncNow,
  } = usePlanner();
  const { user } = useAuth();
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [migrating, setMigrating] = useState(false);

  useEffect(() => {
    setBannerNotice(null);
  }, [user?.id]);

  const [activeModule, setActiveModule] = useState<ModuleId>(loadActiveModule);
  const [pendingTripId, setPendingTripId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(loadSidebarCollapsed);
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_MODULE_KEY, activeModule);
    } catch {
      // Ignore storage write errors
    }
  }, [activeModule]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed));
    } catch {
      // Ignore storage write errors
    }
  }, [sidebarCollapsed]);

  // Modals
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitItem | null>(null);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [eventDefaultDate, setEventDefaultDate] = useState(todayISO);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const openNewTask = () => {
    setEditingTask(null);
    setTaskModalOpen(true);
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setTaskModalOpen(true);
  };

  const openNewHabit = () => {
    setEditingHabit(null);
    setHabitModalOpen(true);
  };

  const openEditHabit = (habit: HabitItem) => {
    setEditingHabit(habit);
    setHabitModalOpen(true);
  };

  const openNewEvent = (defaultDate = todayISO) => {
    setEditingEvent(null);
    setEventDefaultDate(defaultDate);
    setEventModalOpen(true);
  };

  const openEditEvent = (event: CalendarEvent) => {
    setEditingEvent(event);
    setEventDefaultDate(event.date);
    setEventModalOpen(true);
  };

  const renderActiveModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return (
          <DashboardView
            now={now}
            onNavigate={setActiveModule}
            onOpenNewTask={openNewTask}
            onEditTask={openEditTask}
            onOpenNewHabit={openNewHabit}
            onOpenNewEvent={openNewEvent}
            onOpenTrip={(tripId) => {
              setPendingTripId(tripId);
              setActiveModule('travel');
            }}
          />
        );
      case 'calendar':
        return <CalendarView onOpenNewEvent={openNewEvent} onEditEvent={openEditEvent} />;
      case 'assistant':
        return <AssistantView />;
      case 'daily-planner':
        return <DailyPlannerView onOpenNewTask={openNewTask} onEditTask={openEditTask} />;
      case 'tasks':
        return <TaskManagerView onOpenNewTask={openNewTask} onEditTask={openEditTask} />;
      case 'goals':
        return <GoalsView />;
      case 'habits':
        return <HabitTrackerView onOpenNewHabit={openNewHabit} onEditHabit={openEditHabit} />;
      case 'study':
        return <StudyPlannerView />;
      case 'health':
        return <HealthTrackerView />;
      case 'reading':
        return <ReadingTrackerView />;
      case 'garden':
        return <GardenView />;
      case 'notes':
        return <NotesView />;
      case 'journal':
        return <JournalView />;
      case 'finance':
        return <FinanceTrackerView />;
      case 'travel':
        return (
          <TravelPlannerView
            initialSelectedTripId={pendingTripId}
            onConsumeInitialTrip={() => setPendingTripId(null)}
          />
        );
      case 'statistics':
        return <StatisticsView />;
      case 'settings':
        return <SettingsView />;
    }
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-[var(--duration-base)]">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeModule={activeModule}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onQuickAddTask={openNewTask}
          onNavigate={setActiveModule}
          contextDrawerOpen={contextDrawerOpen}
          onToggleContextDrawer={() => setContextDrawerOpen((o) => !o)}
          now={now}
        />

        <main className="min-w-0 flex-1 px-4 py-6 pb-20 sm:px-6 md:pb-6 lg:px-8 lg:py-7">
          {cloudStatus === 'error' && cloudError && (
            <div
              role="alert"
              className="mx-auto mb-5 flex max-w-[1280px] flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-4 py-3 text-[13px] text-[var(--semantic-danger-text)]"
            >
              <span>Cloud sync error: {cloudError}. Your changes remain saved in this browser.</span>
              <button
                type="button"
                onClick={() => {
                  void syncNow().catch(() => {});
                }}
                className="font-medium underline underline-offset-2 whitespace-nowrap"
              >
                Retry sync
              </button>
            </div>
          )}

          {cloudStatus === 'loading' && (
            <div
              role="status"
              className="mx-auto mb-5 flex max-w-[1280px] items-center gap-2 rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5 text-[13px] text-[var(--text-secondary)]"
            >
              Loading your saved planner data...
            </div>
          )}

          {cloudStatus === 'schema-missing' && (
            <div
              role="status"
              className="mx-auto mb-5 flex max-w-[1280px] flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] px-4 py-3 text-[13px] text-[var(--semantic-warning-text)]"
            >
              <span className="inline-flex items-center gap-2">
                <Database className="h-4 w-4 shrink-0" />
                <span>
                  Supabase tables are not created yet. Your data is safe in local storage — run{' '}
                  <code className="font-mono text-[12px] font-semibold">
                    supabase/migrations/2027_life_planner_full_schema.sql
                  </code>{' '}
                  in your Supabase SQL Editor, then click Check tables in Settings.
                </span>
              </span>
              <button
                type="button"
                onClick={() => setActiveModule('settings')}
                className="font-medium underline underline-offset-2 whitespace-nowrap"
              >
                Open Settings
              </button>
            </div>
          )}

          {hasPendingMigration && cloudStatus !== 'schema-missing' && (
            <div
              role="status"
              className="mx-auto mb-5 flex max-w-[1280px] flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] px-4 py-3 text-[13px] text-[var(--accent-brand-text)]"
            >
              <span className="inline-flex items-center gap-2">
                <CloudUpload className="h-4 w-4 shrink-0" />
                <span>
                  Found <strong className="font-mono tabular-nums">{localBackupCount}</strong>{' '}
                  local browser records. Copy them safely into your Supabase account?
                </span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={migrating}
                  onClick={async () => {
                    setMigrating(true);
                    try {
                      const summary = await migrateLocalToCloud();
                      setBannerNotice(`Migrated ${summary.totalRecords} records to Supabase. Local backup preserved.`);
                    } catch (err) {
                      setBannerNotice(err instanceof Error ? err.message : 'Migration failed.');
                    } finally {
                      setMigrating(false);
                    }
                  }}
                  className="planner-btn planner-btn-primary px-3 py-1.5 text-[12.5px]"
                >
                  {migrating ? 'Migrating...' : 'Migrate to cloud'}
                </button>
                <button
                  type="button"
                  onClick={dismissMigrationPrompt}
                  aria-label="Dismiss migration banner"
                  className="rounded-[var(--radius-sm)] p-1 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {bannerNotice && (
            <div
              role="status"
              className="mx-auto mb-5 flex max-w-[1280px] items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] px-4 py-2.5 text-[13px] text-[var(--semantic-success-text)]"
            >
              <span>{bannerNotice}</span>
              <button
                type="button"
                onClick={() => setBannerNotice(null)}
                className="text-[12px] font-medium underline underline-offset-2"
              >
                Dismiss
              </button>
            </div>
          )}

          {renderActiveModule()}
        </main>
      </div>

      <ContextDrawer
        open={contextDrawerOpen}
        onClose={() => setContextDrawerOpen(false)}
        onNavigate={setActiveModule}
      />

      {/* Compact mobile quick navigation */}
      <nav
        aria-label="Quick mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-[var(--border-hairline)] bg-[var(--bg-topbar)] px-1 backdrop-blur-md md:hidden"
      >
        {MOBILE_QUICK_NAV.map(({ id, label, icon: Icon }) => {
          const isActive = activeModule === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveModule(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-sm)] py-1.5 text-[10.5px] font-medium transition-colors duration-[var(--duration-fast)] ${
                isActive
                  ? 'text-[var(--accent-brand-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon
                className={`h-[18px] w-[18px] shrink-0 ${
                  isActive ? 'text-[var(--accent-brand-icon)]' : ''
                }`}
              />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-expanded={mobileMenuOpen}
          aria-label="Open all modules"
          className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[var(--radius-sm)] py-1.5 text-[10.5px] font-medium transition-colors duration-[var(--duration-fast)] ${
            !MOBILE_QUICK_NAV.some((item) => item.id === activeModule)
              ? 'text-[var(--accent-brand-text)]'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Menu className="h-[18px] w-[18px] shrink-0" />
          <span className="truncate">More</span>
        </button>
      </nav>

      <TaskModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        editingTask={editingTask}
        onSave={(data, editingId) => {
          if (editingId) {
            updateTask(editingId, data);
          } else {
            addTask(data);
          }
        }}
      />

      <HabitModal
        open={habitModalOpen}
        onClose={() => setHabitModalOpen(false)}
        editingHabit={editingHabit}
        onSave={(data, editingId) => {
          if (editingId) {
            updateHabit(editingId, data);
          } else {
            addHabit(data);
          }
        }}
      />

      <EventModal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        editingEvent={editingEvent}
        defaultDate={eventDefaultDate}
        onDelete={deleteEvent}
        onSave={(data, editingId) => {
          if (editingId) {
            updateEvent(editingId, data);
          } else {
            addEvent(data);
          }
        }}
      />
    </div>
  );
}

function ProtectedGate() {
  const { user, loading, isConfigured, isPasswordRecovery } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--accent-brand-soft)] font-display text-[15px] font-bold text-[var(--accent-brand-text)]">
            27
          </div>
          <p className="text-[13.5px]">Loading your 2027 planner...</p>
        </div>
      </div>
    );
  }

  if (isPasswordRecovery) {
    return <AuthView modeOverride="recovery" />;
  }

  if (isConfigured && !user) {
    return <AuthView />;
  }

  return <PlannerShell />;
}

export default function App() {
  return (
    <AuthProvider>
      <PlannerProvider>
        <ReminderProvider>
          <ProtectedGate />
        </ReminderProvider>
      </PlannerProvider>
    </AuthProvider>
  );
}
