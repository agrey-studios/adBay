import type { FulfilmentMethod, MarketplaceSettings, Product, Seller, Store } from '../types/marketplace';
import { formatKES } from '../utils/format';

export type SellerDeliveryOptionCode =
  | 'seller_pickup'
  | 'courier_delivery'
  | 'pickup_station';

export type PreferredTimeSlot = 'Morning' | 'Afternoon' | 'Evening' | '';

export interface SellerDeliveryConfig {
  /** 1. Pickup from Seller (Free, town/area only publicly) */
  pickupEnabled: boolean;
  /** Public town/area shown before order confirmation (never exact street/home address) */
  pickupArea: string;
  /** Private exact pickup address — revealed only to confirmed/paid buyers */
  pickupExactAddress?: string;
  pickupHours: string;

  /** 2. Seller Delivery (Seller delivers directly) */
  sellerDeliveryEnabled: boolean;
  sellerDeliveryFeeKES: number;
  sellerDeliveryFreeThresholdKES?: number;
  /** Areas/towns/counties served (empty = serves seller's main county/default towns) */
  sellerDeliveryAreas: string[];
  sellerDeliveryEta: string;
  sellerDeliveryHours?: string;
  sellerDeliveryMinOrderKES?: number;
  sellerDeliveryPaused: boolean;
  sellerDeliveryPauseUntil?: string;
  allowDeliveryDatePicker?: boolean;

  /** 3. Courier Delivery (Platform/partner courier) */
  courierEnabled: boolean;

  /** 4. Cash on Delivery (only shown if seller enables AND option eligible) */
  codEnabled: boolean;
}

export interface ProductDeliveryOverride {
  pickupOnly?: boolean;
  pickupOnlyReason?: string;
  customDeliveryFeeKES?: number;
  deliveryFeeToBeConfirmed?: boolean;
  pickupEnabled?: boolean;
  sellerDeliveryEnabled?: boolean;
  courierEnabled?: boolean;
}

export interface DeliveryOptionChoice {
  code: SellerDeliveryOptionCode;
  label: string;
  shortLabel: string;
  description: string;
  etaText: string;
  feeKES: number;
  isFree: boolean;
  isToBeConfirmed: boolean;
  requiresAddress: boolean;
  available: boolean;
  unavailableReason?: string;
  codAllowed: boolean;
  freeThresholdKES?: number;
  freeThresholdRemainingKES?: number;
  pickupArea?: string;
  pickupHours?: string;
  areasServed?: string[];
  fulfilmentMethod: FulfilmentMethod;
  legacyMethod: 'pickup' | 'standard' | 'express';
}

export interface SellerGroupDeliverySelection {
  option: SellerDeliveryOptionCode | null;
  stationId?: string;
  preferredTimeSlot?: PreferredTimeSlot;
  preferredDate?: string;
  deliveryNotes?: string;
}

export interface BuyerDeliveryAddressInput {
  fullName: string;
  phone: string;
  county: string;
  town: string;
  areaEstate: string;
  streetBuilding: string;
  notes?: string;
}

export interface CheckoutSellerGroupInput {
  sellerId: string;
  sellerName: string;
  subtotalKES: number;
  products: Array<{ product: Product; quantity: number }>;
  seller?: Partial<Seller> | null;
  store?: Partial<Store> | null;
  courierFeeKES: number;
  courierEtaText?: string;
  courierName?: string;
  pickupStationFeeKES: number;
  pickupStationAvailable: boolean;
  pickupStationEtaText?: string;
  settings?: Partial<MarketplaceSettings>;
  buyerTown?: string;
  buyerCounty?: string;
  /** Admin-level flag for whether Pickup Station option is enabled globally */
  pickupStationsEnabled?: boolean;
  /** Override config (e.g. from /api/delivery/seller-config) */
  configOverride?: Partial<SellerDeliveryConfig> | null;
}

function normText(s?: string | null): string {
  return (s || '').trim().toLowerCase();
}

export function extractCountyFromLocation(location?: string): string {
  const loc = (location || '').trim();
  if (!loc) return '';
  const parts = loc.split(',').map((p) => p.trim()).filter(Boolean);
  return parts[parts.length - 1] || loc;
}

export function parseAreasInput(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 30);
}

/** Extracts SellerDeliveryConfig safely from seller/store docs + optional override. */
export function resolveSellerDeliveryConfig(
  seller?: Partial<Seller> | null,
  store?: Partial<Store> | null,
  override?: Partial<SellerDeliveryConfig> | null
): SellerDeliveryConfig {
  const liveCfg =
    ((seller?.live_data as Record<string, unknown> | undefined)?.deliveryConfig as
      | Partial<SellerDeliveryConfig>
      | undefined) ||
    ((store?.live_data as Record<string, unknown> | undefined)?.deliveryConfig as
      | Partial<SellerDeliveryConfig>
      | undefined) ||
    {};

  const rawLocation = (store?.location || seller?.location || '').trim();
  const baseCounty = extractCountyFromLocation(rawLocation);
  const openingHours =
    override?.pickupHours ??
    liveCfg.pickupHours ??
    store?.openingHours ??
    seller?.openingHours ??
    '';

  const mergedAreas =
    Array.isArray(override?.sellerDeliveryAreas) && override.sellerDeliveryAreas.length > 0
      ? override.sellerDeliveryAreas
      : Array.isArray(liveCfg.sellerDeliveryAreas) && liveCfg.sellerDeliveryAreas.length > 0
        ? liveCfg.sellerDeliveryAreas
        : baseCounty
          ? [baseCounty]
          : [];

  return {
    pickupEnabled: override?.pickupEnabled ?? liveCfg.pickupEnabled ?? true,
    pickupArea: override?.pickupArea ?? liveCfg.pickupArea ?? rawLocation,
    pickupExactAddress: override?.pickupExactAddress ?? liveCfg.pickupExactAddress ?? '',
    pickupHours: openingHours,
    sellerDeliveryEnabled: override?.sellerDeliveryEnabled ?? liveCfg.sellerDeliveryEnabled ?? true,
    sellerDeliveryFeeKES: Math.max(
      0,
      Number(override?.sellerDeliveryFeeKES ?? liveCfg.sellerDeliveryFeeKES ?? 0)
    ),
    sellerDeliveryFreeThresholdKES:
      override?.sellerDeliveryFreeThresholdKES ?? liveCfg.sellerDeliveryFreeThresholdKES,
    sellerDeliveryAreas: mergedAreas,
    sellerDeliveryEta: override?.sellerDeliveryEta ?? liveCfg.sellerDeliveryEta ?? '',
    sellerDeliveryHours: override?.sellerDeliveryHours ?? liveCfg.sellerDeliveryHours ?? openingHours,
    sellerDeliveryMinOrderKES:
      override?.sellerDeliveryMinOrderKES ?? liveCfg.sellerDeliveryMinOrderKES,
    sellerDeliveryPaused: Boolean(override?.sellerDeliveryPaused ?? liveCfg.sellerDeliveryPaused ?? false),
    sellerDeliveryPauseUntil: override?.sellerDeliveryPauseUntil ?? liveCfg.sellerDeliveryPauseUntil ?? '',
    allowDeliveryDatePicker: Boolean(
      override?.allowDeliveryDatePicker ?? liveCfg.allowDeliveryDatePicker ?? false
    ),
    courierEnabled: override?.courierEnabled ?? liveCfg.courierEnabled ?? true,
    codEnabled: Boolean(override?.codEnabled ?? liveCfg.codEnabled ?? false),
  };
}

export function extractProductDeliveryOverride(product: Product): ProductDeliveryOverride {
  const fromLive =
    ((product.live_data as Record<string, unknown> | undefined)?.deliveryOverride as
      | Partial<ProductDeliveryOverride>
      | undefined) || {};
  const specs = product.specs || {};
  const isBulkyTag =
    Array.isArray(product.handlingTags) &&
    product.handlingTags.some((t) => t === 'bulky' || t === 'heavy' || t === 'oversized');

  return {
    pickupOnly:
      fromLive.pickupOnly ??
      (specs['Delivery Restriction']?.toLowerCase().includes('pickup only') ? true : false),
    pickupOnlyReason:
      fromLive.pickupOnlyReason ||
      (isBulkyTag ? 'Heavy/bulky item — Pickup from seller recommended' : undefined),
    customDeliveryFeeKES:
      typeof fromLive.customDeliveryFeeKES === 'number'
        ? fromLive.customDeliveryFeeKES
        : undefined,
    deliveryFeeToBeConfirmed:
      fromLive.deliveryFeeToBeConfirmed ??
      specs['Delivery Fee']?.toLowerCase().includes('confirmed') ??
      false,
    pickupEnabled: fromLive.pickupEnabled,
    sellerDeliveryEnabled: fromLive.sellerDeliveryEnabled,
    courierEnabled: fromLive.courierEnabled,
  };
}

/** Checks whether a buyer town/county is covered by seller delivery areas. */
export function isAreaServedBySeller(
  areas: string[],
  buyerTown?: string,
  buyerCounty?: string
): boolean {
  const town = normText(buyerTown);
  const county = normText(buyerCounty);
  if (!town && !county) return true; // Town not chosen yet — don't falsely block
  if (!areas || areas.length === 0) return true;

  const normalized = areas.map((a) => normText(a)).filter(Boolean);
  if (normalized.some((a) => a === 'all' || a === 'nationwide' || a === 'kenya')) return true;

  return normalized.some((area) => {
    if (town && (area === town || town.includes(area) || area.includes(town))) return true;
    if (county && (area === county || county.includes(area) || area.includes(county))) return true;
    return false;
  });
}

/**
 * Returns the 4 delivery options filtered & priced for a single seller group inside Checkout.
 * Only shows/enables options permitted by seller/admin settings and product overrides.
 */
export function getAvailableDeliveryOptionsForGroup(
  input: CheckoutSellerGroupInput
): DeliveryOptionChoice[] {
  const config = resolveSellerDeliveryConfig(input.seller, input.store, input.configOverride);
  const overrides = input.products.map(({ product }) => extractProductDeliveryOverride(product));

  const pickupOnlyOverride = overrides.find((o) => o.pickupOnly);
  const allProductsFreeDelivery =
    input.products.length > 0 && input.products.every(({ product }) => product.freeDelivery);

  const pickupEnabled =
    Boolean(config.pickupEnabled) && overrides.every((o) => o.pickupEnabled !== false);
  const courierEnabled =
    !pickupOnlyOverride &&
    Boolean(config.courierEnabled) &&
    overrides.every((o) => o.courierEnabled !== false);
  const pickupStationEnabled =
    !pickupOnlyOverride &&
    (input.pickupStationsEnabled ?? true) &&
    input.pickupStationAvailable;

  const options: DeliveryOptionChoice[] = [];

  // 1. Pickup from Seller (always free, no address form)
  if (pickupEnabled || pickupOnlyOverride) {
    options.push({
      code: 'seller_pickup',
      label: 'Pickup from Seller',
      shortLabel: 'Pickup Free',
      description: config.pickupArea
        ? `Area: ${config.pickupArea} • Exact address & phone shared after order confirmation`
        : 'Exact pickup address & phone shared after order confirmation',
      etaText: config.pickupHours ? `Ready per hours (${config.pickupHours})` : 'Ready after confirmation',
      feeKES: 0,
      isFree: true,
      isToBeConfirmed: false,
      requiresAddress: false,
      available: true,
      codAllowed: Boolean(config.codEnabled),
      pickupArea: config.pickupArea,
      pickupHours: config.pickupHours,
      fulfilmentMethod: 'seller_managed',
      legacyMethod: 'pickup',
    });
  }

  // 2. Courier Delivery
  if (courierEnabled) {
    const adminThreshold =
      typeof input.settings?.freeDeliveryThresholdKES === 'number' &&
      input.settings.freeDeliveryThresholdKES > 0
        ? input.settings.freeDeliveryThresholdKES
        : 0;
    const courierFree = allProductsFreeDelivery || (adminThreshold > 0 && input.subtotalKES >= adminThreshold);
    const courierFee = courierFree ? 0 : Math.max(0, Math.round(input.courierFeeKES));
    options.push({
      code: 'courier_delivery',
      label: 'Courier Delivery',
      shortLabel: courierFee === 0 ? 'FREE' : formatKES(courierFee),
      description: input.courierName
        ? `Tracked dispatch via ${input.courierName}`
        : 'Tracked courier delivery by town/zone • tracking number after dispatch',
      etaText: input.courierEtaText || '',
      feeKES: courierFee,
      isFree: courierFee === 0,
      isToBeConfirmed: false,
      requiresAddress: true,
      available: true,
      codAllowed: false, // Courier prepaid only
      freeThresholdKES: adminThreshold > 0 ? adminThreshold : undefined,
      freeThresholdRemainingKES:
        adminThreshold > 0 && input.subtotalKES < adminThreshold
          ? Math.max(0, adminThreshold - input.subtotalKES)
          : 0,
      fulfilmentMethod: 'logistics_partner',
      legacyMethod: 'standard',
    });
  }

  // 4. Pickup Station / Parcel Office
  if (pickupStationEnabled) {
    const stationFee = Math.max(0, Math.round(input.pickupStationFeeKES));
    options.push({
      code: 'pickup_station',
      label: 'Pickup Station / Parcel Office',
      shortLabel: stationFee === 0 ? 'FREE' : formatKES(stationFee),
      description: 'Collect at an approved parcel office with your pickup code',
      etaText: input.pickupStationEtaText || '',
      feeKES: stationFee,
      isFree: stationFee === 0,
      isToBeConfirmed: false,
      requiresAddress: false,
      available: true,
      codAllowed: false,
      fulfilmentMethod: 'pickup_station',
      legacyMethod: 'pickup',
    });
  }

  // If pickup-only bulky item is in this group, attach helpful reason to the pickup card
  if (pickupOnlyOverride && options.length === 1 && options[0].code === 'seller_pickup') {
    options[0].description = `${pickupOnlyOverride.pickupOnlyReason || 'Heavy/bulky item — Pickup only'}${config.pickupArea ? ` • Area: ${config.pickupArea}` : ''}`;
  }

  return options;
}

/** Validates whether a seller group's selected delivery option and address are complete and permitted. */
export function validateSellerGroupDelivery(params: {
  sellerName: string;
  selection?: SellerGroupDeliverySelection | null;
  options: DeliveryOptionChoice[];
  address: BuyerDeliveryAddressInput;
}): { valid: boolean; error?: string; selectedOption: DeliveryOptionChoice | null } {
  const { sellerName, selection, options, address } = params;
  if (!selection?.option) {
    return {
      valid: false,
      error: `Please select a delivery option for items from ${sellerName}.`,
      selectedOption: null,
    };
  }

  const chosen = options.find((o) => o.code === selection.option) || null;
  if (!chosen) {
    return {
      valid: false,
      error: `Selected delivery option is not available for ${sellerName}.`,
      selectedOption: null,
    };
  }

  if (!chosen.available) {
    return {
      valid: false,
      error:
        chosen.unavailableReason ||
        `Delivery not available for ${sellerName}. Choose Pickup or contact seller.`,
      selectedOption: chosen,
    };
  }

  if (chosen.code === 'pickup_station' && !selection.stationId) {
    return {
      valid: false,
      error: `Please choose a Pickup Station for items from ${sellerName}.`,
      selectedOption: chosen,
    };
  }

  if (chosen.requiresAddress) {
    if (!address.fullName.trim()) {
      return { valid: false, error: 'Enter your full name for delivery.', selectedOption: chosen };
    }
    const digits = address.phone.replace(/\D/g, '');
    if (digits.length < 9) {
      return {
        valid: false,
        error: 'Enter a valid phone / WhatsApp number with country code.',
        selectedOption: chosen,
      };
    }
    if (!address.town.trim()) {
      return { valid: false, error: 'Enter or select your Town/City.', selectedOption: chosen };
    }
    if (!address.areaEstate.trim() && !address.streetBuilding.trim()) {
      return {
        valid: false,
        error: 'Enter your Area/Estate or Street/Building for delivery.',
        selectedOption: chosen,
      };
    }
  }

  return { valid: true, selectedOption: chosen };
}

export interface MultiSellerDeliverySummary {
  allValid: boolean;
  totalDeliveryFeeKES: number;
  hasToBeConfirmed: boolean;
  requiresAddress: boolean;
  allCodEligible: boolean;
  hasAnySelection: boolean;
  groupFees: Array<{
    sellerId: string;
    sellerName: string;
    optionCode: SellerDeliveryOptionCode | null;
    optionLabel: string;
    feeKES: number;
    isToBeConfirmed: boolean;
    etaText: string;
    valid: boolean;
    error?: string;
  }>;
  firstError?: string;
}

export function computeMultiSellerDeliverySummary(
  groups: Array<{
    sellerId: string;
    sellerName: string;
    selection?: SellerGroupDeliverySelection | null;
    options: DeliveryOptionChoice[];
  }>,
  address: BuyerDeliveryAddressInput
): MultiSellerDeliverySummary {
  if (groups.length === 0) {
    return {
      allValid: false,
      totalDeliveryFeeKES: 0,
      hasToBeConfirmed: false,
      requiresAddress: false,
      allCodEligible: false,
      hasAnySelection: false,
      groupFees: [],
      firstError: 'Your cart is empty.',
    };
  }

  let totalDeliveryFeeKES = 0;
  let hasToBeConfirmed = false;
  let requiresAddress = false;
  let allCodEligible = true;
  let allValid = true;
  let hasAnySelection = false;
  let firstError: string | undefined;

  const groupFees = groups.map((g) => {
    const res = validateSellerGroupDelivery({
      sellerName: g.sellerName,
      selection: g.selection,
      options: g.options,
      address,
    });
    const chosen = res.selectedOption;
    if (chosen) {
      hasAnySelection = true;
      if (chosen.requiresAddress) requiresAddress = true;
      if (!chosen.codAllowed) allCodEligible = false;
      if (chosen.isToBeConfirmed) {
        hasToBeConfirmed = true;
      } else if (chosen.available) {
        totalDeliveryFeeKES += chosen.feeKES;
      }
    } else {
      allCodEligible = false;
    }

    if (!res.valid) {
      allValid = false;
      if (!firstError) firstError = res.error;
    }

    return {
      sellerId: g.sellerId,
      sellerName: g.sellerName,
      optionCode: chosen?.code || null,
      optionLabel: chosen?.label || 'Not selected',
      feeKES: chosen && !chosen.isToBeConfirmed ? chosen.feeKES : 0,
      isToBeConfirmed: Boolean(chosen?.isToBeConfirmed),
      etaText: chosen?.etaText || '',
      valid: res.valid,
      error: res.error,
    };
  });

  return {
    allValid,
    totalDeliveryFeeKES,
    hasToBeConfirmed,
    requiresAddress,
    allCodEligible,
    hasAnySelection,
    groupFees,
    firstError,
  };
}

/** Concise one-line delivery summary for ProductDetailPage before checkout. */
export function formatProductDeliverySummary(
  product: Product,
  seller?: Partial<Seller> | null,
  store?: Partial<Store> | null,
  buyerTown?: string,
  buyerCounty?: string
): { summary: string; notDeliveredToTown: boolean; notDeliveredMessage?: string; details: string[] } {
  const cfg = resolveSellerDeliveryConfig(seller, store);
  const ov = extractProductDeliveryOverride(product);

  const parts: string[] = [];
  const details: string[] = [];
  let notDeliveredToTown = false;
  let notDeliveredMessage: string | undefined;

  if (ov.pickupOnly) {
    parts.push('Pickup Free (Only)');
    details.push(`Pickup from Seller: Free${cfg.pickupArea ? ` • Area: ${cfg.pickupArea}` : ''}`);
    if (ov.pickupOnlyReason) details.push(ov.pickupOnlyReason);
    return {
      summary: `Delivery: ${parts.join(' / ')}`,
      notDeliveredToTown: false,
      details,
    };
  }

  if (cfg.pickupEnabled && ov.pickupEnabled !== false) {
    parts.push('Pickup Free');
    details.push(
      `Pickup from Seller: Free${cfg.pickupArea ? ` • ${cfg.pickupArea}` : ''}${cfg.pickupHours ? ` (${cfg.pickupHours})` : ''}`
    );
  }

  if (cfg.courierEnabled && ov.courierEnabled !== false) {
    parts.push('Courier available');
    details.push('Courier Delivery: Fee calculated by town/zone at checkout.');
  }

  if (parts.length === 0) {
    parts.push('Contact seller for delivery');
  }

  return {
    summary: `Delivery: ${parts.join(' / ')}`,
    notDeliveredToTown,
    notDeliveredMessage,
    details,
  };
}
