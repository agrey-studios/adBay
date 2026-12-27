import type { FulfilmentMethod, MarketplaceSettings, Product, Seller, Store } from '../types/marketplace';
import { formatKES } from '../utils/format';

/**
 * Active delivery modes when logisticsCompaniesEnabled is OFF (default):
 * - home_delivery: Door delivery to buyer address
 * - pickup_station: Collect from buyer's selected pickup station
 * Legacy codes ('seller_pickup', 'courier_delivery') remain typed behind the Admin flag.
 */
export type SellerDeliveryOptionCode =
  | 'home_delivery'
  | 'pickup_station'
  | 'seller_pickup'
  | 'courier_delivery';

export type PreferredTimeSlot = 'Morning' | 'Afternoon' | 'Evening' | '';

export interface SellerDeliveryConfig {
  /** 1. Home Delivery (Door delivery to buyer home/office address) */
  homeDeliveryEnabled: boolean;
  homeDeliveryFeeKES: number;
  homeDeliveryFreeThresholdKES?: number;
  homeDeliveryAreas: string[];
  homeDeliveryEta: string;

  /** 2. Pickup Station (Seller drops off at selected station; buyer collects with code) */
  pickupStationEnabled: boolean;
  pickupStationFeeKES: number;
  pickupStationEta: string;
  selectedPickupStationIds?: string[];

  /** Legacy compatibility fields kept disabled when Admin logisticsCompaniesEnabled is OFF */
  pickupEnabled: boolean;
  pickupArea: string;
  pickupExactAddress?: string;
  pickupHours: string;
  sellerDeliveryEnabled: boolean;
  sellerDeliveryFeeKES: number;
  sellerDeliveryFreeThresholdKES?: number;
  sellerDeliveryAreas: string[];
  sellerDeliveryEta: string;
  sellerDeliveryHours?: string;
  sellerDeliveryMinOrderKES?: number;
  sellerDeliveryPaused: boolean;
  sellerDeliveryPauseUntil?: string;
  allowDeliveryDatePicker?: boolean;
  courierEnabled: boolean;
  codEnabled: boolean;
}

export interface ProductDeliveryOverride {
  homeOnly?: boolean;
  pickupOnly?: boolean;
  pickupOnlyReason?: string;
  customDeliveryFeeKES?: number;
  deliveryFeeToBeConfirmed?: boolean;
  homeDeliveryEnabled?: boolean;
  pickupStationEnabled?: boolean;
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
  pickupPersonName?: string;
  pickupPersonPhone?: string;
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
  selectedStationName?: string;
  settings?: Partial<MarketplaceSettings>;
  buyerTown?: string;
  buyerCounty?: string;
  /** Admin-level flag for whether Pickup Station option is enabled globally (default ON) */
  pickupStationsEnabled?: boolean;
  /** Admin-level flag for whether Home Delivery option is enabled globally (default ON) */
  homeDeliveryEnabled?: boolean;
  /** Admin-level flag for legacy Logistics Companies / Courier options (default OFF) */
  logisticsCompaniesEnabled?: boolean;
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
    Array.isArray(override?.homeDeliveryAreas) && override.homeDeliveryAreas.length > 0
      ? override.homeDeliveryAreas
      : Array.isArray(liveCfg.homeDeliveryAreas) && liveCfg.homeDeliveryAreas.length > 0
        ? liveCfg.homeDeliveryAreas
        : Array.isArray(override?.sellerDeliveryAreas) && override.sellerDeliveryAreas.length > 0
          ? override.sellerDeliveryAreas
          : Array.isArray(liveCfg.sellerDeliveryAreas) && liveCfg.sellerDeliveryAreas.length > 0
            ? liveCfg.sellerDeliveryAreas
            : baseCounty
              ? [baseCounty]
              : [];

  const homeFee = Math.max(
    0,
    Number(
      override?.homeDeliveryFeeKES ??
        liveCfg.homeDeliveryFeeKES ??
        override?.sellerDeliveryFeeKES ??
        liveCfg.sellerDeliveryFeeKES ??
        0
    )
  );
  const homeThreshold =
    override?.homeDeliveryFreeThresholdKES ??
    liveCfg.homeDeliveryFreeThresholdKES ??
    override?.sellerDeliveryFreeThresholdKES ??
    liveCfg.sellerDeliveryFreeThresholdKES;
  const homeEta =
    override?.homeDeliveryEta ??
    liveCfg.homeDeliveryEta ??
    override?.sellerDeliveryEta ??
    liveCfg.sellerDeliveryEta ??
    '';

  return {
    homeDeliveryEnabled:
      override?.homeDeliveryEnabled ??
      liveCfg.homeDeliveryEnabled ??
      override?.sellerDeliveryEnabled ??
      liveCfg.sellerDeliveryEnabled ??
      true,
    homeDeliveryFeeKES: homeFee,
    homeDeliveryFreeThresholdKES: homeThreshold,
    homeDeliveryAreas: mergedAreas,
    homeDeliveryEta: homeEta,
    pickupStationEnabled:
      override?.pickupStationEnabled ?? liveCfg.pickupStationEnabled ?? true,
    pickupStationFeeKES: Math.max(
      0,
      Number(override?.pickupStationFeeKES ?? liveCfg.pickupStationFeeKES ?? 0)
    ),
    pickupStationEta: override?.pickupStationEta ?? liveCfg.pickupStationEta ?? '',
    selectedPickupStationIds:
      override?.selectedPickupStationIds ?? liveCfg.selectedPickupStationIds ?? [],
    pickupEnabled: override?.pickupEnabled ?? liveCfg.pickupEnabled ?? true,
    pickupArea: override?.pickupArea ?? liveCfg.pickupArea ?? rawLocation,
    pickupExactAddress: override?.pickupExactAddress ?? liveCfg.pickupExactAddress ?? '',
    pickupHours: openingHours,
    sellerDeliveryEnabled:
      override?.sellerDeliveryEnabled ?? liveCfg.sellerDeliveryEnabled ?? true,
    sellerDeliveryFeeKES: homeFee,
    sellerDeliveryFreeThresholdKES: homeThreshold,
    sellerDeliveryAreas: mergedAreas,
    sellerDeliveryEta: homeEta,
    sellerDeliveryHours: override?.sellerDeliveryHours ?? liveCfg.sellerDeliveryHours ?? openingHours,
    sellerDeliveryMinOrderKES:
      override?.sellerDeliveryMinOrderKES ?? liveCfg.sellerDeliveryMinOrderKES,
    sellerDeliveryPaused: Boolean(
      override?.sellerDeliveryPaused ?? liveCfg.sellerDeliveryPaused ?? false
    ),
    sellerDeliveryPauseUntil:
      override?.sellerDeliveryPauseUntil ?? liveCfg.sellerDeliveryPauseUntil ?? '',
    allowDeliveryDatePicker: Boolean(
      override?.allowDeliveryDatePicker ?? liveCfg.allowDeliveryDatePicker ?? false
    ),
    courierEnabled: override?.courierEnabled ?? liveCfg.courierEnabled ?? false,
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
    homeOnly: Boolean(fromLive.homeOnly),
    pickupOnly:
      fromLive.pickupOnly ??
      (specs['Delivery Restriction']?.toLowerCase().includes('pickup only') ? true : false),
    pickupOnlyReason:
      fromLive.pickupOnlyReason ||
      (isBulkyTag ? 'Heavy/bulky item — Pickup Station or Home Delivery restricted by seller' : undefined),
    customDeliveryFeeKES:
      typeof fromLive.customDeliveryFeeKES === 'number'
        ? fromLive.customDeliveryFeeKES
        : undefined,
    deliveryFeeToBeConfirmed:
      fromLive.deliveryFeeToBeConfirmed ??
      specs['Delivery Fee']?.toLowerCase().includes('confirmed') ??
      false,
    homeDeliveryEnabled: fromLive.homeDeliveryEnabled,
    pickupStationEnabled: fromLive.pickupStationEnabled,
    pickupEnabled: fromLive.pickupEnabled,
    sellerDeliveryEnabled: fromLive.sellerDeliveryEnabled,
    courierEnabled: fromLive.courierEnabled,
  };
}

export function isAreaServedBySeller(
  areas: string[],
  buyerTown?: string,
  buyerCounty?: string
): boolean {
  const town = normText(buyerTown);
  const county = normText(buyerCounty);
  if (!town && !county) return true;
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
 * Returns ONLY the 2 active delivery modes by default:
 *   1. Home Delivery — Door delivery to your address
 *   2. Pickup Station — Collect from [Station Name]
 * Logistics companies / courier door-to-door remain hidden behind Admin setting
 * settings.logisticsCompaniesEnabled (default OFF).
 */
export function getAvailableDeliveryOptionsForGroup(
  input: CheckoutSellerGroupInput
): DeliveryOptionChoice[] {
  const config = resolveSellerDeliveryConfig(input.seller, input.store, input.configOverride);
  const overrides = input.products.map(({ product }) => extractProductDeliveryOverride(product));

  const pickupOnlyOverride = overrides.find((o) => o.pickupOnly);
  const homeOnlyOverride = overrides.find((o) => o.homeOnly);
  const customFeeOverride = overrides.find((o) => typeof o.customDeliveryFeeKES === 'number');
  const tbcOverride = overrides.find((o) => o.deliveryFeeToBeConfirmed);

  const logisticsEnabled = Boolean(
    input.logisticsCompaniesEnabled ?? input.settings?.logisticsCompaniesEnabled ?? false
  );
  const globalHomeEnabled =
    input.homeDeliveryEnabled ?? input.settings?.homeDeliveryEnabled ?? true;
  const globalStationEnabled =
    input.pickupStationsEnabled ?? input.settings?.pickupStationsEnabled ?? true;

  const allProductsFreeDelivery =
    input.products.length > 0 && input.products.every(({ product }) => product.freeDelivery);

  const options: DeliveryOptionChoice[] = [];

  // 1. Home Delivery (Door delivery to buyer's set address)
  const allowHome =
    globalHomeEnabled &&
    !pickupOnlyOverride &&
    Boolean(config.homeDeliveryEnabled) &&
    overrides.every((o) => o.homeDeliveryEnabled !== false);

  if (allowHome || homeOnlyOverride) {
    const threshold =
      typeof config.homeDeliveryFreeThresholdKES === 'number' &&
      config.homeDeliveryFreeThresholdKES > 0
        ? config.homeDeliveryFreeThresholdKES
        : 0;
    const isFree =
      allProductsFreeDelivery ||
      (!customFeeOverride && !tbcOverride && (config.homeDeliveryFeeKES === 0 || (threshold > 0 && input.subtotalKES >= threshold)));
    const baseFee =
      customFeeOverride?.customDeliveryFeeKES !== undefined
        ? Math.max(0, Math.round(customFeeOverride.customDeliveryFeeKES))
        : Math.max(0, Math.round(config.homeDeliveryFeeKES));
    const finalFee = isFree ? 0 : baseFee;
    const areaServed = isAreaServedBySeller(
      config.homeDeliveryAreas,
      input.buyerTown,
      input.buyerCounty
    );

    options.push({
      code: 'home_delivery',
      label: 'Home Delivery',
      shortLabel: !areaServed
        ? 'Unavailable'
        : tbcOverride
          ? 'To Be Confirmed'
          : finalFee === 0
            ? 'KSh 0 (Free)'
            : formatKES(finalFee),
      description:
        config.homeDeliveryAreas.length > 0
          ? `Areas: ${config.homeDeliveryAreas.slice(0, 6).join(', ')} • Delivery fee from Bonlee zone rules`
          : 'Delivered to your home/office address',
      etaText: config.homeDeliveryEta || '',
      feeKES: finalFee,
      isFree: areaServed && !tbcOverride && finalFee === 0,
      isToBeConfirmed: Boolean(tbcOverride),
      requiresAddress: true,
      available: areaServed,
      unavailableReason: areaServed
        ? undefined
        : `Home delivery not available in ${input.buyerTown || input.buyerCounty} for this seller. Try Pickup Station.`,
      codAllowed: Boolean(config.codEnabled),
      freeThresholdKES: threshold > 0 ? threshold : undefined,
      freeThresholdRemainingKES:
        threshold > 0 && input.subtotalKES < threshold
          ? Math.max(0, threshold - input.subtotalKES)
          : 0,
      areasServed: config.homeDeliveryAreas,
      fulfilmentMethod: 'seller_managed',
      legacyMethod: 'standard',
    });
  }

  // 2. Pickup Station (Drop point only — no logistics company branding)
  const allowStation =
    globalStationEnabled &&
    !homeOnlyOverride &&
    Boolean(config.pickupStationEnabled) &&
    overrides.every((o) => o.pickupStationEnabled !== false) &&
    input.pickupStationAvailable;

  if (allowStation || pickupOnlyOverride) {
    const sellerRawCfg = (input.store?.live_data as Record<string, unknown> | undefined)
      ?.deliveryConfig as Record<string, unknown> | undefined;
    const sellerOverrideCfg = (input.seller?.live_data as Record<string, unknown> | undefined)
      ?.deliveryConfig as Record<string, unknown> | undefined;
    const hasExplicitSellerStationFee =
      typeof input.configOverride?.pickupStationFeeKES === 'number' ||
      typeof sellerRawCfg?.pickupStationFeeKES === 'number' ||
      typeof sellerOverrideCfg?.pickupStationFeeKES === 'number';
    const rawStationFee = hasExplicitSellerStationFee
      ? config.pickupStationFeeKES
      : Math.max(0, Math.round(input.pickupStationFeeKES));
    const stationFee = allProductsFreeDelivery ? 0 : Math.max(0, Math.round(rawStationFee));
    const stationLabel = input.selectedStationName
      ? `Pickup Station - Collect from ${input.selectedStationName}`
      : 'Pickup Station - Collect from station';

    options.push({
      code: 'pickup_station',
      label: stationLabel,
      shortLabel: stationFee === 0 ? 'KSh 0 (Free)' : formatKES(stationFee),
      description: pickupOnlyOverride?.pickupOnlyReason
        ? `${pickupOnlyOverride.pickupOnlyReason} • Drop point only, pickup code required`
        : 'Drop point collection • Collect with pickup code',
      etaText: config.pickupStationEta || input.pickupStationEtaText || '',
      feeKES: stationFee,
      isFree: stationFee === 0,
      isToBeConfirmed: false,
      requiresAddress: false,
      available: input.pickupStationAvailable,
      unavailableReason: input.pickupStationAvailable
        ? undefined
        : 'No pickup stations currently active.',
      codAllowed: false,
      fulfilmentMethod: 'pickup_station',
      legacyMethod: 'pickup',
    });
  }

  // Legacy Logistics Company / Courier door-to-door (ONLY when Admin flips logisticsCompaniesEnabled ON)
  if (logisticsEnabled && !pickupOnlyOverride && config.courierEnabled) {
    const courierFee = allProductsFreeDelivery ? 0 : Math.max(0, Math.round(input.courierFeeKES));
    options.push({
      code: 'courier_delivery',
      label: 'Courier Delivery',
      shortLabel: courierFee === 0 ? 'FREE' : formatKES(courierFee),
      description: 'Tracked courier delivery by town/zone',
      etaText: input.courierEtaText || '',
      feeKES: courierFee,
      isFree: courierFee === 0,
      isToBeConfirmed: false,
      requiresAddress: true,
      available: true,
      codAllowed: false,
      fulfilmentMethod: 'logistics_partner',
      legacyMethod: 'standard',
    });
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
      error: 'Select a pickup station or delivery address to continue.',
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
        `Delivery not available for ${sellerName}. Choose the other available option.`,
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

/** Concise delivery summary for ProductDetailPage before checkout. */
export function formatProductDeliverySummary(
  product: Product,
  seller?: Partial<Seller> | null,
  store?: Partial<Store> | null,
  _buyerTown?: string,
  _buyerCounty?: string
): { summary: string; notDeliveredToTown: boolean; notDeliveredMessage?: string; details: string[] } {
  const cfg = resolveSellerDeliveryConfig(seller, store);
  const ov = extractProductDeliveryOverride(product);

  const parts: string[] = [];
  const details: string[] = [];

  if (ov.pickupOnly) {
    return {
      summary: 'Pickup Station only • Fee set by seller',
      notDeliveredToTown: false,
      details: [
        `Pickup Station: ${cfg.pickupStationFeeKES > 0 ? formatKES(cfg.pickupStationFeeKES) : 'FREE'}`,
        ov.pickupOnlyReason || 'Bulky item restricted to Pickup Station.',
      ],
    };
  }

  if (ov.homeOnly) {
    return {
      summary: 'Home Delivery only • Fee set by seller',
      notDeliveredToTown: false,
      details: [
        `Home Delivery: ${cfg.homeDeliveryFeeKES > 0 ? formatKES(cfg.homeDeliveryFeeKES) : 'FREE'}`,
        cfg.homeDeliveryEta ? `Estimated: ${cfg.homeDeliveryEta}` : 'Estimated time confirmed by seller.',
      ],
    };
  }

  if (cfg.homeDeliveryEnabled && ov.homeDeliveryEnabled !== false) {
    parts.push('Home Delivery available');
    details.push(
      `Home Delivery${cfg.homeDeliveryEta ? ` • ${cfg.homeDeliveryEta}` : ''}`
    );
  }
  if (cfg.pickupStationEnabled && ov.pickupStationEnabled !== false) {
    parts.push('Pickup Station available');
    details.push(
      `Pickup Station: Collect from selected station with pickup code${cfg.pickupStationEta ? ` • ${cfg.pickupStationEta}` : ''}`
    );
  }

  if (parts.length === 0) {
    return {
      summary: 'Contact seller for delivery',
      notDeliveredToTown: false,
      details: ['No delivery modes are currently enabled for this product.'],
    };
  }

  parts.push('Fee set by seller');
  return {
    summary: parts.join(' • '),
    notDeliveredToTown: false,
    details,
  };
}
