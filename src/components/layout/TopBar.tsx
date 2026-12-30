import { Menu, Moon, PanelRight, PanelRightClose, Plus, Sun } from 'lucide-react';
import type { ModuleId } from '../../types/planner';
import { NAV_ITEMS } from '../../data/seedData';
import { usePlanner } from '../../context/PlannerContext';
import { NotificationCenter } from './NotificationCenter';

export function TopBar({
  activeModule,
  onOpenMobileMenu,
  onQuickAddTask,
  onNavigate,
  contextDrawerOpen = false,
  onToggleContextDrawer,
  now,
}: {
  activeModule: ModuleId;
  onOpenMobileMenu: () => void;
  onQuickAddTask: () => void;
  onNavigate?: (module: ModuleId) => void;
  contextDrawerOpen?: boolean;
  onToggleContextDrawer?: () => void;
  now: Date;
}) {
  const { state, toggleTheme } = usePlanner();
  const current = NAV_ITEMS.find((item) => item.id === activeModule) ?? NAV_ITEMS[0];

  const dateLabel = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const timeLabel = now.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-topbar)] px-4 backdrop-blur-md sm:h-[var(--space-topbar-h)] sm:gap-4 sm:px-6 lg:px-8">
      {/* Left zone: mobile menu trigger + page context */}
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          title="Open navigation menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] active:scale-[0.97] sm:h-10 sm:w-10 lg:hidden"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-[14px]">
          <span className="hidden text-[var(--text-muted)] sm:inline whitespace-nowrap">
            {current.section}
          </span>
          <span className="hidden text-[var(--text-separator)] sm:inline" aria-hidden="true">
            /
          </span>
          <span
            aria-current="page"
            className="truncate font-display text-[15px] font-semibold tracking-tight text-[var(--text-primary)]"
          >
            {current.label}
          </span>
        </div>
      </div>

      {/* Right zone: clock, notifications, theme, context panel toggle, single primary action */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <div className="hidden items-center gap-2 font-mono text-[12.5px] text-[var(--text-secondary)] tabular-nums md:flex whitespace-nowrap lg:mr-1">
          <span>{dateLabel}</span>
          <span className="text-[var(--text-separator)]" aria-hidden="true">
            ·
          </span>
          <span>{timeLabel}</span>
        </div>

        <NotificationCenter onNavigate={onNavigate} />

        {onToggleContextDrawer && (
          <button
            type="button"
            onClick={onToggleContextDrawer}
            aria-label={contextDrawerOpen ? 'Close workspace panel' : 'Open workspace panel'}
            aria-expanded={contextDrawerOpen}
            title={contextDrawerOpen ? 'Close workspace panel' : 'Open workspace panel'}
            className={`flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border transition-colors duration-[var(--duration-fast)] active:scale-[0.97] sm:h-10 sm:w-10 ${
              contextDrawerOpen
                ? 'border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            {contextDrawerOpen ? (
              <PanelRightClose className="h-4 w-4" />
            ) : (
              <PanelRight className="h-4 w-4" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={state.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          title={state.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.97] sm:h-10 sm:w-10"
        >
          {state.theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onQuickAddTask}
          className="planner-btn planner-btn-primary h-9 shrink-0 px-3 sm:h-10 sm:px-4"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">New Task</span>
          <span className="sm:hidden">Task</span>
        </button>
      </div>
    </header>
  );
}
