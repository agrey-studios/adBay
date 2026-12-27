export type TwoModeDeliveryCode = 'home_delivery' | 'pickup_station';

export type HomeDeliveryFlowStatus =
  | 'confirmed'
  | 'preparing'
  | 'out_for_delivery'
  | 'arrived'
  | 'buyer_confirmed';

export type PickupStationFlowStatus =
  | 'confirmed'
  | 'preparing'
  | 'on_way_to_station'
  | 'arrived_at_station'
  | 'ready_for_pickup'
  | 'collected'
  | 'buyer_confirmed';

export type DeliveryFlowStatus = HomeDeliveryFlowStatus | PickupStationFlowStatus;

export const HOME_DELIVERY_STEPS: Array<{ status: HomeDeliveryFlowStatus; label: string }> = [
  { status: 'confirmed', label: 'Order Confirmed' },
  { status: 'preparing', label: 'Preparing' },
  { status: 'out_for_delivery', label: 'Out for Delivery' },
  { status: 'arrived', label: 'Arrived / Delivered' },
  { status: 'buyer_confirmed', label: 'Buyer Confirmed Received' },
];

export const PICKUP_STATION_STEPS: Array<{ status: PickupStationFlowStatus; label: string }> = [
  { status: 'confirmed', label: 'Order Confirmed' },
  { status: 'preparing', label: 'Preparing' },
  { status: 'on_way_to_station', label: 'On Way to Pickup Station' },
  { status: 'arrived_at_station', label: 'Arrived at Pickup Station' },
  { status: 'ready_for_pickup', label: 'Ready for Pickup' },
  { status: 'collected', label: 'Collected' },
  { status: 'buyer_confirmed', label: 'Buyer Confirmed' },
];

export const ARRIVED_REMINDER_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const MAX_ARRIVED_REMINDERS = 2;
export const AUTO_COMPLETE_DELAY_MS = 48 * 60 * 60 * 1000;
export const PICKUP_COLLECTION_WINDOW_DAYS = 3;

export function getFlowSteps(mode: TwoModeDeliveryCode) {
  return mode === 'pickup_station' ? PICKUP_STATION_STEPS : HOME_DELIVERY_STEPS;
}

export function isArrivedOrLater(mode: TwoModeDeliveryCode, status: DeliveryFlowStatus): boolean {
  if (mode === 'home_delivery') {
    return status === 'arrived' || status === 'buyer_confirmed';
  }
  return (
    status === 'arrived_at_station' ||
    status === 'ready_for_pickup' ||
    status === 'collected' ||
    status === 'buyer_confirmed'
  );
}

/**
 * Enforces strict step order so sellers cannot skip the Arrived step
 * before an order is completed or confirmed by the buyer.
 */
export function canAdvanceDeliveryStatus(params: {
  mode: TwoModeDeliveryCode;
  currentStatus: DeliveryFlowStatus;
  nextStatus: DeliveryFlowStatus;
  locationConfirmed?: boolean;
}): { allowed: boolean; reason?: string } {
  const { mode, currentStatus, nextStatus, locationConfirmed } = params;
  const steps = getFlowSteps(mode);
  const currentIdx = steps.findIndex((s) => s.status === currentStatus);
  const nextIdx = steps.findIndex((s) => s.status === nextStatus);

  if (currentIdx === -1 || nextIdx === -1) {
    return { allowed: false, reason: 'Invalid delivery status transition.' };
  }
  if (nextIdx <= currentIdx) {
    return { allowed: false, reason: 'Cannot move order backwards in the timeline.' };
  }

  // Never allow skipping Arrived / Arrived at Station
  const arrivedIdx = steps.findIndex(
    (s) => s.status === (mode === 'home_delivery' ? 'arrived' : 'arrived_at_station')
  );
  if (currentIdx < arrivedIdx && nextIdx > arrivedIdx) {
    return {
      allowed: false,
      reason:
        mode === 'home_delivery'
          ? 'Cannot skip "Arrived / Delivered". Mark the order as arrived first.'
          : 'Cannot skip "Arrived at Pickup Station". Mark arrival at the station first.',
    };
  }

  if (
    (nextStatus === 'arrived' || nextStatus === 'arrived_at_station') &&
    locationConfirmed === false
  ) {
    return {
      allowed: false,
      reason:
        mode === 'home_delivery'
          ? 'Please confirm your delivery location matches the buyer set address.'
          : 'Please confirm drop-off at the selected pickup station.',
    };
  }

  return { allowed: true };
}

export function canBuyerConfirmReceipt(
  mode: TwoModeDeliveryCode,
  currentStatus: DeliveryFlowStatus
): boolean {
  if (mode === 'home_delivery') {
    return currentStatus === 'arrived';
  }
  return currentStatus === 'arrived_at_station' || currentStatus === 'ready_for_pickup' || currentStatus === 'collected';
}

export function generateUniquePickupCode(orderIdOrNumber: string, salt = ''): string {
  const seed = `${orderIdOrNumber}:${salt}:${Date.now()}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = Math.abs(hash) % 1000000;
  return String(num).padStart(6, '0');
}

export function shouldSendArrivedReminder(params: {
  arrivedAtMs: number;
  nowMs: number;
  remindersSent: number;
  lastReminderAtMs?: number;
  buyerConfirmed: boolean;
  collected: boolean;
}): boolean {
  if (params.buyerConfirmed || params.collected) return false;
  if (params.remindersSent >= MAX_ARRIVED_REMINDERS) return false;
  const referenceMs =
    params.remindersSent === 0 ? params.arrivedAtMs : params.lastReminderAtMs ?? params.arrivedAtMs;
  return params.nowMs - referenceMs >= ARRIVED_REMINDER_INTERVAL_MS;
}

export function shouldAutoCompleteOrder(params: {
  arrivedAtMs: number;
  nowMs: number;
  hasProofUploaded: boolean;
  hasDispute: boolean;
  alreadyConfirmed: boolean;
}): boolean {
  if (params.alreadyConfirmed || params.hasDispute || !params.hasProofUploaded) return false;
  return params.nowMs - params.arrivedAtMs >= AUTO_COMPLETE_DELAY_MS;
}

/**
 * Privacy helper: Push/SMS previews must NEVER expose a buyer's full home street address.
 * Returns only area + town (or station name + town).
 */
export function buildSafeDeliveryAreaLabel(params: {
  mode: TwoModeDeliveryCode;
  areaEstate?: string;
  town?: string;
  stationName?: string;
}): string {
  if (params.mode === 'pickup_station') {
    const parts = [params.stationName, params.town].map((s) => (s || '').trim()).filter(Boolean);
    return parts.join(', ') || 'Pickup Station';
  }
  const parts = [params.areaEstate, params.town].map((s) => (s || '').trim()).filter(Boolean);
  return parts.join(', ') || 'your delivery area';
}
