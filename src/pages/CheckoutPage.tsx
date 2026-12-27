import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Edit2,
  Lock,
  ShieldCheck,
  Smartphone,
  Store,
  Tag,
  Truck,
} from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import {
  computeMultivendorBreakdown,
  formatKenyanPhoneDisplay,
  isValidKenyanPhone,
  mapCodeToLegacyDeliveryMethod,
} from '../lib/checkoutMath';
import { scoreAndSelectLogisticsCompany } from '../lib/logisticsEngine';
import { DEMO_COUPONS } from '../data/seedCatalog';
import { KENYA_COUNTIES } from '../data/kenyaLocations';
import { Address, Coupon, PaymentMethod, Product } from '../types/marketplace';
import type { DeliveryMethodCode } from '../types/logistics';
import { SeoHead } from '../components/common/SeoHead';
import { DeliverToSelection, DeliverToSelector } from '../components/delivery/DeliverToSelector';
import {
  formatOrderDestinationSummary,
  loadDeliveryPreference,
} from '../utils/deliveryPreference';
import { formatKES, getOrderModeSummary } from '../utils/format';
import { maskEmail } from '../utils/privacy';
import {
  checkSimilarOrRegisteredContacts,
  placeMultivendorOrderTransaction,
  registerContactHashes,
  validateCheckoutOnServer,
} from '../services/orderService';

interface GatewayConfig {
  mpesaStkConfigured: boolean;
  mpesaEnv: string;
  mpesaPaybillShortcode: string;
  cardConfigured: boolean;
  smsConfigured: boolean;
}

const STEPS = [
  { id: 1, title: 'Delivery', subtitle: 'Address & option' },
  { id: 2, title: 'Payment', subtitle: 'M-Pesa or Card' },
  { id: 3, title: 'Review', subtitle: 'Confirm & pay' },
];

function isCheckoutCouponExpired(coupon: Coupon): boolean {
  if (!coupon.expiresAt) return false;
  const raw = coupon.expiresAt as unknown;
  let ms = 0;
  if (typeof raw === 'string' || typeof raw === 'number') {
    ms = new Date(raw).getTime();
  } else if (raw && typeof (raw as { toDate?: () => Date }).toDate === 'function') {
    ms = (raw as { toDate: () => Date }).toDate().getTime();
  } else if (raw && typeof (raw as { seconds?: number }).seconds === 'number') {
    ms = (raw as { seconds: number }).seconds * 1000;
  }
  return Number.isFinite(ms) && ms > 0 && ms < Date.now();
}

export function CheckoutPage() {
  const {
    user,
    userProfile,
    cart,
    products,
    categories,
    stores,
    logisticsCompanies,
    logisticsBranches,
    pickupStations,
    deliveryZones,
    deliveryRates,
    settings,
    liveProductIds,
    usingDemoFallback,
    clearCart,
    showToast,
  } = useMarketplace();
  const { confirmAction } = useConfirmAction();
  const placingRef = useRef(false);

  const [step, setStep] = useState(1);
  const [customerName, setCustomerName] = useState(userProfile?.displayName || user?.displayName || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [customerPhone, setCustomerPhone] = useState('');
  const [editingContactField, setEditingContactField] = useState<'name' | 'email' | 'phone' | null>(null);
  const [contactWarnings, setContactWarnings] = useState<string[]>([]);
  const [confirmedContact, setConfirmedContact] = useState(false);

  const initialPref = useMemo(() => loadDeliveryPreference(user?.uid || ''), []);

  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>(initialPref.addressId || 'new');
  const [county, setCounty] = useState(initialPref.explicit ? initialPref.county || '' : '');
  const [town, setTown] = useState(initialPref.explicit ? initialPref.town || '' : '');
  const [street, setStreet] = useState('');
  const [agreedBonleePolicies, setAgreedBonleePolicies] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  const [deliveryMethodCode, setDeliveryMethodCode] = useState<
    'home_delivery' | 'office_delivery' | 'pickup_station'
  >(initialPref.method || 'home_delivery');
  const [deliverToValid, setDeliverToValid] = useState<boolean>(false);
  const [officeDeliveryNote, setOfficeDeliveryNote] = useState('');
  const [selectedStationId, setSelectedStationId] = useState<string>(
    initialPref.method === 'pickup_station' ? initialPref.stationId || '' : ''
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    userProfile?.preferredPayment && userProfile.preferredPayment !== 'cod'
      ? userProfile.preferredPayment
      : 'mpesa_stk'
  );
  const [mpesaPhone, setMpesaPhone] = useState('');
  const [editingMpesaPhone, setEditingMpesaPhone] = useState(false);
  const [paybillRef, setPaybillRef] = useState('');
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig | null>(null);

  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(() => {
    try {
      const raw = sessionStorage.getItem('adbay_active_coupon');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Coupon;
      if (!parsed || !parsed.active || isCheckoutCouponExpired(parsed)) {
        sessionStorage.removeItem('adbay_active_coupon');
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [placing, setPlacing] = useState(false);
  const [checkingStk, setCheckingStk] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<{
    orderId: string;
    orderNumber: string;
    totalKES: number;
    paymentStatus: string;
    sellerCount: number;
    deliveryMethod: 'standard' | 'express' | 'pickup';
    deliveryMethodCode?: 'home_delivery' | 'office_delivery' | 'pickup_station';
    pickupPointName?: string;
    pickupPointCode?: string;
    deliveryAddressText?: string;
    deliveryCounty?: string;
    deliveryTown?: string;
    logisticsCompanyName?: string;
    gatewayMessage?: string;
    stkCheckoutId?: string;
    deliveryOptionLabels?: Array<{
      sellerId: string;
      sellerName: string;
      optionLabel: string;
      feeKES: number;
      isToBeConfirmed: boolean;
      etaText: string;
      sellerPhone?: string;
    }>;
  } | null>(null);

  useEffect(() => {
    fetch('/api/payments/config')
      .then((r) => r.json())
      .then((data: GatewayConfig) => setGatewayConfig(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    setCustomerName((prev) => prev || userProfile?.displayName || user.displayName || '');
    setCustomerEmail((prev) => prev || user.email || '');
    if (userProfile?.phone) {
      setCustomerPhone((prev) => prev || userProfile.phone || '');
      setMpesaPhone((prev) => prev || userProfile.phone || '');
    }
    getDocs(collection(db, 'users', user.uid, 'addresses'))
      .then((snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Address, 'id'>) }));
        setSavedAddresses(list);
        const pref = loadDeliveryPreference(user.uid);
        const def =
          list.find((a) => a.id === pref.addressId) ||
          list.find((a) => a.isDefault) ||
          list[0];
        if (def) {
          setSelectedAddressId(def.id);
          if (!pref.method || pref.method !== 'pickup_station') {
            setCounty(def.county);
            setTown(def.town);
            setStreet(def.street);
            setSelectedStationId('');
          }
        }
      })
      .catch(() => {});
  }, [user, userProfile]);

  const speedTier = 'standard' as const;

  const approvedPickupStations = useMemo(
    () => pickupStations.filter((st) => st.active !== false && st.status === 'approved'),
    [pickupStations]
  );

  const selectedPickupStation = useMemo(
    () =>
      deliveryMethodCode === 'pickup_station'
        ? approvedPickupStations.find((st) => st.id === selectedStationId) || null
        : null,
    [deliveryMethodCode, approvedPickupStations, selectedStationId]
  );

  const selectedCompany = useMemo(() => {
    if (deliveryMethodCode === 'pickup_station' && selectedPickupStation?.companyId) {
      return logisticsCompanies.find((c) => c.id === selectedPickupStation.companyId) || null;
    }
    return null;
  }, [deliveryMethodCode, selectedPickupStation, logisticsCompanies]);

  const legacyDeliveryMethod = useMemo(
    () => mapCodeToLegacyDeliveryMethod(deliveryMethodCode, speedTier),
    [deliveryMethodCode]
  );

  const enrichedItems = useMemo(() => {
    return cart
      .map((ci) => {
        const product = products.find((p) => p.id === ci.productId);
        return product ? { cartItem: ci, product } : null;
      })
      .filter((x): x is { cartItem: (typeof cart)[number]; product: Product } => Boolean(x));
  }, [cart, products]);

  const totalCartWeightKg = useMemo(
    () =>
      Math.max(
        0.5,
        enrichedItems.reduce((sum, { cartItem, product }) => {
          return sum + Math.max(0.25, Number(product.weightKg ?? 1)) * cartItem.quantity;
        }, 0)
      ),
    [enrichedItems]
  );

  const hasFragileItems = useMemo(
    () =>
      enrichedItems.some(
        ({ product }) => Array.isArray(product.handlingTags) && product.handlingTags.includes('fragile')
      ),
    [enrichedItems]
  );

  const smartAllocationPreview = useMemo(
    () =>
      scoreAndSelectLogisticsCompany({
        companies: logisticsCompanies,
        rates: deliveryRates,
        zones: deliveryZones,
        stations: approvedPickupStations,
        originCounty: 'Nairobi',
        destinationCounty: selectedPickupStation?.county || county,
        destinationTown: selectedPickupStation?.town || town,
        deliveryMethodCode,
        speedTier,
        weightKg: totalCartWeightKg,
        fragile: hasFragileItems,
        pickupStation: selectedPickupStation,
        orchestrationMode: selectedCompany?.id ? 'manual' : 'auto',
        preferredCompanyId: selectedCompany?.id || selectedPickupStation?.companyId || undefined,
      }),
    [
      logisticsCompanies,
      deliveryRates,
      deliveryZones,
      approvedPickupStations,
      selectedPickupStation,
      county,
      town,
      deliveryMethodCode,
      speedTier,
      totalCartWeightKg,
      hasFragileItems,
      selectedCompany,
    ]
  );

  const productsByIdForMath = useMemo(
    () =>
      new Map(
        enrichedItems.map(({ product }) => [
          product.id,
          {
            id: product.id,
            sellerId: product.sellerId,
            sellerName: product.sellerName,
            name: product.name,
            slug: product.slug,
            sku: product.sku,
            categoryId: product.categoryId,
            priceKES: product.priceKES,
            stock: product.stock,
            salesCount: product.salesCount,
            images: product.images,
            freeDelivery: product.freeDelivery,
            deliveryFeeKES: product.deliveryFeeKES,
            expressDeliveryEnabled: false,
            expressDeliveryFeeKES: undefined,
            weightKg: product.weightKg,
            dimensionsCm: product.dimensionsCm,
            handlingTags: product.handlingTags,
            variations: product.variations,
            live_data: product.live_data,
            status: product.status,
            isDemo: product.isDemo,
          },
        ])
      ),
    [enrichedItems]
  );

  const mathRates = useMemo(() => {
    const categoryRates: Record<string, number> = {};
    for (const c of categories) categoryRates[c.id] = c.commissionRate;
    const sellerRates: Record<string, number> = {};
    for (const s of stores) {
      if (typeof s.commissionRate === 'number' && s.commissionRate > 0) {
        sellerRates[s.id] = s.commissionRate;
        if (s.ownerId) sellerRates[s.ownerId] = s.commissionRate;
      }
    }
    return { categoryRates, sellerRates };
  }, [categories, stores]);

  const breakdown = useMemo(() => {
    if (enrichedItems.length === 0) {
      return { sellerGroups: [], subtotalKES: 0, discountKES: 0, deliveryFeeKES: 0, totalKES: 0, totalCommissionKES: 0 };
    }
    const effectiveCounty = selectedPickupStation ? selectedPickupStation.county : county;
    const effectiveTown = selectedPickupStation ? selectedPickupStation.town : town;

    try {
      return computeMultivendorBreakdown({
        items: enrichedItems.map(({ cartItem, product }) => ({
          productId: product.id,
          quantity: cartItem.quantity,
          selectedVariation: cartItem.selectedVariation,
        })),
        productsById: productsByIdForMath,
        categoryRates: mathRates.categoryRates,
        sellerRates: mathRates.sellerRates,
        coupon: appliedCoupon,
        deliveryMethod: legacyDeliveryMethod,
        deliveryMethodCode: deliveryMethodCode as DeliveryMethodCode,
        speedTier,
        settings,
        pickupStation: selectedPickupStation,
        deliveryZones,
        deliveryRates,
        useDynamicPricing: false,
        deliveryCounty: effectiveCounty,
        deliveryTown: effectiveTown,
      });
    } catch {
      return { sellerGroups: [], subtotalKES: 0, discountKES: 0, deliveryFeeKES: 0, totalKES: 0, totalCommissionKES: 0 };
    }
  }, [
    enrichedItems,
    productsByIdForMath,
    mathRates,
    appliedCoupon,
    legacyDeliveryMethod,
    deliveryMethodCode,
    settings,
    selectedPickupStation,
    deliveryZones,
    deliveryRates,
    county,
    town,
  ]);

  const sellerGroups = breakdown.sellerGroups;
  const subtotalKES = breakdown.subtotalKES;
  const discountKES = breakdown.discountKES;

  const deliveryFeeKES = breakdown.deliveryFeeKES;
  const totalKES = Math.max(0, subtotalKES - discountKES + deliveryFeeKES);
  const hasDeliveryLocation =
    deliverToValid ||
    (deliveryMethodCode === 'pickup_station'
      ? Boolean(selectedPickupStation)
      : Boolean(street.trim()));
  const displayedTotalKES = hasDeliveryLocation
    ? totalKES
    : Math.max(0, subtotalKES - discountKES);
  const isContactValid =
    customerName.trim().length > 0 &&
    customerEmail.trim().length > 0 &&
    isValidKenyanPhone(customerPhone);
  const continueDisabledReason =
    contactWarnings.length > 0 && !confirmedContact
      ? 'Confirm the contact warning above to continue.'
      : !hasDeliveryLocation
        ? 'Select a pickup station or delivery address to continue.'
        : !isContactValid
          ? 'Enter your full name, email, and a valid Kenyan mobile phone number.'
          : '';

  const resolvedAddressText = useMemo(() => {
    if (deliveryMethodCode === 'pickup_station' && selectedPickupStation) {
      return `${selectedPickupStation.name}, ${selectedPickupStation.town}, ${selectedPickupStation.county}`;
    }
    const baseStreet = street.trim();
    const noteSuffix =
      deliveryMethodCode === 'office_delivery' && officeDeliveryNote.trim()
        ? ` (${officeDeliveryNote.trim()})`
        : '';
    return [baseStreet + noteSuffix, town.trim(), county].filter(Boolean).join(', ');
  }, [deliveryMethodCode, selectedPickupStation, street, officeDeliveryNote, town, county]);

  const deliveryMethodLabel =
    deliveryMethodCode === 'pickup_station'
      ? 'Pick-Up Station'
      : deliveryMethodCode === 'office_delivery'
        ? 'Office Delivery'
        : 'Home Delivery';

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    setCouponError('');
    if (!code) {
      setCouponError('Enter a promo code to apply.');
      return;
    }
    try {
      const snap = await getDocs(
        query(collection(db, 'coupons'), where('code', '==', code))
      );
      let found: Coupon | undefined = snap.docs[0]
        ? ({ id: snap.docs[0].id, ...(snap.docs[0].data() as Omit<Coupon, 'id'>) })
        : undefined;
      if (!found && usingDemoFallback) {
        found = DEMO_COUPONS.find((c) => c.code === code);
      }
      if (!found || !found.active) {
        setCouponError(`Promo code "${code}" is invalid or inactive.`);
        showToast('Invalid promo code', 'error');
        return;
      }
      if (isCheckoutCouponExpired(found)) {
        setCouponError(`Promo code "${code}" has expired.`);
        showToast('Promo code expired', 'error');
        return;
      }
      if (subtotalKES < found.minSpendKES) {
        setCouponError(`Minimum spend of ${formatKES(found.minSpendKES)} required for ${found.code}.`);
        showToast(`Minimum spend of ${formatKES(found.minSpendKES)} required for ${found.code}`, 'error');
        return;
      }
      setAppliedCoupon(found);
      sessionStorage.setItem('adbay_active_coupon', JSON.stringify(found));
      setCouponInput('');
      setCouponError('');
      showToast(`Promo ${found.code} applied`);
    } catch {
      if (usingDemoFallback) {
        const demo = DEMO_COUPONS.find((c) => c.code === code && c.active);
        if (demo && !isCheckoutCouponExpired(demo)) {
          if (subtotalKES < demo.minSpendKES) {
            setCouponError(`Minimum spend of ${formatKES(demo.minSpendKES)} required for ${demo.code}.`);
            return;
          }
          setAppliedCoupon(demo);
          sessionStorage.setItem('adbay_active_coupon', JSON.stringify(demo));
          setCouponInput('');
          setCouponError('');
          showToast(`Promo ${demo.code} applied`);
          return;
        }
      }
      setCouponError('Unable to verify promo code right now.');
      showToast('Unable to verify coupon right now', 'error');
    }
  };

  if (!user) {
    return (
      <div className="w-full sm:max-w-lg sm:mx-auto px-1.5 sm:px-4 py-8 sm:py-12">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 text-center space-y-3 shadow-xs dark:shadow-none">
          <Lock className="w-8 h-8 text-[#15803D] dark:text-[#1DB954] mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Sign in to Complete Checkout</h1>
          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
            Sign in to confirm delivery and pay.
          </p>
          <Link
            to="/auth"
            className="inline-flex items-center justify-center h-[32px] px-3.5 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold rounded-[6px]"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  if (placedOrder) {
    return (
      <div className="w-full sm:max-w-xl sm:mx-auto px-1.5 sm:px-4 py-6 sm:py-10">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-4 shadow-xs dark:shadow-none">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-9 h-9 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Order {placedOrder.orderNumber} Confirmed
              </h1>
              <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
                Split across {placedOrder.sellerCount} seller shipment(s). Shipments unlock for dispatch immediately after prepaid payment verifies.
              </p>
            </div>
          </div>

          {(() => {
            const placedMode = getOrderModeSummary({
              deliveryMethod: placedOrder.deliveryMethod,
              deliveryMethodCode: placedOrder.deliveryMethodCode,
              pickupPointName: placedOrder.pickupPointName,
              logisticsCompanyName: placedOrder.logisticsCompanyName,
            });
            return (
              <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-3.5 text-[12px] space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-[#B3B3B3]">Order Total</span>
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums">{formatKES(placedOrder.totalKES)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-600 dark:text-[#B3B3B3] shrink-0">Destination</span>
                  <span className="font-semibold text-slate-900 dark:text-white text-right">
                    {formatOrderDestinationSummary({
                      deliveryMethod: placedOrder.deliveryMethod,
                      deliveryMethodCode: placedOrder.deliveryMethodCode,
                      pickupPointName: placedOrder.pickupPointName,
                      pickupPointCode: placedOrder.pickupPointCode,
                      deliveryAddressText: placedOrder.deliveryAddressText,
                      deliveryCounty: placedOrder.deliveryCounty,
                      deliveryTown: placedOrder.deliveryTown,
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-[#B3B3B3]">Delivery Option</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{placedMode.shippingModeLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-[#B3B3B3]">Pick Up / Collection</span>
                  <span className="font-semibold text-[#15803D] dark:text-[#1DB954]">{placedMode.pickupCollectionLabel}</span>
                </div>
                {placedOrder.deliveryMethodCode === 'pickup_station' && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600 dark:text-[#B3B3B3]">Pickup Code</span>
                    <span className="font-semibold text-[#15803D] dark:text-[#1DB954] text-right">
                      Your Pickup Code will be sent after payment
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-[#B3B3B3]">Payment Status</span>
                  <span className="font-semibold capitalize text-amber-600 dark:text-[#F59E0B]">
                    {placedOrder.paymentStatus.replace('_', ' ')}
                  </span>
                </div>
                {placedOrder.deliveryOptionLabels && placedOrder.deliveryOptionLabels.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200 dark:border-white/10 space-y-1">
                    {placedOrder.deliveryOptionLabels.map((lbl) => (
                      <div key={lbl.sellerId} className="flex flex-wrap justify-between gap-2 text-[11.5px]">
                        <span className="text-slate-700 dark:text-[#D4D4D4]">
                          <strong>{lbl.sellerName}:</strong> {lbl.optionLabel}
                          {lbl.etaText ? ` (${lbl.etaText})` : ''}
                          {lbl.sellerPhone ? ` · Tel: ${lbl.sellerPhone}` : ''}
                        </span>
                        <span className="font-semibold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
                          {lbl.isToBeConfirmed ? 'Fee TBC' : lbl.feeKES === 0 ? 'FREE' : formatKES(lbl.feeKES)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {placedOrder.stkCheckoutId && (
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-[#B3B3B3]">M-Pesa Checkout ID</span>
                    <span className="font-mono text-[12px] text-slate-900 dark:text-white">{placedOrder.stkCheckoutId}</span>
                  </div>
                )}
              </div>
            );
          })()}

          {placedOrder.gatewayMessage && (
            <div className="p-3 bg-amber-50 dark:bg-[#F59E0B]/10 border border-amber-300 dark:border-[#F59E0B]/30 rounded-[6px] text-[12.5px] text-amber-900 dark:text-[#FDE68A]">
              {placedOrder.gatewayMessage}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            <Link
              to="/account?tab=tracking"
              className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px] inline-flex items-center gap-1.5"
            >
              <Truck className="w-4 h-4" />
              <span>Track Shipments &amp; OTPs</span>
            </Link>
            {placedOrder.stkCheckoutId && (
              <button
                type="button"
                disabled={checkingStk}
                onClick={async () => {
                  if (!placedOrder.stkCheckoutId || !user) return;
                  setCheckingStk(true);
                  try {
                    const token = await user.getIdToken();
                    const res = await fetch('/api/payments/mpesa/query', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                      },
                      body: JSON.stringify({ checkoutRequestId: placedOrder.stkCheckoutId }),
                    });
                    const data = await res.json();
                    const txStatus = data?.transaction?.status;
                    if (txStatus === 'confirmed') {
                      setPlacedOrder((prev) =>
                        prev ? { ...prev, paymentStatus: 'paid', gatewayMessage: 'M-Pesa payment confirmed.' } : prev
                      );
                      showToast('M-Pesa payment confirmed');
                    } else if (txStatus === 'failed') {
                      setPlacedOrder((prev) =>
                        prev
                          ? { ...prev, paymentStatus: 'failed', gatewayMessage: data?.transaction?.failureReason || 'M-Pesa payment failed.' }
                          : prev
                      );
                    } else {
                      showToast(data?.result?.ResultDesc || data?.message || 'Payment still pending on M-Pesa.');
                    }
                  } catch {
                    showToast('Unable to reach M-Pesa verification service right now.', 'error');
                  } finally {
                    setCheckingStk(false);
                  }
                }}
                className="px-4 py-2 border border-[#15803D] dark:border-[#1DB954] text-[#15803D] dark:text-[#1DB954] hover:bg-[#1DB954]/10 text-[13px] font-semibold rounded-[6px] disabled:opacity-50"
              >
                {checkingStk ? 'Checking M-Pesa...' : 'Verify M-Pesa Status'}
              </button>
            )}
            <Link
              to="/"
              className="px-4 py-2 border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white text-[13px] font-medium rounded-[6px]"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (enrichedItems.length === 0) {
    return (
      <div className="w-full sm:max-w-lg sm:mx-auto px-1.5 sm:px-4 py-8 sm:py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3 shadow-xs dark:shadow-none">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Your cart is empty</h1>
          <Link to="/shop" className="inline-block px-4 py-2 bg-[#1DB954] text-black text-[13px] font-bold rounded-[6px]">
            Browse Products
          </Link>
        </div>
      </div>
    );
  }

  const validateStep1 = async (): Promise<boolean> => {
    if (!hasDeliveryLocation) {
      showToast('Select a pickup station or delivery address to continue.', 'error');
      return false;
    }
    if (!isContactValid) {
      showToast('Enter your full name, email, and a valid Kenyan mobile phone number.', 'error');
      return false;
    }
    if (!confirmedContact) {
      const check = await checkSimilarOrRegisteredContacts({
        user,
        email: customerEmail.trim(),
        phone: customerPhone.trim(),
      });
      if (check.warnings.length > 0) {
        setContactWarnings(check.warnings);
        return false;
      }
    }
    return true;
  };

  const validateStep2 = (): boolean => {
    if (paymentMethod === 'mpesa_stk' && !isValidKenyanPhone(mpesaPhone)) {
      showToast('Enter a valid Kenyan M-Pesa phone number (e.g. 0712 345 678).', 'error');
      return false;
    }
    if (paymentMethod === 'mpesa_paybill' && paybillRef.trim().length < 6) {
      showToast('Enter your M-Pesa confirmation transaction code (e.g. UBK74X92PL).', 'error');
      return false;
    }
    return true;
  };

  const handleGoToStep = async (targetStep: number) => {
    if (targetStep === step) return;
    if (targetStep < step) {
      setStep(targetStep);
      return;
    }
    if (step === 1) {
      const ok = await validateStep1();
      if (!ok) return;
    }
    if (targetStep === 3 && !validateStep2()) {
      setStep(2);
      return;
    }
    setStep(targetStep);
  };

  const handlePlaceOrder = async () => {
    if (placingRef.current) return;
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.uid !== user.uid) {
      showToast('Your sign-in session expired. Please sign in again to place your order.', 'error');
      return;
    }
    if (!hasDeliveryLocation) {
      showToast('Select a pickup station or delivery address to continue.', 'error');
      setStep(1);
      return;
    }
    if (!isContactValid) {
      showToast('Please complete contact details', 'error');
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (!agreedBonleePolicies) {
      showToast(
        'Please agree to Bonlee Terms, Delivery, Returns, and Payment Policy before paying.',
        'error'
      );
      return;
    }

    const totalItemCount = enrichedItems.reduce((sum, item) => sum + item.cartItem.quantity, 0);
    const ok = await confirmAction({
      title: 'Confirm & Place Order',
      message: `Place this order for ${formatKES(totalKES)} (${totalItemCount} item(s) across ${sellerGroups.length} seller shipment(s)) via ${paymentMethod.replace('_', ' ').toUpperCase()} to ${resolvedAddressText}?`,
      confirmLabel: `Place Order (${formatKES(totalKES)})`,
    });
    if (!ok) return;

    placingRef.current = true;
    setPlacing(true);
    try {
      const matchedCountyFromTown = town.trim()
        ? KENYA_COUNTIES.find((c) => town.trim().toLowerCase().includes(c.toLowerCase())) ||
          KENYA_COUNTIES.find((c) => c.toLowerCase() === town.trim().toLowerCase()) ||
          ''
        : '';
      const effectiveCounty = (
        selectedPickupStation?.county ||
        county.trim() ||
        matchedCountyFromTown ||
        town.trim()
      ).slice(0, 60);
      const effectiveTown = (
        selectedPickupStation?.town ||
        town.trim() ||
        effectiveCounty
      ).slice(0, 80);

      const validation = await validateCheckoutOnServer({
        user: currentUser,
        items: enrichedItems.map(({ cartItem, product }) => ({
          productId: product.id,
          quantity: cartItem.quantity,
          selectedVariation: cartItem.selectedVariation,
        })),
        deliveryMethod: legacyDeliveryMethod,
        deliveryMethodCode,
        speedTier,
        paymentMethod,
        pickupStationId: selectedPickupStation?.id,
        pickupPointId: selectedPickupStation?.id,
        logisticsCompanyId:
          selectedCompany?.id ||
          selectedPickupStation?.companyId ||
          smartAllocationPreview.selectedCompany.id,
        deliveryCounty: effectiveCounty,
        deliveryTown: effectiveTown,
        couponCode: appliedCoupon?.code,
        fallbackProducts: products,
      });

      if (!validation.ok || !validation.breakdown) {
        showToast(validation.message || 'Stock or pricing validation failed. Please review your cart.', 'error');
        setPlacing(false);
        return;
      }

      const carrierCompany = selectedCompany || smartAllocationPreview.selectedCompany;

      const placed = await placeMultivendorOrderTransaction({
        user: currentUser,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        deliveryAddressText: resolvedAddressText,
        deliveryCounty: effectiveCounty,
        deliveryTown: effectiveTown,
        deliveryMethod: legacyDeliveryMethod,
        deliveryMethodCode,
        speedTier,
        pickupStation: selectedPickupStation,
        logisticsCompany: carrierCompany,
        logisticsStaffUids: carrierCompany?.staffUids || selectedPickupStation?.staffUids,
        paymentMethod,
        paybillRef,
        coupon: appliedCoupon,
        items: enrichedItems.map(({ cartItem, product }) => ({
          cartItemId: cartItem.id,
          product,
          quantity: cartItem.quantity,
          selectedVariation: cartItem.selectedVariation,
        })),
        categories,
        stores,
        settings,
        liveProductIds,
        saveNewAddress: null,
        quoteId: validation.quoteId,
        serverBreakdown: validation.breakdown,
        availableCompanies: logisticsCompanies,
        deliveryRates,
        deliveryZones,
        pickupStations: approvedPickupStations,
        branches: logisticsBranches,
      });

      registerContactHashes({
        userId: user.uid,
        email: customerEmail.trim(),
        phone: customerPhone.trim(),
      }).catch(() => {});

      try {
        await clearCart();
      } catch (cartErr) {
        console.error('Cart clear failed after order creation:', cartErr);
      }
      sessionStorage.removeItem('adbay_active_coupon');

      const idToken = await currentUser.getIdToken();
      let gatewayMessage: string | undefined;
      let stkCheckoutId: string | undefined;

      if (paymentMethod === 'mpesa_stk') {
        try {
          const res = await fetch('/api/payments/mpesa/stkpush', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              phone: mpesaPhone,
              amountKES: placed.totalKES,
              orderId: placed.orderId,
              orderNumber: placed.orderNumber,
            }),
          });
          const data = await res.json();
          if (res.ok && data.ok) {
            stkCheckoutId = data.checkoutRequestId;
            gatewayMessage = data.customerMessage || 'M-Pesa STK prompt sent to your phone. Enter your PIN to confirm.';
          } else {
            gatewayMessage = data.message || 'M-Pesa STK prompt pending. Complete verification from My Orders.';
          }
        } catch {
          gatewayMessage = 'Order created cleanly. Complete M-Pesa payment verification in My Orders.';
        }
      } else if (paymentMethod === 'card') {
        try {
          const res = await fetch('/api/payments/card/initiate', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              email: customerEmail || user.email,
              amountKES: placed.totalKES,
              orderId: placed.orderId,
              orderNumber: placed.orderNumber,
              callbackUrl: `${window.location.origin}/account?tab=orders`,
            }),
          });
          const data = await res.json();
          if (res.ok && data.ok && data.authorizationUrl) {
            gatewayMessage = `Mastercard / Credit & Debit Card checkout session created (Ref: ${data.reference}). Complete payment via: ${data.authorizationUrl}`;
          } else {
            gatewayMessage = data.message || 'Card payment recorded awaiting gateway verification.';
          }
        } catch {
          gatewayMessage = 'Order created cleanly. Card payment verification will be counterchecked by our finance team.';
        }
      } else if (paymentMethod === 'mpesa_paybill') {
        gatewayMessage = `Paybill reference ${paybillRef.toUpperCase()} recorded and queued for finance verification.`;
      }

      setPlacedOrder({
        orderId: placed.orderId,
        orderNumber: placed.orderNumber,
        totalKES: placed.totalKES,
        paymentStatus: placed.initialPaymentStatus,
        sellerCount: placed.sellerGroupCount,
        deliveryMethod: legacyDeliveryMethod,
        deliveryMethodCode,
        pickupPointName: selectedPickupStation?.name,
        pickupPointCode: selectedPickupStation?.stationCode,
        deliveryAddressText: resolvedAddressText,
        deliveryCounty: effectiveCounty,
        deliveryTown: effectiveTown,
        logisticsCompanyName: carrierCompany?.companyName || selectedPickupStation?.companyName || undefined,
        gatewayMessage,
        stkCheckoutId,
        deliveryOptionLabels: sellerGroups.map((g) => {
          const st = stores.find((s) => s.id === g.sellerId || s.ownerId === g.sellerId);
          return {
            sellerId: g.sellerId,
            sellerName: g.sellerName,
            optionLabel: deliveryMethodLabel,
            feeKES: g.deliveryFeeKES,
            isToBeConfirmed: false,
            etaText: breakdown.matchedRouteZoneEstimatedEta || '',
            sellerPhone: st?.whatsapp || undefined,
          };
        }),
      });
      showToast(`Order ${placed.orderNumber} placed`);
    } catch (err) {
      console.error('Place order failed:', err);
      const msg = err instanceof Error ? err.message : '';
      const isTechnicalError =
        !msg ||
        msg.startsWith('{') ||
        /firebase|firestore|permission[-_ ]denied|missing or insufficient/i.test(msg);
      if (!isTechnicalError) {
        showToast(msg, 'error');
      } else {
        showToast('Could not complete your order right now. Please check your details and try again.', 'error');
        handleFirestoreError(err, OperationType.WRITE, 'checkout/orders-suborders-shipments');
      }
    } finally {
      placingRef.current = false;
      setPlacing(false);
    }
  };

  return (
    <div className="w-full px-[2px] py-[7px]">
      <SeoHead
        title="Secure Checkout | Bonlee"
        description="Complete your Bonlee order securely with M-Pesa. Money is held safely by Bonlee until your order is Complete."
        noindex
      />

      <div className="flex flex-wrap items-center justify-between gap-[7px] mb-[7px]">
        <h1 className="text-base sm:text-[17px] font-bold text-slate-900 dark:text-white">Checkout</h1>
        <Link
          to="/cart"
          className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
        >
          ← Back to Cart
        </Link>
      </div>

      {/* Single Deliver this to: Selector at Top of Checkout */}
      <div
        id="checkout-deliver-to"
        className="mb-[7px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-2.5 shadow-xs dark:shadow-none"
      >
        <DeliverToSelector
          layout="wide"
          items={enrichedItems.map(({ cartItem, product }) => ({
            productId: product.id,
            quantity: cartItem.quantity,
            selectedVariation: cartItem.selectedVariation,
          }))}
          productsById={productsByIdForMath}
          onChange={(sel: DeliverToSelection) => {
            setDeliverToValid(sel.isValid);
            if (sel.method) {
              setDeliveryMethodCode(sel.method);
            }
            if (sel.method === 'pickup_station') {
              if (sel.station) {
                setSelectedStationId(sel.station.id);
                setCounty(sel.station.county);
                setTown(sel.station.town);
                setStreet(sel.station.address || sel.station.name);
              } else {
                setSelectedStationId('');
              }
            } else {
              setSelectedStationId('');
              if (sel.address) {
                setSelectedAddressId(sel.address.id);
                setCounty(sel.address.county);
                setTown(sel.address.town);
                setStreet(sel.address.street);
              }
            }
          }}
        />
      </div>

      {/* 3-Step Stepper: Active = Green, Inactive = Grey */}
      <div className="grid grid-cols-3 gap-[7px] mb-[7px]">
        {STEPS.map((s) => {
          const active = step === s.id;
          const done = step > s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => handleGoToStep(s.id)}
              className={`min-h-[36px] px-[12px] py-[8px] sm:px-3 sm:py-2 rounded-[7px] border text-left transition-colors flex items-center gap-[4px] sm:gap-2 cursor-pointer ${
                active
                  ? 'bg-[#15803D] text-white border-[#15803D]'
                  : done
                    ? 'bg-[#E6F4EA] text-[#15803D] border-[#15803D]/40 dark:bg-[#15803D]/20 dark:text-[#4ADE80]'
                    : 'bg-slate-100 dark:bg-[#242424] text-slate-500 dark:text-[#A3A3A3] border-slate-200 dark:border-white/10'
              }`}
            >
              <span
                className={`w-[18px] h-[18px] sm:w-5 sm:h-5 rounded-full text-[10.5px] font-extrabold flex items-center justify-center shrink-0 ${
                  active
                    ? 'bg-white text-[#15803D]'
                    : done
                      ? 'bg-[#15803D] text-white'
                      : 'bg-slate-300 dark:bg-white/15 text-slate-700 dark:text-[#D4D4D4]'
                }`}
              >
                {done ? <Check className="w-3 h-3" /> : s.id}
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] sm:text-[11.5px] font-bold truncate">{s.title}</span>
                <span
                  className={`hidden sm:block text-[10.5px] truncate ${
                    active ? 'text-white/85' : 'text-slate-500 dark:text-[#8E8E8E]'
                  }`}
                >
                  {s.subtitle}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[7px] items-start">
        <div className="lg:col-span-8 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 space-y-3 shadow-xs dark:shadow-none">
          {step === 1 && (
            <div className="space-y-3">
              {/* Contact with Masked PII + Inline Edit */}
              <section className="space-y-2">
                <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white">1. Delivery Contact</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-[7px] text-[12px]">
                  {/* Full Name (visible) */}
                  <div className="rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-[#B3B3B3]">Full Name</label>
                      <button
                        type="button"
                        onClick={() => setEditingContactField(editingContactField === 'name' ? null : 'name')}
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{editingContactField === 'name' ? 'Save' : 'Edit'}</span>
                      </button>
                    </div>
                    {editingContactField === 'name' ? (
                      <input
                        type="text"
                        autoFocus
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && setEditingContactField(null)}
                        className="w-full h-8 px-2 border border-[#15803D] rounded-[5px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] focus:outline-none"
                      />
                    ) : (
                      <p className="font-semibold text-slate-900 dark:text-white truncate whitespace-nowrap">
                        {customerName || 'Add full name'}
                      </p>
                    )}
                  </div>

                  {/* Email (masked by default, full when Edit tapped) */}
                  <div className="rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-2.5 space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-[#B3B3B3]">Email</label>
                      <button
                        type="button"
                        onClick={() => setEditingContactField(editingContactField === 'email' ? null : 'email')}
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{editingContactField === 'email' ? 'Save' : 'Edit'}</span>
                      </button>
                    </div>
                    {editingContactField === 'email' ? (
                      <input
                        type="email"
                        autoFocus
                        value={customerEmail}
                        onChange={(e) => {
                          setCustomerEmail(e.target.value);
                          setContactWarnings([]);
                          setConfirmedContact(false);
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && setEditingContactField(null)}
                        className="w-full h-8 px-2 border border-[#15803D] rounded-[5px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] focus:outline-none"
                      />
                    ) : (
                      <p className="font-semibold text-slate-900 dark:text-white truncate whitespace-nowrap">
                        {maskEmail(customerEmail)}
                      </p>
                    )}
                  </div>

                  {/* Mobile Phone (masked by default, full when Edit tapped) */}
                  <div className="rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-[#B3B3B3]">Mobile Phone</label>
                      <button
                        type="button"
                        onClick={() => setEditingContactField(editingContactField === 'phone' ? null : 'phone')}
                        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>{editingContactField === 'phone' ? 'Save' : 'Edit'}</span>
                      </button>
                    </div>
                    {editingContactField === 'phone' ? (
                      <input
                        type="tel"
                        autoFocus
                        value={customerPhone}
                        onChange={(e) => {
                          setCustomerPhone(e.target.value);
                          setContactWarnings([]);
                          setConfirmedContact(false);
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && setEditingContactField(null)}
                        placeholder="+254 700 123 456"
                        className="w-full h-8 px-2 border border-[#15803D] rounded-[5px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] focus:outline-none"
                      />
                    ) : (
                      <p className="font-semibold text-slate-900 dark:text-white truncate whitespace-nowrap tabular-nums">
                        {customerPhone.trim()
                          ? formatKenyanPhoneDisplay(customerPhone) || customerPhone
                          : 'Add mobile phone'}
                      </p>
                    )}
                  </div>
                </div>

                {contactWarnings.length > 0 && (
                  <div className="p-3 bg-amber-50 dark:bg-[#F59E0B]/10 border border-amber-300 dark:border-[#F59E0B]/30 rounded-[6px] space-y-2 text-[12px] text-amber-900 dark:text-[#FDE68A]">
                    <div className="flex items-start gap-2 font-semibold">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p>Similar or Registered Email / Phone Detected</p>
                        <ul className="list-disc pl-4 font-normal mt-1 space-y-0.5">
                          {contactWarnings.map((w) => (
                            <li key={w}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <label className="flex items-center gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmedContact}
                        onChange={(e) => setConfirmedContact(e.target.checked)}
                        className="accent-[#1DB954]"
                      />
                      <span>Confirm this delivery contact belongs to me and continue</span>
                    </label>
                  </div>
                )}
              </section>

              {deliveryMethodCode === 'office_delivery' && hasDeliveryLocation && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                    Office Hours / Reception Instructions (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={officeDeliveryNote}
                    onChange={(e) => setOfficeDeliveryNote(e.target.value)}
                    placeholder="e.g. Mon–Fri 8am–5pm, leave at ground floor reception"
                    className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#15803D]"
                  />
                </div>
              )}

              <div className="pt-1.5 flex flex-col items-end gap-1.5">
                <button
                  type="button"
                  disabled={Boolean(continueDisabledReason)}
                  onClick={() => handleGoToStep(2)}
                  className="px-5 py-2.5 bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[12.5px] font-bold rounded-full inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Continue to Payment</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                {continueDisabledReason && (
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 text-right">
                    {continueDisabledReason}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: Payment Method (Prepaid Only) */}
          {step === 2 && (
            <div className="space-y-3.5">
              <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                <span>Select Prepaid Payment Method</span>
              </h2>

              <div className="space-y-2.5 text-[12px]">
                <div
                  className={`border rounded-[6px] p-3 ${
                    paymentMethod === 'mpesa_stk'
                      ? 'border-[#1DB954] bg-[#1DB954]/10'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]'
                  }`}
                >
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        checked={paymentMethod === 'mpesa_stk'}
                        onChange={() => setPaymentMethod('mpesa_stk')}
                        className="accent-[#1DB954]"
                      />
                      <Smartphone className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                      <span className="font-semibold text-slate-900 dark:text-white">M-Pesa Express (STK Push)</span>
                    </div>
                    <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                      {gatewayConfig?.mpesaStkConfigured ? 'Instant STK Prompt' : 'M-Pesa Prompt'}
                    </span>
                  </label>
                  {paymentMethod === 'mpesa_stk' && (
                    <div className="mt-3 pl-6 space-y-2">
                      {!editingMpesaPhone && isValidKenyanPhone(mpesaPhone) ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 px-3 py-2">
                          <p className="text-[12px] text-slate-800 dark:text-white font-medium">
                            M-Pesa prompt will be sent to{' '}
                            <strong className="tabular-nums">{formatKenyanPhoneDisplay(mpesaPhone)}</strong>
                          </p>
                          <button
                            type="button"
                            onClick={() => setEditingMpesaPhone(true)}
                            className="text-[11.5px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline cursor-pointer shrink-0"
                          >
                            Change Number
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <label className="block text-[12px] text-slate-700 dark:text-[#D4D4D4] font-medium">
                            M-Pesa Phone Number (for this payment only)
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="tel"
                              value={mpesaPhone}
                              onChange={(e) => setMpesaPhone(e.target.value)}
                              placeholder="0717 123 250"
                              className="w-full max-w-[220px] h-9 px-3 border border-slate-300 dark:border-white/15 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white tabular-nums focus:outline-none focus:border-[#15803D]"
                            />
                            {isValidKenyanPhone(mpesaPhone) && (
                              <button
                                type="button"
                                onClick={() => setEditingMpesaPhone(false)}
                                className="h-9 px-3 rounded-[6px] bg-[#15803D] text-white text-[11.5px] font-bold cursor-pointer"
                              >
                                Done
                              </button>
                            )}
                          </div>
                          {mpesaPhone.trim().length > 0 && !isValidKenyanPhone(mpesaPhone) && (
                            <p className="text-[11px] text-red-600 dark:text-red-400">
                              Enter a valid Kenyan mobile number (07XX or 01XX).
                            </p>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] text-[#15803D] dark:text-[#4ADE80] font-semibold">
                        Pay with M-Pesa. Money held by Bonlee until you confirm delivery.
                      </p>
                    </div>
                  )}
                </div>

                <div
                  className={`border rounded-[6px] p-3.5 ${
                    paymentMethod === 'mpesa_paybill'
                      ? 'border-[#1DB954] bg-[#1DB954]/10'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]'
                  }`}
                >
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      checked={paymentMethod === 'mpesa_paybill'}
                      onChange={() => setPaymentMethod('mpesa_paybill')}
                      className="accent-[#1DB954]"
                    />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      M-Pesa Paybill ({gatewayConfig?.mpesaPaybillShortcode || '4092811'})
                    </span>
                  </label>
                  {paymentMethod === 'mpesa_paybill' && (
                    <div className="mt-3 pl-6 space-y-2 text-[12.5px]">
                      <p className="text-slate-600 dark:text-[#B3B3B3]">
                        Send <span className="font-bold text-slate-900 dark:text-white">{formatKES(totalKES)}</span> to Paybill{' '}
                        <span className="font-mono font-bold text-[#15803D] dark:text-[#1DB954]">
                          {gatewayConfig?.mpesaPaybillShortcode || '4092811'}
                        </span>
                        , Account <span className="font-mono font-bold text-slate-900 dark:text-white">BONLEE</span>, then enter your M-Pesa receipt code:
                      </p>
                      <input
                        type="text"
                        value={paybillRef}
                        onChange={(e) => setPaybillRef(e.target.value.toUpperCase())}
                        placeholder="e.g. UBK74X92PL"
                        className="w-full max-w-xs h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white font-mono uppercase"
                      />
                    </div>
                  )}
                </div>

                <div
                  className={`border rounded-[6px] p-3.5 ${
                    paymentMethod === 'card'
                      ? 'border-[#1DB954] bg-[#1DB954]/10'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]'
                  }`}
                >
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        checked={paymentMethod === 'card'}
                        onChange={() => setPaymentMethod('card')}
                        className="accent-[#1DB954]"
                      />
                      <CreditCard className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Mastercard / Visa / Credit &amp; Debit Card
                      </span>
                    </div>
                    <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                      {gatewayConfig?.cardConfigured ? '3DS Secure Gateway' : 'Card Checkout'}
                    </span>
                  </label>
                  {paymentMethod === 'card' && (
                    <p className="mt-1.5 pl-6 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                      Mastercard, Visa, credit &amp; debit cards.
                    </p>
                  )}
                </div>

              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="h-[32px] px-3 border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[12px] font-medium cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => handleGoToStep(3)}
                  className="h-[32px] px-3.5 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold rounded-[6px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Review Order</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Review & Place Order */}
          {step === 3 && (
            <div className="space-y-3.5">
              <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white">Review Shipments &amp; Confirm Order</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-3">
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">Deliver To</span>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
                    >
                      Change
                    </button>
                  </div>
                  <p className="text-slate-600 dark:text-[#B3B3B3]">
                    {customerName} · {formatKenyanPhoneDisplay(customerPhone) || customerPhone || '—'}
                  </p>
                  <p className="text-slate-600 dark:text-[#B3B3B3]">{resolvedAddressText}</p>
                  {selectedPickupStation && (
                    <p className="text-[#15803D] dark:text-[#1DB954] font-semibold mt-0.5">
                      Pickup: {selectedPickupStation.name}, {selectedPickupStation.town}
                    </p>
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">Delivery Option &amp; Payment</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep(1);
                        const el = document.getElementById('checkout-deliver-to');
                        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                  <p className="text-slate-700 dark:text-[#D4D4D4] font-medium">
                    Option:{' '}
                    <span className="font-bold text-slate-900 dark:text-white">{deliveryMethodLabel}</span>
                  </p>
                  {breakdown.matchedRouteZoneName && (
                    <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3]">
                      Zone: <strong className="text-slate-900 dark:text-white">{breakdown.matchedRouteZoneName}</strong>
                      {breakdown.matchedRouteZoneEstimatedEta ? ` (${breakdown.matchedRouteZoneEstimatedEta})` : ''}
                    </p>
                  )}
                  <p className="text-slate-600 dark:text-[#B3B3B3]">
                    Payment:{' '}
                    {paymentMethod === 'card'
                      ? 'Mastercard / Credit & Debit Card'
                      : paymentMethod === 'mpesa_stk'
                        ? `M-Pesa prompt to ${formatKenyanPhoneDisplay(mpesaPhone)}`
                        : `M-Pesa Paybill (${paybillRef})`}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {sellerGroups.map((g) => (
                  <div
                    key={g.sellerId}
                    className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-3 text-[12px] space-y-1.5"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                      <span className="flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                        <span>Sold by {g.sellerName}</span>
                      </span>
                      {hasDeliveryLocation && (
                        <span className="tabular-nums text-slate-600 dark:text-[#B3B3B3]">
                          Delivery: {formatKES(g.deliveryFeeKES)} · No extra delivery payment to seller
                        </span>
                      )}
                    </div>
                    <div className="divide-y divide-slate-200/70 dark:divide-white/10">
                      {g.items.map((it) => (
                        <div
                          key={`${it.productId}-${it.selectedVariation}`}
                          className="flex justify-between items-center py-1.5 first:pt-0 last:pb-0 text-slate-600 dark:text-[#B3B3B3]"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0 pr-3">
                            <span className="font-medium text-slate-950 dark:text-white break-words">
                              {it.quantity}× {it.name}
                            </span>
                            {it.selectedVariation && (
                              <span className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">· {it.selectedVariation}</span>
                            )}
                            {Array.isArray(it.handlingTags) && it.handlingTags.length > 0 && (
                              <span className="text-[10.5px] font-bold uppercase text-amber-700 dark:text-[#FBBF24]">
                                · {it.handlingTags.join(' · ')}
                              </span>
                            )}
                          </div>
                          <span className="tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                            {formatKES(it.priceKES * it.quantity)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {!deliverToValid &&
                (deliveryMethodCode === 'pickup_station' ? !selectedPickupStation : !street.trim()) && (
                  <p className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-[6px] px-2.5 py-1.5 text-center">
                    Please select where to deliver this to
                  </p>
                )}
              <div className="rounded-[8px] border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 space-y-1.5 text-[12px]">
                <div className="flex items-center gap-2 font-bold text-[#15803D] dark:text-[#4ADE80]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Secure payment held by Bonlee</span>
                </div>
                <p className="text-slate-700 dark:text-[#D4D4D4] leading-relaxed">
                  You pay Bonlee product + delivery. We hold the money safely. Order is delivered, you
                  confirm receipt and mark order Complete, then we pay seller. If item is wrong,
                  damaged, or not delivered, open a dispute before marking Complete and we keep
                  holding the money while we help.{' '}
                  <a
                    href="/payment"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-[#15803D] dark:text-[#4ADE80] underline"
                  >
                    Payment &amp; Buyer Protection
                  </a>
                </p>
                <p className="text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3]">
                  Enter M-Pesa PIN on your phone only. Bonlee or sellers will never ask for your PIN, OTP, or password.
                </p>
              </div>

              <label className="flex items-start gap-2.5 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-2.5 text-[11.5px] text-slate-700 dark:text-[#D4D4D4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreedBonleePolicies}
                  onChange={(e) => setAgreedBonleePolicies(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#15803D] shrink-0"
                />
                <span className="leading-snug">
                  I agree to Bonlee{' '}
                  <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline font-semibold">Terms</a>,{' '}
                  <a href="/delivery" target="_blank" rel="noopener noreferrer" className="underline font-semibold">Delivery</a>,{' '}
                  <a href="/returns" target="_blank" rel="noopener noreferrer" className="underline font-semibold">Returns</a>, and{' '}
                  <a href="/payment" target="_blank" rel="noopener noreferrer" className="underline font-semibold">Payment Policy</a>.
                  I understand Bonlee holds payment until I mark order Complete with no open dispute.
                </span>
              </label>

              <p className="px-2.5 text-[11px] text-slate-600 dark:text-[#B3B3B3] leading-snug">
                By placing this order, you agree to Bonlee Terms and Policies as updated and posted on bonlee.co.ke. Please read them regularly.
              </p>

              <label className="flex items-start gap-2.5 px-2.5 py-1 text-[11.5px] text-slate-600 dark:text-[#B3B3B3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={(e) => setMarketingOptIn(e.target.checked)}
                  className="mt-0.5 w-3.5 h-3.5 accent-[#15803D] shrink-0"
                />
                <span>Send me offers by SMS/WhatsApp/email (optional).</span>
              </label>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2.5 border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[13px] font-medium"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={
                    placing ||
                    !agreedBonleePolicies ||
                    (!deliverToValid &&
                      (deliveryMethodCode === 'pickup_station'
                        ? !selectedPickupStation
                        : !street.trim()))
                  }
                  onClick={handlePlaceOrder}
                  className="flex-1 py-2.5 px-5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 disabled:cursor-not-allowed text-black text-[13.5px] font-bold rounded-[6px]"
                >
                  {placing
                    ? 'Processing...'
                    : paymentMethod === 'mpesa_stk' || paymentMethod === 'mpesa_paybill'
                      ? `Pay ${formatKES(totalKES)} with M-Pesa`
                      : `Confirm & Place Order · ${formatKES(totalKES)}`}
                </button>
              </div>
              <p className="text-[11px] text-center text-slate-500 dark:text-[#A3A3A3] pt-0.5">
                Pay with M-Pesa | Money held until Complete | No extra delivery charges | Help WhatsApp{' '}
                <a href="https://wa.me/254111296955" target="_blank" rel="noopener noreferrer" className="underline font-semibold">
                  +254 111 296 955
                </a>
              </p>
            </div>
          )}
        </div>

        {/* Sticky Order Summary */}
        <aside className="lg:col-span-4 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 sticky top-4 text-[12px] shadow-xs dark:shadow-none">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2">
            <h3 className="text-[13px] font-bold text-slate-900 dark:text-white">Order Summary</h3>
            <span className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
              {enrichedItems.reduce((s, i) => s + i.cartItem.quantity, 0)} item(s)
            </span>
          </div>

          <div className="space-y-1.5">
            {appliedCoupon ? (
              <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#15803D] dark:text-[#4ADE80] bg-[#E6F4EA] dark:bg-[#15803D]/15 border border-[#15803D]/30 rounded-[6px] px-2.5 py-2">
                <span className="font-semibold">
                  {appliedCoupon.code} applied (
                  {appliedCoupon.discountType === 'percent'
                    ? `-${appliedCoupon.discountValue}%`
                    : `-${formatKES(appliedCoupon.discountValue)}`}
                  )
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirmAction({
                      title: 'Remove promo code?',
                      message: `Remove promo code "${appliedCoupon.code}" from this order?`,
                      confirmLabel: 'Remove',
                      destructive: true,
                    });
                    if (!ok) return;
                    setAppliedCoupon(null);
                    setCouponInput('');
                    setCouponError('');
                    sessionStorage.removeItem('adbay_active_coupon');
                  }}
                  className="underline font-bold cursor-pointer shrink-0"
                >
                  Remove
                </button>
              </div>
            ) : (
              <>
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-[#B3B3B3] absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value);
                        if (couponError) setCouponError('');
                      }}
                      placeholder="Promo code"
                      className="w-full h-8 pl-8 pr-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12px] uppercase focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="px-3 h-8 border border-[#15803D] bg-white hover:bg-[#E6F4EA] dark:bg-[#242424] text-[#15803D] dark:text-[#4ADE80] text-[11.5px] font-bold rounded-[6px] cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
                {couponError && (
                  <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                    {couponError}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-[#B3B3B3]">Subtotal</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{formatKES(subtotalKES)}</span>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-[#B3B3B3]">
                  {deliveryMethodCode === 'pickup_station' ? 'Pickup' : 'Delivery'} ({sellerGroups.length}{' '}
                  {sellerGroups.length === 1 ? 'shipment' : 'shipments'})
                </span>
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {hasDeliveryLocation ? (
                    deliveryFeeKES === 0 ? 'KSh 0 (Free)' : formatKES(deliveryFeeKES)
                  ) : (
                    <span className="text-slate-500 dark:text-[#B3B3B3] font-medium">Set location</span>
                  )}
                </span>
              </div>
              {hasDeliveryLocation && sellerGroups.length > 1 && (
                <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[5px] px-2 py-1 leading-snug tabular-nums">
                  {sellerGroups
                    .map((g, idx) =>
                      `${g.sellerName || `Seller ${idx + 1}`}: ${
                        g.deliveryFeeKES === 0 ? 'KSh 0 (Free)' : formatKES(g.deliveryFeeKES)
                      }`
                    )
                    .join(' + ')}{' '}
                  = <strong className="text-slate-900 dark:text-white">{formatKES(deliveryFeeKES)}</strong>
                </p>
              )}
            </div>
            {discountKES > 0 && appliedCoupon && (
              <div className="flex justify-between text-[#15803D] dark:text-[#4ADE80]">
                <span>
                  Promo ({appliedCoupon.code} ·{' '}
                  {appliedCoupon.discountType === 'percent'
                    ? `-${appliedCoupon.discountValue}%`
                    : `-${formatKES(appliedCoupon.discountValue)}`}
                  )
                </span>
                <span className="font-semibold tabular-nums">-{formatKES(discountKES)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-white/10 text-[13.5px] font-bold text-slate-900 dark:text-white">
              <span>{hasDeliveryLocation ? 'Total' : 'Total (excl. delivery)'}</span>
              <span className="tabular-nums text-[#15803D] dark:text-[#4ADE80]">{formatKES(displayedTotalKES)}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-center gap-2 text-[11px] text-slate-600 dark:text-[#B3B3B3]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
            <span>Pay with M-Pesa. Money held by Bonlee until you confirm delivery.</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
