import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Download,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  BONLEE_COMMISSION_RATES,
  computeBonleeEscrowBreakdown,
} from '../../lib/bonleeBrand';
import type { Payout, Product, Refund, Seller, Suborder, UserProfile } from '../../types/marketplace';
import { formatKES } from '../../utils/format';

interface BonleeAdminEscrowPanelProps {
  suborders: Suborder[];
  sellers: Seller[];
  products: Product[];
  buyersCount: number;
  refunds: Refund[];
  payouts: Payout[];
  onNavigateTab: (tabId: string) => void;
}

export const BonleeAdminEscrowPanel: React.FC<BonleeAdminEscrowPanelProps> = ({
  suborders,
  sellers,
  products,
  buyersCount,
  refunds,
  payouts,
  onNavigateTab,
}) => {
  const stats = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthStr = now.toISOString().slice(0, 7);

    let salesToday = 0;
    let salesMonth = 0;
    let ordersToday = 0;
    let awaitingDelivery = 0;
    let deliveredAwaitingComplete = 0;
    let moneyHeldInEscrow = 0;
    let readyForSellerPayout = 0;
    let productCommissionEarned = 0;
    let shippingCommissionEarned = 0;
    let commissionEarnedToday = 0;
    let commissionEarnedMonth = 0;
    let expectedProductCommission = 0;
    let expectedShippingCommission = 0;
    let reversedCommission = 0;

    for (const sub of suborders) {
      const d = sub.createdAt;
      const iso =
        typeof d === 'string'
          ? d
          : d && typeof (d as { toDate?: () => Date }).toDate === 'function'
            ? (d as { toDate: () => Date }).toDate().toISOString()
            : '';

      const productAmountKES = Math.max(0, (sub.subtotalKES ?? 0) - (sub.discountKES ?? 0));
      const deliveryFeeKES = Math.max(0, sub.deliveryFeeKES ?? 0);
      const b = computeBonleeEscrowBreakdown({
        productAmountKES,
        deliveryFeeKES,
        productCommissionRate: sub.commissionRate ?? BONLEE_COMMISSION_RATES.productCommissionRate,
        shippingCommissionRate: BONLEE_COMMISSION_RATES.shippingCommissionRate,
      });

      const isCancelledOrReturned = ['Cancelled', 'Returned'].includes(sub.status);
      const isCompleted = ['Delivered', 'Picked by Buyer'].includes(sub.status);

      if (iso.startsWith(todayStr)) {
        ordersToday += 1;
        if (!isCancelledOrReturned) {
          salesToday += b.totalPaidKES;
        }
      }
      if (iso.startsWith(monthStr) && !isCancelledOrReturned) {
        salesMonth += b.totalPaidKES;
      }

      if (isCancelledOrReturned) {
        reversedCommission += b.totalCommissionKES;
        continue;
      }

      if (isCompleted) {
        deliveredAwaitingComplete += 1;
        readyForSellerPayout += b.sellerNetPayoutKES;
        productCommissionEarned += b.productCommissionKES;
        shippingCommissionEarned += b.shippingCommissionKES;
        if (iso.startsWith(todayStr)) commissionEarnedToday += b.totalCommissionKES;
        if (iso.startsWith(monthStr)) commissionEarnedMonth += b.totalCommissionKES;
      } else {
        awaitingDelivery += 1;
        moneyHeldInEscrow += b.totalPaidKES;
        expectedProductCommission += b.productCommissionKES;
        expectedShippingCommission += b.shippingCommissionKES;
      }
    }

    const totalCommissionEarned = productCommissionEarned + shippingCommissionEarned;
    const expectedCommissionTotal = expectedProductCommission + expectedShippingCommission;

    const totalPaidOut = payouts
      .filter((p) => ['paid', 'approved', 'processing'].includes(String(p.status).toLowerCase()))
      .reduce((sum, p) => sum + Math.max(0, Number(p.amountKES || 0)), 0);
    readyForSellerPayout = Math.max(0, readyForSellerPayout - totalPaidOut);

    const openDisputes = refunds.filter((r) =>
      ['requested', 'open', 'pending'].includes(String(r.status || '').toLowerCase())
    ).length;
    const totalRefundsKES = refunds
      .filter((r) => ['approved', 'processed'].includes(String(r.status || '').toLowerCase()))
      .reduce((sum, r) => sum + Math.max(0, Number(r.amountKES || 0)), 0);
    const failedPayouts = payouts.filter((p) => String(p.status).toLowerCase() === 'failed').length;
    const pendingKycSellers = sellers.filter(
      (s) => s.status === 'pending' || s.status === 'under_review'
    ).length;
    const pendingListings = products.filter(
      (p) => p.status === 'pending' || Boolean(p.hasPendingChanges)
    ).length;
    const lowOrOutOfStock = products.filter((p) => p.status === 'active' && p.stock <= 5).length;
    const liveProducts = products.filter((p) => p.status === 'active').length;

    return {
      salesToday,
      salesMonth,
      ordersToday,
      awaitingDelivery,
      deliveredAwaitingComplete,
      moneyHeldInEscrow,
      readyForSellerPayout,
      totalPaidOut,
      productCommissionEarned,
      shippingCommissionEarned,
      totalCommissionEarned,
      commissionEarnedToday,
      commissionEarnedMonth,
      expectedCommissionTotal,
      reversedCommission,
      totalRefundsKES,
      openDisputes,
      failedPayouts,
      pendingKycSellers,
      pendingListings,
      lowOrOutOfStock,
      liveProducts,
    };
  }, [suborders, sellers, products, refunds, payouts]);

  const exportEscrowCsv = () => {
    const header = [
      'Order Number',
      'Seller',
      'Status',
      'Product Amount KES',
      'Delivery Amount KES',
      'Total Paid KES',
      'Product Commission 6% KES',
      'Shipping Commission 6% KES',
      'Total Commission KES',
      'Seller Net Payout KES',
      'Escrow Status',
    ];
    const lines = [
      header.join(','),
      ...suborders.map((sub) => {
        const b = computeBonleeEscrowBreakdown({
          productAmountKES: Math.max(0, (sub.subtotalKES ?? 0) - (sub.discountKES ?? 0)),
          deliveryFeeKES: Math.max(0, sub.deliveryFeeKES ?? 0),
          productCommissionRate: sub.commissionRate ?? BONLEE_COMMISSION_RATES.productCommissionRate,
          shippingCommissionRate: BONLEE_COMMISSION_RATES.shippingCommissionRate,
        });
        const escrow = ['Cancelled', 'Returned'].includes(sub.status)
          ? 'Refunded'
          : ['Delivered', 'Picked by Buyer'].includes(sub.status)
            ? 'Released'
            : 'Held';
        return [
          sub.orderNumber,
          JSON.stringify(sub.sellerName || sub.sellerId),
          sub.status,
          b.productAmountKES,
          b.deliveryFeeKES,
          b.totalPaidKES,
          b.productCommissionKES,
          b.shippingCommissionKES,
          b.totalCommissionKES,
          b.sellerNetPayoutKES,
          escrow,
        ].join(',');
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bonlee-admin-escrow-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const alerts: Array<{ id: string; text: string; tone: 'red' | 'amber'; tab: string; cta: string }> = [];
  if (stats.openDisputes > 0) {
    alerts.push({
      id: 'disputes',
      text: `${stats.openDisputes} open dispute(s) awaiting admin decision — escrow remains frozen.`,
      tone: 'red',
      tab: 'refunds',
      cta: 'Review Disputes',
    });
  }
  if (stats.pendingKycSellers > 0) {
    alerts.push({
      id: 'kyc',
      text: `${stats.pendingKycSellers} seller(s) pending KYC / approval.`,
      tone: 'amber',
      tab: 'sellers',
      cta: 'Review KYC',
    });
  }
  if (stats.pendingListings > 0) {
    alerts.push({
      id: 'listings',
      text: `${stats.pendingListings} listing(s) pending moderation approval.`,
      tone: 'amber',
      tab: 'products',
      cta: 'Moderate',
    });
  }
  if (stats.failedPayouts > 0) {
    alerts.push({
      id: 'payout-fail',
      text: `${stats.failedPayouts} failed seller payout(s) require attention.`,
      tone: 'red',
      tab: 'payouts',
      cta: 'Open Payouts',
    });
  }

  const cards = [
    { label: 'Sales Today', value: formatKES(stats.salesToday), tab: 'orders', accent: 'text-slate-900 dark:text-white' },
    { label: 'Sales This Month', value: formatKES(stats.salesMonth), tab: 'orders', accent: 'text-slate-900 dark:text-white' },
    { label: 'Orders Today', value: String(stats.ordersToday), tab: 'orders', accent: 'text-sky-700 dark:text-sky-400' },
    { label: 'Orders Awaiting Delivery', value: String(stats.awaitingDelivery), tab: 'orders', accent: 'text-slate-900 dark:text-white' },
    { label: 'Delivered Awaiting Complete', value: String(stats.deliveredAwaitingComplete), tab: 'orders', accent: 'text-amber-700 dark:text-amber-400' },
    { label: 'Money Held in Escrow', value: formatKES(stats.moneyHeldInEscrow), tab: 'commissions', accent: 'text-amber-700 dark:text-amber-400' },
    { label: 'Ready for Seller Payout', value: formatKES(stats.readyForSellerPayout), tab: 'payouts', accent: 'text-[#15803D] dark:text-[#4ADE80]' },
    { label: 'Paid Out to Sellers', value: formatKES(stats.totalPaidOut), tab: 'payouts', accent: 'text-slate-900 dark:text-white' },
    { label: 'Commission Earned Today', value: formatKES(stats.commissionEarnedToday), tab: 'commissions', accent: 'text-[#15803D] dark:text-[#4ADE80]' },
    { label: 'Commission Earned Month', value: formatKES(stats.commissionEarnedMonth), tab: 'commissions', accent: 'text-[#15803D] dark:text-[#4ADE80]' },
    { label: 'Commission Earned Total', value: formatKES(stats.totalCommissionEarned), tab: 'commissions', accent: 'text-[#15803D] dark:text-[#4ADE80]' },
    { label: 'Expected Comm (Held)', value: formatKES(stats.expectedCommissionTotal), tab: 'commissions', accent: 'text-amber-700 dark:text-amber-400' },
    { label: 'Product Comm (6%)', value: formatKES(stats.productCommissionEarned), tab: 'commissions', accent: 'text-[#15803D] dark:text-[#4ADE80]' },
    { label: 'Shipping Comm (6%)', value: formatKES(stats.shippingCommissionEarned), tab: 'commissions', accent: 'text-[#15803D] dark:text-[#4ADE80]' },
    { label: 'Reversed Comm (Cancel)', value: formatKES(stats.reversedCommission), tab: 'refunds', accent: 'text-rose-700 dark:text-rose-400' },
    { label: 'Refunds Processed', value: formatKES(stats.totalRefundsKES), tab: 'refunds', accent: 'text-rose-700 dark:text-rose-400' },
    { label: 'Open Disputes', value: String(stats.openDisputes), tab: 'refunds', accent: stats.openDisputes > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white' },
    { label: 'Sellers Pending KYC', value: String(stats.pendingKycSellers), tab: 'sellers', accent: stats.pendingKycSellers > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white' },
    { label: 'Listings Pending', value: String(stats.pendingListings), tab: 'products', accent: stats.pendingListings > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white' },
    { label: 'Low / Out of Stock', value: String(stats.lowOrOutOfStock), tab: 'products', accent: 'text-slate-900 dark:text-white' },
    { label: 'Buyers', value: buyersCount.toLocaleString(), tab: 'customers', accent: 'text-slate-900 dark:text-white' },
    { label: 'Products Live', value: stats.liveProducts.toLocaleString(), tab: 'products', accent: 'text-slate-900 dark:text-white' },
  ];

  return (
    <div className="space-y-3">
      <div className="bg-emerald-50/70 dark:bg-[#15803D]/10 border border-emerald-200 dark:border-[#15803D]/30 rounded-[8px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div className="flex items-center gap-2 text-slate-800 dark:text-white">
          <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
          <span>
            <strong>Bonlee Escrow Control:</strong> Default commission <strong>6% product + 6% shipping</strong> (future orders only). Earned commission counts completed/released orders only; held orders appear separately as Expected Commission.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportEscrowCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-[#181818] text-[#15803D] dark:text-[#4ADE80] font-bold text-[11.5px] cursor-pointer hover:bg-emerald-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Escrow CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] border border-slate-300 dark:border-white/20 bg-white dark:bg-[#181818] text-slate-700 dark:text-white font-bold text-[11.5px] cursor-pointer hover:bg-slate-50"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-[10px]">
        {cards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onNavigateTab(c.tab)}
            className="text-left bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 hover:border-[#15803D]/50 rounded-[8px] p-3 shadow-xs dark:shadow-none transition cursor-pointer"
          >
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3] truncate">{c.label}</p>
            <p className={`text-[16px] font-bold tabular-nums mt-0.5 ${c.accent}`}>{c.value}</p>
          </button>
        ))}
      </div>

      {alerts.length > 0 && (
        <div className="space-y-1.5">
          {alerts.map((a) => (
            <div
              key={a.id}
              className={`rounded-[8px] border px-3 py-2 text-[12px] flex flex-wrap items-center justify-between gap-2 ${
                a.tone === 'red'
                  ? 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300'
                  : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-300'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-medium">
                {a.tone === 'red' ? <ShieldAlert className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                {a.text}
              </span>
              <button
                type="button"
                onClick={() => onNavigateTab(a.tab)}
                className="font-bold underline cursor-pointer text-[11.5px]"
              >
                {a.cta} →
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
