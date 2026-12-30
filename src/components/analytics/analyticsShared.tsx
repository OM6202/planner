import React from 'react';
import { Download, Info } from 'lucide-react';
import type { CsvExportPayload } from '../../utils/reportExportUtils';

export const ANALYTICS_PALETTE = [
  '#735BC4', // Lavender
  '#3F7FB8', // Sky
  '#2F8D6A', // Mint
  '#C0567E', // Pink
  '#A67B2F', // Honey
  '#5B8CC4', // Slate blue
  '#8B68C7', // Violet
  '#4AA386', // Seafoam
] as const;

export const CHART_COLORS = {
  lavender: '#735BC4',
  lavenderSoft: '#9D8AE0',
  sky: '#3F7FB8',
  mint: '#2F8D6A',
  pink: '#C0567E',
  honey: '#A67B2F',
  mutedLight: '#E3DFD6',
  mutedDark: '#2E3245',
  gridLight: '#ECE8DF',
  gridDark: '#262939',
  axisLight: '#767085',
  axisDark: '#928CA8',
} as const;

export function getTooltipStyle(_isDark: boolean): React.CSSProperties {
  return {
    borderRadius: 12,
    border: '1px solid var(--border-hairline)',
    backgroundColor: 'var(--bg-surface-elevated)',
    color: 'var(--text-primary)',
    fontSize: 12.5,
    boxShadow: 'var(--shadow-popover)',
  };
}

export function formatShortAxisDate(isoDate: string): string {
  if (!isoDate || isoDate.length < 10) return isoDate;
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (m < 0 || m > 11 || !Number.isFinite(d)) return isoDate;
  return `${months[m]} ${d}`;
}

export function formatShortMonth(yearMonth: string): string {
  if (!yearMonth || yearMonth.length < 7) return yearMonth;
  const [y, m] = yearMonth.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Number(m) - 1;
  if (idx < 0 || idx > 11) return yearMonth;
  return `${months[idx]} '${String(y).slice(-2)}`;
}

export function formatCompactNumber(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (Math.abs(val) >= 100000) return `${(val / 100000).toFixed(1)}L`;
  if (Math.abs(val) >= 1000) return `${(val / 1000).toFixed(1)}k`;
  return String(Math.round(val));
}

export type ToneVariant = 'lavender' | 'sky' | 'mint' | 'pink' | 'honey' | 'neutral';

const TONE_ICON_CLASSES: Record<ToneVariant, string> = {
  lavender: 'text-[var(--accent-brand-icon)]',
  sky: 'text-[var(--semantic-info-text)]',
  mint: 'text-[var(--semantic-success-text)]',
  pink: 'text-[var(--semantic-danger-text)]',
  honey: 'text-[var(--semantic-warning-text)]',
  neutral: 'text-[var(--text-muted)]',
};

export interface KpiStripItem {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: ToneVariant;
  delta?: { text: string; positive: boolean | null };
}

/**
 * Unified single-surface KPI strip with pixel-clean hairline dividers.
 * Replaces clusters of separate boxed stat cards across Analytics views.
 */
export function KpiStrip({ items }: { items: readonly KpiStripItem[] }) {
  const colsClass =
    items.length === 3
      ? 'grid-cols-1 sm:grid-cols-3'
      : 'grid-cols-2 lg:grid-cols-4';

  return (
    <section className="planner-card overflow-hidden">
      <div className={`grid gap-px bg-[var(--divider)] ${colsClass}`}>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="flex flex-col justify-between gap-2 bg-[var(--bg-surface)] px-5 py-4 sm:py-5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[12.5px] font-medium text-[var(--text-muted)]">
                  {item.label}
                </p>
                {Icon && (
                  <Icon
                    className={`h-4 w-4 shrink-0 ${TONE_ICON_CLASSES[item.tone ?? 'lavender']}`}
                    aria-hidden="true"
                  />
                )}
              </div>
              <div>
                <p className="font-mono text-[22px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[24px]">
                  {item.value}
                </p>
                {(item.subtext || item.delta) && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
                    {item.delta && (
                      <span
                        className={`font-mono font-medium tabular-nums ${
                          item.delta.positive === true
                            ? 'text-[var(--semantic-success-text)]'
                            : item.delta.positive === false
                              ? 'text-[var(--semantic-danger-text)]'
                              : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {item.delta.text}
                      </span>
                    )}
                    {item.subtext && (
                      <span className="text-[var(--text-muted)]">{item.subtext}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'lavender',
  delta,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: ToneVariant;
  delta?: { text: string; positive: boolean | null };
}) {
  return (
    <div className="planner-card flex flex-col justify-between gap-2.5 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12.5px] font-medium text-[var(--text-muted)]">{label}</p>
        <Icon className={`h-4 w-4 shrink-0 ${TONE_ICON_CLASSES[tone]}`} aria-hidden="true" />
      </div>
      <div>
        <p className="font-mono text-[22px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] tabular-nums sm:text-[24px]">
          {value}
        </p>
        {(subtext || delta) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
            {delta && (
              <span
                className={`font-mono font-medium tabular-nums ${
                  delta.positive === true
                    ? 'text-[var(--semantic-success-text)]'
                    : delta.positive === false
                      ? 'text-[var(--semantic-danger-text)]'
                      : 'text-[var(--text-muted)]'
                }`}
              >
                {delta.text}
              </span>
            )}
            {subtext && <span className="text-[var(--text-muted)]">{subtext}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

export function TabSectionHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-[19px] font-semibold tracking-tight text-[var(--text-primary)]">
          {title}
        </h2>
        <p className="mt-0.5 text-[13.5px] text-[var(--text-muted)]">{description}</p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      className="inline-flex rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1"
      role="tablist"
      aria-label={ariaLabel}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`rounded-[var(--radius-sm)] px-3 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
              active
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function DataNote({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] px-4 py-2.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
      <Info
        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-brand-icon)]"
        aria-hidden="true"
      />
      <span>{text}</span>
    </div>
  );
}

export function ExportActionButton({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="planner-btn planner-btn-secondary py-1.5 px-3 text-[12px]"
    >
      <Download className="h-3.5 w-3.5 text-[var(--accent-brand-icon)]" aria-hidden="true" />
      {label}
    </button>
  );
}

export function LinearProgressBar({
  percent,
  color = CHART_COLORS.lavender,
  heightClass = 'h-1.5',
}: {
  percent: number;
  color?: string;
  heightClass?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  return (
    <div className={`${heightClass} w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]`}>
      <div
        className="dashboard-bar-fill h-full rounded-full"
        style={{ width: `${clamped}%`, backgroundColor: color }}
      />
    </div>
  );
}

export {
  computeCompositeProductivityScore,
  type ProductivityScoreComponent,
  type ProductivityScoreResult,
} from '../../utils/reportInsightsUtils';

export type TriggerExportFn = (label: string, payload: CsvExportPayload) => void;
