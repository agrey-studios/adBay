import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  MapPin,
  Package,
  PackageCheck,
  RotateCcw,
  ShieldCheck,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import {
  AppNotification,
  BuyerPickupPlainCodesDoc,
  DeliveryRecord,
  Suborder,
  SuborderStatus,
} from '../../types/marketplace';
import { formatDateTime, formatKES, getOrderModeSummary, getVehicleTypeLabel } from '../../utils/format';
import { formatOrderDestinationSummary } from '../../utils/deliveryPreference';
import {
  confirmBuyerPickupWithManager,
  saveBuyerProductPickupCodes,
  verifyBuyerProductPickup,
} from '../../services/orderService';
import { generateUniqueProductPickupCode } from '../../utils/privacy';
import { sanitizeSafeUrl } from '../../utils/security';

export type OrderTrackerViewerRole = 'customer' | 'seller' | 'courier' | 'logistics' | 'admin';

interface OrderStatusTrackerProps {
  suborder: Suborder;
  delivery?: DeliveryRecord;
  notifications?: AppNotification[];
  compact?: boolean;
  viewerRole?: OrderTrackerViewerRole;
  userId?: string;
  onNotify?: (text: string, type?: 'success' | 'error' | 'info') => void;
  onConfirmReceipt?: (suborder: Suborder) => Promise<void> | void;
  onCancelOrder?: (suborder: Suborder) => Promise<void> | void;
  onOpenFullTracking?: (suborder: Suborder) => void;
}

interface SimplifiedMilestone {
  key: string;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof Clock;
}

const TIMELINE_MILESTONES: SimplifiedMilestone[] = [
  {
    key: 'placed',
    label: 'Order Placed',
    shortLabel: 'Placed',
    description: 'Order received and awaiting seller confirmation.',
    icon: Clock,
  },
  {
    key: 'packing',
    label: 'Confirmed & Packing',
    shortLabel: 'Packing',
    description: 'Seller confirmed and is preparing your parcel.',
    icon: Package,
  },
  {
    key: 'dispatched',
    label: 'Ready / Dispatched',
    shortLabel: 'Dispatched',
    description: 'Parcel packed and handed off for delivery.',
    icon: PackageCheck,
  },
  {
    key: 'transit',
    label: 'In Transit / Arriving',
    shortLabel: 'Transit',
    description: 'Shipment is on the move to your destination or pickup point.',
    icon: Truck,
  },
  {
    key: 'delivered',
    label: 'Delivered / At Station',
    shortLabel: 'Arrived',
    description: 'Parcel reached destination or collection station.',
    icon: CheckCircle2,
  },
  {
    key: 'picked',
    label: 'Picked by Buyer',
    shortLabel: 'Picked',
    description: 'Verified with unique product pickup code(s) and National ID.',
    icon: ShieldCheck,
  },
];

function getMilestoneIndex(status: SuborderStatus): number {
  switch (status) {
    case 'Pending':
      return 0;
    case 'Confirmed':
    case 'Processing':
      return 1;
    case 'Ready for Pickup':
    case 'Assigned to Courier':
    case 'Picked Up':
      return 2;
    case 'In Transit':
    case 'Out for Delivery':
    case 'Failed Delivery':
      return 3;
    case 'Delivered':
    case 'Arrived at Pickup Station':
    case 'Returned':
      return 4;
    case 'Picked by Buyer':
      return 5;
    case 'Cancelled':
    default:
      return 0;
  }
}

function isSafeHttpUrl(url?: string): boolean {
  return sanitizeSafeUrl(url) !== null;
}

function getOrderProgressPercent(status: SuborderStatus, hasCourier: boolean): number {
  if (status === 'Cancelled') return 0;
  if (status === 'Picked by Buyer' || status === 'Delivered') return 100;
  const map: Record<string, number> = {
    Pending: 12,
    Confirmed: 26,
    Processing: 38,
    'Ready for Pickup': 50,
    'Assigned to Courier': 60,
    'Picked Up': 68,
    'In Transit': 78,
    'Out for Delivery': 86,
    'Arrived at Pickup Station': 90,
    'Failed Delivery': hasCourier ? 76 : 68,
    Returned: 85,
  };
  return map[status] ?? 12;
}

export function OrderMiniProgressBar({
  status,
  hasCourier = false,
}: {
  status: SuborderStatus;
  hasCourier?: boolean;
}) {
  const pct = getOrderProgressPercent(status, hasCourier);
  const isBad = status === 'Failed Delivery' || status === 'Returned' || status === 'Cancelled';
  const isDone = status === 'Delivered' || status === 'Picked by Buyer';

  return (
    <div className="space-y-1">
      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-black/40 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${
            status === 'Failed Delivery'
              ? 'bg-amber-500'
              : status === 'Cancelled' || status === 'Returned'
                ? 'bg-red-500'
                : 'bg-[#1DB954]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#B3B3B3]">
        <span>{isDone ? status : isBad ? status : 'Delivery progress'}</span>
        <span className="font-semibold tabular-nums">{pct}%</span>
      </div>
    </div>
  );
}

function getFulfilmentLabel(method?: string, provider?: string, logisticsName?: string, pickupName?: string): string {
  if (method === 'pickup_station') {
    return pickupName ? `Pick Up Station (${pickupName})` : 'Bonlee Pick Up Station';
  }
  if (method === 'logistics_partner') {
    return logisticsName ? `Logistics (${logisticsName})` : 'Registered Logistics Partner';
  }
  if (method === 'seller_managed') return 'Seller Direct Delivery';
  if (method === 'third_party') {
    return provider ? `3rd-Party (${provider})` : 'Third-Party Courier';
  }
  return 'Standard Fulfilment';
}

export function OrderStatusTracker({
  suborder,
  delivery,
  notifications = [],
  compact = false,
  viewerRole = 'customer',
  userId,
  onNotify,
  onConfirmReceipt,
  onCancelOrder,
  onOpenFullTracking,
}: OrderStatusTrackerProps) {
  const { confirmAction } = useConfirmAction();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'confirm' | 'cancel' | 'pickup_confirm' | null>(null);

  const [plainCodesDoc, setPlainCodesDoc] = useState<BuyerPickupPlainCodesDoc | null>(null);
  const [draftProductCodes, setDraftProductCodes] = useState<Record<string, string>>({});
  const [nationalIdInput, setNationalIdInput] = useState('');
  const [savingPickupProof, setSavingPickupProof] = useState(false);

  const [verifyNationalId, setVerifyNationalId] = useState('');
  const [verifyCodeByProduct, setVerifyCodeByProduct] = useState<Record<string, string>>({});
  const [verifyingProductId, setVerifyingProductId] = useState<string | null>(null);

  useEffect(() => {
    if (viewerRole !== 'customer' || !userId || !suborder.id) {
      setPlainCodesDoc(null);
      return;
    }
    return onSnapshot(
      doc(db, 'users', userId, 'pickupCodes', suborder.id),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as BuyerPickupPlainCodesDoc;
          setPlainCodesDoc(data);
          const prefill: Record<string, string> = {};
          for (const [pid, entry] of Object.entries(data.codes || {})) {
            prefill[pid] = entry.code;
          }
          setDraftProductCodes((prev) => ({ ...prefill, ...prev }));
        } else {
          setPlainCodesDoc(null);
        }
      },
      () => {}
    );
  }, [viewerRole, userId, suborder.id]);

  // Privacy: Customers must NEVER see courier rider identity/details, and sellers only see carrier company/hub
  const showCourierDetails = viewerRole !== 'customer';

  const trackingRef = delivery?.trackingReference || suborder.trackingCode || suborder.orderNumber;
  const courierName =
    viewerRole !== 'customer' && viewerRole !== 'seller'
      ? delivery?.courierName || suborder.courierName
      : undefined;
  const fulfilmentMethod = delivery?.deliveryMethod || suborder.fulfilmentMethod;
  const modeSummary = getOrderModeSummary({
    deliveryMethod: suborder.deliveryMethod,
    fulfilmentMethod,
    pickupPointName: suborder.pickupPointName || delivery?.pickupPointName,
    pickupPointId: suborder.pickupPointId,
    logisticsCompanyName: suborder.logisticsCompanyName || delivery?.logisticsCompanyName,
    thirdPartyProvider: delivery?.thirdPartyProvider,
  });

  const isCancelled = suborder.status === 'Cancelled';
  const isReturned = suborder.status === 'Returned';
  const isFailed = suborder.status === 'Failed Delivery';
  const isPickedByBuyer = suborder.status === 'Picked by Buyer';
  const isDelivered = suborder.status === 'Delivered';
  const isCompleted = isDelivered || isPickedByBuyer;
  const isTerminal = isCancelled || isReturned || isPickedByBuyer;

  const isPickupOrder =
    suborder.deliveryMethod === 'pickup' ||
    fulfilmentMethod === 'pickup_station' ||
    Boolean(suborder.pickupPointId || suborder.pickupPointName);

  const activeMilestones = TIMELINE_MILESTONES.map((stage) => {
    if (stage.key === 'delivered' && !isPickupOrder) {
      return {
        ...stage,
        label: 'At Delivery Area',
        shortLabel: 'Area',
        description: 'Parcel arrived in your delivery area.',
      };
    }
    if (stage.key === 'picked' && !isPickupOrder) {
      return {
        ...stage,
        label: 'Delivered to You',
        shortLabel: 'Delivered',
        description: 'Parcel delivered directly to your address.',
      };
    }
    return stage;
  });

  const milestoneIndex =
    isDelivered && !isPickupOrder ? activeMilestones.length - 1 : getMilestoneIndex(suborder.status);
  const progressPercent = getOrderProgressPercent(suborder.status, Boolean(courierName));
  const lastUpdatedText = formatDateTime(delivery?.updatedAt || suborder.updatedAt || suborder.createdAt);

  const getMilestoneTimestamp = (key: string): string => {
    if (key === 'placed') return formatDateTime(suborder.createdAt);
    if (key === 'dispatched') return formatDateTime(delivery?.pickupTime || delivery?.dispatchTime);
    if (key === 'transit') return formatDateTime(delivery?.dispatchTime);
    if (key === 'delivered' || key === 'picked') return formatDateTime(delivery?.deliveryTime);
    if (activeMilestones[milestoneIndex]?.key === key) {
      return formatDateTime(delivery?.updatedAt || suborder.updatedAt);
    }
    return '';
  };

  const relatedUpdates = notifications
    .filter((n) => {
      const hay = `${n.title} ${n.body}`.toLowerCase();
      return (
        hay.includes(suborder.orderNumber.toLowerCase()) ||
        (trackingRef ? hay.includes(trackingRef.toLowerCase()) : false)
      );
    })
    .slice(0, 5);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleConfirm = async () => {
    if (!onConfirmReceipt || busyAction) return;
    setBusyAction('confirm');
    try {
      await onConfirmReceipt(suborder);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancel = async () => {
    if (!onCancelOrder || busyAction) return;
    setBusyAction('cancel');
    try {
      await onCancelOrder(suborder);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmBuyerPickup = async () => {
    if (busyAction) return;
    const confirmed = await confirmAction({
      title: 'Confirm Pickup with Station Manager',
      message: `Confirm you are collecting order ${suborder.orderNumber} from the pickup station?`,
      confirmLabel: 'Confirm Pickup',
    });
    if (!confirmed) return;
    setBusyAction('pickup_confirm');
    try {
      const res = await confirmBuyerPickupWithManager({
        suborder,
        actorRole: 'customer',
        actorUid: userId,
        actorName: '',
      });
      onNotify?.(
        res.finalizedPickedByBuyer
          ? 'Pickup confirmed with pickup station manager — order marked Picked by Buyer.'
          : 'Your pickup confirmation is saved — awaiting pickup station manager confirmation.'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to confirm pickup.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateAllProductCodes = () => {
    const next: Record<string, string> = { ...draftProductCodes };
    suborder.items.forEach((item, idx) => {
      const existingPicked = suborder.buyerPickupProof?.itemCodes?.[item.productId]?.pickedByBuyer;
      if (!existingPicked) {
        next[item.productId] = generateUniqueProductPickupCode(`P${idx + 1}`);
      }
    });
    setDraftProductCodes(next);
  };

  const handleSaveBuyerCodes = async () => {
    if (!userId) return;
    if (!nationalIdInput.trim() || nationalIdInput.trim().length < 5) {
      onNotify?.('Enter your National ID or Passport number (at least 5 characters).', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Save Pickup Codes & Ownership Proof',
      message: `Lock these per-product pickup codes and National ID ownership proof onto order ${suborder.orderNumber}?`,
      confirmLabel: 'Save Proof',
    });
    if (!confirmed) return;
    const ensuredCodes: Record<string, string> = { ...draftProductCodes };
    suborder.items.forEach((item, idx) => {
      if (!ensuredCodes[item.productId] || ensuredCodes[item.productId].trim().length < 4) {
        ensuredCodes[item.productId] = generateUniqueProductPickupCode(`P${idx + 1}`);
      }
    });
    setDraftProductCodes(ensuredCodes);
    setSavingPickupProof(true);
    try {
      await saveBuyerProductPickupCodes({
        userId,
        suborder,
        nationalIdRaw: nationalIdInput,
        productCodes: ensuredCodes,
      });
      setNationalIdInput('');
      onNotify?.('Unique per-product pickup codes & National ID ownership proof saved.');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to save pickup proof.', 'error');
    } finally {
      setSavingPickupProof(false);
    }
  };

  const handleVerifyProductPickup = async (productId: string) => {
    if (!userId) return;
    const enteredCode = verifyCodeByProduct[productId] || '';
    if (!enteredCode.trim() || !verifyNationalId.trim()) {
      onNotify?.('Enter both the buyer National ID and the product pickup code.', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Verify Product Pickup',
      message: `Verify National ID & product pickup code for item ${productId} on order ${suborder.orderNumber}?`,
      confirmLabel: 'Verify Picked',
    });
    if (!confirmed) return;
    setVerifyingProductId(productId);
    try {
      const actor = viewerRole === 'customer' ? 'seller' : viewerRole;
      const res = await verifyBuyerProductPickup({
        suborder,
        productId,
        enteredCode,
        enteredNationalId: verifyNationalId,
        actorUid: userId,
        actorRole: actor,
      });
      setVerifyCodeByProduct((prev) => ({ ...prev, [productId]: '' }));
      onNotify?.(
        res.allProductsPicked
          ? `All items verified! Order ${suborder.orderNumber} marked as Picked by Buyer.`
          : 'Product pickup code & National ID verified — marked Picked by Buyer.'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Verification failed.', 'error');
    } finally {
      setVerifyingProductId(null);
    }
  };

  const statusTextColor = isCompleted
    ? 'text-[#15803D] dark:text-[#1DB954]'
    : isCancelled
      ? 'text-slate-600 dark:text-[#B3B3B3]'
      : isFailed || isReturned
        ? 'text-red-600 dark:text-red-400'
        : 'text-amber-600 dark:text-[#F59E0B]';

  return (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 sm:p-5 space-y-4 shadow-xs dark:shadow-none">
      {/* Header: Order, Tracking Ref, Live Sync */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[14px] font-extrabold text-slate-900 dark:text-white">
              {suborder.orderNumber}
            </span>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span className="text-[13px] font-semibold text-slate-700 dark:text-[#E5E5E5] truncate">
              {suborder.sellerName}
            </span>
            {!isTerminal && (
              <>
                <span className="text-slate-300 dark:text-white/20">·</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#15803D] dark:text-[#1DB954]">
                  <span className="inline-flex rounded-full h-2 w-2 bg-[#1DB954]" />
                  Live
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-500 dark:text-[#B3B3B3]">
            <span>Tracking:</span>
            <button
              type="button"
              onClick={() => handleCopy(trackingRef, 'tracking')}
              title="Copy tracking number"
              className="inline-flex items-center gap-1.5 font-mono font-bold text-[#15803D] dark:text-[#1DB954] hover:underline"
            >
              <span>{trackingRef}</span>
              {copiedKey === 'tracking' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3 opacity-75" />}
            </button>
            <span className="text-slate-300 dark:text-white/20">·</span>
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-800 dark:text-white">
              Shipping: {modeSummary.shippingModeLabel}
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-[#1DB954]/10 border border-emerald-200 dark:border-[#1DB954]/30 text-[11px] font-bold text-[#15803D] dark:text-[#1DB954]">
              {modeSummary.pickupCollectionLabel}
            </span>
            <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
              ({getFulfilmentLabel(
                fulfilmentMethod,
                delivery?.thirdPartyProvider,
                suborder.logisticsCompanyName || delivery?.logisticsCompanyName,
                suborder.pickupPointName || delivery?.pickupPointName
              )})
            </span>
          </div>
        </div>

        <div className="flex flex-col items-start sm:items-end gap-0.5">
          <span className={`inline-flex items-center gap-1.5 text-[13px] font-bold ${statusTextColor}`}>
            {isCompleted && <CheckCircle2 className="w-4 h-4" />}
            {isFailed && <AlertTriangle className="w-4 h-4" />}
            {isCancelled && <XCircle className="w-4 h-4" />}
            {isReturned && <RotateCcw className="w-4 h-4" />}
            <span>{suborder.status}</span>
          </span>
          {lastUpdatedText && (
            <span className="text-[11px] text-slate-500 dark:text-[#8E8E8E] tabular-nums">
              Updated {lastUpdatedText}
            </span>
          )}
        </div>
      </div>

      {/* Exception / Alert Banner */}
      {(isFailed || isReturned || isCancelled) && (
        <div
          className={`p-3 rounded-[8px] border flex items-start gap-2.5 text-[12.5px] ${
            isCancelled
              ? 'bg-slate-100 dark:bg-[#242424] border-slate-300 dark:border-white/15 text-slate-700 dark:text-[#B3B3B3]'
              : 'bg-red-50 dark:bg-red-500/10 border-red-300 dark:border-red-500/30 text-red-800 dark:text-red-300'
          }`}
        >
          {isCancelled ? (
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-bold">
              {isFailed ? 'Delivery Attempt Notice' : isReturned ? 'Shipment Returned' : 'Order Cancelled'}
            </p>
            <p className="mt-0.5">
              {delivery?.failureReason ||
                (isFailed
                  ? 'Could not complete this drop-off. Support or the seller will contact you to reschedule.'
                  : isReturned
                    ? 'This shipment has been marked as returned to the seller.'
                    : 'This shipment was cancelled and will not be dispatched.')}
            </p>
          </div>
        </div>
      )}

      {/* Overall Linear Progress Bar + 6-Milestone Strip */}
      <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 sm:p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <span className="font-semibold text-slate-700 dark:text-[#E5E5E5]">
            {isCancelled
              ? 'Delivery halted'
              : isPickedByBuyer
                ? 'Picked by Buyer — Verified with code & National ID'
                : isDelivered
                  ? isPickupOrder
                    ? 'Arrived at Pickup Station — Ready for collection'
                    : 'Delivered to You'
                  : activeMilestones[milestoneIndex]?.description || 'Tracking shipment progress'}
          </span>
          <span className="font-bold tabular-nums text-[#15803D] dark:text-[#1DB954] shrink-0">
            {progressPercent}%
          </span>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-black/40 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${
              isFailed
                ? 'bg-amber-500'
                : isCancelled || isReturned
                  ? 'bg-red-500'
                  : 'bg-[#1DB954]'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="grid grid-cols-6 gap-1 sm:gap-2 pt-1">
          {activeMilestones.map((stage, idx) => {
            const StageIcon = stage.icon;
            const completed = !isCancelled && milestoneIndex >= idx;
            const isCurrent = !isCancelled && !isReturned && milestoneIndex === idx && !isPickedByBuyer;

            return (
              <div key={stage.key} className="flex flex-col items-center text-center gap-1.5">
                <div
                  className={`relative w-8 h-8 rounded-full flex items-center justify-center border transition-colors ${
                    isFailed && isCurrent
                      ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-[#F59E0B]'
                      : completed
                        ? 'bg-[#1DB954] border-[#1DB954] text-black'
                        : 'bg-white dark:bg-[#181818] border-slate-300 dark:border-white/15 text-slate-400 dark:text-[#8E8E8E]'
                  }`}
                >
                  <StageIcon className="w-4 h-4 relative z-10" />
                </div>
                <span
                  className={`text-[10px] sm:text-[11px] leading-tight ${
                    completed
                      ? 'font-bold text-slate-900 dark:text-white'
                      : 'font-medium text-slate-500 dark:text-[#8E8E8E]'
                  }`}
                >
                  <span className="sm:hidden">{stage.shortLabel}</span>
                  <span className="hidden sm:inline">{stage.label}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Route & Carrier Summary (Courier Rider card strictly hidden for customers) */}
      <div className={`grid grid-cols-1 ${showCourierDetails ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2.5 text-[12.5px]`}>
        <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-start gap-2.5">
          <Store className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-[#8E8E8E]">
              Vendor / Dispatch
            </p>
            <p className="font-semibold text-slate-900 dark:text-white truncate">{suborder.sellerName}</p>
            {suborder.pickupPointName && (
              <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] truncate">
                Pickup Station: {suborder.pickupPointName}
              </p>
            )}
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-start gap-2.5">
          <MapPin className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-[#8E8E8E]">
              {modeSummary.shippingModeLabel} ({suborder.deliveryCounty})
            </p>
            <p className="text-[11.5px] font-bold text-[#15803D] dark:text-[#1DB954] truncate">
              {modeSummary.pickupCollectionLabel}
            </p>
            <p className="font-semibold text-slate-900 dark:text-white line-clamp-2">
              {viewerRole === 'seller'
                ? suborder.pickupPointName
                  ? `Pickup at: ${suborder.pickupPointName}${suborder.pickupPointId ? ` - ${suborder.pickupPointId}` : ''}`
                  : `${suborder.deliveryCounty} Delivery Zone`
                : formatOrderDestinationSummary({
                    deliveryMethod: suborder.deliveryMethod,
                    deliveryMethodCode: suborder.deliveryMethod === 'pickup' ? 'pickup_station' : undefined,
                    pickupPointName: suborder.pickupPointName || delivery?.pickupPointName,
                    pickupPointCode: suborder.pickupPointId,
                    deliveryAddressText: suborder.deliveryAddressText,
                    deliveryCounty: suborder.deliveryCounty,
                    deliveryTown: suborder.deliveryTown,
                  })}
            </p>
            {viewerRole === 'customer' && isPickupOrder && (
              <p className="text-[11px] text-[#15803D] dark:text-[#4ADE80] font-semibold">
                {plainCodesDoc && Object.values(plainCodesDoc.codes || {})[0]?.code
                  ? `Pickup Code: ${Object.values(plainCodesDoc.codes || {})[0]?.code}`
                  : 'Your Pickup Code will appear here after payment'}
              </p>
            )}
          </div>
        </div>

        {showCourierDetails && (
          <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-start gap-2.5">
            <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-[#8E8E8E]">
                Courier / Carrier Details
              </p>
              <p className="font-semibold text-slate-900 dark:text-white truncate">
                {courierName ||
                  suborder.logisticsCompanyName ||
                  (fulfilmentMethod === 'seller_managed'
                    ? 'Seller Delivery Team'
                    : 'Awaiting Carrier Assignment')}
              </p>
              {sanitizeSafeUrl(delivery?.proofOfDeliveryUrl) && (
                <a
                  href={sanitizeSafeUrl(delivery?.proofOfDeliveryUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#15803D] dark:text-[#1DB954] hover:underline mt-0.5"
                >
                  <span>View Proof of Delivery</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4-Stage Delivery & Pickup Handoff Log */}
      <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>4-Stage Delivery Handoff &amp; Transport Details</span>
          </h3>
          {(suborder.vehicleType || delivery?.vehicleType || suborder.vehiclePlate || delivery?.vehiclePlate) && (
            <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-800 dark:text-white">
              {getVehicleTypeLabel(suborder.vehicleType || delivery?.vehicleType)}
              {(suborder.vehiclePlate || delivery?.vehiclePlate) ? ` · ${suborder.vehiclePlate || delivery?.vehiclePlate}` : ''}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11.5px]">
          <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10">
            <span className="font-semibold text-slate-500 dark:text-[#8E8E8E]">1. Assigned Delivery User</span>
            <p className="font-bold text-slate-900 dark:text-white mt-1 truncate">
              {suborder.driverName || delivery?.driverName || courierName || 'Awaiting assignment'}
            </p>
            {viewerRole !== 'customer' && (suborder.driverContact || delivery?.driverContact) && (
              <p className="text-slate-500 dark:text-[#B3B3B3] mt-0.5 truncate">
                Contact: {suborder.driverContact || delivery?.driverContact}
              </p>
            )}
          </div>
          <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10">
            <span className="font-semibold text-slate-500 dark:text-[#8E8E8E]">2. Rider Receipt</span>
            <p className={`font-bold mt-1 ${suborder.driverConfirmedReceipt ? 'text-[#15803D] dark:text-[#1DB954]' : 'text-slate-600 dark:text-[#B3B3B3]'}`}>
              {suborder.driverConfirmedReceipt ? 'Confirmed for Delivery ✓' : 'Pending Rider Receipt'}
            </p>
          </div>
          <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10">
            <span className="font-semibold text-slate-500 dark:text-[#8E8E8E]">3. Station Arrival</span>
            <p className={`font-bold mt-1 ${suborder.stationArrivalConfirmed ? 'text-[#15803D] dark:text-[#1DB954]' : 'text-slate-600 dark:text-[#B3B3B3]'}`}>
              {suborder.stationArrivalConfirmed
                ? `Arrived ✓${suborder.stationArrivalConfirmedByName ? ` (${suborder.stationArrivalConfirmedByName})` : ''}`
                : 'Pending Station Check-In'}
            </p>
          </div>
          <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10">
            <span className="font-semibold text-slate-500 dark:text-[#8E8E8E]">4. Station &amp; Buyer Pickup</span>
            <p className={`font-bold mt-1 ${
              suborder.stationManagerConfirmedPickup && suborder.buyerConfirmedPickup
                ? 'text-[#15803D] dark:text-[#1DB954]'
                : 'text-slate-700 dark:text-[#E5E5E5]'
            }`}>
              Mgr: {suborder.stationManagerConfirmedPickup ? '✓' : 'Pending'} · Buyer: {suborder.buyerConfirmedPickup ? '✓' : 'Pending'}
            </p>
          </div>
        </div>
      </div>

      {/* Per-Product Shipment Tracking */}
      <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Package className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Items in Shipment ({suborder.items.length})</span>
          </h3>
          <span className="text-[12px] font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
            {formatKES(suborder.subtotalKES + suborder.deliveryFeeKES)}
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {suborder.items.map((item, idx) => {
            const proofEntry = suborder.buyerPickupProof?.itemCodes?.[item.productId];
            const itemStatus: SuborderStatus =
              item.itemStatus ||
              (proofEntry?.pickedByBuyer ? 'Picked by Buyer' : suborder.status);
            const itemPicked = itemStatus === 'Picked by Buyer';
            const plainCode = plainCodesDoc?.codes?.[item.productId]?.code;

            return (
              <div
                key={`${item.productId}-${idx}`}
                className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2.5 text-[12.5px]"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {item.image && (
                    <img
                      src={item.image}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-[6px] object-cover bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="font-semibold text-slate-950 dark:text-white break-words">{item.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                      Product #: <span className="font-mono">{item.productId}</span>
                      {item.sku ? <> · SKU: <span className="font-mono">{item.sku}</span></> : ''}
                      {' '}· Qty {item.quantity}
                      {item.selectedVariation ? ` · ${item.selectedVariation}` : ''}
                      {Array.isArray(item.handlingTags) && item.handlingTags.length > 0
                        ? ` · ${item.handlingTags.join(' · ')}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {viewerRole === 'customer' && plainCode && !itemPicked && (
                    <button
                      type="button"
                      onClick={() => handleCopy(plainCode, item.productId)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1DB954]/10 border border-[#1DB954]/30 font-mono text-[11px] font-bold text-[#15803D] dark:text-[#1DB954]"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>{plainCode}</span>
                      {copiedKey === item.productId ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                  )}
                  {proofEntry && (viewerRole !== 'customer' || !plainCode) && (
                    <span className="font-mono text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                      Code: {proofEntry.codeMasked}
                    </span>
                  )}
                  <span
                    className={`text-[11.5px] font-bold ${
                      itemPicked || itemStatus === 'Delivered'
                        ? 'text-[#15803D] dark:text-[#1DB954]'
                        : 'text-slate-700 dark:text-[#E5E5E5]'
                    }`}
                  >
                    {itemStatus}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Buyer Proof of Pickup Generator (Customer View in Full Mode) */}
      {!compact && viewerRole === 'customer' && userId && !isCancelled && !isReturned && !isPickedByBuyer && (
        <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                <span>Buyer Proof of Pickup (Per-Product Codes &amp; National ID)</span>
              </h3>
              <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
                1. Enter National ID · 2. Generate unique codes · 3. Save proof before collection.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateAllProductCodes}
              className="px-3 py-1.5 rounded-[6px] border border-[#15803D] dark:border-[#1DB954] text-[#15803D] dark:text-[#1DB954] hover:bg-[#1DB954]/10 text-[12px] font-bold"
            >
              Generate Codes
            </button>
          </div>

          {suborder.buyerPickupProof?.nationalIdLast4 && (
            <p className="text-[12px] text-[#15803D] dark:text-[#1DB954] font-semibold">
              Active Ownership Proof: National ID ending ****{suborder.buyerPickupProof.nationalIdLast4}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12.5px]">
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                National ID / Passport Number
              </label>
              <input
                type="text"
                value={nationalIdInput}
                onChange={(e) => setNationalIdInput(e.target.value)}
                placeholder="Enter National ID (min 5 chars)"
                className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12.5px] uppercase"
              />
            </div>
          </div>

          <div className="space-y-2">
            {suborder.items.map((item) => {
              const alreadyPicked = suborder.buyerPickupProof?.itemCodes?.[item.productId]?.pickedByBuyer;
              return (
                <div
                  key={item.productId}
                  className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] px-3 py-2 text-[12.5px]"
                >
                  <span className="font-medium text-slate-950 dark:text-white break-words">{item.name}</span>
                  {alreadyPicked ? (
                    <span className="text-[#15803D] dark:text-[#1DB954] font-bold">Picked by Buyer ✓</span>
                  ) : (
                    <input
                      type="text"
                      value={draftProductCodes[item.productId] || ''}
                      onChange={(e) =>
                        setDraftProductCodes((prev) => ({
                          ...prev,
                          [item.productId]: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="Unique code"
                      className="w-44 h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] font-mono text-[12px] font-bold text-slate-900 dark:text-white uppercase"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={savingPickupProof}
            onClick={handleSaveBuyerCodes}
            className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-[12.5px] font-bold rounded-[6px]"
          >
            {savingPickupProof ? 'Saving Proof...' : 'Save Pickup Codes & National ID Proof'}
          </button>
        </div>
      )}

      {/* Delivery Shop / Partner Code & National ID Verification (Non-Customer View) */}
      {!compact && viewerRole !== 'customer' && userId && !isCancelled && !isReturned && (
        <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
          <div>
            <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Verify Buyer Pickup Code &amp; National ID</span>
            </h3>
            <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
              {suborder.buyerPickupProof
                ? `Buyer ownership proof active (ID ending ****${suborder.buyerPickupProof.nationalIdLast4}). Verify ID and each product code to mark Picked by Buyer.`
                : 'Waiting for buyer to generate per-product pickup codes and National ID ownership proof.'}
            </p>
          </div>

          {suborder.buyerPickupProof && !isPickedByBuyer && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  Buyer National ID / Passport (Ends ****{suborder.buyerPickupProof.nationalIdLast4})
                </label>
                <input
                  type="text"
                  value={verifyNationalId}
                  onChange={(e) => setVerifyNationalId(e.target.value)}
                  placeholder="Enter buyer National ID"
                  className="w-full max-w-xs h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12.5px] uppercase"
                />
              </div>

              <div className="space-y-2">
                {suborder.items.map((item) => {
                  const entry = suborder.buyerPickupProof?.itemCodes?.[item.productId];
                  const done = entry?.pickedByBuyer;
                  return (
                    <div
                      key={item.productId}
                      className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] px-3 py-2 text-[12.5px]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-950 dark:text-white break-words">{item.name}</p>
                        <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                          Expected mask: {entry?.codeMasked || 'Not set'}
                        </p>
                      </div>
                      {done ? (
                        <span className="text-[#15803D] dark:text-[#1DB954] text-[12px] font-bold">
                          Picked by Buyer ✓
                        </span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={verifyCodeByProduct[item.productId] || ''}
                            onChange={(e) =>
                              setVerifyCodeByProduct((prev) => ({
                                ...prev,
                                [item.productId]: e.target.value.toUpperCase(),
                              }))
                            }
                            placeholder="Product code"
                            className="w-36 h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] font-mono text-[12px] text-slate-900 dark:text-white uppercase"
                          />
                          <button
                            type="button"
                            disabled={verifyingProductId === item.productId}
                            onClick={() => handleVerifyProductPickup(item.productId)}
                            className="px-3 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-[12px] font-bold rounded-[6px]"
                          >
                            {verifyingProductId === item.productId ? 'Verifying...' : 'Verify Picked'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Simplified 6-Step Real-Time Timeline & Live Updates (Full Mode Only) */}
      {!compact && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <div className="lg:col-span-7 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white">Delivery Timeline</h3>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-[#B3B3B3] tabular-nums">
                {isCancelled ? 'Cancelled' : `Step ${milestoneIndex + 1} of ${TIMELINE_MILESTONES.length}`}
              </span>
            </div>

            <ol className="space-y-0">
              {TIMELINE_MILESTONES.map((stage, idx) => {
                const StageIcon = stage.icon;
                const isLast = idx === TIMELINE_MILESTONES.length - 1;
                const reached = !isCancelled && milestoneIndex >= idx;
                const isCurrent = !isCancelled && !isReturned && milestoneIndex === idx && !isPickedByBuyer;
                const stageTs = reached ? getMilestoneTimestamp(stage.key) : '';

                return (
                  <li key={stage.key} className="relative flex gap-3 pb-4 last:pb-0">
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-[13px] top-7 bottom-0 w-0.5 ${
                          !isCancelled && milestoneIndex > idx
                            ? 'bg-[#1DB954]'
                            : 'bg-slate-200 dark:bg-white/10'
                        }`}
                      />
                    )}
                    <div
                      className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                        isCurrent && isFailed
                          ? 'bg-red-500 border-red-500 text-white'
                          : isCurrent
                            ? 'bg-[#1DB954] border-[#1DB954] text-black ring-4 ring-[#1DB954]/20'
                            : reached
                              ? 'bg-[#1DB954] border-[#1DB954] text-black'
                              : 'bg-white dark:bg-[#181818] border-slate-300 dark:border-white/15 text-slate-400 dark:text-[#8E8E8E]'
                      }`}
                    >
                      <StageIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0 pt-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span
                          className={`text-[13px] ${
                            reached
                              ? 'font-bold text-slate-900 dark:text-white'
                              : 'font-medium text-slate-500 dark:text-[#8E8E8E]'
                          }`}
                        >
                          {stage.label}
                          {isCurrent && (
                            <span className="ml-2 text-[11px] font-bold text-[#15803D] dark:text-[#1DB954]">
                              · {isFailed ? 'Attention Needed' : 'Current'}
                            </span>
                          )}
                        </span>
                        {stageTs && (
                          <span className="text-[11px] text-slate-500 dark:text-[#B3B3B3] tabular-nums">
                            {stageTs}
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-[12px] mt-0.5 ${
                          reached ? 'text-slate-600 dark:text-[#B3B3B3]' : 'text-slate-400 dark:text-[#8E8E8E]'
                        }`}
                      >
                        {stage.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="lg:col-span-5 space-y-3">
            <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-2.5">
              <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white">Live Updates</h3>
              {relatedUpdates.length === 0 ? (
                <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                  Status updates from the seller, pickup station, and carrier will appear here automatically.
                </p>
              ) : (
                <div className="space-y-2">
                  {relatedUpdates.map((upd) => (
                    <div
                      key={upd.id}
                      className="p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[12px] space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white truncate">{upd.title}</span>
                        <span className="text-[10.5px] text-slate-500 dark:text-[#8E8E8E] tabular-nums shrink-0">
                          {formatDateTime(upd.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-[#B3B3B3]">{upd.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Action Footer */}
      {(onOpenFullTracking ||
        (['Picked Up', 'In Transit', 'Out for Delivery'].includes(suborder.status) && onConfirmReceipt) ||
        (viewerRole === 'customer' &&
          !suborder.buyerConfirmedPickup &&
          ['Ready for Pickup', 'Assigned to Courier', 'Picked Up', 'In Transit', 'Out for Delivery', 'Arrived at Pickup Station', 'Delivered'].includes(suborder.status)) ||
        (suborder.status === 'Pending' && onCancelOrder)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {viewerRole === 'customer' &&
              !suborder.buyerConfirmedPickup &&
              ['Ready for Pickup', 'Assigned to Courier', 'Picked Up', 'In Transit', 'Out for Delivery', 'Arrived at Pickup Station', 'Delivered'].includes(suborder.status) && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleConfirmBuyerPickup}
                  className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-60 text-black rounded-[6px] text-[12.5px] font-bold transition-colors"
                >
                  {busyAction === 'pickup_confirm' ? 'Confirming Pickup...' : 'Confirm Pickup with Station Manager'}
                </button>
              )}
            {['Picked Up', 'In Transit', 'Out for Delivery'].includes(suborder.status) && onConfirmReceipt && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleConfirm}
                className="px-3.5 py-1.5 border border-[#15803D] dark:border-[#1DB954] text-[#15803D] dark:text-[#1DB954] hover:bg-[#1DB954]/10 disabled:opacity-60 rounded-[6px] text-[12.5px] font-bold transition-colors"
              >
                {busyAction === 'confirm' ? 'Confirming...' : 'Confirm Delivery'}
              </button>
            )}
            {suborder.status === 'Pending' && onCancelOrder && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleCancel}
                className="px-3.5 py-1.5 border border-slate-300 dark:border-white/15 text-slate-700 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white rounded-[6px] text-[12.5px] font-medium"
              >
                {busyAction === 'cancel' ? 'Cancelling...' : 'Cancel Order'}
              </button>
            )}
          </div>

          {onOpenFullTracking && (
            <button
              type="button"
              onClick={() => onOpenFullTracking(suborder)}
              className="px-3.5 py-1.5 rounded-[6px] border border-slate-300 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white text-[12.5px] font-semibold transition-colors ml-auto"
            >
              View Live Timeline &amp; Pickup Codes →
            </button>
          )}
        </div>
      )}
    </div>
  );
}
