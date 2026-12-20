import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Home,
  Lock,
  MapPin,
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
  mapCodeToLegacyDeliveryMethod,
} from '../lib/checkoutMath';
import { scoreAndSelectLogisticsCompany } from '../lib/logisticsEngine';
import { DEMO_COUPONS } from '../data/seedCatalog';
import { Address, Coupon, PaymentMethod, Product } from '../types/marketplace';
import type { DeliveryMethodCode } from '../types/logistics';
import { SeoHead } from '../components/common/SeoHead';
import {
  filterPickupStationsByTown,
  getTownsForCountyWithRoutes,
  getTownsWithStations,
} from '../data/kenyaLocations';
import { DELIVERY_COUNTIES, formatKES, getOrderModeSummary } from '../utils/format';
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
  { id: 1, title: 'Delivery & Address', subtitle: 'Contact, option & address' },
  { id: 2, title: 'Payment Method', subtitle: 'M-Pesa or Card' },
  { id: 3, title: 'Review & Place Order', subtitle: 'Confirm & pay' },
];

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
  const [customerPhone, setCustomerPhone] = useState(userProfile?.phone || '0712345678');
  const [contactWarnings, setContactWarnings] = useState<string[]>([]);
  const [confirmedContact, setConfirmedContact] = useState(false);

  const initialPref = useMemo(() => {
    try {
      const raw = sessionStorage.getItem('adbay_preferred_delivery');
      return raw ? (JSON.parse(raw) as { county?: string; town?: string; pickupPointId?: string }) : null;
    } catch {
      return null;
    }
  }, []);

  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('new');
  const [county, setCounty] = useState(initialPref?.county || 'Nairobi');
  const [town, setTown] = useState(initialPref?.town || 'CBD / City Centre');
  const [street, setStreet] = useState('');
  const [saveNewAddress, setSaveNewAddress] = useState(true);

  const [deliveryMethodCode, setDeliveryMethodCode] = useState<
    'home_delivery' | 'office_delivery' | 'pickup_station'
  >('home_delivery');
  const [officeDeliveryNote, setOfficeDeliveryNote] = useState('');
  const [selectedStationId, setSelectedStationId] = useState<string>(initialPref?.pickupPointId || '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    userProfile?.preferredPayment && userProfile.preferredPayment !== 'cod'
      ? userProfile.preferredPayment
      : 'mpesa_stk'
  );
  const [mpesaPhone, setMpesaPhone] = useState(userProfile?.phone || '0712345678');
  const [paybillRef, setPaybillRef] = useState('');
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig | null>(null);

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(() => {
    try {
      const raw = sessionStorage.getItem('adbay_active_coupon');
      return raw ? (JSON.parse(raw) as Coupon) : null;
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
    logisticsCompanyName?: string;
    gatewayMessage?: string;
    stkCheckoutId?: string;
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
      setCustomerPhone((prev) => prev || userProfile.phone || '0712345678');
      setMpesaPhone((prev) => (prev === '0712345678' ? userProfile.phone || '0712345678' : prev));
    }
    getDocs(collection(db, 'users', user.uid, 'addresses'))
      .then((snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Address, 'id'>) }));
        setSavedAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0];
        if (def) {
          setSelectedAddressId(def.id);
          setCounty(def.county);
          setTown(def.town);
          setStreet(def.street);
        }
      })
      .catch(() => {});
  }, [user, userProfile]);

  const speedTier = 'standard' as const;

  const approvedPickupStations = useMemo(
    () => pickupStations.filter((st) => st.active !== false && st.status === 'approved'),
    [pickupStations]
  );

  const countyTowns = useMemo(
    () => getTownsForCountyWithRoutes(county, approvedPickupStations),
    [county, approvedPickupStations]
  );

  const townPickupStations = useMemo(
    () => filterPickupStationsByTown(approvedPickupStations, county, town),
    [approvedPickupStations, county, town]
  );

  const countyPickupStations = useMemo(
    () => filterPickupStationsByTown(approvedPickupStations, county),
    [approvedPickupStations, county]
  );

  const countyPickupTowns = useMemo(
    () => getTownsWithStations(approvedPickupStations, county),
    [approvedPickupStations, county]
  );

  const visiblePickupStations = useMemo(() => {
    if (!town.trim()) return [];
    return townPickupStations;
  }, [town, townPickupStations]);

  useEffect(() => {
    if (visiblePickupStations.length === 0) {
      if (selectedStationId) setSelectedStationId('');
      return;
    }
    if (visiblePickupStations.some((p) => p.id === selectedStationId)) return;
    setSelectedStationId(visiblePickupStations[0].id);
  }, [visiblePickupStations, selectedStationId]);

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

  const homeDeliveryFeePreview = useMemo(() => {
    if (enrichedItems.length === 0) return settings.standardDeliveryFeeKES;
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
        coupon: null,
        deliveryMethod: 'standard',
        deliveryMethodCode: 'home_delivery',
        speedTier: 'standard',
        settings,
        pickupStation: null,
        deliveryZones,
        deliveryRates,
        useDynamicPricing: false,
        deliveryCounty: county,
        deliveryTown: town,
      }).deliveryFeeKES;
    } catch {
      return settings.standardDeliveryFeeKES;
    }
  }, [enrichedItems, productsByIdForMath, mathRates, settings, deliveryZones, deliveryRates, county, town]);

  const officeDeliveryFeePreview = useMemo(() => {
    if (enrichedItems.length === 0) return settings.standardDeliveryFeeKES;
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
        coupon: null,
        deliveryMethod: 'standard',
        deliveryMethodCode: 'office_delivery',
        speedTier: 'standard',
        settings,
        pickupStation: null,
        deliveryZones,
        deliveryRates,
        useDynamicPricing: false,
        deliveryCounty: county,
        deliveryTown: town,
      }).deliveryFeeKES;
    } catch {
      return settings.standardDeliveryFeeKES;
    }
  }, [enrichedItems, productsByIdForMath, mathRates, settings, deliveryZones, deliveryRates, county, town]);

  const pickupDeliveryFeePreview = useMemo(() => {
    const previewStation = selectedPickupStation || visiblePickupStations[0] || approvedPickupStations[0] || null;
    if (enrichedItems.length === 0) return (previewStation?.feeKES && previewStation.feeKES > 0 ? previewStation.feeKES : undefined) ?? settings.pickupBaseFeeKES ?? 120;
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
        coupon: null,
        deliveryMethod: 'pickup',
        deliveryMethodCode: 'pickup_station',
        speedTier: 'standard',
        settings,
        pickupStation: previewStation,
        deliveryZones,
        deliveryRates,
        useDynamicPricing: false,
        deliveryCounty: previewStation?.county || county,
        deliveryTown: previewStation?.town || town,
      }).deliveryFeeKES;
    } catch {
      return (previewStation?.feeKES && previewStation.feeKES > 0 ? previewStation.feeKES : undefined) ?? settings.pickupBaseFeeKES ?? 120;
    }
  }, [enrichedItems, productsByIdForMath, mathRates, settings, selectedPickupStation, visiblePickupStations, approvedPickupStations, deliveryZones, deliveryRates, county, town]);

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
  const deliveryFeeKES = breakdown.deliveryFeeKES;
  const discountKES = breakdown.discountKES;
  const totalKES = breakdown.totalKES;

  const resolvedAddressText = useMemo(() => {
    if (deliveryMethodCode === 'pickup_station' && selectedPickupStation) {
      return `${selectedPickupStation.name}, ${selectedPickupStation.town}, ${selectedPickupStation.county}`;
    }
    const baseStreet = street.trim();
    const noteSuffix =
      deliveryMethodCode === 'office_delivery' && officeDeliveryNote.trim()
        ? ` (${officeDeliveryNote.trim()})`
        : '';
    return `${baseStreet}${noteSuffix}, ${town.trim()}, ${county}`;
  }, [deliveryMethodCode, selectedPickupStation, street, officeDeliveryNote, town, county]);

  const deliveryMethodLabel =
    deliveryMethodCode === 'pickup_station'
      ? 'Pick-Up Station'
      : deliveryMethodCode === 'office_delivery'
        ? 'Office Delivery'
        : 'Home Delivery';

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'coupons'), where('code', '==', code), where('active', '==', true))
      );
      let found: Coupon | undefined = snap.docs[0]
        ? ({ id: snap.docs[0].id, ...(snap.docs[0].data() as Omit<Coupon, 'id'>) })
        : undefined;
      if (!found && usingDemoFallback) {
        found = DEMO_COUPONS.find((c) => c.code === code && c.active);
      }
      if (!found) {
        showToast('Invalid or expired coupon code', 'error');
        return;
      }
      if (subtotalKES < found.minSpendKES) {
        showToast(`Minimum spend of ${formatKES(found.minSpendKES)} required for ${code}`, 'error');
        return;
      }
      setAppliedCoupon(found);
      sessionStorage.setItem('adbay_active_coupon', JSON.stringify(found));
      setCouponInput('');
      showToast(`Coupon ${found.code} applied`);
    } catch {
      if (usingDemoFallback) {
        const demo = DEMO_COUPONS.find((c) => c.code === code);
        if (demo && subtotalKES >= demo.minSpendKES) {
          setAppliedCoupon(demo);
          sessionStorage.setItem('adbay_active_coupon', JSON.stringify(demo));
          setCouponInput('');
          showToast(`Coupon ${demo.code} applied`);
          return;
        }
      }
      showToast('Unable to verify coupon right now', 'error');
    }
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 text-center space-y-3 shadow-xs dark:shadow-none">
          <Lock className="w-8 h-8 text-[#15803D] dark:text-[#1DB954] mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Sign in to Complete Checkout</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Your shopping cart items are saved. Sign in to confirm your delivery address and pay securely.
          </p>
          <Link
            to="/auth"
            className="inline-block px-5 py-2.5 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px]"
          >
            Sign In / Register
          </Link>
        </div>
      </div>
    );
  }

  if (placedOrder) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10">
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
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-[#B3B3B3]">Delivery Option</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{placedMode.shippingModeLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-[#B3B3B3]">Pick Up / Collection</span>
                  <span className="font-semibold text-[#15803D] dark:text-[#1DB954]">{placedMode.pickupCollectionLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 dark:text-[#B3B3B3]">Payment Status</span>
                  <span className="font-semibold capitalize text-amber-600 dark:text-[#F59E0B]">
                    {placedOrder.paymentStatus.replace('_', ' ')}
                  </span>
                </div>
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
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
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
    if (!customerName.trim() || !customerEmail.trim() || customerPhone.trim().length < 9) {
      showToast('Enter your full name, email, and valid mobile phone number.', 'error');
      return false;
    }
    if (deliveryMethodCode !== 'pickup_station' && !street.trim()) {
      showToast(
        deliveryMethodCode === 'office_delivery'
          ? 'Enter your company name, building, floor, or suite for office delivery.'
          : 'Enter your estate, street, apartment, or nearest landmark for home delivery.',
        'error'
      );
      return false;
    }
    if (deliveryMethodCode === 'pickup_station' && approvedPickupStations.length > 0 && !selectedPickupStation) {
      showToast('Select a Pickup Station.', 'error');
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
    if (paymentMethod === 'cod') {
      showToast('Prepaid payment (M-Pesa or Card) is required.', 'error');
      return false;
    }
    if (paymentMethod === 'mpesa_stk' && mpesaPhone.trim().length < 9) {
      showToast('Enter a valid M-Pesa phone number.', 'error');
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
    if (!customerName.trim() || !customerPhone.trim() || (deliveryMethodCode !== 'pickup_station' && !street.trim())) {
      showToast('Please complete contact and delivery address details', 'error');
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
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
      const effectiveCounty = selectedPickupStation ? selectedPickupStation.county : county;
      const effectiveTown = selectedPickupStation ? selectedPickupStation.town : town;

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
        saveNewAddress:
          selectedAddressId === 'new' && saveNewAddress && street.trim().length >= 2
            ? {
                label: `${deliveryMethodCode === 'office_delivery' ? 'Office' : 'Home'}: ${town}`.slice(0, 60),
                town,
                street:
                  deliveryMethodCode === 'office_delivery' && officeDeliveryNote.trim()
                    ? `${street.trim()} (${officeDeliveryNote.trim()})`.slice(0, 200)
                    : street,
                isDefault: savedAddresses.length === 0,
              }
            : null,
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
        logisticsCompanyName: carrierCompany?.companyName || selectedPickupStation?.companyName || undefined,
        gatewayMessage,
        stkCheckoutId,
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
    <div className="px-3 sm:px-5 py-4">
      <SeoHead
        title="Checkout | adBay"
        description="Fast 3-step multi-seller checkout on adBay with Home Delivery, Office Delivery, or Pick-Up Station, M-Pesa STK Push, Paybill, or Mastercard/Visa cards."
      />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h1 className="text-base sm:text-[17px] font-bold text-slate-900 dark:text-white">Checkout</h1>
        <Link
          to="/cart"
          className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
        >
          ← Edit Shopping Cart
        </Link>
      </div>

      {/* 3-Step Stepper */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        {STEPS.map((s) => {
          const active = step === s.id;
          const done = step > s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => handleGoToStep(s.id)}
              className={`px-2.5 py-2 rounded-[7px] border text-left transition-colors flex items-center gap-2 ${
                active
                  ? 'bg-[#1DB954] text-black border-[#1DB954]'
                  : done
                    ? 'bg-[#1DB954]/10 text-[#15803D] dark:text-[#1DB954] border-[#1DB954]/30'
                    : 'bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-[10.5px] font-extrabold flex items-center justify-center shrink-0 ${
                  active
                    ? 'bg-black text-[#1DB954]'
                    : done
                      ? 'bg-[#1DB954] text-black'
                      : 'bg-slate-100 dark:bg-[#242424] text-slate-700 dark:text-white'
                }`}
              >
                {done ? <Check className="w-3 h-3" /> : s.id}
              </span>
              <span className="min-w-0">
                <span className="block text-[11.5px] font-bold truncate">{s.title}</span>
                <span
                  className={`hidden sm:block text-[10.5px] truncate ${
                    active ? 'text-black/75' : 'text-slate-500 dark:text-[#8E8E8E]'
                  }`}
                >
                  {s.subtitle}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-5 shadow-xs dark:shadow-none">
          {step === 1 && (
            <div className="space-y-4">
              {/* Contact */}
              <section className="space-y-2.5">
                <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white">1. Delivery Contact</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Full Name</label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#1DB954]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Email</label>
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => {
                        setCustomerEmail(e.target.value);
                        setContactWarnings([]);
                        setConfirmedContact(false);
                      }}
                      className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#1DB954]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Mobile Phone</label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => {
                        setCustomerPhone(e.target.value);
                        setContactWarnings([]);
                        setConfirmedContact(false);
                      }}
                      placeholder="0712 345 678"
                      className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#1DB954]"
                    />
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

              {/* Delivery Option: Home Delivery, Office Delivery, or Pick-Up Station */}
              <section className="space-y-2.5 pt-3.5 border-t border-slate-200 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>2. Delivery Option</span>
                  </h2>
                  <span className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954]">
                    Active: {deliveryMethodLabel}
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Delivery option"
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px] items-stretch"
                >
                  <label
                    className={`h-full p-3 rounded-[6px] border cursor-pointer flex flex-col justify-between gap-1.5 transition-colors ${
                      deliveryMethodCode === 'home_delivery'
                        ? 'border-[#1DB954] bg-[#9DFC03]/15 dark:bg-[#1DB954]/10 ring-1 ring-[#1DB954]/40'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] hover:border-slate-300 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="deliveryMethodCode"
                        value="home_delivery"
                        checked={deliveryMethodCode === 'home_delivery'}
                        onChange={() => setDeliveryMethodCode('home_delivery')}
                        className="mt-0.5 accent-[#1DB954]"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white text-[12.5px] flex items-center gap-1.5">
                          <Home className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                          <span>Home Delivery</span>
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] leading-snug mt-0.5">
                          Delivered directly to your residence, apartment, or gate.
                        </p>
                      </div>
                    </div>
                    <div className="pl-5 text-[12px] font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                      {formatKES(homeDeliveryFeePreview)}
                    </div>
                  </label>

                  <label
                    className={`h-full p-3 rounded-[6px] border cursor-pointer flex flex-col justify-between gap-1.5 transition-colors ${
                      deliveryMethodCode === 'office_delivery'
                        ? 'border-[#1DB954] bg-[#9DFC03]/15 dark:bg-[#1DB954]/10 ring-1 ring-[#1DB954]/40'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] hover:border-slate-300 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="deliveryMethodCode"
                        value="office_delivery"
                        checked={deliveryMethodCode === 'office_delivery'}
                        onChange={() => setDeliveryMethodCode('office_delivery')}
                        className="mt-0.5 accent-[#1DB954]"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white text-[12.5px] flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                          <span>Office Delivery</span>
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] leading-snug mt-0.5">
                          Delivered to your workplace, floor, or reception desk during business hours.
                        </p>
                      </div>
                    </div>
                    <div className="pl-5 text-[12px] font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                      {formatKES(officeDeliveryFeePreview)}
                    </div>
                  </label>

                  <label
                    className={`h-full p-3 rounded-[6px] border cursor-pointer flex flex-col justify-between gap-1.5 transition-colors ${
                      deliveryMethodCode === 'pickup_station'
                        ? 'border-[#1DB954] bg-[#9DFC03]/15 dark:bg-[#1DB954]/10 ring-1 ring-[#1DB954]/40'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] hover:border-slate-300 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="deliveryMethodCode"
                        value="pickup_station"
                        checked={deliveryMethodCode === 'pickup_station'}
                        onChange={() => setDeliveryMethodCode('pickup_station')}
                        className="mt-0.5 accent-[#1DB954]"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white text-[12.5px] flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                          <span>Pick-Up Station</span>
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] leading-snug mt-0.5">
                          Collect your prepaid parcel near you. No collection fee at the pickup station.
                        </p>
                      </div>
                    </div>
                    <div className="pl-5 text-[12px] font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                      {formatKES(pickupDeliveryFeePreview)} shipping · KES 0 at pickup
                    </div>
                  </label>
                </div>

                {/* Pickup Station selector strictly shown ONLY when deliveryMethodCode === 'pickup_station' */}
                {deliveryMethodCode === 'pickup_station' && (
                  <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 text-[12.5px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-slate-900 dark:text-white">
                        Select County, Town &amp; Picking Station
                      </p>
                      <span className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954]">
                        {visiblePickupStations.length}{' '}
                        {visiblePickupStations.length === 1 ? 'station' : 'stations'} in {town || county}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label
                          htmlFor="pickup-county-select"
                          className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1"
                        >
                          1. County
                        </label>
                        <select
                          id="pickup-county-select"
                          value={county}
                          onChange={(e) => {
                            const nextCounty = e.target.value;
                            const nextTowns = getTownsForCountyWithRoutes(nextCounty, approvedPickupStations);
                            const nextTownsWithStations = getTownsWithStations(approvedPickupStations, nextCounty);
                            const nextTown = nextTownsWithStations[0] || nextTowns[0] || '';
                            const nextStations = nextTown
                              ? filterPickupStationsByTown(approvedPickupStations, nextCounty, nextTown)
                              : [];
                            setCounty(nextCounty);
                            setTown(nextTown);
                            setSelectedStationId(nextStations[0]?.id || '');
                          }}
                          className="w-full h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]"
                        >
                          {DELIVERY_COUNTIES.filter((c) => c !== 'Nationwide').map((c) => {
                            const count = filterPickupStationsByTown(approvedPickupStations, c).length;
                            return (
                              <option key={c} value={c}>
                                {c}
                                {count > 0 ? ` (${count})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="pickup-town-select"
                          className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1"
                        >
                          2. Town
                        </label>
                        <select
                          id="pickup-town-select"
                          value={countyTowns.includes(town) ? town : ''}
                          onChange={(e) => {
                            const nextTown = e.target.value;
                            const nextStations = nextTown
                              ? filterPickupStationsByTown(approvedPickupStations, county, nextTown)
                              : [];
                            setTown(nextTown);
                            setSelectedStationId(nextStations[0]?.id || '');
                          }}
                          className="w-full h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]"
                        >
                          {!countyTowns.includes(town) && (
                            <option value="">{town.trim() ? `${town} (Custom)` : 'Select town...'}</option>
                          )}
                          {countyTowns.map((t) => {
                            const count = filterPickupStationsByTown(approvedPickupStations, county, t).length;
                            return (
                              <option key={t} value={t}>
                                {t}
                                {count > 0 ? ` (${count} ${count === 1 ? 'station' : 'stations'})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="pickup-station-select"
                          className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1"
                        >
                          3. Picking Station
                        </label>
                        <select
                          id="pickup-station-select"
                          disabled={visiblePickupStations.length === 0}
                          value={visiblePickupStations.some((st) => st.id === selectedStationId) ? selectedStationId : ''}
                          onChange={(e) => setSelectedStationId(e.target.value)}
                          className="w-full h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954] disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {visiblePickupStations.length === 0 ? (
                            <option value="">No stations in {town || county}</option>
                          ) : (
                            visiblePickupStations.map((st) => (
                              <option key={st.id} value={st.id}>
                                {st.name}
                                {st.feeKES > 0 ? ` — ${formatKES(st.feeKES)}` : ''}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    </div>

                    {selectedPickupStation && (
                      <div className="p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-[#1DB954]/50 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{selectedPickupStation.name}</span>
                          <span className="font-semibold text-[#15803D] dark:text-[#1DB954] shrink-0 text-[11px]">
                            KES 0 at pickup
                          </span>
                        </div>
                        <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                          {selectedPickupStation.town}, {selectedPickupStation.county}
                          {selectedPickupStation.areaNote ? ` · ${selectedPickupStation.areaNote}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-[#8E8E8E]">
                          {selectedPickupStation.operatingHours || 'Mon–Sat 8am–6pm'}
                          {selectedPickupStation.companyName ? ` · ${selectedPickupStation.companyName}` : ''}
                        </p>
                      </div>
                    )}

                    {visiblePickupStations.length === 0 && (
                      <div className="p-3 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 space-y-2">
                        <p className="text-slate-600 dark:text-[#B3B3B3]">
                          No picking station available in <strong>{town || county}</strong>.
                          {countyPickupTowns.length > 0
                            ? ` Choose a town in ${county} with an available station:`
                            : countyPickupStations.length === 0
                              ? ' Choose another county or switch to Home Delivery.'
                              : ' Choose another town or switch to Home Delivery.'}
                        </p>
                        {countyPickupTowns.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {countyPickupTowns.map((altTown) => (
                              <button
                                key={altTown}
                                type="button"
                                onClick={() => {
                                  const nextStations = filterPickupStationsByTown(approvedPickupStations, county, altTown);
                                  setTown(altTown);
                                  setSelectedStationId(nextStations[0]?.id || '');
                                }}
                                className="px-2.5 py-1 rounded-[5px] bg-[#1DB954]/10 hover:bg-[#1DB954]/20 text-[#15803D] dark:text-[#1DB954] text-[11.5px] font-semibold cursor-pointer"
                              >
                                {altTown}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Delivery Address */}
              <section className="space-y-2.5 pt-3.5 border-t border-slate-200 dark:border-white/10">
                <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                  <span>
                    3.{' '}
                    {deliveryMethodCode === 'pickup_station'
                      ? 'Selected Preset Pickup Address'
                      : deliveryMethodCode === 'office_delivery'
                        ? 'Office Delivery Address'
                        : 'Home Delivery Address'}
                  </span>
                </h2>

                {savedAddresses.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-stretch">
                    {savedAddresses.map((addr) => {
                      const isSavedPickup = /^pickup:/i.test(addr.label || '');
                      const isSavedOffice = !isSavedPickup && /\b(office|work|business|hq)\b/i.test(addr.label || '');
                      return (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() => {
                            setSelectedAddressId(addr.id);
                            setCounty(addr.county);
                            setTown(addr.town);
                            setStreet(addr.street);
                            if (isSavedPickup) {
                              setDeliveryMethodCode('pickup_station');
                              const match = approvedPickupStations.find(
                                (st) =>
                                  st.county === addr.county &&
                                  st.town === addr.town &&
                                  (addr.street.includes(st.stationCode) ||
                                    addr.label.toLowerCase().includes(st.name.toLowerCase()))
                              );
                              if (match) {
                                setSelectedStationId(match.id);
                              }
                            } else if (isSavedOffice) {
                              setDeliveryMethodCode('office_delivery');
                            } else if (deliveryMethodCode === 'pickup_station') {
                              setDeliveryMethodCode('home_delivery');
                            }
                          }}
                          className={`h-full flex flex-col justify-between p-2.5 text-left rounded-[6px] border text-[12.5px] ${
                            selectedAddressId === addr.id
                              ? 'border-[#1DB954] bg-[#1DB954]/10'
                              : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] hover:border-slate-300 dark:hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">{addr.label}</p>
                            {isSavedPickup ? (
                              <span className="shrink-0 text-[10.5px] font-semibold text-[#15803D] dark:text-[#1DB954]">
                                Preset Station
                              </span>
                            ) : isSavedOffice ? (
                              <span className="shrink-0 text-[10.5px] font-semibold text-[#15803D] dark:text-[#1DB954]">
                                Office
                              </span>
                            ) : null}
                          </div>
                          <p className="text-slate-600 dark:text-[#B3B3B3] truncate">
                            {addr.street}, {addr.town} · {addr.county}
                          </p>
                        </button>
                      );
                    })}
                    {deliveryMethodCode !== 'pickup_station' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAddressId('new');
                          setStreet('');
                        }}
                        className={`h-full flex items-center p-2.5 text-left rounded-[6px] border text-[12.5px] ${
                          selectedAddressId === 'new'
                            ? 'border-[#1DB954] bg-[#1DB954]/10'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]'
                        }`}
                      >
                        <p className="font-semibold text-[#15803D] dark:text-[#1DB954]">+ Enter Different Address</p>
                      </button>
                    )}
                  </div>
                )}

                {deliveryMethodCode === 'pickup_station' ? (
                  <div className="p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px] flex flex-wrap items-center justify-between gap-3">
                    {selectedPickupStation ? (
                      <>
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-bold text-slate-900 dark:text-white">
                            {selectedPickupStation.name} ({selectedPickupStation.stationCode})
                          </p>
                          <p className="text-slate-600 dark:text-[#B3B3B3]">
                            {selectedPickupStation.address}, {selectedPickupStation.town}, {selectedPickupStation.county}
                          </p>
                          <p className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954]">
                            Preset Pickup Address · KES 0 at pickup (Prepaid)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const el = document.getElementById('pickup-county-select');
                            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            el?.focus();
                          }}
                          className="px-3 py-1.5 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-800 dark:text-white text-[11.5px] font-semibold hover:border-[#1DB954]"
                        >
                          Change Preset Station
                        </button>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        <p className="text-slate-600 dark:text-[#B3B3B3]">
                          Select a preset pickup station from County → Town → Picking Station above.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            const el = document.getElementById('pickup-county-select');
                            el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            el?.focus();
                          }}
                          className="px-3 py-1.5 rounded-[6px] bg-[#1DB954] text-black text-[11.5px] font-bold"
                        >
                          Choose Station
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
                    <div>
                      <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">County / Region</label>
                      <select
                        value={county}
                        onChange={(e) => {
                          const nextCounty = e.target.value;
                          const nextTowns = getTownsForCountyWithRoutes(nextCounty, approvedPickupStations);
                          const nextTown = nextTowns[0] || '';
                          const nextStations = nextTown
                            ? filterPickupStationsByTown(approvedPickupStations, nextCounty, nextTown)
                            : [];
                          setCounty(nextCounty);
                          setTown(nextTown);
                          setSelectedStationId(nextStations[0]?.id || '');
                        }}
                        className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#1DB954]"
                      >
                        {DELIVERY_COUNTIES.filter((c) => c !== 'Nationwide').map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Town / Estate</label>
                      <input
                        type="text"
                        list="checkout-town-options"
                        value={town}
                        onChange={(e) => setTown(e.target.value)}
                        placeholder="Select or type town / estate"
                        className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#1DB954]"
                      />
                      <datalist id="checkout-town-options">
                        {countyTowns.map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                        {deliveryMethodCode === 'office_delivery'
                          ? 'Company / Building / Floor *'
                          : 'Street / Building / Apartment *'}
                      </label>
                      <input
                        type="text"
                        value={street}
                        onChange={(e) => setStreet(e.target.value)}
                        placeholder={
                          deliveryMethodCode === 'office_delivery'
                            ? 'Company name, building, floor, or suite'
                            : 'Estate, apartment, house no., or landmark'
                        }
                        className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#1DB954]"
                      />
                    </div>
                    {deliveryMethodCode === 'office_delivery' && (
                      <div className="sm:col-span-3">
                        <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                          Office Hours / Reception Instructions (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={officeDeliveryNote}
                          onChange={(e) => setOfficeDeliveryNote(e.target.value)}
                          placeholder="e.g. Mon–Fri 8am–5pm, leave at ground floor reception"
                          className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#1DB954]"
                        />
                      </div>
                    )}
                  </div>
                )}

                {selectedAddressId === 'new' && deliveryMethodCode !== 'pickup_station' && (
                  <label className="flex items-center gap-2 text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                    <input
                      type="checkbox"
                      checked={saveNewAddress}
                      onChange={(e) => setSaveNewAddress(e.target.checked)}
                      className="accent-[#1DB954]"
                    />
                    <span>Save this address for faster future checkouts</span>
                  </label>
                )}
              </section>

              <div className="pt-1.5 flex justify-end">
                <button
                  type="button"
                  disabled={contactWarnings.length > 0 && !confirmedContact}
                  onClick={() => handleGoToStep(2)}
                  className="px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-[12.5px] font-bold rounded-[6px] inline-flex items-center gap-1.5"
                >
                  <span>Continue to Payment</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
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
                      <label className="block text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                        M-Pesa Phone Number (Prompt sent immediately on confirmation)
                      </label>
                      <input
                        type="tel"
                        value={mpesaPhone}
                        onChange={(e) => setMpesaPhone(e.target.value)}
                        placeholder="0712345678"
                        className="w-full max-w-xs h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white"
                      />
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
                        , Account <span className="font-mono font-bold text-slate-900 dark:text-white">ADBAY</span>, then enter your M-Pesa receipt code:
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
                    <p className="mt-2 pl-6 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                      Supports Mastercard, Visa, and international Credit or Debit cards via encrypted 3DS checkout.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[13px] font-medium"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => handleGoToStep(3)}
                  className="px-6 py-2.5 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13.5px] font-bold rounded-[6px] inline-flex items-center gap-1.5"
                >
                  <span>Review &amp; Confirm</span>
                  <ChevronRight className="w-4 h-4" />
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
                    {customerName} · {customerPhone}
                  </p>
                  <p className="text-slate-600 dark:text-[#B3B3B3]">{resolvedAddressText}</p>
                  {selectedPickupStation && (
                    <p className="text-[#15803D] dark:text-[#1DB954] font-semibold mt-0.5">
                      Pick-Up Station: {selectedPickupStation.name} ({selectedPickupStation.town})
                    </p>
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">Delivery Option &amp; Payment</span>
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
                    >
                      Switch Option
                    </button>
                  </div>
                  <p className="text-slate-700 dark:text-[#D4D4D4] font-medium">
                    Option:{' '}
                    <span className="font-bold text-slate-900 dark:text-white">{deliveryMethodLabel}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(
                      [
                        { code: 'home_delivery', label: 'Home' },
                        { code: 'office_delivery', label: 'Office' },
                        { code: 'pickup_station', label: 'Pick-Up Station' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          setDeliveryMethodCode(opt.code);
                          const hasValidStation = approvedPickupStations.some(
                            (st) => st.id === selectedStationId
                          );
                          if (opt.code === 'pickup_station' && !hasValidStation) {
                            setStep(1);
                          } else if (opt.code !== 'pickup_station' && !street.trim()) {
                            setStep(1);
                          }
                        }}
                        className={`px-2 py-0.5 rounded-[5px] text-[10.5px] font-semibold border transition-colors ${
                          deliveryMethodCode === opt.code
                            ? 'border-[#1DB954] bg-[#9DFC03]/20 text-[#15803D] dark:text-[#1DB954]'
                            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] hover:border-[#1DB954]/50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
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
                        ? `M-Pesa STK (${mpesaPhone})`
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
                        <span>Shipment from {g.sellerName}</span>
                      </span>
                      <span className="tabular-nums text-slate-600 dark:text-[#B3B3B3]">
                        Delivery: {formatKES(g.deliveryFeeKES)}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200/70 dark:divide-white/10">
                      {g.items.map((it) => (
                        <div
                          key={`${it.productId}-${it.selectedVariation}`}
                          className="flex justify-between items-center py-1.5 first:pt-0 last:pb-0 text-slate-600 dark:text-[#B3B3B3]"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0 pr-3">
                            <span className="truncate font-medium text-slate-900 dark:text-white">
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

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2.5 border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[13px] font-medium"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={placing}
                  onClick={handlePlaceOrder}
                  className="flex-1 py-2.5 px-5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-[13.5px] font-bold rounded-[6px]"
                >
                  {placing ? 'Processing Order...' : `Confirm & Place Order · ${formatKES(totalKES)}`}
                </button>
              </div>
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
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-[#B3B3B3] absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Promo code"
                  className="w-full h-8 pl-8 pr-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12px] uppercase focus:outline-none focus:border-[#1DB954]"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="px-3 h-8 border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white text-[11.5px] font-semibold rounded-[6px]"
              >
                Apply
              </button>
            </div>
            {appliedCoupon && (
              <div className="flex items-center justify-between text-[11.5px] text-[#15803D] dark:text-[#1DB954] bg-[#1DB954]/10 border border-[#1DB954]/30 rounded-[6px] px-2.5 py-1.5">
                <span className="font-semibold">Coupon {appliedCoupon.code} applied</span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirmAction({
                      title: 'Remove Promo Coupon',
                      message: `Remove coupon code ${appliedCoupon.code} from this order?`,
                      confirmLabel: 'Remove Coupon',
                      destructive: true,
                    });
                    if (!ok) return;
                    setAppliedCoupon(null);
                    sessionStorage.removeItem('adbay_active_coupon');
                  }}
                  className="underline font-medium"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-[#B3B3B3]">Items Subtotal</span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{formatKES(subtotalKES)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-600 dark:text-[#B3B3B3]">Delivery Mode</span>
              <span className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <span>{deliveryMethodLabel}</span>
                {step !== 1 && (
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-[10.5px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
                  >
                    Switch
                  </button>
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-[#B3B3B3]">
                Delivery ({sellerGroups.length} {sellerGroups.length === 1 ? 'shipment' : 'shipments'})
              </span>
              <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatKES(deliveryFeeKES)}
              </span>
            </div>
            {deliveryMethodCode === 'pickup_station' && (
              <div className="flex justify-between text-[#15803D] dark:text-[#1DB954]">
                <span>Station Collection Fee</span>
                <span className="font-semibold tabular-nums">KES 0 (Prepaid)</span>
              </div>
            )}
            {discountKES > 0 && (
              <div className="flex justify-between text-[#15803D] dark:text-[#1DB954]">
                <span>Coupon Discount</span>
                <span className="font-semibold tabular-nums">-{formatKES(discountKES)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-white/10 text-[13.5px] font-bold text-slate-900 dark:text-white">
              <span>Grand Total</span>
              <span className="tabular-nums text-[#15803D] dark:text-[#1DB954]">{formatKES(totalKES)}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#B3B3B3]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span>Price + shipping prepaid online. No collection fee at pickup stations.</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
