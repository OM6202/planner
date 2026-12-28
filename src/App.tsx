import { useEffect, useState } from 'react';
import type { CalendarEvent, HabitItem, ModuleId, TaskItem } from './types/planner';
import { PlannerProvider, usePlanner } from './context/PlannerContext';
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
import {
  DailyPlannerView,
  FinanceTrackerView,
  GoalsView,
  HealthTrackerView,
  JournalView,
  NotesView,
  ReadingTrackerView,
  StatisticsView,
  StudyPlannerView,
  TravelPlannerView,
} from './modules/WorkspaceModules';

function PlannerShell() {
  const { addTask, updateTask, addHabit, updateHabit, addEvent, updateEvent } = usePlanner();

  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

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
          />
        );
      case 'calendar':
        return <CalendarView onOpenNewEvent={openNewEvent} onEditEvent={openEditEvent} />;
      case 'daily-planner':
        return <DailyPlannerView />;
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
      case 'notes':
        return <NotesView />;
      case 'journal':
        return <JournalView />;
      case 'finance':
        return <FinanceTrackerView />;
      case 'travel':
        return <TravelPlannerView />;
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
          now={now}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{renderActiveModule()}</main>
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

export default function App() {
  return (
    <PlannerProvider>
      <PlannerShell />
    </PlannerProvider>
  );
}
