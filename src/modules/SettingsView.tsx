import React, { useRef, useState } from 'react';
import { Download, Moon, RotateCcw, Sun, Trash2, Upload } from 'lucide-react';
import { usePlanner } from '../context/PlannerContext';
import { Card, CardHeader } from '../components/ui/Card';

export function SettingsView() {
  const {
    state,
    setTheme,
    setUserName,
    setDailyFocusText,
    exportData,
    importData,
    resetSampleData,
    clearAllData,
  } = usePlanner();

  const [nameInput, setNameInput] = useState(state.userName);
  const [focusInput, setFocusInput] = useState(state.dailyFocusText);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = (message: string) => {
    setFeedback(message);
    window.setTimeout(() => setFeedback(null), 2800);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setUserName(nameInput.trim() || 'Maya');
    setDailyFocusText(focusInput.trim());
    showToast('Profile preferences saved.');
  };

  const handleExport = () => {
    const dataStr = exportData();
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my-2027-life-planner-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON downloaded.');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = importData(String(reader.result ?? ''));
      showToast(ok ? 'Backup imported successfully.' : 'Could not read backup file.');
    };
    reader.readAsText(file);
    e.target.value = '';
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
          role="status"
          className="rounded-xl border border-[#C6E8D9] bg-[#E3F4EC] px-4 py-3 text-[13.5px] font-medium text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]"
        >
          {feedback}
        </div>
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
              onChange={(e) => setNameInput(e.target.value)}
              className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3.5 py-2.5 text-[14px] text-[#1E1B2E] focus:border-[#735BC4] focus:outline-none dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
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

      {/* Local Storage & Backup */}
      <Card>
        <CardHeader
          title="Browser storage & backups"
          subtitle="All planner data is stored privately inside your browser’s localStorage."
        />
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-2.5 text-[13px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
          >
            <Download className="h-4 w-4" />
            Export JSON backup
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-2.5 text-[13px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
          >
            <Upload className="h-4 w-4" />
            Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-4 py-2.5 text-[13px] font-medium text-[#5B556B] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#B8B3C8]"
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

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-2.5 text-[13px] font-medium text-[#A13E65] transition-colors hover:bg-[#F5D8E4] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]"
            >
              <Trash2 className="h-4 w-4" />
              Clear all data
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3 py-1.5 dark:border-[#4F3143] dark:bg-[#382330]">
              <span className="text-[12.5px] font-medium text-[#A13E65] dark:text-[#F4B8CE]">
                Erase everything?
              </span>
              <button
                type="button"
                onClick={() => {
                  clearAllData();
                  setConfirmClear(false);
                  showToast('All planner entries cleared.');
                }}
                className="rounded-lg bg-[#A13E65] px-2.5 py-1 text-[12px] font-medium text-white"
              >
                Erase
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-[12px] font-medium text-[#A13E65] underline dark:text-[#F4B8CE]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
