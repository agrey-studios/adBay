import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Lock,
  Mail,
  MessageCircle,
  PackageCheck,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { BONLEE_BRAND, buildBonleeWhatsAppUrl } from '../../lib/bonleeBrand';
import type { Suborder } from '../../types/marketplace';

interface BonleeBuyerOverviewStripProps {
  suborders: Suborder[];
  wishlistCount: number;
  addressesCount: number;
  disputesCount: number;
  onOpenTracking: () => void;
  onOpenOrders: () => void;
}

export const BonleeBuyerOverviewStrip: React.FC<BonleeBuyerOverviewStripProps> = ({
  suborders,
  disputesCount,
  onOpenTracking,
  onOpenOrders,
}) => {
  const onTheWay = suborders.filter((s) =>
    ['Pending', 'Confirmed', 'Processing', 'Ready for Pickup', 'In Transit', 'Out for Delivery'].includes(s.status)
  ).length;
  const deliveredConfirm = suborders.filter((s) => s.status === 'Delivered').length;

  const actionCards: Array<{
    key: string;
    label: string;
    actionLabel: string;
    icon: typeof Truck;
    toneClass: string;
    iconClass: string;
    onClick: () => void;
  }> = [];

  if (onTheWay > 0) {
    actionCards.push({
      key: 'on-the-way',
      label: `${onTheWay} ${onTheWay === 1 ? 'order' : 'orders'} on the way`,
      actionLabel: 'Track Orders',
      icon: Truck,
      toneClass: 'bg-white dark:bg-[#181818] border-[#15803D]/35 hover:border-[#15803D]',
      iconClass: 'text-[#15803D] dark:text-[#4ADE80]',
      onClick: onOpenTracking,
    });
  }

  if (deliveredConfirm > 0) {
    actionCards.push({
      key: 'confirm-receipt',
      label: `${deliveredConfirm} delivered`,
      actionLabel: 'Confirm Receipt',
      icon: PackageCheck,
      toneClass: 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40',
      iconClass: 'text-amber-700 dark:text-amber-400',
      onClick: onOpenOrders,
    });
  }

  if (disputesCount > 0) {
    actionCards.push({
      key: 'open-disputes',
      label: `${disputesCount} ${disputesCount === 1 ? 'dispute' : 'disputes'} open`,
      actionLabel: 'View Orders',
      icon: AlertTriangle,
      toneClass: 'bg-red-50/70 dark:bg-red-500/10 border-red-300 dark:border-red-500/40',
      iconClass: 'text-red-600 dark:text-red-400',
      onClick: onOpenOrders,
    });
  }

  return (
    <div className="space-y-2.5">
      {actionCards.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-[7px]">
          {actionCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.key}
                type="button"
                onClick={card.onClick}
                className={`text-left border rounded-[8px] px-3 py-2.5 shadow-xs dark:shadow-none transition flex items-center justify-between gap-2 cursor-pointer ${card.toneClass}`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${card.iconClass}`} />
                  <span className="text-[12.5px] font-bold text-slate-900 dark:text-white truncate">
                    {card.label} — <span className={card.iconClass}>{card.actionLabel}</span>
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] px-3 py-2.5 flex items-center justify-between gap-2 text-[12px]">
          <span className="inline-flex items-center gap-2 text-slate-700 dark:text-[#D4D4D4] font-medium">
            <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
            <span>No action needed</span>
          </span>
          <button
            type="button"
            onClick={onOpenOrders}
            className="text-[11.5px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline cursor-pointer"
          >
            View My Orders
          </button>
        </div>
      )}

      {/* Escrow protection + Quick Actions + Safety warning */}
      <div className="bg-[#E6F4EA]/70 dark:bg-[#15803D]/10 border border-[#15803D]/25 rounded-[8px] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11.5px]">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-[#15803D] dark:text-[#4ADE80]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Buyer Protection: Money held safely by Bonlee</span>
          </div>
          <p className="text-slate-700 dark:text-[#D4D4D4] flex items-center gap-1.5">
            <Lock className="w-3 h-3 shrink-0" />
            <span>
              Pay Bonlee only — never pay sellers directly or share your M-Pesa PIN, password, or OTP.
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenTracking}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white font-semibold cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
            Track Order
          </button>
          <a
            href={buildBonleeWhatsAppUrl('Hello Bonlee Support, I need help with my account/order.')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] bg-[#15803D] text-white font-bold hover:bg-[#166534]"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            WhatsApp
          </a>
          <a
            href={`mailto:${BONLEE_BRAND.email}`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-800 dark:text-white font-semibold"
          >
            <Mail className="w-3.5 h-3.5" />
            Email
          </a>
        </div>
      </div>
    </div>
  );
};
