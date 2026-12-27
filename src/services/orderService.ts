import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  CanonicalProductRef,
  CheckoutItemInput,
  computeMultivendorBreakdown,
  computeProportionalRefundAdjustment,
  LogisticsRateInput,
  mapCodeToLegacyDeliveryMethod,
  mapLegacyDeliveryMethodToCode,
  mapSuborderToDeliveryStatusValue,
  MultivendorOrderBreakdown,
  PickupPointInput,
  validateSupportedPaymentMethod,
} from '../lib/checkoutMath';
import {
  BuyerPickupProof,
  BuyerProductPickupItemCode,
  Category,
  Coupon,
  DeliveryStatus,
  FulfilmentMethod,
  HandlingTag,
  MarketplaceSettings,
  PaymentMethod,
  Product,
  Order,
  Store,
  Suborder,
  SuborderStatus,
  VehicleKind,
} from '../types/marketplace';
import { formatKES, getVehicleTypeLabel } from '../utils/format';
import {
  computeContactHashEntries,
  computeNationalIdHash,
  computePickupCodeHash,
  maskPhone,
  maskPickupCode,
} from '../utils/privacy';
import type {
  DeliveryMethodCode,
  DeliveryRate,
  DeliverySpeedTier,
  DeliveryZone,
  LogisticsBranch,
  LogisticsCompany,
  PickupStation,
  ShipmentLifecycleStatus,
} from '../types/logistics';
import {
  createShipmentsForOrder,
  getShipmentById,
  recordShipmentCustodyTransfer,
  releaseOrderShipmentsOnPaymentVerified,
  updateShipmentLifecycleStatus,
  writeShipmentsIntoTransaction,
} from './logisticsService';
import { generateTrackingNumber, scoreAndSelectLogisticsCompany } from '../lib/logisticsEngine';
import {
  DEFAULT_ADBAY_COMPANY,
  DEFAULT_DELIVERY_RATES,
  DEFAULT_DELIVERY_ZONES,
  KENYA_COUNTIES,
} from '../data/kenyaLocations';

export interface ValidatedQuoteResponse {
  ok: boolean;
  quoteId?: string;
  expiresAt?: number;
  signature?: string;
  breakdown?: MultivendorOrderBreakdown;
  assignedCompanyId?: string;
  assignedCompanyName?: string;
  message?: string;
}

export function mapSuborderToDeliveryStatus(status: SuborderStatus): DeliveryStatus {
  return mapSuborderToDeliveryStatusValue(status) as DeliveryStatus;
}

export async function validateCheckoutOnServer(params: {
  user: User;
  items: CheckoutItemInput[];
  deliveryMethod?: 'standard' | 'express' | 'pickup';
  deliveryMethodCode?: DeliveryMethodCode;
  speedTier?: DeliverySpeedTier;
  paymentMethod?: PaymentMethod;
  pickupStationId?: string;
  pickupPointId?: string;
  logisticsCompanyId?: string;
  deliveryCounty?: string;
  deliveryTown?: string;
  couponCode?: string;
  fallbackProducts: Product[];
}): Promise<ValidatedQuoteResponse> {
  if (params.paymentMethod) {
    validateSupportedPaymentMethod(params.paymentMethod);
  }
  const token = await params.user.getIdToken();
  const fallbackRefs: CanonicalProductRef[] = params.fallbackProducts
    .filter((p) => p.isDemo)
    .map((p) => ({
      id: p.id,
      sellerId: p.sellerId,
      sellerName: p.sellerName,
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      categoryId: p.categoryId,
      priceKES: p.priceKES,
      stock: p.stock,
      salesCount: p.salesCount,
      images: p.images,
      freeDelivery: p.freeDelivery,
      deliveryFeeKES: p.deliveryFeeKES,
      expressDeliveryEnabled: p.expressDeliveryEnabled,
      expressDeliveryFeeKES: p.expressDeliveryFeeKES,
      weightKg: p.weightKg,
      dimensionsCm: p.dimensionsCm,
      handlingTags: p.handlingTags,
      variations: p.variations,
      live_data: p.live_data,
      status: p.status,
      isDemo: true,
    }));

  const resolvedMethodCode =
    params.deliveryMethodCode || mapLegacyDeliveryMethodToCode(params.deliveryMethod || 'standard');
  const resolvedSpeedTier: DeliverySpeedTier =
    params.speedTier || (params.deliveryMethod === 'express' ? 'express' : 'standard');
  const resolvedLegacyMethod =
    params.deliveryMethod || mapCodeToLegacyDeliveryMethod(resolvedMethodCode, resolvedSpeedTier);

  const res = await fetch('/api/checkout/validate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      items: params.items,
      deliveryMethod: resolvedLegacyMethod,
      deliveryMethodCode: resolvedMethodCode,
      speedTier: resolvedSpeedTier,
      paymentMethod: params.paymentMethod,
      pickupStationId: params.pickupStationId || params.pickupPointId,
      pickupPointId: params.pickupStationId || params.pickupPointId,
      logisticsCompanyId: params.logisticsCompanyId,
      deliveryCounty: params.deliveryCounty,
      deliveryTown: params.deliveryTown,
      couponCode: params.couponCode,
      fallbackProducts: fallbackRefs,
    }),
  });
  return (await res.json()) as ValidatedQuoteResponse;
}

export async function placeMultivendorOrderTransaction(params: {
  user: User;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddressText: string;
  deliveryCounty: string;
  deliveryTown?: string;
  deliveryMethod?: 'standard' | 'express' | 'pickup';
  deliveryMethodCode?: DeliveryMethodCode;
  speedTier?: DeliverySpeedTier;
  pickupStation?: PickupStation | null;
  pickupPoint?: PickupPointInput | null;
  logisticsProvider?: LogisticsRateInput | null;
  logisticsCompany?: LogisticsCompany | null;
  logisticsStaffUids?: string[];
  paymentMethod: PaymentMethod;
  paybillRef?: string;
  coupon: Coupon | null;
  items: Array<{ cartItemId: string; product: Product; quantity: number; selectedVariation?: string }>;
  categories: Category[];
  stores?: Store[];
  settings: MarketplaceSettings;
  liveProductIds: Set<string>;
  saveNewAddress?: {
    label?: string;
    town: string;
    street: string;
    isDefault: boolean;
  } | null;
  quoteId?: string;
  serverBreakdown?: MultivendorOrderBreakdown;
  availableCompanies?: LogisticsCompany[];
  deliveryRates?: DeliveryRate[];
  deliveryZones?: DeliveryZone[];
  pickupStations?: PickupStation[];
  branches?: LogisticsBranch[];
}): Promise<{
  orderId: string;
  orderNumber: string;
  paymentId: string;
  totalKES: number;
  initialPaymentStatus: 'pending' | 'awaiting_verification';
  sellerGroupCount: number;
  shipmentIds: string[];
}> {
  validateSupportedPaymentMethod(params.paymentMethod);

  const { user, items, categories, stores = [], settings, liveProductIds } = params;
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== user.uid) {
    throw new Error('Your session expired or does not match the signed-in account. Please sign in again before placing your order.');
  }

  const orderNumber = `ADB-${Date.now().toString().slice(-6)}`;
  const orderRef = doc(collection(db, 'orders'));
  const payRef = doc(collection(db, 'payments'));
  const initialPaymentStatus =
    params.paymentMethod === 'mpesa_paybill' ? 'awaiting_verification' : 'pending';

  const resolvedMethodCode: DeliveryMethodCode =
    params.deliveryMethodCode || mapLegacyDeliveryMethodToCode(params.deliveryMethod || 'standard');
  const resolvedSpeedTier: DeliverySpeedTier =
    params.speedTier || (params.deliveryMethod === 'express' ? 'express' : 'standard');
  const resolvedLegacyMethod: 'standard' | 'express' | 'pickup' =
    params.deliveryMethod || mapCodeToLegacyDeliveryMethod(resolvedMethodCode, resolvedSpeedTier);

  const catRates: Record<string, number> = {};
  for (const c of categories) {
    catRates[c.id] = c.commissionRate;
  }
  const sellerRates: Record<string, number> = {};
  for (const st of stores) {
    if (typeof st.commissionRate === 'number' && st.commissionRate >= 0 && st.commissionRate <= 50) {
      if (st.id) sellerRates[st.id] = st.commissionRate;
      if (st.ownerId) sellerRates[st.ownerId] = st.commissionRate;
    }
  }

  const localProductsMap = new Map<string, CanonicalProductRef>();
  for (const entry of items) {
    localProductsMap.set(entry.product.id, {
      id: entry.product.id,
      sellerId: entry.product.sellerId,
      sellerName: entry.product.sellerName,
      name: entry.product.name,
      slug: entry.product.slug,
      sku: entry.product.sku,
      categoryId: entry.product.categoryId,
      priceKES: entry.product.priceKES,
      stock: entry.product.stock,
      salesCount: entry.product.salesCount,
      images: entry.product.images,
      freeDelivery: entry.product.freeDelivery,
      deliveryFeeKES: entry.product.deliveryFeeKES,
      expressDeliveryEnabled: entry.product.expressDeliveryEnabled,
      expressDeliveryFeeKES: entry.product.expressDeliveryFeeKES,
      weightKg: entry.product.weightKg,
      dimensionsCm: entry.product.dimensionsCm,
      handlingTags: entry.product.handlingTags,
      variations: entry.product.variations,
      live_data: entry.product.live_data,
      status: entry.product.status,
      isDemo: entry.product.isDemo,
    });
  }

  const hasDemoOnly = items.some((i) => !liveProductIds.has(i.product.id));
  const resolvedFulfilmentMethod: FulfilmentMethod =
    resolvedMethodCode === 'pickup_station'
      ? 'pickup_station'
      : resolvedMethodCode === 'seller_direct'
        ? 'seller_managed'
        : params.logisticsCompany && params.logisticsCompany.companyType !== 'adbay_internal'
          ? 'logistics_partner'
          : 'adbay_courier';

  const resolvedLogisticsId =
    params.logisticsCompany?.id || params.logisticsProvider?.id || params.pickupStation?.companyId || '';
  const resolvedLogisticsName =
    params.logisticsCompany?.companyName ||
    params.logisticsProvider?.companyName ||
    params.pickupStation?.companyName ||
    '';
  const stationId = params.pickupStation?.id || params.pickupPoint?.id || '';
  const stationName = params.pickupStation?.name || params.pickupPoint?.name || '';

  const preAllocationBySeller = new Map<
    string,
    {
      trackingNumber: string;
      companyId: string;
      companyName: string;
      orchestrationMode: 'auto' | 'manual';
    }
  >();

  const companiesPool: LogisticsCompany[] =
    params.availableCompanies && params.availableCompanies.length > 0
      ? params.availableCompanies
      : [
          {
            ...(DEFAULT_ADBAY_COMPANY as unknown as LogisticsCompany),
            deliveryCapabilities: [...DEFAULT_ADBAY_COMPANY.deliveryCapabilities],
            serviceCounties: [...KENYA_COUNTIES],
            serviceTowns: ['All Towns'],
          },
        ];

  for (const entry of items) {
    if (preAllocationBySeller.has(entry.product.sellerId)) continue;
    const sellerItems = items.filter((i) => i.product.sellerId === entry.product.sellerId);
    const hasFragile = sellerItems.some((i) => i.product.handlingTags?.includes('fragile'));
    const totalWeightKg = sellerItems.reduce(
      (sum, it) => sum + Math.max(0.5, (it.product.weightKg || 0.8) * it.quantity),
      0
    );
    const alloc = scoreAndSelectLogisticsCompany({
      companies: companiesPool,
      rates:
        params.deliveryRates && params.deliveryRates.length > 0
          ? params.deliveryRates
          : (DEFAULT_DELIVERY_RATES as unknown as DeliveryRate[]),
      zones:
        params.deliveryZones && params.deliveryZones.length > 0
          ? params.deliveryZones
          : (DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[]),
      stations: params.pickupStations,
      originCounty: 'Nairobi',
      destinationCounty: params.deliveryCounty,
      destinationTown: params.deliveryTown?.trim() || params.deliveryCounty,
      deliveryMethodCode: resolvedMethodCode,
      speedTier: resolvedSpeedTier,
      weightKg: totalWeightKg,
      dimensionsCm: '30x22x16',
      fragile: hasFragile,
      pickupStation: params.pickupStation || null,
      orchestrationMode: resolvedLogisticsId ? 'manual' : 'auto',
      preferredCompanyId: resolvedLogisticsId || undefined,
    });
    preAllocationBySeller.set(entry.product.sellerId, {
      trackingNumber: generateTrackingNumber('ADB'),
      companyId: resolvedLogisticsId || alloc.selectedCompany.id,
      companyName: resolvedLogisticsName || alloc.selectedCompany.companyName,
      orchestrationMode: resolvedLogisticsId ? 'manual' : 'auto',
    });
  }

  const buildShipmentInputs = (
    subs: Array<{
      suborderId: string;
      trackingNumber: string;
      assignedCompanyId: string;
      assignedCompanyName: string;
      group: MultivendorOrderBreakdown['sellerGroups'][number];
      originCounty: string;
      originTown: string;
      originAddress: string;
    }>
  ) =>
    subs.map((subMeta) => ({
      orderId: orderRef.id,
      orderNumber,
      suborderId: subMeta.suborderId,
      buyerUid: user.uid,
      sellerId: subMeta.group.sellerId,
      sellerName: subMeta.group.sellerName.slice(0, 120),
      originCounty: subMeta.originCounty,
      originTown: subMeta.originTown.slice(0, 80),
      originAddress: subMeta.originAddress.slice(0, 300),
      destinationCounty: params.deliveryCounty,
      destinationTown: (params.deliveryTown?.trim() || params.deliveryCounty).slice(0, 80),
      destinationAddress: params.deliveryAddressText.trim().slice(0, 300),
      deliveryMethodCode: resolvedMethodCode,
      speedTier: resolvedSpeedTier,
      orchestrationMode: (resolvedLogisticsId || subMeta.assignedCompanyId ? 'manual' : 'auto') as 'auto' | 'manual',
      preferredCompanyId: resolvedLogisticsId || subMeta.assignedCompanyId || undefined,
      preGeneratedTrackingNumber: subMeta.trackingNumber,
      pickupStation: params.pickupStation || null,
      items: subMeta.group.items.map((it) => ({
        productId: it.productId,
        name: it.name.slice(0, 180),
        sku: it.sku.slice(0, 60),
        quantity: it.quantity,
        weightKg: it.weightKg || 1,
        handlingTags: it.handlingTags as HandlingTag[] | undefined,
      })),
      totalWeightKg: subMeta.group.items.reduce(
        (sum, it) => sum + Math.max(0.5, (it.weightKg || 0.8) * it.quantity),
        0
      ),
      dimensionsCm: '30x22x16',
      subtotalKES: subMeta.group.subtotalKES,
      deliveryFeeKES: subMeta.group.deliveryFeeKES,
      productCommissionRatePercent: subMeta.group.commissionRate,
      availableCompanies: params.availableCompanies,
      deliveryRates: params.deliveryRates,
      deliveryZones: params.deliveryZones,
      pickupStations: params.pickupStations,
      branches: params.branches,
    }));

  const uniqueSellerIds = Array.from(new Set(items.map((i) => i.product.sellerId).filter(Boolean)));
  // Commit shipments in dedicated per-seller batches right after the core order transaction
  // so multi-seller orders stay well within Firestore's transaction rule evaluation limits.
  const canCommitShipmentsAtomically = false;

  let computed: {
    breakdown: MultivendorOrderBreakdown;
    createdSubs: Array<{
      suborderId: string;
      trackingNumber: string;
      assignedCompanyId: string;
      assignedCompanyName: string;
      group: MultivendorOrderBreakdown['sellerGroups'][number];
      originCounty: string;
      originTown: string;
      originAddress: string;
    }>;
    atomicShipments: Array<{
      shipmentId: string;
      trackingNumber: string;
      assignedCompanyId: string;
      assignedCompanyName: string;
    }> | null;
  };

  try {
    computed = await runTransaction(db, async (tx) => {
      const createdSubs: Array<{
        suborderId: string;
        trackingNumber: string;
        assignedCompanyId: string;
        assignedCompanyName: string;
        group: MultivendorOrderBreakdown['sellerGroups'][number];
        originCounty: string;
        originTown: string;
        originAddress: string;
      }> = [];
      const liveSnaps = new Map<string, { stock: number; salesCount: number; priceKES: number }>();
      const orderedQtyByProductId = new Map<string, { qty: number; name: string; sellerId: string }>();

      for (const entry of items) {
        const prev = orderedQtyByProductId.get(entry.product.id);
        orderedQtyByProductId.set(entry.product.id, {
          qty: (prev?.qty || 0) + entry.quantity,
          name: entry.product.name,
          sellerId: entry.product.sellerId,
        });
      }

      // 1. Authoritative reads BEFORE any writes
      for (const [productId, agg] of orderedQtyByProductId.entries()) {
        if (liveProductIds.has(productId)) {
          const prodRef = doc(db, 'products', productId);
          const snap = await tx.get(prodRef);
          if (!snap.exists()) {
            throw new Error(`Product "${agg.name}" is no longer available.`);
          }
          const data = snap.data() as Product;
          if (data.status !== 'active') {
            throw new Error(`Product "${data.name}" is not active.`);
          }
          if (typeof data.stock !== 'number' || data.stock < agg.qty) {
            throw new Error(`Insufficient stock for "${data.name}" (available: ${data.stock ?? 0}).`);
          }
          liveSnaps.set(productId, {
            stock: data.stock,
            salesCount: typeof data.salesCount === 'number' ? data.salesCount : 0,
            priceKES: data.priceKES,
          });
          const current = localProductsMap.get(productId);
          if (current) {
            current.priceKES = data.priceKES;
            current.stock = data.stock;
            current.expressDeliveryEnabled = data.expressDeliveryEnabled;
            current.expressDeliveryFeeKES = data.expressDeliveryFeeKES;
            current.handlingTags = data.handlingTags;
            current.variations = data.variations;
            current.live_data = data.live_data;
          }
        }
      }

      // Read authoritative stores/{sellerId}.commissionRate so suborders create matches Firestore rules exactly (including 0% overrides)
      const txSellerRates: Record<string, number> = { ...sellerRates };
      const authoritativeStoreRates: Record<string, number> = {};
      for (const sellerId of uniqueSellerIds) {
        try {
          const storeSnap = await tx.get(doc(db, 'stores', sellerId));
          if (storeSnap.exists()) {
            const storeData = storeSnap.data() as Partial<Store>;
            if (
              typeof storeData.commissionRate === 'number' &&
              storeData.commissionRate >= 0 &&
              storeData.commissionRate <= 50
            ) {
              txSellerRates[sellerId] = storeData.commissionRate;
              authoritativeStoreRates[sellerId] = storeData.commissionRate;
            }
          }
        } catch {
          // Non-fatal fallback for unseeded demo seller IDs
        }
      }

      const serverRateMismatch = Boolean(
        params.serverBreakdown &&
          Object.entries(authoritativeStoreRates).some(([sid, authRate]) => {
            const grp = params.serverBreakdown!.sellerGroups.find((g) => g.sellerId === sid);
            return grp ? Math.abs(grp.commissionRate - authRate) > 0.001 : true;
          })
      );
      const breakdown =
        params.serverBreakdown && liveSnaps.size === 0 && !serverRateMismatch
          ? params.serverBreakdown
          : computeMultivendorBreakdown({
              items: items.map((i) => ({
                productId: i.product.id,
                quantity: i.quantity,
                selectedVariation: i.selectedVariation,
              })),
              productsById: localProductsMap,
              categoryRates: catRates,
              sellerRates: txSellerRates,
              coupon: params.coupon,
              deliveryMethod: resolvedLegacyMethod,
              deliveryMethodCode: resolvedMethodCode,
              speedTier: resolvedSpeedTier,
              settings,
              logisticsProvider: params.logisticsProvider,
              pickupPoint: params.pickupPoint,
              pickupStation: params.pickupStation,
              deliveryZones: params.deliveryZones,
              deliveryRates: params.deliveryRates,
              useDynamicPricing: false,
              deliveryCounty: params.deliveryCounty,
              deliveryTown: params.deliveryTown,
            });

      const clampedCustomerName = params.customerName.trim().slice(0, 120);
      const clampedCustomerEmail = params.customerEmail.trim().slice(0, 200);
      const clampedCustomerPhone = params.customerPhone.trim().slice(0, 20);
      const rawAddressText = params.deliveryAddressText.trim();
      const clampedAddressText = (rawAddressText.length >= 5 ? rawAddressText : `${rawAddressText} (Order)`).slice(0, 300);
      const clampedTown = params.deliveryTown ? params.deliveryTown.trim().slice(0, 80) : '';
      const clampedCounty = (
        params.deliveryCounty.trim() ||
        clampedTown ||
        (resolvedMethodCode === 'pickup_station' ? 'Pickup Station' : 'Seller Pickup')
      ).slice(0, 60);
      if (clampedCounty.length < 2) {
        throw new Error('Please select a delivery location or town before placing your order.');
      }
      if (clampedCustomerPhone.length < 9) {
        throw new Error('Please enter a valid mobile phone number (at least 9 characters).');
      }
      const clampedRouteZone = breakdown.matchedRouteZoneName
        ? breakdown.matchedRouteZoneName.slice(0, 120)
        : '';
      const clampedStationName = stationName.slice(0, 160);
      const clampedLogisticsName = resolvedLogisticsName.slice(0, 160);

      tx.set(orderRef, {
        orderNumber,
        customerId: user.uid,
        customerName: clampedCustomerName,
        customerEmail: clampedCustomerEmail,
        customerPhone: clampedCustomerPhone,
        deliveryAddressText: clampedAddressText,
        deliveryCounty: clampedCounty,
        ...(clampedTown ? { deliveryTown: clampedTown } : {}),
        ...(clampedRouteZone ? { matchedRouteZoneName: clampedRouteZone } : {}),
        deliveryMethod: resolvedLegacyMethod,
        ...(stationId ? { pickupPointId: stationId, pickupPointName: clampedStationName } : {}),
        ...(resolvedLogisticsId
          ? {
              logisticsCompanyId: resolvedLogisticsId,
              ...(clampedLogisticsName ? { logisticsCompanyName: clampedLogisticsName } : {}),
            }
          : {}),
        couponCode: params.coupon?.code || '',
        subtotalKES: breakdown.subtotalKES,
        discountKES: breakdown.discountKES,
        deliveryFeeKES: breakdown.deliveryFeeKES,
        totalKES: breakdown.totalKES,
        paymentId: payRef.id,
        paymentMethod: params.paymentMethod,
        paymentStatus: initialPaymentStatus,
        paymentRef: params.paymentMethod === 'mpesa_paybill' ? (params.paybillRef || '').trim().toUpperCase().slice(0, 120) : '',
        quoteId: (params.quoteId || '').slice(0, 120),
        status: 'pending',
        isDemoTransaction: hasDemoOnly,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Deduplicate stock deduction and inventory ledger write per unique productId
      for (const [productId, agg] of orderedQtyByProductId.entries()) {
        const liveInfo = liveSnaps.get(productId);
        if (liveInfo) {
          const nextStock = liveInfo.stock - agg.qty;
          tx.update(doc(db, 'products', productId), {
            stock: nextStock,
            salesCount: liveInfo.salesCount + agg.qty,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(collection(db, 'inventory')), {
            productId,
            productName: agg.name.slice(0, 180),
            sellerId: agg.sellerId,
            changeQty: -agg.qty,
            previousStock: liveInfo.stock,
            newStock: nextStock,
            reason: 'sale',
            referenceId: orderRef.id,
            actorId: user.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      for (const group of breakdown.sellerGroups) {
        const subRef = doc(collection(db, 'suborders'));
        const commRef = doc(db, 'commissions', subRef.id);
        const preAlloc = preAllocationBySeller.get(group.sellerId);
        const trackingCode =
          preAlloc?.trackingNumber || `ADB-${orderNumber.slice(-5)}-${group.sellerId.slice(0, 4).toUpperCase()}`;
        const subLogisticsId = resolvedLogisticsId || preAlloc?.companyId || '';
        const subLogisticsName = (resolvedLogisticsName || preAlloc?.companyName || '').slice(0, 160);
        const matchedStore = stores.find((st) => st.id === group.sellerId || st.ownerId === group.sellerId);
        const combinedStaffUids = Array.from(
          new Set([
            ...(Array.isArray(matchedStore?.staffUids) ? matchedStore.staffUids : []),
            ...(Array.isArray(params.logisticsStaffUids) ? params.logisticsStaffUids : []),
            ...(Array.isArray(params.pickupStation?.staffUids) ? params.pickupStation.staffUids : []),
            ...(Array.isArray(params.pickupPoint?.staffUids) ? params.pickupPoint.staffUids : []),
          ])
        )
          .filter((uid): uid is string => typeof uid === 'string' && uid.trim().length > 0)
          .slice(0, 25);

        tx.set(subRef, {
          orderId: orderRef.id,
          orderNumber,
          sellerId: group.sellerId,
          storeId: group.sellerId,
          sellerName: (group.sellerName || 'Bonlee Seller').trim().slice(0, 120),
          customerId: user.uid,
          customerName: clampedCustomerName,
          customerPhone: clampedCustomerPhone,
          deliveryAddressText: clampedAddressText,
          deliveryCounty: clampedCounty,
          ...(clampedTown ? { deliveryTown: clampedTown } : {}),
          ...(clampedRouteZone ? { matchedRouteZoneName: clampedRouteZone } : {}),
          deliveryMethod: resolvedLegacyMethod,
          ...(stationId ? { pickupPointId: stationId, pickupPointName: clampedStationName } : {}),
          ...(subLogisticsId
            ? {
                logisticsCompanyId: subLogisticsId,
                ...(subLogisticsName ? { logisticsCompanyName: subLogisticsName } : {}),
              }
            : {}),
          items: group.items.map((it) => ({
            productId: it.productId,
            name: it.name,
            slug: it.slug,
            sku: it.sku,
            image: it.image,
            priceKES: it.priceKES,
            quantity: it.quantity,
            selectedVariation: it.selectedVariation,
            ...(it.handlingTags && it.handlingTags.length > 0 ? { handlingTags: it.handlingTags } : {}),
          })),
          subtotalKES: group.subtotalKES,
          discountKES: group.discountKES,
          commissionRate: group.commissionRate,
          commissionKES: group.commissionKES,
          sellerEarningKES: group.sellerEarningKES,
          deliveryFeeKES: group.deliveryFeeKES,
          deliveryId: subRef.id,
          fulfilmentMethod: resolvedFulfilmentMethod,
          trackingCode,
          ...(combinedStaffUids.length > 0 ? { staffUids: combinedStaffUids } : {}),
          status: 'Pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        createdSubs.push({
          suborderId: subRef.id,
          trackingNumber: trackingCode,
          assignedCompanyId: subLogisticsId,
          assignedCompanyName: subLogisticsName,
          group,
          originCounty: 'Nairobi',
          originTown: matchedStore?.location || 'Nairobi CBD',
          originAddress: matchedStore?.location || `${group.sellerName} Storefront`,
        });

        tx.set(commRef, {
          orderId: orderRef.id,
          suborderId: subRef.id,
          sellerId: group.sellerId,
          ratePercent: group.commissionRate,
          grossSalesKES: group.subtotalKES,
          netSalesKES: group.netSalesKES,
          commissionAmountKES: group.commissionKES,
          sellerEarningKES: group.sellerEarningKES,
          settlementDay: settings.settlementDay || 'Monday',
          ...(Array.isArray(matchedStore?.staffUids) &&
          matchedStore.staffUids.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).length > 0
            ? {
                staffUids: matchedStore.staffUids
                  .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
                  .slice(0, 25),
              }
            : {}),
          status: 'held',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(payRef, {
        orderId: orderRef.id,
        userId: user.uid,
        method: params.paymentMethod,
        amountKES: breakdown.totalKES,
        reference:
          params.paymentMethod === 'mpesa_paybill'
            ? (params.paybillRef || '').trim().toUpperCase().slice(0, 120)
            : orderNumber,
        phoneMasked: maskPhone(params.customerPhone),
        gatewayVerified: false,
        status: initialPaymentStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(collection(db, 'transactions')), {
        orderId: orderRef.id,
        paymentId: payRef.id,
        userId: user.uid,
        type: 'payment',
        grossAmountKES: breakdown.subtotalKES,
        discountKES: breakdown.discountKES,
        deliveryFeeKES: breakdown.deliveryFeeKES,
        netAmountKES: breakdown.totalKES,
        currency: 'KES',
        status: 'pending',
        reference: orderNumber,
        createdAt: serverTimestamp(),
      });

      // Commit core order records atomically in runTransaction; shipments run in dedicated per-seller batches below
      const atomicShipments = canCommitShipmentsAtomically
        ? writeShipmentsIntoTransaction(tx, buildShipmentInputs(createdSubs))
        : null;

      return { breakdown, createdSubs, atomicShipments };
    });
  } catch (txErr) {
    const code = (txErr as { code?: string })?.code;
    const rawMsg = txErr instanceof Error ? txErr.message : String(txErr);
    if (code === 'permission-denied' || /insufficient permissions/i.test(rawMsg)) {
      console.error('placeMultivendorOrderTransaction permission-denied:', {
        phase: 'core_order_transaction',
        code,
        rawMsg,
        orderNumber,
        orderId: orderRef.id,
        uid: user.uid,
        emailVerified: currentUser.emailVerified,
        deliveryCountyLength: params.deliveryCounty.trim().length,
        deliveryTownLength: (params.deliveryTown || '').trim().length,
        deliveryAddressLength: params.deliveryAddressText.trim().length,
        phoneLength: params.customerPhone.trim().length,
        sellerCount: uniqueSellerIds.length,
        liveItemCount: items.filter((i) => liveProductIds.has(i.product.id)).length,
        hasPickupStation: Boolean(stationId),
        stationIdValid: !stationId || /^[a-zA-Z0-9_-]{1,128}$/.test(stationId),
        hasLogisticsCompany: Boolean(resolvedLogisticsId),
        paymentMethod: params.paymentMethod,
        deliveryMethodCode: resolvedMethodCode,
      });
      throw new Error(
        'We could not complete your order right now. Please sign in again and retry.'
      );
    }
    throw txErr;
  }

  // Dedicated per-seller shipment batches keep every multi-seller checkout within Firestore's rule limits
  let createdShipments = computed.atomicShipments ?? [];
  if (!computed.atomicShipments) {
    try {
      createdShipments = await createShipmentsForOrder(buildShipmentInputs(computed.createdSubs));
    } catch (shipErr) {
      const code = (shipErr as { code?: string })?.code;
      const rawMsg = shipErr instanceof Error ? shipErr.message : String(shipErr);
      console.error('placeMultivendorOrderTransaction shipment batch failed:', {
        phase: 'shipments_batch',
        code,
        rawMsg,
        orderNumber,
        orderId: orderRef.id,
        uid: user.uid,
        sellerCount: uniqueSellerIds.length,
        deliveryMethodCode: resolvedMethodCode,
      });
      // Core order, suborders, commissions, and payment records are already committed;
      // avoid throwing here so the buyer is never prompted to create a duplicate order.
    }
  }

  const postTasks: Promise<unknown>[] = [
    addDoc(collection(db, 'users', user.uid, 'notifications'), {
      userId: user.uid,
      title: `Order ${orderNumber} Placed (Awaiting Payment Verification)`,
      body: `Total ${formatKES(computed.breakdown.totalKES)} across ${computed.breakdown.sellerGroups.length} seller(s). Shipments unlock once prepaid payment verifies.`,
      type: 'order',
      channel: 'in_app',
      link: '/account?tab=orders',
      read: false,
      createdAt: serverTimestamp(),
    }),
  ];

  if (params.saveNewAddress) {
    postTasks.push(
      addDoc(collection(db, 'users', user.uid, 'addresses'), {
        userId: user.uid,
        label: (params.saveNewAddress.label || `${params.saveNewAddress.town} Address`).trim().slice(0, 60),
        recipientName: params.customerName.trim(),
        phone: params.customerPhone.trim(),
        county: params.deliveryCounty,
        town: params.saveNewAddress.town.trim(),
        street: params.saveNewAddress.street.trim(),
        isDefault: params.saveNewAddress.isDefault,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  await Promise.allSettled(postTasks);

  return {
    orderId: orderRef.id,
    orderNumber,
    paymentId: payRef.id,
    totalKES: computed.breakdown.totalKES,
    initialPaymentStatus,
    sellerGroupCount: computed.breakdown.sellerGroups.length,
    shipmentIds: createdShipments.map((s) => s.shipmentId),
  };
}

/**
 * Payment-Before-Fulfilment Gate Release:
 * Marks parent order & payment record paid, then unlocks all child seller shipments
 * from awaiting_payment -> pending_seller_prep.
 */
export async function confirmOrderPaymentAndReleaseShipments(params: {
  order: Order;
  verifiedByUid: string;
  verifiedByEmail: string;
  paymentReference?: string;
}): Promise<number> {
  const { order } = params;
  const batch = writeBatch(db);

  batch.update(doc(db, 'orders', order.id), {
    paymentStatus: 'paid',
    status: order.status === 'pending' ? 'confirmed' : order.status,
    ...(params.paymentReference ? { paymentRef: params.paymentReference.trim().toUpperCase() } : {}),
    updatedAt: serverTimestamp(),
  });

  if (order.paymentId) {
    batch.update(doc(db, 'payments', order.paymentId), {
      gatewayVerified: true,
      status: 'paid',
      ...(params.paymentReference ? { reference: params.paymentReference.trim().toUpperCase() } : {}),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();

  const releasedCount = await releaseOrderShipmentsOnPaymentVerified({
    orderId: order.id,
    orderNumber: order.orderNumber,
    actorUid: params.verifiedByUid,
    actorName: params.verifiedByEmail,
    actorRole: 'admin',
  });

  return releasedCount;
}

export async function updateSuborderAndDeliveryStatus(params: {
  suborder: Suborder;
  nextStatus: SuborderStatus;
  actorRole: 'seller' | 'courier' | 'logistics' | 'customer' | 'admin';
  actorUid?: string;
  actorName?: string;
  courierId?: string;
  courierName?: string;
  driverUid?: string;
  driverName?: string;
  driverContact?: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  logisticsCompanyId?: string;
  logisticsCompanyName?: string;
  fulfilmentMethod?: FulfilmentMethod;
  deliveryMethod?: 'standard' | 'express' | 'pickup';
  trackingCode?: string;
}): Promise<void> {
  const { suborder, nextStatus, actorRole } = params;
  const commRef = doc(db, 'commissions', suborder.id);
  const shipment = await getShipmentById(suborder.id).catch(() => null);

  if (
    shipment &&
    !shipment.paymentVerified &&
    nextStatus !== 'Cancelled' &&
    actorRole !== 'admin'
  ) {
    throw new Error(
      'Payment Pending: Order payment must be verified before updating fulfilment.'
    );
  }

  const commSnap = await getDoc(commRef).catch(() => null);
  const batch = writeBatch(db);
  const canSetRoutingMeta = actorRole === 'seller' || actorRole === 'admin';

  const subUpdate: Record<string, unknown> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };
  if (actorRole === 'customer') {
    subUpdate.buyerConfirmedPickup = true;
    subUpdate.buyerConfirmedPickupAt = serverTimestamp();
  }
  if (canSetRoutingMeta && params.deliveryMethod) subUpdate.deliveryMethod = params.deliveryMethod;
  if (canSetRoutingMeta && params.fulfilmentMethod) subUpdate.fulfilmentMethod = params.fulfilmentMethod;
  if (params.trackingCode) subUpdate.trackingCode = params.trackingCode;
  if (params.courierId && params.courierName) {
    subUpdate.courierId = params.courierId;
    subUpdate.courierName = params.courierName;
  }
  if (params.driverUid) subUpdate.driverUid = params.driverUid;
  if (params.driverName) subUpdate.driverName = params.driverName;
  if (params.driverContact) subUpdate.driverContact = params.driverContact;
  if (params.vehicleType) subUpdate.vehicleType = params.vehicleType;
  if (params.vehiclePlate) subUpdate.vehiclePlate = params.vehiclePlate.trim().toUpperCase();
  if (canSetRoutingMeta && params.logisticsCompanyId && params.logisticsCompanyName) {
    subUpdate.logisticsCompanyId = params.logisticsCompanyId;
    subUpdate.logisticsCompanyName = params.logisticsCompanyName;
  }
  batch.update(doc(db, 'suborders', suborder.id), subUpdate);

  const shouldReleaseCommission = nextStatus === 'Delivered' || nextStatus === 'Picked by Buyer';
  if (shouldReleaseCommission && commSnap?.exists() && commSnap.data()?.status === 'held') {
    batch.update(commRef, {
      status: 'eligible',
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();

  if (shipment) {
    const lifecycleMap: Partial<Record<SuborderStatus, ShipmentLifecycleStatus>> = {
      Confirmed: 'pending_seller_prep',
      Processing: 'pending_seller_prep',
      'Ready for Pickup': 'ready_for_dispatch',
      'Assigned to Courier': 'assigned',
      'Picked Up': 'picked_up',
      'In Transit': 'in_transit',
      'Out for Delivery': 'out_for_delivery',
      'Arrived at Pickup Station': 'at_pickup_station',
      Delivered: 'delivered',
      'Picked by Buyer': 'collected',
      Returned: 'returned',
      Cancelled: 'cancelled',
    };
    const nextLife = lifecycleMap[nextStatus];
    if (nextLife) {
      if (actorRole === 'customer') {
        const customerLife = nextLife === 'collected' ? 'collected' : 'delivered';
        if (shipment.paymentVerified && shipment.releasedForFulfilment) {
          await updateDoc(doc(db, 'shipments', shipment.id), {
            status: customerLife,
            buyerConfirmedAt: Date.now(),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          if (params.actorUid) {
            await addDoc(collection(db, 'tracking_events'), {
              shipmentId: shipment.id,
              trackingNumber: shipment.trackingNumber,
              customerId: shipment.customerId,
              sellerId: shipment.sellerId,
              companyId: shipment.assignedCompanyId,
              eventType: customerLife === 'collected' ? 'buyer_collected' : 'delivered',
              description:
                customerLife === 'collected'
                  ? 'Buyer confirmed parcel pickup / delivery completed.'
                  : 'Buyer confirmed parcel delivered.',
              locationLabel: `${shipment.destinationTown}, ${shipment.destinationCounty}`,
              county: shipment.destinationCounty,
              actorUid: params.actorUid,
              actorName: params.actorName || suborder.customerName,
              actorRole: 'customer',
              createdAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      } else {
        await updateShipmentLifecycleStatus({
          shipment,
          nextStatus: nextLife,
          actorUid: params.actorUid || suborder.sellerId,
          actorName: params.actorName || suborder.sellerName,
          actorRole,
          isAdmin: actorRole === 'admin',
        }).catch(() => {});
      }
    }
  }

  addDoc(collection(db, 'users', suborder.customerId, 'notifications'), {
    userId: suborder.customerId,
    title: `Order ${suborder.orderNumber}: ${nextStatus}`,
    body: `Shipment from ${suborder.sellerName} is now ${nextStatus}. Tracking: ${params.trackingCode || suborder.trackingCode || ''}`,
    type: 'delivery',
    channel: 'in_app',
    link: `/shipments/${suborder.id}`,
    read: false,
    createdAt: serverTimestamp(),
  }).catch(() => {});
}

export async function assignDeliveryPersonToSuborder(params: {
  suborder: Suborder;
  actorRole: 'seller' | 'logistics' | 'admin';
  fulfilmentMethod?: FulfilmentMethod;
  courierId?: string;
  courierName?: string;
  driverUid?: string;
  driverName: string;
  driverContact?: string;
  vehicleType: VehicleKind;
  vehiclePlate?: string;
  logisticsCompanyId?: string;
  logisticsCompanyName?: string;
  trackingCode?: string;
}): Promise<void> {
  const { suborder, actorRole } = params;
  const shipment = await getShipmentById(suborder.id).catch(() => null);
  if (shipment && (!shipment.paymentVerified || !shipment.releasedForFulfilment)) {
    throw new Error('Payment Pending: Payment must be verified before assigning a courier.');
  }
  const cleanDriverName = params.driverName.trim().slice(0, 120);
  if (cleanDriverName.length < 2) {
    throw new Error('Enter the delivery person full name.');
  }

  await updateSuborderAndDeliveryStatus({
    suborder,
    nextStatus: ['Pending', 'Confirmed', 'Processing', 'Ready for Pickup'].includes(suborder.status)
      ? 'Assigned to Courier'
      : suborder.status,
    actorRole,
    courierId: params.courierId,
    courierName: params.courierName || cleanDriverName,
    driverUid: params.driverUid || params.courierId,
    driverName: cleanDriverName,
    driverContact: params.driverContact,
    vehicleType: params.vehicleType,
    vehiclePlate: params.vehiclePlate,
    logisticsCompanyId: params.logisticsCompanyId,
    logisticsCompanyName: params.logisticsCompanyName,
    fulfilmentMethod: params.fulfilmentMethod,
    trackingCode: params.trackingCode,
  });
}

export async function confirmDriverOrderReceipt(params: {
  suborder: Suborder;
  driverUid: string;
  driverName: string;
  driverContact?: string;
  vehicleType: VehicleKind;
  vehiclePlate?: string;
  courierId?: string;
  courierName?: string;
}): Promise<void> {
  const { suborder } = params;
  await updateDoc(doc(db, 'suborders', suborder.id), {
    courierId: params.courierId || params.driverUid,
    courierName: params.courierName || params.driverName.trim().slice(0, 120),
    driverUid: params.driverUid,
    driverName: params.driverName.trim().slice(0, 120),
    ...(params.driverContact ? { driverContact: params.driverContact.trim().slice(0, 40) } : {}),
    vehicleType: params.vehicleType,
    ...(params.vehiclePlate ? { vehiclePlate: params.vehiclePlate.trim().toUpperCase().slice(0, 40) } : {}),
    driverConfirmedReceipt: true,
    driverConfirmedReceiptAt: serverTimestamp(),
    status: 'Picked Up',
    updatedAt: serverTimestamp(),
  });

  const shipment = await getShipmentById(suborder.id).catch(() => null);
  if (shipment && shipment.paymentVerified) {
    await recordShipmentCustodyTransfer({
      shipment,
      handoverType: 'seller_to_courier',
      scanMethod: 'manual',
      nextStatus: 'picked_up',
      newCustodyType: 'courier',
      toUid: params.driverUid,
      toName: params.driverName,
      locationLabel: shipment.originAddress,
      county: shipment.originCounty,
      actorUid: params.driverUid,
      actorName: params.driverName,
      actorRole: 'courier',
    }).catch(() => {});
  }
}

export async function confirmStationDeliveryArrival(params: {
  suborder: Suborder;
  actorUid: string;
  actorName: string;
  driverName: string;
  driverContact?: string;
  vehicleType: VehicleKind;
  vehiclePlate?: string;
}): Promise<void> {
  const { suborder } = params;
  await updateDoc(doc(db, 'suborders', suborder.id), {
    status: 'Arrived at Pickup Station',
    driverName: params.driverName.trim().slice(0, 120),
    ...(params.driverContact ? { driverContact: params.driverContact.trim().slice(0, 40) } : {}),
    vehicleType: params.vehicleType,
    ...(params.vehiclePlate ? { vehiclePlate: params.vehiclePlate.trim().toUpperCase().slice(0, 40) } : {}),
    stationArrivalConfirmed: true,
    stationArrivalConfirmedAt: serverTimestamp(),
    stationArrivalConfirmedByUid: params.actorUid,
    stationArrivalConfirmedByName: params.actorName.trim().slice(0, 120),
    updatedAt: serverTimestamp(),
  });

  const shipment = await getShipmentById(suborder.id).catch(() => null);
  if (shipment && shipment.paymentVerified) {
    await recordShipmentCustodyTransfer({
      shipment,
      handoverType: 'courier_to_station',
      scanMethod: 'qr',
      nextStatus: 'ready_for_collection',
      newCustodyType: 'station',
      toUid: params.actorUid,
      toName: params.actorName,
      locationLabel: shipment.pickupStationName || shipment.destinationTown,
      county: shipment.destinationCounty,
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: 'station_staff',
      stationCountDelta: 1,
    }).catch(() => {});
  }
}

export async function confirmBuyerPickupWithManager(params: {
  suborder: Suborder;
  actorRole: 'logistics' | 'customer' | 'admin';
  actorName: string;
  actorUid?: string;
}): Promise<{ finalizedPickedByBuyer: boolean; nextStatus: SuborderStatus }> {
  const { suborder, actorRole } = params;
  const cleanActorName = params.actorName.trim().slice(0, 120);
  const commRef = doc(db, 'commissions', suborder.id);
  const commSnap = await getDoc(commRef).catch(() => null);

  const batch = writeBatch(db);
  let nextStatus: SuborderStatus = suborder.status;
  let finalizedPickedByBuyer = suborder.status === 'Picked by Buyer';

  if (actorRole === 'customer') {
    const managerDone = Boolean(suborder.stationManagerConfirmedPickup);
    nextStatus = managerDone ? 'Picked by Buyer' : 'Delivered';
    finalizedPickedByBuyer = nextStatus === 'Picked by Buyer';
    batch.update(doc(db, 'suborders', suborder.id), {
      status: nextStatus,
      buyerConfirmedPickup: true,
      buyerConfirmedPickupAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    const buyerDone = Boolean(suborder.buyerConfirmedPickup);
    nextStatus = buyerDone || suborder.status === 'Picked by Buyer' ? 'Picked by Buyer' : 'Delivered';
    finalizedPickedByBuyer = nextStatus === 'Picked by Buyer';
    batch.update(doc(db, 'suborders', suborder.id), {
      status: nextStatus,
      stationManagerConfirmedPickup: true,
      stationManagerConfirmedPickupAt: serverTimestamp(),
      stationManagerConfirmedByName: cleanActorName,
      updatedAt: serverTimestamp(),
    });
  }

  if ((nextStatus === 'Delivered' || nextStatus === 'Picked by Buyer') && commSnap?.exists() && commSnap.data()?.status === 'held') {
    batch.update(commRef, { status: 'eligible', updatedAt: serverTimestamp() });
  }
  await batch.commit();

  if (actorRole === 'customer') {
    const shipment = await getShipmentById(suborder.id).catch(() => null);
    if (shipment && shipment.paymentVerified && shipment.releasedForFulfilment) {
      await updateDoc(doc(db, 'shipments', shipment.id), {
        status: finalizedPickedByBuyer ? 'collected' : 'delivered',
        buyerConfirmedAt: Date.now(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  }

  return { finalizedPickedByBuyer, nextStatus };
}

export async function saveBuyerProductPickupCodes(params: {
  userId: string;
  suborder: Suborder;
  nationalIdRaw: string;
  productCodes: Record<string, string>;
}): Promise<BuyerPickupProof> {
  const cleanId = params.nationalIdRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleanId.length < 5) {
    throw new Error('Enter a valid National ID or Passport number (at least 5 characters).');
  }

  const nationalIdHash = await computeNationalIdHash(cleanId);
  const nationalIdLast4 = cleanId.slice(-4);
  const generatedAt = new Date().toISOString();

  const itemCodes: Record<string, BuyerProductPickupItemCode> = {};
  const plainItems: Record<string, { code: string; productName: string; generatedAt: string }> = {};

  for (const item of params.suborder.items) {
    const existing = params.suborder.buyerPickupProof?.itemCodes?.[item.productId];
    if (existing?.pickedByBuyer) {
      itemCodes[item.productId] = existing;
      plainItems[item.productId] = {
        code: params.productCodes[item.productId] || existing.codeMasked,
        productName: item.name,
        generatedAt: existing.generatedAt || generatedAt,
      };
      continue;
    }

    const rawCode = (params.productCodes[item.productId] || '').trim().toUpperCase();
    if (rawCode.length < 4) {
      throw new Error(`Pickup code missing for "${item.name}".`);
    }

    itemCodes[item.productId] = {
      codeHash: await computePickupCodeHash(params.suborder.id, item.productId, rawCode),
      codeMasked: maskPickupCode(rawCode),
      generatedAt,
      pickedByBuyer: false,
    };

    plainItems[item.productId] = {
      code: rawCode,
      productName: item.name,
      generatedAt,
    };
  }

  const proof: BuyerPickupProof = {
    nationalIdLast4,
    nationalIdHash,
    itemCodes,
  };

  await setDoc(doc(db, 'users', params.userId, 'pickupCodes', params.suborder.id), {
    suborderId: params.suborder.id,
    orderNumber: params.suborder.orderNumber,
    nationalIdLast4,
    codes: plainItems,
    updatedAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'suborders', params.suborder.id), {
    buyerPickupProof: proof,
    updatedAt: serverTimestamp(),
  });

  return proof;
}

export async function verifyBuyerProductPickup(params: {
  suborder: Suborder;
  productId: string;
  enteredCode: string;
  enteredNationalId: string;
  actorUid: string;
  actorRole: string;
}): Promise<{ allProductsPicked: boolean }> {
  const proof = params.suborder.buyerPickupProof;
  if (!proof || !proof.nationalIdHash || !proof.itemCodes) {
    throw new Error('Buyer has not generated pickup security codes for this order yet.');
  }
  const targetEntry = proof.itemCodes[params.productId];
  if (!targetEntry) {
    throw new Error('No pickup code found for the selected product.');
  }
  if (targetEntry.pickedByBuyer) {
    throw new Error('This product has already been marked as Picked by Buyer.');
  }

  const enteredIdHash = await computeNationalIdHash(params.enteredNationalId);
  if (enteredIdHash !== proof.nationalIdHash) {
    throw new Error('National ID does not match the buyer registered ownership proof.');
  }

  const enteredCodeHash = await computePickupCodeHash(
    params.suborder.id,
    params.productId,
    params.enteredCode
  );
  if (enteredCodeHash !== targetEntry.codeHash) {
    throw new Error('Invalid pickup code for this product.');
  }

  const pickedAt = new Date().toISOString();
  const nextItemCodes: Record<string, BuyerProductPickupItemCode> = {
    ...proof.itemCodes,
    [params.productId]: {
      ...targetEntry,
      pickedByBuyer: true,
      pickedAt,
      verifiedBy: params.actorUid,
      verifierRole: params.actorRole,
    },
  };

  const nextItems = params.suborder.items.map((item) =>
    item.productId === params.productId ? { ...item, itemStatus: 'Picked by Buyer' as SuborderStatus } : item
  );

  const allProductsPicked = params.suborder.items.every(
    (item) => nextItemCodes[item.productId]?.pickedByBuyer === true
  );

  await updateDoc(doc(db, 'suborders', params.suborder.id), {
    buyerPickupProof: {
      ...proof,
      itemCodes: nextItemCodes,
    },
    items: nextItems,
    updatedAt: serverTimestamp(),
  });

  if (allProductsPicked) {
    await updateSuborderAndDeliveryStatus({
      suborder: {
        ...params.suborder,
        items: nextItems,
        buyerPickupProof: { ...proof, itemCodes: nextItemCodes },
      },
      nextStatus: 'Picked by Buyer',
      actorRole: params.actorRole === 'customer' ? 'customer' : 'logistics',
      actorUid: params.actorUid,
    });
  }

  return { allProductsPicked };
}

export async function registerContactHashes(params: {
  userId: string;
  email?: string;
  phone?: string;
}): Promise<void> {
  const hashes = await computeContactHashEntries({ email: params.email, phone: params.phone });
  const ops: Promise<unknown>[] = [];

  if (hashes.emailExactHash) {
    ops.push(
      setDoc(doc(db, 'contactHashes', hashes.emailExactHash), {
        kind: 'email_exact',
        ownerUid: params.userId,
        updatedAt: serverTimestamp(),
      })
    );
  }
  if (hashes.emailSimilarHash) {
    ops.push(
      setDoc(doc(db, 'contactHashes', hashes.emailSimilarHash), {
        kind: 'email_similar',
        ownerUid: params.userId,
        updatedAt: serverTimestamp(),
      })
    );
  }
  if (hashes.phoneExactHash) {
    ops.push(
      setDoc(doc(db, 'contactHashes', hashes.phoneExactHash), {
        kind: 'phone_exact',
        ownerUid: params.userId,
        updatedAt: serverTimestamp(),
      })
    );
  }
  if (hashes.phoneSimilarHash) {
    ops.push(
      setDoc(doc(db, 'contactHashes', hashes.phoneSimilarHash), {
        kind: 'phone_similar',
        ownerUid: params.userId,
        updatedAt: serverTimestamp(),
      })
    );
  }

  await Promise.allSettled(ops);
}

export async function checkSimilarOrRegisteredContacts(params: {
  user?: User | null;
  email?: string;
  phone?: string;
}): Promise<{
  emailMatch: 'none' | 'exact' | 'similar';
  phoneMatch: 'none' | 'exact' | 'similar';
  warnings: string[];
}> {
  const warnings: string[] = [];
  let emailMatch: 'none' | 'exact' | 'similar' = 'none';
  let phoneMatch: 'none' | 'exact' | 'similar' = 'none';

  const hashes = await computeContactHashEntries({ email: params.email, phone: params.phone });

  if (params.user) {
    const checkHash = async (hashId?: string) => {
      if (!hashId) return null;
      try {
        const snap = await getDoc(doc(db, 'contactHashes', hashId));
        if (!snap.exists()) return null;
        return String(snap.data()?.ownerUid || '');
      } catch {
        return null;
      }
    };

    const [emExactUid, emSimUid, phExactUid, phSimUid] = await Promise.all([
      checkHash(hashes.emailExactHash),
      checkHash(hashes.emailSimilarHash),
      checkHash(hashes.phoneExactHash),
      checkHash(hashes.phoneSimilarHash),
    ]);

    if (emExactUid && emExactUid !== params.user.uid) {
      emailMatch = 'exact';
      warnings.push('This email address is already registered to another Bonlee account.');
    } else if (emSimUid && emSimUid !== params.user.uid) {
      emailMatch = 'similar';
      warnings.push('A closely matching email address (for example, dot/alias variant) is already registered.');
    }

    if (phExactUid && phExactUid !== params.user.uid) {
      phoneMatch = 'exact';
      warnings.push('This phone number is already registered on Bonlee.');
    } else if (phSimUid && phSimUid !== params.user.uid) {
      phoneMatch = 'similar';
      warnings.push('A similar phone number format (+254 / 07...) is already linked to another account.');
    }
  }

  try {
    const token = params.user ? await params.user.getIdToken() : undefined;
    const res = await fetch('/api/auth/check-contact', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ email: params.email, phone: params.phone }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        emailRegistered?: boolean;
        emailSimilar?: boolean;
        phoneRegistered?: boolean;
        phoneSimilar?: boolean;
      };
      if (json.emailRegistered && emailMatch === 'none') {
        emailMatch = 'exact';
        warnings.push('This email address is already registered on Bonlee.');
      } else if (json.emailSimilar && emailMatch === 'none') {
        emailMatch = 'similar';
        warnings.push('A similar email address is already registered on Bonlee.');
      }
      if (json.phoneRegistered && phoneMatch === 'none') {
        phoneMatch = 'exact';
        warnings.push('This phone number is already registered on Bonlee.');
      } else if (json.phoneSimilar && phoneMatch === 'none') {
        phoneMatch = 'similar';
        warnings.push('A similar phone number is already registered on Bonlee.');
      }
    }
  } catch {
    // Graceful non-blocking fallback if server offline
  }

  return {
    emailMatch,
    phoneMatch,
    warnings: [...new Set(warnings)],
  };
}

export async function cancelOrReturnSuborderTransaction(params: {
  suborder: Suborder;
  targetStatus: 'Cancelled' | 'Returned';
  actorId: string;
  liveProductIds: Set<string>;
  restoreStock: boolean;
  refundAmountKES?: number;
}): Promise<void> {
  const { suborder, targetStatus, actorId, liveProductIds, restoreStock, refundAmountKES } = params;
  const commRef = doc(db, 'commissions', suborder.id);
  const shipRef = doc(db, 'shipments', suborder.id);

  await runTransaction(db, async (tx) => {
    const [commSnap, shipSnap] = await Promise.all([tx.get(commRef), tx.get(shipRef)]);

    const originalNetSalesKES = Math.max(0, suborder.subtotalKES - (suborder.discountKES ?? 0));
    const currentCommissionKES = commSnap.exists()
      ? Number(commSnap.data().commissionAmountKES ?? suborder.commissionKES)
      : suborder.commissionKES;
    const adj = computeProportionalRefundAdjustment({
      originalNetSalesKES,
      alreadyRefundedKES: suborder.refundedAmountKES ?? 0,
      requestedRefundKES: refundAmountKES,
      commissionRate: suborder.commissionRate,
      currentCommissionKES,
    });

    const productReads = new Map<string, number>();
    if (adj.isFullRefund && restoreStock) {
      for (const item of suborder.items) {
        if (liveProductIds.has(item.productId)) {
          const pSnap = await tx.get(doc(db, 'products', item.productId));
          if (pSnap.exists()) {
            productReads.set(item.productId, Number(pSnap.data().stock || 0));
          }
        }
      }
    }

    if (adj.isFullRefund) {
      tx.update(doc(db, 'suborders', suborder.id), {
        status: targetStatus,
        refundStatus: 'full',
        refundedAmountKES: adj.totalRefundedKES,
        commissionKES: 0,
        sellerEarningKES: 0,
        updatedAt: serverTimestamp(),
      });

      if (shipSnap.exists()) {
        tx.update(shipRef, {
          status: targetStatus === 'Returned' ? 'returned' : 'cancelled',
          updatedAt: serverTimestamp(),
        });
      }

      if (commSnap.exists()) {
        tx.update(commRef, {
          status: 'refunded',
          netSalesKES: 0,
          commissionAmountKES: 0,
          sellerEarningKES: 0,
          refundedAmountKES: adj.totalRefundedKES,
          updatedAt: serverTimestamp(),
        });
      }

      if (restoreStock) {
        for (const item of suborder.items) {
          const prevStock = productReads.get(item.productId);
          if (typeof prevStock === 'number') {
            const nextStock = prevStock + item.quantity;
            tx.update(doc(db, 'products', item.productId), {
              stock: nextStock,
              updatedAt: serverTimestamp(),
            });
            tx.set(doc(collection(db, 'inventory')), {
              productId: item.productId,
              productName: item.name.slice(0, 180),
              sellerId: suborder.sellerId,
              changeQty: item.quantity,
              previousStock: prevStock,
              newStock: nextStock,
              reason: targetStatus === 'Returned' ? 'return_restore' : 'cancel_restore',
              referenceId: suborder.id,
              actorId,
              createdAt: serverTimestamp(),
            });
          }
        }
      }
    } else {
      tx.update(doc(db, 'suborders', suborder.id), {
        refundStatus: 'partial',
        refundedAmountKES: adj.totalRefundedKES,
        commissionKES: adj.adjustedCommissionKES,
        sellerEarningKES: adj.adjustedSellerEarningKES,
        updatedAt: serverTimestamp(),
      });

      if (commSnap.exists()) {
        tx.update(commRef, {
          netSalesKES: adj.remainingNetSalesKES,
          commissionAmountKES: adj.adjustedCommissionKES,
          sellerEarningKES: adj.adjustedSellerEarningKES,
          refundedAmountKES: adj.totalRefundedKES,
          updatedAt: serverTimestamp(),
        });
      }
    }

    tx.set(doc(collection(db, 'transactions')), {
      orderId: suborder.orderId,
      suborderId: suborder.id,
      sellerId: suborder.sellerId,
      userId: suborder.customerId,
      type: 'refund',
      grossAmountKES: adj.appliedRefundKES,
      commissionKES: adj.commissionReductionKES,
      refundKES: adj.appliedRefundKES,
      netAmountKES: -adj.appliedRefundKES,
      currency: 'KES',
      status: 'refunded',
      reference: suborder.orderNumber,
      createdAt: serverTimestamp(),
    });
  });
}
