import { Menu, Moon, Plus, Sun } from 'lucide-react';
import type { ModuleId } from '../../types/planner';
import { NAV_ITEMS } from '../../data/seedData';
import { usePlanner } from '../../context/PlannerContext';
import { NotificationCenter } from './NotificationCenter';

export function TopBar({
  activeModule,
  onOpenMobileMenu,
  onQuickAddTask,
  onNavigate,
  now,
}: {
  activeModule: ModuleId;
  onOpenMobileMenu: () => void;
  onQuickAddTask: () => void;
  onNavigate?: (module: ModuleId) => void;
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
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-[#E6E2D8] bg-[#FAF9F6]/90 px-4 backdrop-blur-md dark:border-[#2C2F40] dark:bg-[#13141B]/90 sm:px-6 lg:px-8">
      {/* Left zone: mobile menu trigger + page context */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7] dark:hover:bg-[#242736] lg:hidden"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-[14px]">
          <span className="hidden text-[#7B758A] dark:text-[#8E89A3] sm:inline whitespace-nowrap">
            {current.section}
          </span>
          <span className="hidden text-[#C5BFB2] dark:text-[#44485E] sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="truncate font-display text-[15px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            {current.label}
          </h1>
        </div>
      </div>

      {/* Right zone: clock, notifications, theme switcher, single primary action */}
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
        <div className="hidden items-center gap-2 font-mono text-[12.5px] text-[#5B556B] tabular-nums dark:text-[#B8B3C8] md:flex whitespace-nowrap">
          <span>{dateLabel}</span>
          <span className="text-[#C5BFB2] dark:text-[#44485E]" aria-hidden="true">
            ·
          </span>
          <span>{timeLabel}</span>
        </div>

        <NotificationCenter onNavigate={onNavigate} />

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={state.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          title={state.theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
        >
          {state.theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onQuickAddTask}
          className="flex h-10 items-center gap-1.5 rounded-xl bg-[#735BC4] px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-[#6149B0] whitespace-nowrap shrink-0 sm:px-4"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>New Task</span>
        </button>
      </div>
    </header>
  );
}
