import React from 'react';
import { X } from 'lucide-react';
import type { PastelColor } from '../../types/planner';
import { PASTEL_STYLES } from '../../data/seedData';

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <section className={`planner-card p-5 sm:p-6 ${className}`}>{children}</section>;
}

export function CardHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-[13px] text-[#7B758A] dark:text-[#8E89A3]">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-center">
      <p className="text-[15px] font-medium text-[#1E1B2E] dark:text-[#F2F0F7]">{title}</p>
      <p className="mt-1 max-w-sm text-[13px] text-[#7B758A] dark:text-[#8E89A3]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-xl bg-[#735BC4] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#6149B0] whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidthClass = 'max-w-md',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  React.useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B2E]/35 p-4 backdrop-blur-[2px] dark:bg-black/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`view-enter max-h-[90vh] w-full ${maxWidthClass} overflow-y-auto rounded-2xl border border-[#E6E2D8] bg-white p-6 shadow-xl dark:border-[#2C2F40] dark:bg-[#1C1E2A]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h3 className="text-[18px] font-semibold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-[#7B758A] transition-colors hover:bg-[#F2F0EA] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const COLOR_OPTIONS: PastelColor[] = ['lavender', 'sky', 'pink', 'mint', 'honey'];

export function PastelColorPicker({
  value,
  onChange,
}: {
  value: PastelColor;
  onChange: (color: PastelColor) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {COLOR_OPTIONS.map((c) => {
        const active = value === c;
        return (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            aria-label={PASTEL_STYLES[c].label}
            title={PASTEL_STYLES[c].label}
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
              active
                ? `${PASTEL_STYLES[c].softBg} ${PASTEL_STYLES[c].softText} ${PASTEL_STYLES[c].borderSoft}`
                : 'border-[#E6E2D8] text-[#5B556B] hover:bg-[#F2F0EA] dark:border-[#2C2F40] dark:text-[#B8B3C8] dark:hover:bg-[#242736]'
            }`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${PASTEL_STYLES[c].dot}`} />
            {PASTEL_STYLES[c].label}
          </button>
        );
      })}
    </div>
  );
}
