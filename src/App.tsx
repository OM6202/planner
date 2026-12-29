import { useEffect, useState } from 'react';
import { CloudUpload, Database, X } from 'lucide-react';
import type { CalendarEvent, HabitItem, ModuleId, TaskItem } from './types/planner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PlannerProvider, usePlanner } from './context/PlannerContext';
import { ReminderProvider } from './context/ReminderContext';
import { AuthView } from './components/auth/AuthView';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_MODULE_KEY, activeModule);
    } catch {
      // Ignore storage write errors
    }
  }, [activeModule]);

  // Modals
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitItem | null>(null);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [eventDefaultDate, setEventDefaultDate] = useState('2027-01-01');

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

  const openNewEvent = (defaultDate = '2027-01-01') => {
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
    <div className="flex min-h-screen bg-[#FAF9F6] text-[#1E1B2E] transition-colors duration-200 dark:bg-[#13141B] dark:text-[#F2F0F7]">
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
          now={now}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {cloudStatus === 'error' && cloudError && (
            <div
              role="alert"
              className="mx-auto mb-5 flex max-w-[1160px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-3 text-[13px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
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
              className="mx-auto mb-5 flex max-w-[1160px] items-center gap-2 rounded-2xl border border-[#E6E2D8] bg-white px-4 py-2.5 text-[13px] text-[#5B556B] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8]"
            >
              Loading your saved planner data...
            </div>
          )}

          {cloudStatus === 'schema-missing' && (
            <div
              role="status"
              className="mx-auto mb-5 flex max-w-[1160px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EBDDC0] bg-[#F7F0DF] px-4 py-3 text-[13px] text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]"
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
              className="mx-auto mb-5 flex max-w-[1160px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DDD5F5] bg-[#EFEBF9] px-4 py-3 text-[13px] text-[#4C3696] dark:border-[#3D3560] dark:bg-[#2A2542] dark:text-[#DCD3FC]"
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
                  className="rounded-xl bg-[#735BC4] px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#6149B0] disabled:opacity-60 whitespace-nowrap"
                >
                  {migrating ? 'Migrating...' : 'Migrate to cloud'}
                </button>
                <button
                  type="button"
                  onClick={dismissMigrationPrompt}
                  aria-label="Dismiss migration banner"
                  className="rounded-lg p-1 hover:bg-[#E2DAF6] dark:hover:bg-[#38315A]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {bannerNotice && (
            <div
              role="status"
              className="mx-auto mb-5 flex max-w-[1160px] items-center justify-between gap-3 rounded-2xl border border-[#C7E6D8] bg-[#E3F4EC] px-4 py-2.5 text-[13px] text-[#1F6A4E] dark:border-[#2C4A3E] dark:bg-[#1E332C] dark:text-[#9CE0C5]"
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
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F6] text-[#5B556B] dark:bg-[#13141B] dark:text-[#B8B3C8]">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EFEBF9] font-display text-[15px] font-bold text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]">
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
