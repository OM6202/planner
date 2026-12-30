import React from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Clock,
  Flame,
  GraduationCap,
  HeartPulse,
  LayoutDashboard,
  Loader2,
  LogOut,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Plane,
  Settings,
  Sparkles,
  Sprout,
  StickyNote,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import type { ModuleId } from '../../types/planner';
import { NAV_ITEMS, USER_AVATAR_URL } from '../../data/seedData';
import { usePlanner } from '../../context/PlannerContext';
import { useAuth } from '../../context/AuthContext';

const MODULE_ICONS: Record<ModuleId, React.ElementType> = {
  dashboard: LayoutDashboard,
  calendar: CalendarDays,
  assistant: Sparkles,
  'daily-planner': Clock,
  tasks: CheckSquare,
  goals: Target,
  habits: Flame,
  study: GraduationCap,
  health: HeartPulse,
  reading: BookOpen,
  garden: Sprout,
  notes: StickyNote,
  journal: NotebookPen,
  finance: Wallet,
  travel: Plane,
  statistics: BarChart3,
  settings: Settings,
};

const SECTIONS: Array<'Overview' | 'Planning' | 'Wellbeing' | 'Workspace'> = [
  'Overview',
  'Planning',
  'Wellbeing',
  'Workspace',
];

export function Sidebar({
  activeModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: {
  activeModule: ModuleId;
  onSelectModule: (module: ModuleId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { state } = usePlanner();
  const { user, signOut, signingOut } = useAuth();
  const [avatarError, setAvatarError] = React.useState(false);

  const renderContent = (isMobileDrawer: boolean) => {
    const isNarrow = collapsed && !isMobileDrawer;

    return (
      <div className="flex h-full flex-col bg-[var(--bg-sidebar)] text-[var(--text-primary)]">
        {/* Brand Row */}
        <div
          className={`flex h-[var(--space-topbar-h)] shrink-0 items-center border-b border-[var(--border-hairline)] ${
            isNarrow ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onSelectModule('dashboard');
              onCloseMobile();
            }}
            className="flex shrink-0 items-center gap-2.5 rounded-[var(--radius-md)] text-left whitespace-nowrap active:scale-[0.985]"
            title="MY 2027 – Life Planner"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]">
              <span className="font-display text-[13px] font-bold tracking-tight">27</span>
            </div>
            {!isNarrow && (
              <span className="font-display text-[15px] font-bold tracking-tight text-[var(--text-primary)]">
                MY 2027
              </span>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            !isNarrow && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed on desktop */}
        {!isMobileDrawer && isNarrow && (
          <div className="flex justify-center border-b border-[var(--border-hairline)] py-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Navigation Sections */}
        <nav
          className={`flex-1 overflow-y-auto py-4 ${isNarrow ? 'px-2' : 'px-3'}`}
          aria-label="Main navigation"
        >
          {SECTIONS.map((section, sectionIdx) => {
            const items = NAV_ITEMS.filter((item) => item.section === section);
            return (
              <div
                key={section}
                className={`${
                  sectionIdx > 0 && isNarrow
                    ? 'mt-3 border-t border-[var(--divider)] pt-3'
                    : sectionIdx > 0
                      ? 'mt-5'
                      : ''
                }`}
              >
                {!isNarrow && (
                  <p className="mb-1.5 px-3 text-[11px] font-medium text-[var(--text-muted)]">
                    {section}
                  </p>
                )}
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = MODULE_ICONS[item.id];
                    const isActive = activeModule === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectModule(item.id);
                            onCloseMobile();
                          }}
                          title={isNarrow ? item.label : undefined}
                          aria-label={isNarrow ? item.label : undefined}
                          aria-current={isActive ? 'page' : undefined}
                          className={`group relative flex w-full items-center rounded-[var(--radius-md)] text-[13.5px] font-medium transition-colors duration-[var(--duration-fast)] active:scale-[0.985] whitespace-nowrap ${
                            isNarrow ? 'justify-center p-2.5' : 'gap-3 px-3 py-2'
                          } ${
                            isActive
                              ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand-text)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Icon
                            className={`h-[18px] w-[18px] shrink-0 transition-colors duration-[var(--duration-fast)] ${
                              isActive
                                ? 'text-[var(--accent-brand-icon)]'
                                : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
                            }`}
                          />
                          {!isNarrow && <span className="truncate">{item.label}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* User Footer */}
        <div
          className={`shrink-0 border-t border-[var(--border-hairline)] p-3 ${
            isNarrow ? 'flex flex-col items-center gap-1.5' : 'flex items-center gap-1'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onSelectModule('settings');
              onCloseMobile();
            }}
            title={isNarrow ? `${state.userName} · Settings` : undefined}
            aria-label={isNarrow ? `${state.userName} settings` : undefined}
            className={`flex min-w-0 flex-1 items-center rounded-[var(--radius-md)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--bg-hover)] ${
              isNarrow ? 'justify-center p-1.5' : 'gap-2.5 px-2 py-2 text-left'
            }`}
          >
            {!avatarError ? (
              <img
                src={USER_AVATAR_URL}
                alt={`${state.userName} portrait`}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="h-9 w-9 shrink-0 rounded-full border border-[var(--border-hairline)] object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--accent-brand-border)] bg-[var(--accent-brand-soft)] font-display text-[13px] font-semibold text-[var(--accent-brand-text)]">
                {(state.userName || 'M').slice(0, 1).toUpperCase()}
              </div>
            )}
            {!isNarrow && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                  {state.userName || 'Maya'}
                </p>
                <p className="truncate text-[11.5px] text-[var(--text-muted)]">
                  {user?.email ?? 'Personal workspace'}
                </p>
              </div>
            )}
          </button>

          {user && (
            <button
              type="button"
              disabled={signingOut}
              onClick={() => {
                onCloseMobile();
                void signOut();
              }}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--semantic-danger-soft)] hover:text-[var(--semantic-danger-text)] disabled:opacity-60"
            >
              {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Slim Rail / Expandable Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-[var(--border-hairline)] transition-[width] duration-200 ease-out lg:sticky lg:top-0 lg:block lg:h-screen ${
          collapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[var(--bg-overlay)] backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="fixed inset-y-0 left-0 w-[272px] max-w-[82vw] border-r border-[var(--border-hairline)] shadow-[var(--shadow-modal)]">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
