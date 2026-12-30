import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Percent,
  PiggyBank,
  Plus,
  RefreshCw,
  Search,
  Target,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FinanceBudget, FinanceEntry } from '../types/planner';
import { useAuth } from '../context/AuthContext';
import { usePlanner } from '../context/PlannerContext';
import { PASTEL_STYLES } from '../data/seedData';
import {
  deleteUserFinanceBudget,
  fetchUserFinanceBudgets,
  upsertUserFinanceBudget,
} from '../services/supabaseSync';
import { formatReadableDate, generateId, isValidISODate } from '../utils/dateUtils';
import {
  buildFinanceCsv,
  buildFinanceExportFilename,
  escapeCsvCell,
} from '../utils/reportExportUtils';
import { Card, CardHeader, EmptyState, Modal } from '../components/ui/Card';

const EXPENSE_CATEGORIES = [
  'Food',
  'Shopping',
  'Housing',
  'Transport',
  'Health',
  'Education',
  'Entertainment',
  'Bills & Utilities',
  'Travel',
  'Personal Care',
  'Other',
];

const INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Business',
  'Bonus',
  'Investment',
  'Gift',
  'Income',
  'Other',
];

function resolveCanonicalCategory(raw: string, predefined: string[], fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const lower = trimmed.toLowerCase();
  const match = predefined.find((c) => c.toLowerCase() === lower);
  return match ?? trimmed;
}

function buildCategoryOptions(predefined: string[], extras: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of [...predefined, ...extras]) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

interface CategoryComboboxProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  predefinedOptions: string[];
  placeholder: string;
  label?: string;
}

function CategoryCombobox({
  id,
  value,
  onChange,
  options,
  predefinedOptions,
  placeholder,
  label = 'Category',
}: CategoryComboboxProps) {
  const [open, setOpen] = useState(false);
  const [hasTyped, setHasTyped] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const predefinedSet = useMemo(
    () => new Set(predefinedOptions.map((c) => c.toLowerCase())),
    [predefinedOptions]
  );

  const trimmedValue = value.trim();
  const query = hasTyped ? trimmedValue.toLowerCase() : '';

  const filteredOptions = useMemo(() => {
    if (!query) return options;
    return options.filter((c) => c.toLowerCase().includes(query));
  }, [options, query]);

  const exactMatchExists = useMemo(
    () =>
      trimmedValue.length > 0 &&
      options.some((c) => c.toLowerCase() === trimmedValue.toLowerCase()),
    [options, trimmedValue]
  );

  const showCustomAction = hasTyped && trimmedValue.length > 0 && !exactMatchExists;
  const totalSelectable = filteredOptions.length + (showCustomAction ? 1 : 0);

  // Close on outside click/touch without interfering with option clicks
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setHasTyped(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open]);

  // Keep dropdown visible inside scrollable modals on desktop and mobile
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      menuRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const openMenu = () => {
    setOpen(true);
    setHasTyped(false);
    setHighlightedIndex(-1);
  };

  const selectValue = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
    setHasTyped(false);
    setHighlightedIndex(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        e.nativeEvent.stopPropagation();
        e.nativeEvent.stopImmediatePropagation();
        setOpen(false);
        setHasTyped(false);
        setHighlightedIndex(-1);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openMenu();
        setHighlightedIndex(0);
      } else if (totalSelectable > 0) {
        setHighlightedIndex((prev) => (prev + 1) % totalSelectable);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        openMenu();
        setHighlightedIndex(Math.max(0, totalSelectable - 1));
      } else if (totalSelectable > 0) {
        setHighlightedIndex((prev) => (prev <= 0 ? totalSelectable - 1 : prev - 1));
      }
      return;
    }
    if (e.key === 'Enter' && open && highlightedIndex >= 0) {
      e.preventDefault();
      if (highlightedIndex < filteredOptions.length) {
        selectValue(filteredOptions[highlightedIndex]);
      } else if (showCustomAction) {
        selectValue(trimmedValue);
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]"
      >
        {label}
      </label>
      <div className="relative mt-1">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          autoComplete="off"
          value={value}
          onFocus={openMenu}
          onClick={openMenu}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setHasTyped(true);
            setHighlightedIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-2.5 pl-3 pr-10 text-[13px] text-[#1E1B2E] outline-none transition-colors focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
        />
        <button
          type="button"
          aria-label={open ? 'Hide category options' : 'Show category options'}
          onClick={() => {
            if (open) {
              setOpen(false);
              setHasTyped(false);
              setHighlightedIndex(-1);
            } else {
              openMenu();
              inputRef.current?.focus();
            }
          }}
          className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#7B758A] hover:bg-[#EAE7DF] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div
          ref={menuRef}
          id={`${id}-listbox`}
          role="listbox"
          aria-label={`${label} options`}
          className="mt-1.5 w-full max-h-56 overflow-y-auto rounded-xl border border-[#E6E2D8] bg-white p-1 shadow-lg z-30 relative dark:border-[#2C2F40] dark:bg-[#1C1E2A]"
        >
          {filteredOptions.length === 0 && !showCustomAction ? (
            <p className="px-3 py-2.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
              No matching category. Type a custom name above.
            </p>
          ) : (
            filteredOptions.map((option, idx) => {
              const isSelected = option.toLowerCase() === trimmedValue.toLowerCase();
              const isHighlighted = idx === highlightedIndex;
              const isCustom = !predefinedSet.has(option.toLowerCase());
              return (
                <button
                  key={option.toLowerCase()}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => selectValue(option)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-[13px] transition-colors ${
                    isSelected
                      ? 'bg-[#EFEBF9] font-medium text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]'
                      : isHighlighted
                      ? 'bg-[#FAF9F6] text-[#1E1B2E] dark:bg-[#242736] dark:text-[#F2F0F7]'
                      : 'text-[#1E1B2E] hover:bg-[#FAF9F6] dark:text-[#F2F0F7] dark:hover:bg-[#242736]'
                  }`}
                >
                  <span className="truncate">{option}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {isCustom && (
                      <span className="text-[10px] text-[#8E89A3]">Custom</span>
                    )}
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </span>
                </button>
              );
            })
          )}

          {showCustomAction && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              onMouseEnter={() => setHighlightedIndex(filteredOptions.length)}
              onClick={() => selectValue(trimmedValue)}
              className={`mt-0.5 flex w-full items-center gap-1.5 rounded-lg border-t border-[#ECE8DF] px-3 py-2.5 text-left text-[13px] font-medium text-[#5A42A8] transition-colors dark:border-[#2C2F40] dark:text-[#CFC3FA] ${
                highlightedIndex === filteredOptions.length
                  ? 'bg-[#EFEBF9] dark:bg-[#2A2542]'
                  : 'hover:bg-[#EFEBF9]/70 dark:hover:bg-[#2A2542]/70'
              }`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Use custom: &ldquo;{trimmedValue}&rdquo;</span>
            </button>
          )}
        </div>
      )}

      <p className="mt-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
        Tap to pick a category or type a custom one.
      </p>
    </div>
  );
}

export { buildFinanceCsv, buildFinanceExportFilename, escapeCsvCell };

const CATEGORY_COLORS = [
  PASTEL_STYLES.lavender.barHex,
  PASTEL_STYLES.sky.barHex,
  PASTEL_STYLES.pink.barHex,
  PASTEL_STYLES.mint.barHex,
  PASTEL_STYLES.honey.barHex,
  '#A594E0',
  '#7FB5DD',
  '#DE8CAD',
];

type SortOption = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';
type BudgetAlertLevel = 'normal' | 'warning' | 'exceeded';

interface BudgetAlertInfo {
  level: BudgetAlertLevel;
  label: string;
  pct: number;
  displayPct: string;
  barColor: string;
  badgeClass: string;
  textClass: string;
}

const INR_INT_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const INR_DEC_FORMATTER = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  const abs = Math.abs(safe);
  const rounded = Math.round(abs * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.001;
  const formatted = isWhole
    ? INR_INT_FORMATTER.format(Math.round(rounded))
    : INR_DEC_FORMATTER.format(rounded);
  return safe < 0 && rounded > 0 ? `-₹${formatted}` : `₹${formatted}`;
}

function formatINRCompact(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  if (abs >= 1_00_00_000) {
    const cr = abs / 1_00_00_000;
    return `${sign}₹${cr % 1 === 0 ? cr.toFixed(0) : cr.toFixed(1)}Cr`;
  }
  if (abs >= 1_00_000) {
    const l = abs / 1_00_000;
    return `${sign}₹${l % 1 === 0 ? l.toFixed(0) : l.toFixed(1)}L`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}₹${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

function formatMonthLabel(ym: string): string {
  if (ym === 'all') return 'All months';
  const match = ym.match(/^(\d{4})-(\d{2})/);
  if (!match) return ym;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const dt = new Date(y, m - 1, 1);
  if (Number.isNaN(dt.getTime())) return ym;
  return dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function formatMonthShort(ym: string): string {
  const match = ym.match(/^(\d{4})-(\d{2})/);
  if (!match) return ym;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const dt = new Date(y, m - 1, 1);
  if (Number.isNaN(dt.getTime())) return ym;
  return dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const match = ym.match(/^(\d{4})-(\d{2})/);
  if (!match) return ym;
  const dt = new Date(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function normalizeCategoryKey(cat: string | null | undefined): string {
  return (cat ?? '').trim().toLowerCase();
}

export function getBudgetAlert(spent: number, limit: number): BudgetAlertInfo {
  const safeSpent = Math.max(0, Number.isFinite(spent) ? spent : 0);
  const safeLimit = Math.max(0, Number.isFinite(limit) ? limit : 0);
  const rawPct = safeLimit > 0 ? (safeSpent / safeLimit) * 100 : 0;

  let displayPct: string;
  if (rawPct >= 99 && rawPct < 100) {
    displayPct = `${rawPct.toFixed(1)}%`;
  } else {
    displayPct = `${Math.round(rawPct)}%`;
  }

  if (safeLimit > 0 && rawPct >= 100) {
    return {
      level: 'exceeded',
      label: 'Budget exceeded',
      pct: rawPct,
      displayPct,
      barColor: '#C95F86',
      badgeClass:
        'border-[#F2D0DE] bg-[#FAE8EF] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]',
      textClass: 'text-[#A13E65] dark:text-[#F4B8CE]',
    };
  }
  if (safeLimit > 0 && rawPct >= 80) {
    return {
      level: 'warning',
      label: 'Warning',
      pct: rawPct,
      displayPct,
      barColor: '#D69A32',
      badgeClass:
        'border-[#F0DFB6] bg-[#FCF3DC] text-[#8F6519] dark:border-[#4D3D1F] dark:bg-[#352B17] dark:text-[#F1CF83]',
      textClass: 'text-[#8F6519] dark:text-[#F1CF83]',
    };
  }
  return {
    level: 'normal',
    label: 'On track',
    pct: rawPct,
    displayPct,
    barColor: PASTEL_STYLES.mint.barHex,
    badgeClass:
      'border-[#C6E8D9] bg-[#E3F4EC] text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]',
    textClass: 'text-[#236E52] dark:text-[#9BE0C4]',
  };
}

function daysInYearMonth(ym: string): number {
  const match = ym.match(/^(\d{4})-(\d{2})/);
  if (!match) return 31;
  return new Date(Number(match[1]), Number(match[2]), 0).getDate();
}

export function FinanceTrackerView() {
  const { user } = useAuth();
  const {
    state,
    todayISO,
    cloudStatus,
    cloudError,
    setMonthlyBudget,
    addFinanceEntry,
    updateFinanceEntry,
    deleteFinanceEntry,
    refreshFinanceTransactions,
  } = usePlanner();
  const isDark = state.theme === 'dark';

  const currentMonth = todayISO.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortOption>('date-desc');
  const [search, setSearch] = useState('');

  // Cloud finance_budgets state (scoped strictly to authenticated user)
  const [budgets, setBudgets] = useState<FinanceBudget[]>([]);
  const [budgetsLoading, setBudgetsLoading] = useState(false);
  const [budgetsSaving, setBudgetsSaving] = useState(false);
  const [budgetsError, setBudgetsError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const activeUserIdRef = useRef<string | null>(user?.id ?? null);
  activeUserIdRef.current = user?.id ?? null;

  // Legacy profile budget inline edit (only used when signed out / fallback)
  const [editingLegacyBudget, setEditingLegacyBudget] = useState(false);
  const [legacyBudgetInput, setLegacyBudgetInput] = useState(String(state.monthlyBudget));

  // Budget modal state
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudgetRow, setEditingBudgetRow] = useState<FinanceBudget | null>(null);
  const [budgetScope, setBudgetScope] = useState<'overall' | 'category'>('overall');
  const [budgetMonthInput, setBudgetMonthInput] = useState(currentMonth);
  const [budgetCategoryInput, setBudgetCategoryInput] = useState('Food');
  const [budgetAmountInput, setBudgetAmountInput] = useState('');
  const [budgetFormError, setBudgetFormError] = useState('');
  const [confirmDeleteBudgetId, setConfirmDeleteBudgetId] = useState<string | null>(null);

  // Transaction modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FinanceEntry | null>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState('Food');
  const [date, setDate] = useState(todayISO);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // CSV export UI state
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: 'success' | 'empty' | 'error';
    message: string;
  } | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [exportMenuOpen]);

  useEffect(() => {
    if (!exportFeedback || exportFeedback.kind !== 'success') return;
    const timer = window.setTimeout(() => setExportFeedback(null), 6000);
    return () => window.clearTimeout(timer);
  }, [exportFeedback]);

  const loadBudgets = useCallback(async (userId: string) => {
    setBudgetsLoading(true);
    setBudgetsError(null);
    try {
      const rows = await fetchUserFinanceBudgets(userId);
      if (activeUserIdRef.current !== userId) return;
      setBudgets(rows);
    } catch (err) {
      if (activeUserIdRef.current !== userId) return;
      setBudgetsError(err instanceof Error ? err.message : 'Unable to load monthly budgets.');
    } finally {
      if (activeUserIdRef.current === userId) {
        setBudgetsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setBudgets([]);
      setBudgetsError(null);
      setBudgetsLoading(false);
      setBudgetsSaving(false);
      setConfirmDeleteBudgetId(null);
      setBudgetModalOpen(false);
      return;
    }
    void loadBudgets(user.id);
    const handleBudgetsUpdated = () => {
      void loadBudgets(user.id);
    };
    window.addEventListener('planner:finance-budgets-updated', handleBudgetsUpdated);
    return () => {
      window.removeEventListener('planner:finance-budgets-updated', handleBudgetsUpdated);
    };
  }, [user?.id, loadBudgets]);

  const handleRefreshAll = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setBudgetsError(null);
    try {
      const tasks: Promise<unknown>[] = [refreshFinanceTransactions()];
      if (user?.id) {
        tasks.push(loadBudgets(user.id));
      }
      await Promise.all(tasks);
    } catch (err) {
      setBudgetsError(err instanceof Error ? err.message : 'Could not refresh finance data.');
    } finally {
      setRefreshing(false);
    }
  };

  // All months present in transactions, budgets, current month, or selected month
  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonth]);
    if (selectedMonth !== 'all' && /^\d{4}-\d{2}$/.test(selectedMonth)) {
      set.add(selectedMonth);
    }
    state.financeEntries.forEach((f) => {
      if (f.date && f.date.length >= 7) set.add(f.date.slice(0, 7));
    });
    budgets.forEach((b) => {
      if (b.budgetMonth && b.budgetMonth.length >= 7) set.add(b.budgetMonth.slice(0, 7));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [state.financeEntries, budgets, currentMonth, selectedMonth]);

  // Reset category filter if selected month changes and category is no longer listed
  const monthEntries = useMemo(() => {
    if (selectedMonth === 'all') return state.financeEntries;
    return state.financeEntries.filter((f) => f.date.startsWith(selectedMonth));
  }, [state.financeEntries, selectedMonth]);

  const isSingleMonth = selectedMonth !== 'all';
  const selectedMonthStart = isSingleMonth ? `${selectedMonth}-01` : '';

  const { totalIncome, totalExpenses, netSavings, savingsRate } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const f of monthEntries) {
      if (f.type === 'income') inc += f.amount;
      else exp += f.amount;
    }
    const net = Math.round((inc - exp) * 100) / 100;
    const rate = inc > 0 ? Math.round(((inc - exp) / inc) * 100) : null;
    return {
      totalIncome: Math.round(inc * 100) / 100,
      totalExpenses: Math.round(exp * 100) / 100,
      netSavings: net,
      savingsRate: rate,
    };
  }, [monthEntries]);

  // Month budgets from public.finance_budgets
  const monthBudgets = useMemo(() => {
    if (!isSingleMonth) return [];
    return budgets.filter((b) => b.budgetMonth === selectedMonthStart);
  }, [budgets, isSingleMonth, selectedMonthStart]);

  const explicitOverallBudget = useMemo(
    () => monthBudgets.find((b) => b.category === null) ?? null,
    [monthBudgets]
  );

  const categoryBudgets = useMemo(
    () =>
      monthBudgets
        .filter((b): b is FinanceBudget & { category: string } => b.category !== null)
        .sort((a, b) => a.category.localeCompare(b.category)),
    [monthBudgets]
  );

  // Preserve profiles.monthly_budget strictly as read-only legacy fallback
  const usingLegacyFallback = isSingleMonth && !explicitOverallBudget && state.monthlyBudget > 0;
  const effectiveOverallBudget = isSingleMonth
    ? explicitOverallBudget
      ? explicitOverallBudget.amount
      : state.monthlyBudget > 0
      ? state.monthlyBudget
      : 0
    : 0;

  const overallBudgetRemaining = Math.round((effectiveOverallBudget - totalExpenses) * 100) / 100;
  const overallAlert =
    isSingleMonth && effectiveOverallBudget > 0
      ? getBudgetAlert(totalExpenses, effectiveOverallBudget)
      : null;

  // Map normalized expense category -> total spent in selected period
  const expenseByNormCategory = useMemo(() => {
    const map = new Map<string, { label: string; amount: number }>();
    for (const f of monthEntries) {
      if (f.type !== 'expense') continue;
      const key = normalizeCategoryKey(f.category) || 'other';
      const existing = map.get(key);
      if (existing) {
        existing.amount = Math.round((existing.amount + f.amount) * 100) / 100;
      } else {
        map.set(key, { label: f.category.trim() || 'Other', amount: Math.round(f.amount * 100) / 100 });
      }
    }
    return map;
  }, [monthEntries]);

  const categoryBudgetByNormKey = useMemo(() => {
    const map = new Map<string, FinanceBudget>();
    for (const b of categoryBudgets) {
      map.set(normalizeCategoryKey(b.category), b);
    }
    return map;
  }, [categoryBudgets]);

  const categoryBudgetRows = useMemo(() => {
    return categoryBudgets.map((b) => {
      const key = normalizeCategoryKey(b.category);
      const spent = expenseByNormCategory.get(key)?.amount ?? 0;
      const remaining = Math.round((b.amount - spent) * 100) / 100;
      const alert = b.amount > 0 ? getBudgetAlert(spent, b.amount) : null;
      return {
        budget: b,
        spent,
        remaining,
        alert,
      };
    });
  }, [categoryBudgets, expenseByNormCategory]);

  // Triggered budget alerts (for alert banner)
  const activeAlerts = useMemo(() => {
    if (!isSingleMonth) return [];
    const list: Array<{ id: string; scope: string; spent: number; limit: number; alert: BudgetAlertInfo }> = [];
    if (overallAlert && overallAlert.level !== 'normal') {
      list.push({
        id: 'overall',
        scope: 'Overall monthly budget',
        spent: totalExpenses,
        limit: effectiveOverallBudget,
        alert: overallAlert,
      });
    }
    for (const row of categoryBudgetRows) {
      if (row.alert && row.alert.level !== 'normal') {
        list.push({
          id: row.budget.id,
          scope: `${row.budget.category} budget`,
          spent: row.spent,
          limit: row.budget.amount,
          alert: row.alert,
        });
      }
    }
    return list;
  }, [isSingleMonth, overallAlert, totalExpenses, effectiveOverallBudget, categoryBudgetRows]);

  // Category spending chart + breakdown table data
  const categoryData = useMemo(() => {
    return Array.from(expenseByNormCategory.entries())
      .map(([normKey, item]) => {
        const share = totalExpenses > 0 ? (item.amount / totalExpenses) * 100 : 0;
        const budgetRow = isSingleMonth ? categoryBudgetByNormKey.get(normKey) ?? null : null;
        const alert =
          budgetRow && budgetRow.amount > 0 ? getBudgetAlert(item.amount, budgetRow.amount) : null;
        return {
          normKey,
          name: item.label,
          value: item.amount,
          share,
          budgetAmount: budgetRow ? budgetRow.amount : null,
          alert,
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [expenseByNormCategory, totalExpenses, isSingleMonth, categoryBudgetByNormKey]);

  const flowData = useMemo(
    () => [
      { label: 'Income', amount: totalIncome, fill: PASTEL_STYLES.mint.barHex },
      { label: 'Expenses', amount: totalExpenses, fill: PASTEL_STYLES.pink.barHex },
    ],
    [totalIncome, totalExpenses]
  );

  // Weekly spending trend (real data only)
  const weeklyTrendData = useMemo(() => {
    if (isSingleMonth) {
      const totalDays = daysInYearMonth(selectedMonth);
      const buckets = [
        { label: 'W1 (1–7)', start: 1, end: 7, spent: 0 },
        { label: 'W2 (8–14)', start: 8, end: 14, spent: 0 },
        { label: 'W3 (15–21)', start: 15, end: 21, spent: 0 },
        { label: 'W4 (22–28)', start: 22, end: 28, spent: 0 },
        ...(totalDays > 28
          ? [{ label: `W5 (29–${totalDays})`, start: 29, end: totalDays, spent: 0 }]
          : []),
      ];
      for (const f of monthEntries) {
        if (f.type !== 'expense') continue;
        const day = Number(f.date.slice(8, 10));
        if (!Number.isFinite(day)) continue;
        const target = buckets.find((b) => day >= b.start && day <= b.end);
        if (target) target.spent = Math.round((target.spent + f.amount) * 100) / 100;
      }
      return {
        subtitle: `Expenses grouped by week in ${formatMonthLabel(selectedMonth)}`,
        hasAnyExpense: buckets.some((b) => b.spent > 0),
        data: buckets.map(({ label, spent }) => ({ label, spent })),
      };
    }

    // All months: group expenses into real ISO week start buckets (up to last 8 active weeks)
    const weekMap = new Map<string, number>();
    for (const f of state.financeEntries) {
      if (f.type !== 'expense' || !isValidISODate(f.date)) continue;
      const [y, m, d] = f.date.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const offset = (dt.getDay() + 6) % 7; // Monday start
      dt.setDate(dt.getDate() - offset);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      weekMap.set(key, Math.round(((weekMap.get(key) ?? 0) + f.amount) * 100) / 100);
    }
    const entries = Array.from(weekMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-8)
      .map(([iso, spent]) => ({
        label: formatReadableDate(iso, false),
        spent,
      }));
    return {
      subtitle: 'Recent recorded weeks (week starting date)',
      hasAnyExpense: entries.some((e) => e.spent > 0),
      data: entries,
    };
  }, [isSingleMonth, selectedMonth, monthEntries, state.financeEntries]);

  // Multi-month cash-flow trend (real transactions only, up to last 12 recorded months)
  const monthlyTrendData = useMemo(() => {
    const map = new Map<string, { income: number; expenses: number }>();
    for (const f of state.financeEntries) {
      if (!f.date || f.date.length < 7) continue;
      const ym = f.date.slice(0, 7);
      const bucket = map.get(ym) ?? { income: 0, expenses: 0 };
      if (f.type === 'income') bucket.income = Math.round((bucket.income + f.amount) * 100) / 100;
      else bucket.expenses = Math.round((bucket.expenses + f.amount) * 100) / 100;
      map.set(ym, bucket);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-12)
      .map(([ym, vals]) => ({
        ym,
        month: formatMonthShort(ym),
        income: vals.income,
        expenses: vals.expenses,
      }));
  }, [state.financeEntries]);

  const historyCategories = useMemo(() => {
    const set = new Set<string>();
    monthEntries.forEach((f) => set.add(f.category));
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [monthEntries]);

  useEffect(() => {
    if (categoryFilter !== 'All' && !historyCategories.includes(categoryFilter)) {
      setCategoryFilter('All');
    }
  }, [categoryFilter, historyCategories]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = monthEntries.filter((f) => {
      if (typeFilter !== 'all' && f.type !== typeFilter) return false;
      if (categoryFilter !== 'All' && f.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        (f.notes ? f.notes.toLowerCase().includes(q) : false)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'date-asc') return a.date.localeCompare(b.date) || a.title.localeCompare(b.title);
      if (sortBy === 'amount-desc') return b.amount - a.amount || b.date.localeCompare(a.date);
      if (sortBy === 'amount-asc') return a.amount - b.amount || b.date.localeCompare(a.date);
      return b.date.localeCompare(a.date) || a.title.localeCompare(b.title);
    });
  }, [monthEntries, typeFilter, categoryFilter, search, sortBy]);

  const allCategorySuggestions = useMemo(() => {
    const extras: string[] = [];
    state.financeEntries.forEach((f) => {
      if (f.type === 'expense' && f.category.trim()) extras.push(f.category.trim());
    });
    budgets.forEach((b) => {
      if (b.category && b.category.trim()) extras.push(b.category.trim());
    });
    return buildCategoryOptions(EXPENSE_CATEGORIES, extras);
  }, [state.financeEntries, budgets]);

  const transactionCategorySuggestions = useMemo(() => {
    const base = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const extras: string[] = [];
    state.financeEntries.forEach((f) => {
      if (f.type === type && f.category.trim()) extras.push(f.category.trim());
    });
    if (type === 'expense') {
      budgets.forEach((b) => {
        if (b.category && b.category.trim()) extras.push(b.category.trim());
      });
    }
    return buildCategoryOptions(base, extras);
  }, [type, state.financeEntries, budgets]);

  // Month navigation handlers
  const handlePrevMonth = () => {
    const base = isSingleMonth ? selectedMonth : currentMonth;
    setSelectedMonth(shiftYearMonth(base, -1));
  };

  const handleNextMonth = () => {
    const base = isSingleMonth ? selectedMonth : currentMonth;
    setSelectedMonth(shiftYearMonth(base, 1));
  };

  // Transaction modal handlers
  const openAddModal = (defaultType: 'income' | 'expense' = 'expense') => {
    setEditingEntry(null);
    setTitle('');
    setAmount('');
    setType(defaultType);
    setCategory(defaultType === 'income' ? 'Salary' : 'Food');
    setDate(isSingleMonth && selectedMonth !== currentMonth ? `${selectedMonth}-01` : todayISO);
    setNotes('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (entry: FinanceEntry) => {
    setEditingEntry(entry);
    setTitle(entry.title);
    setAmount(String(entry.amount));
    setType(entry.type);
    setCategory(entry.category);
    setDate(entry.date);
    setNotes(entry.notes ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const numeric = Number(amount);
    const cleanCategory = resolveCanonicalCategory(
      category,
      type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES,
      type === 'income' ? 'Income' : 'Other'
    );
    const cleanNotes = notes.trim();

    if (!cleanTitle) {
      setFormError('Please enter a title for this transaction.');
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setFormError('Amount must be greater than ₹0.');
      return;
    }
    if (!isValidISODate(date)) {
      setFormError('Please choose a valid date.');
      return;
    }
    if (cleanNotes.length > 1000) {
      setFormError('Notes must be 1,000 characters or fewer.');
      return;
    }

    if (editingEntry) {
      updateFinanceEntry(editingEntry.id, {
        title: cleanTitle,
        amount: numeric,
        type,
        category: cleanCategory,
        date,
        notes: cleanNotes || undefined,
      });
    } else {
      addFinanceEntry(cleanTitle, numeric, type, cleanCategory, date, cleanNotes || undefined);
    }
    setModalOpen(false);
  };

  // Budget modal handlers
  const openAddBudgetModal = (scope: 'overall' | 'category', presetCategory = 'Food') => {
    const targetMonth = isSingleMonth ? selectedMonth : currentMonth;
    setEditingBudgetRow(null);
    setBudgetScope(scope);
    setBudgetMonthInput(targetMonth);
    setBudgetCategoryInput(presetCategory);
    setBudgetAmountInput(
      scope === 'overall' && usingLegacyFallback ? String(state.monthlyBudget) : ''
    );
    setBudgetFormError('');
    setBudgetModalOpen(true);
  };

  const openEditBudgetModal = (row: FinanceBudget) => {
    setEditingBudgetRow(row);
    setBudgetScope(row.category === null ? 'overall' : 'category');
    setBudgetMonthInput(row.budgetMonth.slice(0, 7));
    setBudgetCategoryInput(row.category ?? 'Food');
    setBudgetAmountInput(String(row.amount));
    setBudgetFormError('');
    setBudgetModalOpen(true);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) {
      setBudgetFormError('Please sign in to save monthly and category budgets to the cloud.');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(budgetMonthInput)) {
      setBudgetFormError('Please choose a valid month.');
      return;
    }
    const numeric = Number(budgetAmountInput);
    if (!Number.isFinite(numeric) || numeric < 0) {
      setBudgetFormError('Budget amount must be ₹0 or greater.');
      return;
    }
    const cleanCategory =
      budgetScope === 'category'
        ? resolveCanonicalCategory(budgetCategoryInput, EXPENSE_CATEGORIES, '')
        : null;
    if (budgetScope === 'category' && !cleanCategory) {
      setBudgetFormError('Please enter or select a category for this budget.');
      return;
    }

    const normalizedMonth = `${budgetMonthInput}-01`;
    const targetNormKey = normalizeCategoryKey(cleanCategory);
    const duplicate = budgets.find(
      (b) =>
        b.id !== editingBudgetRow?.id &&
        b.budgetMonth === normalizedMonth &&
        normalizeCategoryKey(b.category) === targetNormKey
    );
    if (duplicate) {
      setBudgetFormError(
        cleanCategory
          ? `A budget for "${cleanCategory}" already exists for ${formatMonthLabel(
              budgetMonthInput
            )}. Edit the existing budget instead.`
          : `An overall monthly budget already exists for ${formatMonthLabel(
              budgetMonthInput
            )}. Edit the existing budget instead.`
      );
      return;
    }

    const expectedUserId = user.id;
    const payload: FinanceBudget = {
      id: editingBudgetRow ? editingBudgetRow.id : generateId('fb'),
      budgetMonth: normalizedMonth,
      category: cleanCategory,
      amount: Math.round(numeric * 100) / 100,
    };

    setBudgetsSaving(true);
    setBudgetFormError('');
    setBudgetsError(null);
    try {
      const saved = await upsertUserFinanceBudget(expectedUserId, payload);
      if (activeUserIdRef.current !== expectedUserId) return;
      setBudgets((prev) => {
        const without = prev.filter((b) => b.id !== saved.id);
        return [...without, saved].sort(
          (a, b) =>
            b.budgetMonth.localeCompare(a.budgetMonth) ||
            (a.category ?? '').localeCompare(b.category ?? '')
        );
      });
      setBudgetModalOpen(false);
    } catch (err) {
      if (activeUserIdRef.current !== expectedUserId) return;
      setBudgetFormError(err instanceof Error ? err.message : 'Unable to save budget.');
    } finally {
      if (activeUserIdRef.current === expectedUserId) {
        setBudgetsSaving(false);
      }
    }
  };

  const handleDeleteBudget = async (budgetId: string) => {
    if (!user?.id) return;
    const expectedUserId = user.id;
    setBudgetsSaving(true);
    setBudgetsError(null);
    try {
      await deleteUserFinanceBudget(expectedUserId, budgetId);
      if (activeUserIdRef.current !== expectedUserId) return;
      setBudgets((prev) => prev.filter((b) => b.id !== budgetId));
      setConfirmDeleteBudgetId(null);
    } catch (err) {
      if (activeUserIdRef.current !== expectedUserId) return;
      setBudgetsError(err instanceof Error ? err.message : 'Unable to delete budget.');
    } finally {
      if (activeUserIdRef.current === expectedUserId) {
        setBudgetsSaving(false);
      }
    }
  };

  const saveLegacyBudget = () => {
    const val = Number(legacyBudgetInput);
    if (Number.isFinite(val) && val >= 0) {
      setMonthlyBudget(val);
    } else {
      setLegacyBudgetInput(String(state.monthlyBudget));
    }
    setEditingLegacyBudget(false);
  };

  const tooltipStyle = {
    borderRadius: 12,
    border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
    backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
    color: isDark ? '#F2F0F7' : '#1E1B2E',
    fontSize: 12,
  };

  const axisTick = { fill: isDark ? '#8E89A3' : '#7B758A', fontSize: 11 };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 view-enter">
      {/* Header & Month Navigation */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            Finance Tracker
          </h1>
          <p className="mt-0.5 text-[14px] text-[#7B758A] dark:text-[#8E89A3]">
            {formatMonthLabel(selectedMonth)} · Indian Rupees (₹) · Income, expenses, and monthly budgets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-[#E6E2D8] bg-white p-0.5 dark:border-[#2C2F40] dark:bg-[#1C1E2A]">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5B556B] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Select month"
              className="bg-transparent px-2 py-1 text-[13px] font-medium text-[#1E1B2E] outline-none dark:text-[#F2F0F7]"
            >
              {availableMonths.map((ym) => (
                <option key={ym} value={ym} className="bg-white dark:bg-[#1C1E2A]">
                  {formatMonthLabel(ym)}
                </option>
              ))}
              <option value="all" className="bg-white dark:bg-[#1C1E2A]">
                All months
              </option>
            </select>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5B556B] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <input
            type="month"
            value={isSingleMonth ? selectedMonth : ''}
            onChange={(e) => {
              if (e.target.value) setSelectedMonth(e.target.value);
            }}
            aria-label="Jump to any month"
            title="Jump to any month"
            className="rounded-xl border border-[#E6E2D8] bg-white px-2.5 py-2 text-[12px] font-medium text-[#5B556B] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8]"
          />

          {selectedMonth !== currentMonth && (
            <button
              type="button"
              onClick={() => setSelectedMonth(currentMonth)}
              className="rounded-xl border border-[#E6E2D8] bg-white px-3 py-2 text-[12px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736] whitespace-nowrap"
            >
              This month
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={refreshing || budgetsLoading}
              aria-label="Refresh finance data"
              title="Refresh transactions and budgets"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E2D8] bg-white text-[#5B556B] hover:bg-[#F2F0EA] disabled:opacity-50 dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing || budgetsLoading ? 'animate-spin' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={() => openAddModal('expense')}
            className="flex items-center gap-1.5 rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add transaction
          </button>
        </div>
      </div>

      {/* Soft error notices (transactions / budgets) */}
      {(cloudStatus === 'error' && cloudError) && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-3 text-[13px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]">
          <span>Transaction sync error: {cloudError}</span>
        </div>
      )}

      {budgetsError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F2D0DE] bg-[#FAE8EF] px-4 py-3 text-[13px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]">
          <span>{budgetsError}</span>
          {user && (
            <button
              type="button"
              onClick={() => void loadBudgets(user.id)}
              className="rounded-lg border border-[#D99BB3] bg-white px-2.5 py-1 text-[12px] font-medium text-[#A13E65] hover:bg-[#FDF2F6] dark:border-[#6A3E56] dark:bg-[#261821] dark:text-[#F4B8CE]"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* 6 KPI Dashboard Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
              Total income
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E3F4EC] text-[#236E52] dark:bg-[#1C332B] dark:text-[#9BE0C4]">
              <ArrowUpRight className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-mono text-[24px] font-semibold tabular-nums text-[#236E52] dark:text-[#9BE0C4]">
            {formatINR(totalIncome)}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
              Total expenses
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FAE8EF] text-[#A13E65] dark:bg-[#382330] dark:text-[#F4B8CE]">
              <ArrowDownRight className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 font-mono text-[24px] font-semibold tabular-nums text-[#A13E65] dark:text-[#F4B8CE]">
            {formatINR(totalExpenses)}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
              Net savings
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p
            className={`mt-2 font-mono text-[24px] font-semibold tabular-nums ${
              netSavings >= 0
                ? 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                : 'text-[#A13E65] dark:text-[#F4B8CE]'
            }`}
          >
            {formatINR(netSavings)}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
              Savings rate
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E6F1FA] text-[#28638F] dark:bg-[#1E2E3D] dark:text-[#9FD0F2]">
              <Percent className="h-4 w-4" />
            </div>
          </div>
          <p
            className={`mt-2 font-mono text-[24px] font-semibold tabular-nums ${
              savingsRate !== null && savingsRate < 0
                ? 'text-[#A13E65] dark:text-[#F4B8CE]'
                : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
            }`}
          >
            {savingsRate === null ? '—' : `${savingsRate}%`}
          </p>
          <p className="mt-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
            {savingsRate === null
              ? 'Add income to compute rate'
              : savingsRate >= 20
              ? 'Healthy monthly cushion'
              : savingsRate >= 0
              ? 'Positive net cash flow'
              : 'Expenses exceed income'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
              Monthly budget
            </span>
            {isSingleMonth && user && (
              <button
                type="button"
                onClick={() =>
                  explicitOverallBudget
                    ? openEditBudgetModal(explicitOverallBudget)
                    : openAddBudgetModal('overall')
                }
                aria-label="Set or edit overall monthly budget"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
            {isSingleMonth && !user && !editingLegacyBudget && (
              <button
                type="button"
                onClick={() => {
                  setLegacyBudgetInput(String(state.monthlyBudget));
                  setEditingLegacyBudget(true);
                }}
                aria-label="Edit local default budget"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {!isSingleMonth ? (
            <>
              <p className="mt-2 text-[17px] font-semibold text-[#7B758A] dark:text-[#8E89A3]">
                Select a month
              </p>
              <p className="mt-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                Budgets are tracked per calendar month
              </p>
            </>
          ) : !user && editingLegacyBudget ? (
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="number"
                min="0"
                step="500"
                value={legacyBudgetInput}
                onChange={(e) => setLegacyBudgetInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveLegacyBudget();
                }}
                className="w-full rounded-lg border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-[13px] tabular-nums text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
              <button
                type="button"
                onClick={saveLegacyBudget}
                className="rounded-lg bg-[#735BC4] px-2.5 py-1.5 text-[12px] font-medium text-white shrink-0"
              >
                Save
              </button>
            </div>
          ) : (
            <>
              <p className="mt-2 font-mono text-[24px] font-semibold tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                {effectiveOverallBudget > 0 ? formatINR(effectiveOverallBudget) : 'Not set'}
              </p>
              <p className="mt-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                {explicitOverallBudget
                  ? `${formatMonthLabel(selectedMonth)} target`
                  : usingLegacyFallback
                  ? 'Legacy default from profile'
                  : 'Set an overall limit below'}
              </p>
            </>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
              Remaining budget
            </span>
            {overallAlert ? (
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${overallAlert.badgeClass}`}
              >
                {overallAlert.label}
              </span>
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FCF3DC] text-[#8F6519] dark:bg-[#352B17] dark:text-[#F1CF83]">
                <PiggyBank className="h-4 w-4" />
              </div>
            )}
          </div>

          {!isSingleMonth || effectiveOverallBudget <= 0 ? (
            <>
              <p className="mt-2 font-mono text-[24px] font-semibold tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                —
              </p>
              <p className="mt-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                {!isSingleMonth ? 'Pick a single month' : 'No monthly budget configured'}
              </p>
            </>
          ) : (
            <>
              <p
                className={`mt-2 font-mono text-[24px] font-semibold tabular-nums ${
                  overallBudgetRemaining < 0
                    ? 'text-[#A13E65] dark:text-[#F4B8CE]'
                    : 'text-[#1E1B2E] dark:text-[#F2F0F7]'
                }`}
              >
                {formatINR(overallBudgetRemaining)}
              </p>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#242736]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.max(0, overallAlert?.pct ?? 0))}%`,
                    backgroundColor: overallAlert?.barColor ?? PASTEL_STYLES.mint.barHex,
                  }}
                />
              </div>
              <p className={`mt-1 font-mono text-[11px] tabular-nums ${overallAlert?.textClass ?? 'text-[#7B758A] dark:text-[#8E89A3]'}`}>
                {overallBudgetRemaining < 0
                  ? `Over by ${formatINR(Math.abs(overallBudgetRemaining))} · ${overallAlert?.displayPct} used`
                  : `${overallAlert?.displayPct} used of ${formatINR(effectiveOverallBudget)}`}
              </p>
            </>
          )}
        </Card>
      </div>

      {/* Budget Alert Banner */}
      {activeAlerts.length > 0 && (
        <div className="rounded-2xl border border-[#F0DFB6] bg-[#FCF3DC]/70 p-4 dark:border-[#4D3D1F] dark:bg-[#352B17]/50">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#8F6519] dark:text-[#F1CF83]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-[13px] font-semibold text-[#5C4110] dark:text-[#F7DFA4]">
                Budget alert{activeAlerts.length > 1 ? 's' : ''} for {formatMonthLabel(selectedMonth)}
              </p>
              <div className="flex flex-wrap gap-2">
                {activeAlerts.map((item) => (
                  <span
                    key={item.id}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[12px] font-medium ${item.alert.badgeClass}`}
                  >
                    <span>{item.scope}:</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(item.spent)} / {formatINR(item.limit)} ({item.alert.displayPct})
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Monthly & Category Budgets Section */}
      <Card>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[16px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
              Monthly & category budgets
            </h2>
            <p className="mt-0.5 text-[13px] text-[#7B758A] dark:text-[#8E89A3]">
              {isSingleMonth
                ? `Scoped to ${formatMonthLabel(selectedMonth)} · Alerts at 80% warning and 100% exceeded`
                : 'Select a specific month above to manage budgets and track alerts'}
            </p>
          </div>

          {isSingleMonth && user && (
            <div className="flex flex-wrap items-center gap-2">
              {(budgetsLoading || budgetsSaving) && (
                <span className="text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                  {budgetsSaving ? 'Saving…' : 'Loading…'}
                </span>
              )}
              <button
                type="button"
                onClick={() => openAddBudgetModal('category')}
                className="flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-1.5 text-[12px] font-medium text-[#1E1B2E] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:hover:bg-[#242736] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Add category budget
              </button>
              {!explicitOverallBudget && (
                <button
                  type="button"
                  onClick={() => openAddBudgetModal('overall')}
                  className="flex items-center gap-1.5 rounded-xl bg-[#735BC4] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#6149B0] whitespace-nowrap"
                >
                  <Target className="h-3.5 w-3.5" />
                  Set overall budget
                </button>
              )}
            </div>
          )}
        </div>

        {!isSingleMonth ? (
          <div className="rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-4 py-6 text-center dark:border-[#2C2F40] dark:bg-[#13141B]/60">
            <p className="text-[13px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Select a month to view or edit monthly and category budgets.
            </p>
            <button
              type="button"
              onClick={() => setSelectedMonth(currentMonth)}
              className="mt-3 rounded-xl bg-[#735BC4] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#6149B0]"
            >
              Jump to {formatMonthLabel(currentMonth)}
            </button>
          </div>
        ) : !user ? (
          <div className="rounded-xl border border-dashed border-[#E6E2D8] bg-[#FAF9F6] px-4 py-5 text-[13px] text-[#5B556B] dark:border-[#2C2F40] dark:bg-[#13141B]/60 dark:text-[#B8B3C8]">
            Sign in to save per-month overall and category budgets in Supabase. Currently showing your
            default local budget ({formatINR(state.monthlyBudget)}).
          </div>
        ) : (
          <div className="space-y-4">
            {/* Overall monthly budget row */}
            <div className="rounded-xl border border-[#ECE8DF] bg-[#FAF9F6] p-4 dark:border-[#2C2F40] dark:bg-[#13141B]/70">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                      Overall monthly budget
                    </span>
                    {usingLegacyFallback && (
                      <span className="rounded-full border border-[#E6E2D8] bg-white px-2 py-0.5 text-[10px] font-medium text-[#7B758A] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#8E89A3]">
                        Legacy default
                      </span>
                    )}
                    {overallAlert && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${overallAlert.badgeClass}`}
                      >
                        {overallAlert.label}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-[12px] tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                    {effectiveOverallBudget > 0
                      ? `Spent ${formatINR(totalExpenses)} of ${formatINR(effectiveOverallBudget)} · ${
                          overallBudgetRemaining >= 0
                            ? `${formatINR(overallBudgetRemaining)} left`
                            : `Exceeded by ${formatINR(Math.abs(overallBudgetRemaining))}`
                        } (${overallAlert?.displayPct ?? '0%'})`
                      : `No overall budget set for ${formatMonthLabel(selectedMonth)}.`}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {explicitOverallBudget ? (
                    confirmDeleteBudgetId === explicitOverallBudget.id ? (
                      <>
                        <button
                          type="button"
                          disabled={budgetsSaving}
                          onClick={() => void handleDeleteBudget(explicitOverallBudget.id)}
                          className="rounded-lg bg-[#A13E65] px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBudgetId(null)}
                          className="rounded-lg px-2 py-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]"
                        >
                          No
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditBudgetModal(explicitOverallBudget)}
                          aria-label="Edit overall monthly budget"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#EAE7DF] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBudgetId(explicitOverallBudget.id)}
                          aria-label="Delete overall monthly budget"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => openAddBudgetModal('overall')}
                      className="rounded-lg border border-[#E6E2D8] bg-white px-2.5 py-1 text-[12px] font-medium text-[#5A42A8] hover:bg-[#EFEBF9] dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#CFC3FA] dark:hover:bg-[#2A2542]"
                    >
                      {usingLegacyFallback ? 'Set month budget' : 'Set limit'}
                    </button>
                  )}
                </div>
              </div>

              {effectiveOverallBudget > 0 && (
                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EAE7DF] dark:bg-[#242736]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(0, overallAlert?.pct ?? 0))}%`,
                      backgroundColor: overallAlert?.barColor ?? PASTEL_STYLES.mint.barHex,
                    }}
                  />
                </div>
              )}
              {usingLegacyFallback && (
                <p className="mt-2 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                  Using your profile&apos;s default budget read-only until you set a budget specifically
                  for {formatMonthLabel(selectedMonth)}. Your profile default is never overwritten.
                </p>
              )}
            </div>

            {/* Category budgets grid */}
            {categoryBudgetRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#E6E2D8] px-4 py-5 text-center text-[13px] text-[#7B758A] dark:border-[#2C2F40] dark:text-[#8E89A3]">
                No category budgets for {formatMonthLabel(selectedMonth)} yet. Add one (e.g., Food,
                Housing, Transport) to track category-level alerts.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {categoryBudgetRows.map(({ budget, spent, remaining, alert }) => (
                  <div
                    key={budget.id}
                    className="rounded-xl border border-[#ECE8DF] bg-white p-3.5 dark:border-[#2C2F40] dark:bg-[#1C1E2A]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                            {budget.category}
                          </span>
                          {alert && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${alert.badgeClass}`}
                            >
                              {alert.label}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                          {formatINR(spent)} / {formatINR(budget.amount)} ·{' '}
                          {alert ? `${alert.displayPct} used` : 'Limit ₹0'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {confirmDeleteBudgetId === budget.id ? (
                          <>
                            <button
                              type="button"
                              disabled={budgetsSaving}
                              onClick={() => void handleDeleteBudget(budget.id)}
                              className="rounded-lg bg-[#A13E65] px-2 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBudgetId(null)}
                              className="rounded-lg px-1.5 py-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]"
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditBudgetModal(budget)}
                              aria-label={`Edit ${budget.category} budget`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBudgetId(budget.id)}
                              aria-label={`Delete ${budget.category} budget`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#242736]">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.max(0, alert?.pct ?? (spent > 0 ? 100 : 0)))}%`,
                          backgroundColor: alert?.barColor ?? '#C95F86',
                        }}
                      />
                    </div>
                    <p
                      className={`mt-1.5 font-mono text-[11px] tabular-nums ${
                        remaining < 0
                          ? 'font-medium text-[#A13E65] dark:text-[#F4B8CE]'
                          : 'text-[#7B758A] dark:text-[#8E89A3]'
                      }`}
                    >
                      {remaining < 0
                        ? `Exceeded by ${formatINR(Math.abs(remaining))}`
                        : `${formatINR(remaining)} remaining`}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Row 1 Charts: Category Spending + Income vs Expenses */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Spending by category"
            subtitle={formatMonthLabel(selectedMonth)}
          />
          {categoryData.length === 0 ? (
            <EmptyState
              title="No expenses recorded"
              description="Add an expense transaction to visualize your spending breakdown by category."
              actionLabel="Add expense"
              onAction={() => openAddModal('expense')}
            />
          ) : (
            <div className="space-y-4">
              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={isDark ? '#2C2F40' : '#ECE8DF'}
                    />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={axisTick} />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={axisTick}
                      width={56}
                      tickFormatter={(v) => formatINRCompact(Number(v))}
                    />
                    <Tooltip
                      cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(115,91,196,0.06)' }}
                      contentStyle={tooltipStyle}
                      formatter={(val) => [formatINR(Number(val)), 'Spent']}
                    />
                    <Bar dataKey="value" radius={[8, 8, 2, 2]} maxBarSize={44}>
                      {categoryData.map((entry, idx) => (
                        <Cell key={entry.normKey} fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Real category breakdown table */}
              <div className="overflow-x-auto border-t border-[#ECE8DF] pt-3 dark:border-[#2C2F40]">
                <table className="w-full min-w-[380px] text-left text-[12px]">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-wider text-[#7B758A] dark:text-[#8E89A3]">
                      <th className="pb-2 pr-3 font-medium">Category</th>
                      <th className="pb-2 pr-3 text-right font-medium">Spent</th>
                      <th className="pb-2 pr-3 text-right font-medium">Share</th>
                      {isSingleMonth && <th className="pb-2 text-right font-medium">Budget</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE8DF]/70 dark:divide-[#2C2F40]/70">
                    {categoryData.map((row, idx) => (
                      <tr key={row.normKey}>
                        <td className="py-2 pr-3 font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                            />
                            {row.name}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#1E1B2E] dark:text-[#F2F0F7]">
                          {formatINR(row.value)}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#7B758A] dark:text-[#8E89A3]">
                          {row.share.toFixed(1)}%
                        </td>
                        {isSingleMonth && (
                          <td className="py-2 text-right font-mono tabular-nums">
                            {row.budgetAmount !== null ? (
                              <span className={row.alert?.textClass ?? 'text-[#7B758A] dark:text-[#8E89A3]'}>
                                {formatINR(row.budgetAmount)}
                                {row.alert ? ` (${row.alert.displayPct})` : ''}
                              </span>
                            ) : (
                              <span className="text-[#9E98AD] dark:text-[#68637B]">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader
            title="Income vs expenses"
            subtitle={`Cash flow snapshot · ${formatMonthLabel(selectedMonth)}`}
          />
          {totalIncome === 0 && totalExpenses === 0 ? (
            <EmptyState
              title="No cash flow yet"
              description="Record income or expenses to compare totals for this period."
              actionLabel="Add transaction"
              onAction={() => openAddModal('income')}
            />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={flowData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2C2F40' : '#ECE8DF'}
                  />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    width={56}
                    tickFormatter={(v) => formatINRCompact(Number(v))}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(115,91,196,0.06)' }}
                    contentStyle={tooltipStyle}
                    formatter={(val) => [formatINR(Number(val)), 'Amount']}
                  />
                  <Bar dataKey="amount" radius={[8, 8, 2, 2]} maxBarSize={68}>
                    {flowData.map((entry) => (
                      <Cell key={entry.label} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Row 2 Charts: Weekly Spending Trend + Multi-Month Cash Flow Trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader title="Weekly spending trend" subtitle={weeklyTrendData.subtitle} />
          {!weeklyTrendData.hasAnyExpense ? (
            <EmptyState
              title="No weekly spending data"
              description="Add expenses in this period to see your week-by-week spending pace."
            />
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyTrendData.data} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2C2F40' : '#ECE8DF'}
                  />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={axisTick} />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    width={56}
                    tickFormatter={(v) => formatINRCompact(Number(v))}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(115,91,196,0.06)' }}
                    contentStyle={tooltipStyle}
                    formatter={(val) => [formatINR(Number(val)), 'Expenses']}
                  />
                  <Bar
                    dataKey="spent"
                    name="Expenses"
                    fill={PASTEL_STYLES.sky.barHex}
                    radius={[8, 8, 2, 2]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader
            title="Monthly trend"
            subtitle="Recorded income vs expenses across months (up to last 12 months)"
          />
          {monthlyTrendData.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E6E2D8] px-6 py-10 text-center dark:border-[#2C2F40]">
              <TrendingUp className="h-6 w-6 text-[#9E98AD] dark:text-[#68637B]" />
              <p className="mt-2 text-[13px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                No monthly trend yet
              </p>
              <p className="mt-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                Trends will populate automatically as you record transactions.
              </p>
            </div>
          ) : (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyTrendData} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? '#2C2F40' : '#ECE8DF'}
                  />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={axisTick} />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    width={56}
                    tickFormatter={(v) => formatINRCompact(Number(v))}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(115,91,196,0.06)' }}
                    contentStyle={tooltipStyle}
                    formatter={(val, name) => [
                      formatINR(Number(val)),
                      name === 'income' ? 'Income' : 'Expenses',
                    ]}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: 12, paddingTop: 4 }}
                    formatter={(value) => (value === 'income' ? 'Income' : 'Expenses')}
                  />
                  <Bar
                    dataKey="income"
                    name="income"
                    fill={PASTEL_STYLES.mint.barHex}
                    radius={[6, 6, 2, 2]}
                    maxBarSize={26}
                  />
                  <Bar
                    dataKey="expenses"
                    name="expenses"
                    fill={PASTEL_STYLES.pink.barHex}
                    radius={[6, 6, 2, 2]}
                    maxBarSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* Transaction History */}
      <Card>
        <div className="mb-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
                Transaction history
              </h2>
              <p className="mt-0.5 text-[13px] text-[#7B758A] dark:text-[#8E89A3]">
                {filteredTransactions.length} transaction{filteredTransactions.length === 1 ? '' : 's'} shown
                {state.financeEntries.length !== filteredTransactions.length &&
                  ` · ${state.financeEntries.length} total`}
              </p>
            </div>

            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setExportMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                className="flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-1.5 text-[12px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7] dark:hover:bg-[#242736] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-[#5A42A8] dark:text-[#CFC3FA]" />
                Export CSV
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#7B758A] dark:text-[#8E89A3] transition-transform duration-150 ${
                    exportMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {exportMenuOpen && (() => {
                const hasExtraFilters =
                  typeFilter !== 'all' || categoryFilter !== 'All' || Boolean(search.trim());
                const filteredActive = selectedMonth !== 'all' || hasExtraFilters;
                const handleExport = (scope: 'filtered' | 'all') => {
                  setExportMenuOpen(false);
                  const sourceRows =
                    scope === 'all'
                      ? [...state.financeEntries].sort((a, b) => {
                          if (sortBy === 'date-asc') {
                            return a.date.localeCompare(b.date) || a.title.localeCompare(b.title);
                          }
                          if (sortBy === 'amount-desc') {
                            return b.amount - a.amount || b.date.localeCompare(a.date);
                          }
                          if (sortBy === 'amount-asc') {
                            return a.amount - b.amount || b.date.localeCompare(a.date);
                          }
                          return b.date.localeCompare(a.date) || a.title.localeCompare(b.title);
                        })
                      : filteredTransactions;

                  if (sourceRows.length === 0) {
                    setExportFeedback({
                      kind: 'empty',
                      message:
                        scope === 'filtered' && state.financeEntries.length > 0
                          ? 'No transactions match the current month or filters to export. Choose "Export all transactions" instead.'
                          : 'No transactions available to export yet. Add a transaction first.',
                    });
                    return;
                  }

                  try {
                    const csv = buildFinanceCsv(sourceRows);
                    const filename = buildFinanceExportFilename(
                      scope,
                      selectedMonth,
                      hasExtraFilters
                    );
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = filename;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                    setExportFeedback({
                      kind: 'success',
                      message: `Exported ${sourceRows.length} transaction${
                        sourceRows.length === 1 ? '' : 's'
                      } to ${filename}.`,
                    });
                  } catch (err) {
                    setExportFeedback({
                      kind: 'error',
                      message:
                        err instanceof Error
                          ? `Could not export CSV: ${err.message}`
                          : 'Could not export CSV file. Please try again.',
                    });
                  }
                };

                return (
                  <div
                    role="menu"
                    aria-label="CSV export options"
                    className="absolute left-0 z-30 mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-[#E6E2D8] bg-white p-1.5 shadow-lg sm:left-auto sm:right-0 dark:border-[#2C2F40] dark:bg-[#1C1E2A]"
                  >
                    {filteredActive && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleExport('filtered')}
                        className="flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#242736]"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                            Export filtered results
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                            {selectedMonth === 'all' ? 'All months' : formatMonthLabel(selectedMonth)}
                            {hasExtraFilters ? ' · current filters' : ''}
                          </p>
                        </div>
                        <span className="font-mono text-[12px] font-semibold tabular-nums text-[#5A42A8] dark:text-[#CFC3FA] shrink-0">
                          {filteredTransactions.length}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleExport('all')}
                      className={`flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[#FAF9F6] dark:hover:bg-[#242736] ${
                        filteredActive ? 'mt-0.5 border-t border-[#ECE8DF] pt-2.5 dark:border-[#2C2F40]' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                          Export all transactions
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#7B758A] dark:text-[#8E89A3]">
                          All months · UTF-8 CSV (INR)
                        </p>
                      </div>
                      <span className="font-mono text-[12px] font-semibold tabular-nums text-[#236E52] dark:text-[#9BE0C4] shrink-0">
                        {state.financeEntries.length}
                      </span>
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7B758A] dark:text-[#8E89A3]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, category, notes..."
                aria-label="Search transactions"
                className="w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] py-1.5 pl-8 pr-3 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] sm:w-56 dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'income' | 'expense')}
              aria-label="Filter by type"
              className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1.5 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            >
              <option value="all">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expenses</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1.5 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            >
              {historyCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Sort transactions"
              className="rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-2.5 py-1.5 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            >
              <option value="date-desc">Newest first</option>
              <option value="date-asc">Oldest first</option>
              <option value="amount-desc">Highest amount</option>
              <option value="amount-asc">Lowest amount</option>
            </select>
          </div>

          {exportFeedback && (
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-[12px] font-medium ${
                exportFeedback.kind === 'success'
                  ? 'border-[#C6E8D9] bg-[#E3F4EC] text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]'
                  : exportFeedback.kind === 'empty'
                  ? 'border-[#F0DFB6] bg-[#FCF3DC] text-[#8F6519] dark:border-[#4D3D1F] dark:bg-[#352B17] dark:text-[#F1CF83]'
                  : 'border-[#F2D0DE] bg-[#FAE8EF] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]'
              }`}
            >
              <span className="min-w-0 break-words">{exportFeedback.message}</span>
              <button
                type="button"
                onClick={() => setExportFeedback(null)}
                aria-label="Dismiss export message"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {filteredTransactions.length === 0 ? (
          <EmptyState
            title="No transactions found"
            description="Record income or expenses to keep your finances clear and organized."
            actionLabel="Add transaction"
            onAction={() => openAddModal('expense')}
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[600px] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#ECE8DF] text-[11px] font-medium uppercase tracking-wider text-[#7B758A] dark:border-[#2C2F40] dark:text-[#8E89A3]">
                    <th className="pb-2.5 pr-4">Date</th>
                    <th className="pb-2.5 pr-4">Description</th>
                    <th className="pb-2.5 pr-4">Category</th>
                    <th className="pb-2.5 pr-4 text-right">Amount</th>
                    <th className="pb-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE8DF] dark:divide-[#2C2F40]">
                  {filteredTransactions.map((f) => (
                    <tr key={f.id} className="hover:bg-[#FAF9F6] dark:hover:bg-[#212432]/60">
                      <td className="py-3 pr-4 font-mono text-[12px] tabular-nums text-[#7B758A] whitespace-nowrap dark:text-[#8E89A3]">
                        {formatReadableDate(f.date, false)}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">{f.title}</p>
                        {f.notes && (
                          <p className="mt-0.5 line-clamp-1 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                            {f.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[#5B556B] whitespace-nowrap dark:text-[#B8B3C8]">
                        {f.category}
                      </td>
                      <td
                        className={`py-3 pr-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          f.type === 'income'
                            ? 'text-[#236E52] dark:text-[#9BE0C4]'
                            : 'text-[#A13E65] dark:text-[#F4B8CE]'
                        }`}
                      >
                        {f.type === 'income' ? '+' : '−'}
                        {formatINR(f.amount)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        {confirmDeleteId === f.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                deleteFinanceEntry(f.id);
                                setConfirmDeleteId(null);
                              }}
                              className="rounded-lg bg-[#A13E65] px-2 py-1 text-[11px] font-medium text-white"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg px-1.5 py-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(f)}
                              aria-label={`Edit ${f.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(f.id)}
                              aria-label={`Delete ${f.title}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] dark:text-[#8E89A3] hover:bg-[#FAE8EF] hover:text-[#A13E65] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards */}
            <div className="space-y-2.5 sm:hidden">
              {filteredTransactions.map((f) => (
                <div
                  key={f.id}
                  className="rounded-xl border border-[#ECE8DF] bg-[#FAF9F6] p-3.5 dark:border-[#2C2F40] dark:bg-[#13141B]/70"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">
                        {f.title}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#7B758A] dark:text-[#8E89A3]">
                        {formatReadableDate(f.date, false)} · {f.category}
                      </p>
                    </div>
                    <p
                      className={`font-mono text-[14px] font-semibold tabular-nums whitespace-nowrap ${
                        f.type === 'income'
                          ? 'text-[#236E52] dark:text-[#9BE0C4]'
                          : 'text-[#A13E65] dark:text-[#F4B8CE]'
                      }`}
                    >
                      {f.type === 'income' ? '+' : '−'}
                      {formatINR(f.amount)}
                    </p>
                  </div>

                  {f.notes && (
                    <p className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-[12px] text-[#5B556B] dark:bg-[#1C1E2A] dark:text-[#B8B3C8]">
                      {f.notes}
                    </p>
                  )}

                  <div className="mt-2.5 flex items-center justify-end gap-1.5 border-t border-[#ECE8DF]/80 pt-2 dark:border-[#2C2F40]/80">
                    {confirmDeleteId === f.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            deleteFinanceEntry(f.id);
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-lg bg-[#A13E65] px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg px-2 py-1 text-[11px] text-[#7B758A] dark:text-[#8E89A3]"
                        >
                          No
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(f)}
                          aria-label={`Edit ${f.title}`}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] text-[#5B556B] hover:bg-[#EAE7DF] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(f.id)}
                          aria-label={`Delete ${f.title}`}
                          className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[12px] text-[#A13E65] hover:bg-[#FAE8EF] dark:text-[#F4B8CE] dark:hover:bg-[#382330]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* Add / Edit Transaction Modal */}
      <Modal
        open={modalOpen}
        title={editingEntry ? 'Edit transaction' : 'Add transaction'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSaveEntry} className="space-y-4">
          {formError && (
            <p className="rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3 py-2 text-[12px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]">
              {formError}
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setType(t);
                  const lowerCat = category.trim().toLowerCase();
                  const isIncomePreset =
                    INCOME_CATEGORIES.some((c) => c.toLowerCase() === lowerCat) &&
                    !EXPENSE_CATEGORIES.some((c) => c.toLowerCase() === lowerCat);
                  const isExpensePreset =
                    EXPENSE_CATEGORIES.some((c) => c.toLowerCase() === lowerCat) &&
                    !INCOME_CATEGORIES.some((c) => c.toLowerCase() === lowerCat);
                  if (t === 'income' && isExpensePreset) {
                    setCategory('Salary');
                  } else if (t === 'expense' && isIncomePreset) {
                    setCategory('Food');
                  }
                }}
                className={`rounded-xl border py-2 text-[13px] font-medium capitalize transition-colors ${
                  type === t
                    ? t === 'income'
                      ? 'border-[#C6E8D9] bg-[#E3F4EC] text-[#236E52] dark:border-[#2B4E42] dark:bg-[#1C332B] dark:text-[#9BE0C4]'
                      : 'border-[#F2D0DE] bg-[#FAE8EF] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]'
                    : 'border-[#E6E2D8] text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div>
            <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={type === 'income' ? 'e.g., Monthly salary' : 'e.g., Monthly groceries'}
              className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[14px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                Amount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] tabular-nums text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>
            <div>
              <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
              />
            </div>
          </div>

          <CategoryCombobox
            id="finance-tx-category"
            label="Category"
            value={category}
            onChange={setCategory}
            options={transactionCategorySuggestions}
            predefinedOptions={type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES}
            placeholder={
              type === 'income' ? 'Select or type income category' : 'Select or type expense category'
            }
          />

          <div>
            <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Notes <span className="font-normal text-[#9E98AD]">(optional)</span>
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add any extra details, payment method, or context..."
              className="mt-1 w-full resize-none rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-[#E6E2D8] px-4 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0]"
            >
              {editingEntry ? 'Save changes' : 'Add transaction'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Monthly or Category Budget Modal */}
      <Modal
        open={budgetModalOpen}
        title={
          editingBudgetRow
            ? editingBudgetRow.category === null
              ? 'Edit overall monthly budget'
              : `Edit ${editingBudgetRow.category} budget`
            : budgetScope === 'overall'
            ? 'Set overall monthly budget'
            : 'Add category budget'
        }
        onClose={() => {
          if (!budgetsSaving) setBudgetModalOpen(false);
        }}
      >
        <form onSubmit={handleSaveBudget} className="space-y-4">
          {budgetFormError && (
            <p className="rounded-xl border border-[#F2D0DE] bg-[#FAE8EF] px-3 py-2 text-[12px] text-[#A13E65] dark:border-[#4F3143] dark:bg-[#382330] dark:text-[#F4B8CE]">
              {budgetFormError}
            </p>
          )}

          {!editingBudgetRow && (
            <div className="grid grid-cols-2 gap-2">
              {(['overall', 'category'] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => {
                    setBudgetScope(scope);
                    setBudgetFormError('');
                  }}
                  className={`rounded-xl border py-2 text-[13px] font-medium transition-colors ${
                    budgetScope === scope
                      ? 'border-[#CFC3FA] bg-[#EFEBF9] text-[#5A42A8] dark:border-[#483B73] dark:bg-[#2A2542] dark:text-[#CFC3FA]'
                      : 'border-[#E6E2D8] text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
                  }`}
                >
                  {scope === 'overall' ? 'Overall monthly' : 'Category budget'}
                </button>
              ))}
            </div>
          )}

          <div>
            <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Month
            </label>
            <input
              type="month"
              value={budgetMonthInput}
              onChange={(e) => setBudgetMonthInput(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 text-[13px] text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>

          {budgetScope === 'category' && (
            <CategoryCombobox
              id="finance-budget-category"
              label="Category"
              value={budgetCategoryInput}
              onChange={setBudgetCategoryInput}
              options={allCategorySuggestions}
              predefinedOptions={EXPENSE_CATEGORIES}
              placeholder="Select or type category"
            />
          )}

          <div>
            <label className="text-[12px] font-medium text-[#5B556B] dark:text-[#B8B3C8]">
              Budget limit (₹)
            </label>
            <input
              type="number"
              step="1"
              min="0"
              value={budgetAmountInput}
              onChange={(e) => setBudgetAmountInput(e.target.value)}
              placeholder="e.g., 25000"
              className="mt-1 w-full rounded-xl border border-[#E6E2D8] bg-[#FAF9F6] px-3 py-2 font-mono text-[13px] tabular-nums text-[#1E1B2E] outline-none focus:border-[#735BC4] dark:border-[#2C2F40] dark:bg-[#13141B] dark:text-[#F2F0F7]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={budgetsSaving}
              onClick={() => setBudgetModalOpen(false)}
              className="rounded-xl border border-[#E6E2D8] px-4 py-2 text-[13px] font-medium text-[#5B556B] hover:bg-[#F2F0EA] disabled:opacity-50 dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={budgetsSaving}
              className="rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#6149B0] disabled:opacity-60"
            >
              {budgetsSaving ? 'Saving…' : editingBudgetRow ? 'Save changes' : 'Save budget'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
