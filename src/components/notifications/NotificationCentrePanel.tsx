import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Lock,
  Trash2,
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import {
  formatRelativeTimeShort,
  groupNotificationsForCentre,
  mapNotificationToCategory,
  type NotificationCentreTab,
  pruneExpiredReadNotifications,
} from '../../lib/notificationsEngine';

interface NotificationCentrePanelProps {
  compact?: boolean;
  onClose?: () => void;
}

const BASE_TABS: Array<{ id: NotificationCentreTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'orders', label: 'Orders' },
  { id: 'products', label: 'Products' },
  { id: 'account', label: 'Account' },
];

export function NotificationCentrePanel({
  compact = false,
  onClose,
}: NotificationCentrePanelProps) {
  const navigate = useNavigate();
  const {
    user,
    isAdmin,
    hasSellerPortalAccess,
    sellerStatusState,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearReadNotifications,
  } = useMarketplace();

  const [activeTab, setActiveTab] = useState<NotificationCentreTab>('all');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const showSellerTab = Boolean(
    isAdmin || hasSellerPortalAccess || sellerStatusState.sellerStatus === 'approved_live'
  );

  const tabs = useMemo(
    () => (showSellerTab ? [...BASE_TABS, { id: 'seller' as const, label: 'Seller' }] : BASE_TABS),
    [showSellerTab]
  );

  const filteredGrouped = useMemo(() => {
    const retained = pruneExpiredReadNotifications(notifications);
    const byTab =
      activeTab === 'all'
        ? retained
        : retained.filter((n) => mapNotificationToCategory(n) === activeTab);
    return groupNotificationsForCentre(byTab);
  }, [notifications, activeTab]);

  const visibleItems = compact ? filteredGrouped.slice(0, 10) : filteredGrouped;
  const hasReadItems = notifications.some((n) => n.read);

  if (!user) {
    return (
      <div className={compact ? 'p-4 text-center space-y-2.5' : 'bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-6 text-center space-y-3'}>
        <div className="w-9 h-9 rounded-full bg-[#F3F5F2] dark:bg-[#242424] border border-[#E5E7EB] dark:border-white/10 flex items-center justify-center mx-auto">
          <Lock className="w-4 h-4 text-[#15803D] dark:text-[#9DFC03]" />
        </div>
        <div className="space-y-1">
          <p className="text-[12.5px] font-bold text-[#171717] dark:text-white">
            Sign in to view notifications
          </p>
          <p className="text-[11.5px] text-[#666666] dark:text-[#A3A3A3]">
            Order updates, pickup codes, price drops, and security alerts appear here once you sign in.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onClose?.();
            navigate('/auth');
          }}
          className="h-[32px] px-4 rounded-full bg-[#171717] hover:bg-[#262626] text-[#9DFC03] text-[12px] font-bold cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      className={
        compact
          ? 'bg-white dark:bg-[#1E1E1E]'
          : 'bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] overflow-hidden shadow-xs dark:shadow-none'
      }
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-[#171717] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bell className="w-3.5 h-3.5 text-[#9DFC03] shrink-0" />
          <span className="text-[12.5px] font-bold truncate">Notifications</span>
          {unreadNotificationCount > 0 && (
            <span className="text-[11px] text-[#9DFC03] font-semibold tabular-nums shrink-0">
              {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount} unread
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {unreadNotificationCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9DFC03] hover:underline whitespace-nowrap cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
          {hasReadItems && (
            <button
              type="button"
              onClick={clearReadNotifications}
              className="text-[11px] font-semibold text-white/75 hover:text-white hover:underline whitespace-nowrap cursor-pointer"
            >
              Clear read
            </button>
          )}
        </div>
      </div>

      {/* Category tabs */}
      <div
        role="tablist"
        aria-label="Notification categories"
        className="flex items-center gap-1 px-2.5 py-1.5 bg-[#F3F5F2] dark:bg-[#141414] border-b border-[#E5E7EB] dark:border-white/10 overflow-x-auto no-scrollbar"
      >
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-[#171717] text-[#9DFC03]'
                  : 'text-[#555555] dark:text-[#B3B3B3] hover:bg-white dark:hover:bg-[#242424]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* List */}
      <div
        className={`${
          compact ? 'max-h-72 overflow-y-auto dark-scrollbar' : ''
        } divide-y divide-[#EEF0EC] dark:divide-white/10`}
      >
        {visibleItems.length === 0 ? (
          <div className="p-6 text-center space-y-1">
            <p className="text-[12.5px] font-semibold text-[#171717] dark:text-white">
              No notifications yet
            </p>
            <p className="text-[11.5px] text-[#666666] dark:text-[#A3A3A3]">
              Order updates, pickup alerts, price drops, and security notices appear here.
            </p>
          </div>
        ) : (
          visibleItems.map((group) => {
            if (group.isGroup) {
              const expanded = Boolean(expandedGroups[group.id]);
              return (
                <div
                  key={group.id}
                  className={group.read ? 'opacity-70' : 'bg-[#9DFC03]/10'}
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] transition-colors flex items-start gap-2.5 cursor-pointer"
                  >
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        group.read ? 'bg-transparent' : 'bg-[#15803D] dark:bg-[#9DFC03]'
                      }`}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12px] font-bold text-[#171717] dark:text-white truncate">
                          {group.title}
                        </p>
                        <span className="text-[10.5px] text-[#666666] dark:text-[#A3A3A3] shrink-0">
                          {formatRelativeTimeShort(group.createdAtMs)}
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[#666666] dark:text-[#A3A3A3] line-clamp-1">
                        {group.body}
                      </p>
                    </div>
                    {expanded ? (
                      <ChevronUp className="w-4 h-4 text-[#666666] shrink-0 mt-0.5" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#666666] shrink-0 mt-0.5" />
                    )}
                  </button>
                  {expanded && (
                    <div className="bg-[#F9FAFB] dark:bg-[#141414] divide-y divide-[#EEF0EC] dark:divide-white/5 pl-7">
                      {group.items.map((sub) => (
                        <div
                          key={sub.id}
                          className="flex items-start justify-between gap-2 px-3 py-2 text-left"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              markNotificationRead(sub.id);
                              onClose?.();
                              if (sub.link) navigate(sub.link);
                            }}
                            className="min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <p className="text-[11.5px] font-semibold text-[#171717] dark:text-white truncate">
                              {sub.title}
                            </p>
                            <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3] line-clamp-2">
                              {sub.body}
                            </p>
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteNotification(sub.id)}
                            aria-label="Delete notification"
                            className="p-1 text-[#666666] hover:text-red-600 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            const n = group.items[0];
            return (
              <div
                key={n.id}
                className={`flex items-start gap-2 px-3.5 py-2.5 hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] transition-colors ${
                  n.read ? 'opacity-70' : 'bg-[#9DFC03]/10'
                }`}
              >
                <span
                  className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                    n.read ? 'bg-transparent' : 'bg-[#15803D] dark:bg-[#9DFC03]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    markNotificationRead(n.id);
                    onClose?.();
                    if (n.link) navigate(n.link);
                  }}
                  className="min-w-0 flex-1 text-left space-y-0.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold text-[#171717] dark:text-white truncate">
                      {n.title}
                    </p>
                    <span className="text-[10.5px] text-[#666666] dark:text-[#A3A3A3] shrink-0">
                      {formatRelativeTimeShort(n.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-[#666666] dark:text-[#A3A3A3] line-clamp-2">
                    {n.body}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => deleteNotification(n.id)}
                  aria-label="Delete notification"
                  title="Delete"
                  className="p-1 text-[#666666] hover:text-red-600 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Footer in compact header popover */}
      {compact && (
        <div className="px-3.5 py-2 border-t border-[#E5E7EB] dark:border-white/10 bg-[#F9FAFB] dark:bg-[#141414] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose?.();
              navigate('/account?tab=notifications');
            }}
            className="text-[11.5px] font-semibold text-[#15803D] dark:text-[#9DFC03] hover:underline cursor-pointer"
          >
            View all notifications
          </button>
          <button
            type="button"
            onClick={() => {
              onClose?.();
              navigate('/account?tab=settings');
            }}
            className="text-[11.5px] font-medium text-[#666666] dark:text-[#A3A3A3] hover:text-[#171717] dark:hover:text-white cursor-pointer"
          >
            Preferences
          </button>
        </div>
      )}
    </div>
  );
}
