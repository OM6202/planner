import { useMemo, useState } from 'react';
import { Check, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import type { Priority, TaskItem } from '../types/planner';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import { formatReadableDate, formatTime12h } from '../utils/dateUtils';
import { Card, EmptyState } from '../components/ui/Card';

type StatusFilter = 'all' | 'active' | 'completed';

export function TaskManagerView({
  onOpenNewTask,
  onEditTask,
}: {
  onOpenNewTask: () => void;
  onEditTask: (task: TaskItem) => void;
}) {
  const { state, toggleTask, deleteTask } = usePlanner();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<'All' | Priority>('All');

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

  const activeCount = state.tasks.filter((t) => !t.completed).length;
  const completedCount = state.tasks.length - activeCount;
  const hasActiveFilters = search.trim() !== '' || statusFilter !== 'all' || priorityFilter !== 'All';
  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPriorityFilter('All');
  };

  return (
    <div className="view-enter mx-auto max-w-[1160px] space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            Task Manager
          </h1>
          <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
            <span className="font-mono tabular-nums">{activeCount}</span> active ·{' '}
            <span className="font-mono tabular-nums">{completedCount}</span> completed
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenNewTask}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#735BC4] px-4 text-[13.5px] font-medium text-white transition-colors hover:bg-[#6149B0] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Add task
        </button>
      </div>

      {/* Filters Toolbar */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 md:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks or categories..."
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-2 pr-3.5 pl-10 text-[13.5px] text-[#1E1B2E] placeholder:text-[#9690A4] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-xl bg-[#F2F0EA] p-1 dark:bg-[#242736]">
              {(['all', 'active', 'completed'] as StatusFilter[]).map((key) => {
                const active = statusFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`rounded-lg px-3 py-1.5 text-[12.5px] font-medium capitalize transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#1E1B2E] shadow-xs dark:bg-[#1C1E2A] dark:text-[#F2F0F7]'
                        : 'text-[#5B556B] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:text-[#F2F0F7]'
                    }`}
                  >
                    {key}
                  </button>
                );
              })}
            </div>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'All' | Priority)}
              aria-label="Filter by priority"
              className="h-9 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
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
                className="h-9 rounded-xl border border-[#E6E2D8] px-3 text-[12.5px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] whitespace-nowrap dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Task List */}
      <Card>
        {filteredTasks.length === 0 ? (
          <EmptyState
            title="No matching tasks"
            description={
              hasActiveFilters
                ? 'No tasks match your current search or filter settings.'
                : 'Add a fresh task to start organizing your 2027 plan.'
            }
            actionLabel={hasActiveFilters ? 'Clear filters' : 'Create task'}
            onAction={hasActiveFilters ? clearFilters : onOpenNewTask}
          />
        ) : (
          <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
            {filteredTasks.map((task) => {
              const st = PASTEL_STYLES[task.color];
              return (
                <li key={task.id} className="group flex items-start gap-3.5 py-4 first:pt-1 last:pb-1">
                  <button
                    type="button"
                    onClick={() => toggleTask(task.id)}
                    aria-label={task.completed ? `Mark "${task.title}" active` : `Complete "${task.title}"`}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      task.completed
                        ? 'border-[#3E9B78] bg-[#3E9B78] text-white'
                        : 'border-[#CBC5B8] hover:border-[#735BC4] dark:border-[#42465C]'
                    }`}
                  >
                    {task.completed && <Check className="h-3.5 w-3.5" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[15px] font-medium ${
                        task.completed
                          ? 'text-[#8E889D] line-through dark:text-[#6D6980]'
                          : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.notes && (
                      <p className="mt-0.5 text-[13px] text-[#7B758A] dark:text-[#8E89A3]">
                        {task.notes}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className={`h-2 w-2 rounded-full ${st.dot}`} aria-hidden="true" />
                        {task.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{task.priority} priority</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatReadableDate(task.dueDate)}</span>
                      {task.dueTime && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{formatTime12h(task.dueTime)}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditTask(task)}
                      aria-label={`Edit ${task.title}`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-[#7B758A] dark:text-[#8E89A3] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTask(task.id)}
                      aria-label={`Delete ${task.title}`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-[#7B758A] dark:text-[#8E89A3] transition-colors hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
