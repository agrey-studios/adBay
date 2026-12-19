import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { useConfirmAction } from '../../context/ConfirmActionContext';

export interface WpPortalNavItem {
  id: string;
  label: string;
  group?: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  badge?: number | string;
}

interface WpPortalShellProps {
  portalTitle: string;
  portalBadgeText?: string;
  navItems: WpPortalNavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  userDisplayName: string;
  userEmail?: string;
  roleLabel?: string;
  onLogout: () => void;
  headerExtra?: React.ReactNode;
  sidebarTopSlot?: React.ReactNode;
  children: React.ReactNode;
}

export function WpPortalShell({
  portalTitle,
  portalBadgeText = 'aB',
  navItems,
  activeTab,
  onSelectTab,
  userDisplayName,
  userEmail,
  roleLabel,
  onLogout,
  headerExtra,
  sidebarTopSlot,
  children,
}: WpPortalShellProps) {
  const { theme, toggleTheme } = useMarketplace();
  const { confirmEnabled, setConfirmEnabled } = useConfirmAction();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const activeNav = navItems.find((item) => item.id === activeTab) || navItems[0];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Build ordered group structure while preserving exact nav order
  const renderNavList = (collapsed: boolean, onAfterClick?: () => void) => {
    let lastGroup: string | undefined;
    return navItems.map((item) => {
      const Icon = item.icon;
      const isActive = item.id === activeTab;
      const showGroupHeading = !collapsed && item.group && item.group !== lastGroup;
      if (item.group) lastGroup = item.group;

      return (
        <React.Fragment key={item.id}>
          {showGroupHeading && (
            <div className="mt-2.5 mb-1 px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#646970] first:mt-0 dark:text-white/40">
              {item.group}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              onSelectTab(item.id);
              onAfterClick?.();
            }}
            title={collapsed ? item.label : undefined}
            className={`group flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-[13px] transition-colors ${
              isActive
                ? 'border-l-[3px] border-[#1DB954] bg-white font-semibold text-[#1D2327] shadow-2xs dark:bg-[#26292C] dark:text-white'
                : 'border-l-[3px] border-transparent font-medium text-[#2C3338] hover:bg-white/80 dark:text-white/80 dark:hover:bg-[#26292C]'
            }`}
          >
            <Icon className={`h-4 w-4 shrink-0 ${item.iconColor}`} />
            {!collapsed && (
              <>
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge !== undefined && Number(item.badge) > 0 && (
                  <span className="rounded bg-[#1DB954]/15 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#0F7B36] dark:bg-[#1DB954]/20 dark:text-[#6EE798]">
                    {item.badge}
                  </span>
                )}
              </>
            )}
          </button>
        </React.Fragment>
      );
    });
  };

  return (
    <div className="min-h-screen bg-[#F0F0F1] text-[#1D2327] dark:bg-[#121315] dark:text-[#F0F0F1]">
      {/* Sticky WordPress-Style Top Admin Bar (52px) */}
      <header className="sticky top-0 z-40 flex h-[52px] items-center justify-between gap-3 border-b border-[#C3C4C7] bg-white px-3 sm:px-4 dark:border-white/10 dark:bg-[#1B1D1F]">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#C3C4C7] bg-[#F6F7F7] text-[#1D2327] lg:hidden dark:border-white/15 dark:bg-[#26292C] dark:text-white"
            aria-label="Toggle portal menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 font-bold text-[#1D2327] dark:text-white"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded bg-[#1DB954] text-xs font-black text-[#051B0C]">
              {portalBadgeText}
            </span>
            <span className="hidden text-sm tracking-tight sm:inline">{portalTitle}</span>
          </Link>

          <span className="hidden h-4 w-px bg-[#DCDCDE] sm:inline-block dark:bg-white/15" />

          <div className="flex min-w-0 items-center gap-2">
            {activeNav && (
              <activeNav.icon className={`hidden h-4 w-4 shrink-0 sm:block ${activeNav.iconColor}`} />
            )}
            <h1 className="truncate text-sm font-semibold text-[#1D2327] dark:text-white">
              {activeNav?.label || portalTitle}
            </h1>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {headerExtra}

          <Link
            to="/"
            className="hidden items-center gap-1.5 rounded border border-[#C3C4C7] bg-[#F6F7F7] px-2.5 py-1.5 text-xs font-medium text-[#1D2327] transition-colors hover:bg-[#EAEBEC] sm:inline-flex dark:border-white/15 dark:bg-[#26292C] dark:text-white/85 dark:hover:bg-white/10"
          >
            <ExternalLink className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            View Website
          </Link>

          {/* User Profile & Settings Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              className="flex items-center gap-2 rounded border border-[#C3C4C7] bg-[#F6F7F7] px-2.5 py-1 text-xs font-medium text-[#1D2327] transition-colors hover:bg-[#EAEBEC] dark:border-white/15 dark:bg-[#26292C] dark:text-white"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1DB954]/20 text-[11px] font-bold text-[#0F7B36] dark:text-[#6EE798]">
                {(userDisplayName || 'U').slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden max-w-[130px] truncate md:inline">{userDisplayName}</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#646970] dark:text-white/60" />
            </button>

            {profileOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setProfileOpen(false)}
                />
                <div className="absolute right-0 z-50 mt-1.5 w-64 rounded border border-[#C3C4C7] bg-white py-1.5 shadow-lg dark:border-white/15 dark:bg-[#1E2022]">
                  <div className="border-b border-[#DCDCDE] px-3 py-2 dark:border-white/10">
                    <div className="truncate text-xs font-bold text-[#1D2327] dark:text-white">
                      {userDisplayName}
                    </div>
                    {userEmail && (
                      <div className="truncate text-[11px] text-[#646970] dark:text-white/60">
                        {userEmail}
                      </div>
                    )}
                    {roleLabel && (
                      <div className="mt-1 inline-block rounded bg-[#1DB954]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#0F7B36] dark:text-[#6EE798]">
                        {roleLabel}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-[#2C3338] hover:bg-[#F6F7F7] dark:text-white/85 dark:hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2">
                      {theme === 'dark' ? (
                        <Sun className="h-3.5 w-3.5 text-amber-500" />
                      ) : (
                        <Moon className="h-3.5 w-3.5 text-indigo-600" />
                      )}
                      {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmEnabled(!confirmEnabled)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-[#2C3338] hover:bg-[#F6F7F7] dark:text-white/85 dark:hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Confirm Before Alterations
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        confirmEnabled
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                          : 'bg-gray-200 text-gray-700 dark:bg-white/10 dark:text-white/60'
                      }`}
                    >
                      {confirmEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <Link
                    to="/"
                    onClick={() => setProfileOpen(false)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-xs text-[#2C3338] hover:bg-[#F6F7F7] sm:hidden dark:text-white/85 dark:hover:bg-white/5"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    View Website
                  </Link>

                  <div className="my-1 border-t border-[#DCDCDE] dark:border-white/10" />

                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-52px)]">
        {/* Desktop Collapsible WordPress Sidebar */}
        <aside
          className={`hidden shrink-0 flex-col border-r border-[#C3C4C7] bg-[#F0F0F1] transition-all duration-150 lg:flex dark:border-white/10 dark:bg-[#1B1D1F] ${
            sidebarCollapsed ? 'w-[56px]' : 'w-[220px]'
          }`}
        >
          {!sidebarCollapsed && sidebarTopSlot && (
            <div className="border-b border-[#DCDCDE] p-2.5 dark:border-white/10">
              {sidebarTopSlot}
            </div>
          )}

          <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
            {renderNavList(sidebarCollapsed)}
          </nav>

          <div className="border-t border-[#DCDCDE] p-2 dark:border-white/10">
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="flex w-full items-center justify-center gap-2 rounded px-2 py-1.5 text-xs font-medium text-[#50575E] hover:bg-white/80 dark:text-white/70 dark:hover:bg-[#26292C]"
              title={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
            >
              {sidebarCollapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <>
                  <ChevronLeft className="h-4 w-4" />
                  <span>Collapse Menu</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Mobile Slide-Over Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex w-[250px] flex-col border-r border-[#C3C4C7] bg-[#F0F0F1] dark:border-white/10 dark:bg-[#1B1D1F]">
              <div className="flex h-[52px] items-center justify-between border-b border-[#DCDCDE] px-3 dark:border-white/10">
                <span className="text-xs font-bold uppercase tracking-wider text-[#50575E] dark:text-white/70">
                  {portalTitle}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded p-1 text-[#50575E] hover:bg-black/5 dark:text-white/70"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {sidebarTopSlot && (
                <div className="border-b border-[#DCDCDE] p-2.5 dark:border-white/10">
                  {sidebarTopSlot}
                </div>
              )}
              <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
                {renderNavList(false, () => setMobileMenuOpen(false))}
              </nav>
            </aside>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="min-w-0 flex-1 bg-white p-4 sm:p-6 dark:bg-[#16181A]">
          {children}
        </main>
      </div>
    </div>
  );
}
