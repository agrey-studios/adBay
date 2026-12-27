import type {
  DeliveryMethodCode,
  DeliveryRate,
  DeliverySpeedTier,
  DeliveryZone,
  PickupStation,
} from '../types/logistics.ts';
import { calculateDynamicDeliveryQuote } from './logisticsEngine.ts';
import { resolveCombinationFromCartString } from './variants.ts';

export interface CheckoutItemInput {
  productId: string;
  quantity: number;
  selectedVariation?: string;
}

export interface CanonicalProductRef {
  id: string;
  sellerId: string;
  sellerName: string;
  name: string;
  slug: string;
  sku: string;
  categoryId: string;
  priceKES: number;
  stock: number;
  salesCount?: number;
  images: string[];
  freeDelivery: boolean;
  deliveryFeeKES?: number;
  expressDeliveryEnabled?: boolean;
  expressDeliveryFeeKES?: number;
  weightKg?: number;
  dimensionsCm?: string;
  handlingTags?: string[];
  variations?: Array<{ name: string; options: string[] }>;
  live_data?: Record<string, unknown>;
  status: string;
  isDemo?: boolean;
}

export interface CanonicalSellerCommissionMap {
  [sellerId: string]: number | undefined;
}

export interface CanonicalCategoryCommissionMap {
  [categoryId: string]: number | undefined;
}

export interface CanonicalCouponRef {
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minSpendKES: number;
  sellerId?: string;
  active: boolean;
}

export interface LogisticsCategoryFee {
  shippingFeeKES: number;
  pickupStationFeeKES: number;
}

export interface LogisticsRouteZoneInput {
  id: string;
  zoneName: string;
  county: string;
  towns: string[];
  standardFeeKES: number;
  expressFeeKES?: number;
  pickupStationFeeKES: number;
  estimatedEta?: string;
  active: boolean;
}

export interface LogisticsRateInput {
  id: string;
  companyName: string;
  coverageCounties?: string[];
  defaultShippingFeeKES: number;
  defaultExpressFeeKES?: number;
  defaultPickupStationFeeKES: number;
  shippingInfo?: string;
  categoryRates?: Record<string, LogisticsCategoryFee>;
  routeZones?: LogisticsRouteZoneInput[];
}

export interface PickupPointInput {
  id: string;
  name: string;
  county: string;
  town: string;
  feeKES: number;
  logisticsCompanyId?: string;
  logisticsCompanyName?: string;
  staffUids?: string[];
  assignedAgentUids?: string[];
}

export const DEFAULT_COMMISSION_RATE = 6;
export const DEFAULT_COMMISSION_DECIMAL = 0.06;
export const DEFAULT_SHIPPING_COMMISSION_RATE = 6;
export const DEFAULT_SHIPPING_COMMISSION_DECIMAL = 0.06;
export const DEFAULT_SETTLEMENT_SCHEDULE = 'weekly' as const;
export const DEFAULT_SETTLEMENT_DAY = 'Monday' as const;

export interface CanonicalSettingsRef {
  defaultCommissionRate: number;
  defaultCommissionDecimal?: number;
  standardDeliveryFeeKES: number;
  expressDeliveryFeeKES: number;
  pickupBaseFeeKES?: number;
  freeDeliveryThresholdKES: number;
  categoryShippingRates?: Record<string, number>;
  settlementSchedule?: 'weekly' | 'biweekly' | 'monthly';
  settlementDay?: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
}

export interface SellerShipmentBreakdown {
  sellerId: string;
  sellerName: string;
  items: Array<{
    productId: string;
    name: string;
    slug: string;
    sku: string;
    image: string;
    priceKES: number;
    quantity: number;
    selectedVariation: string;
    categoryId: string;
    weightKg?: number;
    handlingTags?: string[];
  }>;
  subtotalKES: number;
  discountKES: number;
  netSalesKES: number;
  deliveryFeeKES: number;
  commissionRate: number;
  commissionKES: number;
  sellerEarningKES: number;
  quoteSummary?: {
    zoneTier: string;
    distanceKm: number;
    chargeableWeightKg: number;
    matchedRateName: string;
    courierPayoutKES: number;
    carrierFeeKES: number;
    stationHandlingFeeKES: number;
    platformLogisticsFeeKES: number;
  };
}

export interface MultivendorOrderBreakdown {
  sellerGroups: SellerShipmentBreakdown[];
  subtotalKES: number;
  discountKES: number;
  deliveryFeeKES: number;
  totalKES: number;
  totalCommissionKES: number;
  matchedRouteZoneName?: string;
  matchedRouteZoneEstimatedEta?: string;
}

export const DEFAULT_MARKETPLACE_SETTINGS: CanonicalSettingsRef = {
  defaultCommissionRate: DEFAULT_COMMISSION_RATE,
  defaultCommissionDecimal: DEFAULT_COMMISSION_DECIMAL,
  standardDeliveryFeeKES: 250,
  expressDeliveryFeeKES: 550,
  pickupBaseFeeKES: 100,
  freeDeliveryThresholdKES: 0,
  settlementSchedule: DEFAULT_SETTLEMENT_SCHEDULE,
  settlementDay: DEFAULT_SETTLEMENT_DAY,
};

/** Validates Kenyan mobile phone numbers (07/01, +2547/+2541, 2547/2541). */
export function isValidKenyanPhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && (digits.startsWith('07') || digits.startsWith('01'))) return true;
  if (digits.length === 12 && (digits.startsWith('2547') || digits.startsWith('2541'))) return true;
  if (digits.length === 9 && (digits.startsWith('7') || digits.startsWith('1'))) return true;
  return false;
}

/** Formats Kenyan mobile number cleanly for display to the owner (e.g. 0717 123 250). */
export function formatKenyanPhoneDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  let local = digits;
  if (digits.length === 12 && digits.startsWith('254')) {
    local = `0${digits.slice(3)}`;
  } else if (digits.length === 9 && (digits.startsWith('7') || digits.startsWith('1'))) {
    local = `0${digits}`;
  }
  if (local.length === 10) {
    return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
  }
  return raw.trim();
}

export function mapLegacyDeliveryMethodToCode(method: string): DeliveryMethodCode {
  switch (method) {
    case 'pickup':
    case 'pickup_station':
      return 'pickup_station';
    case 'office_delivery':
      return 'office_delivery';
    case 'seller_direct':
      return 'seller_direct';
    case 'intercounty_hub':
      return 'intercounty_hub';
    default:
      return 'home_delivery';
  }
}

export function mapCodeToLegacyDeliveryMethod(
  code: DeliveryMethodCode,
  speedTier?: DeliverySpeedTier
): 'standard' | 'express' | 'pickup' {
  if (code === 'pickup_station') return 'pickup';
  if (speedTier === 'express' || speedTier === 'same_day') return 'express';
  return 'standard';
}

function normGeo(value?: string | null): string {
  return (value || '').trim().toLowerCase();
}

export function resolveLogisticsRouteZone(
  provider?: LogisticsRateInput | null,
  county?: string | null,
  town?: string | null
): LogisticsRouteZoneInput | null {
  if (!provider || !Array.isArray(provider.routeZones) || provider.routeZones.length === 0) {
    return null;
  }
  const cNorm = normGeo(county);
  if (!cNorm) return null;

  const countyZones = provider.routeZones.filter(
    (z) => z && z.active !== false && normGeo(z.county) === cNorm
  );
  if (countyZones.length === 0) return null;

  const tNorm = normGeo(town);
  if (tNorm) {
    const exactMatch = countyZones.find((z) =>
      Array.isArray(z.towns) && z.towns.some((t) => normGeo(t) === tNorm)
    );
    if (exactMatch) return exactMatch;

    const partialMatch = countyZones.find((z) =>
      Array.isArray(z.towns) &&
      z.towns.some((t) => {
        const tn = normGeo(t);
        return tn.length > 0 && tn !== '*' && tn !== 'all towns' && (tn.includes(tNorm) || tNorm.includes(tn));
      })
    );
    if (partialMatch) return partialMatch;
  }

  const countyWide = countyZones.find(
    (z) =>
      !Array.isArray(z.towns) ||
      z.towns.length === 0 ||
      z.towns.some((t) => {
        const tn = normGeo(t);
        return tn === '*' || tn === 'all' || tn === 'all towns';
      })
  );
  return countyWide || null;
}

export function getLogisticsCarrierRatePreview(params: {
  provider?: LogisticsRateInput | null;
  deliveryMethod: 'standard' | 'express' | 'pickup';
  settings?: CanonicalSettingsRef;
  county?: string | null;
  town?: string | null;
  pickupPoint?: PickupPointInput | null;
}): {
  feeKES: number;
  standardFeeKES: number;
  expressFeeKES: number;
  pickupFeeKES: number;
  matchedZone: LogisticsRouteZoneInput | null;
  coversCounty: boolean;
} {
  const settings = params.settings || DEFAULT_MARKETPLACE_SETTINGS;
  const provider = params.provider || null;
  const matchedZone = resolveLogisticsRouteZone(provider, params.county, params.town);
  const cNorm = normGeo(params.county);
  const coversCounty = Boolean(
    matchedZone ||
      !provider ||
      !cNorm ||
      !Array.isArray(provider.coverageCounties) ||
      provider.coverageCounties.length === 0 ||
      provider.coverageCounties.some((c) => normGeo(c) === cNorm)
  );

  const standardFeeKES = Math.max(
    0,
    Math.round(
      matchedZone?.standardFeeKES ??
        provider?.defaultShippingFeeKES ??
        settings.standardDeliveryFeeKES
    )
  );
  const expressFeeKES = Math.max(
    0,
    Math.round(
      matchedZone?.expressFeeKES ??
        provider?.defaultExpressFeeKES ??
        settings.expressDeliveryFeeKES
    )
  );
  const explicitStationFee =
    params.pickupPoint && typeof params.pickupPoint.feeKES === 'number' && params.pickupPoint.feeKES > 0
      ? params.pickupPoint.feeKES
      : undefined;
  const pickupFeeKES = Math.max(
    0,
    Math.round(
      explicitStationFee ??
        matchedZone?.pickupStationFeeKES ??
        provider?.defaultPickupStationFeeKES ??
        settings.pickupBaseFeeKES ??
        100
    )
  );

  const feeKES =
    params.deliveryMethod === 'pickup'
      ? pickupFeeKES
      : params.deliveryMethod === 'express'
        ? expressFeeKES
        : standardFeeKES;

  return {
    feeKES,
    standardFeeKES,
    expressFeeKES,
    pickupFeeKES,
    matchedZone,
    coversCounty,
  };
}

export function validateSupportedPaymentMethod(method: string): void {
  if (method === 'cod') {
    throw new Error('Cash on Delivery is no longer available. Pay with M-Pesa STK, M-Pesa Paybill, or Mastercard/Credit & Debit Card.');
  }
  if (!['mpesa_stk', 'mpesa_paybill', 'card'].includes(method)) {
    throw new Error(`Unsupported payment method: ${method}`);
  }
}

export function computeMultivendorBreakdown(params: {
  items: CheckoutItemInput[];
  productsById: Map<string, CanonicalProductRef>;
  categoryRates?: CanonicalCategoryCommissionMap;
  sellerRates?: CanonicalSellerCommissionMap;
  coupon?: CanonicalCouponRef | null;
  deliveryMethod: 'standard' | 'express' | 'pickup';
  deliveryMethodCode?: DeliveryMethodCode;
  speedTier?: DeliverySpeedTier;
  settings?: CanonicalSettingsRef;
  logisticsProvider?: LogisticsRateInput | null;
  pickupPoint?: PickupPointInput | null;
  pickupStation?: PickupStation | null;
  deliveryZones?: DeliveryZone[];
  deliveryRates?: DeliveryRate[];
  useDynamicPricing?: boolean;
  deliveryCounty?: string;
  deliveryTown?: string;
}): MultivendorOrderBreakdown {
  const {
    items,
    productsById,
    categoryRates = {},
    sellerRates = {},
    coupon = null,
    deliveryMethod,
    deliveryMethodCode,
    speedTier,
    settings = DEFAULT_MARKETPLACE_SETTINGS,
    logisticsProvider = null,
    pickupPoint = null,
    pickupStation = null,
    deliveryZones,
    deliveryRates,
    useDynamicPricing = false,
    deliveryCounty,
    deliveryTown,
  } = params;

  const matchedRouteZone = resolveLogisticsRouteZone(
    logisticsProvider,
    deliveryCounty || pickupPoint?.county || pickupStation?.county,
    deliveryTown || pickupPoint?.town || pickupStation?.town
  );

  if (!items || items.length === 0) {
    throw new Error('Cart is empty.');
  }

  const effectiveMethodCode: DeliveryMethodCode =
    deliveryMethodCode || mapLegacyDeliveryMethodToCode(deliveryMethod);
  const effectiveSpeedTier: DeliverySpeedTier =
    speedTier || (deliveryMethod === 'express' ? 'express' : 'standard');

  const groupMap = new Map<
    string,
    {
      sellerId: string;
      sellerName: string;
      items: SellerShipmentBreakdown['items'];
      subtotalKES: number;
      baseDeliveryFee: number;
      expressDeliveryFee: number;
      expressEnabled: boolean;
      pickupStationFee: number;
      totalWeightKg: number;
      hasFragile: boolean;
      weightedCommNumerator: number;
    }
  >();

  for (const rawItem of items) {
    const prod = productsById.get(rawItem.productId);
    if (!prod) {
      throw new Error(`Product ${rawItem.productId} not found.`);
    }
    if (prod.status !== 'active') {
      throw new Error(`Product "${prod.name}" is currently unavailable.`);
    }
    const qty = Math.floor(Number(rawItem.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 99) {
      throw new Error(`Invalid quantity for "${prod.name}".`);
    }
    if (prod.stock < qty) {
      throw new Error(`Insufficient stock for "${prod.name}" (available: ${prod.stock}, requested: ${qty}).`);
    }

    const itemRate =
      sellerRates[prod.sellerId] ??
      categoryRates[prod.categoryId] ??
      settings.defaultCommissionRate;

    const adminCatFee = settings.categoryShippingRates?.[prod.categoryId];
    const logisticsCatRate = logisticsProvider?.categoryRates?.[prod.categoryId];

    const resolvedVariant = resolveCombinationFromCartString(prod, rawItem.selectedVariation);
    const effectiveUnitPriceKES = resolvedVariant.priceKES;
    const itemLineTotal = Math.round(effectiveUnitPriceKES) * qty;
    const effectiveDeliveryFeeOverride = resolvedVariant.deliveryFeeOverrideKES;

    const itemStandardFee =
      effectiveDeliveryFeeOverride !== undefined
        ? effectiveDeliveryFeeOverride
        : logisticsProvider
          ? (matchedRouteZone
              ? matchedRouteZone.standardFeeKES
              : (logisticsCatRate?.shippingFeeKES ?? logisticsProvider.defaultShippingFeeKES))
          : ((typeof prod.deliveryFeeKES === 'number' && prod.deliveryFeeKES > 0 ? prod.deliveryFeeKES : undefined) ??
            adminCatFee ??
            settings.standardDeliveryFeeKES);

    const effectiveStationFee =
      pickupStation && typeof pickupStation.feeKES === 'number' && pickupStation.feeKES > 0
        ? pickupStation.feeKES
        : pickupPoint && typeof pickupPoint.feeKES === 'number' && pickupPoint.feeKES > 0
          ? pickupPoint.feeKES
          : undefined;

    const itemPickupFee =
      effectiveStationFee !== undefined
        ? effectiveStationFee
        : logisticsProvider
          ? (matchedRouteZone
              ? matchedRouteZone.pickupStationFeeKES
              : (logisticsCatRate?.pickupStationFeeKES ?? logisticsProvider.defaultPickupStationFeeKES))
          : (settings.pickupBaseFeeKES ?? 100);

    const itemExpressFee =
      typeof prod.expressDeliveryFeeKES === 'number' && prod.expressDeliveryFeeKES >= 0
        ? prod.expressDeliveryFeeKES
        : (typeof matchedRouteZone?.expressFeeKES === 'number' && matchedRouteZone.expressFeeKES >= 0
            ? matchedRouteZone.expressFeeKES
            : (typeof logisticsProvider?.defaultExpressFeeKES === 'number' && logisticsProvider.defaultExpressFeeKES >= 0
                ? logisticsProvider.defaultExpressFeeKES
                : settings.expressDeliveryFeeKES));

    const itemWeight = Math.max(0.25, Number(prod.weightKg ?? 1)) * qty;
    const isFragile = Array.isArray(prod.handlingTags) && prod.handlingTags.includes('fragile');

    const existing = groupMap.get(prod.sellerId);
    const snapshot: SellerShipmentBreakdown['items'][number] = {
      productId: prod.id,
      name: prod.name,
      slug: prod.slug,
      sku: resolvedVariant.sku || prod.sku,
      image: resolvedVariant.imageUrl || prod.images[0] || '',
      priceKES: Math.round(effectiveUnitPriceKES),
      quantity: qty,
      selectedVariation: rawItem.selectedVariation || '',
      categoryId: prod.categoryId,
      weightKg: Math.max(0.25, Number(prod.weightKg ?? 1)),
      ...(Array.isArray(prod.handlingTags) && prod.handlingTags.length > 0
        ? { handlingTags: prod.handlingTags }
        : {}),
    };

    if (!existing) {
      groupMap.set(prod.sellerId, {
        sellerId: prod.sellerId,
        sellerName: prod.sellerName,
        items: [snapshot],
        subtotalKES: itemLineTotal,
        baseDeliveryFee: itemStandardFee,
        expressDeliveryFee: itemExpressFee,
        expressEnabled: prod.expressDeliveryEnabled !== false,
        pickupStationFee: itemPickupFee,
        totalWeightKg: itemWeight,
        hasFragile: isFragile,
        weightedCommNumerator: itemLineTotal * itemRate,
      });
    } else {
      existing.items.push(snapshot);
      existing.subtotalKES += itemLineTotal;
      existing.weightedCommNumerator += itemLineTotal * itemRate;
      existing.baseDeliveryFee = Math.max(existing.baseDeliveryFee, itemStandardFee);
      existing.expressDeliveryFee = Math.max(existing.expressDeliveryFee, itemExpressFee);
      existing.pickupStationFee = Math.max(existing.pickupStationFee, itemPickupFee);
      existing.totalWeightKg += itemWeight;
      if (isFragile) existing.hasFragile = true;
      if (prod.expressDeliveryEnabled === false) existing.expressEnabled = false;
    }
  }

  const rawGroups = Array.from(groupMap.values());
  const subtotalKES = rawGroups.reduce((s, g) => s + g.subtotalKES, 0);

  let discountKES = 0;
  if (coupon && coupon.active && subtotalKES >= coupon.minSpendKES) {
    const eligibleSubtotal = coupon.sellerId
      ? rawGroups.find((g) => g.sellerId === coupon.sellerId)?.subtotalKES || 0
      : subtotalKES;
    if (eligibleSubtotal > 0) {
      discountKES =
        coupon.discountType === 'percent'
          ? Math.round((eligibleSubtotal * coupon.discountValue) / 100)
          : Math.min(eligibleSubtotal, Math.round(coupon.discountValue));
    }
  }

  let matchedDynamicZoneName: string | undefined;
  let matchedDynamicEta: string | undefined;

  const sellerGroups: SellerShipmentBreakdown[] = rawGroups.map((g) => {
    const quote = calculateDynamicDeliveryQuote({
      originCounty: 'Nairobi',
      destinationCounty: deliveryCounty || pickupStation?.county || pickupPoint?.county || 'Nairobi',
      destinationTown: deliveryTown || pickupStation?.town || pickupPoint?.town || '',
      deliveryMethodCode: effectiveMethodCode,
      speedTier: effectiveSpeedTier,
      weightKg: g.totalWeightKg,
      fragile: g.hasFragile,
      companyId: pickupStation?.companyId || logisticsProvider?.id || undefined,
      pickupStation,
      zones: deliveryZones,
      rates: deliveryRates,
    });

    if (!matchedDynamicZoneName) {
      matchedDynamicZoneName = quote.zoneName;
      matchedDynamicEta = `${quote.estimatedHoursMin}–${quote.estimatedHoursMax}h`;
    }

    let fee = 0;
    if (useDynamicPricing) {
      fee = quote.totalFeeKES;
    } else if (deliveryMethod === 'pickup') {
      fee = Math.max(0, Math.round(g.pickupStationFee));
    } else if (deliveryMethod === 'express') {
      fee = Math.max(0, Math.round(g.expressDeliveryFee));
    } else {
      fee = Math.max(0, Math.round(g.baseDeliveryFee));
    }

    let shareDiscount = 0;
    if (discountKES > 0) {
      if (coupon?.sellerId) {
        shareDiscount = coupon.sellerId === g.sellerId ? discountKES : 0;
      } else {
        const ratio = subtotalKES > 0 ? g.subtotalKES / subtotalKES : 1;
        shareDiscount = Math.round(discountKES * ratio);
      }
    }

    const netSalesKES = Math.max(0, g.subtotalKES - shareDiscount);
    const commissionRate =
      g.subtotalKES > 0
        ? Number((g.weightedCommNumerator / g.subtotalKES).toFixed(2))
        : settings.defaultCommissionRate;
    const commissionKES = Math.round((netSalesKES * commissionRate) / 100);
    const sellerEarningKES = Math.max(0, netSalesKES - commissionKES);

    return {
      sellerId: g.sellerId,
      sellerName: g.sellerName,
      items: g.items,
      subtotalKES: g.subtotalKES,
      discountKES: shareDiscount,
      netSalesKES,
      deliveryFeeKES: fee,
      commissionRate,
      commissionKES,
      sellerEarningKES,
      quoteSummary: {
        zoneTier: quote.zoneTier,
        distanceKm: quote.distanceKm,
        chargeableWeightKg: quote.chargeableWeightKg,
        matchedRateName: quote.matchedRateName,
        courierPayoutKES: quote.courierPayoutKES,
        carrierFeeKES: quote.carrierFeeKES,
        stationHandlingFeeKES: quote.stationHandlingFeeKES,
        platformLogisticsFeeKES: quote.platformLogisticsFeeKES,
      },
    };
  });

  const allocatedDiscount = sellerGroups.reduce((s, g) => s + g.discountKES, 0);
  if (discountKES > 0 && allocatedDiscount !== discountKES && sellerGroups.length > 0) {
    const diff = discountKES - allocatedDiscount;
    const target = sellerGroups[0];
    target.discountKES = Math.max(0, target.discountKES + diff);
    target.netSalesKES = Math.max(0, target.subtotalKES - target.discountKES);
    target.commissionKES = Math.round((target.netSalesKES * target.commissionRate) / 100);
    target.sellerEarningKES = Math.max(0, target.netSalesKES - target.commissionKES);
  }

  const deliveryFeeKES = sellerGroups.reduce((s, g) => s + g.deliveryFeeKES, 0);
  const totalKES = Math.max(0, subtotalKES - discountKES + deliveryFeeKES);
  const totalCommissionKES = sellerGroups.reduce((s, g) => s + g.commissionKES, 0);

  return {
    sellerGroups,
    subtotalKES,
    discountKES,
    deliveryFeeKES,
    totalKES,
    totalCommissionKES,
    ...(matchedRouteZone
      ? {
          matchedRouteZoneName: matchedRouteZone.zoneName,
          ...(matchedRouteZone.estimatedEta
            ? { matchedRouteZoneEstimatedEta: matchedRouteZone.estimatedEta }
            : {}),
        }
      : matchedDynamicZoneName
        ? {
            matchedRouteZoneName: matchedDynamicZoneName,
            matchedRouteZoneEstimatedEta: matchedDynamicEta,
          }
        : {}),
  };
}

export function mapSuborderToDeliveryStatusValue(status: string): string {
  switch (status) {
    case 'Pending':
      return 'Pending';
    case 'Confirmed':
    case 'Processing':
      return 'Awaiting Seller Preparation';
    case 'Ready for Pickup':
      return 'Ready for Pickup';
    case 'Assigned to Courier':
      return 'Assigned';
    case 'Picked Up':
      return 'Picked Up';
    case 'In Transit':
      return 'In Transit';
    case 'Out for Delivery':
      return 'Out for Delivery';
    case 'Arrived at Pickup Station':
      return 'Arrived at Pickup Station';
    case 'Delivered':
      return 'Delivered';
    case 'Picked by Buyer':
      return 'Picked by Buyer';
    case 'Failed Delivery':
      return 'Failed';
    case 'Returned':
      return 'Returned';
    case 'Cancelled':
      return 'Cancelled';
    default:
      return 'Pending';
  }
}

export function deriveParentOrderStatus(
  subStatuses: string[]
): 'pending' | 'confirmed' | 'processing' | 'in_transit' | 'delivered' | 'cancelled' {
  if (subStatuses.length === 0) return 'pending';
  if (subStatuses.every((s) => s === 'Delivered' || s === 'Picked by Buyer')) return 'delivered';
  if (subStatuses.every((s) => s === 'Cancelled' || s === 'Returned')) return 'cancelled';
  if (
    subStatuses.some((s) =>
      [
        'Picked Up',
        'In Transit',
        'Out for Delivery',
        'Arrived at Pickup Station',
        'Assigned to Courier',
        'Delivered',
        'Picked by Buyer',
      ].includes(s)
    )
  ) {
    return 'in_transit';
  }
  if (subStatuses.some((s) => ['Processing', 'Ready for Pickup'].includes(s))) {
    return 'processing';
  }
  if (subStatuses.some((s) => s === 'Confirmed')) {
    return 'confirmed';
  }
  return 'pending';
}

export function computeEligiblePayoutBalance(params: {
  deliveredEarningsKES: number[];
  settledOrActivePayoutsKES: number[];
  withheldDisputedKES?: number;
}): number {
  const earned = params.deliveredEarningsKES.reduce((s, v) => s + Math.max(0, v), 0);
  const deducted = params.settledOrActivePayoutsKES.reduce((s, v) => s + Math.max(0, v), 0);
  const withheld = Math.max(0, params.withheldDisputedKES ?? 0);
  return Math.max(0, earned - deducted - withheld);
}

export interface ProportionalRefundAdjustment {
  isFullRefund: boolean;
  appliedRefundKES: number;
  totalRefundedKES: number;
  remainingNetSalesKES: number;
  adjustedCommissionKES: number;
  commissionReductionKES: number;
  adjustedSellerEarningKES: number;
}

export function computeProportionalRefundAdjustment(params: {
  originalNetSalesKES: number;
  alreadyRefundedKES?: number;
  requestedRefundKES?: number;
  commissionRate: number;
  currentCommissionKES: number;
}): ProportionalRefundAdjustment {
  const originalNet = Math.max(0, Math.round(params.originalNetSalesKES));
  const priorRefunded = Math.max(0, Math.round(params.alreadyRefundedKES ?? 0));
  const remainingBeforeRefund = Math.max(0, originalNet - priorRefunded);

  const rawRequested =
    params.requestedRefundKES == null
      ? remainingBeforeRefund
      : Math.max(0, Math.round(params.requestedRefundKES));
  const appliedRefundKES = Math.min(remainingBeforeRefund, rawRequested);
  const totalRefundedKES = priorRefunded + appliedRefundKES;
  const remainingNetSalesKES = Math.max(0, originalNet - totalRefundedKES);
  const isFullRefund = remainingNetSalesKES === 0;

  if (isFullRefund) {
    return {
      isFullRefund: true,
      appliedRefundKES,
      totalRefundedKES: originalNet,
      remainingNetSalesKES: 0,
      adjustedCommissionKES: 0,
      commissionReductionKES: Math.max(0, Math.round(params.currentCommissionKES)),
      adjustedSellerEarningKES: 0,
    };
  }

  const adjustedCommissionKES = Math.round((remainingNetSalesKES * params.commissionRate) / 100);
  const adjustedSellerEarningKES = Math.max(0, remainingNetSalesKES - adjustedCommissionKES);
  const commissionReductionKES = Math.max(
    0,
    Math.round(params.currentCommissionKES) - adjustedCommissionKES
  );

  return {
    isFullRefund: false,
    appliedRefundKES,
    totalRefundedKES,
    remainingNetSalesKES,
    adjustedCommissionKES,
    commissionReductionKES,
    adjustedSellerEarningKES,
  };
}

export interface SettlementEntryInput {
  suborderId: string;
  status: string;
  grossProductSalesKES: number;
  refundedKES?: number;
  commissionRate: number;
  commissionKES: number;
  sellerEarningKES: number;
  commissionStatus?: 'held' | 'eligible' | 'paid' | 'refunded';
  hasOpenDispute?: boolean;
}

export interface WeeklySettlementSummary {
  settlementSchedule: 'weekly';
  settlementDay: string;
  eligibleOrderCount: number;
  disputedOrderCount: number;
  eligibleProductSalesKES: number;
  marketplaceCommissionKES: number;
  refundsAndAdjustmentsKES: number;
  withheldDisputedEarningsKES: number;
  netSellerEarningsKES: number;
  alreadySettledOrPendingPayoutsKES: number;
  withdrawableNetEarningsKES: number;
}

export function computeWeeklySettlementStatement(params: {
  entries: SettlementEntryInput[];
  settledOrActivePayoutsKES: number[];
  settlementDay?: string;
}): WeeklySettlementSummary {
  const settlementDay = params.settlementDay || DEFAULT_SETTLEMENT_DAY;
  let eligibleOrderCount = 0;
  let disputedOrderCount = 0;
  let eligibleProductSalesKES = 0;
  let marketplaceCommissionKES = 0;
  let refundsAndAdjustmentsKES = 0;
  let withheldDisputedEarningsKES = 0;
  let netSellerEarningsKES = 0;

  for (const entry of params.entries) {
    const isCompleted =
      entry.status === 'Delivered' ||
      entry.commissionStatus === 'eligible' ||
      entry.commissionStatus === 'paid';
    const isExcluded =
      entry.status === 'Cancelled' ||
      entry.status === 'Returned' ||
      entry.commissionStatus === 'refunded';

    if (isExcluded) {
      refundsAndAdjustmentsKES += Math.max(0, entry.refundedKES ?? entry.grossProductSalesKES);
      continue;
    }

    if (!isCompleted) continue;

    const refunded = Math.max(0, entry.refundedKES ?? 0);
    refundsAndAdjustmentsKES += refunded;

    if (entry.hasOpenDispute) {
      disputedOrderCount += 1;
      withheldDisputedEarningsKES += Math.max(0, entry.sellerEarningKES);
      continue;
    }

    eligibleOrderCount += 1;
    eligibleProductSalesKES += Math.max(0, entry.grossProductSalesKES);
    marketplaceCommissionKES += Math.max(0, entry.commissionKES);
    netSellerEarningsKES += Math.max(0, entry.sellerEarningKES);
  }

  const alreadySettledOrPendingPayoutsKES = params.settledOrActivePayoutsKES.reduce(
    (s, v) => s + Math.max(0, v),
    0
  );
  const withdrawableNetEarningsKES = Math.max(
    0,
    netSellerEarningsKES - alreadySettledOrPendingPayoutsKES
  );

  return {
    settlementSchedule: 'weekly',
    settlementDay,
    eligibleOrderCount,
    disputedOrderCount,
    eligibleProductSalesKES,
    marketplaceCommissionKES,
    refundsAndAdjustmentsKES,
    withheldDisputedEarningsKES,
    netSellerEarningsKES,
    alreadySettledOrPendingPayoutsKES,
    withdrawableNetEarningsKES,
  };
}

export function getNextMondaySettlementDate(fromDate = new Date()): string {
  const d = new Date(fromDate);
  const day = d.getDay();
  const daysUntilMonday = day === 1 ? 0 : (8 - day) % 7;
  d.setDate(d.getDate() + daysUntilMonday);
  return d.toLocaleDateString('en-KE', {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
