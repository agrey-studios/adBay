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
import { KENYA_COUNTIES } from '../data/kenyaLocations';
import { Address, Coupon, PaymentMethod, Product } from '../types/marketplace';
import type { DeliveryMethodCode } from '../types/logistics';
import { SeoHead } from '../components/common/SeoHead';
import { DeliverToSelection, DeliverToSelector } from '../components/delivery/DeliverToSelector';
import { CheckoutSellerDeliveryOptions } from '../components/delivery/CheckoutSellerDeliveryOptions';
import {
  computeMultiSellerDeliverySummary,
  getAvailableDeliveryOptionsForGroup,
  resolveSellerDeliveryConfig,
  SellerGroupDeliverySelection,
} from '../lib/checkoutDeliveryOptions';
import {
  formatOrderDestinationSummary,
  loadDeliveryPreference,
} from '../utils/deliveryPreference';
import { formatKES, getOrderModeSummary } from '../utils/format';
import { maskEmail, maskPhone } from '../utils/privacy';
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
  const [saveNewAddress, setSaveNewAddress] = useState(false);
  const [areaEstate, setAreaEstate] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [groupSelections, setGroupSelections] = useState<Record<string, SellerGroupDeliverySelection>>({});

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

  // Build per-seller 4-option delivery catalog based on seller/admin settings & product overrides
  const sellerDeliveryGroups = useMemo(() => {
    const bySeller = new Map<
      string,
      {
        sellerId: string;
        sellerName: string;
        subtotalKES: number;
        products: Array<{ product: Product; quantity: number }>;
        courierFeeKES: number;
      }
    >();
    for (const { cartItem, product } of enrichedItems) {
      const existing = bySeller.get(product.sellerId);
      const lineSub = product.priceKES * cartItem.quantity;
      if (!existing) {
        const grp = sellerGroups.find((g) => g.sellerId === product.sellerId);
        bySeller.set(product.sellerId, {
          sellerId: product.sellerId,
          sellerName: product.sellerName,
          subtotalKES: lineSub,
          products: [{ product, quantity: cartItem.quantity }],
          courierFeeKES: grp?.deliveryFeeKES ?? breakdown.deliveryFeeKES,
        });
      } else {
        existing.subtotalKES += lineSub;
        existing.products.push({ product, quantity: cartItem.quantity });
      }
    }

    const activeTown = selectedPickupStation ? selectedPickupStation.town : town;
    const activeCounty = selectedPickupStation ? selectedPickupStation.county : county;

    return Array.from(bySeller.values()).map((grp) => {
      const store = stores.find((s) => s.id === grp.sellerId || s.ownerId === grp.sellerId) || null;
      const cfg = resolveSellerDeliveryConfig(null, store);
      const options = getAvailableDeliveryOptionsForGroup({
        sellerId: grp.sellerId,
        sellerName: grp.sellerName,
        subtotalKES: grp.subtotalKES,
        products: grp.products,
        store,
        courierFeeKES: grp.courierFeeKES,
        courierEtaText: breakdown.matchedRouteZoneEstimatedEta || '',
        courierName: selectedCompany?.companyName || smartAllocationPreview.selectedCompany?.companyName,
        pickupStationFeeKES: Math.max(0, Number(settings.pickupBaseFeeKES ?? 0)),
        pickupStationAvailable: approvedPickupStations.length > 0,
        pickupStationEtaText: '',
        settings,
        buyerTown: activeTown,
        buyerCounty: activeCounty,
        pickupStationsEnabled: approvedPickupStations.length > 0,
      });
      return {
        ...grp,
        store,
        config: cfg,
        options,
        selection: groupSelections[grp.sellerId] || { option: null },
      };
    });
  }, [
    enrichedItems,
    sellerGroups,
    breakdown.deliveryFeeKES,
    breakdown.matchedRouteZoneEstimatedEta,
    stores,
    selectedPickupStation,
    town,
    county,
    selectedCompany,
    smartAllocationPreview.selectedCompany,
    settings,
    approvedPickupStations.length,
    groupSelections,
  ]);

  const multiDeliverySummary = useMemo(
    () =>
      computeMultiSellerDeliverySummary(
        sellerDeliveryGroups.map((g) => ({
          sellerId: g.sellerId,
          sellerName: g.sellerName,
          selection: g.selection,
          options: g.options,
        })),
        {
          fullName: customerName,
          phone: customerPhone,
          county,
          town,
          areaEstate,
          streetBuilding: street,
          notes: deliveryNotes,
        }
      ),
    [sellerDeliveryGroups, customerName, customerPhone, county, town, areaEstate, street, deliveryNotes]
  );

  const deliveryFeeKES = multiDeliverySummary.hasAnySelection
    ? multiDeliverySummary.totalDeliveryFeeKES
    : breakdown.deliveryFeeKES;
  const totalKES = Math.max(0, subtotalKES - discountKES + deliveryFeeKES);
  const hasDeliveryLocation = multiDeliverySummary.hasAnySelection
    ? multiDeliverySummary.allValid
    : deliverToValid ||
      (deliveryMethodCode === 'pickup_station'
        ? Boolean(selectedPickupStation)
        : Boolean(street.trim()));
  const displayedTotalKES = hasDeliveryLocation
    ? totalKES
    : Math.max(0, subtotalKES - discountKES);
  const needsAddressForm = multiDeliverySummary.requiresAddress;

  const resolvedAddressText = useMemo(() => {
    const allPickupFromSeller =
      multiDeliverySummary.hasAnySelection &&
      multiDeliverySummary.groupFees.every((g) => g.optionCode === 'seller_pickup');
    if (allPickupFromSeller) {
      const areas = sellerDeliveryGroups
        .map((g) => g.config.pickupArea || 'Seller location')
        .filter(Boolean);
      return `Pickup from Seller (${Array.from(new Set(areas)).join(', ')})`;
    }
    if (deliveryMethodCode === 'pickup_station' && selectedPickupStation) {
      return `${selectedPickupStation.name}, ${selectedPickupStation.town}, ${selectedPickupStation.county}`;
    }
    const baseStreet = [areaEstate.trim(), street.trim()].filter(Boolean).join(', ');
    const noteSuffix =
      deliveryNotes.trim()
        ? ` (Note: ${deliveryNotes.trim()})`
        : deliveryMethodCode === 'office_delivery' && officeDeliveryNote.trim()
          ? ` (${officeDeliveryNote.trim()})`
          : '';
    return `${baseStreet}${noteSuffix}, ${town.trim()}, ${county}`;
  }, [
    multiDeliverySummary,
    sellerDeliveryGroups,
    deliveryMethodCode,
    selectedPickupStation,
    areaEstate,
    street,
    deliveryNotes,
    officeDeliveryNote,
    town,
    county,
  ]);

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
    if (!customerName.trim() || !customerEmail.trim() || customerPhone.trim().length < 9) {
      showToast('Enter your full name, email, and valid mobile phone number.', 'error');
      return false;
    }
    if (!multiDeliverySummary.allValid) {
      showToast(
        multiDeliverySummary.firstError || 'Please select a valid delivery option for every seller.',
        'error'
      );
      return false;
    }
    if (needsAddressForm && (!town.trim() || (!areaEstate.trim() && !street.trim()))) {
      showToast('Enter your Town/City and Area/Estate or Street/Building.', 'error');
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
    if (paymentMethod === 'cod' && !multiDeliverySummary.allCodEligible) {
      showToast('Cash on Delivery is only available when enabled by the seller for eligible options.', 'error');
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
    if (!multiDeliverySummary.allValid) {
      showToast(
        multiDeliverySummary.firstError || 'Please complete delivery selection and address details',
        'error'
      );
      setStep(1);
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      showToast('Please complete contact details', 'error');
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
      const allSellerPickup =
        multiDeliverySummary.hasAnySelection &&
        multiDeliverySummary.groupFees.every((g) => g.optionCode === 'seller_pickup');
      const matchedCountyFromTown = town.trim()
        ? KENYA_COUNTIES.find((c) => town.trim().toLowerCase().includes(c.toLowerCase())) ||
          KENYA_COUNTIES.find((c) => c.toLowerCase() === town.trim().toLowerCase()) ||
          ''
        : '';
      const pickupLocationFallback = allSellerPickup
        ? sellerDeliveryGroups
            .map((g) => g.config.pickupArea || g.store?.location || '')
            .find((v) => v.trim().length >= 2) || 'Seller Pickup'
        : '';
      const matchedCountyFromPickup = pickupLocationFallback
        ? KENYA_COUNTIES.find((c) => pickupLocationFallback.toLowerCase().includes(c.toLowerCase())) || ''
        : '';
      const effectiveCounty = (
        selectedPickupStation?.county ||
        county.trim() ||
        matchedCountyFromTown ||
        town.trim() ||
        matchedCountyFromPickup ||
        pickupLocationFallback
      ).slice(0, 60);
      const effectiveTown = (
        selectedPickupStation?.town ||
        town.trim() ||
        pickupLocationFallback ||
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
        pickupPointCode: selectedPickupStation?.stationCode,
        deliveryAddressText: resolvedAddressText,
        deliveryCounty: effectiveCounty,
        deliveryTown: effectiveTown,
        logisticsCompanyName: carrierCompany?.companyName || selectedPickupStation?.companyName || undefined,
        gatewayMessage,
        stkCheckoutId,
        deliveryOptionLabels: multiDeliverySummary.groupFees.map((g) => {
          const st = stores.find((s) => s.id === g.sellerId || s.ownerId === g.sellerId);
          return {
            sellerId: g.sellerId,
            sellerName: g.sellerName,
            optionLabel: g.optionLabel,
            feeKES: g.feeKES,
            isToBeConfirmed: g.isToBeConfirmed,
            etaText: g.etaText,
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
        title="Checkout | adBay"
        description="Fast 3-step multi-seller checkout on adBay with Home Delivery, Office Delivery, or Pick-Up Station, M-Pesa STK Push, Paybill, or Mastercard/Visa cards."
      />

      <div className="flex flex-wrap items-center justify-between gap-[7px] mb-[7px]">
        <h1 className="text-base sm:text-[17px] font-bold text-slate-900 dark:text-white">Checkout</h1>
        <Link
          to="/cart"
          className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
        >
          ← Edit Shopping Cart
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
                        {maskPhone(customerPhone)}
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

              {/* Per-Seller Delivery Option Selection (Pickup from Seller, Courier, Pickup Station) */}
              <section className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>2. Select Delivery Option{sellerDeliveryGroups.length > 1 ? ' (per Seller)' : ''}</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('checkout-deliver-to');
                      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline cursor-pointer"
                  >
                    Switch Option ↑
                  </button>
                </div>

                <div className="space-y-2.5">
                  {sellerDeliveryGroups.map((grp) => (
                    <CheckoutSellerDeliveryOptions
                      key={grp.sellerId}
                      sellerId={grp.sellerId}
                      sellerName={grp.sellerName}
                      options={grp.options}
                      selection={grp.selection}
                      pickupStations={approvedPickupStations}
                      isMultiSeller={sellerDeliveryGroups.length > 1}
                      onChange={(nextSel) => {
                        setGroupSelections((prev) => ({ ...prev, [grp.sellerId]: nextSel }));
                        if (nextSel.option === 'pickup_station') {
                          setDeliveryMethodCode('pickup_station');
                          if (nextSel.stationId) {
                            setSelectedStationId(nextSel.stationId);
                            const st = approvedPickupStations.find((s) => s.id === nextSel.stationId);
                            if (st) {
                              setCounty(st.county);
                              setTown(st.town);
                            }
                          }
                        } else if (nextSel.option === 'courier_delivery') {
                          setDeliveryMethodCode('home_delivery');
                          setSelectedStationId('');
                        }
                      }}
                    />
                  ))}
                </div>

                {/* Address form shown ONLY when a selected delivery option needs an address */}
                {needsAddressForm && (
                  <div className="rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-3 space-y-2.5 text-[12px]">
                    <p className="font-bold text-slate-900 dark:text-white text-[12.5px]">
                      Delivery Address Details
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-0.5">
                          Full Name *
                        </label>
                        <input
                          type="text"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Full name"
                          className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-0.5">
                          Phone / WhatsApp (+254) *
                        </label>
                        <input
                          type="tel"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="+254 712 345 678"
                          className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-0.5">
                          Town / City *
                        </label>
                        <input
                          type="text"
                          value={town}
                          onChange={(e) => setTown(e.target.value)}
                          placeholder="e.g. Nairobi, Kiambu, Kisumu"
                          className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-0.5">
                          Area / Estate *
                        </label>
                        <input
                          type="text"
                          value={areaEstate}
                          onChange={(e) => setAreaEstate(e.target.value)}
                          placeholder="e.g. Kilimani, Kileleshwa"
                          className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-0.5">
                          Street / Building / Landmark
                        </label>
                        <input
                          type="text"
                          value={street}
                          onChange={(e) => setStreet(e.target.value)}
                          placeholder="e.g. Rose Avenue, Apt 4B near Yaya Centre"
                          className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-0.5">
                          Delivery Notes (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={140}
                          value={deliveryNotes}
                          onChange={(e) => setDeliveryNotes(e.target.value)}
                          placeholder="Gate code, call on arrival, leave at reception..."
                          className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-[11.5px] text-slate-700 dark:text-[#D4D4D4] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveNewAddress}
                        onChange={(e) => setSaveNewAddress(e.target.checked)}
                        className="accent-[#1DB954]"
                      />
                      <span>Save address to my account</span>
                    </label>
                    <p className="text-[10.5px] text-slate-500 dark:text-[#A3A3A3]">
                      Your exact address is private and shared only with the seller for this order after confirmation.
                    </p>
                  </div>
                )}

                <div className="rounded-[6px] bg-[#E6F4EA]/50 dark:bg-[#15803D]/10 border border-[#15803D]/30 p-2 text-[11.5px] text-slate-900 dark:text-white flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {deliveryMethodCode === 'pickup_station'
                      ? 'Selected Preset Pickup Address'
                      : deliveryMethodCode === 'office_delivery'
                        ? 'Office Delivery Address'
                        : 'Home Delivery Address'}
                  </span>
                  <span className="text-slate-700 dark:text-[#D4D4D4] truncate">
                    {multiDeliverySummary.hasAnySelection ? resolvedAddressText : 'Select a delivery option above'}
                  </span>
                </div>

                {deliveryMethodCode === 'office_delivery' && needsAddressForm && (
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
              </section>

              {!multiDeliverySummary.allValid && (
                <p className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-[6px] px-2.5 py-1.5 text-center">
                  {multiDeliverySummary.firstError || 'Please select a delivery option to continue'}
                </p>
              )}
              <div className="pt-1.5 flex justify-end">
                <button
                  type="button"
                  disabled={
                    (contactWarnings.length > 0 && !confirmedContact) ||
                    !multiDeliverySummary.allValid
                  }
                  onClick={() => handleGoToStep(2)}
                  className="px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 disabled:cursor-not-allowed text-black text-[12.5px] font-bold rounded-[6px] inline-flex items-center gap-1.5"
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
                    <p className="mt-1.5 pl-6 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                      Mastercard, Visa, credit &amp; debit cards.
                    </p>
                  )}
                </div>

                {multiDeliverySummary.allCodEligible && (
                  <div
                    className={`border rounded-[6px] p-3.5 ${
                      paymentMethod === 'cod'
                        ? 'border-[#1DB954] bg-[#1DB954]/10'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]'
                    }`}
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          checked={paymentMethod === 'cod'}
                          onChange={() => setPaymentMethod('cod')}
                          className="accent-[#1DB954]"
                        />
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Cash / Pay on Delivery
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-[#15803D] dark:text-[#4ADE80]">
                        Enabled by seller
                      </span>
                    </label>
                    {paymentMethod === 'cod' && (
                      <p className="mt-1.5 pl-6 text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                        Pay directly to the seller upon pickup or delivery.
                      </p>
                    )}
                  </div>
                )}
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
                    {customerName} · {maskPhone(customerPhone)}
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
                      onClick={() => {
                        const el = document.getElementById('checkout-deliver-to');
                        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline cursor-pointer"
                    >
                      Switch Option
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
                      {hasDeliveryLocation && (
                        <span className="tabular-nums text-slate-600 dark:text-[#B3B3B3]">
                          Delivery: {formatKES(g.deliveryFeeKES)}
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
                  disabled={
                    placing ||
                    (!deliverToValid &&
                      (deliveryMethodCode === 'pickup_station'
                        ? !selectedPickupStation
                        : !street.trim()))
                  }
                  onClick={handlePlaceOrder}
                  className="flex-1 py-2.5 px-5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 disabled:cursor-not-allowed text-black text-[13.5px] font-bold rounded-[6px]"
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
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-[#B3B3B3]">
                  Delivery ({sellerGroups.length} {sellerGroups.length === 1 ? 'shipment' : 'shipments'})
                </span>
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {hasDeliveryLocation ? (
                    multiDeliverySummary.hasToBeConfirmed
                      ? `${formatKES(deliveryFeeKES)} + TBC`
                      : deliveryFeeKES === 0
                        ? 'FREE'
                        : formatKES(deliveryFeeKES)
                  ) : (
                    <span className="text-slate-500 dark:text-[#B3B3B3] font-medium">Set pickup location</span>
                  )}
                </span>
              </div>
              {hasDeliveryLocation && multiDeliverySummary.groupFees.length > 1 && (
                <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[5px] px-2 py-1 leading-snug tabular-nums">
                  Delivery: {multiDeliverySummary.groupFees.length} shipments -{' '}
                  {multiDeliverySummary.groupFees
                    .map((g, idx) =>
                      `${g.sellerName || `Seller ${idx + 1}`} (${g.optionLabel}): ${
                        g.isToBeConfirmed ? 'TBC' : g.feeKES === 0 ? 'FREE' : formatKES(g.feeKES)
                      }`
                    )
                    .join(' + ')}{' '}
                  = <strong className="text-slate-900 dark:text-white">{formatKES(deliveryFeeKES)}</strong>
                </p>
              )}
            </div>
            {deliveryMethodCode === 'pickup_station' && hasDeliveryLocation && (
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
              <span>{hasDeliveryLocation ? 'Grand Total' : 'Total (excl. delivery)'}</span>
              <span className="tabular-nums text-[#15803D] dark:text-[#1DB954]">{formatKES(displayedTotalKES)}</span>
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
