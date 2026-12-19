import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, PackageCheck, Search, ShieldCheck } from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { Order, PaymentStatus, Suborder, SuborderStatus } from '../../types/marketplace';
import { formatKES, getOrderModeSummary, matchesOrderSearch } from '../../utils/format';
import { maskEmail, maskPhone } from '../../utils/privacy';
import {
  cancelOrReturnSuborderTransaction,
  confirmOrderPaymentAndReleaseShipments,
} from '../../services/orderService';
import type { AdminAuditFn } from './UsersManagementTab';

interface OrdersManagementTabProps {
  orders: Order[];
  suborders: Suborder[];
  liveProductIds: Set<string>;
  actorUid: string;
  actorEmail: string;
  canManage: boolean;
  canEdit: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const ORDER_STATUSES: Order['status'][] = [
  'pending',
  'confirmed',
  'processing',
  'in_transit',
  'delivered',
  'cancelled',
];

const PAYMENT_STATUSES: PaymentStatus[] = [
  'pending',
  'processing',
  'awaiting_verification',
  'paid',
  'failed',
  'cancelled',
  'refunded',
];

const SUBORDER_STATUSES: SuborderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Ready for Pickup',
  'Assigned to Courier',
  'Picked Up',
  'In Transit',
  'Out for Delivery',
  'Arrived at Pickup Station',
  'Delivered',
  'Picked by Buyer',
  'Failed Delivery',
  'Returned',
  'Cancelled',
];

export function OrdersManagementTab({
  orders,
  suborders,
  liveProductIds,
  actorUid,
  actorEmail,
  canManage,
  canEdit,
  logAudit,
  showToast,
}: OrdersManagementTabProps) {
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | Order['status']>('all');
  const [orderPayFilter, setOrderPayFilter] = useState<'all' | PaymentStatus>('all');
  const [subSearch, setSubSearch] = useState('');
  const [subStatusFilter, setSubStatusFilter] = useState<'all' | SuborderStatus>('all');
  const [releasingOrderId, setReleasingOrderId] = useState<string | null>(null);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderPayFilter !== 'all' && o.paymentStatus !== orderPayFilter) return false;
      if (!q) return true;
      return matchesOrderSearch(
        {
          orderNumber: o.orderNumber,
          deliveryCounty: o.deliveryCounty,
          paymentRef: o.paymentRef,
          extraFields: [o.customerName, o.customerEmail, o.customerPhone, o.deliveryTown],
        },
        q
      );
    });
  }, [orders, orderSearch, orderStatusFilter, orderPayFilter]);

  const filteredSuborders = useMemo(() => {
    const q = subSearch.trim();
    return suborders.filter((s) => {
      if (subStatusFilter !== 'all' && s.status !== subStatusFilter) return false;
      if (!q) return true;
      return matchesOrderSearch(
        {
          orderNumber: s.orderNumber,
          sellerName: s.sellerName,
          deliveryCounty: s.deliveryCounty,
          trackingCode: s.trackingCode,
          extraFields: [s.customerName, s.deliveryTown],
        },
        q
      );
    });
  }, [suborders, subSearch, subStatusFilter]);

  const handleConfirmPaymentAndRelease = async (order: Order) => {
    if (!canManage && !canEdit) return;
    setReleasingOrderId(order.id);
    try {
      const releasedCount = await confirmOrderPaymentAndReleaseShipments({
        order,
        verifiedByUid: actorUid,
        verifiedByEmail: actorEmail,
        paymentReference: order.paymentRef || `ADM-${order.orderNumber}`,
      });
      await logAudit(
        'order_payment_verified_and_shipments_released',
        'orders',
        order.id,
        `Verified payment for ${order.orderNumber}; released ${releasedCount} independent seller shipment(s).`
      );
      showToast(`Payment verified & ${releasedCount} shipment(s) released for fulfilment.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to verify payment.', 'error');
    } finally {
      setReleasingOrderId(null);
    }
  };

  const handleUpdateOrderStatus = async (order: Order, nextStatus: Order['status']) => {
    if (!canManage && !canEdit) return;
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAudit('order_status_updated', 'orders', order.id, `${order.orderNumber} -> ${nextStatus}`);
      showToast(`Order ${order.orderNumber} updated to ${nextStatus}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleAdminSuborderRefundCancel = async (
    sub: Suborder,
    targetStatus: 'Cancelled' | 'Returned'
  ) => {
    if (!canManage) return;
    try {
      await cancelOrReturnSuborderTransaction({
        suborder: sub,
        targetStatus,
        actorId: actorUid,
        liveProductIds,
        restoreStock: true,
      });
      await logAudit(
        `suborder_${targetStatus.toLowerCase()}`,
        'suborders',
        sub.id,
        `${sub.orderNumber} (${sub.sellerName}) -> ${targetStatus}`
      );
      showToast(`Suborder marked ${targetStatus} and stock restored.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update suborder.', 'error');
    }
  };

  return (
    <div className="space-y-4 text-[13px]">
      {/* Parent Customer Orders & Prepaid Release Gate */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Parent Marketplace Orders &amp; Prepaid Fulfilment Gate ({filteredOrders.length})</span>
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
              All orders are prepaid (M-Pesa / Card). Independent seller shipments remain held until payment is verified.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order #, buyer, county..."
                className="h-8 pl-8 pr-2.5 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-[12px]"
              />
            </div>
            <select
              value={orderPayFilter}
              onChange={(e) => setOrderPayFilter(e.target.value as 'all' | PaymentStatus)}
              className="h-8 px-2 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-[12px]"
            >
              <option value="all">All Payments</option>
              {PAYMENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              value={orderStatusFilter}
              onChange={(e) => setOrderStatusFilter(e.target.value as 'all' | Order['status'])}
              className="h-8 px-2 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-[12px]"
            >
              <option value="all">All Statuses</option>
              {ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3] py-4">
            No parent orders match the current filter.
          </p>
        ) : (
          <div className="space-y-2">
            {filteredOrders.map((o) => {
              const isPaid = o.paymentStatus === 'paid';
              const childSubs = suborders.filter((s) => s.orderId === o.id);
              const expanded = expandedOrderId === o.id;
              return (
                <div
                  key={o.id}
                  className="p-3 rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {o.orderNumber}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10.5px] font-bold uppercase ${
                            isPaid
                              ? 'bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]'
                              : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          Payment: {o.paymentStatus}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[10.5px] font-semibold uppercase">
                          Order: {o.status}
                        </span>
                      </div>
                      <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                        {o.customerName} ({maskPhone(o.customerPhone)} · {maskEmail(o.customerEmail || '')}) ·{' '}
                        {o.deliveryTown ? `${o.deliveryTown}, ` : ''}
                        {o.deliveryCounty} · {getOrderModeSummary(o).shippingModeLabel} · {getOrderModeSummary(o).carrierLabel}
                      </p>
                      <p className="text-[11.5px] text-slate-500 dark:text-[#8E8E8E]">
                        Products: {formatKES(o.subtotalKES)} · Shipping: {formatKES(o.deliveryFeeKES)} ·{' '}
                        <strong className="text-slate-900 dark:text-white">Total: {formatKES(o.totalKES)}</strong> ·{' '}
                        {childSubs.length} seller shipment(s)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isPaid && (canManage || canEdit) && (
                        <button
                          type="button"
                          disabled={releasingOrderId === o.id}
                          onClick={() => handleConfirmPaymentAndRelease(o)}
                          className="px-3 py-1.5 rounded-[6px] bg-[#9dfc03] hover:bg-[#8de600] disabled:opacity-50 text-[#0F172A] font-bold text-[11.5px] inline-flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>
                            {releasingOrderId === o.id ? 'Releasing...' : 'Verify Payment & Release Shipments'}
                          </span>
                        </button>
                      )}
                      {isPaid && (
                        <span className="px-2.5 py-1 rounded-[6px] bg-emerald-50 dark:bg-[#1DB954]/10 text-[#15803D] dark:text-[#1DB954] font-semibold text-[11px] inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Shipments Released</span>
                        </span>
                      )}
                      {(canManage || canEdit) && (
                        <select
                          aria-label={`Order status for ${o.orderNumber}`}
                          value={o.status}
                          onChange={(e) => handleUpdateOrderStatus(o, e.target.value as Order['status'])}
                          className="h-8 px-2 rounded-[6px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-[11.5px]"
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedOrderId(expanded ? null : o.id)}
                        className="px-2.5 py-1 rounded-[6px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-[11.5px] font-semibold inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{expanded ? 'Hide' : 'Seller Splits'}</span>
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="pt-2 border-t border-slate-200 dark:border-white/10 grid grid-cols-1 md:grid-cols-2 gap-2 items-stretch">
                      {childSubs.map((sub) => (
                        <div
                          key={sub.id}
                          className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[12px]"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 dark:text-white">{sub.sellerName}</span>
                              <span className="font-mono text-[11px] text-slate-500">{sub.trackingCode || sub.id}</span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
                              {sub.items.length} line item(s) · Products: {formatKES(sub.subtotalKES)} · 7% Fee:{' '}
                              {formatKES(sub.commissionKES)} · Delivery: {formatKES(sub.deliveryFeeKES)}
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2 mt-2 border-t border-slate-100 dark:border-white/5">
                            <span className="text-[11px] font-semibold">{sub.status}</span>
                            {canManage && !['Cancelled', 'Returned', 'Delivered', 'Picked by Buyer'].includes(sub.status) && (
                              <button
                                type="button"
                                onClick={() => handleAdminSuborderRefundCancel(sub, 'Cancelled')}
                                className="text-[11px] text-red-600 dark:text-red-400 font-semibold hover:underline"
                              >
                                Cancel &amp; Restore Stock
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Seller Order Splits Summary */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
              Seller Order Splits &amp; Commission Ledger Links ({filteredSuborders.length})
            </h3>
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
              Shipping operations are orchestrated inside the Central Logistics Engine tab.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              value={subSearch}
              onChange={(e) => setSubSearch(e.target.value)}
              placeholder="Search seller, order #, tracking..."
              className="h-8 px-2.5 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-[12px]"
            />
            <select
              value={subStatusFilter}
              onChange={(e) => setSubStatusFilter(e.target.value as 'all' | SuborderStatus)}
              className="h-8 px-2 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-[12px]"
            >
              <option value="all">All Suborder Statuses</option>
              {SUBORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-stretch">
          {filteredSuborders.slice(0, 40).map((s) => (
            <div
              key={s.id}
              className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {s.orderNumber} · {s.sellerName}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[10.5px] font-bold">
                    {s.status}
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
                  {s.deliveryTown ? `${s.deliveryTown}, ` : ''}
                  {s.deliveryCounty} · Product Net: {formatKES(s.sellerEarningKES)} · Delivery Fee: {formatKES(s.deliveryFeeKES)}
                </p>
              </div>
              {canManage && !['Cancelled', 'Returned'].includes(s.status) && (
                <div className="flex justify-end gap-3 pt-2 mt-2 border-t border-slate-200 dark:border-white/10 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleAdminSuborderRefundCancel(s, 'Returned')}
                    className="text-amber-700 dark:text-amber-400 font-semibold hover:underline"
                  >
                    Mark Returned
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdminSuborderRefundCancel(s, 'Cancelled')}
                    className="text-red-600 dark:text-red-400 font-semibold hover:underline"
                  >
                    Cancel Suborder
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
