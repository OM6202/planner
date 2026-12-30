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
        <h2 className="text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-[13px] leading-snug text-[var(--text-muted)]">{subtitle}</p>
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
  actionVariant = 'primary',
  compact = false,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionVariant?: 'primary' | 'secondary';
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-7' : 'py-10'
      }`}
    >
      <p className="text-[14.5px] font-medium text-[var(--text-primary)]">{title}</p>
      <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-[var(--text-muted)]">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className={`planner-btn mt-4 ${
            actionVariant === 'secondary' ? 'planner-btn-secondary' : 'planner-btn-primary'
          }`}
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`view-enter max-h-[90vh] w-full ${maxWidthClass} overflow-y-auto rounded-[var(--radius-modal)] border border-[var(--border-hairline)] bg-[var(--bg-surface-elevated)] p-6 shadow-[var(--shadow-modal)]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h3 className="text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.97]"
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
            aria-pressed={active}
            className={`flex items-center gap-2 rounded-[var(--radius-md)] border px-3 py-1.5 text-[12px] font-medium transition-colors duration-[var(--duration-fast)] active:scale-[0.98] whitespace-nowrap ${
              active
                ? `${PASTEL_STYLES[c].softBg} ${PASTEL_STYLES[c].softText} ${PASTEL_STYLES[c].borderSoft}`
                : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${PASTEL_STYLES[c].dot}`} aria-hidden="true" />
            {PASTEL_STYLES[c].label}
          </button>
        );
      })}
    </div>
  );
}
