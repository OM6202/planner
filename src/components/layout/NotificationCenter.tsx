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
        <p className={`px-3 pt-2 text-[11.5px] font-semibold ${accentClass}`}>
          {title} ({items.length})
        </p>
        <ul className="divide-y divide-[var(--divider)]">
          {items.map((item) => {
            const style = PASTEL_STYLES[item.color];
            const timeLabel = item.scheduledTime
              ? formatTime12h(item.scheduledTime)
              : formatReadableDate(item.scheduledDate, false);
            return (
              <li
                key={item.key}
                className="px-3 py-2.5 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-canvas)]"
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${style.dot}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="break-words text-[13px] font-medium leading-snug text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <button
                        type="button"
                        onClick={() => dismiss(item.key)}
                        aria-label={`Dismiss ${item.title}`}
                        title="Dismiss"
                        className="shrink-0 rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                      {item.body}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {SOURCE_LABELS[item.sourceType]} ·{' '}
                      <span className="font-mono tabular-nums">{timeLabel}</span>
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {item.sourceType === 'task' && (
                        <button
                          type="button"
                          onClick={() => markTaskDone(item.sourceId, item.key)}
                          className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] px-2 py-1 text-[11px] font-medium text-[var(--semantic-success-text)] transition-opacity hover:opacity-90"
                        >
                          <Check className="h-3 w-3" />
                          Done
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => snooze(item.key, 15)}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                      >
                        <Clock className="h-3 w-3" />
                        15m
                      </button>
                      <button
                        type="button"
                        onClick={() => snooze(item.key, 60)}
                        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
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
        className="relative flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.97] sm:h-10 sm:w-10"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && notificationSettings.enabled && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--semantic-danger)] px-1 font-mono text-[10px] font-semibold leading-none tabular-nums text-white shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {popoverOpen && (
        <div
          role="dialog"
          aria-label="Notification center"
          className="view-enter fixed inset-x-3 top-[64px] z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:max-h-[520px] sm:w-[376px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--divider)] px-4 py-3">
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Reminders
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)]">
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
                  className="rounded-[var(--radius-sm)] px-2 py-1 text-[11.5px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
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
                  className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Quiet Hours banner */}
          {isQuietHoursActive && notificationSettings.enabled && (
            <div className="flex items-center gap-2 border-b border-[var(--divider)] bg-[var(--accent-brand-soft)] px-4 py-2 text-[11.5px] text-[var(--accent-brand-text)]">
              <Moon className="h-3.5 w-3.5 shrink-0" />
              <span>Quiet hours active — alerts and chimes are muted.</span>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto py-1">
            {!notificationSettings.enabled ? (
              <div className="px-5 py-8 text-center">
                <p className="text-[13px] font-medium text-[var(--text-primary)]">
                  Notifications are turned off
                </p>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                  Re-enable reminders anytime inside Settings.
                </p>
              </div>
            ) : unreadCount === 0 ? (
              <div className="px-5 py-8 text-center">
                <p className="text-[13px] font-medium text-[var(--text-primary)]">
                  Everything feels calm
                </p>
                <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                  Due tasks, habits, events, and goal deadlines will appear here gently.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 pb-2">
                {renderGroup(
                  'Due now',
                  groupedReminders.dueNow,
                  'text-[var(--accent-brand-text)]'
                )}
                {renderGroup(
                  'Overdue',
                  groupedReminders.overdue,
                  'text-[var(--semantic-danger-text)]'
                )}
                {renderGroup(
                  'Upcoming today',
                  groupedReminders.upcomingToday,
                  'text-[var(--semantic-info-text)]'
                )}
                {renderGroup(
                  'Goal deadlines',
                  groupedReminders.goalDeadlines,
                  'text-[var(--semantic-warning-text)]'
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
