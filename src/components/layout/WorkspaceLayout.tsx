import React from 'react';

export type ContainerSize = 'narrow' | 'default' | 'wide';

const CONTAINER_WIDTH_CLASS: Record<ContainerSize, string> = {
  narrow: 'max-w-[860px]',
  default: 'max-w-[1180px]',
  wide: 'max-w-[1280px]',
};

/**
 * Standardized outer page container for consistent horizontal rhythm across modules.
 */
export function PageContainer({
  size = 'wide',
  className = '',
  children,
}: {
  size?: ContainerSize;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`view-enter mx-auto w-full min-w-0 ${CONTAINER_WIDTH_CLASS[size]} space-y-6 ${className}`}>
      {children}
    </div>
  );
}

/**
 * Consistent editorial workspace header with clear title, optional eyebrow/description, and action slot.
 */
export function WorkspaceHeader({
  eyebrow,
  title,
  description,
  action,
  editorial = false,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  editorial?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="font-mono text-[12px] text-[var(--text-muted)] tabular-nums">{eyebrow}</p>
        )}
        <h1
          className={`mt-0.5 text-[28px] font-semibold leading-tight tracking-tight text-[var(--text-primary)] ${
            editorial ? 'font-editorial sm:text-[32px]' : 'font-display font-bold'
          }`}
        >
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/**
 * Vertical rhythm container separating workspace header and primary content blocks.
 */
export function WorkspaceContent({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`min-w-0 space-y-6 ${className}`}>{children}</div>;
}

const GRID_COL_CLASSES: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4',
};

/**
 * Responsive grid helper using consistent workspace gutters.
 */
export function ResponsiveGrid({
  cols = 2,
  className = '',
  children,
}: {
  cols?: 2 | 3 | 4;
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`grid ${GRID_COL_CLASSES[cols]} gap-4 lg:gap-5 ${className}`}>{children}</div>;
}
