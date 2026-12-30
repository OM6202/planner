import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  FileJson,
  HardDrive,
  KeyRound,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sun,
  Trash2,
  Upload,
  UserRound,
  Volume2,
  X,
} from 'lucide-react';
import { usePlanner } from '../context/PlannerContext';
import { useAuth } from '../context/AuthContext';
import { useReminders } from '../context/ReminderContext';
import { fetchUserFinanceBudgets } from '../services/supabaseSync';
import { PageContainer, WorkspaceHeader } from '../components/layout/WorkspaceLayout';
import {
  buildBackupPreview,
  type BackupImportMode,
  type ParsedBackup,
} from '../utils/backupUtils';
import { ALLOWED_EVENT_LEAD_MINUTES } from '../utils/reminderUtils';
import type { AllowedEventLeadMinutes } from '../types/planner';
import { Card, CardHeader, Modal } from '../components/ui/Card';

type SettingsSection = 'general' | 'notifications' | 'account' | 'data';

function SwitchToggle({
  checked,
  disabled = false,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-brand)] disabled:cursor-not-allowed disabled:opacity-50 ${
        checked
          ? 'border-transparent bg-[var(--accent-brand)]'
          : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-[var(--duration-fast)] ${
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

export function SettingsView() {
  const {
    state,
    setTheme,
    setUserName,
    setDailyFocusText,
    exportData,
    exportFullBackup,
    previewBackup,
    applyParsedBackup,
    resetSampleData,
    clearAllData,
    cloudStatus,
    cloudError,
    lastSyncedAt,
    missingTables,
    localBackupCount,
    migrateLocalToCloud,
    syncNow,
    recheckSchema,
    notificationSettings,
    updateNotificationSettings,
  } = usePlanner();
  const { user, signOut, signingOut, updatePassword } = useAuth();
  const {
    permissionState,
    requestPermission,
    sendTestNotification,
    isQuietHoursActive,
  } = useReminders();

  const [activeSection, setActiveSection] = useState<SettingsSection>('general');
  const [nameInput, setNameInput] = useState(state.userName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [focusInput, setFocusInput] = useState(state.dailyFocusText);
  const [feedback, setFeedback] = useState<{ message: string; tone: 'success' | 'error' } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearAckChecked, setClearAckChecked] = useState(false);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [backupExportedForClear, setBackupExportedForClear] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmMigrate, setConfirmMigrate] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPasswordForm, setShowPasswordForm] = useState(false);

  // Backup import/export state
  const [backupReading, setBackupReading] = useState(false);
  const [backupApplying, setBackupApplying] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{
    tone: 'success' | 'error' | 'warning';
    message: string;
    details?: string[];
  } | null>(null);
  const [pendingBackup, setPendingBackup] = useState<{
    fileName: string;
    fileSize: number;
    parsed: ParsedBackup;
    currentFinanceBudgetCount: number;
  } | null>(null);
  const [importMode, setImportMode] = useState<BackupImportMode>('merge');
  const [notifFeedback, setNotifFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [requestingPermission, setRequestingPermission] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const sections = useMemo(() => {
    const base: Array<{
      id: SettingsSection;
      label: string;
      hint: string;
      icon: React.ComponentType<{ className?: string }>;
    }> = [
      {
        id: 'general',
        label: 'Profile & appearance',
        hint: 'Name, intention, theme',
        icon: UserRound,
      },
      {
        id: 'notifications',
        label: 'Notifications',
        hint: 'Alerts, timing, quiet hours',
        icon: Bell,
      },
    ];
    if (user) {
      base.push({
        id: 'account',
        label: 'Account & sync',
        hint: 'Cloud sync & password',
        icon: Database,
      });
    }
    base.push({
      id: 'data',
      label: 'Storage & data',
      hint: 'Backups & reset',
      icon: HardDrive,
    });
    return base;
  }, [user]);

  const resolvedSection: SettingsSection =
    !user && activeSection === 'account' ? 'general' : activeSection;

  useEffect(() => {
    setNameInput(state.userName);
  }, [state.userName]);

  useEffect(() => {
    setFocusInput(state.dailyFocusText);
  }, [state.dailyFocusText]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (message: string, tone: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setFeedback({ message, tone });
    toastTimerRef.current = window.setTimeout(
      () => setFeedback(null),
      tone === 'error' ? 5000 : 3200
    );
  };

  const resetClearDialog = () => {
    setConfirmClear(false);
    setClearAckChecked(false);
    setClearConfirmText('');
    setBackupExportedForClear(false);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setNameError('Please enter your name. Your existing profile was preserved.');
      return;
    }
    setNameError(null);
    setUserName(trimmedName);
    setDailyFocusText(focusInput.trim());
    showToast('Profile preferences saved.');
  };

  const handleExport = async () => {
    try {
      setBusyAction('export');
      const dataStr = await exportFullBackup().catch(() => exportData());
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStamp = new Date().toISOString().slice(0, 10);
      a.download = `my-2027-life-planner-backup-${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      if (confirmClear) {
        setBackupExportedForClear(true);
      }
      setBackupNotice({
        tone: 'success',
        message: 'Backup JSON downloaded (includes travel expenses, workouts, finance budgets, and all planner sections).',
      });
      showToast('Backup JSON downloaded.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to export backup JSON.';
      setBackupNotice({ tone: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const readFileText = async (file: File): Promise<string> => {
    if (typeof file.text === 'function') {
      return await file.text();
    }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Could not read the selected file from your browser.'));
      reader.readAsText(file);
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) {
      inputEl.value = '';
      return;
    }

    setBackupNotice(null);
    setBackupReading(true);

    try {
      const rawText = await readFileText(file);
      const result = previewBackup(rawText);
      if (!result.ok) {
        setPendingBackup(null);
        setBackupNotice({ tone: 'error', message: result.error });
        showToast(result.error, 'error');
        return;
      }

      let currentBudgetCount = 0;
      if (user?.id) {
        try {
          const rows = await fetchUserFinanceBudgets(user.id);
          currentBudgetCount = rows.length;
        } catch {
          currentBudgetCount = 0;
        }
      }

      setImportMode('merge');
      setPendingBackup({
        fileName: file.name,
        fileSize: file.size,
        parsed: result.backup,
        currentFinanceBudgetCount: currentBudgetCount,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not read or validate the selected backup file.';
      setPendingBackup(null);
      setBackupNotice({ tone: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setBackupReading(false);
      inputEl.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingBackup || backupApplying) return;
    setBackupApplying(true);
    try {
      const result = await applyParsedBackup(pendingBackup.parsed, importMode);
      if (!result.ok) {
        setBackupNotice({ tone: 'error', message: result.error });
        showToast(result.error, 'error');
        setPendingBackup(null);
        return;
      }

      const modeText = result.mode === 'merge' ? 'merged safely with' : 'restored into';
      const budgetNote =
        result.financeBudgetsRestored > 0
          ? ` (${result.financeBudgetsRestored} finance budget${result.financeBudgetsRestored === 1 ? '' : 's'} synced)`
          : '';
      const message = `Backup ${modeText} your planner: ${result.recordCount} total item${result.recordCount === 1 ? '' : 's'} across ${result.modulesRestored} section${result.modulesRestored === 1 ? '' : 's'}${budgetNote}.`;

      setBackupNotice({
        tone: result.warnings.length > 0 ? 'warning' : 'success',
        message,
        details: result.warnings.length > 0 ? result.warnings : undefined,
      });
      showToast(message);
      setPendingBackup(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected error while importing backup.';
      setBackupNotice({ tone: 'error', message: msg });
      showToast(msg, 'error');
    } finally {
      setBackupApplying(false);
    }
  };

  const pendingPreview = useMemo(() => {
    if (!pendingBackup) return null;
    return buildBackupPreview(
      pendingBackup.parsed,
      state,
      pendingBackup.currentFinanceBudgetCount
    );
  }, [pendingBackup, state]);

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const reminderCategories = [
    { key: 'remindTasks', label: 'Tasks', description: 'Due task reminders' },
    { key: 'remindHabits', label: 'Habits', description: 'Daily habit check-ins' },
    { key: 'remindEvents', label: 'Calendar', description: 'Upcoming event alerts' },
    { key: 'remindGoals', label: 'Goals', description: 'Goal deadline reminders' },
  ] as const;

  return (
    <PageContainer size="default">
      <WorkspaceHeader
        editorial
        eyebrow={user ? user.email : 'Workspace preferences'}
        title="Settings"
        description="Personalize your workspace appearance, greeting, reminders, and browser backups."
      />

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-[13.5px] font-medium ${
            feedback.tone === 'error'
              ? 'border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] text-[var(--semantic-danger-text)]'
              : 'border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)]'
          }`}
        >
          <span className="min-w-0 break-words">{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="shrink-0 rounded-[var(--radius-sm)] p-0.5 transition-opacity hover:opacity-75"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Mobile / tablet section navigation */}
      <nav
        aria-label="Settings sections"
        className="flex gap-1 overflow-x-auto border-b border-[var(--divider)] lg:hidden"
      >
        {sections.map((section) => {
          const Icon = section.icon;
          const active = resolvedSection === section.id;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => setActiveSection(section.id)}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] ${
                active
                  ? 'border-[var(--accent-brand)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon
                className={`h-4 w-4 ${
                  active ? 'text-[var(--accent-brand-icon)]' : 'text-[var(--text-faint)]'
                }`}
              />
              {section.label}
            </button>
          );
        })}
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:items-start lg:gap-8">
        {/* Desktop section navigation */}
        <nav
          aria-label="Settings sections"
          className="hidden space-y-1 lg:sticky lg:top-[88px] lg:block"
        >
          {sections.map((section) => {
            const Icon = section.icon;
            const active = resolvedSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => setActiveSection(section.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-start gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-left transition-colors duration-[var(--duration-fast)] ${
                  active
                    ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? 'text-[var(--accent-brand-icon)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-medium leading-snug">
                    {section.label}
                  </span>
                  <span
                    className={`mt-0.5 block text-[12px] leading-snug ${
                      active ? 'text-[var(--accent-brand-text)] opacity-80' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {section.hint}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        {/* Active section content */}
        <div className="min-w-0 space-y-6">
          {/* Profile & Appearance */}
          {resolvedSection === 'general' && (
            <>
              <Card>
                <CardHeader
                  title="Personal profile"
                  subtitle="Displayed in your dashboard greeting and sidebar"
                />
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="settings-user-name"
                        className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]"
                      >
                        Your name
                      </label>
                      <input
                        id="settings-user-name"
                        type="text"
                        value={nameInput}
                        onChange={(e) => {
                          setNameInput(e.target.value);
                          if (nameError) setNameError(null);
                        }}
                        aria-invalid={Boolean(nameError)}
                        className={`planner-input ${
                          nameError
                            ? 'border-[var(--semantic-danger)] focus:border-[var(--semantic-danger)]'
                            : ''
                        }`}
                      />
                      {nameError && (
                        <p
                          role="alert"
                          className="mt-1.5 text-[12px] font-medium text-[var(--semantic-danger-text)]"
                        >
                          {nameError}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="settings-daily-focus"
                        className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]"
                      >
                        Daily intention line
                      </label>
                      <input
                        id="settings-daily-focus"
                        type="text"
                        value={focusInput}
                        onChange={(e) => setFocusInput(e.target.value)}
                        placeholder="Write a short intention for your dashboard..."
                        className="planner-input"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end border-t border-[var(--divider)] pt-4">
                    <button type="submit" className="planner-btn planner-btn-primary">
                      Save preferences
                    </button>
                  </div>
                </form>
              </Card>

              <Card>
                <CardHeader
                  title="Appearance"
                  subtitle="Choose light or dark mode for your 2027 planner"
                />
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={state.theme === 'light'}
                    onClick={() => setTheme('light')}
                    className={`flex items-center justify-between gap-3 rounded-[var(--radius-lg)] border p-4 text-left transition-colors duration-[var(--duration-fast)] ${
                      state.theme === 'light'
                        ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)]/50'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] text-[var(--semantic-warning-text)]">
                        <Sun className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                          Light mode
                        </p>
                        <p className="text-[12.5px] text-[var(--text-muted)]">
                          Soft cream &amp; pastel daylight
                        </p>
                      </div>
                    </div>
                    {state.theme === 'light' && (
                      <Check
                        className="h-4 w-4 shrink-0 text-[var(--accent-brand-icon)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  <button
                    type="button"
                    aria-pressed={state.theme === 'dark'}
                    onClick={() => setTheme('dark')}
                    className={`flex items-center justify-between gap-3 rounded-[var(--radius-lg)] border p-4 text-left transition-colors duration-[var(--duration-fast)] ${
                      state.theme === 'dark'
                        ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)]/50'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[var(--semantic-info-border)] bg-[var(--semantic-info-soft)] text-[var(--semantic-info-text)]">
                        <Moon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[var(--text-primary)]">
                          Dark mode
                        </p>
                        <p className="text-[12.5px] text-[var(--text-muted)]">
                          Calm evening slate palette
                        </p>
                      </div>
                    </div>
                    {state.theme === 'dark' && (
                      <Check
                        className="h-4 w-4 shrink-0 text-[var(--accent-brand-icon)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </div>
              </Card>
            </>
          )}

          {/* Notifications & Reminders */}
          {resolvedSection === 'notifications' && (
            <Card>
              <CardHeader
                title="Notifications & reminders"
                subtitle="Gentle alerts for tasks, habits, calendar events, and goal deadlines."
                action={
                  <SwitchToggle
                    checked={notificationSettings.enabled}
                    label="Toggle all reminders"
                    onToggle={() =>
                      updateNotificationSettings({ enabled: !notificationSettings.enabled })
                    }
                  />
                }
              />

              <div className="divide-y divide-[var(--divider)]">
                {/* Browser permission row */}
                <div className="pb-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-icon)]">
                        <Bell className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                          Browser notifications
                        </p>
                        <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                          Status:{' '}
                          <span
                            className={`font-medium ${
                              permissionState === 'granted'
                                ? 'text-[var(--semantic-success-text)]'
                                : permissionState === 'denied'
                                  ? 'text-[var(--semantic-danger-text)]'
                                  : 'text-[var(--semantic-warning-text)]'
                            }`}
                          >
                            {permissionState === 'granted'
                              ? 'Granted'
                              : permissionState === 'denied'
                                ? 'Blocked in browser'
                                : permissionState === 'unsupported'
                                  ? 'Unsupported in this browser'
                                  : 'Not granted'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {permissionState !== 'granted' && (
                        <button
                          type="button"
                          disabled={permissionState === 'unsupported' || requestingPermission}
                          onClick={async () => {
                            setRequestingPermission(true);
                            setNotifFeedback(null);
                            try {
                              const next = await requestPermission();
                              if (next === 'granted') {
                                updateNotificationSettings({ browserNotifications: true });
                                setNotifFeedback({
                                  tone: 'success',
                                  message: 'Browser notifications enabled! You can test them below.',
                                });
                              } else if (next === 'denied') {
                                setNotifFeedback({
                                  tone: 'error',
                                  message:
                                    'Permission was blocked. You can allow notifications from your browser address bar.',
                                });
                              } else {
                                setNotifFeedback({
                                  tone: 'info',
                                  message:
                                    'Browser permission was not granted yet. In-app reminders still work.',
                                });
                              }
                            } finally {
                              setRequestingPermission(false);
                            }
                          }}
                          className="planner-btn planner-btn-primary"
                        >
                          <Bell className="h-3.5 w-3.5" />
                          {requestingPermission ? 'Requesting...' : 'Enable browser notifications'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const res = sendTestNotification();
                          setNotifFeedback({
                            tone: res.ok ? 'success' : permissionState === 'denied' ? 'error' : 'info',
                            message: res.message,
                          });
                        }}
                        className="planner-btn planner-btn-secondary"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send test notification
                      </button>
                    </div>
                  </div>

                  {notifFeedback && (
                    <div
                      role={notifFeedback.tone === 'error' ? 'alert' : 'status'}
                      className={`mt-3 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-[12.5px] font-medium ${
                        notifFeedback.tone === 'success'
                          ? 'border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)]'
                          : notifFeedback.tone === 'error'
                            ? 'border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] text-[var(--semantic-danger-text)]'
                            : 'border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] text-[var(--semantic-warning-text)]'
                      }`}
                    >
                      {notifFeedback.message}
                    </div>
                  )}
                </div>

                {/* Delivery toggles */}
                <div
                  className={`divide-y divide-[var(--divider)] transition-opacity ${
                    notificationSettings.enabled ? 'opacity-100' : 'opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 py-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <Bell className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                          Desktop alerts
                        </p>
                        <p className="text-[12.5px] text-[var(--text-muted)]">
                          Show browser popup when due
                        </p>
                      </div>
                    </div>
                    <SwitchToggle
                      checked={notificationSettings.browserNotifications}
                      disabled={!notificationSettings.enabled}
                      label="Desktop alerts"
                      onToggle={() =>
                        updateNotificationSettings({
                          browserNotifications: !notificationSettings.browserNotifications,
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 py-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <Volume2 className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                          Gentle chime
                        </p>
                        <p className="text-[12.5px] text-[var(--text-muted)]">
                          Soft audio cue with new alerts
                        </p>
                      </div>
                    </div>
                    <SwitchToggle
                      checked={notificationSettings.soundEnabled}
                      disabled={!notificationSettings.enabled}
                      label="Gentle chime"
                      onToggle={() =>
                        updateNotificationSettings({
                          soundEnabled: !notificationSettings.soundEnabled,
                        })
                      }
                    />
                  </div>

                  {/* Per-module reminder toggles */}
                  <div className="py-5">
                    <p className="mb-3 text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Reminder categories
                    </p>
                    <div className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
                      {reminderCategories.map((item) => (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2.5 sm:last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0"
                        >
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                              {item.label}
                            </p>
                            <p className="text-[12px] text-[var(--text-muted)]">
                              {item.description}
                            </p>
                          </div>
                          <SwitchToggle
                            checked={notificationSettings[item.key]}
                            disabled={!notificationSettings.enabled}
                            label={`${item.label} reminders`}
                            onToggle={() =>
                              updateNotificationSettings({
                                [item.key]: !notificationSettings[item.key],
                              })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Lead times & Daily digest */}
                  <div className="py-5">
                    <p className="mb-3 text-[13.5px] font-semibold text-[var(--text-primary)]">
                      Timing &amp; daily digest
                    </p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="event-lead-select"
                          className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                        >
                          Calendar event lead time
                        </label>
                        <select
                          id="event-lead-select"
                          disabled={!notificationSettings.enabled || !notificationSettings.remindEvents}
                          value={notificationSettings.eventLeadMinutes}
                          onChange={(e) =>
                            updateNotificationSettings({
                              eventLeadMinutes: Number(e.target.value) as AllowedEventLeadMinutes,
                            })
                          }
                          className="planner-input"
                        >
                          {ALLOWED_EVENT_LEAD_MINUTES.map((mins) => (
                            <option key={mins} value={mins}>
                              {mins === 0 ? 'At start time' : `${mins} min before`}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="goal-lead-days"
                          className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                        >
                          Goal deadline lead (days)
                        </label>
                        <input
                          id="goal-lead-days"
                          type="number"
                          min={0}
                          max={30}
                          disabled={!notificationSettings.enabled || !notificationSettings.remindGoals}
                          value={notificationSettings.goalLeadDays}
                          onChange={(e) => {
                            const parsed = Math.round(Number(e.target.value));
                            if (!Number.isFinite(parsed)) return;
                            updateNotificationSettings({
                              goalLeadDays: Math.max(0, Math.min(30, parsed)),
                            });
                          }}
                          className="planner-input font-mono tabular-nums"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="daily-digest-time"
                          className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                        >
                          Daily digest time
                        </label>
                        <input
                          id="daily-digest-time"
                          type="time"
                          disabled={!notificationSettings.enabled}
                          value={notificationSettings.dailyDigestTime}
                          onChange={(e) => {
                            if (e.target.value) {
                              updateNotificationSettings({ dailyDigestTime: e.target.value });
                            }
                          }}
                          className="planner-input font-mono tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Quiet hours */}
                  <div className="pt-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                          Quiet hours
                        </p>
                        <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                          Pause browser popups and chimes overnight. In-app reminders remain visible.
                        </p>
                      </div>
                      {(notificationSettings.quietHoursStart || notificationSettings.quietHoursEnd) && (
                        <button
                          type="button"
                          disabled={!notificationSettings.enabled}
                          onClick={() =>
                            updateNotificationSettings({
                              quietHoursStart: null,
                              quietHoursEnd: null,
                            })
                          }
                          className="text-[12.5px] font-medium text-[var(--accent-brand-text)] hover:underline disabled:opacity-50 whitespace-nowrap"
                        >
                          Clear quiet hours
                        </button>
                      )}
                    </div>

                    <div className="mt-3.5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="quiet-hours-start"
                          className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                        >
                          Start time
                        </label>
                        <input
                          id="quiet-hours-start"
                          type="time"
                          disabled={!notificationSettings.enabled}
                          value={notificationSettings.quietHoursStart ?? ''}
                          onChange={(e) =>
                            updateNotificationSettings({
                              quietHoursStart: e.target.value ? e.target.value : null,
                            })
                          }
                          className="planner-input font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="quiet-hours-end"
                          className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                        >
                          End time
                        </label>
                        <input
                          id="quiet-hours-end"
                          type="time"
                          disabled={!notificationSettings.enabled}
                          value={notificationSettings.quietHoursEnd ?? ''}
                          onChange={(e) =>
                            updateNotificationSettings({
                              quietHoursEnd: e.target.value ? e.target.value : null,
                            })
                          }
                          className="planner-input font-mono tabular-nums"
                        />
                      </div>
                    </div>

                    {isQuietHoursActive && notificationSettings.enabled && (
                      <p className="mt-3 text-[12.5px] font-medium text-[var(--semantic-warning-text)]">
                        Quiet hours are active right now — browser popups and chimes are gently paused.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* Account & Supabase Cloud Sync */}
          {resolvedSection === 'account' && user && (
            <Card>
              <CardHeader
                title="Account & cloud sync"
                subtitle={`Signed in as ${user.email}`}
                action={
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={() => void signOut()}
                    className="planner-btn border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-3.5 py-2 text-[var(--semantic-danger-text)] hover:opacity-90"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {signingOut ? 'Signing out...' : 'Sign out'}
                  </button>
                }
              />

              <div className="divide-y divide-[var(--divider)]">
                {/* Sync status row */}
                <div className="space-y-3 pb-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[13.5px]">
                    <div className="flex items-center gap-2.5">
                      {cloudStatus === 'synced' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--semantic-success)]" />
                      ) : (
                        <Database className="h-4 w-4 shrink-0 text-[var(--semantic-warning)]" />
                      )}
                      <span className="font-medium text-[var(--text-primary)]">
                        {cloudStatus === 'synced'
                          ? 'Connected to Supabase'
                          : cloudStatus === 'syncing'
                            ? 'Syncing changes...'
                            : cloudStatus === 'loading'
                              ? 'Loading cloud data...'
                              : cloudStatus === 'schema-missing'
                                ? 'Database tables needed'
                                : 'Cloud sync attention needed'}
                      </span>
                    </div>
                    {lastSyncedAt && (
                      <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                        Last synced{' '}
                        {new Date(lastSyncedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>

                  {cloudStatus === 'schema-missing' && (
                    <div className="rounded-[var(--radius-md)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] px-4 py-3 text-[12.5px] text-[var(--semantic-warning-text)]">
                      Run{' '}
                      <code className="font-mono font-semibold">
                        supabase/migrations/2027_life_planner_full_schema.sql
                      </code>{' '}
                      in your Supabase Dashboard → SQL Editor to create all 15 tables with Row Level Security.
                      {missingTables.length > 0 && (
                        <p className="mt-1 opacity-90">Missing: {missingTables.join(', ')}</p>
                      )}
                    </div>
                  )}

                  {cloudError && (
                    <div
                      role="alert"
                      className="rounded-[var(--radius-md)] border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-4 py-2.5 text-[12.5px] text-[var(--semantic-danger-text)]"
                    >
                      {cloudError}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={async () => {
                        setBusyAction('sync');
                        try {
                          await syncNow();
                          showToast('Planner synced to Supabase.');
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Sync failed.', 'error');
                        } finally {
                          setBusyAction(null);
                        }
                      }}
                      className="planner-btn planner-btn-secondary"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${busyAction === 'sync' ? 'animate-spin' : ''}`}
                      />
                      Sync now
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={async () => {
                        setBusyAction('check');
                        const status = await recheckSchema();
                        setBusyAction(null);
                        showToast(
                          status.ready
                            ? 'All 15 Supabase tables are ready with RLS.'
                            : status.missingTables.length > 0
                              ? `Missing ${status.missingTables.length} table(s). Run the 15-table migration SQL.`
                              : status.error || 'Could not verify tables.',
                          status.ready ? 'success' : 'error'
                        );
                      }}
                      className="planner-btn planner-btn-secondary"
                    >
                      <Database className="h-3.5 w-3.5" />
                      Check tables
                    </button>

                    {!confirmMigrate ? (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => setConfirmMigrate(true)}
                        className="planner-btn border border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] px-4 py-2.5 text-[var(--accent-brand-text)] hover:opacity-90"
                      >
                        <CloudUpload className="h-3.5 w-3.5" />
                        Migrate local data ({localBackupCount})
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] px-3 py-1.5 text-[12.5px] text-[var(--accent-brand-text)]">
                        <span>Upload {localBackupCount} records? (Local copy kept)</span>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={async () => {
                            setBusyAction('migrate');
                            try {
                              const summary = await migrateLocalToCloud();
                              showToast(`Migrated ${summary.totalRecords} records safely to Supabase.`);
                            } catch (err) {
                              showToast(
                                err instanceof Error ? err.message : 'Migration failed.',
                                'error'
                              );
                            } finally {
                              setConfirmMigrate(false);
                              setBusyAction(null);
                            }
                          }}
                          className="planner-btn planner-btn-primary px-2.5 py-1.5 text-[12px]"
                        >
                          {busyAction === 'migrate' ? 'Uploading...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmMigrate(false)}
                          className="text-[12px] font-medium underline"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Security / Password */}
                <div className="pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        Password &amp; security
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                        Update the password used to sign in to your planner account.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPasswordForm((v) => !v)}
                      className="planner-btn planner-btn-secondary"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      {showPasswordForm ? 'Hide password form' : 'Change password'}
                    </button>
                  </div>

                  {showPasswordForm && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (newPassword.length < 6) {
                          showToast('Password must be at least 6 characters.', 'error');
                          return;
                        }
                        if (newPassword !== confirmNewPassword) {
                          showToast('Passwords do not match.', 'error');
                          return;
                        }
                        setBusyAction('pw');
                        const res = await updatePassword(newPassword);
                        setBusyAction(null);
                        if (res.error) {
                          showToast(res.error, 'error');
                        } else {
                          setNewPassword('');
                          setConfirmNewPassword('');
                          setShowPasswordForm(false);
                          showToast('Password updated successfully.');
                        }
                      }}
                      className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2"
                    >
                      <div>
                        <label
                          htmlFor="settings-new-password"
                          className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                        >
                          New password
                        </label>
                        <input
                          id="settings-new-password"
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="At least 6 characters"
                          autoComplete="new-password"
                          className="planner-input"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="settings-confirm-password"
                          className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                        >
                          Confirm new password
                        </label>
                        <input
                          id="settings-confirm-password"
                          type="password"
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          autoComplete="new-password"
                          className="planner-input"
                        />
                      </div>
                      <div className="flex justify-end sm:col-span-2">
                        <button
                          type="submit"
                          disabled={busyAction === 'pw'}
                          className="planner-btn planner-btn-primary"
                        >
                          {busyAction === 'pw' ? 'Saving...' : 'Update password'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            </Card>
          )}

          {/* Storage, Backups & Data Management */}
          {resolvedSection === 'data' && (
            <>
              <Card>
                <CardHeader
                  title="Storage & backups"
                  subtitle="Export or restore JSON backups alongside your Supabase cloud sync."
                />

                <div className="divide-y divide-[var(--divider)]">
                  <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                        Export JSON backup
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                        Download a complete snapshot of your planner, including travel expenses, workouts, and finance budgets.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction === 'export'}
                      onClick={() => void handleExport()}
                      className="planner-btn planner-btn-secondary shrink-0 self-start sm:self-center"
                    >
                      <Download className="h-4 w-4" />
                      {busyAction === 'export' ? 'Exporting...' : 'Export JSON backup'}
                    </button>
                  </div>

                  <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                        Import backup
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                        Preview any backup JSON file and choose between merging safely or replacing included sections.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={backupReading || backupApplying}
                      onClick={() => {
                        if (fileRef.current) {
                          fileRef.current.value = '';
                          fileRef.current.click();
                        }
                      }}
                      className="planner-btn planner-btn-secondary shrink-0 self-start sm:self-center"
                    >
                      <Upload className={`h-4 w-4 ${backupReading ? 'animate-pulse' : ''}`} />
                      {backupReading ? 'Reading backup...' : 'Import backup'}
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".json,application/json,text/json,text/plain"
                      onChange={(e) => void handleImportFile(e)}
                      className="hidden"
                    />
                  </div>

                  <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                        Restore sample data
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                        Replace current entries with the default 2027 planner example dataset.
                      </p>
                    </div>

                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="planner-btn planner-btn-secondary shrink-0 self-start sm:self-center"
                      >
                        <RotateCcw className="h-4 w-4" />
                        Restore sample data
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] px-3 py-2">
                        <span className="text-[12.5px] font-medium text-[var(--semantic-warning-text)]">
                          Replace with sample data?
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            resetSampleData();
                            setConfirmReset(false);
                            showToast('Sample data restored.');
                          }}
                          className="planner-btn bg-[var(--semantic-warning-text)] px-2.5 py-1.5 text-[12px] text-white hover:opacity-90"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="text-[12px] font-medium text-[var(--semantic-warning-text)] underline"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Inline backup reading / validation / import status */}
                {backupReading && (
                  <div
                    role="status"
                    className="mt-4 flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-[13px] text-[var(--text-secondary)]"
                  >
                    <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-brand-icon)]" />
                    <span>Reading and validating your backup JSON file...</span>
                  </div>
                )}

                {backupNotice && (
                  <div
                    role={backupNotice.tone === 'error' ? 'alert' : 'status'}
                    className={`mt-4 flex items-start justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-[13px] ${
                      backupNotice.tone === 'error'
                        ? 'border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] text-[var(--semantic-danger-text)]'
                        : backupNotice.tone === 'warning'
                          ? 'border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] text-[var(--semantic-warning-text)]'
                          : 'border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] text-[var(--semantic-success-text)]'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      {backupNotice.tone === 'success' ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      <div className="min-w-0 space-y-1">
                        <p className="break-words font-medium">{backupNotice.message}</p>
                        {backupNotice.details && backupNotice.details.length > 0 && (
                          <ul className="list-disc space-y-0.5 pl-4 text-[12px] opacity-90">
                            {backupNotice.details.map((line, i) => (
                              <li key={i} className="break-words">
                                {line}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setBackupNotice(null)}
                      aria-label="Dismiss backup notice"
                      className="shrink-0 rounded-[var(--radius-sm)] p-1 transition-opacity hover:opacity-75"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </Card>

              {/* Danger Zone */}
              <section className="rounded-[var(--radius-card)] border border-[var(--semantic-danger-border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--semantic-danger-soft)] text-[var(--semantic-danger-text)]">
                      <ShieldAlert className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
                        Danger zone
                      </h2>
                      <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-muted)]">
                        Permanently clear planner entries while keeping your login, profile name, and theme.
                      </p>
                    </div>
                  </div>

                  {!confirmClear && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmReset(false);
                        setConfirmClear(true);
                      }}
                      className="planner-btn shrink-0 self-start border border-[var(--semantic-danger-border)] bg-[var(--semantic-danger-soft)] px-4 py-2.5 text-[var(--semantic-danger-text)] hover:opacity-90 sm:self-center"
                    >
                      <Trash2 className="h-4 w-4" />
                      Clear all data
                    </button>
                  )}
                </div>

                {confirmClear && (
                  <div className="mt-5 space-y-4 border-t border-[var(--semantic-danger-border)] pt-5">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[var(--semantic-danger-text)]" />
                      <div className="space-y-1 text-[13px] text-[var(--semantic-danger-text)]">
                        <p className="font-semibold">Warning: Clear all planner data</p>
                        <p className="text-[var(--text-secondary)]">
                          This will remove your tasks, habits, events, goals, notes, journal entries,
                          study records, books, health logs, finance records, and travel plans.
                          {user
                            ? ' When synced, these deletions will also apply to your Supabase account data.'
                            : ''}
                          {' '}Your account login, profile name, and theme will remain intact.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] px-4 py-3 text-[12.5px] text-[var(--semantic-warning-text)]">
                      <span className="min-w-[200px] flex-1">
                        {backupExportedForClear
                          ? 'Backup exported. You can now safely review the confirmations below.'
                          : 'Before continuing, we strongly recommend downloading a JSON backup.'}
                      </span>
                      <button
                        type="button"
                        onClick={handleExport}
                        className="planner-btn shrink-0 bg-[var(--semantic-warning-text)] px-3 py-1.5 text-[12px] text-white hover:opacity-90"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {backupExportedForClear ? 'Export again' : 'Export backup first'}
                      </button>
                    </div>

                    <label className="flex cursor-pointer items-start gap-2.5 text-[13px] font-medium text-[var(--text-primary)]">
                      <input
                        type="checkbox"
                        checked={clearAckChecked}
                        onChange={(e) => setClearAckChecked(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded accent-[var(--semantic-danger)]"
                      />
                      <span>
                        I understand this permanently clears my planner entries and will keep my login and profile.
                      </span>
                    </label>

                    <div>
                      <label
                        htmlFor="clear-confirm-input"
                        className="mb-1.5 block text-[12.5px] font-medium text-[var(--text-secondary)]"
                      >
                        Type <span className="font-mono font-bold text-[var(--semantic-danger-text)]">DELETE</span> to enable clearing:
                      </label>
                      <input
                        id="clear-confirm-input"
                        type="text"
                        value={clearConfirmText}
                        onChange={(e) => setClearConfirmText(e.target.value)}
                        placeholder="Type DELETE"
                        autoComplete="off"
                        className="planner-input max-w-[220px] font-mono border-[var(--semantic-danger-border)] focus:border-[var(--semantic-danger)]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={!clearAckChecked || clearConfirmText.trim() !== 'DELETE'}
                        onClick={() => {
                          clearAllData();
                          resetClearDialog();
                          showToast(
                            user
                              ? 'All planner entries cleared. Account and profile preserved.'
                              : 'All planner entries cleared. Profile preserved.'
                          );
                        }}
                        className="planner-btn bg-[var(--semantic-danger-text)] px-4 py-2.5 text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Permanently clear planner data
                      </button>
                      <button
                        type="button"
                        onClick={resetClearDialog}
                        className="planner-btn planner-btn-secondary"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      {/* Backup Import Preview & Confirmation Modal */}
      <Modal
        open={Boolean(pendingBackup && pendingPreview)}
        title="Review backup before importing"
        maxWidthClass="max-w-2xl"
        onClose={() => {
          if (!backupApplying) {
            setPendingBackup(null);
            setBackupNotice({
              tone: 'warning',
              message: 'Import canceled. Your existing planner data was not changed.',
            });
          }
        }}
      >
        {pendingBackup && pendingPreview && (
          <div className="space-y-5">
            {/* File metadata */}
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-[13px]">
              <div className="flex min-w-0 items-start gap-2.5">
                <FileJson className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-brand-icon)]" />
                <div className="min-w-0">
                  <p className="break-words font-semibold text-[var(--text-primary)]">
                    {pendingBackup.fileName}
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                    {formatFileSize(pendingBackup.fileSize)} ·{' '}
                    <span className="font-mono tabular-nums">
                      {pendingPreview.totalBackupRecords}
                    </span>{' '}
                    item{pendingPreview.totalBackupRecords === 1 ? '' : 's'} across{' '}
                    {pendingPreview.modulesWithData} section
                    {pendingPreview.modulesWithData === 1 ? '' : 's'}
                    {pendingBackup.parsed.meta.exportedAt
                      ? ` · Exported ${new Date(pendingBackup.parsed.meta.exportedAt).toLocaleString()}`
                      : ''}
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-[var(--radius-sm)] border border-[var(--semantic-success-border)] bg-[var(--semantic-success-soft)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--semantic-success-text)]">
                Valid JSON
              </span>
            </div>

            {/* Import mode chooser */}
            <div className="space-y-2.5">
              <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                Choose how to import
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={importMode === 'merge'}
                  onClick={() => setImportMode('merge')}
                  className={`rounded-[var(--radius-md)] border p-3.5 text-left transition-colors duration-[var(--duration-fast)] ${
                    importMode === 'merge'
                      ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)]/55'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Merge safely (Recommended)
                  </p>
                  <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                    Keeps your current items and adds or updates records from the backup.
                  </p>
                </button>
                <button
                  type="button"
                  aria-pressed={importMode === 'replace'}
                  onClick={() => setImportMode('replace')}
                  className={`rounded-[var(--radius-md)] border p-3.5 text-left transition-colors duration-[var(--duration-fast)] ${
                    importMode === 'replace'
                      ? 'border-[var(--semantic-danger)] bg-[var(--semantic-danger-soft)]/55'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Replace included sections
                  </p>
                  <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                    Replaces sections present in this file. Sections missing from older backups are kept.
                  </p>
                </button>
              </div>
            </div>

            {/* Warnings */}
            {pendingPreview.warnings.length > 0 && (
              <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-soft)] px-4 py-3 text-[12.5px] text-[var(--semantic-warning-text)]">
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Notes about this backup
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  {pendingPreview.warnings.map((w, idx) => (
                    <li key={idx} className="break-words">
                      {w}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Section counts table */}
            <div>
              <p className="mb-2 text-[13px] font-semibold text-[var(--text-primary)]">
                Sections detected
              </p>
              <div className="max-h-[260px] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-hairline)]">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="sticky top-0 border-b border-[var(--divider)] bg-[var(--bg-canvas)] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3.5 py-2 font-medium">Section</th>
                      <th className="px-3 py-2 text-right font-medium">In backup</th>
                      <th className="px-3.5 py-2 text-right font-medium">Current</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {pendingPreview.rows.map((row) => (
                      <tr key={row.key}>
                        <td className="px-3.5 py-2 text-[var(--text-primary)]">
                          {row.label}
                          {!row.inBackup && (
                            <span className="ml-2 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                              Not in file · kept
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--text-primary)]">
                          {row.inBackup ? row.backupCount : '—'}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums text-[var(--text-muted)]">
                          {row.currentCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {pendingBackup.parsed.presentScalarKeys.length > 0 && (
              <p className="text-[12px] text-[var(--text-muted)]">
                Also includes preferences: {pendingBackup.parsed.presentScalarKeys.join(', ')}.
              </p>
            )}

            <p className="text-[12px] text-[var(--text-muted)]">
              Your existing data has not been modified yet.
              {user ? ' After confirmation, planner changes will sync to Supabase automatically.' : ''}
            </p>

            {/* Modal Actions */}
            <div className="flex flex-wrap justify-end gap-2.5 border-t border-[var(--divider)] pt-4">
              <button
                type="button"
                disabled={backupApplying}
                onClick={() => {
                  setPendingBackup(null);
                  setBackupNotice({
                    tone: 'warning',
                    message: 'Import canceled. Your existing planner data was not changed.',
                  });
                }}
                className="planner-btn planner-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={backupApplying}
                onClick={() => void handleConfirmImport()}
                className={`planner-btn px-4 py-2.5 text-white ${
                  importMode === 'replace'
                    ? 'bg-[var(--semantic-danger-text)] hover:opacity-90'
                    : 'planner-btn-primary'
                }`}
              >
                {backupApplying && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                {backupApplying
                  ? 'Importing...'
                  : importMode === 'merge'
                    ? 'Confirm merge import'
                    : 'Confirm replace import'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </PageContainer>
  );
}
