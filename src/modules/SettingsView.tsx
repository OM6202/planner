import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  CloudUpload,
  Database,
  Download,
  FileJson,
  KeyRound,
  LogOut,
  Moon,
  RefreshCw,
  RotateCcw,
  Send,
  Sun,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { usePlanner } from '../context/PlannerContext';
import { useAuth } from '../context/AuthContext';
import { useReminders } from '../context/ReminderContext';
import { fetchUserFinanceBudgets } from '../services/supabaseSync';
import {
  buildBackupPreview,
  type BackupImportMode,
  type ParsedBackup,
} from '../utils/backupUtils';
import { ALLOWED_EVENT_LEAD_MINUTES } from '../utils/reminderUtils';
import type { AllowedEventLeadMinutes } from '../types/planner';
import { Card, CardHeader, Modal } from '../components/ui/Card';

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

  // Backup import/export state (shown inline inside Storage & backups + confirmation modal)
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
      // Reset after reading finishes so selecting the same file again still fires onChange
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

  return (
    <div className="view-enter mx-auto max-w-[820px] space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
          Settings
        </h1>
        <p className="mt-1 text-[14px] text-[#5B556B] dark:text-[#B8B3C8]">
          Personalize your workspace appearance, greeting, and browser backups.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={
            feedback.tone === 'error'
              ? 'rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-3 text-[13.5px] font-medium text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]'
              : 'rounded-xl border border-[#C6E8D9] bg-[#E3F4EC] px-4 py-3 text-[13.5px] font-medium text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]'
          }
        >
          {feedback.message}
        </div>
      )}

      {/* Account & Supabase Cloud Sync */}
      {user && (
        <Card>
          <CardHeader
            title="Account & cloud sync"
            subtitle={`Signed in as ${user.email}`}
            action={
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void signOut()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3 py-1.5 text-[12.5px] font-medium text-[#A13E65] transition-colors hover:bg-[#F5D8E4] disabled:opacity-60 whitespace-nowrap dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
              >
                <LogOut className="h-3.5 w-3.5" />
                {signingOut ? 'Signing out...' : 'Sign out'}
              </button>
            }
          />

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-3 text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B]">
              <div className="flex items-center gap-2">
                {cloudStatus === 'synced' ? (
                  <CheckCircle2 className="h-4 w-4 text-[#2F8D6A] dark:text-[#8FE0BE]" />
                ) : (
                  <Database className="h-4 w-4 text-[#7F5C1E] dark:text-[#EED096]" />
                )}
                <span className="font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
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
                <span className="font-mono text-[11.5px] text-[#7B758A] tabular-nums dark:text-[#8E89A3]">
                  Last synced {new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>

            {cloudStatus === 'schema-missing' && (
              <div className="rounded-xl border border-[#EBDDC0] bg-[#F7F0DF] px-4 py-3 text-[12.5px] text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]">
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
              <div className="rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-2.5 text-[12.5px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]">
                {cloudError}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  setBusyAction('sync');
                  try {
                    await syncNow();
                    showToast('Planner synced to Supabase.');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Sync failed.');
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[13px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'sync' ? 'animate-spin' : ''}`} />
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
                        : status.error || 'Could not verify tables.'
                  );
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[13px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
              >
                <Database className="h-3.5 w-3.5" />
                Check tables
              </button>

              {!confirmMigrate ? (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => setConfirmMigrate(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#EFEBF9] px-3.5 py-2 text-[13px] font-medium text-[#4C3696] transition-colors hover:bg-[#E2DAF6] disabled:opacity-60 dark:bg-[#2A2542] dark:text-[#DCD3FC]"
                >
                  <CloudUpload className="h-3.5 w-3.5" />
                  Migrate local data ({localBackupCount})
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#DDD5F5] bg-[#EFEBF9] px-3 py-1.5 text-[12.5px] text-[#4C3696] dark:border-[#3D3560] dark:bg-[#2A2542] dark:text-[#DCD3FC]">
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
                        showToast(err instanceof Error ? err.message : 'Migration failed.');
                      } finally {
                        setConfirmMigrate(false);
                        setBusyAction(null);
                      }
                    }}
                    className="rounded-lg bg-[#735BC4] px-2.5 py-1 text-[12px] font-medium text-white"
                  >
                    {busyAction === 'migrate' ? 'Uploading...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmMigrate(false)}
                    className="underline"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowPasswordForm((v) => !v)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2 text-[13px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:hover:bg-[#242736] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8]"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Change password
              </button>
            </div>

            {showPasswordForm && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (newPassword.length < 6) {
                    showToast('Password must be at least 6 characters.');
                    return;
                  }
                  if (newPassword !== confirmNewPassword) {
                    showToast('Passwords do not match.');
                    return;
                  }
                  setBusyAction('pw');
                  const res = await updatePassword(newPassword);
                  setBusyAction(null);
                  if (res.error) {
                    showToast(res.error);
                  } else {
                    setNewPassword('');
                    setConfirmNewPassword('');
                    setShowPasswordForm(false);
                    showToast('Password updated successfully.');
                  }
                }}
                className="grid grid-cols-1 gap-3 border-t border-[#EFECE4] pt-4 sm:grid-cols-3 dark:border-[#262939]"
              >
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password"
                  autoComplete="new-password"
                  className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
                <input
                  type="password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Confirm new password"
                  autoComplete="new-password"
                  className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
                <button
                  type="submit"
                  disabled={busyAction === 'pw'}
                  className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0] disabled:opacity-60"
                >
                  {busyAction === 'pw' ? 'Saving...' : 'Update password'}
                </button>
              </form>
            )}
          </div>
        </Card>
      )}

      {/* Appearance */}
      <Card>
        <CardHeader title="Appearance" subtitle="Choose light or dark mode for your 2027 planner" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-colors ${
              state.theme === 'light'
                ? 'border-[#735BC4] bg-[#EFEBF9]/60 dark:border-[#9E8CE8]'
                : 'border-[#E6E2D8] hover:bg-[#FAF9F6] dark:border-[#2C2F40] dark:hover:bg-[#242736]'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F7F0DF] text-[#7F5C1E]">
              <Sun className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[14px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">Light mode</p>
              <p className="text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">Soft cream &amp; pastel daylight</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-colors ${
              state.theme === 'dark'
                ? 'border-[#9E8CE8] bg-[#2A2542]/70'
                : 'border-[#E6E2D8] hover:bg-[#FAF9F6] dark:border-[#2C2F40] dark:hover:bg-[#242736]'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E2E3F] text-[#A9D1F5]">
              <Moon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[14px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">Dark mode</p>
              <p className="text-[12.5px] text-[#7B758A] dark:text-[#8E89A3]">Calm evening slate palette</p>
            </div>
          </button>
        </div>
      </Card>

      {/* Profile */}
      <Card>
        <CardHeader title="Personal profile" subtitle="Displayed in your dashboard greeting and sidebar" />
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Your name
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (nameError) setNameError(null);
              }}
              aria-invalid={Boolean(nameError)}
              className={`w-full rounded-xl border bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] focus:outline-none dark:bg-[#13141B] dark:text-[#F2F0F7] ${
                nameError
                  ? 'border-[#C0567E] focus:border-[#C0567E]'
                  : 'border-[#E6E2D8] focus:border-[#735BC4] dark:border-[#2C2F40]'
              }`}
            />
            {nameError && (
              <p role="alert" className="mt-1.5 text-[12px] font-medium text-[#A13E65] dark:text-[#F4B8CE]">
                {nameError}
              </p>
            )}
          </div>
          <div>
            <label className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Daily intention line
            </label>
            <input
              type="text"
              value={focusInput}
              onChange={(e) => setFocusInput(e.target.value)}
              placeholder="Write a short intention for your dashboard..."
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#6149B0]"
            >
              Save preferences
            </button>
          </div>
        </form>
      </Card>

      {/* Notifications & Reminders */}
      <Card>
        <CardHeader
          title="Notifications & reminders"
          subtitle="Gentle alerts for tasks, habits, calendar events, and goal deadlines."
          action={
            <button
              type="button"
              role="switch"
              aria-checked={notificationSettings.enabled}
              aria-label="Toggle all reminders"
              onClick={() =>
                updateNotificationSettings({ enabled: !notificationSettings.enabled })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                notificationSettings.enabled
                  ? 'bg-[#735BC4] dark:bg-[#8E78DB]'
                  : 'bg-[#D8D3C6] dark:bg-[#32364A]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  notificationSettings.enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          }
        />

        <div className="space-y-5">
          {/* Browser permission row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-3.5 dark:border-[#2C2F40] dark:bg-[#13141B]">
            <div className="flex min-w-0 items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]">
                <Bell className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                  Browser notifications
                </p>
                <p className="mt-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                  Status:{' '}
                  <span
                    className={`font-medium ${
                      permissionState === 'granted'
                        ? 'text-[#236E52] dark:text-[#9BE0C4]'
                        : permissionState === 'denied'
                          ? 'text-[#A13E65] dark:text-[#F4B8CE]'
                          : 'text-[#7F5C1E] dark:text-[#EED096]'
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
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#735BC4] px-3.5 py-2 text-[12.5px] font-medium text-white transition-colors hover:bg-[#6149B0] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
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
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] whitespace-nowrap dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
              >
                <Send className="h-3.5 w-3.5" />
                Send test notification
              </button>
            </div>
          </div>

          {notifFeedback && (
            <div
              role={notifFeedback.tone === 'error' ? 'alert' : 'status'}
              className={`rounded-xl border px-3.5 py-2.5 text-[12.5px] font-medium ${
                notifFeedback.tone === 'success'
                  ? 'border-[#C6E8D9] bg-[#E3F4EC] text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]'
                  : notifFeedback.tone === 'error'
                    ? 'border-[#F2D0DE] bg-[#FAE8EF] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]'
                    : 'border-[#EBDDC0] bg-[#F7F0DF] text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]'
              }`}
            >
              {notifFeedback.message}
            </div>
          )}

          <div
            className={`space-y-5 transition-opacity ${
              notificationSettings.enabled ? 'opacity-100' : 'opacity-60'
            }`}
          >
            {/* Delivery toggles */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-3 dark:border-[#2C2F40] dark:bg-[#13141B]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Bell className="h-4 w-4 shrink-0 text-[#5B556B] dark:text-[#B8B3C8]" />
                  <div>
                    <p className="text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                      Desktop alerts
                    </p>
                    <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                      Show browser popup when due
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={notificationSettings.browserNotifications}
                  disabled={!notificationSettings.enabled}
                  onChange={(e) =>
                    updateNotificationSettings({ browserNotifications: e.target.checked })
                  }
                  className="h-4 w-4 shrink-0 rounded accent-[#735BC4]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-3 dark:border-[#2C2F40] dark:bg-[#13141B]">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Volume2 className="h-4 w-4 shrink-0 text-[#5B556B] dark:text-[#B8B3C8]" />
                  <div>
                    <p className="text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                      Gentle chime
                    </p>
                    <p className="text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
                      Soft audio cue with new alerts
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={notificationSettings.soundEnabled}
                  disabled={!notificationSettings.enabled}
                  onChange={(e) => updateNotificationSettings({ soundEnabled: e.target.checked })}
                  className="h-4 w-4 shrink-0 rounded accent-[#735BC4]"
                />
              </label>
            </div>

            {/* Per-module reminder toggles */}
            <div>
              <p className="mb-2 text-[12.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                Reminder categories
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(
                  [
                    { key: 'remindTasks', label: 'Tasks' },
                    { key: 'remindHabits', label: 'Habits' },
                    { key: 'remindEvents', label: 'Calendar' },
                    { key: 'remindGoals', label: 'Goals' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-[13px] font-medium transition-colors ${
                      notificationSettings[item.key]
                        ? 'border-[#CBC4F0] bg-[#EFEBF9]/60 text-[#4C3696] dark:border-[#4B407A] dark:bg-[#2A2542]/70 dark:text-[#DCD3FC]'
                        : 'border-[#E6E2D8] bg-[#FAF9F6] text-[#5B556B] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#8E89A3]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={notificationSettings[item.key]}
                      disabled={!notificationSettings.enabled}
                      onChange={(e) =>
                        updateNotificationSettings({ [item.key]: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[#735BC4]"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Lead times & Daily digest */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="event-lead-select"
                  className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]"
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
                  className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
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
                  className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]"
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
                  className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
              </div>

              <div>
                <label
                  htmlFor="daily-digest-time"
                  className="mb-1.5 block text-[12.5px] font-medium text-[#5B556B] dark:text-[#B8B3C8]"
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
                  className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
                />
              </div>
            </div>

            {/* Quiet hours */}
            <div className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] p-4 dark:border-[#2C2F40] dark:bg-[#13141B]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[13px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                    Quiet hours
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                    Pause browser popups and chimes overnight. In-app reminders remain visible.
                  </p>
                </div>
                {(notificationSettings.quietHoursStart || notificationSettings.quietHoursEnd) && (
                  <button
                    type="button"
                    disabled={!notificationSettings.enabled}
                    onClick={() =>
                      updateNotificationSettings({ quietHoursStart: null, quietHoursEnd: null })
                    }
                    className="text-[12px] font-medium text-[#735BC4] hover:underline disabled:opacity-50 whitespace-nowrap dark:text-[#B9A7F8]"
                  >
                    Clear quiet hours
                  </button>
                )}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="quiet-hours-start"
                    className="mb-1 block text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]"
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
                    className="w-full rounded-xl border border-[#E6E2D8] bg-white px-3 py-2 font-mono text-[13px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="quiet-hours-end"
                    className="mb-1 block text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]"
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
                    className="w-full rounded-xl border border-[#E6E2D8] bg-white px-3 py-2 font-mono text-[13px] text-[#1E1B2E] tabular-nums focus:border-[#735BC4] focus:outline-none disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
                  />
                </div>
              </div>

              {isQuietHoursActive && notificationSettings.enabled && (
                <p className="mt-2.5 text-[12px] font-medium text-[#7F5C1E] dark:text-[#EED096]">
                  Quiet hours are active right now — browser popups and chimes are gently paused.
                </p>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Storage & Backups */}
      <Card>
        <CardHeader
          title="Storage & backups"
          subtitle="Export or restore JSON backups alongside your Supabase cloud sync."
        />
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busyAction === 'export'}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-2.5 text-[13px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
          >
            <Download className="h-4 w-4" />
            {busyAction === 'export' ? 'Exporting...' : 'Export JSON backup'}
          </button>

          <button
            type="button"
            disabled={backupReading || backupApplying}
            onClick={() => {
              if (fileRef.current) {
                fileRef.current.value = '';
                fileRef.current.click();
              }
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-2.5 text-[13px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] disabled:opacity-60 dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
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

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-2.5 text-[13px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:hover:bg-[#242736] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8]"
            >
              <RotateCcw className="h-4 w-4" />
              Restore sample data
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-[#EBDDC0] bg-[#F7F0DF] px-3 py-1.5 dark:border-[#4B3F2C] dark:bg-[#332B1F]">
              <span className="text-[12.5px] font-medium text-[#7F5C1E] dark:text-[#EED096]">
                Replace with sample data?
              </span>
              <button
                type="button"
                onClick={() => {
                  resetSampleData();
                  setConfirmReset(false);
                  showToast('Sample data restored.');
                }}
                className="rounded-lg bg-[#7F5C1E] px-2.5 py-1 text-[12px] font-medium text-white"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="text-[12px] font-medium text-[#7F5C1E] underline dark:text-[#EED096]"
              >
                Cancel
              </button>
            </div>
          )}

          {!confirmClear && (
            <button
              type="button"
              onClick={() => {
                setConfirmReset(false);
                setConfirmClear(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-2.5 text-[13px] font-medium text-[#A13E65] transition-colors hover:bg-[#F5D8E4] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
            >
              <Trash2 className="h-4 w-4" />
              Clear all data
            </button>
          )}
        </div>

        {/* Inline backup reading / validation / import status */}
        {backupReading && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-3 text-[13px] text-[#5B556B] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8]"
          >
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#735BC4]" />
            <span>Reading and validating your backup JSON file...</span>
          </div>
        )}

        {backupNotice && (
          <div
            role={backupNotice.tone === 'error' ? 'alert' : 'status'}
            className={`mt-4 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-[13px] ${
              backupNotice.tone === 'error'
                ? 'border-[#F2D0DE] bg-[#FAE8EF] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]'
                : backupNotice.tone === 'warning'
                  ? 'border-[#EBDDC0] bg-[#F7F0DF] text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]'
                  : 'border-[#C6E8D9] bg-[#E3F4EC] text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              {backupNotice.tone === 'error' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : backupNotice.tone === 'warning' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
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
              className="shrink-0 rounded-lg p-1 hover:opacity-75"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {confirmClear && (
          <div className="mt-4 space-y-4 rounded-2xl border border-[#F2D0DE] bg-[#FAE8EF]/70 p-4 dark:border-[#4F3143] dark:bg-[#382330]/70">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#A13E65] dark:text-[#F4B8CE]" />
              <div className="space-y-1 text-[13px] text-[#7A2A4A] dark:text-[#F4B8CE]">
                <p className="font-semibold">Warning: Clear all planner data</p>
                <p>
                  This will remove your tasks, habits, events, goals, notes, journal entries,
                  study records, books, health logs, finance records, and travel plans.
                  {user
                    ? ' When synced, these deletions will also apply to your Supabase account data.'
                    : ''}
                  {' '}Your account login, profile name, and theme will remain intact.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#EBDDC0] bg-[#FAF6EC] px-3.5 py-2.5 text-[12.5px] text-[#6E4F18] dark:border-[#4B3F2C] dark:bg-[#2A241A] dark:text-[#EED096]">
              <span className="flex-1 min-w-[200px]">
                {backupExportedForClear
                  ? 'Backup exported. You can now safely review the confirmations below.'
                  : 'Before continuing, we strongly recommend downloading a JSON backup.'}
              </span>
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#7F5C1E] px-3 py-1.5 text-[12px] font-medium text-white hover:opacity-90 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                {backupExportedForClear ? 'Export again' : 'Export backup first'}
              </button>
            </div>

            <label className="flex cursor-pointer items-start gap-2 text-[12.5px] font-medium text-[#7A2A4A] dark:text-[#F4B8CE]">
              <input
                type="checkbox"
                checked={clearAckChecked}
                onChange={(e) => setClearAckChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#A13E65]"
              />
              <span>
                I understand this permanently clears my planner entries and will keep my login and profile.
              </span>
            </label>

            <div>
              <label
                htmlFor="clear-confirm-input"
                className="mb-1.5 block text-[12px] font-medium text-[#7A2A4A] dark:text-[#F4B8CE]"
              >
                Type <span className="font-mono font-bold">DELETE</span> to enable clearing:
              </label>
              <input
                id="clear-confirm-input"
                type="text"
                value={clearConfirmText}
                onChange={(e) => setClearConfirmText(e.target.value)}
                placeholder="Type DELETE"
                autoComplete="off"
                className="w-full max-w-[220px] rounded-xl border border-[#E7BCCF] bg-white px-3 py-2 font-mono text-[13px] text-[#1E1B2E] focus:border-[#A13E65] focus:outline-none dark:border-[#5D384D] dark:bg-[#1C1E2A] dark:text-[#F2F0F7]"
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
                className="rounded-xl bg-[#A13E65] px-4 py-2 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Permanently clear planner data
              </button>
              <button
                type="button"
                onClick={resetClearDialog}
                className="rounded-xl border border-[#E7BCCF] bg-white px-4 py-2 text-[13px] font-medium text-[#7A2A4A] hover:bg-[#FAF9F6] dark:hover:bg-[#242736] dark:border-[#5D384D] dark:bg-[#1C1E2A] dark:text-[#F4B8CE]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </Card>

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
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-3 text-[13px] dark:border-[#2C2F40] dark:bg-[#13141B]">
              <div className="flex min-w-0 items-start gap-2.5">
                <FileJson className="mt-0.5 h-4 w-4 shrink-0 text-[#735BC4]" />
                <div className="min-w-0">
                  <p className="break-words font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                    {pendingBackup.fileName}
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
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
              <span className="shrink-0 rounded-lg bg-[#E3F4EC] px-2 py-0.5 text-[11px] font-medium text-[#1F6A4E] dark:bg-[#1E332C] dark:text-[#9CE0C5]">
                Valid JSON
              </span>
            </div>

            {/* Import mode chooser */}
            <div className="space-y-2">
              <p className="text-[12.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                Choose how to import
              </p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    importMode === 'merge'
                      ? 'border-[#735BC4] bg-[#EFEBF9]/60 dark:border-[#9B85EC] dark:bg-[#2A2542]/60'
                      : 'border-[#E6E2D8] hover:bg-[#FAF9F6] dark:border-[#2C2F40] dark:hover:bg-[#242736]'
                  }`}
                >
                  <p className="text-[13px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                    Merge safely (Recommended)
                  </p>
                  <p className="mt-1 text-[12px] text-[#5B556B] dark:text-[#B8B3C8]">
                    Keeps your current items and adds or updates records from the backup.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    importMode === 'replace'
                      ? 'border-[#C0567E] bg-[#FAE8EF]/50 dark:border-[#E089A8] dark:bg-[#382330]/60'
                      : 'border-[#E6E2D8] hover:bg-[#FAF9F6] dark:border-[#2C2F40] dark:hover:bg-[#242736]'
                  }`}
                >
                  <p className="text-[13px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                    Replace included sections
                  </p>
                  <p className="mt-1 text-[12px] text-[#5B556B] dark:text-[#B8B3C8]">
                    Replaces sections present in this file. Sections missing from older backups are kept.
                  </p>
                </button>
              </div>
            </div>

            {/* Warnings */}
            {pendingPreview.warnings.length > 0 && (
              <div className="space-y-1 rounded-xl border border-[#EBDDC0] bg-[#F7F0DF] px-4 py-3 text-[12.5px] text-[#7F5C1E] dark:border-[#4B3F2C] dark:bg-[#332B1F] dark:text-[#EED096]">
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
              <p className="mb-2 text-[12.5px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                Sections detected
              </p>
              <div className="max-h-[260px] overflow-y-auto rounded-xl border border-[#EFECE4] dark:border-[#262939]">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="sticky top-0 bg-[#FAF9F6] text-[#7B758A] dark:bg-[#13141B] dark:text-[#8E89A3]">
                    <tr>
                      <th className="px-3.5 py-2 font-medium">Section</th>
                      <th className="px-3 py-2 text-right font-medium">In backup</th>
                      <th className="px-3.5 py-2 text-right font-medium">Current</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4] dark:divide-[#262939]">
                    {pendingPreview.rows.map((row) => (
                      <tr key={row.key}>
                        <td className="px-3.5 py-2 text-[#1E1B2E] dark:text-[#F2F0F7]">
                          {row.label}
                          {!row.inBackup && (
                            <span className="ml-2 rounded-md bg-[#EFECE4] px-1.5 py-0.5 text-[10.5px] text-[#7B758A] dark:bg-[#262939] dark:text-[#8E89A3]">
                              Not in file · kept
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                          {row.inBackup ? row.backupCount : '—'}
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                          {row.currentCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {pendingBackup.parsed.presentScalarKeys.length > 0 && (
              <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                Also includes preferences: {pendingBackup.parsed.presentScalarKeys.join(', ')}.
              </p>
            )}

            <p className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
              Your existing data has not been modified yet.
              {user ? ' After confirmation, planner changes will sync to Supabase automatically.' : ''}
            </p>

            {/* Modal Actions */}
            <div className="flex flex-wrap justify-end gap-2.5 border-t border-[#EFECE4] pt-4 dark:border-[#262939]">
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
                className="rounded-xl border border-[#E6E2D8] px-4 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:hover:bg-[#242736] disabled:opacity-60 dark:border-[#2C2F40] dark:text-[#B8B3C8]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={backupApplying}
                onClick={() => void handleConfirmImport()}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[13px] font-medium text-white disabled:opacity-60 ${
                  importMode === 'replace'
                    ? 'bg-[#A13E65] hover:bg-[#8A3255]'
                    : 'bg-[#735BC4] hover:bg-[#6149B0]'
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
    </div>
  );
}
