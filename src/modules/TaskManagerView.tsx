import { useMemo, useState } from 'react';
import { CalendarDays, Check, Clock, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import type { Priority, TaskItem } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  computeProductivityAnalytics,
  resolveDateRange,
} from '../utils/analyticsUtils';
import { formatReadableDate, formatTime12h } from '../utils/dateUtils';
import { Card, EmptyState } from '../components/ui/Card';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';

type StatusFilter = 'all' | 'active' | 'completed';

const PRIORITY_TEXT_CLASS: Record<Priority, string> = {
  High: 'text-[var(--semantic-danger-text)] font-medium',
  Medium: 'text-[var(--semantic-warning-text)] font-medium',
  Low: 'text-[var(--text-muted)]',
};

export function TaskManagerView({
  onOpenNewTask,
  onEditTask,
}: {
  onOpenNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
}) {
  const { state, todayISO, cloudStatus, toggleTask, deleteTask } = usePlanner();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<'All' | Priority>('All');

  // Reuse existing analytics calculation engine for summary metrics (zero duplicate math)
  const summary = useMemo(
    () => computeProductivityAnalytics(state.tasks, resolveDateRange('all_time'), todayISO),
    [state.tasks, todayISO]
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.tasks
      .filter((t) => {
        if (statusFilter === 'active' && t.completed) return false;
        if (statusFilter === 'completed' && !t.completed) return false;
        if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
        if (q && !`${t.title} ${t.category} ${t.notes ?? ''}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate));
  }, [state.tasks, search, statusFilter, priorityFilter]);

  const hasActiveFilters = search.trim() !== '' || statusFilter !== 'all' || priorityFilter !== 'All';

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPriorityFilter('All');
  };

  const isInitialCloudLoad = cloudStatus === 'loading' && state.tasks.length === 0;

  return (
    <PageContainer size="default">
      {/* Editorial Header */}
      <WorkspaceHeader
        editorial
        eyebrow={
          state.tasks.length > 0
            ? `${Math.round(summary.completionRate)}% completed overall`
            : 'Personal task workspace'
        }
        title="Task Manager"
        description="Organize priorities, keep due dates clear, and move steadily through your 2027 plan."
        action={
          <button
            type="button"
            onClick={onOpenNewTask}
            className="planner-btn planner-btn-primary h-10 px-4 text-[13.5px]"
          >
            <Plus className="h-4 w-4" />
            Add task
          </button>
        }
      />

      {/* Compact Single-Surface Summary Strip */}
      <section
        aria-label="Task summary"
        className="planner-card overflow-hidden"
      >
        <div className="grid grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            aria-pressed={statusFilter === 'all'}
            className={`flex flex-col justify-between border-b border-r border-[var(--divider)] p-4 text-left transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)]/60 sm:p-5 lg:border-b-0 ${
              statusFilter === 'all' ? 'bg-[var(--bg-subtle)]/50' : ''
            }`}
          >
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Total tasks</span>
            <span className="mt-1.5 font-mono text-[24px] font-semibold leading-none text-[var(--text-primary)] tabular-nums">
              {summary.totalTasks}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('completed')}
            aria-pressed={statusFilter === 'completed'}
            className={`flex flex-col justify-between border-b border-[var(--divider)] p-4 text-left transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)]/60 sm:p-5 lg:border-b-0 lg:border-r ${
              statusFilter === 'completed' ? 'bg-[var(--bg-subtle)]/50' : ''
            }`}
          >
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Completed</span>
            <span className="mt-1.5 font-mono text-[24px] font-semibold leading-none text-[var(--semantic-success-text)] tabular-nums">
              {summary.completedTasks}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            aria-pressed={statusFilter === 'active'}
            className={`flex flex-col justify-between border-r border-[var(--divider)] p-4 text-left transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)]/60 sm:p-5 ${
              statusFilter === 'active' ? 'bg-[var(--bg-subtle)]/50' : ''
            }`}
          >
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Remaining</span>
            <span className="mt-1.5 font-mono text-[24px] font-semibold leading-none text-[var(--text-primary)] tabular-nums">
              {summary.pendingTasks}
            </span>
          </button>

          <div className="flex flex-col justify-between p-4 sm:p-5">
            <span className="text-[12px] font-medium text-[var(--text-muted)]">Overdue</span>
            <span
              className={`mt-1.5 font-mono text-[24px] font-semibold leading-none tabular-nums ${
                summary.overdueTasks > 0
                  ? 'text-[var(--semantic-danger-text)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {summary.overdueTasks}
            </span>
          </div>
        </div>
      </section>

      {/* Filters & Search Toolbar */}
      <Card className="p-4 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1 lg:max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-faint)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks, notes, or categories..."
              aria-label="Search tasks"
              className="planner-input h-9.5 py-0 pr-9 pl-10 text-[13.5px]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Filter by status"
              className="flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1"
            >
              {(
                [
                  { key: 'all', label: 'All', count: summary.totalTasks },
                  { key: 'active', label: 'Active', count: summary.pendingTasks },
                  { key: 'completed', label: 'Completed', count: summary.completedTasks },
                ] as const
              ).map((item) => {
                const active = statusFilter === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setStatusFilter(item.key)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-[12.5px] font-medium transition-colors duration-[var(--duration-fast)] whitespace-nowrap ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'All' | Priority)}
              aria-label="Filter by priority"
              className="planner-input h-9.5 w-auto min-w-[144px] py-0 pr-8 pl-3 text-[13px]"
            >
              <option value="All">All priorities</option>
              <option value="High">High priority</option>
              <option value="Medium">Medium priority</option>
              <option value="Low">Low priority</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="planner-btn planner-btn-tertiary h-9.5 px-3 text-[12.5px]"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {hasActiveFilters && (
          <p className="mt-3 border-t border-[var(--divider)] pt-2.5 text-[12px] text-[var(--text-muted)] tabular-nums">
            Showing {filteredTasks.length} of {summary.totalTasks} tasks
          </p>
        )}
      </Card>

      {/* Task List */}
      <Card>
        {isInitialCloudLoad ? (
          <div aria-label="Loading tasks" className="space-y-4 py-2">
            <div className="planner-skeleton h-14 w-full" />
            <div className="planner-skeleton h-14 w-full" />
            <div className="planner-skeleton h-14 w-full" />
            <div className="planner-skeleton h-14 w-full" />
          </div>
        ) : filteredTasks.length === 0 ? (
          <EmptyState
            compact
            actionVariant="secondary"
            title={hasActiveFilters ? 'No matching tasks' : 'No tasks yet'}
            description={
              hasActiveFilters
                ? 'No tasks match your current search or filter settings.'
                : 'Add your first task to start organizing your 2027 plan.'
            }
            actionLabel={hasActiveFilters ? 'Clear filters' : 'Create task'}
            onAction={hasActiveFilters ? clearFilters : onOpenNewTask}
          />
        ) : (
          <ul className="divide-y divide-[var(--divider)]">
            {filteredTasks.map((task) => {
              const st = PASTEL_STYLES[task.color];
              const isOverdue = !task.completed && task.dueDate < todayISO;
              const isDueToday = !task.completed && task.dueDate === todayISO;
              const dueLabel = isDueToday ? 'Today' : formatReadableDate(task.dueDate);

              return (
                <li
                  key={task.id}
                  className="group -mx-2 flex flex-col gap-2.5 rounded-[var(--radius-md)] px-2 py-4 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-canvas)] first:pt-2 last:pb-2 sm:flex-row sm:items-start sm:gap-3.5"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <button
                      type="button"
                      onClick={() => toggleTask(task.id)}
                      aria-label={
                        task.completed
                          ? `Mark "${task.title}" active`
                          : `Complete "${task.title}"`
                      }
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-[var(--duration-fast)] active:scale-[0.94] ${
                        task.completed
                          ? 'border-[var(--semantic-success)] bg-[var(--semantic-success)] text-white'
                          : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-brand)]'
                      }`}
                    >
                      {task.completed && <Check className="h-3.5 w-3.5" />}
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-[14.5px] font-medium leading-snug ${
                          task.completed
                            ? 'text-[var(--text-muted)] line-through'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {task.title}
                      </p>

                      {task.notes && (
                        <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[var(--text-muted)]">
                          {task.notes}
                        </p>
                      )}

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`}
                            aria-hidden="true"
                          />
                          {task.category}
                        </span>
                        <span className="text-[var(--text-separator)]" aria-hidden="true">
                          ·
                        </span>
                        <span className={task.completed ? '' : PRIORITY_TEXT_CLASS[task.priority]}>
                          {task.priority} priority
                        </span>
                        {task.completed && (
                          <>
                            <span className="text-[var(--text-separator)]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[var(--semantic-success-text)]">Completed</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right-aligned date & task actions */}
                  <div className="flex shrink-0 items-center justify-between gap-3 pl-8 sm:justify-end sm:pl-0">
                    <div
                      className={`flex items-center gap-2 font-mono text-[12px] tabular-nums sm:flex-col sm:items-end sm:gap-0.5 ${
                        isOverdue
                          ? 'font-medium text-[var(--semantic-danger-text)]'
                          : isDueToday
                            ? 'font-medium text-[var(--accent-brand-text)]'
                            : 'text-[var(--text-muted)]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        <CalendarDays className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                        {isOverdue ? `Overdue · ${dueLabel}` : dueLabel}
                      </span>
                      {task.dueTime && (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-normal text-[var(--text-muted)] whitespace-nowrap">
                          <Clock className="h-3 w-3 opacity-80" aria-hidden="true" />
                          {formatTime12h(task.dueTime)}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1 opacity-100 sm:opacity-65 sm:transition-opacity sm:duration-[var(--duration-fast)] sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => onEditTask(task)}
                        aria-label={`Edit ${task.title}`}
                        title="Edit task"
                        className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTask(task.id)}
                        aria-label={`Delete ${task.title}`}
                        title="Delete task"
                        className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)] active:scale-[0.96]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </PageContainer>
  );
}
