import { useMemo } from 'react';
import {
  Award,
  BookOpen,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Lock,
  Moon,
  PiggyBank,
  Plane,
  Sprout,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardHeader, EmptyState } from '../ui/Card';
import { ProgressRing } from '../ui/ProgressRing';
import type { GardenProgress, PlannerState } from '../../types/planner';
import {
  formatYearMonthLabel,
  isDateInRange,
  type AllAnalyticsResult,
} from '../../utils/analyticsUtils';
import { formatReadableDate } from '../../utils/dateUtils';
import {
  BADGE_DEFINITIONS,
  PLANT_CATALOG_MAP,
  getGrowthStageFromWater,
  isPlotResting,
} from '../../utils/gardenUtils';
import { formatINR } from '../../utils/travelUtils';
import {
  exportFinanceTransactionsCsv,
  exportGardenActivityCsv,
  exportHealthRecordsCsv,
  exportReadingCsv,
  exportTravelExpensesCsv,
  exportWorkoutsCsv,
} from '../../utils/reportExportUtils';
import {
  ANALYTICS_PALETTE,
  CHART_COLORS,
  DataNote,
  ExportActionButton,
  KpiStrip,
  LinearProgressBar,
  TabSectionHeader,
  formatCompactNumber,
  formatShortAxisDate,
  formatShortMonth,
  getTooltipStyle,
  type TriggerExportFn,
} from './analyticsShared';

// =============================================================================
// Tab E: Finance (Ordinary Finance + Dedicated Separate Travel Expenses)
// =============================================================================

export function AnalyticsFinanceTab({
  analytics,
  state,
  isDark,
  onExport,
}: {
  analytics: AllAnalyticsResult;
  state: PlannerState;
  isDark: boolean;
  onExport: TriggerExportFn;
}) {
  const { finance, travel, range } = analytics;
  const mom = finance.monthOverMonth;
  const budget = finance.budgetComparison;

  const incomeDeltaText =
    mom.incomePercentChange !== null
      ? `${mom.incomePercentChange >= 0 ? '+' : ''}${mom.incomePercentChange.toFixed(0)}% vs ${formatShortMonth(mom.previousMonth)}`
      : undefined;
  const expenseDeltaText =
    mom.expensePercentChange !== null
      ? `${mom.expensePercentChange >= 0 ? '+' : ''}${mom.expensePercentChange.toFixed(0)}% vs ${formatShortMonth(mom.previousMonth)}`
      : undefined;

  return (
    <div className="space-y-6">
      <TabSectionHeader
        title="Finance & Travel Expenses"
        description={`Income, expenses, budgets, and separate travel spend in ${range.label.toLowerCase()}.`}
        actions={
          <>
            <ExportActionButton
              label="Export finance CSV"
              onClick={() =>
                onExport(
                  'Finance transactions',
                  exportFinanceTransactionsCsv(state.financeEntries, { range })
                )
              }
            />
            <ExportActionButton
              label="Export travel CSV"
              onClick={() =>
                onExport(
                  'Travel expenses',
                  exportTravelExpensesCsv(state.travelExpenses, state.trips, range)
                )
              }
            />
          </>
        }
      />

      <DataNote text="Ordinary Finance totals exclude Travel expenses to prevent double-counting. Travel budgets and expenses are displayed in their own dedicated section below." />

      <KpiStrip
        items={[
          {
            label: 'Total income',
            value: finance.totalIncomeFormatted,
            subtext: `${finance.incomeCount} entries`,
            icon: TrendingUp,
            tone: 'mint',
            delta: incomeDeltaText
              ? { text: incomeDeltaText, positive: (mom.incomePercentChange ?? 0) >= 0 }
              : undefined,
          },
          {
            label: 'Total expenses',
            value: finance.totalExpensesFormatted,
            subtext: `${finance.expenseCount} entries`,
            icon: TrendingDown,
            tone: 'pink',
            delta: expenseDeltaText
              ? { text: expenseDeltaText, positive: (mom.expensePercentChange ?? 0) <= 0 }
              : undefined,
          },
          {
            label: 'Net savings',
            value: finance.netSavingsFormatted,
            subtext:
              finance.savingsRate !== null
                ? `${finance.savingsRate.toFixed(1)}% savings rate`
                : 'No income in range',
            icon: PiggyBank,
            tone: finance.netSavings >= 0 ? 'lavender' : 'pink',
          },
          {
            label: 'Travel expenses',
            value: travel.totalTravelExpensesFormatted,
            subtext: `Separate · ${travel.totalTrips} trip${travel.totalTrips === 1 ? '' : 's'}`,
            icon: Plane,
            tone: 'sky',
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Monthly cash flow"
            subtitle="Income, expenses, and net savings by month"
          />
          {finance.monthlyCashFlow.length === 0 ? (
            <div className="flex h-[265px] items-center justify-center">
              <EmptyState
                compact
                title="No transactions in this range"
                description="Add income or expense records in Finance Tracker to see monthly cash flow."
              />
            </div>
          ) : (
            <div className="h-[265px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={finance.monthlyCashFlow}
                  margin={{ top: 8, right: 10, left: -12, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                  />
                  <XAxis
                    dataKey="month"
                    tickFormatter={formatShortMonth}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <YAxis
                    tickFormatter={formatCompactNumber}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <Tooltip
                    labelFormatter={(label) => formatYearMonthLabel(String(label))}
                    formatter={(val) => formatINR(Number(val) || 0)}
                    contentStyle={getTooltipStyle(isDark)}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="income"
                    name="Income"
                    fill={CHART_COLORS.mint}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                  />
                  <Bar
                    dataKey="expenses"
                    name="Expenses"
                    fill={CHART_COLORS.pink}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                  />
                  <Bar
                    dataKey="netSavings"
                    name="Net savings"
                    fill={CHART_COLORS.lavender}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader title="Category-wise spending" subtitle="Ordinary expense distribution" />
          {finance.categorySpending.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center">
              <EmptyState
                compact
                title="No expenses in this range"
                description="Expense categories appear here once transactions are recorded."
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="h-[180px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={finance.categorySpending}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={48}
                      outerRadius={74}
                      paddingAngle={2}
                    >
                      {finance.categorySpending.map((entry, idx) => (
                        <Cell
                          key={entry.category}
                          fill={ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => formatINR(Number(val) || 0)}
                      contentStyle={getTooltipStyle(isDark)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2">
                {finance.categorySpending.slice(0, 6).map((item, idx) => (
                  <li key={item.category} className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length] }}
                      />
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {item.category}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                      {item.amountFormatted} · {Math.round(item.sharePercent)}%
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      {/* Budget Usage & Month-over-Month */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={`Budget usage (${formatYearMonthLabel(budget.month)})`}
            subtitle={
              budget.usedLegacyFallback
                ? 'Using your profile monthly budget fallback'
                : 'Overall and category budgets vs actual spending'
            }
          />
          {budget.overallBudget === null && budget.categories.length === 0 ? (
            <EmptyState
              compact
              title="No budget set for this month"
              description="Configure a monthly or category budget in Finance Tracker to monitor usage."
            />
          ) : (
            <div className="space-y-5">
              {budget.overallBudget !== null && (
                <div className="border-b border-[var(--divider)] pb-4">
                  <div className="mb-2 flex items-center justify-between text-[13px]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Overall monthly budget
                    </span>
                    <span
                      className={`font-mono text-[12.5px] font-semibold tabular-nums ${
                        budget.isOverallOverBudget
                          ? 'text-[var(--semantic-danger-text)]'
                          : 'text-[var(--semantic-success-text)]'
                      }`}
                    >
                      {formatINR(budget.overallActual)} / {formatINR(budget.overallBudget)}
                    </span>
                  </div>
                  <LinearProgressBar
                    percent={budget.overallUtilizationPercent ?? 0}
                    color={budget.isOverallOverBudget ? CHART_COLORS.pink : CHART_COLORS.mint}
                    heightClass="h-2"
                  />
                  <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">
                    {budget.overallRemaining !== null && budget.overallRemaining >= 0
                      ? `${formatINR(budget.overallRemaining)} remaining (${Math.round(budget.overallUtilizationPercent ?? 0)}% used)`
                      : `${formatINR(Math.abs(budget.overallRemaining ?? 0))} over budget`}
                  </p>
                </div>
              )}

              {budget.categories.length > 0 && (
                <div className="space-y-3">
                  {budget.categories.map((cat) => (
                    <div key={cat.category}>
                      <div className="mb-1 flex items-center justify-between text-[12.5px]">
                        <span className="font-medium text-[var(--text-primary)]">{cat.category}</span>
                        <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                          {formatINR(cat.actual)} / {formatINR(cat.budget)}
                        </span>
                      </div>
                      <LinearProgressBar
                        percent={cat.utilizationPercent ?? 0}
                        color={cat.isOverBudget ? CHART_COLORS.pink : CHART_COLORS.sky}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Month-over-month comparison"
            subtitle={`${formatYearMonthLabel(mom.currentMonth)} vs ${formatYearMonthLabel(mom.previousMonth)}`}
          />
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-[var(--radius-md)] border border-[var(--divider)] bg-[var(--divider)] sm:grid-cols-3">
            <div className="bg-[var(--bg-surface)] p-4">
              <p className="text-[12px] font-medium text-[var(--text-muted)]">Income</p>
              <p className="mt-1 font-mono text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatINR(mom.currentIncome)}
              </p>
              <p className="mt-1 font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                Prev: {formatINR(mom.previousIncome)}
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] p-4">
              <p className="text-[12px] font-medium text-[var(--text-muted)]">Expenses</p>
              <p className="mt-1 font-mono text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatINR(mom.currentExpenses)}
              </p>
              <p className="mt-1 font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                Prev: {formatINR(mom.previousExpenses)}
              </p>
            </div>
            <div className="bg-[var(--bg-surface)] p-4">
              <p className="text-[12px] font-medium text-[var(--text-muted)]">Net savings</p>
              <p className="mt-1 font-mono text-[17px] font-semibold text-[var(--text-primary)] tabular-nums">
                {formatINR(mom.currentNetSavings)}
              </p>
              <p className="mt-1 font-mono text-[11.5px] text-[var(--text-muted)] tabular-nums">
                Prev: {formatINR(mom.previousNetSavings)}
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[12.5px] text-[var(--text-muted)]">
            <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {finance.transactionCount} total transaction{finance.transactionCount === 1 ? '' : 's'}{' '}
              counted in {range.label.toLowerCase()}.
            </span>
          </div>
        </Card>
      </div>

      {/* Separate Travel Expenses Section */}
      <Card>
        <CardHeader
          title="Travel expenses & trip budgets"
          subtitle={`Paid: ${formatINR(travel.paidTravelExpenses)} · Unpaid: ${formatINR(travel.unpaidTravelExpenses)} · All-time trip total: ${formatINR(travel.allTimeTripExpenseTotal)}`}
        />
        {travel.totalTrips === 0 && travel.totalTravelExpenses === 0 ? (
          <EmptyState
            compact
            title="No trips or travel expenses recorded"
            description="Plan trips and log travel costs in the Travel Planner to track budgets here."
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="mb-3 text-[12.5px] font-medium text-[var(--text-muted)]">
                Budget vs actual per trip
              </p>
              {travel.tripComparisons.length === 0 ? (
                <p className="text-[13px] text-[var(--text-muted)]">No trips created yet.</p>
              ) : (
                <div className="h-[230px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={travel.tripComparisons}
                      margin={{ top: 8, right: 10, left: -12, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                      />
                      <XAxis
                        dataKey="destination"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                      />
                      <YAxis
                        tickFormatter={formatCompactNumber}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                      />
                      <Tooltip
                        formatter={(val) => formatINR(Number(val) || 0)}
                        contentStyle={getTooltipStyle(isDark)}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        dataKey="budget"
                        name="Trip budget"
                        fill={isDark ? CHART_COLORS.mutedDark : CHART_COLORS.mutedLight}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={26}
                      />
                      <Bar
                        dataKey="actualSpending"
                        name="Actual spend"
                        fill={CHART_COLORS.sky}
                        radius={[6, 6, 0, 0]}
                        maxBarSize={26}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 lg:border-l lg:border-[var(--divider)] lg:pl-6">
              <p className="mb-3 text-[12.5px] font-medium text-[var(--text-muted)]">
                Travel spend by category ({range.label})
              </p>
              {travel.expenseByCategory.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-[var(--text-muted)]">
                  No travel expenses logged in this date range.
                </p>
              ) : (
                <ul className="space-y-3">
                  {travel.expenseByCategory.map((item, idx) => (
                    <li key={item.category}>
                      <div className="mb-1 flex items-center justify-between text-[12.5px]">
                        <span className="font-medium text-[var(--text-primary)]">{item.category}</span>
                        <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                          {item.amountFormatted} ({Math.round(item.sharePercent)}%)
                        </span>
                      </div>
                      <LinearProgressBar
                        percent={item.sharePercent}
                        color={ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

// =============================================================================
// Tab F: Health & Reading
// =============================================================================

export function AnalyticsHealthReadingTab({
  analytics,
  state,
  isDark,
  onExport,
}: {
  analytics: AllAnalyticsResult;
  state: PlannerState;
  isDark: boolean;
  onExport: TriggerExportFn;
}) {
  const { health, reading, range, todayISO } = analytics;

  const recentWorkouts = useMemo(
    () =>
      state.workouts
        .filter((w) => isDateInRange(w.date, range))
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [state.workouts, range]
  );

  const bookStatusDonut = useMemo(
    () =>
      [
        { name: 'Finished', value: reading.completedBooks, color: CHART_COLORS.mint },
        { name: 'Reading', value: reading.currentlyReadingBooks, color: CHART_COLORS.lavender },
        { name: 'Up Next', value: reading.wishlistBooks, color: CHART_COLORS.sky },
      ].filter((d) => d.value > 0),
    [reading.completedBooks, reading.currentlyReadingBooks, reading.wishlistBooks]
  );

  const activeReadingBooks = useMemo(
    () => state.books.filter((b) => b.status === 'Reading'),
    [state.books]
  );
  const finishedBooks = useMemo(
    () => state.books.filter((b) => b.status === 'Finished'),
    [state.books]
  );

  return (
    <div className="space-y-6">
      <TabSectionHeader
        title="Health & Reading"
        description="Workout activity, logged health metrics, and reading library progress."
        actions={
          <>
            <ExportActionButton
              label="Export workouts CSV"
              onClick={() => onExport('Workouts', exportWorkoutsCsv(state.workouts, range))}
            />
            <ExportActionButton
              label="Export health CSV"
              onClick={() =>
                onExport(
                  'Health records',
                  exportHealthRecordsCsv(state.healthLog, state.healthHistory, range, todayISO)
                )
              }
            />
            <ExportActionButton
              label="Export reading CSV"
              onClick={() => onExport('Reading', exportReadingCsv(state.books, state.readingGoal))}
            />
          </>
        }
      />

      <KpiStrip
        items={[
          {
            label: 'Workout frequency',
            value: `${health.workoutFrequencyPerWeek.toFixed(1)}/wk`,
            subtext: `${health.totalWorkouts} total · ${health.totalWorkoutMinutes} min`,
            icon: Dumbbell,
            tone: 'pink',
          },
          {
            label: 'Avg sleep',
            value: health.loggedDays > 0 ? `${health.averages.sleepHours.toFixed(1)}h` : '—',
            subtext:
              health.loggedDays > 0
                ? `Goal met ${health.sleepGoal.daysMet}/${health.loggedDays} days`
                : 'No logs in range',
            icon: Moon,
            tone: 'lavender',
          },
          {
            label: 'Avg steps',
            value: health.loggedDays > 0 ? health.averages.steps.toLocaleString() : '—',
            subtext:
              health.loggedDays > 0
                ? `Avg water ${health.averages.waterCups.toFixed(1)} cups`
                : 'No logs in range',
            icon: Footprints,
            tone: 'sky',
          },
          {
            label: 'Books finished',
            value: reading.completedBooks,
            subtext:
              reading.readingGoal > 0
                ? `Goal: ${reading.completedBooks}/${reading.readingGoal} (${Math.round(reading.goalCompletionRate)}%)`
                : `${reading.currentlyReadingBooks} currently reading`,
            icon: BookOpen,
            tone: 'mint',
          },
        ]}
      />

      {/* Exercise & Health Trends + Workout Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Exercise & sleep trends"
            subtitle={`From ${health.loggedDays} recorded health day${health.loggedDays === 1 ? '' : 's'} in ${range.label.toLowerCase()}`}
          />
          {health.dailyRecords.length === 0 ? (
            <div className="flex h-[255px] items-center justify-center">
              <EmptyState
                compact
                title="No health records in this range"
                description="Log water, sleep, steps, or exercise minutes in Health Tracker to see trends."
              />
            </div>
          ) : (
            <div className="h-[255px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={health.dailyRecords} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatShortAxisDate}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={18}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <YAxis
                    yAxisId="left"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                    unit="h"
                  />
                  <Tooltip
                    labelFormatter={(label) => formatReadableDate(String(label), true)}
                    contentStyle={getTooltipStyle(isDark)}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="exerciseMinutes"
                    name="Exercise (min)"
                    stroke={CHART_COLORS.pink}
                    strokeWidth={2.2}
                    dot={health.dailyRecords.length <= 30 ? { r: 3 } : false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="sleepHours"
                    name="Sleep (hrs)"
                    stroke={CHART_COLORS.lavender}
                    strokeWidth={2.2}
                    dot={health.dailyRecords.length <= 30 ? { r: 3 } : false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader title="Workout breakdown" subtitle="By type and intensity" />
          {health.totalWorkouts === 0 ? (
            <div className="flex h-[240px] items-center justify-center">
              <EmptyState
                compact
                title="No workouts in this range"
                description="Log workouts in Health Tracker to see type and intensity distributions."
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="h-[175px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={health.byWorkoutType.slice(0, 6)}
                    margin={{ top: 6, right: 8, left: -24, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                    />
                    <XAxis
                      dataKey="key"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11 }}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11 }}
                    />
                    <Tooltip contentStyle={getTooltipStyle(isDark)} />
                    <Bar
                      dataKey="totalMinutes"
                      name="Minutes"
                      fill={CHART_COLORS.pink}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={28}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-3 divide-x divide-[var(--divider)] border-t border-[var(--divider)] pt-3 text-center">
                {health.byIntensity.map((item) => (
                  <div key={item.key}>
                    <p className="text-[12px] text-[var(--text-muted)]">{item.key}</p>
                    <p className="mt-0.5 font-mono text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {item.count}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Workout History */}
      <Card>
        <CardHeader
          title="Workout history"
          subtitle={`${recentWorkouts.length} workout${recentWorkouts.length === 1 ? '' : 's'} in ${range.label.toLowerCase()}`}
        />
        {recentWorkouts.length === 0 ? (
          <EmptyState
            compact
            title="No workouts logged in this range"
            description="Record workouts in Health Tracker to see your complete history here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--divider)] text-[12px] font-medium text-[var(--text-muted)]">
                  <th className="pb-2.5 pr-4">Date</th>
                  <th className="pb-2.5 pr-4">Workout</th>
                  <th className="pb-2.5 pr-4">Type</th>
                  <th className="pb-2.5 pr-4">Intensity</th>
                  <th className="pb-2.5 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider)]">
                {recentWorkouts.slice(0, 20).map((w) => (
                  <tr key={w.id} className="transition-colors hover:bg-[var(--bg-subtle)]/50">
                    <td className="py-2.5 pr-4 font-mono text-[12px] text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                      {formatReadableDate(w.date, false)}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)]">
                      {w.name || w.type}
                    </td>
                    <td className="py-2.5 pr-4 text-[var(--text-muted)]">{w.type}</td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`text-[12.5px] font-medium ${
                          w.intensity === 'Vigorous'
                            ? 'text-[var(--semantic-danger-text)]'
                            : w.intensity === 'Moderate'
                              ? 'text-[var(--semantic-warning-text)]'
                              : 'text-[var(--semantic-success-text)]'
                        }`}
                      >
                        {w.intensity}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-mono text-[12.5px] text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                      {w.durationMinutes} min
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Reading Progress */}
      <div className="space-y-4">
        <DataNote text={reading.dataNote} />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader
              title="Reading library"
              subtitle={`${reading.totalPagesRead.toLocaleString()} pages read across ${reading.totalBooks} books`}
            />
            {bookStatusDonut.length === 0 ? (
              <div className="flex h-[220px] items-center justify-center">
                <EmptyState
                  compact
                  title="No books added yet"
                  description="Add books in the Reading Tracker to visualize your progress."
                />
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div className="h-[190px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={bookStatusDonut}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={52}
                        outerRadius={76}
                        paddingAngle={3}
                      >
                        {bookStatusDonut.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={getTooltipStyle(isDark)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 flex flex-wrap justify-center gap-3 text-[12px]">
                  {bookStatusDonut.map((entry) => (
                    <span key={entry.name} className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                      {entry.name}:{' '}
                      <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {entry.value}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader
              title="Currently reading & finished"
              subtitle={
                reading.readingGoal > 0
                  ? `Yearly reading goal: ${reading.completedBooks} / ${reading.readingGoal} books`
                  : 'Current snapshot of your reading list'
              }
            />
            {activeReadingBooks.length === 0 && finishedBooks.length === 0 ? (
              <EmptyState
                compact
                title="No active or finished books"
                description="Update a book status to Reading or Finished in Reading Tracker."
              />
            ) : (
              <div className="space-y-4">
                {activeReadingBooks.map((b) => {
                  const pct =
                    b.totalPages > 0 ? Math.min(100, Math.round((b.pagesRead / b.totalPages) * 100)) : 0;
                  return (
                    <div key={b.id}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-[13px]">
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {b.title}{' '}
                          <span className="font-normal text-[var(--text-muted)]">by {b.author}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                          {b.pagesRead}/{b.totalPages}p ({pct}%)
                        </span>
                      </div>
                      <LinearProgressBar percent={pct} color={CHART_COLORS.lavender} />
                    </div>
                  );
                })}
                {finishedBooks.length > 0 && (
                  <div className="border-t border-[var(--divider)] pt-3">
                    <p className="mb-1.5 text-[12px] font-medium text-[var(--text-muted)]">
                      Finished books ({finishedBooks.length})
                    </p>
                    <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      {finishedBooks.map((b) => b.title).join(' · ')}
                    </p>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Tab G: Garden & Gamification
// =============================================================================

export function AnalyticsGardenTab({
  analytics,
  state,
  gardenProgress,
  isDark,
  onExport,
}: {
  analytics: AllAnalyticsResult;
  state: PlannerState;
  gardenProgress: GardenProgress;
  isDark: boolean;
  onExport: TriggerExportFn;
}) {
  const { gamification, range, todayISO } = analytics;
  const unlockedSet = useMemo(
    () => new Set(gardenProgress.unlockedBadges ?? []),
    [gardenProgress.unlockedBadges]
  );

  return (
    <div className="space-y-6">
      <TabSectionHeader
        title="Garden & Gamification"
        description="XP, level progression, Dew Drops, achievements, and plant growth."
        actions={
          <ExportActionButton
            label="Export garden CSV"
            onClick={() =>
              onExport('Garden activity', exportGardenActivityCsv(gardenProgress, state, range))
            }
          />
        }
      />

      <DataNote text={gamification.dataNote} />

      <KpiStrip
        items={[
          {
            label: 'Total XP',
            value: gamification.currentXP.toLocaleString(),
            subtext: `Level ${gamification.level} · ${gamification.levelTitle}`,
            icon: Sprout,
            tone: 'mint',
          },
          {
            label: 'Dew Drops',
            value: gamification.dewDrops,
            subtext: `${gamification.wateringStreakDays}d watering streak`,
            icon: Droplets,
            tone: 'sky',
          },
          {
            label: 'Achievements',
            value: `${gamification.unlockedBadgesCount}/${gamification.totalBadgesCount}`,
            subtext: 'Badges unlocked',
            icon: Award,
            tone: 'honey',
          },
          {
            label: 'Garden plots',
            value: `${gamification.gardenSummary.plantedPlots}/${gamification.gardenSummary.totalPlots}`,
            subtext: `${gamification.gardenSummary.bloomedPlots} bloomed · ${gamification.gardenSummary.restingPlots} resting`,
            icon: Flame,
            tone: 'lavender',
          },
        ]}
      />

      {/* Level Progress + XP Timeline */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader title="Level progress" subtitle={gamification.levelTitle} />
          <div className="flex flex-col items-center gap-4 py-2">
            <ProgressRing
              percentage={gamification.levelProgressPercent}
              size={130}
              strokeWidth={11}
              accentColor={CHART_COLORS.mint}
              label={`Level ${gamification.level}`}
            />
            <div className="w-full divide-y divide-[var(--divider)] text-[12.5px]">
              <div className="flex items-center justify-between py-2">
                <span className="text-[var(--text-muted)]">Into current level</span>
                <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                  {gamification.xpIntoLevel} / {gamification.xpNeededForNext} XP
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-[var(--text-muted)]">Exact dated XP</span>
                <span className="font-mono text-[var(--semantic-success-text)] tabular-nums">
                  {gamification.exactDatedXP} XP
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-[var(--text-muted)]">Approximate dated</span>
                <span className="font-mono text-[var(--semantic-warning-text)] tabular-nums">
                  {gamification.approximateDatedXP} XP
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-[var(--text-muted)]">Undated XP</span>
                <span className="font-mono text-[var(--text-muted)] tabular-nums">
                  {gamification.undatedXP} XP
                </span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader
            title="XP activity timeline"
            subtitle={`Dated XP events in ${range.label.toLowerCase()} (exact vs approximate)`}
          />
          {gamification.xpTimeline.length === 0 ? (
            <div className="flex h-[255px] items-center justify-center">
              <EmptyState
                compact
                title="No dated XP events in this range"
                description="Complete tasks, habits, study blocks, or journal entries to earn dated XP."
              />
            </div>
          ) : (
            <div className="h-[255px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={gamification.xpTimeline} margin={{ top: 8, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? CHART_COLORS.gridDark : CHART_COLORS.gridLight}
                  />
                  <XAxis
                    dataKey="date"
                    tickFormatter={formatShortAxisDate}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={18}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: isDark ? CHART_COLORS.axisDark : CHART_COLORS.axisLight, fontSize: 11.5 }}
                  />
                  <Tooltip
                    labelFormatter={(label) => formatReadableDate(String(label), true)}
                    contentStyle={getTooltipStyle(isDark)}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="exactXP"
                    name="Exact dated XP"
                    stackId="xp"
                    fill={CHART_COLORS.mint}
                    maxBarSize={26}
                  />
                  <Bar
                    dataKey="approximateXP"
                    name="Approx. dated XP"
                    stackId="xp"
                    fill={CHART_COLORS.honey}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      {/* XP by Category + Plant Growth */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="XP sources" subtitle="Cumulative deduplicated XP by category" />
          {gamification.xpByCategory.length === 0 ? (
            <EmptyState
              compact
              title="No XP earned yet"
              description="Complete planner activities to see where your Garden XP comes from."
            />
          ) : (
            <div className="space-y-3">
              {gamification.xpByCategory.map((item, idx) => (
                <div key={item.category}>
                  <div className="mb-1 flex items-center justify-between text-[12.5px]">
                    <span className="font-medium capitalize text-[var(--text-primary)]">
                      {item.category}{' '}
                      <span className="font-normal text-[var(--text-muted)]">
                        ({item.events} event{item.events === 1 ? '' : 's'})
                      </span>
                    </span>
                    <span className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">
                      {item.xp} XP · {Math.round(item.sharePercent)}%
                    </span>
                  </div>
                  <LinearProgressBar
                    percent={item.sharePercent}
                    color={ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length]}
                  />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Plant growth progress" subtitle="Current status of all garden plots" />
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-[var(--divider)] bg-[var(--divider)] sm:grid-cols-3">
            {(gardenProgress.gardenPlots ?? []).map((plot) => {
              const species = plot.speciesId ? PLANT_CATALOG_MAP[plot.speciesId] : null;
              const stage = species ? getGrowthStageFromWater(plot.waterCount) : null;
              const resting = species ? isPlotResting(plot, todayISO) : false;
              const pct = species ? Math.min(100, Math.round((plot.waterCount / 6) * 100)) : 0;
              return (
                <div key={plot.index} className="bg-[var(--bg-surface)] p-3.5">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    Plot {plot.index + 1}
                  </p>
                  {species ? (
                    <>
                      <p className="mt-0.5 truncate text-[13px] font-semibold text-[var(--text-primary)]">
                        {species.name}
                      </p>
                      <p className="mt-0.5 text-[11.5px] capitalize text-[var(--semantic-success-text)]">
                        {stage}
                        {resting ? ' · Resting' : ''}
                      </p>
                      <div className="mt-2">
                        <LinearProgressBar percent={pct} color={CHART_COLORS.mint} heightClass="h-1.5" />
                      </div>
                    </>
                  ) : (
                    <p className="mt-1 text-[12px] text-[var(--text-muted)]">Empty</p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Achievements / Badges (unified hairline grid) */}
      <section className="planner-card overflow-hidden">
        <div className="border-b border-[var(--divider)] px-5 py-4 sm:px-6">
          <h2 className="text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
            Achievements
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
            {gamification.unlockedBadgesCount} of {gamification.totalBadgesCount} badges unlocked
          </p>
        </div>
        <div className="grid grid-cols-1 gap-px bg-[var(--divider)] sm:grid-cols-2 lg:grid-cols-4">
          {BADGE_DEFINITIONS.map((badge) => {
            const unlocked = unlockedSet.has(badge.id);
            return (
              <div
                key={badge.id}
                className={`p-4 sm:p-5 ${
                  unlocked ? 'bg-[var(--semantic-success-soft)]/45' : 'bg-[var(--bg-surface)] opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    {badge.title}
                  </p>
                  {unlocked ? (
                    <Award
                      className="h-4 w-4 shrink-0 text-[var(--semantic-success-text)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-1 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                  {badge.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
