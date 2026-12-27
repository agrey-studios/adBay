import {
  DEFAULT_ADBAY_COMPANY,
  DEFAULT_ADBAY_COMPANY_ID,
  DEFAULT_DELIVERY_METHODS,
  DEFAULT_DELIVERY_RATES,
  DEFAULT_DELIVERY_ZONES,
  DEFAULT_LOGISTICS_BRANCHES,
  KENYA_COUNTY_COORDINATES,
} from '../data/kenyaLocations.ts';
import type {
  DeliveryMethodCode,
  DeliveryMethodConfig,
  DeliveryRate,
  DeliverySpeedTier,
  DeliveryZone,
  DeliveryZoneTier,
  FulfilmentMode,
  LogisticsBranch,
  LogisticsCompany,
  LogisticsExceptionType,
  LogisticsTxType,
  OrchestrationMode,
  PartnerOrgType,
  PickupStation,
  ShipmentLifecycleStatus,
} from '../types/logistics.ts';

export function generateTrackingNumber(prefix = 'ADB'): string {
  const cleanPrefix = prefix.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 4) || 'ADB';
  const ts = Date.now().toString(36).toUpperCase().slice(-5);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${cleanPrefix}-KE-${ts}-${rand}`;
}

export function generateParcelCode(trackingNumber: string, parcelIndex = 1): string {
  const cleanTrack = trackingNumber.trim().toUpperCase();
  const suffix = String(Math.max(1, parcelIndex)).padStart(2, '0');
  return `${cleanTrack}-P${suffix}`;
}

export function buildQrPayload(params: {
  trackingNumber: string;
  parcelCode: string;
  shipmentId: string;
  orderNumber: string;
  destinationCounty: string;
  destinationTown: string;
}): string {
  return JSON.stringify({
    t: params.trackingNumber,
    p: params.parcelCode,
    s: params.shipmentId,
    o: params.orderNumber,
    d: `${params.destinationCounty}/${params.destinationTown}`,
  });
}

export function buildCode128Payload(parcelCode: string): string {
  return parcelCode.replace(/[^A-Z0-9-]/gi, '').toUpperCase().slice(0, 40) || 'ADB-PARCEL-01';
}

export function parseDimensionsCm(raw?: string): { lengthCm: number; widthCm: number; heightCm: number } {
  if (!raw || typeof raw !== 'string') {
    return { lengthCm: 25, widthCm: 20, heightCm: 15 };
  }
  const nums = raw
    .split(/[xX*×,\s]+/)
    .map((part) => Number(part.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return {
    lengthCm: nums[0] || 25,
    widthCm: nums[1] || 20,
    heightCm: nums[2] || 15,
  };
}

export function calculateVolumetricWeightKg(
  lengthCm: number,
  widthCm: number,
  heightCm: number,
  divisor = 5000
): number {
  const safeDiv = divisor > 0 ? divisor : 5000;
  const vol = (Math.max(1, lengthCm) * Math.max(1, widthCm) * Math.max(1, heightCm)) / safeDiv;
  return Number(vol.toFixed(2));
}

export function calculateChargeableWeightKg(
  actualWeightKg: number,
  lengthCm: number,
  widthCm: number,
  heightCm: number,
  divisor = 5000
): number {
  const actual = Math.max(0.1, Number(actualWeightKg) || 1);
  const vol = calculateVolumetricWeightKg(lengthCm, widthCm, heightCm, divisor);
  return Number(Math.max(actual, vol).toFixed(2));
}

function normStr(v?: string | null): string {
  return (v || '').trim().toLowerCase();
}

export function calculateHaversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

export function resolveDeliveryZone(
  county?: string | null,
  town?: string | null,
  zones: DeliveryZone[] = DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[]
): DeliveryZone {
  const pool = zones.length > 0 ? zones : (DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[]);
  const cNorm = normStr(county || 'Nairobi');
  const tNorm = normStr(town);
  const countyMatches = pool.filter((z) => z.active !== false && normStr(z.county) === cNorm);
  if (tNorm && countyMatches.length > 0) {
    const exactTown = countyMatches.find((z) => z.towns.some((t) => normStr(t) === tNorm));
    if (exactTown) return exactTown;
  }
  if (countyMatches[0]) return countyMatches[0];
  const coords = KENYA_COUNTY_COORDINATES[county || 'Nairobi'] || KENYA_COUNTY_COORDINATES.Nairobi;
  return {
    id: `zone-${cNorm.replace(/[^a-z0-9]+/g, '-') || 'nairobi'}`,
    name: `${county || 'Nairobi'} Delivery Zone`,
    county: county || 'Nairobi',
    towns: [],
    tier: cNorm === 'nairobi' ? 'urban' : 'upcountry',
    remoteSurchargeKES: cNorm === 'nairobi' ? 0 : 90,
    centroidLat: coords.lat,
    centroidLng: coords.lng,
    active: true,
  };
}

export function mapMethodCodeToFulfilmentMode(
  methodCode: DeliveryMethodCode,
  company?: LogisticsCompany | null
): FulfilmentMode {
  if (methodCode === 'seller_direct') return 'seller_managed';
  if (!company || company.companyType === 'adbay_internal') return 'adbay_managed';
  return 'third_party_logistics';
}

export interface DynamicDeliveryQuoteInput {
  originCounty?: string;
  originTown?: string;
  destinationCounty: string;
  destinationTown?: string;
  deliveryMethodCode: DeliveryMethodCode;
  speedTier?: DeliverySpeedTier;
  weightKg?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  fragile?: boolean;
  companyId?: string;
  pickupStation?: PickupStation | null;
  zones?: DeliveryZone[];
  methods?: DeliveryMethodConfig[];
  rates?: DeliveryRate[];
}

export interface DynamicDeliveryQuoteResult {
  originCounty: string;
  destinationCounty: string;
  destinationTown: string;
  deliveryMethodCode: DeliveryMethodCode;
  speedTier: DeliverySpeedTier;
  zoneTier: DeliveryZoneTier;
  zoneName: string;
  distanceKm: number;
  actualWeightKg: number;
  volumetricWeightKg: number;
  chargeableWeightKg: number;
  matchedRateId: string;
  matchedRateName: string;
  baseFeeKES: number;
  weightSurchargeKES: number;
  distanceFeeKES: number;
  zoneSurchargeKES: number;
  fragileSurchargeKES: number;
  stationHandlingFeeKES: number;
  totalFeeKES: number;
  estimatedHoursMin: number;
  estimatedHoursMax: number;
  courierPayoutKES: number;
  carrierFeeKES: number;
  platformLogisticsFeeKES: number;
}

export function calculateDynamicDeliveryQuote(
  input: DynamicDeliveryQuoteInput
): DynamicDeliveryQuoteResult {
  const zones =
    input.zones && input.zones.length > 0
      ? input.zones
      : (DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[]);
  const rates =
    input.rates && input.rates.length > 0
      ? input.rates
      : (DEFAULT_DELIVERY_RATES as unknown as DeliveryRate[]);

  const originCounty = input.originCounty || 'Nairobi';
  const destinationCounty = input.destinationCounty || 'Nairobi';
  const destinationTown = input.destinationTown || '';
  const originZone = resolveDeliveryZone(originCounty, input.originTown, zones);
  const destZone = resolveDeliveryZone(destinationCounty, destinationTown, zones);
  const distanceKm =
    normStr(originZone.county) === normStr(destZone.county)
      ? 12
      : Math.max(
          25,
          calculateHaversineKm(
            originZone.centroidLat,
            originZone.centroidLng,
            destZone.centroidLat,
            destZone.centroidLng
          )
        );

  const methodCode: DeliveryMethodCode = input.deliveryMethodCode || 'home_delivery';
  const speedTier: DeliverySpeedTier = input.speedTier || 'standard';

  const activeRates = rates.filter((r) => r.active !== false);
  const weightRaw = Math.max(0.1, Number(input.weightKg) || 1);
  const l = Math.max(1, Number(input.lengthCm) || 25);
  const w = Math.max(1, Number(input.widthCm) || 20);
  const h = Math.max(1, Number(input.heightCm) || 15);

  const scoreRate = (r: DeliveryRate): number => {
    let s = 0;
    if (r.deliveryMethodCode === methodCode) s += 50;
    if (r.speedTier === speedTier) s += 25;
    if (input.companyId && r.companyId === input.companyId) s += 20;
    else if (r.companyId === DEFAULT_ADBAY_COMPANY_ID) s += 5;
    if (r.zoneTier === destZone.tier) s += 15;
    else if (r.zoneTier === 'all') s += 4;
    if (normStr(r.destinationCounty) === normStr(destinationCounty)) s += 12;
    else if (r.destinationCounty === '*') s += 2;
    if (normStr(r.originCounty) === normStr(originCounty)) s += 6;
    if (weightRaw >= r.minWeightKg && weightRaw <= r.maxWeightKg) s += 4;
    return s;
  };

  const matchedRate =
    [...activeRates].sort((a, b) => scoreRate(b) - scoreRate(a))[0] ||
    (DEFAULT_DELIVERY_RATES[0] as unknown as DeliveryRate);

  const divisor = matchedRate.volumetricDivisor > 0 ? matchedRate.volumetricDivisor : 5000;
  const volumetricWeightKg = calculateVolumetricWeightKg(l, w, h, divisor);
  const chargeableWeightKg = Number(Math.max(weightRaw, volumetricWeightKg).toFixed(2));

  const baseFeeKES = Math.max(0, Math.round(matchedRate.baseFeeKES));
  const extraKg = Math.max(0, chargeableWeightKg - 1);
  const weightSurchargeKES = Math.round(extraKg * Math.max(0, matchedRate.perKgFeeKES));
  const distanceFeeKES =
    normStr(originCounty) === normStr(destinationCounty)
      ? 0
      : Math.round(distanceKm * Math.max(0, matchedRate.perKmFeeKES || 0));
  const zoneSurchargeKES = Math.max(
    0,
    Math.round(destZone.remoteSurchargeKES + (matchedRate.remoteSurchargeKES || 0))
  );
  const fragileSurchargeKES = input.fragile ? Math.max(0, Math.round(matchedRate.fragileSurchargeKES || 0)) : 0;

  let stationHandlingFeeKES = 0;
  if (methodCode === 'pickup_station') {
    stationHandlingFeeKES = input.pickupStation
      ? Math.max(0, Math.round(input.pickupStation.handlingFeeKES || input.pickupStation.feeKES * 0.25))
      : Math.max(0, Math.round(matchedRate.stationHandlingFeeKES || 45));
  }

  let totalFeeKES = Math.round(
    baseFeeKES + weightSurchargeKES + distanceFeeKES + zoneSurchargeKES + fragileSurchargeKES + stationHandlingFeeKES
  );

  // If pickup station specifies explicit fee and no surcharge override, align closely while respecting weight/zone
  if (methodCode === 'pickup_station' && input.pickupStation && typeof input.pickupStation.feeKES === 'number') {
    totalFeeKES = Math.max(
      totalFeeKES,
      Math.round(input.pickupStation.feeKES + weightSurchargeKES + fragileSurchargeKES)
    );
  }

  const platformPct = Math.min(40, Math.max(0, matchedRate.platformCommissionPercent || 14));
  const platformLogisticsFeeKES = Math.round((totalFeeKES * platformPct) / 100);
  const remainingPool = Math.max(0, totalFeeKES - platformLogisticsFeeKES - stationHandlingFeeKES);
  const courierPct = Math.min(90, Math.max(20, matchedRate.courierPayoutPercent || 70));
  const courierPayoutKES = Math.round((remainingPool * courierPct) / 100);
  const carrierFeeKES = Math.max(0, remainingPool - courierPayoutKES);

  return {
    originCounty,
    destinationCounty,
    destinationTown,
    deliveryMethodCode: methodCode,
    speedTier,
    zoneTier: destZone.tier,
    zoneName: destZone.name,
    distanceKm,
    actualWeightKg: weightRaw,
    volumetricWeightKg,
    chargeableWeightKg,
    matchedRateId: matchedRate.id,
    matchedRateName: matchedRate.name,
    baseFeeKES,
    weightSurchargeKES,
    distanceFeeKES,
    zoneSurchargeKES,
    fragileSurchargeKES,
    stationHandlingFeeKES,
    totalFeeKES,
    estimatedHoursMin: matchedRate.estimatedHoursMin || 12,
    estimatedHoursMax: matchedRate.estimatedHoursMax || 48,
    courierPayoutKES,
    carrierFeeKES,
    platformLogisticsFeeKES,
  };
}

export function isMethodSupportedInCatalog(
  code: DeliveryMethodCode,
  methods: DeliveryMethodConfig[] = DEFAULT_DELIVERY_METHODS as unknown as DeliveryMethodConfig[]
): boolean {
  const pool = methods.length > 0 ? methods : (DEFAULT_DELIVERY_METHODS as unknown as DeliveryMethodConfig[]);
  const found = pool.find((m) => m.code === code);
  return found ? found.active !== false : true;
}

export interface CompanyCandidateScore {
  company: LogisticsCompany;
  score: number;
  quote: DynamicDeliveryQuoteResult;
  reason: string;
}

export interface CompanyAllocationResult {
  selectedCompany: LogisticsCompany;
  quote: DynamicDeliveryQuoteResult;
  score: number;
  reason: string;
  orchestrationMode: OrchestrationMode;
  candidates: CompanyCandidateScore[];
}

export function scoreAndSelectLogisticsCompany(params: {
  companies: LogisticsCompany[];
  rates?: DeliveryRate[];
  zones?: DeliveryZone[];
  stations?: PickupStation[];
  originCounty: string;
  destinationCounty: string;
  destinationTown?: string;
  deliveryMethodCode: DeliveryMethodCode;
  speedTier?: DeliverySpeedTier;
  weightKg?: number;
  dimensionsCm?: string;
  fragile?: boolean;
  pickupStation?: PickupStation | null;
  orchestrationMode?: OrchestrationMode;
  preferredCompanyId?: string;
  overrideCompanyId?: string;
  adminOverride?: boolean;
}): CompanyAllocationResult {
  const mode: OrchestrationMode = params.orchestrationMode || 'auto';
  const rates = params.rates || (DEFAULT_DELIVERY_RATES as unknown as DeliveryRate[]);
  const zones = params.zones || (DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[]);
  const stations = params.stations || [];
  const dims = parseDimensionsCm(params.dimensionsCm);
  const weightKg = Math.max(0.1, params.weightKg ?? 1);
  const speedTier: DeliverySpeedTier = params.speedTier || 'standard';

  const adbayDefault: LogisticsCompany = {
    ...(DEFAULT_ADBAY_COMPANY as unknown as LogisticsCompany),
    deliveryCapabilities: [...DEFAULT_ADBAY_COMPANY.deliveryCapabilities],
  };

  // Never allow pending, rejected, or suspended logistics providers into dispatch allocation
  const approvedPool = params.companies.filter((c) => c.status === 'approved');
  const poolWithFallback = approvedPool.some((c) => c.id === DEFAULT_ADBAY_COMPANY_ID)
    ? approvedPool
    : [adbayDefault, ...approvedPool];

  const makeQuote = (companyId?: string) =>
    calculateDynamicDeliveryQuote({
      originCounty: params.originCounty,
      destinationCounty: params.destinationCounty,
      destinationTown: params.destinationTown,
      deliveryMethodCode: params.deliveryMethodCode,
      speedTier,
      weightKg,
      ...dims,
      fragile: params.fragile,
      companyId,
      pickupStation: params.pickupStation,
      zones,
      rates,
    });

  if (mode === 'auto_admin_override' && params.adminOverride && params.overrideCompanyId) {
    const overridden = poolWithFallback.find((c) => c.id === params.overrideCompanyId);
    if (overridden) {
      const quote = makeQuote(overridden.id);
      return {
        selectedCompany: overridden,
        quote,
        score: 100,
        reason: `Admin override selected approved carrier ${overridden.companyName}.`,
        orchestrationMode: 'auto_admin_override',
        candidates: [{ company: overridden, score: 100, quote, reason: 'Admin override' }],
      };
    }
  }

  if (mode === 'manual' && params.preferredCompanyId) {
    const chosen = poolWithFallback.find((c) => c.id === params.preferredCompanyId);
    if (chosen) {
      const quote = makeQuote(chosen.id);
      return {
        selectedCompany: chosen,
        quote,
        score: 95,
        reason: `Manual dispatch assigned to approved partner ${chosen.companyName}.`,
        orchestrationMode: 'manual',
        candidates: [{ company: chosen, score: 95, quote, reason: 'Manual selection' }],
      };
    }
  }

  const destCountyN = normStr(params.destinationCounty);
  const destTownN = normStr(params.destinationTown);

  const scored: CompanyCandidateScore[] = poolWithFallback
    .map((company): CompanyCandidateScore | null => {
      const countyCovered =
        company.companyType === 'adbay_internal' ||
        company.serviceCounties.some(
          (c) => normStr(c) === destCountyN || normStr(c) === '*' || normStr(c) === 'all'
        );
      if (!countyCovered) return null;

      const capabilityOk =
        company.companyType === 'adbay_internal' ||
        company.deliveryCapabilities.includes(params.deliveryMethodCode);
      if (!capabilityOk) return null;

      const townCovered =
        !destTownN ||
        company.serviceTowns.some((t) => normStr(t) === 'all towns' || normStr(t) === destTownN);
      const stationMatches =
        params.deliveryMethodCode !== 'pickup_station' ||
        stations.some(
          (s) => s.status === 'approved' && s.active && s.companyId === company.id && normStr(s.county) === destCountyN
        );

      const quote = makeQuote(company.id);
      let score = 45;
      if (townCovered) score += 12;
      if (stationMatches && params.deliveryMethodCode === 'pickup_station') score += 10;
      if ((company.capacityParcelsPerDay || 0) > (company.activeShipmentsCount || 0)) score += 10;
      score += Math.min(20, Math.round(((company.successRatePercent || 92) / 100) * 20));
      if (quote.estimatedHoursMax <= 24) score += 5;
      if (company.id === params.preferredCompanyId) score += 10;

      return {
        company,
        score: Math.min(100, Math.max(1, score)),
        quote,
        reason: `Covers ${params.destinationCounty}; ${company.successRatePercent || 95}% SLA reliability; ETA ~${quote.estimatedHoursMax}h.`,
      };
    })
    .filter((c): c is CompanyCandidateScore => Boolean(c))
    .sort((a, b) => b.score - a.score);

  const fallbackQuote = makeQuote(DEFAULT_ADBAY_COMPANY_ID);
  const winner = scored[0] || {
    company: adbayDefault,
    score: 82,
    quote: fallbackQuote,
    reason: 'Routed to Bonlee Express Network central fleet fallback.',
  };

  return {
    selectedCompany: winner.company,
    quote: winner.quote,
    score: winner.score,
    reason: winner.reason,
    orchestrationMode: mode,
    candidates: scored.length > 0 ? scored : [winner],
  };
}

export interface RouteLegPlan {
  legIndex: number;
  totalLegs: number;
  legType:
    | 'first_mile_pickup'
    | 'hub_sorting'
    | 'intercounty_linehaul'
    | 'last_mile_delivery'
    | 'station_handover';
  companyId: string;
  companyName: string;
  fromLocation: string;
  fromCounty: string;
  toLocation: string;
  toCounty: string;
  branchId?: string;
  pickupStationId?: string;
  legFeeKES: number;
}

export function buildShipmentRoutePlan(params: {
  originCounty: string;
  originTown: string;
  originAddress: string;
  destinationCounty: string;
  destinationTown: string;
  destinationAddress: string;
  deliveryMethodCode: DeliveryMethodCode;
  primaryCompany: LogisticsCompany;
  pickupStation?: PickupStation | null;
  branches?: LogisticsBranch[];
  totalShippingChargeKES: number;
}): RouteLegPlan[] {
  const branches =
    params.branches && params.branches.length > 0
      ? params.branches
      : (DEFAULT_LOGISTICS_BRANCHES as unknown as LogisticsBranch[]);
  const isIntercounty = normStr(params.originCounty) !== normStr(params.destinationCounty);
  const originHub =
    branches.find((b) => b.active && normStr(b.county) === normStr(params.originCounty)) || branches[0];
  const destHub =
    branches.find((b) => b.active && normStr(b.county) === normStr(params.destinationCounty)) || branches[0];
  const totalFee = Math.max(0, Math.round(params.totalShippingChargeKES));
  const isStation = params.deliveryMethodCode === 'pickup_station';

  if (params.deliveryMethodCode === 'seller_direct' && !isIntercounty) {
    return [
      {
        legIndex: 1,
        totalLegs: 1,
        legType: 'last_mile_delivery',
        companyId: params.primaryCompany.id,
        companyName: params.primaryCompany.companyName,
        fromLocation: params.originAddress || `${params.originTown}, ${params.originCounty}`,
        fromCounty: params.originCounty,
        toLocation: params.destinationAddress || `${params.destinationTown}, ${params.destinationCounty}`,
        toCounty: params.destinationCounty,
        legFeeKES: totalFee,
      },
    ];
  }

  if (!isIntercounty && params.deliveryMethodCode !== 'intercounty_hub') {
    const leg1Fee = Math.round(totalFee * 0.35);
    const leg2Fee = totalFee - leg1Fee;
    return [
      {
        legIndex: 1,
        totalLegs: 2,
        legType: 'first_mile_pickup',
        companyId: params.primaryCompany.id,
        companyName: params.primaryCompany.companyName,
        fromLocation: params.originAddress || `${params.originTown}, ${params.originCounty}`,
        fromCounty: params.originCounty,
        toLocation: originHub?.name || `${params.originCounty} Dispatch Branch`,
        toCounty: params.originCounty,
        branchId: originHub?.id,
        legFeeKES: leg1Fee,
      },
      {
        legIndex: 2,
        totalLegs: 2,
        legType: isStation ? 'station_handover' : 'last_mile_delivery',
        companyId: params.primaryCompany.id,
        companyName: params.primaryCompany.companyName,
        fromLocation: originHub?.name || `${params.originCounty} Dispatch Branch`,
        fromCounty: params.originCounty,
        toLocation:
          isStation && params.pickupStation
            ? `${params.pickupStation.name} (${params.pickupStation.town})`
            : params.destinationAddress || `${params.destinationTown}, ${params.destinationCounty}`,
        toCounty: params.destinationCounty,
        pickupStationId: params.pickupStation?.id,
        legFeeKES: leg2Fee,
      },
    ];
  }

  const leg1Fee = Math.round(totalFee * 0.25);
  const leg2Fee = Math.round(totalFee * 0.45);
  const leg3Fee = Math.max(0, totalFee - leg1Fee - leg2Fee);

  return [
    {
      legIndex: 1,
      totalLegs: 3,
      legType: 'first_mile_pickup',
      companyId: params.primaryCompany.id,
      companyName: params.primaryCompany.companyName,
      fromLocation: params.originAddress || `${params.originTown}, ${params.originCounty}`,
      fromCounty: params.originCounty,
      toLocation: originHub?.name || `${params.originCounty} Sorting Hub`,
      toCounty: params.originCounty,
      branchId: originHub?.id,
      legFeeKES: leg1Fee,
    },
    {
      legIndex: 2,
      totalLegs: 3,
      legType: 'intercounty_linehaul',
      companyId: params.primaryCompany.id,
      companyName: params.primaryCompany.companyName,
      fromLocation: originHub?.name || `${params.originCounty} Sorting Hub`,
      fromCounty: params.originCounty,
      toLocation: destHub?.name || `${params.destinationCounty} Receiving Hub`,
      toCounty: params.destinationCounty,
      branchId: destHub?.id,
      legFeeKES: leg2Fee,
    },
    {
      legIndex: 3,
      totalLegs: 3,
      legType: isStation ? 'station_handover' : 'last_mile_delivery',
      companyId: params.primaryCompany.id,
      companyName: params.primaryCompany.companyName,
      fromLocation: destHub?.name || `${params.destinationCounty} Receiving Hub`,
      fromCounty: params.destinationCounty,
      toLocation:
        isStation && params.pickupStation
          ? `${params.pickupStation.name} (${params.pickupStation.town})`
          : params.destinationAddress || `${params.destinationTown}, ${params.destinationCounty}`,
      toCounty: params.destinationCounty,
      pickupStationId: params.pickupStation?.id,
      legFeeKES: leg3Fee,
    },
  ];
}

export const SHIPMENT_STATUS_LABELS: Record<ShipmentLifecycleStatus, string> = {
  awaiting_payment: 'Awaiting Payment',
  pending_seller_prep: 'Pending Seller Prep',
  ready_for_dispatch: 'Ready for Dispatch',
  assigned: 'Courier Assigned',
  picked_up: 'Picked Up',
  at_origin_hub: 'At Origin Hub',
  in_transit: 'In Transit',
  intercounty_transfer: 'Intercounty Transfer',
  at_destination_hub: 'At Destination Hub',
  out_for_delivery: 'Out for Delivery',
  at_pickup_station: 'At Pickup Station',
  ready_for_collection: 'Ready for Collection',
  delivered: 'Delivered',
  collected: 'Collected',
  failed_delivery: 'Failed Delivery',
  returned: 'Returned to Seller',
  expired: 'Collection Expired',
  damaged: 'Damaged',
  lost: 'Lost',
  exception: 'Exception Hold',
  cancelled: 'Cancelled',
};

export const SHIPMENT_ALLOWED_TRANSITIONS: Record<
  ShipmentLifecycleStatus,
  ShipmentLifecycleStatus[]
> = {
  awaiting_payment: ['pending_seller_prep', 'cancelled'],
  pending_seller_prep: ['ready_for_dispatch', 'assigned', 'cancelled', 'exception'],
  ready_for_dispatch: ['assigned', 'picked_up', 'cancelled', 'exception'],
  assigned: ['picked_up', 'ready_for_dispatch', 'cancelled', 'exception'],
  picked_up: [
    'at_origin_hub',
    'in_transit',
    'out_for_delivery',
    'at_pickup_station',
    'exception',
    'damaged',
    'lost',
  ],
  at_origin_hub: [
    'in_transit',
    'intercounty_transfer',
    'at_destination_hub',
    'out_for_delivery',
    'at_pickup_station',
    'exception',
    'damaged',
    'lost',
  ],
  in_transit: [
    'intercounty_transfer',
    'at_destination_hub',
    'out_for_delivery',
    'at_pickup_station',
    'exception',
    'damaged',
    'lost',
  ],
  intercounty_transfer: [
    'at_destination_hub',
    'in_transit',
    'at_pickup_station',
    'out_for_delivery',
    'exception',
    'damaged',
    'lost',
  ],
  at_destination_hub: [
    'out_for_delivery',
    'at_pickup_station',
    'ready_for_collection',
    'exception',
    'damaged',
    'lost',
  ],
  out_for_delivery: [
    'delivered',
    'failed_delivery',
    'at_pickup_station',
    'exception',
    'damaged',
    'lost',
  ],
  at_pickup_station: [
    'ready_for_collection',
    'expired',
    'returned',
    'exception',
    'damaged',
    'lost',
  ],
  ready_for_collection: [
    'collected',
    'expired',
    'returned',
    'exception',
    'damaged',
    'lost',
  ],
  failed_delivery: [
    'out_for_delivery',
    'at_destination_hub',
    'at_pickup_station',
    'returned',
    'exception',
  ],
  expired: ['ready_for_collection', 'returned', 'exception'],
  damaged: ['returned', 'exception', 'cancelled'],
  exception: [
    'ready_for_dispatch',
    'assigned',
    'in_transit',
    'at_destination_hub',
    'out_for_delivery',
    'at_pickup_station',
    'ready_for_collection',
    'returned',
    'damaged',
    'lost',
    'cancelled',
  ],
  delivered: [],
  collected: [],
  returned: [],
  lost: [],
  cancelled: [],
};

export function getAllowedNextShipmentStatuses(
  currentStatus: ShipmentLifecycleStatus,
  deliveryMethodCode?: DeliveryMethodCode
): ShipmentLifecycleStatus[] {
  const base = SHIPMENT_ALLOWED_TRANSITIONS[currentStatus] || [];
  if (deliveryMethodCode === 'pickup_station') {
    return base.filter((st) => st !== 'delivered' && st !== 'out_for_delivery');
  }
  if (deliveryMethodCode) {
    return base.filter((st) => st !== 'collected' && st !== 'ready_for_collection');
  }
  return base;
}

export function canTransitionShipmentStatus(params: {
  currentStatus: ShipmentLifecycleStatus;
  nextStatus: ShipmentLifecycleStatus;
  paymentVerified: boolean;
  releasedForFulfilment: boolean;
  isAdmin?: boolean;
  hasAssignedCourier?: boolean;
}): { allowed: boolean; reason?: string } {
  if (params.currentStatus === params.nextStatus) {
    return { allowed: true };
  }
  if (params.nextStatus === 'cancelled' && params.currentStatus === 'awaiting_payment') {
    return { allowed: true };
  }
  if (
    params.currentStatus === 'awaiting_payment' ||
    !params.paymentVerified ||
    !params.releasedForFulfilment
  ) {
    if (params.isAdmin && params.nextStatus === 'pending_seller_prep' && params.paymentVerified) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'Payment-Before-Fulfilment Lock: Shipment cannot move to fulfilment until payment is verified.',
    };
  }
  if (['cancelled', 'collected', 'delivered', 'returned', 'lost'].includes(params.currentStatus) && !params.isAdmin) {
    return {
      allowed: false,
      reason: `Shipment in terminal state "${params.currentStatus}" cannot transition to "${params.nextStatus}".`,
    };
  }
  if (params.isAdmin) {
    return { allowed: true };
  }
  if (params.hasAssignedCourier === false && params.nextStatus === 'picked_up') {
    return {
      allowed: false,
      reason: 'Courier must be assigned before marking shipment as picked up.',
    };
  }
  const allowedTargets = SHIPMENT_ALLOWED_TRANSITIONS[params.currentStatus] || [];
  if (!allowedTargets.includes(params.nextStatus)) {
    return {
      allowed: false,
      reason: `Invalid status transition: "${SHIPMENT_STATUS_LABELS[params.currentStatus] || params.currentStatus}" cannot jump directly to "${SHIPMENT_STATUS_LABELS[params.nextStatus] || params.nextStatus}".`,
    };
  }
  return { allowed: true };
}

export function computeMasterOrderStatusFromShipments(
  shipments: Array<{ status: ShipmentLifecycleStatus }>
): 'Pending' | 'Processing' | 'Partially Shipped' | 'Shipped' | 'Completed' | 'Cancelled' | 'Returned' {
  if (!shipments || shipments.length === 0) return 'Pending';
  const statuses = shipments.map((s) => s.status);
  const allCompleted = statuses.every((st) => st === 'delivered' || st === 'collected');
  if (allCompleted) return 'Completed';
  const allCancelled = statuses.every((st) => st === 'cancelled');
  if (allCancelled) return 'Cancelled';
  const allReturned = statuses.every((st) => st === 'returned');
  if (allReturned) return 'Returned';

  const shippedStates = new Set<ShipmentLifecycleStatus>([
    'picked_up',
    'at_origin_hub',
    'in_transit',
    'intercounty_transfer',
    'at_destination_hub',
    'out_for_delivery',
    'at_pickup_station',
    'ready_for_collection',
    'delivered',
    'collected',
  ]);
  const shippedCount = statuses.filter((st) => shippedStates.has(st)).length;
  const activeCount = statuses.filter((st) => st !== 'cancelled').length;
  if (shippedCount > 0 && shippedCount === activeCount) return 'Shipped';
  if (shippedCount > 0) return 'Partially Shipped';
  if (statuses.some((st) => st === 'pending_seller_prep' || st === 'ready_for_dispatch' || st === 'assigned')) {
    return 'Processing';
  }
  return 'Pending';
}

export interface FinancialSplitLine {
  txType: LogisticsTxType;
  partnerType: PartnerOrgType;
  companyId: string;
  grossKES: number;
  feeKES: number;
  taxKES: number;
  netKES: number;
}

export interface SeparatedFinancialSplitResult {
  productSaleKES: number;
  productCommissionKES: number;
  sellerNetKES: number;
  deliveryChargeKES: number;
  platformDeliveryCommissionKES: number;
  carrierNetKES: number;
  courierPayoutKES: number;
  stationHandlingFeeKES: number;
  withholdingTaxKES: number;
  lines: FinancialSplitLine[];
}

export function computeSeparatedFinancialSplit(params: {
  subtotalKES: number;
  productCommissionRatePercent: number;
  deliveryFeeKES: number;
  deliveryCommissionRatePercent?: number;
  primaryCompanyId: string;
  primaryOrgType: PartnerOrgType;
  hasPickupStation?: boolean;
  stationHandlingFeeKES?: number;
  withholdingTaxPercent?: number;
}): SeparatedFinancialSplitResult {
  const productSaleKES = Math.max(0, Math.round(params.subtotalKES));
  const productCommissionKES = Math.round(
    (productSaleKES * Math.max(0, params.productCommissionRatePercent)) / 100
  );
  const sellerNetKES = Math.max(0, productSaleKES - productCommissionKES);

  const deliveryChargeKES = Math.max(0, Math.round(params.deliveryFeeKES));
  const delRate = params.deliveryCommissionRatePercent ?? 14;
  const platformDeliveryCommissionKES = Math.round((deliveryChargeKES * delRate) / 100);
  const stationHandlingFeeKES = params.hasPickupStation
    ? Math.max(
        0,
        Math.min(
          deliveryChargeKES - platformDeliveryCommissionKES,
          Math.round(params.stationHandlingFeeKES ?? deliveryChargeKES * 0.25)
        )
      )
    : 0;
  const remainingDeliveryPool = Math.max(
    0,
    deliveryChargeKES - platformDeliveryCommissionKES - stationHandlingFeeKES
  );
  const courierPayoutKES = Math.round(remainingDeliveryPool * 0.6);
  const carrierGrossKES = Math.max(0, remainingDeliveryPool - courierPayoutKES);
  const whtRate = params.withholdingTaxPercent ?? 5;
  const withholdingTaxKES = Math.round(
    ((carrierGrossKES + courierPayoutKES + stationHandlingFeeKES) * whtRate) / 100
  );
  const carrierNetKES = Math.max(0, carrierGrossKES - Math.round((carrierGrossKES * whtRate) / 100));

  const lines: FinancialSplitLine[] = [
    {
      txType: 'delivery_charge',
      partnerType: params.primaryOrgType,
      companyId: params.primaryCompanyId,
      grossKES: deliveryChargeKES,
      feeKES: platformDeliveryCommissionKES,
      taxKES: 0,
      netKES: deliveryChargeKES - platformDeliveryCommissionKES,
    },
    {
      txType: 'carrier_fee',
      partnerType: params.primaryOrgType,
      companyId: params.primaryCompanyId,
      grossKES: carrierGrossKES,
      feeKES: 0,
      taxKES: Math.round((carrierGrossKES * whtRate) / 100),
      netKES: carrierNetKES,
    },
    {
      txType: 'courier_payout',
      partnerType: 'independent_courier',
      companyId: params.primaryCompanyId,
      grossKES: courierPayoutKES,
      feeKES: 0,
      taxKES: Math.round((courierPayoutKES * whtRate) / 100),
      netKES: Math.max(0, courierPayoutKES - Math.round((courierPayoutKES * whtRate) / 100)),
    },
  ];

  if (stationHandlingFeeKES > 0) {
    lines.push({
      txType: 'station_handling_fee',
      partnerType: 'pickup_station_operator',
      companyId: params.primaryCompanyId,
      grossKES: stationHandlingFeeKES,
      feeKES: 0,
      taxKES: Math.round((stationHandlingFeeKES * whtRate) / 100),
      netKES: Math.max(
        0,
        stationHandlingFeeKES - Math.round((stationHandlingFeeKES * whtRate) / 100)
      ),
    });
  }

  lines.push({
    txType: 'tax_withholding',
    partnerType: 'adbay_internal',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    grossKES: withholdingTaxKES,
    feeKES: 0,
    taxKES: withholdingTaxKES,
    netKES: withholdingTaxKES,
  });

  return {
    productSaleKES,
    productCommissionKES,
    sellerNetKES,
    deliveryChargeKES,
    platformDeliveryCommissionKES,
    carrierNetKES,
    courierPayoutKES,
    stationHandlingFeeKES,
    withholdingTaxKES,
    lines,
  };
}

export interface ExceptionMetadata {
  type: LogisticsExceptionType;
  label: string;
  defaultSeverity: 'low' | 'medium' | 'high' | 'critical';
  recommendedAction: string;
}

export const ALL_13_EXCEPTION_META: Record<LogisticsExceptionType, ExceptionMetadata> = {
  seller_fail_dispatch: {
    type: 'seller_fail_dispatch',
    label: 'Seller Fail to Dispatch',
    defaultSeverity: 'high',
    recommendedAction: 'Escalate dispatch reminder or auto-cancel & refund buyer after grace period.',
  },
  courier_fail_collect: {
    type: 'courier_fail_collect',
    label: 'Courier Fail to Collect',
    defaultSeverity: 'high',
    recommendedAction: 'Trigger automatic reassignment to next nearest approved courier.',
  },
  lost_parcel: {
    type: 'lost_parcel',
    label: 'Lost Parcel',
    defaultSeverity: 'critical',
    recommendedAction: 'Freeze partner custody payout, open insurance trace, and initiate buyer refund.',
  },
  damaged_parcel: {
    type: 'damaged_parcel',
    label: 'Damaged Parcel',
    defaultSeverity: 'critical',
    recommendedAction: 'Attach damage evidence photos, hold settlement, and schedule replacement or claim.',
  },
  wrong_routing: {
    type: 'wrong_routing',
    label: 'Wrong Routing / Hub Mis-Sort',
    defaultSeverity: 'medium',
    recommendedAction: 'Re-route parcel from current hub back to target county sorting corridor.',
  },
  full_station: {
    type: 'full_station',
    label: 'Pickup Station At Capacity',
    defaultSeverity: 'medium',
    recommendedAction: 'Redirect overflow parcel to nearest alternative approved station in same town.',
  },
  unavailable_customer: {
    type: 'unavailable_customer',
    label: 'Customer Unavailable',
    defaultSeverity: 'low',
    recommendedAction: 'Schedule next-day re-attempt or convert to nearby pickup station collection.',
  },
  failed_delivery: {
    type: 'failed_delivery',
    label: 'Failed Home Delivery',
    defaultSeverity: 'high',
    recommendedAction: 'Hold at destination hub after 2 attempts or trigger seller return authorization.',
  },
  uncollected_parcel: {
    type: 'uncollected_parcel',
    label: 'Uncollected Station Parcel (Expired)',
    defaultSeverity: 'medium',
    recommendedAction: 'Send final expiry SMS & initiate return-to-seller manifest.',
  },
  otp_failure: {
    type: 'otp_failure',
    label: 'OTP Verification Lockout / Failure',
    defaultSeverity: 'high',
    recommendedAction: 'Block parcel release, verify buyer National ID, and request supervised OTP reset.',
  },
  network_outage: {
    type: 'network_outage',
    label: 'Field Network Outage (Offline Queue)',
    defaultSeverity: 'low',
    recommendedAction: 'Store offline scan timestamps locally and replay custody queue once signal resumes.',
  },
  api_failure: {
    type: 'api_failure',
    label: 'External Carrier Webhook / API Failure',
    defaultSeverity: 'medium',
    recommendedAction: 'Retry idempotent webhook with exponential backoff and alert dispatch officer.',
  },
  settlement_dispute: {
    type: 'settlement_dispute',
    label: 'Partner Settlement Dispute',
    defaultSeverity: 'high',
    recommendedAction: 'Freeze payout batch pending reconciliation of custody scans and deduction ledger.',
  },
};

export function evaluateShipmentSlaAndExceptions(
  shipment: {
    id: string;
    trackingNumber: string;
    status: ShipmentLifecycleStatus;
    slaDispatchDeadlineMs: number;
    slaDeliveryDeadlineMs: number;
    collectionExpiresAtMs?: number;
  },
  nowMs = Date.now()
): Array<{
  exceptionType: LogisticsExceptionType;
  severity: 'low' | 'medium' | 'high' | 'critical';
  title: string;
  description: string;
}> {
  const out: Array<{
    exceptionType: LogisticsExceptionType;
    severity: 'low' | 'medium' | 'high' | 'critical';
    title: string;
    description: string;
  }> = [];

  if (
    ['pending_seller_prep', 'ready_for_dispatch'].includes(shipment.status) &&
    nowMs > shipment.slaDispatchDeadlineMs
  ) {
    out.push({
      exceptionType: 'seller_fail_dispatch',
      severity: 'high',
      title: `Dispatch SLA breached for ${shipment.trackingNumber}`,
      description: 'Seller did not hand over parcel within the dispatch SLA window.',
    });
  }
  if (
    shipment.status === 'assigned' &&
    nowMs > shipment.slaDispatchDeadlineMs + 4 * 3600_000
  ) {
    out.push({
      exceptionType: 'courier_fail_collect',
      severity: 'high',
      title: `Courier pickup SLA breached for ${shipment.trackingNumber}`,
      description: 'Assigned courier has not scanned parcel pickup after SLA deadline.',
    });
  }
  if (
    nowMs > shipment.slaDeliveryDeadlineMs &&
    !['awaiting_payment', 'delivered', 'collected', 'returned', 'damaged', 'lost', 'cancelled'].includes(
      shipment.status
    )
  ) {
    out.push({
      exceptionType: 'wrong_routing',
      severity: 'medium',
      title: `Delivery SLA overrun for ${shipment.trackingNumber}`,
      description: 'Shipment has not reached final destination within committed SLA window.',
    });
  }
  if (
    ['at_pickup_station', 'ready_for_collection'].includes(shipment.status) &&
    shipment.collectionExpiresAtMs &&
    nowMs > shipment.collectionExpiresAtMs
  ) {
    out.push({
      exceptionType: 'uncollected_parcel',
      severity: 'medium',
      title: `Uncollected parcel window expired for ${shipment.trackingNumber}`,
      description: 'Buyer did not collect parcel before pickup station storage expiry.',
    });
  }

  return out;
}
