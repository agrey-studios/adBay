import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  HelpCircle,
  Lock,
  MessageCircle,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Store,
  Truck,
  Wallet,
} from 'lucide-react';
import { BONLEE_POLICY_VERSION } from '../../data/bonleePolicies';
import {
  BONLEE_BRAND,
  BONLEE_COMMISSION_RATES,
  buildBonleeWhatsAppUrl,
  computeBonleeEscrowBreakdown,
} from '../../lib/bonleeBrand';
import type { Payout, Product, Refund, Suborder } from '../../types/marketplace';
import { formatKES } from '../../utils/format';

interface BonleeSellerHomePanelProps {
  suborders: Suborder[];
  products: Product[];
  payouts: Payout[];
  refunds: Refund[];
  sellerRating?: number;
  sellerId?: string;
  kycIncomplete?: boolean;
  onAddProduct: () => void;
  onViewOrders: () => void;
  onViewPayouts: () => void;
  onOpenVerification: () => void;
}

export const BonleeSellerHomePanel: React.FC<BonleeSellerHomePanelProps> = ({
  suborders,
  products,
  payouts,
  refunds,
  sellerRating,
  sellerId,
  kycIncomplete = false,
  onAddProduct,
  onViewOrders,
  onViewPayouts,
  onOpenVerification,
}) => {
  const metrics = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todaysOrders = suborders.filter((s) => {
      const d = s.createdAt;
      if (!d) return false;
      const iso =
        typeof d === 'string'
          ? d
          : typeof (d as { toDate?: () => Date }).toDate === 'function'
            ? (d as { toDate: () => Date }).toDate().toISOString()
            : '';
      return iso.startsWith(todayStr);
    }).length;

    const ordersToDeliver = suborders.filter((s) =>
      ['Pending', 'Confirmed', 'Processing', 'Ready for Pickup', 'In Transit', 'Out for Delivery'].includes(s.status)
    ).length;

    const openDisputes = refunds.filter((r) =>
      ['requested', 'open', 'pending', 'under_review'].includes(String(r.status || '').toLowerCase())
    ).length;

    const failedPayouts = payouts.filter((p) => String(p.status).toLowerCase() === 'failed').length;
    const totalPaidOut = payouts
      .filter((p) => ['paid', 'completed', 'settled'].includes(String(p.status).toLowerCase()))
      .reduce((sum, p) => sum + Math.max(0, Number(p.amountKES || 0)), 0);

    let moneyHeldByBonlee = 0;
    let readyForPayout = 0;

    for (const sub of suborders) {
      if (['Cancelled', 'Returned'].includes(sub.status)) continue;
      const breakdown = computeBonleeEscrowBreakdown({
        productAmountKES: Math.max(0, (sub.subtotalKES ?? 0) - (sub.discountKES ?? 0)),
        deliveryFeeKES: sub.deliveryFeeKES ?? 0,
        productCommissionRate: sub.commissionRate ?? BONLEE_COMMISSION_RATES.productCommissionRate,
        shippingCommissionRate: BONLEE_COMMISSION_RATES.shippingCommissionRate,
      });
      if (['Delivered', 'Picked by Buyer'].includes(sub.status)) {
        readyForPayout += breakdown.sellerNetPayoutKES;
      } else {
        moneyHeldByBonlee += breakdown.totalPaidKES;
      }
    }

    readyForPayout = Math.max(0, readyForPayout - totalPaidOut);

    const productsLive = products.filter((p) => p.status === 'active').length;
    const lowStock = products.filter((p) => p.status === 'active' && p.stock > 0 && p.stock <= 5).length;
    const rejectedProducts = products.filter(
      (p) => Boolean(p.pendingRejectionReason) || p.status === 'suspended'
    ).length;

    return {
      todaysOrders,
      ordersToDeliver,
      moneyHeldByBonlee,
      readyForPayout,
      totalPaidOut,
      productsLive,
      lowStock,
      rejectedProducts,
      openDisputes,
      failedPayouts,
    };
  }, [suborders, products, payouts, refunds]);

  const alerts: Array<{ id: string; label: string; tone: 'amber' | 'red'; action?: () => void; actionLabel?: string }> = [];
  if (kycIncomplete) {
    alerts.push({
      id: 'kyc',
      label: 'KYC incomplete — upload required documents to keep full payouts active.',
      tone: 'amber',
      action: onOpenVerification,
      actionLabel: 'Complete KYC',
    });
  }
  if (metrics.rejectedProducts > 0) {
    alerts.push({
      id: 'rejected',
      label: `${metrics.rejectedProducts} listing(s) rejected — review admin reason and Edit & Resubmit.`,
      tone: 'red',
    });
  }
  if (metrics.lowStock > 0) {
    alerts.push({
      id: 'low-stock',
      label: `${metrics.lowStock} live product(s) running low on stock (5 or fewer left).`,
      tone: 'amber',
    });
  }
  if (metrics.openDisputes > 0) {
    alerts.push({
      id: 'disputes',
      label: `${metrics.openDisputes} open dispute(s) — held funds remain frozen until resolved.`,
      tone: 'red',
    });
  }
  if (metrics.failedPayouts > 0) {
    alerts.push({
      id: 'payout-failed',
      label: `${metrics.failedPayouts} payout(s) failed — verify your M-Pesa or bank details.`,
      tone: 'red',
      action: onViewPayouts,
      actionLabel: 'Fix Payouts',
    });
  }

  const cards = [
    { label: "Today's Orders", value: String(metrics.todaysOrders), accent: 'text-slate-900 dark:text-white' },
    { label: 'Orders to Deliver', value: String(metrics.ordersToDeliver), accent: 'text-sky-700 dark:text-sky-400' },
    { label: 'Money Held by Bonlee', value: formatKES(metrics.moneyHeldByBonlee), accent: 'text-amber-700 dark:text-amber-400' },
    { label: 'Ready for Payout', value: formatKES(metrics.readyForPayout), accent: 'text-[#15803D] dark:text-[#4ADE80]' },
    { label: 'Total Payouts', value: formatKES(metrics.totalPaidOut), accent: 'text-slate-900 dark:text-white' },
    { label: 'Products Live', value: String(metrics.productsLive), accent: 'text-slate-900 dark:text-white' },
    { label: 'Low Stock', value: String(metrics.lowStock), accent: metrics.lowStock > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white' },
    { label: 'Seller Rating', value: sellerRating && sellerRating > 0 ? `${sellerRating.toFixed(1)} / 5` : 'No reviews', accent: 'text-slate-900 dark:text-white' },
    { label: 'Disputes Open', value: String(metrics.openDisputes), accent: metrics.openDisputes > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-900 dark:text-white' },
  ];

  return (
    <div className="space-y-3">
      {/* 9-card Bonlee Seller KPI grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 gap-[10px]">
        {cards.map((c) => (
          <div
            key={c.label}
            className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 shadow-xs dark:shadow-none"
          >
            <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">{c.label}</p>
            <p className={`text-lg font-bold tabular-nums mt-0.5 ${c.accent}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {/* Money Held by Bonlee explanation */}
      <div className="bg-emerald-50/70 dark:bg-[#15803D]/10 border border-emerald-200 dark:border-[#15803D]/30 rounded-[8px] p-3.5 text-[12px] text-slate-700 dark:text-[#D4D4D4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-slate-900 dark:text-white">Money Held by Bonlee:</strong> Buyer paid Bonlee product + delivery. Money is released after the buyer marks the order Complete (with no open dispute), minus{' '}
            <strong>6% product commission</strong> and <strong>6% shipping commission</strong>.
            <span className="block text-[11px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
              Example: Product KES 1,000 + Delivery KES 200 = Buyer pays KES 1,200 · Commission KES 60 + KES 12 = KES 72 · Seller receives <strong>KES 1,128</strong>.
            </span>
          </p>
        </div>
        <Link
          to="/seller-fees"
          target="_blank"
          className="text-[11.5px] font-bold text-[#15803D] dark:text-[#4ADE80] underline whitespace-nowrap shrink-0"
        >
          Fee Schedule →
        </Link>
      </div>

      {/* Alerts */}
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
                {a.label}
              </span>
              {a.action && a.actionLabel && (
                <button
                  type="button"
                  onClick={a.action}
                  className="font-bold underline cursor-pointer text-[11.5px]"
                >
                  {a.actionLabel}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Quick actions */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onAddProduct}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#15803D] hover:bg-[#166534] text-white text-[12px] font-bold cursor-pointer"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          Add Product
        </button>
        <button
          type="button"
          onClick={onViewOrders}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] font-semibold hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
        >
          <Truck className="w-3.5 h-3.5" />
          View Orders
        </button>
        <button
          type="button"
          onClick={onViewPayouts}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] font-semibold hover:bg-slate-50 dark:hover:bg-[#242424] cursor-pointer"
        >
          <Wallet className="w-3.5 h-3.5" />
          Withdraw / Payouts
        </button>
        {sellerId && (
          <Link
            to={`/seller/${sellerId}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] font-semibold hover:bg-slate-50 dark:hover:bg-[#242424]"
          >
            <Store className="w-3.5 h-3.5" />
            Seller Shop
            <ExternalLink className="w-3 h-3 opacity-60" />
          </Link>
        )}
        <a
          href={buildBonleeWhatsAppUrl('Hello Bonlee Seller Support, I need help with my shop.')}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-[#15803D] dark:text-[#4ADE80] text-[12px] font-semibold hover:bg-emerald-100"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          Help WhatsApp
        </a>
      </div>
    </div>
  );
};

interface BonleeSellerOrderBreakdownBarProps {
  suborder: Suborder;
}

export const BonleeSellerOrderBreakdownBar: React.FC<BonleeSellerOrderBreakdownBarProps> = ({
  suborder,
}) => {
  const b = computeBonleeEscrowBreakdown({
    productAmountKES: Math.max(0, (suborder.subtotalKES ?? 0) - (suborder.discountKES ?? 0)),
    deliveryFeeKES: suborder.deliveryFeeKES ?? 0,
    productCommissionRate: suborder.commissionRate ?? BONLEE_COMMISSION_RATES.productCommissionRate,
    shippingCommissionRate: BONLEE_COMMISSION_RATES.shippingCommissionRate,
  });

  const escrowStatus = ['Cancelled', 'Returned'].includes(suborder.status)
    ? 'Refunded'
    : ['Delivered', 'Picked by Buyer'].includes(suborder.status)
      ? 'Released / Eligible'
      : 'Held by Bonlee';

  const badgeCls =
    escrowStatus === 'Refunded'
      ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
      : escrowStatus === 'Released / Eligible'
        ? 'bg-emerald-50 text-[#15803D] border-emerald-200 dark:bg-emerald-500/10 dark:text-[#4ADE80] dark:border-emerald-500/30'
        : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30';

  return (
    <div className="rounded-[6px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] p-2.5 space-y-2 text-[11.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-slate-800 dark:text-slate-100">
          Bonlee Escrow Breakdown ({b.productCommissionRate}% product + {b.shippingCommissionRate}% shipping)
        </span>
        <span className={`px-2 py-0.5 rounded border text-[10.5px] font-bold uppercase ${badgeCls}`}>
          {escrowStatus}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 tabular-nums">
        <div>
          <span className="text-slate-500 dark:text-[#A3A3A3] block">Product</span>
          <span className="font-semibold text-slate-900 dark:text-white">{formatKES(b.productAmountKES)}</span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-[#A3A3A3] block">Delivery</span>
          <span className="font-semibold text-slate-900 dark:text-white">{formatKES(b.deliveryFeeKES)}</span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-[#A3A3A3] block">Paid to Bonlee</span>
          <span className="font-semibold text-slate-900 dark:text-white">{formatKES(b.totalPaidKES)}</span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-[#A3A3A3] block">Product Fee ({b.productCommissionRate}%)</span>
          <span className="font-semibold text-amber-700 dark:text-amber-400">-{formatKES(b.productCommissionKES)}</span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-[#A3A3A3] block">Shipping Fee ({b.shippingCommissionRate}%)</span>
          <span className="font-semibold text-amber-700 dark:text-amber-400">-{formatKES(b.shippingCommissionKES)}</span>
        </div>
        <div>
          <span className="text-slate-500 dark:text-[#A3A3A3] block">Seller Net Payout</span>
          <span className="font-bold text-[#15803D] dark:text-[#4ADE80]">{formatKES(b.sellerNetPayoutKES)}</span>
        </div>
      </div>
      <div className="flex items-start gap-1.5 text-[10.5px] text-slate-500 dark:text-[#A3A3A3] pt-1 border-t border-slate-100 dark:border-white/5">
        <Lock className="w-3 h-3 shrink-0 mt-0.5" />
        <span>
          Buyer contact/address is only for fulfilling this order. Do not market, collect payment, or ask for M-Pesa PIN/OTP outside Bonlee. Only the buyer (or Bonlee Support after a dispute/investigation) can mark an order Complete.
        </span>
      </div>
    </div>
  );
};

interface BonleeSellerPayoutStatementPanelProps {
  suborders: Suborder[];
}

export const BonleeSellerPayoutStatementPanel: React.FC<BonleeSellerPayoutStatementPanelProps> = ({
  suborders,
}) => {
  const rows = useMemo(
    () =>
      suborders.map((sub) => {
        const b = computeBonleeEscrowBreakdown({
          productAmountKES: Math.max(0, (sub.subtotalKES ?? 0) - (sub.discountKES ?? 0)),
          deliveryFeeKES: sub.deliveryFeeKES ?? 0,
          productCommissionRate: sub.commissionRate ?? BONLEE_COMMISSION_RATES.productCommissionRate,
          shippingCommissionRate: BONLEE_COMMISSION_RATES.shippingCommissionRate,
        });
        return {
          sub,
          ...b,
        };
      }),
    [suborders]
  );

  const exportCsv = () => {
    const header = [
      'Order Number',
      'Status',
      'Product Amount KES',
      'Delivery Amount KES',
      'Total Paid to Bonlee KES',
      'Product Commission 6% KES',
      'Shipping Commission 6% KES',
      'Total Commission KES',
      'Seller Net Payout KES',
    ];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.sub.orderNumber,
          r.sub.status,
          r.productAmountKES,
          r.deliveryFeeKES,
          r.totalPaidKES,
          r.productCommissionKES,
          r.shippingCommissionKES,
          r.totalCommissionKES,
          r.sellerNetPayoutKES,
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bonlee-payout-statement-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-3.5 space-y-3 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white">
            Bonlee Payout Statement (6% Product + 6% Shipping)
          </h3>
          <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3]">
            Example: Product KES 1,000 + Delivery KES 200 → Commission KES 72 (KES 60 + KES 12) → Seller receives KES 1,128.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[11.5px] font-bold cursor-pointer hover:bg-slate-100"
        >
          <Download className="w-3.5 h-3.5" />
          Download CSV
        </button>
      </div>

      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11.5px] tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#A3A3A3]">
                <th className="py-1.5 pr-3">Order</th>
                <th className="py-1.5 pr-3">Product</th>
                <th className="py-1.5 pr-3">Delivery</th>
                <th className="py-1.5 pr-3">6% Prod Fee</th>
                <th className="py-1.5 pr-3">6% Ship Fee</th>
                <th className="py-1.5 pr-3">Net Payout</th>
                <th className="py-1.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
              {rows.slice(0, 12).map((r) => (
                <tr key={r.sub.id}>
                  <td className="py-1.5 pr-3 font-mono font-semibold text-slate-900 dark:text-white">
                    {r.sub.orderNumber}
                  </td>
                  <td className="py-1.5 pr-3">{formatKES(r.productAmountKES)}</td>
                  <td className="py-1.5 pr-3">{formatKES(r.deliveryFeeKES)}</td>
                  <td className="py-1.5 pr-3 text-amber-700 dark:text-amber-400">-{formatKES(r.productCommissionKES)}</td>
                  <td className="py-1.5 pr-3 text-amber-700 dark:text-amber-400">-{formatKES(r.shippingCommissionKES)}</td>
                  <td className="py-1.5 pr-3 font-bold text-[#15803D] dark:text-[#4ADE80]">{formatKES(r.sellerNetPayoutKES)}</td>
                  <td className="py-1.5">{r.sub.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-slate-200 dark:border-white/10 text-[11px] text-slate-600 dark:text-[#B3B3B3]">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-white">
          <HelpCircle className="w-3.5 h-3.5" /> Seller Help:
        </span>
        <Link to="/seller-terms" target="_blank" className="hover:underline">Seller Terms</Link>
        <Link to="/seller-fees" target="_blank" className="hover:underline">Seller Fees (6% + 6%)</Link>
        <Link to="/prohibited-items" target="_blank" className="hover:underline">Prohibited Items</Link>
        <Link to="/delivery" target="_blank" className="hover:underline">Delivery</Link>
        <Link to="/dispute-resolution" target="_blank" className="hover:underline">Disputes</Link>
        <a href={`mailto:${BONLEE_BRAND.email}`} className="hover:underline">{BONLEE_BRAND.email}</a>
        <a href={BONLEE_BRAND.whatsappHref} target="_blank" rel="noopener noreferrer" className="text-[#15803D] dark:text-[#4ADE80] font-semibold hover:underline">
          WhatsApp {BONLEE_BRAND.phoneDisplay}
        </a>
        <span className="text-slate-500 dark:text-[#A3A3A3]">
          Policy Version {BONLEE_POLICY_VERSION} — review regularly.
        </span>
      </div>
    </div>
  );
};
