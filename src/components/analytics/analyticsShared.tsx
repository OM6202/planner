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
  gridDark: '#2A2D3E',
  axisLight: '#7B758A',
  axisDark: '#8E89A3',
} as const;

export function getTooltipStyle(isDark: boolean): React.CSSProperties {
  return {
    borderRadius: 12,
    border: `1px solid ${isDark ? '#2C2F40' : '#E6E2D8'}`,
    backgroundColor: isDark ? '#1C1E2A' : '#FFFFFF',
    color: isDark ? '#F2F0F7' : '#1E1B2E',
    fontSize: 12.5,
    boxShadow: isDark
      ? '0 8px 24px rgba(0, 0, 0, 0.35)'
      : '0 8px 24px rgba(30, 27, 46, 0.08)',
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

const TONE_BADGE_CLASSES: Record<ToneVariant, string> = {
  lavender: 'bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]',
  sky: 'bg-[#E5F1FA] text-[#2F6A9E] dark:bg-[#1E2E3F] dark:text-[#98C8F2]',
  mint: 'bg-[#E3F4EC] text-[#257355] dark:bg-[#1D322B] dark:text-[#92DFC0]',
  pink: 'bg-[#FAE8EF] text-[#A13E65] dark:bg-[#382330] dark:text-[#F4B8CE]',
  honey: 'bg-[#F7F0DF] text-[#855F1F] dark:bg-[#332B1F] dark:text-[#EED096]',
  neutral: 'bg-[#F2F0EA] text-[#5B556B] dark:bg-[#242736] dark:text-[#B8B3C8]',
};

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
        <p className="text-[12px] font-medium text-[#7B758A] dark:text-[#8E89A3]">{label}</p>
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${TONE_BADGE_CLASSES[tone]}`}
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div>
        <p className="font-mono text-[22px] font-semibold leading-tight tracking-tight text-[#1E1B2E] tabular-nums sm:text-[24px] dark:text-[#F2F0F7]">
          {value}
        </p>
        {(subtext || delta) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
            {delta && (
              <span
                className={`font-mono font-medium tabular-nums ${
                  delta.positive === true
                    ? 'text-[#257355] dark:text-[#8FE0BE]'
                    : delta.positive === false
                      ? 'text-[#A13E65] dark:text-[#F4B8CE]'
                      : 'text-[#7B758A] dark:text-[#8E89A3]'
                }`}
              >
                {delta.text}
              </span>
            )}
            {subtext && (
              <span className="text-[#7B758A] dark:text-[#8E89A3]">{subtext}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DataNote({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-2xl border border-[#E6E2D8] bg-[#F6F4EE] px-4 py-3 text-[12.5px] leading-relaxed text-[#5B556B] dark:border-[#2C2F40] dark:bg-[#191B26] dark:text-[#B8B3C8]">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#735BC4] dark:text-[#B9A7F8]" />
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
      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E2D8] bg-white px-3 py-1.5 text-[12px] font-medium text-[#1E1B2E] transition-colors hover:bg-[#F2F0EA] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap dark:border-[#2C2F40] dark:bg-[#1C1E2A] dark:text-[#F2F0F7] dark:hover:bg-[#242736]"
    >
      <Download className="h-3.5 w-3.5 text-[#735BC4] dark:text-[#B9A7F8]" />
      {label}
    </button>
  );
}

export function LinearProgressBar({
  percent,
  color = CHART_COLORS.lavender,
  heightClass = 'h-2',
}: {
  percent: number;
  color?: string;
  heightClass?: string;
}) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  return (
    <div className={`${heightClass} w-full overflow-hidden rounded-full bg-[#EFECE4] dark:bg-[#262939]`}>
      <div
        className="h-full rounded-full transition-all duration-300"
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
