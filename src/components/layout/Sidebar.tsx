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
      <div className="flex h-full flex-col bg-[#F4F2EC] text-[#1E1B2E] dark:bg-[#171923] dark:text-[#F2F0F7]">
        {/* Brand Row */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-[#E6E2D8] dark:border-[#2C2F40] ${
            isNarrow ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onSelectModule('dashboard');
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
            title="MY 2027 – Life Planner"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EFEBF9] text-[#5A42A8] dark:bg-[#2A2542] dark:text-[#CFC3FA]">
              <span className="font-display text-[13px] font-bold tracking-tight">27</span>
            </div>
            {!isNarrow && (
              <span className="font-display text-[15px] font-bold tracking-tight text-[#1E1B2E] dark:text-[#F2F0F7]">
                MY 2027
              </span>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#5B556B] hover:bg-[#E8E4DA] dark:text-[#B8B3C8] dark:hover:bg-[#242736]"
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
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7B758A] transition-colors hover:bg-[#E8E4DA] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed on desktop */}
        {!isMobileDrawer && isNarrow && (
          <div className="flex justify-center border-b border-[#E6E2D8] py-2 dark:border-[#2C2F40]">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#7B758A] transition-colors hover:bg-[#E8E4DA] hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:hover:bg-[#242736] dark:hover:text-[#F2F0F7]"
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
          {SECTIONS.map((section) => {
            const items = NAV_ITEMS.filter((item) => item.section === section);
            return (
              <div key={section} className="mb-5 last:mb-0">
                {!isNarrow && (
                  <p className="mb-1.5 px-3 text-[11px] font-medium text-[#7B758A] dark:text-[#8E89A3]">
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
                          aria-current={isActive ? 'page' : undefined}
                          className={`group flex w-full items-center rounded-xl text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap ${
                            isNarrow ? 'justify-center p-2.5' : 'gap-3 px-3 py-2'
                          } ${
                            isActive
                              ? 'bg-[#EFEBF9] text-[#4C3696] dark:bg-[#2A2542] dark:text-[#DCD3FC]'
                              : 'text-[#5B556B] hover:bg-[#EAE7DF] hover:text-[#1E1B2E] dark:text-[#B8B3C8] dark:hover:bg-[#232635] dark:hover:text-[#F2F0F7]'
                          }`}
                        >
                          <Icon
                            className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                              isActive
                                ? 'text-[#735BC4] dark:text-[#B5A3F7]'
                                : 'text-[#7B758A] group-hover:text-[#1E1B2E] dark:text-[#8E89A3] dark:group-hover:text-[#F2F0F7]'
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
          className={`shrink-0 border-t border-[#E6E2D8] p-3 dark:border-[#2C2F40] ${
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
            className={`flex min-w-0 flex-1 items-center rounded-xl transition-colors hover:bg-[#EAE7DF] dark:hover:bg-[#232635] ${
              isNarrow ? 'justify-center p-1.5' : 'gap-2.5 px-2 py-2 text-left'
            }`}
          >
            {!avatarError ? (
              <img
                src={USER_AVATAR_URL}
                alt={`${state.userName} portrait`}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="h-9 w-9 shrink-0 rounded-full border border-[#E6E2D8] object-cover dark:border-[#2C2F40]"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#DDD5F5] bg-[#EFEBF9] font-display text-[13px] font-semibold text-[#5A42A8] dark:border-[#3D3560] dark:bg-[#2A2542] dark:text-[#CFC3FA]">
                {(state.userName || 'M').slice(0, 1).toUpperCase()}
              </div>
            )}
            {!isNarrow && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-[#1E1B2E] dark:text-[#F2F0F7]">
                  {state.userName || 'Maya'}
                </p>
                <p className="truncate text-[11.5px] text-[#7B758A] dark:text-[#8E89A3]">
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
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#7B758A] transition-colors hover:bg-[#FAE8EF] hover:text-[#A13E65] disabled:opacity-60 dark:text-[#8E89A3] dark:hover:bg-[#382330] dark:hover:text-[#F4B8CE]"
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
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-[#E6E2D8] transition-[width] duration-200 ease-out dark:border-[#2C2F40] lg:sticky lg:top-0 lg:block lg:h-screen ${
          collapsed ? 'w-[74px]' : 'w-[252px]'
        }`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[#1E1B2E]/35 backdrop-blur-[2px] dark:bg-black/60"
            onClick={onCloseMobile}
          />
          <aside className="fixed inset-y-0 left-0 w-[272px] max-w-[82vw] border-r border-[#E6E2D8] shadow-xl dark:border-[#2C2F40]">
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
