import { useEffect, useRef } from 'react';
import { Bell, Check, Clock, Moon, Settings, X } from 'lucide-react';
import type { ActiveReminder, ModuleId } from '../../types/planner';
import { useReminders } from '../../context/ReminderContext';
import { usePlanner } from '../../context/PlannerContext';
import { PASTEL_STYLES } from '../../data/seedData';
import { formatReadableDate, formatTime12h } from '../../utils/dateUtils';

const SOURCE_LABELS: Record<ActiveReminder['sourceType'], string> = {
  task: 'Task',
  habit: 'Habit',
  event: 'Event',
  goal: 'Goal',
};

export function NotificationCenter({
  onNavigate,
}: {
  onNavigate?: (module: ModuleId) => void;
}) {
  const { notificationSettings } = usePlanner();
  const {
    groupedReminders,
    unreadCount,
    isQuietHoursActive,
    popoverOpen,
    setPopoverOpen,
    togglePopover,
    snooze,
    dismiss,
    dismissAll,
    markTaskDone,
  } = useReminders();

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [popoverOpen, setPopoverOpen]);

  const renderGroup = (title: string, items: ActiveReminder[], accentClass: string) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1.5">
        <p className={`px-3 pt-2 text-[11px] font-semibold ${accentClass}`}>
          {title} ({items.length})
        </p>
        <ul className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
          {items.map((item) => {
            const style = PASTEL_STYLES[item.color];
            const timeLabel = item.scheduledTime
              ? formatTime12h(item.scheduledTime)
              : formatReadableDate(item.scheduledDate, false);
            return (
              <li
                key={item.key}
                className="px-3 py-2.5 transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#222536]"
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${style.dot}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="break-words text-[13px] font-medium leading-snug text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {item.title}
                      </p>
                      <button
                        type="button"
                        onClick={() => dismiss(item.key)}
                        aria-label={`Dismiss ${item.title}`}
                        title="Dismiss"
                        className="shrink-0 rounded-md p-1 text-[#7B758A] hover:bg-[#EAE7DF] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#2C2F40] dark:hover:text-[#F2F0F7]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-[#5B556B] dark:text-[#B8B3C8]">
                      {item.body}
                    </p>
                    <p className="mt-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                      {SOURCE_LABELS[item.sourceType]} ·{' '}
                      <span className="font-mono tabular-nums">{timeLabel}</span>
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {item.sourceType === 'task' && (
                        <button
                          type="button"
                          onClick={() => markTaskDone(item.sourceId, item.key)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E3F4EC] px-2 py-1 text-[11px] font-medium text-[#1F6A4E] transition-colors hover:bg-[#D1ECDF] dark:bg-[#1E332C] dark:text-[#9CE0C5]"
                        >
                          <Check className="h-3 w-3" />
                          Done
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => snooze(item.key, 15)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E6E2D8] bg-white px-2 py-1 text-[11px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8]"
                      >
                        <Clock className="h-3 w-3" />
                        15m
                      </button>
                      <button
                        type="button"
                        onClick={() => snooze(item.key, 60)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E6E2D8] bg-white px-2 py-1 text-[11px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8]"
                      >
                        1h
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={togglePopover}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} active)` : 'Notifications'}
        aria-expanded={popoverOpen}
        aria-haspopup="dialog"
        title="Reminders & notifications"
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#5B556B] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && notificationSettings.enabled && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#C0567E] px-1 font-mono text-[10px] font-semibold leading-none tabular-nums text-white shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {popoverOpen && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="view-enter fixed inset-x-3 top-[68px] z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-2xl border border-[#E6E2D8] bg-white shadow-xl dark:border-[#2C2F40] dark:bg-[#1C1E2A] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[376px] sm:max-h-[520px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#EFECE4] px-4 py-3 dark:border-[#262939]">
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                Reminders
              </h2>
              <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                {!notificationSettings.enabled
                  ? 'Reminders are paused'
                  : unreadCount === 0
                    ? 'All caught up for now'
                    : `${unreadCount} active reminder${unreadCount === 1 ? '' : 's'}`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={dismissAll}
                  className="rounded-lg px-2 py-1 text-[11.5px] font-medium text-[#7B758A] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                >
                  Dismiss all
                </button>
              )}
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    setPopoverOpen(false);
                    onNavigate('settings');
                  }}
                  aria-label="Notification settings"
                  title="Notification settings"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Quiet Hours banner */}
          {isQuietHoursActive && notificationSettings.enabled && (
            <div className="flex items-center gap-2 border-b border-[#EFECE4] bg-[#EFEBF9]/60 px-4 py-2 text-[11.5px] text-[#4C3696] dark:border-[#262939] dark:bg-[#2A2542]/70 dark:text-[#DCD3FC]">
              <Moon className="h-3.5 w-3.5 shrink-0" />
              <span>Quiet hours active — alerts and chimes are muted.</span>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto py-1">
            {!notificationSettings.enabled ? (
              <div className="px-5 py-8 text-center">
                <p className="text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                  Notifications are turned off
                </p>
                <p className="mt-1 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                  Re-enable reminders anytime inside Settings.
                </p>
              </div>
            ) : unreadCount === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                  Everything feels calm
                </p>
                <p className="mt-1 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                  Due tasks, habits, events, and goal deadlines will appear here gently.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 pb-2">
                {renderGroup(
                  'Due now',
                  groupedReminders.dueNow,
                  'text-[#5A42A8] dark:text-[#CFC3FA]'
                )}
                {renderGroup(
                  'Overdue',
                  groupedReminders.overdue,
                  'text-[#A13E65] dark:text-[#F4B8CE]'
                )}
                {renderGroup(
                  'Upcoming today',
                  groupedReminders.upcomingToday,
                  'text-[#2D679B] dark:text-[#A9D1F5]'
                )}
                {renderGroup(
                  'Goal deadlines',
                  groupedReminders.goalDeadlines,
                  'text-[#7F5C1E] dark:text-[#EED096]'
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
