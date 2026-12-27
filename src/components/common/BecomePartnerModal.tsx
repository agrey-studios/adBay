import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  Building2,
  CheckCircle2,
  FileText,
  Loader2,
  MapPin,
  Store,
  Upload,
  X,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { KENYA_COUNTIES, KENYA_COUNTY_TOWNS } from '../../data/kenyaLocations';
import { useMarketplace } from '../../context/MarketplaceContext';
import { db, uploadMarketplaceFile } from '../../lib/firebase';
import { submitPartnerApplication } from '../../services/logisticsService';
import {
  resolveSellPageStatus,
  type SellPageStatusResult,
} from '../../lib/sellApplicationStatus';
import { SellStatusPanel } from '../sell/SellStatusPanel';
import type { PartnerApplication, PartnerApplicationCategory } from '../../types/logistics';
import type { Seller, UserProfile, VehicleKind } from '../../types/marketplace';

interface BecomePartnerModalProps {
  open: boolean;
  initialCategory?: PartnerApplicationCategory | null;
  onClose: () => void;
}

const PARTNER_CHOICES: Array<{
  id: PartnerApplicationCategory;
  title: string;
  description: string;
  icon: typeof Store;
  accentCls: string;
}> = [
  {
    id: 'seller',
    title: 'Seller',
    description: 'Sell products nationwide with your own verified storefront, order tools, and scheduled payouts.',
    icon: Store,
    accentCls: 'text-emerald-600 dark:text-[#9DFC03]',
  },
  {
    id: 'courier',
    title: 'Courier',
    description: 'Deliver parcels as an independent motorbike, bicycle, car, or van rider with OTP verification.',
    icon: Bike,
    accentCls: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'logistics_partner',
    title: 'Logistics Partner',
    description: 'Register a fleet operator or courier company moving parcels across Kenya.',
    icon: Building2,
    accentCls: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    id: 'pickup_store',
    title: 'Pick Up Store',
    description: 'Operate a secure, lockable, staffed physical store for parcel custody and buyer pickup.',
    icon: MapPin,
    accentCls: 'text-teal-600 dark:text-teal-400',
  },
];

export function BecomePartnerModal({
  open,
  initialCategory = null,
  onClose,
}: BecomePartnerModalProps) {
  const {
    user,
    userProfile,
    isAdmin,
    hasLogisticsPortalAccess,
    courierProfile,
    myCourierProfile,
    showToast,
  } = useMarketplace();
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusResult, setStatusResult] = useState<SellPageStatusResult | null>(null);
  const [allowReapply, setAllowReapply] = useState(false);
  const submittingRef = useRef(false);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(initialCategory ? 2 : 1);
  const [category, setCategory] = useState<PartnerApplicationCategory>(initialCategory || 'seller');

  // Sub-types
  const [sellerType, setSellerType] = useState<'seller_individual' | 'seller_company' | 'seller_brand'>('seller_individual');
  const [logisticsSubType, setLogisticsSubType] = useState<'logistics_company' | 'courier_company' | 'pickup_station_operator'>('logistics_company');

  // Common fields
  const [businessName, setBusinessName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [county, setCounty] = useState('Nairobi');
  const [town, setTown] = useState(KENYA_COUNTY_TOWNS.Nairobi?.[0] || 'CBD / City Centre');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');

  // Seller / Logistics specifics
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [taxPin, setTaxPin] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'mpesa' | 'bank'>('mpesa');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [capacityParcelsPerDay, setCapacityParcelsPerDay] = useState('100');
  const [serviceTownsText, setServiceTownsText] = useState('CBD / City Centre, Westlands');
  const [stationFeeKES, setStationFeeKES] = useState('0');
  const [storageRacksCount, setStorageRacksCount] = useState('10');
  const [operatingHours, setOperatingHours] = useState('Mon–Sat, 8:00 AM – 7:00 PM');
  const [storeSecurityNotes, setStoreSecurityNotes] = useState('');
  const [hasSecurePhysicalStore, setHasSecurePhysicalStore] = useState(false);

  // Courier specifics
  const [vehicleType, setVehicleType] = useState<VehicleKind>('boda');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [nationalIdLast4, setNationalIdLast4] = useState('');

  // Docs & submission
  const [documentUrls, setDocumentUrls] = useState<string[]>([]);
  const [uploadingDocs, setUploadingDocs] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [applicationRef, setApplicationRef] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep(initialCategory ? 2 : 1);
    if (initialCategory) setCategory(initialCategory);
    setContactName((prev) => prev || userProfile?.displayName || user?.displayName || '');
    setEmail((prev) => prev || user?.email || '');
    setPhone((prev) => prev || userProfile?.phone || '');
    setApplicationRef('');
    setFormError('');
    setAllowReapply(false);

    if (!user) {
      setStatusResult({ state: 'guest', sellerStatus: 'none', appliedDate: '' });
      setCheckingStatus(false);
      return;
    }

    let active = true;
    setCheckingStatus(true);
    Promise.all([
      getDoc(doc(db, 'sellers', user.uid)).catch(() => null),
      getDoc(doc(db, 'users', user.uid)).catch(() => null),
      getDocs(
        query(
          collection(db, 'partner_applications'),
          where('applicantUid', '==', user.uid),
          limit(10)
        )
      ).catch(() => null),
    ])
      .then(([sellerSnap, userSnap, appsSnap]) => {
        if (!active) return;
        const sellerDoc = sellerSnap?.exists()
          ? ({ id: sellerSnap.id, ...(sellerSnap.data() as Omit<Seller, 'id'>) } as Seller)
          : null;
        const freshProfile = userSnap?.exists()
          ? ({ uid: userSnap.id, ...(userSnap.data() as Omit<UserProfile, 'uid'>) } as UserProfile)
          : userProfile;
        const applications = appsSnap
          ? appsSnap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PartnerApplication, 'id'>),
            }))
          : [];
        const resolved = resolveSellPageStatus({
          isAuthenticated: true,
          userProfile: freshProfile,
          sellerDoc,
          applications,
          isAdmin,
          hasLogisticsPortalAccess,
          hasCourierAccess: Boolean(courierProfile || myCourierProfile),
        });
        setStatusResult(resolved);
        if (resolved.state === 'rejected' && resolved.prefill) {
          setBusinessName(resolved.prefill.storeName || '');
          setContactName(resolved.prefill.fullName || user.displayName || '');
          setPhone(resolved.prefill.phone || '');
          setAddress(resolved.prefill.location || '');
          setDescription(resolved.prefill.description || '');
          setRegistrationNumber(resolved.prefill.idDocumentRef || '');
          setDocumentUrls(resolved.prefill.documentUrls || []);
        }
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });

    return () => {
      active = false;
    };
  }, [open, initialCategory, user, userProfile, isAdmin, hasLogisticsPortalAccess, courierProfile, myCourierProfile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const countyTowns = KENYA_COUNTY_TOWNS[county] || [county];

  const handleCountyChange = (nextCounty: string) => {
    setCounty(nextCounty);
    const nextTowns = KENYA_COUNTY_TOWNS[nextCounty] || [nextCounty];
    setTown(nextTowns[0] || nextCounty);
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !user) return;
    setUploadingDocs(true);
    try {
      const nextUrls: string[] = [];
      for (const file of Array.from(files).slice(0, 4)) {
        const url = await uploadMarketplaceFile(`partner-applications/${user.uid}`, file);
        nextUrls.push(url);
      }
      setDocumentUrls((prev) => Array.from(new Set([...prev, ...nextUrls])).slice(0, 10));
      showToast(`Uploaded ${nextUrls.length} file(s)`);
    } catch {
      showToast('Could not upload document right now. You can continue without it or try again.', 'error');
    } finally {
      setUploadingDocs(false);
    }
  };

  const isPickupStoreFlow =
    category === 'pickup_store' ||
    (category === 'logistics_partner' && logisticsSubType === 'pickup_station_operator');

  const validateStep2 = (): boolean => {
    setFormError('');
    if (!contactName.trim() || !phone.trim()) {
      setFormError('Please enter your contact name and phone number.');
      return false;
    }
    if (category === 'seller' && !businessName.trim()) {
      setFormError('Please enter your store or business name.');
      return false;
    }
    if ((category === 'logistics_partner' || category === 'pickup_store') && !businessName.trim()) {
      setFormError(
        category === 'pickup_store'
          ? 'Please enter your physical pick up store name.'
          : 'Please enter your company or pickup station name.'
      );
      return false;
    }
    if (isPickupStoreFlow) {
      if (address.trim().length < 5) {
        setFormError('Please enter the exact physical building, shop number, and street address of your store.');
        return false;
      }
      if (!operatingHours.trim()) {
        setFormError('Please specify your store operating hours.');
        return false;
      }
      if (!hasSecurePhysicalStore) {
        setFormError('Pick Up Store partners must confirm they operate a secure, lockable, staffed physical store.');
        return false;
      }
    }
    if (category === 'courier' && !vehiclePlate.trim()) {
      setFormError('Please enter your vehicle registration plate (or BIKE if using a bicycle).');
      return false;
    }
    return true;
  };

  const handleSubmit = async () => {
    if (!user || submittingRef.current || submitting) return;
    if (!agreedTerms) {
      setFormError('Please confirm that your details are accurate before submitting.');
      return;
    }
    setFormError('');
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const maskedPayout = payoutAccount.trim()
        ? payoutAccount.trim().length > 4
          ? `${payoutAccount.trim().slice(0, 3)}****${payoutAccount.trim().slice(-3)}`
          : payoutAccount.trim()
        : 'Pending verification';

      const orgType: PartnerApplication['orgType'] =
        category === 'seller'
          ? sellerType
          : category === 'courier'
            ? 'independent_courier'
            : category === 'pickup_store'
              ? 'pickup_station_operator'
              : logisticsSubType;

      const resolvedBusinessName =
        category === 'courier'
          ? `${contactName.trim()} Courier`
          : businessName.trim();

      const parsedTowns = Array.from(
        new Set(
          serviceTownsText
            .split(/[,;\n]/)
            .map((t) => t.trim())
            .filter(Boolean)
        )
      );

      const categoryLabel =
        category === 'seller'
          ? 'Seller'
          : category === 'courier'
            ? 'Courier'
            : category === 'pickup_store'
              ? 'Pick Up Store'
              : 'Logistics Partner';

      const res = await submitPartnerApplication({
        applicantUid: user.uid,
        applicantEmail: email.trim() || user.email || '',
        applicantName: contactName.trim(),
        category,
        orgType,
        businessName: resolvedBusinessName,
        phone: phone.trim(),
        county,
        town: town.trim() || county,
        address: address.trim() || `${town}, ${county}`,
        description:
          description.trim() ||
          `${categoryLabel} application in ${county}`,
        registrationNumber: registrationNumber.trim() || undefined,
        taxPin: taxPin.trim() || undefined,
        licenseNumber: licenseNumber.trim() || undefined,
        vehicleType: category === 'courier' ? vehicleType : undefined,
        vehiclePlate: category === 'courier' ? vehiclePlate.trim().toUpperCase() : undefined,
        nationalIdLast4: nationalIdLast4.trim().slice(-4) || undefined,
        payoutMethod: category !== 'courier' ? payoutMethod : undefined,
        payoutAccountMasked: category !== 'courier' ? maskedPayout : undefined,
        capacityParcelsPerDay:
          category === 'logistics_partner' && !isPickupStoreFlow ? Number(capacityParcelsPerDay) || 100 : undefined,
        serviceCounties: category === 'logistics_partner' && !isPickupStoreFlow ? [county] : undefined,
        serviceTowns:
          category === 'logistics_partner' && !isPickupStoreFlow
            ? parsedTowns.length
              ? parsedTowns
              : [town]
            : undefined,
        stationFeeKES: isPickupStoreFlow
          ? Math.max(0, Math.round(Number(stationFeeKES) || 0))
          : undefined,
        storageRacksCount: isPickupStoreFlow
          ? Math.max(1, Math.round(Number(storageRacksCount) || 10))
          : undefined,
        hasSecurePhysicalStore: isPickupStoreFlow ? hasSecurePhysicalStore : undefined,
        physicalStoreAddress: isPickupStoreFlow ? address.trim() : undefined,
        operatingHours: isPickupStoreFlow ? operatingHours.trim() : undefined,
        storeSecurityNotes: isPickupStoreFlow ? storeSecurityNotes.trim() || undefined : undefined,
        documentUrls,
      });

      setApplicationRef(res.applicationId);
      setStep(4);
      showToast('Partner application submitted for admin review');
    } catch {
      setFormError('Unable to submit your application right now. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const selectedLabel =
    category === 'seller'
      ? 'Seller'
      : category === 'courier'
        ? 'Courier'
        : category === 'pickup_store'
          ? 'Pick Up Store'
          : 'Logistics Partner';

  const inputCls =
    'w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#171717] dark:focus:border-[#9DFC03]';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="become-partner-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#181818] border-0 sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[12px] w-full sm:max-w-2xl h-full sm:h-auto sm:max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#171717] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div>
            <h2 id="become-partner-modal-title" className="text-[16px] font-extrabold tracking-tight">
              Sell on Bonlee
            </h2>
            <p className="text-[11.5px] text-white/75">
              {statusResult && statusResult.state !== 'new_user' && !(statusResult.state === 'rejected' && allowReapply)
                ? 'Account status'
                : step === 1
                  ? 'Step 1 of 3 · Choose your category'
                  : step === 2
                    ? `Step 2 of 3 · ${selectedLabel} details`
                    : step === 3
                      ? 'Step 3 of 3 · Documents & submit for approval'
                      : 'Application received'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close partner modal"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        {user &&
          !checkingStatus &&
          (!statusResult || statusResult.state === 'new_user' || (statusResult.state === 'rejected' && allowReapply)) &&
          step < 4 && (
          <div className="px-5 pt-3 pb-2 border-b border-slate-200 dark:border-white/10 flex items-center gap-2 text-[11.5px] font-semibold">
            {[
              { id: 1, label: '1. Partner Type' },
              { id: 2, label: '2. Registration Form' },
              { id: 3, label: '3. Documents & Submit' },
            ].map((s) => (
              <div
                key={s.id}
                className={`flex-1 text-center py-1.5 rounded-[6px] transition-colors ${
                  step === s.id
                    ? 'bg-[#9DFC03] text-[#171717] font-bold'
                    : step > s.id
                      ? 'bg-emerald-50 dark:bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]'
                      : 'bg-slate-100 dark:bg-[#242424] text-slate-500 dark:text-[#A3A3A3]'
                }`}
              >
                {s.label}
              </div>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-[13px]">
          {checkingStatus ? (
            <div className="text-center py-10 space-y-2">
              <Loader2 className="w-7 h-7 animate-spin text-[#00C853] mx-auto" />
              <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
                Checking your account status...
              </p>
            </div>
          ) : !user || (statusResult && statusResult.state !== 'new_user' && !(statusResult.state === 'rejected' && allowReapply)) ? (
            <SellStatusPanel
              compact
              status={statusResult || { state: 'guest', sellerStatus: 'none', appliedDate: '' }}
              onEditReapply={() => setAllowReapply(true)}
              onNavigateAction={onClose}
            />
          ) : step === 1 ? (
            <div className="space-y-4">
              <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
                Select the partner program you would like to apply for. Official partner accounts are registered and activated by Bonlee administrators after review.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                {PARTNER_CHOICES.map((choice) => {
                  const Icon = choice.icon;
                  const active = category === choice.id;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() => setCategory(choice.id)}
                      className={`h-full text-left p-4 rounded-[10px] border flex flex-col gap-2 transition-all cursor-pointer ${
                        active
                          ? 'border-[#171717] dark:border-[#9DFC03] bg-[#F3F5F2] dark:bg-[#242424] ring-1 ring-[#171717] dark:ring-[#9DFC03]'
                          : 'border-slate-200 dark:border-white/10 hover:border-slate-400 dark:hover:border-white/25 bg-white dark:bg-[#1E1E1E]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className={`w-5 h-5 shrink-0 ${choice.accentCls}`} />
                        <p className="font-extrabold text-[14px] text-slate-900 dark:text-white leading-none">
                          {choice.title}
                        </p>
                      </div>
                      <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-[#B3B3B3]">
                        {choice.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : step === 2 ? (
            <div className="space-y-3.5">
              {category === 'seller' && (
                <div>
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                    Seller Account Type
                  </label>
                  <select
                    value={sellerType}
                    onChange={(e) => setSellerType(e.target.value as typeof sellerType)}
                    className={inputCls}
                  >
                    <option value="seller_individual">Individual Seller</option>
                    <option value="seller_company">Registered Company</option>
                    <option value="seller_brand">Official Brand</option>
                  </select>
                </div>
              )}

              {category === 'logistics_partner' && (
                <div>
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                    Logistics Partner Type
                  </label>
                  <select
                    value={logisticsSubType}
                    onChange={(e) => setLogisticsSubType(e.target.value as typeof logisticsSubType)}
                    className={inputCls}
                  >
                    <option value="logistics_company">Logistics Company (Fleet / Hubs)</option>
                    <option value="courier_company">Courier Company (Riders &amp; Dispatch)</option>
                    <option value="pickup_station_operator">Pickup Station Operator</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {category !== 'courier' && (
                  <div className="sm:col-span-2">
                    <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                      {category === 'seller'
                        ? 'Store / Business Name *'
                        : isPickupStoreFlow
                          ? 'Physical Pick Up Store Name *'
                          : 'Company Name *'}
                    </label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder={
                        category === 'seller'
                          ? 'e.g. RiftTech Electronics'
                          : isPickupStoreFlow
                            ? 'e.g. Westlands Arcade Collection Desk'
                            : 'e.g. SwiftLink Express Ltd'
                      }
                      className={inputCls}
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                    Contact Full Name *
                  </label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Full legal name"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 0712 345 678"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                    County *
                  </label>
                  <select
                    value={county}
                    onChange={(e) => handleCountyChange(e.target.value)}
                    className={inputCls}
                  >
                    {KENYA_COUNTIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                    Town *
                  </label>
                  <select
                    value={town}
                    onChange={(e) => setTown(e.target.value)}
                    className={inputCls}
                  >
                    {countyTowns.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                {category === 'courier' ? (
                  <>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        Vehicle Type *
                      </label>
                      <select
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value as VehicleKind)}
                        className={inputCls}
                      >
                        <option value="boda">Boda / Motorbike</option>
                        <option value="bicycle">Bicycle</option>
                        <option value="car">Car</option>
                        <option value="van">Van</option>
                        <option value="truck">Truck</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        Vehicle Plate *
                      </label>
                      <input
                        type="text"
                        value={vehiclePlate}
                        onChange={(e) => setVehiclePlate(e.target.value)}
                        placeholder="e.g. KMCX 123A"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        Driving License / Permit Ref
                      </label>
                      <input
                        type="text"
                        value={licenseNumber}
                        onChange={(e) => setLicenseNumber(e.target.value)}
                        placeholder="Optional reference"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        National ID (Last 4 Digits)
                      </label>
                      <input
                        type="text"
                        maxLength={4}
                        value={nationalIdLast4}
                        onChange={(e) => setNationalIdLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="1234"
                        className={inputCls}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="sm:col-span-2">
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        {isPickupStoreFlow
                          ? 'Physical Store Address (Building, Shop No. & Street) *'
                          : 'Street / Building Address'}
                      </label>
                      <input
                        type="text"
                        required={isPickupStoreFlow}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder={
                          isPickupStoreFlow
                            ? 'e.g. Ground Floor, Shop B4, Sarit Arcade, Karuna Rd'
                            : 'Building, floor, or landmark'
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        Business Reg / Permit No.
                      </label>
                      <input
                        type="text"
                        value={registrationNumber}
                        onChange={(e) => setRegistrationNumber(e.target.value)}
                        placeholder="Optional"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        Tax PIN
                      </label>
                      <input
                        type="text"
                        value={taxPin}
                        onChange={(e) => setTaxPin(e.target.value)}
                        placeholder="Optional"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        Payout Method
                      </label>
                      <select
                        value={payoutMethod}
                        onChange={(e) => setPayoutMethod(e.target.value as 'mpesa' | 'bank')}
                        className={inputCls}
                      >
                        <option value="mpesa">M-Pesa</option>
                        <option value="bank">Bank Transfer</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                        Payout Account / Phone (Masked)
                      </label>
                      <input
                        type="text"
                        value={payoutAccount}
                        onChange={(e) => setPayoutAccount(e.target.value)}
                        placeholder="e.g. 0712***678"
                        className={inputCls}
                      />
                    </div>

                    {isPickupStoreFlow && (
                      <div className="sm:col-span-2 p-3.5 rounded-[8px] bg-[#F3F5F2] dark:bg-[#15803D]/15 border border-[#15803D]/25 space-y-3">
                        <p className="inline-flex items-center gap-2 text-[12.5px] font-bold text-[#15803D] dark:text-[#4ADE80]">
                          <Store className="w-4 h-4 shrink-0" />
                          <span>Secure Physical Store Requirement</span>
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11.5px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                              Prepaid Shipping Price (KES)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={stationFeeKES}
                              onChange={(e) => setStationFeeKES(e.target.value)}
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="block text-[11.5px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                              Storage Racks / Bins
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={storageRacksCount}
                              onChange={(e) => setStorageRacksCount(e.target.value)}
                              className={inputCls}
                            />
                          </div>
                          <div>
                            <label className="block text-[11.5px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                              Operating Hours *
                            </label>
                            <input
                              type="text"
                              required
                              value={operatingHours}
                              onChange={(e) => setOperatingHours(e.target.value)}
                              placeholder="Mon–Sat, 8AM–7PM"
                              className={inputCls}
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11.5px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                            Store Security Features (Optional)
                          </label>
                          <input
                            type="text"
                            value={storeSecurityNotes}
                            onChange={(e) => setStoreSecurityNotes(e.target.value)}
                            placeholder="e.g. Lockable steel cabinet, CCTV, full-time attendant, mall security"
                            className={inputCls}
                          />
                        </div>
                        <label className="flex items-start gap-2 text-[12px] text-teal-950 dark:text-teal-100 cursor-pointer font-medium">
                          <input
                            type="checkbox"
                            checked={hasSecurePhysicalStore}
                            onChange={(e) => setHasSecurePhysicalStore(e.target.checked)}
                            className="mt-0.5 accent-[#15803D]"
                          />
                          <span>
                            I confirm this is a secure, lockable, staffed physical store suitable for parcel custody and buyer pickup. *
                          </span>
                        </label>
                      </div>
                    )}

                    {category === 'logistics_partner' && logisticsSubType !== 'pickup_station_operator' && (
                      <>
                        <div>
                          <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                            Daily Parcel Capacity
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={capacityParcelsPerDay}
                            onChange={(e) => setCapacityParcelsPerDay(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div>
                          <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                            Service Towns (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={serviceTownsText}
                            onChange={(e) => setServiceTownsText(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </>
                    )}
                  </>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-[11.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">
                    Brief Description
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Tell us about your products, fleet, or pickup location..."
                    className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#171717] dark:focus:border-[#9DFC03]"
                  />
                </div>
              </div>
            </div>
          ) : step === 3 ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-[8px] bg-[#F3F5F2] dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-1.5 text-[12.5px]">
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-emerald-600 dark:text-[#9DFC03]" />
                  <span>Application Summary — {selectedLabel}</span>
                </p>
                <p className="text-slate-700 dark:text-[#D4D4D4]">
                  <strong>Name:</strong> {category === 'courier' ? contactName : businessName}
                </p>
                <p className="text-slate-700 dark:text-[#D4D4D4]">
                  <strong>Contact:</strong> {contactName} · {phone}
                </p>
                <p className="text-slate-700 dark:text-[#D4D4D4]">
                  <strong>Location:</strong> {town}, {county}
                </p>
                {isPickupStoreFlow && (
                  <>
                    <p className="text-slate-700 dark:text-[#D4D4D4]">
                      <strong>Physical Store Address:</strong> {address}
                    </p>
                    <p className="text-slate-700 dark:text-[#D4D4D4]">
                      <strong>Operating Hours:</strong> {operatingHours}
                    </p>
                    <p className="text-[#15803D] dark:text-[#9DFC03] font-semibold">
                      Secure physical store confirmed
                    </p>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4]">
                  Supporting Documents (Optional — ID, Business Permit, or License)
                </p>
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#242424] hover:bg-slate-50 dark:hover:bg-[#2A2A2A] text-[12px] font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>{uploadingDocs ? 'Uploading...' : 'Attach Document(s)'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf"
                    disabled={uploadingDocs}
                    className="hidden"
                    onChange={(e) => handleUploadFiles(e.target.files)}
                  />
                </label>
                {documentUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {documentUrls.map((url, idx) => (
                      <span
                        key={url}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 dark:bg-[#242424] text-[11.5px]"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Document {idx + 1}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 text-[12px] text-slate-700 dark:text-[#D4D4D4] cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="mt-0.5 accent-[#171717] dark:accent-[#9DFC03]"
                />
                <span>
                  I confirm these details are accurate and understand that Bonlee administrators review and register all partner accounts.
                </span>
              </label>
            </div>
          ) : (
            <div className="py-6 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-[#15803D] dark:text-[#9DFC03] mx-auto" />
              <h3 className="text-[18px] font-extrabold text-slate-900 dark:text-white">
                {selectedLabel} Application Submitted
              </h3>
              <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] max-w-md mx-auto">
                Thank you! An Bonlee administrator will review your details and register your partner account once approved.
              </p>
              {applicationRef && (
                <p className="inline-block px-3 py-1 rounded bg-slate-100 dark:bg-[#242424] text-[12px] font-mono font-bold text-slate-800 dark:text-white">
                  Ref: {applicationRef.slice(0, 10).toUpperCase()}
                </p>
              )}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-[32px] px-3.5 bg-[#171717] dark:bg-[#9DFC03] text-white dark:text-[#171717] font-bold rounded-[6px] text-[12px] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {formError && (
            <p className="text-[12px] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-[6px] px-3 py-2">
              {formError}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        {user &&
          !checkingStatus &&
          (!statusResult || statusResult.state === 'new_user' || (statusResult.state === 'rejected' && allowReapply)) &&
          step < 4 && (
          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141414] flex items-center justify-between gap-2">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setStep((prev) => (prev === 3 ? 2 : 1));
                }}
                className="h-[32px] px-3 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#242424] text-slate-800 dark:text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="h-[32px] px-3 rounded-[6px] text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white text-[12px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
            )}

            {step === 1 && (
              <button
                type="button"
                onClick={() => setStep(2)}
                className="h-[32px] px-3.5 rounded-[6px] bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 2 && (
              <button
                type="button"
                onClick={() => {
                  if (validateStep2()) setStep(3);
                }}
                className="h-[32px] px-3.5 rounded-[6px] bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Review &amp; Continue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 3 && (
              <button
                type="button"
                disabled={submitting || uploadingDocs}
                onClick={() => void handleSubmit()}
                className="px-5 py-2 rounded-[6px] bg-[#9DFC03] hover:bg-[#8de600] disabled:opacity-50 text-[#171717] text-[12.5px] font-bold cursor-pointer"
              >
                {submitting ? 'Submitting...' : `Submit ${selectedLabel} Application`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
