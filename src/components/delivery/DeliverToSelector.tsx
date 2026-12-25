import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Home,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  Store,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useMarketplace } from '../../context/MarketplaceContext';
import { Address } from '../../types/marketplace';
import type { PickupStation } from '../../types/logistics';
import { DELIVERY_COUNTIES, formatKES } from '../../utils/format';
import { maskPhone } from '../../utils/privacy';
import {
  getCanonicalTown,
  isValidDeliveryLocation,
  KENYA_COUNTY_TOWNS,
  normalizeDeliveryCounty,
} from '../../data/kenyaLocations';
import { DeliveryLocationCascade } from '../common/DeliveryLocationCascade';
import {
  classifyAddressType,
  computeFeeForDeliveryOption,
  DELIVERY_PREF_EVENT,
  DeliverToMode,
  getDeliveryEtaText,
  isStationFull,
  loadDeliveryPreference,
  loadGuestAddresses,
  resetDeliveryPreference,
  saveDeliveryPreference,
  saveGuestAddresses,
} from '../../utils/deliveryPreference';
import type { CanonicalProductRef } from '../../lib/checkoutMath';

export interface DeliverToSelection {
  method: DeliverToMode | null;
  address: Address | null;
  station: PickupStation | null;
  county: string;
  town: string;
  street: string;
  deliveryFeeKES: number;
  etaText: string;
  isValid: boolean;
}

interface DeliverToSelectorProps {
  /** 'wide' = Checkout desktop 1 row of 3 cards. 'compact' = Cart aside / Product panel. */
  layout?: 'wide' | 'compact';
  /** Items used to compute real delivery fees from Delivery Rates. */
  items?: Array<{ productId: string; quantity: number; selectedVariation?: string }>;
  /** Optional explicit products map for fee math (falls back to marketplace products). */
  productsById?: Map<string, CanonicalProductRef>;
  /** Optional controlled override callbacks so parent stays strictly in sync. */
  onChange?: (selection: DeliverToSelection) => void;
  /** Optional heading text override (defaults to "Deliver this to:") */
  heading?: string;
  /** 'cards' = 3 selectable cards (default). 'dropdown' = compact select menu. */
  variant?: 'cards' | 'dropdown';
  /** Privacy mode for Cart: hide full street address and show only town/area + fee with a Change button. */
  privacySummaryOnly?: boolean;
}

function buildStreetString(estateStreet: string, unitNumber: string): string {
  const s = estateStreet.trim();
  const u = unitNumber.trim();
  if (s && u) return `${s}, ${u}`.slice(0, 200);
  return (s || u).slice(0, 200);
}

function formatShortAddressLine(addr: Address | null): string {
  if (!addr) return '';
  const area = [addr.town, addr.county].filter(Boolean).join(', ');
  return area || addr.street || '';
}

function formatFullAddressRow(addr: Address): string {
  const typeLabel = classifyAddressType(addr) === 'office_delivery' ? 'Office' : 'Home';
  const parts = [typeLabel];
  const area = [addr.town, addr.county].filter(Boolean).join(', ');
  if (area) parts.push(area);
  if (addr.street && addr.street.trim() && addr.street.trim().toLowerCase() !== addr.town.trim().toLowerCase()) {
    parts.push(addr.street.trim());
  }
  if (addr.phone) parts.push(maskPhone(addr.phone));
  return parts.join(' - ');
}

export function DeliverToSelector({
  layout = 'wide',
  items = [],
  productsById,
  onChange,
  heading = 'Deliver this to:',
  variant = 'cards',
  privacySummaryOnly = false,
}: DeliverToSelectorProps) {
  const {
    user,
    userProfile,
    pickupStations,
    deliveryZones,
    deliveryRates,
    products,
    categories,
    stores,
    settings,
    showToast,
  } = useMarketplace();

  const approvedStations = useMemo(
    () => pickupStations.filter((st) => st.active !== false && st.status === 'approved'),
    [pickupStations]
  );

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressesLoaded, setAddressesLoaded] = useState(false);

  const activeUserId = user?.uid || '';
  const initialPref = useMemo(() => loadDeliveryPreference(activeUserId), [activeUserId]);
  const [selectedMethod, setSelectedMethod] = useState<DeliverToMode | null>(initialPref.method);
  const [selectedStationId, setSelectedStationId] = useState<string>(
    initialPref.method === 'pickup_station' ? initialPref.stationId || '' : ''
  );
  const [selectedHomeId, setSelectedHomeId] = useState<string>('');
  const [selectedOfficeId, setSelectedOfficeId] = useState<string>('');

  // Unified "Choose delivery address" modal / bottom sheet state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetView, setSheetView] = useState<'list' | 'add'>('list');
  const [stationSearch, setStationSearch] = useState('');
  const [isEditingSelection, setIsEditingSelection] = useState(false);

  // Simplified Add New Address form (County + Town + Phone required; more details collapsed)
  const [formCounty, setFormCounty] = useState('');
  const [formTown, setFormTown] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [showMoreDetails, setShowMoreDetails] = useState(false);
  const [formType, setFormType] = useState<'home_delivery' | 'office_delivery'>('home_delivery');
  const [formEstate, setFormEstate] = useState('');
  const [formUnit, setFormUnit] = useState('');
  const [formIsDefault, setFormIsDefault] = useState(false);
  const [formError, setFormError] = useState('');
  const [savingAddress, setSavingAddress] = useState(false);

  // Load saved addresses from Firestore (signed-in) or localStorage (guest) and sync user-scoped preference
  useEffect(() => {
    let active = true;
    setAddressesLoaded(false);
    const scopedPref = loadDeliveryPreference(activeUserId);
    setSelectedMethod(scopedPref.method);
    setSelectedStationId(scopedPref.method === 'pickup_station' ? scopedPref.stationId || '' : '');
    setSelectedHomeId('');
    setSelectedOfficeId('');
    setIsEditingSelection(false);

    if (!activeUserId) {
      const guest = loadGuestAddresses();
      setAddresses(guest);
      setAddressesLoaded(true);
      return;
    }
    getDocs(collection(db, 'users', activeUserId, 'addresses'))
      .then((snap) => {
        if (!active) return;
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Address, 'id'>),
        }));
        setAddresses(list);
        setAddressesLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setAddresses([]);
        setAddressesLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [activeUserId]);

  // Listen to cross-component preference updates (e.g. from another mounted selector or Account page)
  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<ReturnType<typeof loadDeliveryPreference>>).detail;
      if (!detail) return;
      if (detail.method === null) {
        setSelectedMethod(null);
        setSelectedStationId('');
        setIsEditingSelection(true);
        return;
      }
      if (detail.userId && detail.userId !== activeUserId) return;
      if (detail.method !== undefined) {
        setSelectedMethod(detail.method);
        setIsEditingSelection(false);
      }
      if (detail.method === 'pickup_station') {
        setSelectedStationId(detail.stationId || '');
      } else {
        setSelectedStationId('');
      }
      if (detail.addressId) {
        const matched = addresses.find((a) => a.id === detail.addressId);
        if (matched) {
          const kind = classifyAddressType(matched);
          if (kind === 'home_delivery') setSelectedHomeId(matched.id);
          if (kind === 'office_delivery') setSelectedOfficeId(matched.id);
        }
      }
    };
    window.addEventListener(DELIVERY_PREF_EVENT, handler);
    return () => window.removeEventListener(DELIVERY_PREF_EVENT, handler);
  }, [addresses, activeUserId]);

  const homeAddresses = useMemo(
    () => addresses.filter((a) => classifyAddressType(a) === 'home_delivery'),
    [addresses]
  );

  const officeAddresses = useMemo(
    () => addresses.filter((a) => classifyAddressType(a) === 'office_delivery'),
    [addresses]
  );

  // Initialize selected Home / Office / default method after addresses load
  useEffect(() => {
    if (!addressesLoaded) return;
    const pref = loadDeliveryPreference(activeUserId);

    const defaultHome =
      homeAddresses.find((a) => a.id === pref.addressId) ||
      homeAddresses.find((a) => a.isDefault) ||
      homeAddresses[0] ||
      null;
    const defaultOffice =
      officeAddresses.find((a) => a.id === pref.addressId) ||
      officeAddresses.find((a) => a.isDefault) ||
      officeAddresses[0] ||
      null;

    if (!selectedHomeId || !homeAddresses.some((a) => a.id === selectedHomeId)) {
      setSelectedHomeId(defaultHome?.id || '');
    }
    if (!selectedOfficeId || !officeAddresses.some((a) => a.id === selectedOfficeId)) {
      setSelectedOfficeId(defaultOffice?.id || '');
    }

    // Honor an explicit user-scoped preference if its target is still valid;
    // otherwise fall back to the user's saved Default address (never auto-pick a pickup station!)
    if (pref.method === 'pickup_station' && pref.explicit && pref.stationId) {
      const stillOpen = approvedStations.some(
        (s) => s.id === pref.stationId && !isStationFull(s)
      );
      if (stillOpen) {
        setSelectedMethod('pickup_station');
        setSelectedStationId(pref.stationId);
        return;
      }
    } else if (
      (pref.method === 'home_delivery' || pref.method === 'office_delivery') &&
      pref.explicit
    ) {
      const matchingPool = pref.method === 'home_delivery' ? homeAddresses : officeAddresses;
      if (matchingPool.length > 0) {
        setSelectedMethod(pref.method);
        setSelectedStationId('');
        return;
      }
    }

    if (selectedMethod === null && !isEditingSelection) {
      const defAddr = addresses.find((a) => a.isDefault) || addresses[0];
      if (defAddr) {
        setSelectedMethod(classifyAddressType(defAddr));
        setSelectedStationId('');
      }
    }
  }, [addressesLoaded, addresses, homeAddresses, officeAddresses, approvedStations, isEditingSelection, activeUserId]);

  const selectedStation = useMemo(() => {
    if (!selectedStationId) return null;
    const found = approvedStations.find((s) => s.id === selectedStationId) || null;
    if (found && isStationFull(found)) return null;
    return found;
  }, [approvedStations, selectedStationId]);

  const filteredStations = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    if (!q) return approvedStations;
    return approvedStations.filter((st) =>
      `${st.name} ${st.stationCode} ${st.town} ${st.county} ${st.areaNote || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [approvedStations, stationSearch]);

  const activeHomeAddress = useMemo(
    () => homeAddresses.find((a) => a.id === selectedHomeId) || homeAddresses[0] || null,
    [homeAddresses, selectedHomeId]
  );

  const activeOfficeAddress = useMemo(
    () => officeAddresses.find((a) => a.id === selectedOfficeId) || officeAddresses[0] || null,
    [officeAddresses, selectedOfficeId]
  );

  const effectiveProductsMap = useMemo<Map<string, CanonicalProductRef>>(() => {
    if (productsById) return productsById;
    return new Map(
      products.map((p) => [
        p.id,
        {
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
          expressDeliveryEnabled: false,
          expressDeliveryFeeKES: undefined,
          weightKg: p.weightKg,
          dimensionsCm: p.dimensionsCm,
          handlingTags: p.handlingTags,
          status: p.status,
          isDemo: p.isDemo,
        },
      ])
    );
  }, [productsById, products]);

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

  const activeAddress =
    selectedMethod === 'home_delivery'
      ? activeHomeAddress
      : selectedMethod === 'office_delivery'
        ? activeOfficeAddress
        : null;

  const activeCounty =
    selectedMethod === 'pickup_station'
      ? selectedStation?.county || (initialPref.explicit ? initialPref.county || '' : '')
      : activeAddress?.county || (initialPref.explicit ? initialPref.county || '' : '');

  const activeTown =
    selectedMethod === 'pickup_station'
      ? selectedStation?.town || initialPref.town || ''
      : activeAddress?.town || initialPref.town || '';

  const pickupFeeKES = useMemo(
    () =>
      computeFeeForDeliveryOption({
        method: 'pickup_station',
        county: selectedStation?.county || activeCounty,
        town: selectedStation?.town || activeTown,
        pickupStation: selectedStation || null,
        items,
        productsById: effectiveProductsMap,
        categoryRates: mathRates.categoryRates,
        sellerRates: mathRates.sellerRates,
        settings,
        deliveryZones,
        deliveryRates,
      }),
    [
      selectedStation,
      activeCounty,
      activeTown,
      items,
      effectiveProductsMap,
      mathRates,
      settings,
      deliveryZones,
      deliveryRates,
    ]
  );

  const homeFeeKES = useMemo(
    () =>
      computeFeeForDeliveryOption({
        method: 'home_delivery',
        county: activeHomeAddress?.county || activeCounty,
        town: activeHomeAddress?.town || activeTown,
        pickupStation: null,
        items,
        productsById: effectiveProductsMap,
        categoryRates: mathRates.categoryRates,
        sellerRates: mathRates.sellerRates,
        settings,
        deliveryZones,
        deliveryRates,
      }),
    [
      activeHomeAddress,
      activeCounty,
      activeTown,
      items,
      effectiveProductsMap,
      mathRates,
      settings,
      deliveryZones,
      deliveryRates,
    ]
  );

  const officeFeeKES = useMemo(
    () =>
      computeFeeForDeliveryOption({
        method: 'office_delivery',
        county: activeOfficeAddress?.county || activeCounty,
        town: activeOfficeAddress?.town || activeTown,
        pickupStation: null,
        items,
        productsById: effectiveProductsMap,
        categoryRates: mathRates.categoryRates,
        sellerRates: mathRates.sellerRates,
        settings,
        deliveryZones,
        deliveryRates,
      }),
    [
      activeOfficeAddress,
      activeCounty,
      activeTown,
      items,
      effectiveProductsMap,
      mathRates,
      settings,
      deliveryZones,
      deliveryRates,
    ]
  );

  const activeFeeKES =
    selectedMethod === 'pickup_station'
      ? pickupFeeKES
      : selectedMethod === 'office_delivery'
        ? officeFeeKES
        : homeFeeKES;

  const isSelectionValid = useMemo(() => {
    if (selectedMethod === 'pickup_station') {
      return Boolean(selectedStation && !isStationFull(selectedStation));
    }
    if (selectedMethod === 'home_delivery') {
      return Boolean(activeHomeAddress);
    }
    if (selectedMethod === 'office_delivery') {
      return Boolean(activeOfficeAddress);
    }
    return false;
  }, [selectedMethod, selectedStation, activeHomeAddress, activeOfficeAddress]);

  const activeEtaText = useMemo(() => {
    const mode: DeliverToMode = selectedMethod || 'home_delivery';
    return getDeliveryEtaText(mode, activeCounty);
  }, [selectedMethod, activeCounty]);

  // Notify parent whenever selection changes
  useEffect(() => {
    if (!onChange) return;
    onChange({
      method: selectedMethod,
      address: activeAddress,
      station: selectedMethod === 'pickup_station' ? selectedStation : null,
      county: activeCounty,
      town: activeTown,
      street:
        selectedMethod === 'pickup_station'
          ? selectedStation?.address || ''
          : activeAddress?.street || '',
      deliveryFeeKES: activeFeeKES,
      etaText: activeEtaText,
      isValid: isSelectionValid,
    });
  }, [
    selectedMethod,
    activeAddress,
    selectedStation,
    activeCounty,
    activeTown,
    activeFeeKES,
    activeEtaText,
    isSelectionValid,
  ]);

  const handleSelectCard = (method: DeliverToMode) => {
    setSelectedMethod(method);

    if (method === 'pickup_station') {
      const currentValid = approvedStations.find(
        (s) => s.id === selectedStationId && !isStationFull(s)
      );
      if (!currentValid) {
        // Never auto-select the first station (e.g. Port Victoria); let the user choose explicitly
        setSelectedStationId('');
        setSheetView('list');
        setStationSearch('');
        setFormError('');
        setSheetOpen(true);
        return;
      }
      saveDeliveryPreference(
        {
          method: 'pickup_station',
          stationId: currentValid.id,
          addressId: '',
          county: currentValid.county,
          town: currentValid.town,
          explicit: true,
        },
        activeUserId
      );
      setIsEditingSelection(false);
      return;
    }

    // Home / Office: clear any previous pickup station so it never sticks
    setSelectedStationId('');
    const chosen =
      method === 'home_delivery'
        ? activeHomeAddress || homeAddresses[0] || null
        : activeOfficeAddress || officeAddresses[0] || null;

    if (!chosen) {
      openAddFormInSheet(method);
      return;
    }

    if (method === 'home_delivery') {
      setSelectedHomeId(chosen.id);
    } else {
      setSelectedOfficeId(chosen.id);
    }
    saveDeliveryPreference(
      {
        method,
        stationId: '',
        addressId: chosen.id,
        county: chosen.county,
        town: chosen.town,
        explicit: true,
      },
      activeUserId
    );
    setIsEditingSelection(false);
  };

  const handleUseSavedAddress = (addr: Address) => {
    const kind = classifyAddressType(addr);
    setSelectedMethod(kind);
    setSelectedStationId('');
    if (kind === 'home_delivery') {
      setSelectedHomeId(addr.id);
    } else {
      setSelectedOfficeId(addr.id);
    }
    saveDeliveryPreference(
      {
        method: kind,
        stationId: '',
        addressId: addr.id,
        county: addr.county,
        town: addr.town,
        explicit: true,
      },
      activeUserId
    );
    setIsEditingSelection(false);
    setSheetOpen(false);
  };

  const handleUseStation = (st: PickupStation) => {
    if (isStationFull(st)) {
      showToast('Full - Choose another station', 'error');
      return;
    }
    setSelectedStationId(st.id);
    setSelectedMethod('pickup_station');
    saveDeliveryPreference(
      {
        method: 'pickup_station',
        stationId: st.id,
        addressId: '',
        county: st.county,
        town: st.town,
        explicit: true,
      },
      activeUserId
    );
    setIsEditingSelection(false);
    setSheetOpen(false);
  };

  const handleResetAddress = () => {
    setIsEditingSelection(true);
    setSelectedMethod(null);
    setSelectedStationId('');
    resetDeliveryPreference();
  };

  const openChangeSheet = () => {
    setSheetView('list');
    setStationSearch('');
    setFormError('');
    setSheetOpen(true);
  };

  const openAddFormInSheet = (preferredType?: 'home_delivery' | 'office_delivery') => {
    setFormType(
      preferredType || (selectedMethod === 'office_delivery' ? 'office_delivery' : 'home_delivery')
    );
    setFormCounty(activeCounty || '');
    setFormTown('');
    setFormPhone(userProfile?.phone || '');
    setFormEstate('');
    setFormUnit('');
    setFormIsDefault(addresses.length === 0);
    setShowMoreDetails(false);
    setFormError('');
    setSheetView('add');
    setSheetOpen(true);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanCounty = normalizeDeliveryCounty(formCounty);
    const cleanTown = getCanonicalTown(cleanCounty, formTown);
    const cleanPhone = formPhone.trim() || userProfile?.phone || '';
    const cleanName = (userProfile?.displayName || user?.displayName || 'Customer').slice(0, 120);
    const streetCombined = buildStreetString(formEstate, formUnit) || cleanTown;

    if (!cleanCounty || !cleanTown || !isValidDeliveryLocation(cleanCounty, cleanTown)) {
      setFormError("We don't deliver to this town yet");
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      setFormError('Please enter a valid mobile phone number');
      return;
    }

    const prefix = formType === 'office_delivery' ? 'Office' : 'Home';
    const label = `${prefix}: ${cleanTown}`.slice(0, 60);

    setSavingAddress(true);
    try {
      let savedAddr: Address;
      if (user?.uid) {
        const payload = {
          userId: user.uid,
          label,
          recipientName: cleanName,
          phone: cleanPhone.slice(0, 20),
          county: cleanCounty.slice(0, 60),
          town: cleanTown.slice(0, 80),
          street: streetCombined.slice(0, 200),
          isDefault: formIsDefault,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const ref = await addDoc(collection(db, 'users', user.uid, 'addresses'), payload);
        if (formIsDefault && addresses.some((a) => a.isDefault)) {
          const batch = writeBatch(db);
          addresses.forEach((a) => {
            if (a.isDefault) {
              batch.update(doc(db, 'users', user.uid, 'addresses', a.id), { isDefault: false });
            }
          });
          await batch.commit();
        }
        savedAddr = {
          id: ref.id,
          userId: user.uid,
          label,
          recipientName: cleanName,
          phone: cleanPhone.slice(0, 20),
          county: cleanCounty.slice(0, 60),
          town: cleanTown.slice(0, 80),
          street: streetCombined.slice(0, 200),
          isDefault: formIsDefault,
        };
        setAddresses((prev) => [
          savedAddr,
          ...prev.map((a) => (formIsDefault ? { ...a, isDefault: false } : a)),
        ]);
      } else {
        savedAddr = {
          id: `guest-${Date.now()}`,
          userId: 'guest',
          label,
          recipientName: cleanName,
          phone: cleanPhone.slice(0, 20),
          county: cleanCounty.slice(0, 60),
          town: cleanTown.slice(0, 80),
          street: streetCombined.slice(0, 200),
          isDefault: formIsDefault,
        };
        const nextList = [
          savedAddr,
          ...addresses.map((a) => (formIsDefault ? { ...a, isDefault: false } : a)),
        ];
        setAddresses(nextList);
        saveGuestAddresses(nextList);
      }

      setSelectedMethod(formType);
      setSelectedStationId('');
      if (formType === 'home_delivery') {
        setSelectedHomeId(savedAddr.id);
      } else {
        setSelectedOfficeId(savedAddr.id);
      }
      saveDeliveryPreference(
        {
          method: formType,
          stationId: '',
          addressId: savedAddr.id,
          county: savedAddr.county,
          town: savedAddr.town,
          explicit: true,
        },
        activeUserId
      );

      setIsEditingSelection(false);
      setSheetOpen(false);
      showToast('Address saved & selected', 'success');
    } catch (err) {
      if (user?.uid) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/addresses`);
      }
      setFormError('Could not save address. Please check your details and try again.');
    } finally {
      setSavingAddress(false);
    }
  };

  const formCountyTowns = useMemo(
    () => KENYA_COUNTY_TOWNS[formCounty] || [],
    [formCounty]
  );

  // Build concise subtitle for each of the 3 cards
  const pickupSubtitle = selectedStation
    ? `${selectedStation.name} - ${selectedStation.town}`
    : 'Choose a station';

  const homeSubtitle = activeHomeAddress
    ? formatShortAddressLine(activeHomeAddress)
    : 'Tap Change to add';

  const officeSubtitle = activeOfficeAddress
    ? formatShortAddressLine(activeOfficeAddress)
    : 'Tap Change to add';

  const optionCards: Array<{
    id: DeliverToMode;
    label: string;
    subtitle: string;
    feeLabel: string;
    Icon: typeof Store;
  }> = [
    {
      id: 'pickup_station',
      label: 'Pick Up Station',
      subtitle: pickupSubtitle,
      feeLabel: selectedStation && !isStationFull(selectedStation) ? formatKES(pickupFeeKES) : '',
      Icon: Store,
    },
    {
      id: 'home_delivery',
      label: 'Home',
      subtitle: homeSubtitle,
      feeLabel: activeHomeAddress ? formatKES(homeFeeKES) : '',
      Icon: Home,
    },
    {
      id: 'office_delivery',
      label: 'Office',
      subtitle: officeSubtitle,
      feeLabel: activeOfficeAddress ? formatKES(officeFeeKES) : '',
      Icon: Building2,
    },
  ];

  // Single concise "Delivering to:" summary line text
  const deliveringToText = useMemo(() => {
    if (privacySummaryOnly) {
      if (selectedMethod === 'pickup_station' && selectedStation) {
        return selectedStation.town || selectedStation.county || 'Pickup Station';
      }
      if (selectedMethod === 'home_delivery' && activeHomeAddress) {
        return activeHomeAddress.town || activeHomeAddress.county || 'Selected area';
      }
      if (selectedMethod === 'office_delivery' && activeOfficeAddress) {
        return activeOfficeAddress.town || activeOfficeAddress.county || 'Selected area';
      }
      return 'Select town';
    }
    if (selectedMethod === 'pickup_station' && selectedStation) {
      return `${selectedStation.name} - ${selectedStation.stationCode}, ${selectedStation.town}`;
    }
    if (selectedMethod === 'home_delivery' && activeHomeAddress) {
      return `Home - ${formatShortAddressLine(activeHomeAddress)}`;
    }
    if (selectedMethod === 'office_delivery' && activeOfficeAddress) {
      return `Office - ${formatShortAddressLine(activeOfficeAddress)}`;
    }
    return 'Not selected yet';
  }, [privacySummaryOnly, selectedMethod, selectedStation, activeHomeAddress, activeOfficeAddress]);

  const isWide = layout === 'wide';

  const showPicker = !isSelectionValid || isEditingSelection;

  return (
    <div className="px-[2px] space-y-[7px]">
      <div className="flex flex-wrap items-center justify-between gap-[6px]">
        <p className="text-[12px] lg:text-[14px] font-bold text-slate-950 dark:text-white flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
          <span>{heading}</span>
        </p>
      </div>

      {/* Hide selector once buyer has set a valid delivery address; reveal on Reset Address */}
      {showPicker && (
        variant === 'dropdown' ? (
          <div className="relative">
            <select
              aria-label="Deliver this to"
              value={selectedMethod || ''}
              onChange={(e) => {
                const val = e.target.value as DeliverToMode | '';
                if (val) handleSelectCard(val);
              }}
              className={`w-full h-[30px] pl-2.5 pr-8 rounded-[8px] border-[1.5px] text-[12px] font-semibold appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 transition-colors ${
                selectedMethod
                  ? 'border-[#15803D] bg-white dark:bg-[#181818] text-slate-950 dark:text-white'
                  : 'border-slate-300 dark:border-white/20 bg-white dark:bg-[#181818] text-slate-700 dark:text-[#E5E5E5]'
              }`}
            >
              {!selectedMethod && (
                <option value="">Choose delivery option...</option>
              )}
              {optionCards.map(({ id, label, subtitle, feeLabel }) => (
                <option key={id} value={id}>
                  {label}{feeLabel ? ` — ${feeLabel}` : ''} ({subtitle})
                </option>
              ))}
            </select>
            <ChevronDown
              className="w-4 h-4 text-slate-600 dark:text-[#D4D4D4] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>
        ) : (
          /* 3 Big Tappable Cards: 1 row on desktop (wide), stacked on mobile */
          <div
            role="radiogroup"
            aria-label="Deliver this to"
            className={
              isWide
                ? 'grid grid-cols-1 md:grid-cols-3 gap-[6px] items-stretch'
                : 'grid grid-cols-1 gap-[6px] items-stretch'
            }
          >
            {optionCards.map(({ id, label, subtitle, feeLabel, Icon }) => {
              const selected = selectedMethod === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => handleSelectCard(id)}
                  className={`w-full min-h-[44px] p-[8px] rounded-[8px] border-[1.5px] flex items-center gap-[6px] text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#15803D] bg-[#E6F4EA] dark:bg-[#15803D]/20 text-slate-950 dark:text-white'
                      : 'border-slate-300 dark:border-white/20 bg-white dark:bg-[#181818] text-slate-900 dark:text-white hover:border-[#15803D]/70'
                  }`}
                >
                  {/* Radio checkmark on left */}
                  <span
                    className={`w-[20px] h-[20px] rounded-full border-[1.5px] flex items-center justify-center shrink-0 ${
                      selected
                        ? 'border-[#15803D] bg-[#15803D] text-white'
                        : 'border-slate-400 dark:border-white/40 bg-white dark:bg-transparent'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3" strokeWidth={3} />}
                  </span>
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      selected ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-slate-600 dark:text-[#D4D4D4]'
                    }`}
                  />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-bold truncate">{label}</span>
                      {feeLabel && (
                        <span
                          className={`text-[12px] font-bold tabular-nums shrink-0 ${
                            selected
                              ? 'text-[#15803D] dark:text-[#4ADE80]'
                              : 'text-slate-700 dark:text-[#E5E5E5]'
                          }`}
                        >
                          {feeLabel}
                        </span>
                      )}
                    </span>
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-[#D4D4D4] truncate mt-0.5">
                      {subtitle}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )
      )}

      {/* Single "Delivering to:" summary line + Reset Address / Change action */}
      <div
        className={`flex flex-wrap items-center justify-between gap-[6px] rounded-[6px] border px-2.5 py-2 text-[11.5px] ${
          isSelectionValid && !isEditingSelection
            ? 'border-emerald-200/80 dark:border-[#15803D]/35 bg-emerald-50/60 dark:bg-[#15803D]/10'
            : 'border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818]'
        }`}
      >
        <p className="min-w-0 flex-1 text-slate-900 dark:text-white leading-snug">
          {privacySummaryOnly ? (
            <>
              <span className="font-semibold">{deliveringToText}</span>
              {isSelectionValid && (
                <>
                  {' • '}
                  <span className="font-bold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
                    {formatKES(activeFeeKES)}
                  </span>
                </>
              )}
            </>
          ) : (
            <>
              <span className="font-bold">Delivering to:</span>{' '}
              <span className="font-medium">{deliveringToText}</span>
              {isSelectionValid && (
                <>
                  {' • '}
                  <span className="font-bold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
                    {formatKES(activeFeeKES)}
                  </span>
                  {' • '}
                  <span className="font-medium text-slate-700 dark:text-[#D4D4D4]">
                    {activeEtaText}
                  </span>
                </>
              )}
            </>
          )}
        </p>
        {isSelectionValid && !isEditingSelection && !privacySummaryOnly ? (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openChangeSheet}
              className="px-2.5 h-[24px] rounded-full border border-[#15803D] bg-white hover:bg-[#E6F4EA] dark:bg-[#242424] dark:hover:bg-[#15803D]/25 text-[#15803D] dark:text-[#4ADE80] text-[11.5px] font-bold shrink-0 cursor-pointer transition-colors whitespace-nowrap"
            >
              Change
            </button>
            <button
              type="button"
              onClick={handleResetAddress}
              className="px-2.5 h-[24px] rounded-full border border-slate-300 dark:border-white/25 bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-white/10 text-slate-700 dark:text-[#E5E5E5] text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>Reset Address</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={openChangeSheet}
            className={`px-2.5 rounded-full border border-[#15803D] bg-white hover:bg-[#E6F4EA] dark:bg-[#242424] dark:hover:bg-[#15803D]/25 text-[#15803D] dark:text-[#4ADE80] text-[11.5px] font-bold shrink-0 cursor-pointer transition-colors ${
              variant === 'dropdown' || privacySummaryOnly ? 'h-[24px]' : 'h-[30px]'
            }`}
          >
            Change
          </button>
        )}
      </div>

      {/* Pick Up Station prepaid reassurance (only once a station is selected) */}
      {selectedMethod === 'pickup_station' && isSelectionValid && selectedStation && (
        <p className="text-[11px] font-medium text-[#15803D] dark:text-[#4ADE80] px-1 leading-snug">
          Shipping: {formatKES(pickupFeeKES)} prepaid • Pickup: Free • Ready in 12-36 hrs • Your Pickup Code will be sent after payment
        </p>
      )}

      {/* Unified Bottom Sheet (mobile) / Centered Modal (desktop): Choose delivery address */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-[120] bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={sheetView === 'list' ? 'Choose delivery address' : 'Add New Address'}
            className="w-full sm:max-w-lg bg-white dark:bg-[#181818] rounded-t-[14px] sm:rounded-[12px] border border-slate-200 dark:border-white/15 max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-white/10 shrink-0">
              <h3 className="text-[14.5px] font-bold text-slate-950 dark:text-white">
                {sheetView === 'list' ? 'Choose delivery address' : 'Add New Address'}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSheetOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sheetView === 'list' ? (
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-[12px]">
                {/* Saved Home / Office Addresses */}
                {addresses.length > 0 && (
                  <div className="space-y-[7px]">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-[#D4D4D4]">
                      Saved Addresses
                    </p>
                    {addresses.map((addr) => {
                      const kind = classifyAddressType(addr);
                      const isCurrent =
                        (kind === 'home_delivery' &&
                          selectedMethod === 'home_delivery' &&
                          activeHomeAddress?.id === addr.id) ||
                        (kind === 'office_delivery' &&
                          selectedMethod === 'office_delivery' &&
                          activeOfficeAddress?.id === addr.id);
                      return (
                        <div
                          key={addr.id}
                          className={`rounded-[8px] border p-2.5 flex items-center justify-between gap-2.5 ${
                            isCurrent
                              ? 'border-[#15803D] bg-[#E6F4EA] dark:bg-[#15803D]/20'
                              : 'border-slate-200 dark:border-white/15 bg-white dark:bg-[#242424]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {kind === 'office_delivery' ? (
                                <Building2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
                              ) : (
                                <Home className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
                              )}
                              <span className="font-bold text-slate-950 dark:text-white text-[12px]">
                                {kind === 'office_delivery' ? 'Office' : 'Home'}
                              </span>
                              {addr.isDefault && (
                                <span className="px-1.5 py-0.5 rounded-[4px] bg-[#15803D] text-white text-[9.5px] font-bold leading-none">
                                  Default
                                </span>
                              )}
                            </div>
                            <p className="text-[11.5px] font-medium text-slate-800 dark:text-[#E5E5E5] leading-snug">
                              {formatFullAddressRow(addr)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleUseSavedAddress(addr)}
                            className={`px-3 h-[34px] rounded-full text-[11.5px] font-bold shrink-0 cursor-pointer whitespace-nowrap ${
                              isCurrent
                                ? 'bg-[#15803D] text-white'
                                : 'border border-[#15803D] bg-white hover:bg-[#E6F4EA] dark:bg-[#181818] text-[#15803D] dark:text-[#4ADE80]'
                            }`}
                          >
                            {isCurrent ? 'Selected' : 'Use This'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* + Add New Address Button */}
                <button
                  type="button"
                  onClick={() => openAddFormInSheet()}
                  className="w-full min-h-[44px] px-3 py-2 rounded-[8px] border-[1.5px] border-dashed border-[#15803D] bg-white hover:bg-[#E6F4EA] dark:bg-[#181818] dark:hover:bg-[#15803D]/20 text-[#15803D] dark:text-[#4ADE80] text-[12.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Add New Address</span>
                </button>

                {/* Searchable Pick Up Stations */}
                <div className="space-y-[7px] pt-1 border-t border-slate-200 dark:border-white/10">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-[#D4D4D4]">
                    Pick Up Stations
                  </p>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-600 dark:text-[#D4D4D4] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={stationSearch}
                      onChange={(e) => setStationSearch(e.target.value)}
                      placeholder="Search station or town"
                      className="w-full h-9 pl-8 pr-2.5 rounded-[6px] border border-slate-300 dark:border-white/20 bg-white dark:bg-[#242424] text-slate-950 dark:text-white text-[12px] focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div className="space-y-[7px] max-h-[260px] overflow-y-auto pr-0.5">
                    {filteredStations.map((st) => {
                      const full = isStationFull(st);
                      const isCurrent =
                        selectedMethod === 'pickup_station' && selectedStation?.id === st.id;
                      const stFee = computeFeeForDeliveryOption({
                        method: 'pickup_station',
                        county: st.county,
                        town: st.town,
                        pickupStation: st,
                        items,
                        productsById: effectiveProductsMap,
                        categoryRates: mathRates.categoryRates,
                        sellerRates: mathRates.sellerRates,
                        settings,
                        deliveryZones,
                        deliveryRates,
                      });
                      return (
                        <div
                          key={st.id}
                          className={`rounded-[8px] border p-2.5 flex items-center justify-between gap-2.5 ${
                            full
                              ? 'border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#202020] opacity-70'
                              : isCurrent
                                ? 'border-[#15803D] bg-[#E6F4EA] dark:bg-[#15803D]/20'
                                : 'border-slate-200 dark:border-white/15 bg-white dark:bg-[#242424]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="font-bold text-slate-950 dark:text-white text-[12px] leading-snug">
                              Pick Up - {st.name} - {st.stationCode} - {st.town}
                            </p>
                            <p className="text-[11px] font-medium text-slate-700 dark:text-[#D4D4D4]">
                              {st.operatingHours || 'Mon-Sat 8am-6pm'} • Load {st.activeParcelsCount || 0} /{' '}
                              {st.capacityParcels || 250} •{' '}
                              <span className="font-bold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
                                {formatKES(stFee)}
                              </span>
                            </p>
                            {full && (
                              <p className="text-[11px] font-bold text-red-700 dark:text-red-400">
                                Full - Choose another station
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={full}
                            onClick={() => handleUseStation(st)}
                            className={`px-3 h-[34px] rounded-full text-[11.5px] font-bold shrink-0 whitespace-nowrap ${
                              full
                                ? 'border border-slate-300 bg-slate-200 text-slate-600 cursor-not-allowed'
                                : isCurrent
                                  ? 'bg-[#15803D] text-white cursor-pointer'
                                  : 'border border-[#15803D] bg-white hover:bg-[#E6F4EA] dark:bg-[#181818] text-[#15803D] dark:text-[#4ADE80] cursor-pointer'
                            }`}
                          >
                            {full ? 'Full' : isCurrent ? 'Selected' : 'Use This'}
                          </button>
                        </div>
                      );
                    })}
                    {filteredStations.length === 0 && (
                      <p className="text-[11.5px] text-slate-700 dark:text-[#D4D4D4] text-center py-3">
                        No stations match &ldquo;{stationSearch}&rdquo;.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* Simplified Add New Address Form (County + Town strict cascade + Phone required; more details collapsed) */
              <form onSubmit={handleSaveAddress} className="flex-1 overflow-y-auto p-[5px] sm:p-4 space-y-[5px] text-[12px]">
                <DeliveryLocationCascade
                  county={formCounty}
                  town={formTown}
                  onCountyChange={(nextCounty) => {
                    setFormCounty(nextCounty);
                    setFormTown('');
                    setFormError('');
                  }}
                  onTownChange={(nextTown) => {
                    setFormTown(nextTown);
                    setFormError('');
                  }}
                  countyId="deliver-to-county"
                  townId="deliver-to-town"
                  layout="stack"
                />

                <div>
                  <label className="block text-[11.5px] font-bold text-slate-900 dark:text-white mb-1">
                    Phone *{' '}
                    {formPhone && (
                      <span className="font-medium text-slate-700 dark:text-[#D4D4D4]">
                        ({maskPhone(formPhone)})
                      </span>
                    )}
                  </label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="0712345678"
                    className="w-full h-10 px-2.5 rounded-[6px] border border-slate-300 dark:border-white/20 bg-white dark:bg-[#242424] text-slate-950 dark:text-white text-[12.5px] focus:outline-none focus:border-[#15803D]"
                  />
                </div>

                {/* Collapsed optional details */}
                <div className="rounded-[8px] border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={showMoreDetails}
                    onClick={() => setShowMoreDetails((v) => !v)}
                    className="w-full px-3 py-2.5 flex items-center justify-between text-[12px] font-bold text-slate-900 dark:text-white cursor-pointer"
                  >
                    <span>Add more details (optional)</span>
                    {showMoreDetails ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>
                  {showMoreDetails && (
                    <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-slate-200 dark:border-white/10">
                      <div>
                        <span className="block text-[11px] font-bold text-slate-800 dark:text-[#E5E5E5] mb-1">
                          Address Type
                        </span>
                        <div className="grid grid-cols-2 gap-[7px]">
                          {(
                            [
                              { id: 'home_delivery', label: 'Home' },
                              { id: 'office_delivery', label: 'Office' },
                            ] as const
                          ).map((opt) => (
                            <label
                              key={opt.id}
                              className={`min-h-[38px] px-2 py-1.5 rounded-[6px] border flex items-center justify-center gap-1.5 text-[11.5px] font-bold cursor-pointer ${
                                formType === opt.id
                                  ? 'border-[#15803D] bg-[#E6F4EA] text-[#15803D]'
                                  : 'border-slate-300 dark:border-white/20 bg-white dark:bg-[#181818] text-slate-900 dark:text-white'
                              }`}
                            >
                              <input
                                type="radio"
                                name="addressFormType"
                                value={opt.id}
                                checked={formType === opt.id}
                                onChange={() => setFormType(opt.id)}
                                className="accent-[#15803D]"
                              />
                              <span>{opt.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-800 dark:text-[#E5E5E5] mb-1">
                          Estate / Street
                        </label>
                        <input
                          type="text"
                          value={formEstate}
                          onChange={(e) => setFormEstate(e.target.value)}
                          placeholder="e.g. Kileleshwa, Oloitokitok Rd"
                          className="w-full h-9 px-2.5 rounded-[6px] border border-slate-300 dark:border-white/20 bg-white dark:bg-[#181818] text-slate-950 dark:text-white text-[12px]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-800 dark:text-[#E5E5E5] mb-1">
                          House / Apartment / Office Number
                        </label>
                        <input
                          type="text"
                          value={formUnit}
                          onChange={(e) => setFormUnit(e.target.value)}
                          placeholder="e.g. House 12, Block B or 5th Floor, Office 501"
                          className="w-full h-9 px-2.5 rounded-[6px] border border-slate-300 dark:border-white/20 bg-white dark:bg-[#181818] text-slate-950 dark:text-white text-[12px]"
                        />
                      </div>

                      <label className="flex items-center gap-2 text-[11.5px] font-medium text-slate-900 dark:text-white cursor-pointer pt-0.5">
                        <input
                          type="checkbox"
                          checked={formIsDefault}
                          onChange={(e) => setFormIsDefault(e.target.checked)}
                          className="accent-[#15803D]"
                        />
                        <span>Set as Default</span>
                      </label>
                    </div>
                  )}
                </div>

                {formError && (
                  <p className="text-[11.5px] font-bold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-[6px] px-2.5 py-2">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSheetView('list')}
                    className="px-4 h-10 rounded-full border border-slate-300 dark:border-white/20 bg-white dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] font-bold cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={savingAddress}
                    className="flex-1 h-10 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white text-[12.5px] font-bold cursor-pointer"
                  >
                    {savingAddress ? 'Saving...' : 'Save & Use This Address'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
