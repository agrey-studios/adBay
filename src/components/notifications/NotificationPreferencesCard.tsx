import React, { useEffect, useState } from 'react';
import { Bell, Lock, Moon } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  loadNotificationPreferences,
  type NotificationPreferences,
  type ProductDigestFrequency,
  saveNotificationPreferences,
} from '../../lib/notificationsEngine';

function ToggleRow({
  label,
  description,
  checked,
  locked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  locked?: boolean;
  onChange?: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-white/5 last:border-b-0">
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
          <span>{label}</span>
          {locked && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
        </p>
        {description && (
          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">{description}</p>
        )}
      </div>
      {locked ? (
        <span className="text-[11px] font-semibold text-[#15803D] dark:text-[#9DFC03] shrink-0">
          Always on
        </span>
      ) : (
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={label}
          onClick={() => onChange?.(!checked)}
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            checked ? 'bg-[#15803D]' : 'bg-slate-300 dark:bg-white/20'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
              checked ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      )}
    </div>
  );
}

export function NotificationPreferencesCard() {
  const { user, isAdmin, hasSellerPortalAccess, sellerStatusState, showToast } = useMarketplace();
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);

  useEffect(() => {
    setPrefs(loadNotificationPreferences(user?.uid));
  }, [user?.uid]);

  const showSellerSection = Boolean(
    isAdmin || hasSellerPortalAccess || sellerStatusState.sellerStatus === 'approved_live'
  );

  const update = (next: NotificationPreferences) => {
    setPrefs(next);
    if (user) {
      saveNotificationPreferences(user.uid, next);
      showToast('Notification preferences saved');
    }
  };

  return (
    <section className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 text-[12px] shadow-xs dark:shadow-none">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Bell className="w-4 h-4 text-[#00C853]" />
          <span>Notifications</span>
        </h2>
        <span className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
          Security &amp; order updates stay on
        </span>
      </div>

      {/* Orders */}
      <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] px-3 py-1.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#B3B3B3] pt-1">
          Orders &amp; Delivery
        </p>
        <ToggleRow
          label="In-App Updates"
          description="Order confirmed, preparing, on the way, and arrived."
          checked
          locked
        />
        <ToggleRow
          label="Push Alerts"
          checked={prefs.orders.push}
          onChange={(v) => update({ ...prefs, orders: { ...prefs.orders, push: v } })}
        />
        <ToggleRow
          label="WhatsApp / SMS for Arrived"
          description="Get a quick alert with pickup code or arrival notice."
          checked={prefs.orders.whatsappSmsArrived}
          onChange={(v) =>
            update({ ...prefs, orders: { ...prefs.orders, whatsappSmsArrived: v } })
          }
        />
      </div>

      {/* Products */}
      <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] px-3 py-1.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#B3B3B3] pt-1">
          Products &amp; Saved Items
        </p>
        <ToggleRow
          label="Price Drops &amp; Back in Stock (Push)"
          description="Only when price drops by 5% or more (max once per product per week)."
          checked={prefs.products.push}
          onChange={(v) => update({ ...prefs, products: { ...prefs.products, push: v } })}
        />
        <div className="flex items-center justify-between gap-3 py-2">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-slate-900 dark:text-white">
              Saved Items Email Digest
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
              Groups price drops into one summary email.
            </p>
          </div>
          <select
            value={prefs.products.emailDigest}
            onChange={(e) =>
              update({
                ...prefs,
                products: {
                  ...prefs.products,
                  emailDigest: e.target.value as ProductDigestFrequency,
                },
              })
            }
            className="h-[30px] px-2 rounded-[6px] border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-[12px] text-slate-900 dark:text-white"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="off">Off</option>
          </select>
        </div>
      </div>

      {/* Account & Security */}
      <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] px-3 py-1.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#B3B3B3] pt-1">
          Account &amp; Security
        </p>
        <ToggleRow label="Security Alerts (In-App &amp; Email)" checked locked />
        <ToggleRow
          label="Security Push Alerts"
          checked={prefs.account.push}
          onChange={(v) => update({ ...prefs, account: { ...prefs.account, push: v } })}
        />
      </div>

      {/* Seller Alerts */}
      {showSellerSection && (
        <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] px-3 py-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#B3B3B3] pt-1">
            Seller Alerts
          </p>
          <ToggleRow
            label="New Orders &amp; Shop Alerts (Push)"
            checked={prefs.seller.push}
            onChange={(v) => update({ ...prefs, seller: { ...prefs.seller, push: v } })}
          />
        </div>
      )}

      {/* Promotions */}
      <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] px-3 py-1.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#B3B3B3] pt-1">
          Promotions &amp; Deals (Optional, max 2/week)
        </p>
        <ToggleRow
          label="In-App Deals"
          checked={prefs.promotions.inApp}
          onChange={(v) => update({ ...prefs, promotions: { ...prefs.promotions, inApp: v } })}
        />
        <ToggleRow
          label="Promotions Push"
          checked={prefs.promotions.push}
          onChange={(v) => update({ ...prefs, promotions: { ...prefs.promotions, push: v } })}
        />
        <ToggleRow
          label="Promotions Email"
          checked={prefs.promotions.email}
          onChange={(v) => update({ ...prefs, promotions: { ...prefs.promotions, email: v } })}
        />
      </div>

      {/* Quiet Hours */}
      <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] px-3 py-1.5">
        <ToggleRow
          label="Quiet Hours (22:00 – 07:00)"
          description="Blocks push at night except Arrived &amp; security alerts. Updates still appear silently in Notification Centre."
          checked={prefs.quietHours.enabled}
          onChange={(v) => update({ ...prefs, quietHours: { ...prefs.quietHours, enabled: v } })}
        />
        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#B3B3B3] pb-1">
          <Moon className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03]" />
          <span>Active window: {String(prefs.quietHours.startHour).padStart(2, '0')}:00 to {String(prefs.quietHours.endHour).padStart(2, '0')}:00</span>
        </div>
      </div>
    </section>
  );
}
