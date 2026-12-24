import { Address } from '../types/marketplace';
import type { DeliveryMethodCode, DeliveryRate, DeliveryZone, PickupStation } from '../types/logistics';
import {
  computeMultivendorBreakdown,
  CanonicalProductRef,
  CanonicalSettingsRef,
} from '../lib/checkoutMath';

export type DeliverToMode = 'pickup_station' | 'home_delivery' | 'office_delivery';

export interface StoredDeliveryPreference {
  method: DeliverToMode | null;
  stationId: string;
  addressId: string;
  county: string;
  town: string;
}

const LOCAL_PREF_KEY = 'adbay_delivery_pref_v1';
const SESSION_PREF_KEY = 'adbay_preferred_delivery';
const GUEST_ADDRESSES_KEY = 'adbay_guest_addresses_v1';

export const DELIVERY_PREF_EVENT = 'adbay:delivery-pref-changed';

export function loadDeliveryPreference(): StoredDeliveryPreference {
  const fallback: StoredDeliveryPreference = {
    method: null,
    stationId: '',
    addressId: '',
    county: 'Nairobi',
    town: 'CBD / City Centre',
  };
  try {
    const localRaw = localStorage.getItem(LOCAL_PREF_KEY);
    if (localRaw) {
      const parsed = JSON.parse(localRaw) as Partial<StoredDeliveryPreference>;
      const method =
        parsed.method === 'pickup_station' ||
        parsed.method === 'home_delivery' ||
        parsed.method === 'office_delivery'
          ? parsed.method
          : null;
      return {
        method,
        stationId: typeof parsed.stationId === 'string' ? parsed.stationId : '',
        addressId: typeof parsed.addressId === 'string' ? parsed.addressId : '',
        county: typeof parsed.county === 'string' && parsed.county.trim() ? parsed.county : 'Nairobi',
        town: typeof parsed.town === 'string' && parsed.town.trim() ? parsed.town : 'CBD / City Centre',
      };
    }
    const sessionRaw = sessionStorage.getItem(SESSION_PREF_KEY);
    if (sessionRaw) {
      const parsed = JSON.parse(sessionRaw) as {
        county?: string;
        town?: string;
        pickupPointId?: string;
      };
      return {
        ...fallback,
        county: parsed.county || 'Nairobi',
        town: parsed.town || 'CBD / City Centre',
        stationId: parsed.pickupPointId || '',
      };
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function saveDeliveryPreference(partial: Partial<StoredDeliveryPreference>): StoredDeliveryPreference {
  const current = loadDeliveryPreference();
  const next: StoredDeliveryPreference = {
    method: partial.method !== undefined ? partial.method : current.method,
    stationId: partial.stationId !== undefined ? partial.stationId : current.stationId,
    addressId: partial.addressId !== undefined ? partial.addressId : current.addressId,
    county: partial.county !== undefined && partial.county ? partial.county : current.county,
    town: partial.town !== undefined ? partial.town : current.town,
  };
  try {
    localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  try {
    sessionStorage.setItem(
      SESSION_PREF_KEY,
      JSON.stringify({
        county: next.county,
        town: next.town,
        pickupPointId: next.method === 'pickup_station' ? next.stationId : '',
      })
    );
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent(DELIVERY_PREF_EVENT, { detail: next }));
  } catch {
    // ignore event errors
  }
  return next;
}

export function resetDeliveryPreference(): StoredDeliveryPreference {
  const cleared: StoredDeliveryPreference = {
    method: null,
    stationId: '',
    addressId: '',
    county: 'Nairobi',
    town: 'CBD / City Centre',
  };
  try {
    localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify(cleared));
  } catch {
    // ignore storage errors
  }
  try {
    sessionStorage.removeItem(SESSION_PREF_KEY);
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent(DELIVERY_PREF_EVENT, { detail: cleared }));
  } catch {
    // ignore event errors
  }
  return cleared;
}

export function loadGuestAddresses(): Address[] {
  try {
    const raw = localStorage.getItem(GUEST_ADDRESSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Address[]) : [];
  } catch {
    return [];
  }
}

export function saveGuestAddresses(list: Address[]): void {
  try {
    localStorage.setItem(GUEST_ADDRESSES_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function classifyAddressType(addr: Pick<Address, 'label'>): DeliverToMode {
  const lbl = String(addr.label || '').trim();
  if (/^pickup:/i.test(lbl) || /\bpick[\s-]?up\s*station\b/i.test(lbl)) {
    return 'pickup_station';
  }
  if (/\b(office|work|business|hq|company)\b/i.test(lbl)) {
    return 'office_delivery';
  }
  return 'home_delivery';
}

export function isStationFull(station: Pick<PickupStation, 'activeParcelsCount' | 'capacityParcels'>): boolean {
  const cap = Number(station.capacityParcels ?? 250);
  const load = Number(station.activeParcelsCount ?? 0);
  return cap > 0 && load >= cap;
}

export function formatStationOptionLabel(station: PickupStation): string {
  const load = Math.max(0, Number(station.activeParcelsCount ?? 0));
  const cap = Math.max(1, Number(station.capacityParcels ?? 250));
  const hours = station.operatingHours?.trim() || 'Mon-Sat 8am-6pm';
  const code = station.stationCode?.trim() ? ` - ${station.stationCode.trim()}` : '';
  return `${station.name}${code} - ${station.town}, ${station.county} - Load ${load} / ${cap} - Open ${hours}`;
}

export function getDeliveryEtaText(method: DeliverToMode, county?: string): string {
  if (method === 'pickup_station') {
    return 'Ready in 12-36 hrs';
  }
  const c = (county || '').trim().toLowerCase();
  if (c === 'nairobi') {
    return 'Tomorrow - Same-day Nairobi';
  }
  if (c === 'kiambu' || c === 'machakos' || c === 'kajiado') {
    return '1-2 days metro delivery';
  }
  return '1-3 days nationwide';
}

export function getDeliveryModeShortName(method: DeliverToMode | null | undefined): string {
  if (method === 'pickup_station') return 'Pick Up Station';
  if (method === 'office_delivery') return 'Office';
  if (method === 'home_delivery') return 'Home';
  return 'Select delivery';
}

export function computeFeeForDeliveryOption(params: {
  method: DeliverToMode;
  county: string;
  town: string;
  pickupStation?: PickupStation | null;
  items: Array<{ productId: string; quantity: number; selectedVariation?: string }>;
  productsById: Map<string, CanonicalProductRef>;
  categoryRates?: Record<string, number>;
  sellerRates?: Record<string, number>;
  settings: CanonicalSettingsRef;
  deliveryZones?: DeliveryZone[];
  deliveryRates?: DeliveryRate[];
}): number {
  const {
    method,
    county,
    town,
    pickupStation,
    items,
    productsById,
    categoryRates,
    sellerRates,
    settings,
    deliveryZones,
    deliveryRates,
  } = params;

  if (items.length === 0) {
    if (method === 'pickup_station') {
      return (pickupStation?.feeKES && pickupStation.feeKES > 0 ? pickupStation.feeKES : undefined)
        ?? settings.pickupBaseFeeKES
        ?? 170;
    }
    return settings.standardDeliveryFeeKES;
  }

  try {
    return computeMultivendorBreakdown({
      items,
      productsById,
      categoryRates,
      sellerRates,
      coupon: null,
      deliveryMethod: method === 'pickup_station' ? 'pickup' : 'standard',
      deliveryMethodCode: method as DeliveryMethodCode,
      speedTier: 'standard',
      settings,
      pickupStation: method === 'pickup_station' ? pickupStation || null : null,
      deliveryZones,
      deliveryRates,
      useDynamicPricing: false,
      deliveryCounty: method === 'pickup_station' ? (pickupStation?.county || county) : county,
      deliveryTown: method === 'pickup_station' ? (pickupStation?.town || town) : town,
    }).deliveryFeeKES;
  } catch {
    if (method === 'pickup_station') {
      return (pickupStation?.feeKES && pickupStation.feeKES > 0 ? pickupStation.feeKES : undefined)
        ?? settings.pickupBaseFeeKES
        ?? 170;
    }
    return settings.standardDeliveryFeeKES;
  }
}

export function formatOrderDestinationSummary(params: {
  deliveryMethod?: string;
  deliveryMethodCode?: string;
  pickupPointName?: string;
  pickupPointCode?: string;
  deliveryAddressText?: string;
  deliveryCounty?: string;
  deliveryTown?: string;
}): string {
  const {
    deliveryMethod,
    deliveryMethodCode,
    pickupPointName,
    pickupPointCode,
    deliveryAddressText,
    deliveryCounty,
    deliveryTown,
  } = params;
  const isPickup =
    deliveryMethod === 'pickup' ||
    deliveryMethodCode === 'pickup_station' ||
    Boolean(pickupPointName);

  if (isPickup) {
    const station = pickupPointName || deliveryAddressText || 'Pick Up Station';
    const code = pickupPointCode && !station.includes(pickupPointCode) ? ` - ${pickupPointCode}` : '';
    return `Pickup at: ${station}${code}`;
  }

  const label = deliveryMethodCode === 'office_delivery' ? 'Office' : 'Home';
  const loc =
    deliveryTown && deliveryCounty
      ? `${deliveryTown}, ${deliveryCounty}`
      : deliveryAddressText || deliveryCounty || 'Saved Address';
  return `Deliver to: ${label} - ${loc}`;
}
