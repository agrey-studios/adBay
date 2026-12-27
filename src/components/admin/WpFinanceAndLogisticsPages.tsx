import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import {
  collection,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { KENYA_COUNTIES, KENYA_COUNTY_TOWNS } from '../../data/kenyaLocations';
import {
  computeWeeklySettlementStatement,
  DEFAULT_SETTLEMENT_DAY,
  getNextMondaySettlementDate,
} from '../../lib/checkoutMath';
import { cancelOrReturnSuborderTransaction } from '../../services/orderService';
import {
  releaseOrderShipmentsOnPaymentVerified,
  reviewPartnerApplication,
  savePickupStation,
} from '../../services/logisticsService';
import {
  CommissionRecord,
  Order,
  PaymentRecord,
  Payout,
  Refund,
  Seller,
  Suborder,
  TransactionRecord,
} from '../../types/marketplace';
import type {
  Courier,
  CourierDocument,
  DeliveryException,
  GpsTrackingRecord,
  LogisticsBranch,
  LogisticsCompany,
  PickupStation,
  Shipment,
} from '../../types/logistics';
import { formatKES, formatTimestamp, matchesOrderSearch } from '../../utils/format';
import { PresetPickupAddressPicker } from '../common/PresetPickupAddressPicker';
import { maskPhone } from '../../utils/privacy';
import { LogisticsNetworkMap } from './LogisticsNetworkMap';
import type { AdminAuditFn } from './UsersManagementTab';
import {
  WpDataTable,
  WpDetailModal,
  WpPageHeader,
} from './WpDataTable';
import { WpStatusText } from './WpMarketplaceTables';

const wpInput =
  'w-full h-[34px] px-2.5 bg-white dark:bg-[#1E1E1E] border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] text-[13px] text-[#1D2327] dark:text-white placeholder-[#646970] focus:outline-none focus:border-[#1DB954]';
const wpLabel = 'block text-[12px] font-semibold text-[#1D2327] dark:text-[#E5E7EB] mb-1';

// ============================================================================
// 1. PAYMENTS & TRANSACTIONS LEDGER PAGE
// ============================================================================
interface WpPaymentsPageProps {
  payments: PaymentRecord[];
  transactions: TransactionRecord[];
  orders: Order[];
  actorUid: string;
  actorEmail: string;
  canManage: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpPaymentsPage({
  payments,
  transactions,
  orders,
  actorUid,
  actorEmail,
  canManage,
  logAudit,
  showToast,
}: WpPaymentsPageProps) {
  const { confirmAction } = useConfirmAction();
  const [subTab, setSubTab] = useState<'payments' | 'transactions'>('payments');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | PaymentRecord['status']>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<'all' | 'mpesa_stk' | 'mpesa_paybill' | 'card'>('all');
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | TransactionRecord['type']>('all');

  const [inspectPayment, setInspectPayment] = useState<PaymentRecord | null>(null);
  const [draftAmount, setDraftAmount] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [busy, setBusy] = useState(false);

  const orderLookup = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of orders) map.set(o.id, o);
    return map;
  }, [orders]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentStatusFilter !== 'all' && p.status !== paymentStatusFilter) return false;
      if (paymentMethodFilter !== 'all' && p.method !== paymentMethodFilter) return false;
      if (q) {
        const ord = orderLookup.get(p.orderId);
        const hay = `${p.id} ${p.orderId} ${ord?.orderNumber || ''} ${ord?.customerName || ''} ${p.reference || ''} ${p.mpesaReceiptNumber || ''} ${p.verificationNote || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, paymentSearch, paymentStatusFilter, paymentMethodFilter, orderLookup]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (txTypeFilter !== 'all' && tx.type !== txTypeFilter) return false;
      if (q) {
        const ord = orderLookup.get(tx.orderId);
        const hay = `${tx.id} ${tx.orderId} ${ord?.orderNumber || ''} ${tx.reference || ''} ${tx.type} ${tx.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, txSearch, txTypeFilter, orderLookup]);

  const openCountercheck = (p: PaymentRecord) => {
    setInspectPayment(p);
    setDraftAmount(String(p.verifiedAmountKES ?? p.amountKES));
    setDraftNote(p.verificationNote ?? '');
  };

  const handleConfirmPayment = async (pay: PaymentRecord, nextStatus: PaymentRecord['status']) => {
    if (!canManage) {
      showToast('Permission denied', 'error');
      return;
    }
    const verifiedAmt = draftAmount.trim() !== '' ? Math.max(0, Number(draftAmount)) : (pay.verifiedAmountKES ?? pay.amountKES);
    const note = draftNote.trim().slice(0, 280);
    const isConfirmedPaid = nextStatus === 'paid' || nextStatus === 'confirmed';
    const targetOrder = orderLookup.get(pay.orderId);
    const nextOrderPaymentStatus = isConfirmedPaid ? 'paid' : nextStatus === 'awaiting_verification' ? 'awaiting_verification' : 'failed';
    const nextOrderStatus = isConfirmedPaid
      ? !targetOrder || targetOrder.status === 'pending'
        ? 'confirmed'
        : targetOrder.status
      : targetOrder?.status || 'pending';

    const confirmed = await confirmAction({
      title: isConfirmedPaid ? 'Verify & Confirm Payment' : `Mark Payment ${nextStatus.replace(/_/g, ' ')}`,
      message: `${isConfirmedPaid ? 'Confirm paid settlement of' : `Set payment status to "${nextStatus}" for`} ${formatKES(Number.isFinite(verifiedAmt) ? verifiedAmt : pay.amountKES)} on order ${targetOrder?.orderNumber || pay.orderId.slice(0, 8)}?`,
      confirmLabel: isConfirmedPaid ? 'Confirm & Release Shipments' : 'Update Payment Status',
      destructive: nextStatus === 'failed',
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      const batch = writeBatch(db);
      const paymentUpdate: Record<string, unknown> = {
        status: isConfirmedPaid ? 'paid' : nextStatus,
        gatewayVerified: isConfirmedPaid,
        verifiedBy: actorUid,
        verifiedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (Number.isFinite(verifiedAmt)) paymentUpdate.verifiedAmountKES = verifiedAmt;
      if (note) paymentUpdate.verificationNote = note;
      batch.update(doc(db, 'payments', pay.id), paymentUpdate);
      batch.update(doc(db, 'orders', pay.orderId), {
        paymentStatus: nextOrderPaymentStatus,
        status: nextOrderStatus,
        updatedAt: serverTimestamp(),
      });

      if (isConfirmedPaid) {
        batch.set(doc(collection(db, 'transactions')), {
          orderId: pay.orderId,
          paymentId: pay.id,
          userId: pay.userId,
          type: 'payment',
          grossAmountKES: pay.amountKES,
          netAmountKES: Number.isFinite(verifiedAmt) ? verifiedAmt : pay.amountKES,
          currency: 'KES',
          status: 'settled',
          reference: (note || pay.mpesaReceiptNumber || pay.reference || pay.id).slice(0, 110),
          createdAt: serverTimestamp(),
        });
        batch.set(doc(collection(db, 'users', pay.userId, 'notifications')), {
          userId: pay.userId,
          title: 'Payment Verified & Confirmed',
          body: `Your payment of ${formatKES(Number.isFinite(verifiedAmt) ? verifiedAmt : pay.amountKES)} for order ${targetOrder?.orderNumber || pay.orderId.slice(0, 8)} has been verified.`,
          type: 'payment',
          link: '/dashboard',
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      if (isConfirmedPaid) {
        await releaseOrderShipmentsOnPaymentVerified({
          orderId: pay.orderId,
          orderNumber: targetOrder?.orderNumber || pay.orderId.slice(0, 8),
          actorUid,
          actorName: actorEmail || 'Admin',
          actorRole: 'admin',
        }).catch(() => {});
      }
      await logAudit('payment_verification', 'payments', pay.id, `Payment -> ${isConfirmedPaid ? 'paid' : nextStatus}`);
      showToast(isConfirmedPaid ? 'Payment counterchecked & shipments released' : `Payment marked ${nextStatus}`);
      setInspectPayment(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `payments/${pay.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Payments & Transactions"
        description="Countercheck M-Pesa/Card settlement amounts before releasing fulfilment shipments and review the immutable ledger."
        subTabs={[
          { id: 'payments', label: 'Payment Verification', count: payments.length },
          { id: 'transactions', label: 'Transactions Ledger', count: transactions.length },
        ]}
        activeSubTab={subTab}
        onSubTabChange={(id) => setSubTab(id as typeof subTab)}
      />

      {subTab === 'payments' ? (
        <WpDataTable
          rows={filteredPayments}
          getRowId={(p) => p.id}
          searchValue={paymentSearch}
          onSearchChange={setPaymentSearch}
          searchPlaceholder="Search order #, receipt, note..."
          filters={[
            {
              key: 'method',
              label: 'Payment method',
              value: paymentMethodFilter,
              onChange: (v) => setPaymentMethodFilter(v as typeof paymentMethodFilter),
              options: [
                { value: 'all', label: 'All Methods' },
                { value: 'mpesa_stk', label: 'M-Pesa STK' },
                { value: 'mpesa_paybill', label: 'M-Pesa Paybill' },
                { value: 'card', label: 'Card' },
              ],
            },
            {
              key: 'status',
              label: 'Payment status',
              value: paymentStatusFilter,
              onChange: (v) => setPaymentStatusFilter(v as typeof paymentStatusFilter),
              options: [
                { value: 'all', label: 'All Statuses' },
                { value: 'pending', label: 'Pending' },
                { value: 'processing', label: 'Processing' },
                { value: 'awaiting_verification', label: 'Awaiting Verification' },
                { value: 'paid', label: 'Paid' },
                { value: 'confirmed', label: 'Confirmed' },
                { value: 'failed', label: 'Failed' },
                { value: 'refunded', label: 'Refunded' },
              ],
            },
          ]}
          columns={[
            {
              key: 'ref',
              label: 'Reference / Order',
              render: (p) => {
                const ord = orderLookup.get(p.orderId);
                return (
                  <div>
                    <div className="font-mono font-semibold text-[#1D2327] dark:text-white">
                      {p.mpesaReceiptNumber || p.reference || p.id.slice(0, 10)}
                    </div>
                    <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
                      Order {ord?.orderNumber || p.orderId.slice(0, 8)} {p.phoneMasked ? `· ${maskPhone(p.phoneMasked)}` : ''}
                    </div>
                  </div>
                );
              },
            },
            {
              key: 'method',
              label: 'Method',
              sortValue: (p) => p.method,
              render: (p) => <span className="uppercase text-[12px]">{p.method.replace('_', ' ')}</span>,
            },
            {
              key: 'expected',
              label: 'Expected',
              align: 'right',
              sortValue: (p) => p.amountKES,
              render: (p) => <span>{formatKES(p.amountKES)}</span>,
            },
            {
              key: 'received',
              label: 'Verified',
              align: 'right',
              render: (p) => <span>{p.verifiedAmountKES !== undefined ? formatKES(p.verifiedAmountKES) : '—'}</span>,
            },
            {
              key: 'status',
              label: 'Status',
              sortValue: (p) => p.status,
              render: (p) => <WpStatusText status={p.status} />,
            },
            {
              key: 'date',
              label: 'Date',
              render: (p) => <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums">{formatTimestamp(p.createdAt)}</span>,
            },
          ]}
          renderRowActions={(p) => (
            <button
              type="button"
              onClick={() => openCountercheck(p)}
              className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer"
            >
              {canManage ? 'Countercheck' : 'Inspect'}
            </button>
          )}
        />
      ) : (
        <WpDataTable
          rows={filteredTransactions}
          getRowId={(t) => t.id}
          searchValue={txSearch}
          onSearchChange={setTxSearch}
          searchPlaceholder="Search reference, order #..."
          filters={[
            {
              key: 'type',
              label: 'Transaction type',
              value: txTypeFilter,
              onChange: (v) => setTxTypeFilter(v as typeof txTypeFilter),
              options: [
                { value: 'all', label: 'All Types' },
                { value: 'payment', label: 'Payment' },
                { value: 'commission', label: 'Commission' },
                { value: 'seller_earning', label: 'Seller Earning' },
                { value: 'refund', label: 'Refund' },
                { value: 'payout', label: 'Payout' },
              ],
            },
          ]}
          columns={[
            {
              key: 'type',
              label: 'Type',
              sortValue: (t) => t.type,
              render: (t) => <span className="uppercase font-semibold text-[12px]">{t.type.replace('_', ' ')}</span>,
            },
            {
              key: 'ref',
              label: 'Reference',
              render: (t) => <span className="font-mono text-[12px]">{t.reference || t.orderId.slice(0, 12)}</span>,
            },
            {
              key: 'gross',
              label: 'Gross',
              align: 'right',
              sortValue: (t) => t.grossAmountKES,
              render: (t) => <span>{formatKES(t.grossAmountKES)}</span>,
            },
            {
              key: 'net',
              label: 'Net',
              align: 'right',
              sortValue: (t) => t.netAmountKES,
              render: (t) => <span className="font-semibold text-[#15803D] dark:text-[#1DB954]">{formatKES(t.netAmountKES)}</span>,
            },
            {
              key: 'status',
              label: 'Status',
              render: (t) => <WpStatusText status={t.status} />,
            },
            {
              key: 'date',
              label: 'Recorded',
              render: (t) => <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums">{formatTimestamp(t.createdAt)}</span>,
            },
          ]}
        />
      )}

      <WpDetailModal
        open={Boolean(inspectPayment)}
        title={inspectPayment ? `Countercheck Payment ${inspectPayment.mpesaReceiptNumber || inspectPayment.id.slice(0, 10)}` : 'Payment'}
        subtitle={inspectPayment ? `Expected: ${formatKES(inspectPayment.amountKES)} · Status: ${inspectPayment.status}` : undefined}
        onClose={() => setInspectPayment(null)}
      >
        {inspectPayment && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={wpLabel}>Actual Amount Received (KES)</label>
                <input type="number" min={0} value={draftAmount} onChange={(e) => setDraftAmount(e.target.value)} className={wpInput} />
              </div>
              <div>
                <label className={wpLabel}>Slip / M-Pesa Receipt Note</label>
                <input type="text" value={draftNote} onChange={(e) => setDraftNote(e.target.value)} placeholder="Bank/M-Pesa confirmation ref..." className={wpInput} />
              </div>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
                <button type="button" disabled={busy} onClick={() => handleConfirmPayment(inspectPayment, 'confirmed')} className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
                  Verify &amp; Confirm Paid
                </button>
                <button type="button" disabled={busy} onClick={() => handleConfirmPayment(inspectPayment, 'awaiting_verification')} className="h-[34px] px-3 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
                  Flag for Check
                </button>
                <button type="button" disabled={busy} onClick={() => handleConfirmPayment(inspectPayment, 'failed')} className="h-[34px] px-3 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[4px] cursor-pointer">
                  Mark Failed
                </button>
              </div>
            )}
          </div>
        )}
      </WpDetailModal>
    </div>
  );
}

// ============================================================================
// 2. COMMISSIONS & WEEKLY SETTLEMENTS PAGE
// ============================================================================
interface WpCommissionsPageProps {
  sellers: Seller[];
  suborders: Suborder[];
  commissions: CommissionRecord[];
  refunds: Refund[];
  payouts: Payout[];
  defaultCommissionRate: number;
  settlementDay: string;
  canExport: boolean;
  onExportSettlementsCsv: () => void;
}

export function WpCommissionsPage({
  sellers,
  suborders,
  commissions,
  refunds,
  payouts,
  defaultCommissionRate,
  settlementDay,
  canExport,
  onExportSettlementsCsv,
}: WpCommissionsPageProps) {
  const [subTab, setSubTab] = useState<'settlements' | 'ledger'>('settlements');
  const [commSearch, setCommSearch] = useState('');
  const [commStatusFilter, setCommStatusFilter] = useState<'all' | 'eligible' | 'disputed'>('all');

  const weeklyStatements = useMemo(() => {
    const commBySubId = new Map<string, CommissionRecord>();
    for (const c of commissions) commBySubId.set(c.suborderId, c);
    const openDisputeSubIds = new Set(
      refunds.filter((r) => r.status === 'requested' || r.status === 'approved').map((r) => r.suborderId)
    );
    return sellers.map((seller) => {
      const sellerSubs = suborders.filter((s) => s.sellerId === seller.id);
      const entries = sellerSubs.map((sub) => {
        const comm = commBySubId.get(sub.id);
        return {
          suborderId: sub.id,
          status: sub.status,
          grossProductSalesKES: Math.max(0, sub.subtotalKES - (sub.discountKES ?? 0)),
          refundedKES: comm?.refundedAmountKES ?? sub.refundedAmountKES ?? 0,
          commissionRate: comm?.ratePercent ?? sub.commissionRate,
          commissionKES: comm ? comm.commissionAmountKES : sub.commissionKES,
          sellerEarningKES: comm ? comm.sellerEarningKES : sub.sellerEarningKES,
          commissionStatus: comm?.status,
          hasOpenDispute: openDisputeSubIds.has(sub.id),
        };
      });
      const paidPayouts = payouts.filter((p) => p.sellerId === seller.id && p.status === 'paid').map((p) => p.amountKES);
      const summary = computeWeeklySettlementStatement({
        entries,
        settledOrActivePayoutsKES: paidPayouts,
        settlementDay: settlementDay || DEFAULT_SETTLEMENT_DAY,
      });
      return { seller, summary };
    });
  }, [sellers, suborders, commissions, refunds, payouts, settlementDay]);

  const filteredSettlements = useMemo(() => {
    const q = commSearch.trim().toLowerCase();
    return weeklyStatements.filter(({ seller, summary }) => {
      if (commStatusFilter === 'eligible' && summary.withdrawableNetEarningsKES <= 0) return false;
      if (commStatusFilter === 'disputed' && summary.disputedOrderCount === 0) return false;
      if (q && !`${seller.storeName} ${seller.id}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [weeklyStatements, commSearch, commStatusFilter]);

  const filteredCommissions = useMemo(() => {
    return commissions.filter((c) => {
      const sub = suborders.find((s) => s.id === c.suborderId);
      return matchesOrderSearch(
        { id: c.id, suborderId: c.suborderId, orderId: sub?.orderId, orderNumber: sub?.orderNumber, sellerName: sub?.sellerName, items: sub?.items, extraFields: [c.status] },
        commSearch
      );
    });
  }, [commissions, suborders, commSearch]);

  const reconciliation = useMemo(() => {
    let earnedProd = 0;
    let earnedShip = 0;
    let expectedProd = 0;
    let expectedShip = 0;
    let reversedTotal = 0;
    let heldTotal = 0;

    for (const sub of suborders) {
      const productAmt = Math.max(0, (sub.subtotalKES ?? 0) - (sub.discountKES ?? 0));
      const deliveryAmt = Math.max(0, sub.deliveryFeeKES ?? 0);
      const prodRate = (sub.commissionRate ?? 6) / 100;
      const shipRate = 0.06;
      const pComm = Math.round(productAmt * prodRate);
      const sComm = Math.round(deliveryAmt * shipRate);
      if (['Cancelled', 'Returned'].includes(sub.status)) {
        reversedTotal += pComm + sComm;
      } else if (['Delivered', 'Picked by Buyer'].includes(sub.status)) {
        earnedProd += pComm;
        earnedShip += sComm;
      } else {
        heldTotal += productAmt + deliveryAmt;
        expectedProd += pComm;
        expectedShip += sComm;
      }
    }

    const paidOutTotal = payouts
      .filter((p) => String(p.status).toLowerCase() === 'paid')
      .reduce((s, p) => s + Math.max(0, Number(p.amountKES || 0)), 0);

    return {
      earnedProd,
      earnedShip,
      earnedTotal: earnedProd + earnedShip,
      expectedTotal: expectedProd + expectedShip,
      reversedTotal,
      heldTotal,
      paidOutTotal,
    };
  }, [suborders, payouts]);

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Commissions & Weekly Settlements"
        description={`Default ${defaultCommissionRate}% product + 6% shipping commission (future orders only) · Earned only on completed/released orders · Next ${settlementDay || DEFAULT_SETTLEMENT_DAY} settlement: ${getNextMondaySettlementDate()}`}
        primaryActionLabel={canExport ? 'Export Settlements CSV' : undefined}
        onPrimaryAction={onExportSettlementsCsv}
        subTabs={[
          { id: 'settlements', label: 'Seller Settlements', count: sellers.length },
          { id: 'ledger', label: 'Commission Ledger', count: commissions.length },
        ]}
        activeSubTab={subTab}
        onSubTabChange={(id) => setSubTab(id as typeof subTab)}
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[12px]">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5">
          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Earned Comm (Total)</p>
          <p className="text-[15px] font-bold text-[#15803D] dark:text-[#4ADE80] tabular-nums">{formatKES(reconciliation.earnedTotal)}</p>
        </div>
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5">
          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Product Comm (6%)</p>
          <p className="text-[15px] font-bold text-[#15803D] dark:text-[#4ADE80] tabular-nums">{formatKES(reconciliation.earnedProd)}</p>
        </div>
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5">
          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Shipping Comm (6%)</p>
          <p className="text-[15px] font-bold text-[#15803D] dark:text-[#4ADE80] tabular-nums">{formatKES(reconciliation.earnedShip)}</p>
        </div>
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5">
          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Expected (Held Orders)</p>
          <p className="text-[15px] font-bold text-amber-700 dark:text-amber-400 tabular-nums">{formatKES(reconciliation.expectedTotal)}</p>
        </div>
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5">
          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Reversed (Cancel/Return)</p>
          <p className="text-[15px] font-bold text-rose-700 dark:text-rose-400 tabular-nums">{formatKES(reconciliation.reversedTotal)}</p>
        </div>
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5">
          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Paid Out to Sellers</p>
          <p className="text-[15px] font-bold text-slate-900 dark:text-white tabular-nums">{formatKES(reconciliation.paidOutTotal)}</p>
        </div>
      </div>

      {subTab === 'settlements' ? (
        <WpDataTable
          rows={filteredSettlements}
          getRowId={(r) => r.seller.id}
          searchValue={commSearch}
          onSearchChange={setCommSearch}
          searchPlaceholder="Search seller..."
          filters={[
            {
              key: 'eligibility',
              label: 'Settlement filter',
              value: commStatusFilter,
              onChange: (v) => setCommStatusFilter(v as typeof commStatusFilter),
              options: [
                { value: 'all', label: 'All Sellers' },
                { value: 'eligible', label: 'Withdrawable Balance > 0' },
                { value: 'disputed', label: 'With Disputes' },
              ],
            },
          ]}
          columns={[
            {
              key: 'seller',
              label: 'Seller',
              sortValue: (r) => r.seller.storeName,
              render: (r) => (
                <div>
                  <div className="font-semibold text-[#1D2327] dark:text-white">{r.seller.storeName}</div>
                  <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">{r.summary.eligibleOrderCount} eligible order(s)</div>
                </div>
              ),
            },
            {
              key: 'rate',
              label: 'Rate',
              align: 'right',
              render: (r) => <span>{r.seller.commissionRate ?? defaultCommissionRate}%</span>,
            },
            {
              key: 'sales',
              label: 'Eligible Sales',
              align: 'right',
              sortValue: (r) => r.summary.eligibleProductSalesKES,
              render: (r) => <span>{formatKES(r.summary.eligibleProductSalesKES)}</span>,
            },
            {
              key: 'fee',
              label: 'Commission Fee',
              align: 'right',
              sortValue: (r) => r.summary.marketplaceCommissionKES,
              render: (r) => <span>-{formatKES(r.summary.marketplaceCommissionKES)}</span>,
            },
            {
              key: 'withdrawable',
              label: 'Net Payable',
              align: 'right',
              sortValue: (r) => r.summary.withdrawableNetEarningsKES,
              render: (r) => <span className="font-bold text-[#15803D] dark:text-[#1DB954]">{formatKES(r.summary.withdrawableNetEarningsKES)}</span>,
            },
          ]}
        />
      ) : (
        <WpDataTable
          rows={filteredCommissions}
          getRowId={(c) => c.id}
          searchValue={commSearch}
          onSearchChange={setCommSearch}
          searchPlaceholder="Search suborder, seller..."
          columns={[
            {
              key: 'suborder',
              label: 'Suborder / Order',
              render: (c) => {
                const sub = suborders.find((s) => s.id === c.suborderId);
                return (
                  <div>
                    <div className="font-mono text-[12px] font-semibold">{sub?.orderNumber || c.suborderId.slice(0, 10)}</div>
                    <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">{sub?.sellerName || c.sellerId}</div>
                  </div>
                );
              },
            },
            {
              key: 'rate',
              label: 'Rate',
              align: 'right',
              render: (c) => <span>{c.ratePercent}%</span>,
            },
            {
              key: 'sales',
              label: 'Net Sales',
              align: 'right',
              sortValue: (c) => c.netSalesKES,
              render: (c) => <span>{formatKES(c.netSalesKES)}</span>,
            },
            {
              key: 'fee',
              label: 'Platform Fee',
              align: 'right',
              sortValue: (c) => c.commissionAmountKES,
              render: (c) => <span className="text-[#15803D] dark:text-[#1DB954] font-semibold">+{formatKES(c.commissionAmountKES)}</span>,
            },
            {
              key: 'earning',
              label: 'Seller Net',
              align: 'right',
              sortValue: (c) => c.sellerEarningKES,
              render: (c) => <span>{formatKES(c.sellerEarningKES)}</span>,
            },
            {
              key: 'status',
              label: 'Status',
              render: (c) => <WpStatusText status={c.status} />,
            },
          ]}
        />
      )}
    </div>
  );
}

// ============================================================================
// 3. PAYOUTS PAGE
// ============================================================================
interface WpPayoutsPageProps {
  payouts: Payout[];
  getSellerWithdrawableKES: (sellerId: string) => number;
  settlementDay: string;
  actorUid: string;
  canApprove: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpPayoutsPage({
  payouts,
  getSellerWithdrawableKES,
  settlementDay,
  actorUid,
  canApprove,
  logAudit,
  showToast,
}: WpPayoutsPageProps) {
  const { confirmAction } = useConfirmAction();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Payout['status']>('all');
  const [activePayout, setActivePayout] = useState<Payout | null>(null);
  const [failReason, setFailReason] = useState('');
  const [busy, setBusy] = useState(false);

  const filteredPayouts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payouts.filter((po) => {
      if (statusFilter !== 'all' && po.status !== statusFilter) return false;
      if (q && !`${po.sellerName} ${po.destinationMasked} ${po.reference || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [payouts, search, statusFilter]);

  const handleDecision = async (po: Payout, status: Payout['status']) => {
    if (!canApprove) {
      showToast('Permission denied to process payouts', 'error');
      return;
    }
    if (status === 'paid') {
      const available = getSellerWithdrawableKES(po.sellerId);
      if (po.amountKES > available) {
        showToast(`Payout (${formatKES(po.amountKES)}) exceeds seller eligible balance (${formatKES(available)})`, 'error');
        return;
      }
    }
    const confirmed = await confirmAction({
      title: `Mark Payout ${status.toUpperCase()}`,
      message: `Confirm updating ${po.sellerName}'s payout request of ${formatKES(po.amountKES)} to "${status}"?`,
      confirmLabel: status === 'paid' ? 'Mark Paid' : `Mark ${status}`,
      destructive: status === 'failed' || status === 'rejected',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const refCode = status === 'paid' ? `MPESA-PO-${Date.now().toString().slice(-6)}` : '';
      const batch = writeBatch(db);
      const payoutUpdate: Record<string, unknown> = {
        status,
        reference: refCode,
        processedBy: actorUid,
        updatedAt: serverTimestamp(),
      };
      if ((status === 'failed' || status === 'rejected') && failReason.trim()) {
        payoutUpdate.failureReason = failReason.trim().slice(0, 240);
      }
      batch.update(doc(db, 'payouts', po.id), payoutUpdate);
      if (status === 'paid') {
        batch.set(doc(collection(db, 'transactions')), {
          orderId: po.id,
          sellerId: po.sellerId,
          userId: po.sellerId,
          type: 'payout',
          grossAmountKES: po.amountKES,
          netAmountKES: po.amountKES,
          currency: 'KES',
          status: 'settled',
          reference: refCode,
          createdAt: serverTimestamp(),
        });
      }
      batch.set(doc(collection(db, 'users', po.sellerId, 'notifications')), {
        userId: po.sellerId,
        title: `Payout ${status.toUpperCase()}`,
        body: `Your payout request of ${formatKES(po.amountKES)} is now ${status}.`,
        type: 'payment',
        link: '/seller',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit(`payout_${status}`, 'payouts', po.id, `${po.sellerName}: ${formatKES(po.amountKES)}`, po.status, status);
      showToast(`Payout ${status}`);
      setActivePayout(null);
      setFailReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payouts/${po.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Payouts"
        description={`Review and disburse ${settlementDay || DEFAULT_SETTLEMENT_DAY} seller payout requests. Next settlement: ${getNextMondaySettlementDate()}`}
      />

      <WpDataTable
        rows={filteredPayouts}
        getRowId={(po) => po.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search seller, reference..."
        filters={[
          {
            key: 'status',
            label: 'Payout status',
            value: statusFilter,
            onChange: (v) => setStatusFilter(v as typeof statusFilter),
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'approved', label: 'Approved' },
              { value: 'processing', label: 'Processing' },
              { value: 'paid', label: 'Paid' },
              { value: 'failed', label: 'Failed' },
              { value: 'rejected', label: 'Rejected' },
            ],
          },
        ]}
        columns={[
          {
            key: 'seller',
            label: 'Seller',
            sortValue: (po) => po.sellerName,
            render: (po) => (
              <div>
                <div className="font-semibold text-[#1D2327] dark:text-white">{po.sellerName}</div>
                <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
                  Eligible: {formatKES(getSellerWithdrawableKES(po.sellerId))}
                </div>
              </div>
            ),
          },
          {
            key: 'method',
            label: 'Destination',
            render: (po) => <span className="text-[12.5px]">{po.method.toUpperCase()} · {maskPhone(po.destinationMasked)}</span>,
          },
          {
            key: 'amount',
            label: 'Requested Amount',
            align: 'right',
            sortValue: (po) => po.amountKES,
            render: (po) => <span className="font-bold text-[#15803D] dark:text-[#1DB954]">{formatKES(po.amountKES)}</span>,
          },
          {
            key: 'status',
            label: 'Status',
            sortValue: (po) => po.status,
            render: (po) => <WpStatusText status={po.status} />,
          },
        ]}
        renderRowActions={(po) => (
          <button
            type="button"
            onClick={() => {
              setActivePayout(po);
              setFailReason(po.failureReason || '');
            }}
            className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer"
          >
            {canApprove ? 'Process' : 'View'}
          </button>
        )}
      />

      <WpDetailModal
        open={Boolean(activePayout)}
        title={activePayout ? `Payout Request: ${activePayout.sellerName}` : 'Payout'}
        subtitle={activePayout ? `Amount: ${formatKES(activePayout.amountKES)} · Eligible: ${formatKES(getSellerWithdrawableKES(activePayout.sellerId))}` : undefined}
        onClose={() => setActivePayout(null)}
      >
        {activePayout && (
          <div className="space-y-3">
            <p className="text-[12.5px]">
              <strong>Method:</strong> {activePayout.method.toUpperCase()} · <strong>Destination:</strong> {maskPhone(activePayout.destinationMasked)} · <strong>Status:</strong> {activePayout.status}
            </p>
            {canApprove && (
              <>
                <div>
                  <label className={wpLabel}>Optional Failure / Rejection Note</label>
                  <input type="text" value={failReason} onChange={(e) => setFailReason(e.target.value)} placeholder="Reason if rejecting or marking failed..." className={wpInput} />
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
                  <button type="button" disabled={busy} onClick={() => handleDecision(activePayout, 'paid')} className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
                    Mark Paid
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleDecision(activePayout, 'failed')} className="h-[34px] px-3 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
                    Mark Failed
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleDecision(activePayout, 'rejected')} className="h-[34px] px-3 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[4px] cursor-pointer">
                    Reject
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </WpDetailModal>
    </div>
  );
}

// ============================================================================
// 4. REFUNDS & DISPUTES PAGE
// ============================================================================
interface WpRefundsPageProps {
  refunds: Refund[];
  suborders: Suborder[];
  liveProductIds: Set<string>;
  actorUid: string;
  canApprove: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpRefundsPage({
  refunds,
  suborders,
  liveProductIds,
  actorUid,
  canApprove,
  logAudit,
  showToast,
}: WpRefundsPageProps) {
  const { confirmAction } = useConfirmAction();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Refund['status']>('all');
  const [activeRefund, setActiveRefund] = useState<Refund | null>(null);
  const [restock, setRestock] = useState(true);
  const [busy, setBusy] = useState(false);

  const filteredRefunds = useMemo(() => {
    return refunds.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      const sub = suborders.find((s) => s.id === r.suborderId);
      return matchesOrderSearch(
        { id: r.id, orderId: sub?.orderId, suborderId: r.suborderId, orderNumber: sub?.orderNumber, sellerName: sub?.sellerName, items: sub?.items, extraFields: [r.reason] },
        search
      );
    });
  }, [refunds, search, statusFilter, suborders]);

  const openReview = (r: Refund) => {
    const sub = suborders.find((s) => s.id === r.suborderId);
    const subNetSales = sub ? Math.max(0, sub.subtotalKES - (sub.discountKES ?? 0) - (sub.refundedAmountKES ?? 0)) : r.amountKES;
    setRestock(!(sub && r.amountKES < subNetSales));
    setActiveRefund(r);
  };

  const handleDecision = async (r: Refund, approve: boolean) => {
    if (!canApprove) {
      showToast('Permission denied', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: approve ? 'Approve & Process Refund' : 'Reject Refund Request',
      message: `${approve ? 'Process refund of' : 'Reject refund request of'} ${formatKES(r.amountKES)}?${approve && restock ? ' Items will be restocked.' : ''}`,
      confirmLabel: approve ? 'Approve Refund' : 'Reject Refund',
      destructive: !approve,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const sub = suborders.find((s) => s.id === r.suborderId);
      if (approve && sub && sub.status !== 'Returned' && sub.status !== 'Cancelled') {
        await cancelOrReturnSuborderTransaction({
          suborder: sub,
          targetStatus: 'Returned',
          actorId: actorUid,
          liveProductIds,
          restoreStock: restock,
          refundAmountKES: r.amountKES,
        });
      }
      await updateDoc(doc(db, 'refunds', r.id), {
        status: approve ? 'processed' : 'rejected',
        restockItems: approve ? restock : false,
        updatedAt: serverTimestamp(),
      });
      await logAudit(`refund_${approve ? 'processed' : 'rejected'}`, 'refunds', r.id, `${formatKES(r.amountKES)} (${r.reason})`);
      showToast(approve ? 'Refund processed & commission ledger adjusted' : 'Refund rejected');
      setActiveRefund(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `refunds/${r.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Refunds & Disputes"
        description="Review partial and full refund requests, restore inventory atomically, and adjust seller commission ledgers."
      />

      <WpDataTable
        rows={filteredRefunds}
        getRowId={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search reason, order #, seller..."
        filters={[
          {
            key: 'status',
            label: 'Refund status',
            value: statusFilter,
            onChange: (v) => setStatusFilter(v as typeof statusFilter),
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'requested', label: 'Requested' },
              { value: 'approved', label: 'Approved' },
              { value: 'processed', label: 'Processed' },
              { value: 'rejected', label: 'Rejected' },
            ],
          },
        ]}
        columns={[
          {
            key: 'suborder',
            label: 'Order / Suborder',
            render: (r) => {
              const sub = suborders.find((s) => s.id === r.suborderId);
              return (
                <div>
                  <div className="font-mono font-semibold text-[#1D2327] dark:text-white">{sub?.orderNumber || r.suborderId.slice(0, 10)}</div>
                  <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">{sub?.sellerName || 'Seller'}</div>
                </div>
              );
            },
          },
          {
            key: 'reason',
            label: 'Reason',
            render: (r) => <span className="truncate max-w-[260px] block">{r.reason}</span>,
          },
          {
            key: 'amount',
            label: 'Amount',
            align: 'right',
            sortValue: (r) => r.amountKES,
            render: (r) => <span className="font-semibold">{formatKES(r.amountKES)}</span>,
          },
          {
            key: 'status',
            label: 'Status',
            sortValue: (r) => r.status,
            render: (r) => <WpStatusText status={r.status} />,
          },
        ]}
        renderRowActions={(r) => (
          <button type="button" onClick={() => openReview(r)} className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer">
            {r.status === 'requested' && canApprove ? 'Review' : 'Inspect'}
          </button>
        )}
      />

      <WpDetailModal
        open={Boolean(activeRefund)}
        title="Refund Request Details"
        subtitle={activeRefund ? `Amount: ${formatKES(activeRefund.amountKES)} · Status: ${activeRefund.status}` : undefined}
        onClose={() => setActiveRefund(null)}
      >
        {activeRefund && (
          <div className="space-y-3">
            <p className="text-[13px]"><strong>Reason:</strong> {activeRefund.reason}</p>
            {activeRefund.status === 'requested' && canApprove && (
              <>
                <label className="inline-flex items-center gap-2 text-[12.5px] cursor-pointer">
                  <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="accent-[#1DB954]" />
                  <span>Restore full suborder product stock atomically</span>
                </label>
                <div className="flex gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
                  <button type="button" disabled={busy} onClick={() => handleDecision(activeRefund, true)} className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
                    Approve &amp; Process
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleDecision(activeRefund, false)} className="h-[34px] px-3 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[4px] cursor-pointer">
                    Reject
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </WpDetailModal>
    </div>
  );
}

// ============================================================================
// 5. LOGISTICS PARTNERS (COMPANIES & COURIERS) PAGE
// ============================================================================
interface PartnerRow {
  uidKey: string;
  collection: 'logistics_companies' | 'couriers';
  id: string;
  name: string;
  typeLabel: string;
  county: string;
  town: string;
  detail: string;
  ownerUid: string;
  status: string;
}

interface WpLogisticsPartnersPageProps {
  companies: LogisticsCompany[];
  couriers: Courier[];
  courierDocuments: CourierDocument[];
  adminUid: string;
  canApprove: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpLogisticsPartnersPage({
  companies,
  couriers,
  courierDocuments,
  adminUid,
  canApprove,
  logAudit,
  showToast,
}: WpLogisticsPartnersPageProps) {
  const { confirmAction } = useConfirmAction();
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'logistics_companies' | 'couriers'>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [reviewItem, setReviewItem] = useState<PartnerRow | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [busy, setBusy] = useState(false);

  const rows: PartnerRow[] = useMemo(() => {
    const list: PartnerRow[] = [
      ...companies.map((c) => ({
        uidKey: `cmp_${c.id}`,
        collection: 'logistics_companies' as const,
        id: c.id,
        name: c.companyName,
        typeLabel: c.companyType.replace(/_/g, ' '),
        county: c.county,
        town: c.town,
        detail: `${c.registrationNumber} · Cap ${c.capacityParcelsPerDay}/day`,
        ownerUid: c.ownerUid,
        status: c.status,
      })),
      ...couriers.map((c) => ({
        uidKey: `drv_${c.id}`,
        collection: 'couriers' as const,
        id: c.id,
        name: c.fullName,
        typeLabel: c.courierType === 'independent' ? 'Independent Courier' : 'Company Driver',
        county: c.homeCounty,
        town: c.homeTown,
        detail: `${c.vehicleType.toUpperCase()}${c.vehiclePlate ? ` · ${c.vehiclePlate}` : ''}`,
        ownerUid: c.userId,
        status: c.status,
      })),
    ];
    const q = search.trim().toLowerCase();
    return list.filter((item) => {
      if (kindFilter !== 'all' && item.collection !== kindFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q && !`${item.name} ${item.typeLabel} ${item.county} ${item.town} ${item.detail}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [companies, couriers, search, kindFilter, statusFilter]);

  const handleDecision = async (item: PartnerRow, decision: 'approved' | 'rejected' | 'suspended') => {
    if (!canApprove) return;
    const confirmed = await confirmAction({
      title: `${decision === 'approved' ? 'Approve' : decision === 'rejected' ? 'Reject' : 'Suspend'} Partner`,
      message: `Mark ${item.name} (${item.typeLabel}) as "${decision}"?`,
      confirmLabel: decision === 'approved' ? 'Approve' : decision === 'rejected' ? 'Reject' : 'Suspend',
      destructive: decision !== 'approved',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await reviewPartnerApplication({
        targetCollection: item.collection,
        entityId: item.id,
        recipientUid: item.ownerUid,
        entityName: item.name,
        decision,
        adminUid,
        reviewNote: reviewNote || `Marked ${decision} by admin`,
      });
      await logAudit(`partner_${decision}`, item.collection, item.id, `${item.name} -> ${decision}`);
      showToast(`${item.name} marked ${decision}`);
      setReviewItem(null);
      setReviewNote('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to review partner', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBulk = async (actionKey: string, selectedRows: PartnerRow[]) => {
    if (!canApprove) return;
    const decision = actionKey === 'approve' ? 'approved' : 'suspended';
    const confirmed = await confirmAction({
      title: `Bulk ${decision === 'approved' ? 'Approve' : 'Suspend'} Partners`,
      message: `Apply "${decision}" status to ${selectedRows.length} selected partner(s)?`,
      confirmLabel: decision === 'approved' ? 'Approve All' : 'Suspend All',
      destructive: decision === 'suspended',
    });
    if (!confirmed) return;
    for (const item of selectedRows) {
      await reviewPartnerApplication({
        targetCollection: item.collection,
        entityId: item.id,
        recipientUid: item.ownerUid,
        entityName: item.name,
        decision,
        adminUid,
        reviewNote: `Bulk ${decision} by admin`,
      });
    }
    await logAudit(`partners_bulk_${decision}`, 'logistics_companies', 'bulk', `Updated ${selectedRows.length} partner(s)`);
    showToast(`Marked ${selectedRows.length} partner(s) as ${decision}`);
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Logistics Partners & Couriers"
        description="Verify logistics companies, courier companies, and independent riders operating on the Bonlee network."
      />

      <WpDataTable
        rows={rows}
        getRowId={(r) => r.uidKey}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search company, courier, county..."
        filters={[
          {
            key: 'kind',
            label: 'Partner type',
            value: kindFilter,
            onChange: (v) => setKindFilter(v as typeof kindFilter),
            options: [
              { value: 'all', label: 'All Partners' },
              { value: 'logistics_companies', label: 'Logistics & Courier Companies' },
              { value: 'couriers', label: 'Couriers & Drivers' },
            ],
          },
          {
            key: 'status',
            label: 'Partner status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'under_review', label: 'Under Review' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'suspended', label: 'Suspended' },
            ],
          },
        ]}
        bulkActions={
          canApprove
            ? [
                { key: 'approve', label: 'Approve Selected' },
                { key: 'suspend', label: 'Suspend Selected', destructive: true },
              ]
            : []
        }
        onBulkAction={handleBulk}
        columns={[
          {
            key: 'name',
            label: 'Partner Name',
            sortValue: (r) => r.name,
            render: (r) => (
              <div>
                <div className="font-semibold text-[#1D2327] dark:text-white">{r.name}</div>
                <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">{r.detail}</div>
              </div>
            ),
          },
          {
            key: 'type',
            label: 'Category',
            sortValue: (r) => r.typeLabel,
            render: (r) => <span className="capitalize">{r.typeLabel}</span>,
          },
          {
            key: 'coverage',
            label: 'Location',
            sortValue: (r) => r.county,
            render: (r) => <span>{r.town}, {r.county}</span>,
          },
          {
            key: 'status',
            label: 'Status',
            sortValue: (r) => r.status,
            render: (r) => <WpStatusText status={r.status} />,
          },
        ]}
        renderRowActions={(r) => (
          <>
            <button type="button" onClick={() => { setReviewItem(r); setReviewNote(''); }} className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer">
              Review KYC
            </button>
            {r.collection === 'logistics_companies' && (
              <Link to={`/logistics/${r.id}`} className="text-[#1D2327] dark:text-white hover:underline font-medium">
                Portal
              </Link>
            )}
          </>
        )}
      />

      <WpDetailModal
        open={Boolean(reviewItem)}
        title={reviewItem ? `Partner KYC: ${reviewItem.name}` : 'Partner KYC'}
        subtitle={reviewItem ? `${reviewItem.typeLabel} · ${reviewItem.town}, ${reviewItem.county}` : undefined}
        onClose={() => setReviewItem(null)}
      >
        {reviewItem && (
          <div className="space-y-3">
            <p className="text-[13px]">{reviewItem.detail}</p>
            <div className="space-y-1.5">
              <p className="text-[12px] font-semibold">Uploaded Verification Documents</p>
              {courierDocuments.filter((d) => d.companyId === reviewItem.id || d.courierId === reviewItem.id).length === 0 ? (
                <p className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">No supporting documents attached.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {courierDocuments
                    .filter((d) => d.companyId === reviewItem.id || d.courierId === reviewItem.id)
                    .map((d) => (
                      <a key={d.id} href={d.fileUrl} target="_blank" rel="noreferrer" className="px-2.5 py-1 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[12px] text-[#15803D] dark:text-[#1DB954] hover:underline">
                        {d.label} ({d.status})
                      </a>
                    ))}
                </div>
              )}
            </div>
            {canApprove && (
              <div className="space-y-2.5 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
                <input type="text" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="KYC review note or suspension reason..." className={wpInput} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => handleDecision(reviewItem, 'approved')} className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
                    Approve
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleDecision(reviewItem, 'rejected')} className="h-[34px] px-3 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[4px] cursor-pointer">
                    Reject
                  </button>
                  <button type="button" disabled={busy} onClick={() => handleDecision(reviewItem, 'suspended')} className="h-[34px] px-3 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
                    Suspend
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </WpDetailModal>
    </div>
  );
}

// ============================================================================
// 6. PICKUP POINTS PAGE
// ============================================================================
interface WpPickupPointsPageProps {
  pickupStations: PickupStation[];
  companies: LogisticsCompany[];
  adminUid: string;
  canCreate: boolean;
  canManage: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WpPickupPointsPage({
  pickupStations,
  companies,
  adminUid,
  canCreate,
  canManage,
  logAudit,
  showToast,
}: WpPickupPointsPageProps) {
  const { confirmAction } = useConfirmAction();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [stationCode, setStationCode] = useState('');
  const [county, setCounty] = useState('Nairobi');
  const [town, setTown] = useState(KENYA_COUNTY_TOWNS['Nairobi']?.[0] || 'CBD');
  const [shippingPriceKES, setShippingPriceKES] = useState('0');
  const [address, setAddress] = useState('');
  const [operatingHours, setOperatingHours] = useState('Mon–Sat 8:00 AM – 6:30 PM');
  const [capacityParcels, setCapacityParcels] = useState('250');
  const [companyId, setCompanyId] = useState('');
  const [presetRefId, setPresetRefId] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pickupStations.filter((st) => {
      if (statusFilter !== 'all' && st.status !== statusFilter) return false;
      if (q && !`${st.name} ${st.stationCode} ${st.county} ${st.town} ${st.companyName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [pickupStations, search, statusFilter]);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setStationCode(`STN-${Date.now().toString(36).toUpperCase().slice(-5)}`);
    setCounty('Nairobi');
    setTown(KENYA_COUNTY_TOWNS['Nairobi']?.[0] || 'CBD');
    setShippingPriceKES('0');
    setAddress('');
    setOperatingHours('Mon–Sat 8:00 AM – 6:30 PM');
    setCapacityParcels('250');
    setCompanyId(companies[0]?.id || '');
    setPresetRefId('');
    setShowModal(true);
  };

  const openEdit = (st: PickupStation) => {
    setEditingId(st.id);
    setName(st.name);
    setStationCode(st.stationCode);
    setCounty(st.county);
    setTown(st.town);
    setShippingPriceKES(String(Math.max(0, Number(st.feeKES) || 0)));
    setAddress(st.address);
    setOperatingHours(st.operatingHours);
    setCapacityParcels(String(st.capacityParcels));
    setCompanyId(st.companyId || '');
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage && !canCreate) return;
    const pickedCmp = companies.find((c) => c.id === companyId);
    const confirmed = await confirmAction({
      title: editingId ? 'Save Pickup Station Changes' : 'Create Pickup Station',
      message: `${editingId ? 'Save changes to' : 'Create'} pickup station "${name.trim()}" in ${county}?`,
      confirmLabel: 'Save Station',
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      const id = await savePickupStation(
        {
          ...(editingId ? { id: editingId } : {}),
          companyId: pickedCmp?.id || null,
          companyName: pickedCmp?.companyName || 'Bonlee Independent Station',
          ownerUid: adminUid,
          isIndependent: !pickedCmp,
          name: name.trim(),
          stationCode: stationCode.trim().toUpperCase(),
          county,
          town: town.trim(),
          address: address.trim(),
          lat: 0,
          lng: 0,
          operatingHours: operatingHours.trim(),
          feeKES: Math.max(0, Math.round(Number(shippingPriceKES) || 0)),
          handlingFeeKES: 0,
          capacityParcels: Math.max(20, Number(capacityParcels) || 200),
          activeParcelsCount: 0,
          storageRacksCount: 10,
          status: 'approved',
          active: true,
          staffUids: [adminUid],
        },
        { isAdmin: true }
      );
      await logAudit(editingId ? 'station_updated' : 'station_created', 'pickup_stations', id, `${name.trim()} (${county})`);
      showToast(`Saved pickup station "${name.trim()}"`);
      setShowModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save station', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStation = async (st: PickupStation, decision: 'approved' | 'suspended') => {
    if (!canManage) return;
    const confirmed = await confirmAction({
      title: decision === 'approved' ? 'Approve Pickup Station' : 'Suspend Pickup Station',
      message: `Mark pickup station "${st.name}" as ${decision}?`,
      confirmLabel: decision === 'approved' ? 'Approve' : 'Suspend',
      destructive: decision === 'suspended',
    });
    if (!confirmed) return;
    await reviewPartnerApplication({
      targetCollection: 'pickup_stations',
      entityId: st.id,
      recipientUid: st.ownerUid,
      entityName: st.name,
      decision,
      adminUid,
      reviewNote: `Marked ${decision} via Pickup Points`,
    });
    await logAudit(`station_${decision}`, 'pickup_stations', st.id, `${st.name} -> ${decision}`);
    showToast(`${st.name} marked ${decision}`);
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Pickup Points"
        description="Manage Bonlee-owned and partner-operated parcel pickup stations and capacities. No collection fees at pickup (price + shipping prepaid)."
        primaryActionLabel={canCreate || canManage ? '+ Add Pickup Station' : undefined}
        onPrimaryAction={openCreate}
      />

      <WpDataTable
        rows={filtered}
        getRowId={(st) => st.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search station, code, county..."
        filters={[
          {
            key: 'status',
            label: 'Station status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All Statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'approved', label: 'Approved' },
              { value: 'suspended', label: 'Suspended' },
            ],
          },
        ]}
        columns={[
          {
            key: 'name',
            label: 'Station',
            sortValue: (st) => st.name,
            render: (st) => (
              <div>
                <div className="font-semibold text-[#1D2327] dark:text-white">{st.name}</div>
                <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] font-mono">{st.stationCode} · {st.companyName}</div>
              </div>
            ),
          },
          {
            key: 'location',
            label: 'Town / County',
            sortValue: (st) => st.county,
            render: (st) => <span>{st.town}, {st.county}</span>,
          },
          {
            key: 'capacity',
            label: 'Load / Capacity',
            align: 'right',
            render: (st) => <span>{st.activeParcelsCount} / {st.capacityParcels}</span>,
          },
          {
            key: 'fee',
            label: 'Prepaid Price / Collection',
            align: 'right',
            sortValue: (st) => st.feeKES || 0,
            render: (st) => (
              <div className="text-right">
                <div className="font-semibold text-[#1D2327] dark:text-white">
                  {st.feeKES > 0 ? formatKES(st.feeKES) : 'Default rate'}
                </div>
                <div className="text-[11px] font-medium text-[#15803D] dark:text-[#1DB954]">
                  KES 0 (Prepaid)
                </div>
              </div>
            ),
          },
          {
            key: 'status',
            label: 'Status',
            sortValue: (st) => st.status,
            render: (st) => <WpStatusText status={st.status} />,
          },
        ]}
        renderRowActions={(st) => (
          <>
            {canManage && (
              <>
                <button type="button" onClick={() => openEdit(st)} className="text-[#1D2327] dark:text-white hover:underline font-medium cursor-pointer">
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStation(st, st.status === 'approved' ? 'suspended' : 'approved')}
                  className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer"
                >
                  {st.status === 'approved' ? 'Suspend' : 'Approve'}
                </button>
              </>
            )}
            <Link to={`/station/${st.id}`} className="text-[#646970] dark:text-[#A0A5AA] hover:underline font-medium">
              Desk
            </Link>
          </>
        )}
      />

      <WpDetailModal open={showModal} title={editingId ? `Edit Station: ${name}` : 'Add Pickup Station'} onClose={() => setShowModal(false)}>
        <form onSubmit={handleSave} className="space-y-3">
          {!editingId && pickupStations.some((s) => s.active !== false && s.status === 'approved') && (
            <PresetPickupAddressPicker
              stations={pickupStations}
              selectedStationId={presetRefId}
              onSelectStation={(st) => {
                setPresetRefId(st?.id || '');
                if (st) {
                  setCounty(st.county);
                  setTown(st.town);
                  setName(st.name);
                  setShippingPriceKES(String(Math.max(0, Number(st.feeKES) || 0)));
                  setAddress(st.address);
                  if (st.operatingHours) setOperatingHours(st.operatingHours);
                }
              }}
              title="Copy from Preset Pickup Address (Optional)"
              subtitle="Pre-fill County, Town, Station Name, Price, and Address from an existing approved station."
              showNoneOption
              noneLabel="-- Enter new station details manually --"
              inputClassName={wpInput}
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={wpLabel}>1. County</label>
              <select
                value={county}
                onChange={(e) => {
                  const nextCounty = e.target.value;
                  setCounty(nextCounty);
                  setTown(KENYA_COUNTY_TOWNS[nextCounty]?.[0] || nextCounty);
                }}
                className={wpInput}
              >
                {KENYA_COUNTIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className={wpLabel}>2. Town</label>
              <select
                required
                value={town}
                onChange={(e) => setTown(e.target.value)}
                className={wpInput}
              >
                {!(KENYA_COUNTY_TOWNS[county] || []).includes(town) && town.trim() && (
                  <option value={town}>{town}</option>
                )}
                {(KENYA_COUNTY_TOWNS[county] || [county]).map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={wpLabel}>3. Pickup Station</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Westlands Sarit Collection Point"
                className={wpInput}
              />
            </div>
            <div>
              <label className={wpLabel}>4. Price (Prepaid Shipping KES)</label>
              <input
                type="number"
                min={0}
                step={1}
                value={shippingPriceKES}
                onChange={(e) => setShippingPriceKES(e.target.value)}
                placeholder="0 = default zone rate"
                className={`${wpInput} tabular-nums`}
              />
              <p className="mt-1 text-[11px] text-[#15803D] dark:text-[#1DB954]">
                Paid online at checkout · KES 0 collection fee at pickup (Price + shipping prepaid).
              </p>
            </div>
            <div>
              <label className={wpLabel}>Station Code</label>
              <input type="text" required value={stationCode} onChange={(e) => setStationCode(e.target.value)} className={`${wpInput} font-mono uppercase`} />
            </div>
            <div>
              <label className={wpLabel}>Parcel Capacity</label>
              <input type="number" required min={20} value={capacityParcels} onChange={(e) => setCapacityParcels(e.target.value)} className={wpInput} />
            </div>
            <div>
              <label className={wpLabel}>Operating Company (optional)</label>
              <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={wpInput}>
                <option value="">Independent Station</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}
              </select>
            </div>
            <div>
              <label className={wpLabel}>Operating Hours</label>
              <input type="text" value={operatingHours} onChange={(e) => setOperatingHours(e.target.value)} className={wpInput} />
            </div>
          </div>
          <div>
            <label className={wpLabel}>Street Address / Landmark</label>
            <input type="text" required value={address} onChange={(e) => setAddress(e.target.value)} className={wpInput} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA] dark:border-white/10">
            <button type="button" onClick={() => setShowModal(false)} className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="h-[34px] px-4 bg-[#1DB954] text-[#051B0C] font-bold rounded-[4px] cursor-pointer">
              {saving ? 'Saving...' : 'Save Station'}
            </button>
          </div>
        </form>
      </WpDetailModal>
    </div>
  );
}

// ============================================================================
// 7. TRACKING TELEMETRY PAGE
// ============================================================================
interface WpTrackingPageProps {
  branches: LogisticsBranch[];
  pickupStations: PickupStation[];
  couriers: Courier[];
  shipments: Shipment[];
  gpsRecords: GpsTrackingRecord[];
  exceptions: DeliveryException[];
}

export function WpTrackingPage({
  branches,
  pickupStations,
  couriers,
  shipments,
  gpsRecords,
  exceptions,
}: WpTrackingPageProps) {
  const [search, setSearch] = useState('');

  const validGps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gpsRecords
      .filter((r) => r.source === 'device_geolocation')
      .filter((r) => !q || `${r.trackingNumber} ${r.shipmentId}`.toLowerCase().includes(q))
      .sort((a, b) => b.recordedAtMs - a.recordedAtMs);
  }, [gpsRecords, search]);

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Live Tracking & GPS Telemetry"
        description={`Monitor real hardware geolocation check-ins (${validGps.length} pings) and ${exceptions.filter((e) => e.status === 'open').length} open delivery exception(s).`}
      />

      <LogisticsNetworkMap
        branches={branches}
        pickupStations={pickupStations}
        couriers={couriers}
        shipments={shipments}
        gpsRecords={gpsRecords}
      />

      <WpDataTable
        rows={validGps}
        getRowId={(r) => r.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search tracking #..."
        columns={[
          {
            key: 'tracking',
            label: 'Tracking #',
            sortValue: (r) => r.trackingNumber,
            render: (r) => <span className="font-mono font-semibold text-[#1D2327] dark:text-white">{r.trackingNumber}</span>,
          },
          {
            key: 'coords',
            label: 'Device Coordinates',
            render: (r) => (
              <span className="font-mono text-[12px] tabular-nums">
                {r.lat.toFixed(5)}, {r.lng.toFixed(5)} (±{r.accuracyMeters}m)
              </span>
            ),
          },
          {
            key: 'source',
            label: 'Source',
            render: () => <span className="text-[12px]">Hardware GPS</span>,
          },
          {
            key: 'time',
            label: 'Recorded At',
            sortValue: (r) => r.recordedAtMs,
            render: (r) => <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums">{new Date(r.recordedAtMs).toLocaleString()}</span>,
          },
        ]}
        renderRowActions={(r) => (
          <Link to={`/shipments/${r.shipmentId}`} className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium">
            Open Dossier
          </Link>
        )}
        emptyTitle="No hardware GPS telemetry recorded yet"
        emptyDescription="Real device geolocation pings appear here when couriers check in during active deliveries."
      />
    </div>
  );
}

// ============================================================================
// 8. REPORTS & ANALYTICS PAGE
// ============================================================================
interface WpReportsPageProps {
  orders: Order[];
  suborders: Suborder[];
  sellers: Seller[];
  shipments: Shipment[];
  gmvKES: number;
  totalCommissionKES: number;
  defaultCommissionRate: number;
  settlementDay: string;
  canExport: boolean;
  onExportOrdersCsv: () => void;
  onExportSettlementsCsv: () => void;
}

export function WpReportsPage({
  orders,
  suborders,
  sellers,
  shipments,
  gmvKES,
  totalCommissionKES,
  defaultCommissionRate,
  settlementDay,
  canExport,
  onExportOrdersCsv,
  onExportSettlementsCsv,
}: WpReportsPageProps) {
  const [search, setSearch] = useState('');

  const deliveryFeeTotal = useMemo(() => orders.reduce((s, o) => s + (o.deliveryFeeKES || 0), 0), [orders]);
  const countyBreakdown = useMemo(() => {
    const map = new Map<string, { county: string; orders: number; revenueKES: number }>();
    for (const o of orders) {
      const c = o.deliveryCounty || 'Unknown';
      const cur = map.get(c) || { county: c, orders: 0, revenueKES: 0 };
      cur.orders += 1;
      cur.revenueKES += o.totalKES;
      map.set(c, cur);
    }
    return Array.from(map.values())
      .filter((r) => !search.trim() || r.county.toLowerCase().includes(search.trim().toLowerCase()))
      .sort((a, b) => b.revenueKES - a.revenueKES);
  }, [orders, search]);

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Reports & Analytics"
        description={`Full marketplace GMV, ${defaultCommissionRate}% commission analytics, county breakdown, and ${settlementDay || DEFAULT_SETTLEMENT_DAY} settlement exports.`}
        secondaryActions={
          canExport ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onExportSettlementsCsv}
                className="h-[36px] px-3.5 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Settlements CSV</span>
              </button>
              <button
                type="button"
                onClick={onExportOrdersCsv}
                className="h-[36px] px-4 bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C] font-bold rounded-[4px] text-[13px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Orders CSV</span>
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Marketplace GMV', value: formatKES(gmvKES) },
          { label: `Commissions (${defaultCommissionRate}%)`, value: formatKES(totalCommissionKES) },
          { label: 'Delivery Revenue', value: formatKES(deliveryFeeTotal) },
          { label: 'Active Sellers / Shipments', value: `${sellers.length} / ${shipments.length}` },
        ].map((card) => (
          <div key={card.label} className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] p-3.5">
            <div className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">{card.label}</div>
            <div className="text-[18px] font-bold text-[#1D2327] dark:text-white tabular-nums mt-1">{card.value}</div>
          </div>
        ))}
      </div>

      <WpDataTable
        rows={countyBreakdown}
        getRowId={(r) => r.county}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter county..."
        columns={[
          { key: 'county', label: 'County', sortValue: (r) => r.county, render: (r) => <span className="font-semibold">{r.county}</span> },
          { key: 'orders', label: 'Orders', align: 'right', sortValue: (r) => r.orders, render: (r) => <span>{r.orders}</span> },
          { key: 'revenue', label: 'Order Volume (KES)', align: 'right', sortValue: (r) => r.revenueKES, render: (r) => <span className="font-semibold text-[#15803D] dark:text-[#1DB954]">{formatKES(r.revenueKES)}</span> },
          {
            key: 'avg',
            label: 'Avg Order Value',
            align: 'right',
            render: (r) => <span>{formatKES(r.orders > 0 ? Math.round(r.revenueKES / r.orders) : 0)}</span>,
          },
        ]}
      />
    </div>
  );
}
