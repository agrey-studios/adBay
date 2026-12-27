import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { maskEmail } from '../../utils/privacy';
import { uploadMarketplaceFile } from '../../lib/firebase';
import { useMarketplace } from '../../context/MarketplaceContext';
import {
  type DashboardBrandingKey,
  getDashboardBrandingLabel,
  getStoredDashboardAvatar,
  setStoredDashboardAvatar,
} from '../../utils/dashboardBranding';
import { KenyaFlagIcon } from '../common/KenyaFlagIcon';
import { RoleActionButton } from '../common/RoleActionButton';
import { ImageEditorModal } from '../common/ImageEditorModal';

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
  dashboardKey?: DashboardBrandingKey;
  dashboardEntityId?: string;
  portalLogoUrl?: string;
  userAvatarUrl?: string;
  onAvatarUpdated?: (url: string) => Promise<void> | void;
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
  dashboardKey = 'customer',
  dashboardEntityId,
  portalLogoUrl,
  userAvatarUrl,
  onAvatarUpdated,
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
  const { user, userProfile, siteContent, availableRoleOptions, showToast } = useMarketplace();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [localDashboardAvatar, setLocalDashboardAvatar] = useState<string>(() =>
    getStoredDashboardAvatar(user?.uid, dashboardKey, dashboardEntityId)
  );

  useEffect(() => {
    setLocalDashboardAvatar(getStoredDashboardAvatar(user?.uid, dashboardKey, dashboardEntityId));
  }, [user?.uid, dashboardKey, dashboardEntityId]);

  const activeNav = navItems.find((item) => item.id === activeTab) || navItems[0];
  const avatarUrl =
    portalLogoUrl ||
    userAvatarUrl ||
    localDashboardAvatar ||
    userProfile?.photoUrl ||
    user?.photoURL ||
    '';

  const handleDashboardAvatarUpload = (file: File | null) => {
    if (!file || !user) return;
    setPendingAvatarFile(file);
  };

  const commitDashboardAvatarUpload = async (file: File) => {
    if (!user) return;
    setUploadingAvatar(true);
    try {
      const folder = `dashboard-avatars/${user.uid}/${dashboardKey}${dashboardEntityId ? `-${dashboardEntityId}` : ''}`;
      const uploadedUrl = await uploadMarketplaceFile(folder, file);
      setStoredDashboardAvatar(user.uid, dashboardKey, uploadedUrl, dashboardEntityId);
      setLocalDashboardAvatar(uploadedUrl);
      if (onAvatarUpdated) {
        await onAvatarUpdated(uploadedUrl);
      }
      showToast(`${getDashboardBrandingLabel(dashboardKey)} updated`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload image', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };
  const phoneDigits = useMemo(
    () => (siteContent.contactPhone || siteContent.whatsappNumber || '').replace(/[^\d]/g, ''),
    [siteContent.contactPhone, siteContent.whatsappNumber]
  );

  const announcementMessage =
    siteContent.announcementEnabled && siteContent.announcementText
      ? siteContent.announcementText
      : 'Fast nationwide delivery across Kenya · M-Pesa STK Push & Card';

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

  const renderNavList = (collapsed: boolean, onAfterClick?: () => void, isMobile = false) => {
    let lastGroup: string | undefined;
    return navItems.map((item) => {
      const Icon = item.icon;
      const isActive = item.id === activeTab;
      const showGroupHeading = !collapsed && item.group && item.group !== lastGroup;
      if (item.group) lastGroup = item.group;

      return (
        <React.Fragment key={item.id}>
          {showGroupHeading && (
            <div className={`${isMobile ? 'mt-2 mb-0.5' : 'mt-3 mb-1'} px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#666666] first:mt-0 dark:text-[#A3A3A3]`}>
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
            className={`group flex w-full items-center gap-2.5 rounded-[7px] ${
              isMobile
                ? 'h-[36px] min-h-[36px] py-[8px] px-[12px] text-[13px]'
                : 'px-2.5 py-2 text-[12.5px]'
            } text-left transition-colors cursor-pointer ${
              isActive
                ? 'border-l-[3px] border-[#9DFC03] bg-[#171717] font-bold text-white shadow-xs dark:bg-[#262626] dark:text-white'
                : 'border-l-[3px] border-transparent font-medium text-[#171717] hover:bg-white hover:shadow-2xs dark:text-white/80 dark:hover:bg-[#242424] dark:hover:text-white'
            }`}
          >
            <Icon className={`${isMobile ? 'h-[18px] w-[18px]' : 'h-4 w-4'} shrink-0 ${isActive ? 'text-[#9DFC03]' : item.iconColor}`} />
            {!collapsed && (
              <>
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge !== undefined && Number(item.badge) > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                      isActive
                        ? 'bg-[#9DFC03] text-[#171717]'
                        : 'bg-[#171717] text-[#9DFC03] dark:bg-[#9DFC03]/20 dark:text-[#9DFC03]'
                    }`}
                  >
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
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#171717] dark:bg-[#121212] dark:text-white">
      {/* Compact Branded Top Announcement & Support Strip (matches Header Section A) */}
      <div className="bg-[#F3F5F2] dark:bg-[#1E1E1E] text-[#171717] dark:text-white border-b border-[#D4D9D1] dark:border-white/10">
        <div className="w-full px-3 sm:px-5 h-8 flex items-center justify-between gap-3 text-[11px] sm:text-[11.5px]">
          <Link
            to={siteContent.announcementLink || '/deals'}
            className="flex items-center gap-1.5 min-w-0 truncate text-[#171717] dark:text-white/95 hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors font-medium"
          >
            <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
            <span className="truncate">{announcementMessage}</span>
          </Link>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0 text-[#333333] dark:text-white/85">
            <a
              href={`https://wa.me/${phoneDigits}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors whitespace-nowrap"
              title="WhatsApp & SMS support"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
              <span className="hidden sm:inline tabular-nums">{siteContent.contactPhone}</span>
            </a>
            <Link
              to="/page/contact-us"
              className="hidden sm:inline-flex items-center gap-1 hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors whitespace-nowrap"
            >
              <Headphones className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
              <span>Support</span>
            </Link>
            <a
              href={`mailto:${siteContent.contactEmail}`}
              className="hidden xl:inline text-[#525252] dark:text-white/75 hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors whitespace-nowrap"
            >
              {siteContent.contactEmail}
            </a>
          </div>
        </div>
      </div>

      {/* Sticky Branded Dashboard Header (matches Header Section B) */}
      <header className="sticky top-0 z-40 flex h-[60px] items-center justify-between gap-2.5 sm:gap-3 border-b border-[#E5E8E3] bg-white px-3 sm:px-5 shadow-2xs dark:border-white/10 dark:bg-[#141414]">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#171717]/70 bg-[#F3F5F2] text-[#171717] hover:bg-[#E7EBE5] lg:hidden dark:border-white/25 dark:bg-[#222222] dark:text-white dark:hover:bg-[#2C2C2C] cursor-pointer shrink-0"
            aria-label="Toggle dashboard menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <Link
            to="/"
            aria-label="Bonlee Home"
            className="inline-flex shrink-0 items-center gap-1.5 group"
          >
            <span className="font-display font-black text-[20px] sm:text-[23px] tracking-tight text-[#171717] dark:text-white leading-none whitespace-nowrap">
              Bonlee
            </span>
            <KenyaFlagIcon className="w-[17px] h-[17px] sm:w-[19px] sm:h-[19px] shrink-0 translate-y-[1px]" />
          </Link>

          <span className="hidden h-5 w-px bg-[#171717]/20 sm:inline-block dark:bg-white/20 shrink-0" />

          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-[6px] bg-[#171717] text-[#9DFC03] text-[11px] font-bold tracking-tight whitespace-nowrap shrink-0 dark:bg-[#9DFC03]/15 dark:border dark:border-[#9DFC03]/30">
            {portalTitle}
          </span>

          <div className="hidden lg:flex min-w-0 items-center gap-1.5 pl-1">
            {activeNav && (
              <activeNav.icon className={`h-4 w-4 shrink-0 ${activeNav.iconColor}`} />
            )}
            <h1 className="truncate text-[13.5px] font-semibold text-[#171717] dark:text-white">
              {activeNav?.label || portalTitle}
            </h1>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {headerExtra}

          <Link
            to="/shop"
            className="inline-flex items-center gap-1.5 h-9 px-2.5 sm:px-3.5 rounded-[8px] border border-[#171717] bg-[#171717] hover:bg-[#262626] text-white text-[12px] font-bold transition-colors whitespace-nowrap shrink-0 dark:border-white/25 dark:bg-[#222222] dark:hover:bg-[#2E2E2E]"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-[#9DFC03]" />
            <span className="hidden sm:inline">Go to Shop</span>
          </Link>

          {/* Round User Profile Avatar + Right Text Menu Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              aria-label="Open account menu"
              className={`inline-flex items-center gap-2 h-9 pl-0.5 pr-2 rounded-full border transition-colors whitespace-nowrap cursor-pointer ${
                profileOpen
                  ? 'bg-[#171717] border-[#171717] text-white'
                  : 'bg-[#F3F5F2]/70 border-[#171717]/70 hover:bg-[#E7EBE5] dark:bg-[#222222] dark:border-white/25 dark:hover:bg-[#2C2C2C] text-[#171717] dark:text-white'
              }`}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={userDisplayName || 'User avatar'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover bg-[#F3F5F2] dark:bg-[#242424] ring-2 ring-[#9DFC03]/70 shrink-0"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-[#9DFC03] text-[#171717] text-[12px] font-extrabold flex items-center justify-center ring-2 ring-[#171717]/10 dark:ring-white/15 shrink-0">
                  {(userDisplayName || 'U').slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden md:flex flex-col items-start leading-tight text-left">
                <span
                  className={`text-[9.5px] font-medium ${
                    profileOpen ? 'text-white/70' : 'text-[#666666] dark:text-[#A3A3A3]'
                  }`}
                >
                  {roleLabel ? roleLabel.split(' · ')[0] : 'Account'}
                </span>
                <span className="max-w-[100px] truncate text-[11.5px] font-bold" title={userDisplayName}>
                  {(userDisplayName || 'Account').trim().split(/\s+/)[0]}
                </span>
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                  profileOpen ? 'rotate-180 text-[#9DFC03]' : 'text-[#666666] dark:text-[#A3A3A3]'
                }`}
              />
            </button>

            {profileOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setProfileOpen(false)}
                />
                <div className="absolute right-0 z-50 mt-2 w-64 rounded-[10px] border border-[#E2E6E0] bg-white py-1.5 shadow-2xl overflow-hidden dark:border-white/10 dark:bg-[#1E1E1E]">
                  <div className="-mt-1.5 mb-1 bg-[#171717] px-3.5 py-2.5 text-white flex items-center gap-2.5">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={userDisplayName || portalTitle}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover ring-2 ring-[#9DFC03]/70 shrink-0 bg-[#262626]"
                      />
                    ) : (
                      <span className="w-10 h-10 rounded-full bg-[#9DFC03] text-[#171717] text-[13px] font-black flex items-center justify-center shrink-0">
                        {(userDisplayName || portalTitle || 'U').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-bold">{userDisplayName}</div>
                      {userEmail && (
                        <div className="truncate text-[11px] text-white/75 whitespace-nowrap">
                          {maskEmail(userEmail)}
                        </div>
                      )}
                      {roleLabel && (
                        <div className="mt-1 inline-block rounded bg-[#9DFC03]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9DFC03]">
                          {roleLabel}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="px-3 py-1.5 empty:hidden">
                    <RoleActionButton onNavigate={() => setProfileOpen(false)} />
                  </div>

                  {user && (
                    <label className="flex w-full items-center gap-2.5 px-3.5 py-2 text-[12px] font-medium text-[#171717] hover:bg-[#F3F5F2] dark:text-white dark:hover:bg-[#2A2A2A] cursor-pointer">
                      <Camera className="h-4 w-4 text-emerald-600 dark:text-[#9DFC03]" />
                      <span className="truncate">
                        {uploadingAvatar
                          ? 'Uploading...'
                          : `Change ${getDashboardBrandingLabel(dashboardKey)}`}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingAvatar}
                        className="hidden"
                        onChange={(e) => {
                          void handleDashboardAvatarUpload(e.target.files?.[0] || null);
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                  )}

                  <div className="flex flex-col gap-[4px] md:gap-0">
                    <Link
                      to="/"
                      onClick={() => setProfileOpen(false)}
                      className="flex w-full items-center gap-2.5 h-[36px] min-h-[36px] px-[12px] py-[8px] text-[13px] md:h-auto md:min-h-0 md:px-3.5 md:py-2 md:text-[12px] text-[#171717] hover:bg-[#F3F5F2] dark:text-white dark:hover:bg-[#2A2A2A]"
                    >
                      <Home className="h-[18px] w-[18px] md:h-4 md:w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                      View Storefront
                    </Link>

                    {availableRoleOptions.length <= 1 && (
                      <Link
                        to="/account"
                        onClick={() => setProfileOpen(false)}
                        className="flex w-full items-center gap-2.5 h-[36px] min-h-[36px] px-[12px] py-[8px] text-[13px] md:h-auto md:min-h-0 md:px-3.5 md:py-2 md:text-[12px] text-[#171717] hover:bg-[#F3F5F2] dark:text-white dark:hover:bg-[#2A2A2A]"
                      >
                        <UserIcon className="h-[18px] w-[18px] md:h-4 md:w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        My Account &amp; Orders
                      </Link>
                    )}

                    <Link
                      to="/page/contact-us"
                      onClick={() => setProfileOpen(false)}
                      className="flex w-full items-center gap-2.5 h-[36px] min-h-[36px] px-[12px] py-[8px] text-[13px] md:h-auto md:min-h-0 md:px-3.5 md:py-2 md:text-[12px] text-[#171717] hover:bg-[#F3F5F2] dark:text-white dark:hover:bg-[#2A2A2A]"
                    >
                      <Headphones className="h-[18px] w-[18px] md:h-4 md:w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      Help &amp; Support
                    </Link>

                    <div className="mt-1 border-t border-[#EEF0EC] pt-1 dark:border-white/10">
                      <div className="flex w-full items-center justify-between gap-2 h-[36px] min-h-[36px] px-[12px] py-[8px] text-[13px] md:h-auto md:min-h-0 md:px-3.5 md:py-2 md:text-[12px] text-[#171717] dark:text-white">
                        <span className="flex items-center gap-2.5">
                          <ShieldCheck className="h-[18px] w-[18px] md:h-4 md:w-4 text-emerald-600 dark:text-[#9DFC03] shrink-0" />
                          <span>Confirm Actions</span>
                        </span>
                        <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-[#9DFC03] text-[#171717]">
                          Always ON
                        </span>
                      </div>
                    </div>

                    <div className="my-1 border-t border-[#EEF0EC] dark:border-white/10" />

                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout();
                      }}
                      className="flex w-full items-center gap-2.5 h-[36px] min-h-[36px] px-[12px] py-[8px] text-[13px] md:h-auto md:min-h-0 md:px-3.5 md:py-2 md:text-[12px] text-left font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                    >
                      <LogOut className="h-[18px] w-[18px] md:h-4 md:w-4 shrink-0" />
                      Sign Out
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-[calc(100vh-92px)]">
        {/* Desktop Collapsible Branded Sidebar */}
        <aside
          className={`hidden shrink-0 flex-col border-r border-[#D4D9D1] bg-[#F3F5F2] transition-all duration-150 lg:flex dark:border-white/10 dark:bg-[#1A1A1A] ${
            sidebarCollapsed ? 'w-[60px]' : 'w-[228px]'
          }`}
        >
          {!sidebarCollapsed && sidebarTopSlot && (
            <div className="border-b border-[#D4D9D1] bg-white/70 p-2.5 dark:border-white/10 dark:bg-[#202020]">
              {sidebarTopSlot}
            </div>
          )}

          <nav className="flex-1 space-y-0.5 overflow-y-auto p-2 dark-scrollbar">
            {renderNavList(sidebarCollapsed)}
          </nav>

          <div className="border-t border-[#D4D9D1] p-2 space-y-1 dark:border-white/10">
            <Link
              to="/shop"
              title="Go to Shop"
              className="flex w-full items-center justify-center gap-2 rounded-[7px] bg-[#9DFC03] hover:bg-[#8de600] px-2.5 py-2 text-[12px] font-bold text-[#171717] transition-colors"
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
              {!sidebarCollapsed && <span>Go to Shop</span>}
            </Link>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="flex w-full items-center justify-center gap-2 rounded-[7px] px-2 py-1.5 text-[11.5px] font-medium text-[#666666] hover:bg-white hover:text-[#171717] dark:text-[#A3A3A3] dark:hover:bg-[#242424] dark:hover:text-white cursor-pointer"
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

        {/* Mobile Slide-Over Branded Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/55"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex w-[264px] max-w-[84vw] flex-col border-r border-[#D4D9D1] bg-[#F3F5F2] dark:border-white/10 dark:bg-[#1A1A1A]">
              <div className="flex h-[60px] items-center justify-between border-b border-[#D4D9D1] bg-white px-3.5 dark:border-white/10 dark:bg-[#141414]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-display font-black text-[18px] tracking-tight text-[#171717] dark:text-white">
                    Bonlee
                  </span>
                  <KenyaFlagIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="ml-1 truncate rounded bg-[#171717] px-1.5 py-0.5 text-[10px] font-bold text-[#9DFC03]">
                    {portalTitle}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close dashboard menu"
                  className="rounded-[6px] border border-[#171717]/40 p-1 text-[#171717] hover:bg-[#F3F5F2] dark:border-white/20 dark:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {sidebarTopSlot && (
                <div className="border-b border-[#D4D9D1] bg-white/70 p-2.5 dark:border-white/10 dark:bg-[#202020]">
                  {sidebarTopSlot}
                </div>
              )}
              <nav className="flex-1 flex flex-col gap-[4px] overflow-y-auto p-2 dark-scrollbar">
                {renderNavList(false, () => setMobileMenuOpen(false), true)}
              </nav>
              <div className="border-t border-[#D4D9D1] bg-white p-2.5 space-y-1.5 dark:border-white/10 dark:bg-[#141414]">
                <Link
                  to="/shop"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-[8px] bg-[#9DFC03] hover:bg-[#8de600] px-3 py-2 text-[12px] font-bold text-[#171717]"
                >
                  <ShoppingBag className="h-4 w-4" />
                  <span>Go to Shop</span>
                </Link>
                <Link
                  to="/"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-[8px] border border-[#171717]/60 bg-[#F3F5F2] px-3 py-1.5 text-[12px] font-semibold text-[#171717] dark:border-white/20 dark:bg-[#222222] dark:text-white"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>Website Home</span>
                </Link>
              </div>
            </aside>
          </div>
        )}

        {/* Main Workspace Content + Branded Footer Strip */}
        <div className="min-w-0 flex-1 flex flex-col bg-white dark:bg-[#141414]">
          <main className="min-w-0 flex-1 p-4 sm:p-6">
            {children}
          </main>

          <footer className="border-t border-[#E5E8E3] bg-[#F3F5F2] px-4 sm:px-6 py-3 text-[11.5px] text-[#666666] dark:border-white/10 dark:bg-[#1A1A1A] dark:text-[#A3A3A3]">
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-display font-black text-[13px] text-[#171717] dark:text-white">
                  Bonlee
                </span>
                <KenyaFlagIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="text-[#171717]/30 dark:text-white/20">·</span>
                <span>{portalTitle}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link to="/shop" className="font-semibold text-[#171717] hover:text-[#15803D] dark:text-white dark:hover:text-[#9DFC03]">
                  Go to Shop
                </Link>
                <Link to="/page/contact-us" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">
                  Support
                </Link>
                <a href={`mailto:${siteContent.contactEmail}`} className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">
                  {siteContent.contactEmail}
                </a>
                <a
                  href={`https://wa.me/${phoneDigits}`}
                  target="_blank"
                  rel="noreferrer"
                  className="tabular-nums hover:text-[#15803D] dark:hover:text-[#9DFC03]"
                >
                  {siteContent.contactPhone}
                </a>
              </div>
            </div>
          </footer>
        </div>
      </div>

      <ImageEditorModal
        file={pendingAvatarFile}
        title="Crop Photo / Logo"
        defaultAspect="1:1"
        maxOutputDimension={800}
        onCancel={() => setPendingAvatarFile(null)}
        onConfirm={(editedFile) => {
          setPendingAvatarFile(null);
          void commitDashboardAvatarUpload(editedFile);
        }}
      />
    </div>
  );
}
