import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bike,
  Building2,
  CheckCircle2,
  FileText,
  MapPin,
  ShieldCheck,
  Truck,
  Upload,
} from 'lucide-react';
import { KENYA_COUNTIES, KENYA_COUNTY_TOWNS } from '../data/kenyaLocations';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { uploadMarketplaceFile } from '../lib/firebase';
import { registerPartnerApplication } from '../services/logisticsService';
import type {
  DeliveryMethodCode,
  PartnerOrgType,
  VerificationDocType,
} from '../types/logistics';
import type { VehicleKind } from '../types/marketplace';
import { SeoHead } from '../components/common/SeoHead';
import { PresetPickupAddressPicker } from '../components/common/PresetPickupAddressPicker';

const PARTNER_TYPE_CARDS: Array<{
  type: Exclude<PartnerOrgType, 'adbay_internal'>;
  title: string;
  subtitle: string;
  dashboardLink: string;
  defaultCapabilities: DeliveryMethodCode[];
  icon: typeof Truck;
}> = [
  {
    type: 'logistics_company',
    title: 'Logistics Company',
    subtitle:
      'Intercounty fleet operators, sorting hubs, multi-branch networks, rate cards, and GPS-tracked carriers.',
    dashboardLink: '/logistics',
    defaultCapabilities: ['home_delivery', 'office_delivery', 'pickup_station', 'intercounty_hub'],
    icon: Building2,
  },
  {
    type: 'courier_company',
    title: 'Courier Company',
    subtitle:
      'Independent urban and regional courier agencies with dispatch officers, riders, operating zones, and rate sheets.',
    dashboardLink: '/courier-company',
    defaultCapabilities: ['home_delivery', 'office_delivery', 'pickup_station', 'seller_direct'],
    icon: Truck,
  },
  {
    type: 'independent_courier',
    title: 'Independent Courier',
    subtitle:
      'Individual motorbike, boda, bicycle, or van riders picking up from sellers and verifying buyer delivery OTPs.',
    dashboardLink: '/courier',
    defaultCapabilities: ['home_delivery', 'seller_direct'],
    icon: Bike,
  },
  {
    type: 'pickup_station_operator',
    title: 'Pick Up Store',
    subtitle:
      'Secure, lockable, staffed physical stores receiving parcels, managing storage bins, and verifying pickup OTPs.',
    dashboardLink: '/station',
    defaultCapabilities: ['pickup_station'],
    icon: MapPin,
  },
];

export function PartnerRegisterPage() {
  const { user, userProfile, isAdmin, openBecomePartnerModal, myLogisticsCompany, myCourierProfile, pickupStations, showToast } = useMarketplace();
  const { confirmAction } = useConfirmAction();

  const [orgType, setOrgType] = useState<Exclude<PartnerOrgType, 'adbay_internal'>>('logistics_company');
  const [companyName, setCompanyName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [taxPin, setTaxPin] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [county, setCounty] = useState('Nairobi');
  const [town, setTown] = useState(KENYA_COUNTY_TOWNS.Nairobi?.[0] || 'CBD / City Centre');
  const [contactName, setContactName] = useState(userProfile?.displayName || user?.displayName || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [description, setDescription] = useState('');
  const [capacityParcelsPerDay, setCapacityParcelsPerDay] = useState('150');
  const [serviceCounties, setServiceCounties] = useState<string[]>(['Nairobi']);
  const [serviceTownsText, setServiceTownsText] = useState('CBD / City Centre, Westlands');
  const [capabilities, setCapabilities] = useState<DeliveryMethodCode[]>([
    'home_delivery',
    'office_delivery',
    'pickup_station',
    'intercounty_hub',
  ]);
  const [fleetSummary, setFleetSummary] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [insuranceRef, setInsuranceRef] = useState('');
  const [settlementMethod, setSettlementMethod] = useState<'mpesa' | 'bank'>('mpesa');
  const [settlementAccount, setSettlementAccount] = useState('');

  // Independent courier specifics
  const [vehicleType, setVehicleType] = useState<VehicleKind>('boda');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [nationalIdLast4, setNationalIdLast4] = useState('');

  // Pickup station specifics
  const [stationName, setStationName] = useState('');
  const [stationPriceKES, setStationPriceKES] = useState('0');
  const [storageRacksCount, setStorageRacksCount] = useState('10');

  // Document uploads
  const [docType, setDocType] = useState<VerificationDocType>('certificate_of_incorporation');
  const [uploadedDocs, setUploadedDocs] = useState<
    Array<{ docType: VerificationDocType; label: string; fileUrl: string }>
  >([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedEntity, setSubmittedEntity] = useState<{
    entityId: string;
    orgType: Exclude<PartnerOrgType, 'adbay_internal'>;
  } | null>(null);

  const selectedTypeMeta = useMemo(
    () => PARTNER_TYPE_CARDS.find((c) => c.type === orgType) || PARTNER_TYPE_CARDS[0],
    [orgType]
  );

  const handleSelectOrgType = (nextType: Exclude<PartnerOrgType, 'adbay_internal'>) => {
    setOrgType(nextType);
    const meta = PARTNER_TYPE_CARDS.find((c) => c.type === nextType);
    if (meta) setCapabilities([...meta.defaultCapabilities]);
  };

  const toggleCounty = (targetCounty: string) => {
    setServiceCounties((prev) =>
      prev.includes(targetCounty)
        ? prev.filter((c) => c !== targetCounty)
        : [...prev, targetCounty].slice(0, 47)
    );
  };

  const toggleCapability = (cap: DeliveryMethodCode) => {
    setCapabilities((prev) => (prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap]));
  };

  const handleUploadDoc = async (files: FileList | null) => {
    if (!files || files.length === 0 || !user) return;
    setUploading(true);
    try {
      const additions: Array<{ docType: VerificationDocType; label: string; fileUrl: string }> = [];
      for (const file of Array.from(files).slice(0, 4)) {
        const fileUrl = await uploadMarketplaceFile(`partner-kyc/${user.uid}`, file);
        additions.push({
          docType,
          label: `${docType.replace(/_/g, ' ')} — ${file.name}`,
          fileUrl,
        });
      }
      setUploadedDocs((prev) => [...prev, ...additions].slice(0, 12));
      showToast(`Uploaded ${additions.length} verification file(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!user.emailVerified) {
      showToast('Please verify your email address before applying as a logistics partner.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: `Submit ${selectedTypeMeta.title} Application?`,
      message: `Register "${companyName.trim() || selectedTypeMeta.title}" in ${county} County for admin KYC verification?`,
      confirmLabel: 'Submit Application',
    });
    if (!ok) return;
    setSubmitting(true);
    try {
      const maskedSettlement = settlementAccount.trim()
        ? settlementAccount.trim().length > 4
          ? `${settlementAccount.trim().slice(0, 3)}****${settlementAccount.trim().slice(-3)}`
          : settlementAccount.trim()
        : 'Pending verification';

      const parsedTowns = Array.from(
        new Set(
          serviceTownsText
            .split(/[,;\n]/)
            .map((t) => t.trim())
            .filter(Boolean)
        )
      );

      const resolvedName =
        orgType === 'pickup_station_operator'
          ? stationName.trim() || companyName.trim() || `${town} Collection Station`
          : companyName.trim() ||
            (orgType === 'independent_courier'
              ? `${contactName.trim() || 'Rider'} Express`
              : 'Kenya Logistics Partner');

      const res = await registerPartnerApplication({
        applicantUid: user.uid,
        applicantEmail: user.email || '',
        applicantName: contactName.trim() || user.displayName || 'Partner Admin',
        orgType,
        companyName: resolvedName,
        registrationNumber: registrationNumber.trim() || undefined,
        taxPin: taxPin.trim() || undefined,
        businessAddress: businessAddress.trim(),
        county,
        town,
        phone: phone.trim(),
        description: description.trim() || `${selectedTypeMeta.title} operating in ${county}`,
        capacityParcelsPerDay: Math.max(5, Number(capacityParcelsPerDay) || 50),
        deliveryCapabilities: capabilities,
        serviceCounties: serviceCounties.length ? serviceCounties : [county],
        serviceTowns: parsedTowns.length ? parsedTowns : [town],
        fleetSummary: fleetSummary.trim() || undefined,
        licenseNumber: licenseNumber.trim() || undefined,
        insuranceRef: insuranceRef.trim() || undefined,
        settlementMethod,
        settlementAccountMasked: maskedSettlement,
        vehicleType,
        vehiclePlate: vehiclePlate.trim() || undefined,
        nationalIdLast4: nationalIdLast4.trim() || undefined,
        stationFeeKES: Math.max(0, Math.round(Number(stationPriceKES) || 0)),
        storageRacksCount: Number(storageRacksCount) || 10,
        documents: uploadedDocs,
      });

      setSubmittedEntity({ entityId: res.entityId, orgType });
      showToast('Partner registration submitted — Status: Pending Admin Approval');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit partner application', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const getEntityPortalLink = (type: Exclude<PartnerOrgType, 'adbay_internal'>, entityId?: string) => {
    if (type === 'logistics_company') return entityId ? `/logistics/${entityId}` : '/logistics';
    if (type === 'courier_company') return entityId ? `/courier-company/${entityId}` : '/courier-company';
    if (type === 'pickup_station_operator') return entityId ? `/station/${entityId}` : '/station';
    return '/courier';
  };

  const inputCls =
    'w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[13px] focus:outline-none focus:border-[#0F172A] dark:focus:border-[#9dfc03]';

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
        <SeoHead
          title="Partner Onboarding | adBay Logistics Network"
          description="Register a Logistics Company, Courier Company, Independent Courier, or Pickup Station on adBay Kenya."
        />
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-6 space-y-3">
          <Truck className="w-10 h-10 text-[#0F172A] dark:text-[#9dfc03] mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            adBay National Logistics Partner Registration
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Sign in to apply as a Logistics Company, Courier Company, Independent Courier Rider, or Pickup Station Operator across Kenya.
          </p>
          <Link
            to="/auth"
            className="inline-block px-5 py-2 bg-[#9dfc03] hover:bg-[#8de600] text-[#0F172A] font-bold rounded-[6px] text-[13px]"
          >
            Sign In to Continue
          </Link>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
        <SeoHead
          title="Become Partner | adBay"
          description="Submit your partner application to join adBay as a Seller, Courier, or Logistics Partner."
        />
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-6 space-y-4">
          <ShieldCheck className="w-10 h-10 text-[#15803D] dark:text-[#9dfc03] mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Admin-Only Partner Registration
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Only adBay administrators register partner accounts directly. Apply through the multistep partner application form and our team will review and activate your account.
          </p>
          <button
            type="button"
            onClick={() => openBecomePartnerModal('logistics_partner')}
            className="inline-flex items-center justify-center px-5 py-2.5 bg-[#9dfc03] hover:bg-[#8de600] text-[#171717] font-bold rounded-full text-[13px] cursor-pointer"
          >
            Become Partner
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full sm:max-w-5xl sm:mx-auto px-0 sm:px-6 py-2.5 sm:py-6 space-y-3 sm:space-y-5">
      <SeoHead
        title="Register Delivery & Logistics Partner | adBay"
        description="Apply for one of 4 independent partner accounts on adBay's central Kenya logistics network."
      />

      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">
            adBay Central Logistics — Partner Onboarding
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Choose your operational account type below. All applications require adBay administrator approval before dispatch eligibility.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {myLogisticsCompany && (
            <Link
              to={getEntityPortalLink(
                myLogisticsCompany.companyType === 'courier_company' ? 'courier_company' : 'logistics_company',
                myLogisticsCompany.id
              )}
              className="px-4 py-2 bg-[#9dfc03] text-[#0F172A] font-bold rounded-[6px] text-[12.5px]"
            >
              Open Partner Portal ({myLogisticsCompany.companyName})
            </Link>
          )}
          {myCourierProfile && (
            <Link
              to="/courier"
              className="px-4 py-2 bg-slate-100 dark:bg-[#242424] text-slate-900 dark:text-white font-bold rounded-[6px] text-[12.5px]"
            >
              Open Rider Portal ({myCourierProfile.fullName})
            </Link>
          )}
        </div>
      </div>

      {submittedEntity && (
        <div className="p-4 bg-white dark:bg-[#181818] border border-slate-300 dark:border-[#9dfc03]/40 rounded-[10px] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#0F172A] dark:text-[#9dfc03] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">
                Application Submitted — Pending Admin Approval
              </p>
              <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
                Your application and compliance documents have been received and are awaiting review.
              </p>
            </div>
          </div>
          <Link
            to={getEntityPortalLink(submittedEntity.orgType, submittedEntity.entityId)}
            className="px-4 py-2 bg-[#9dfc03] text-[#0F172A] font-bold rounded-[6px] text-[12.5px]"
          >
            Open {selectedTypeMeta.title} Portal
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
        {PARTNER_TYPE_CARDS.map((card) => {
          const Icon = card.icon;
          const active = orgType === card.type;
          return (
            <button
              key={card.type}
              type="button"
              onClick={() => handleSelectOrgType(card.type)}
              className={`h-full flex flex-col justify-between text-left p-4 rounded-[10px] border transition-colors ${
                active
                  ? 'bg-[#9dfc03] border-[#0F172A] text-[#0F172A]'
                  : 'bg-white dark:bg-[#181818] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white hover:border-slate-400'
              }`}
            >
              <div className="space-y-2">
                <Icon className="w-5 h-5" />
                <p className="font-bold text-[14px]">{card.title}</p>
                <p className={`text-[12px] ${active ? 'text-[#0F172A]/85' : 'text-slate-600 dark:text-[#B3B3B3]'}`}>
                  {card.subtitle}
                </p>
              </div>
              <span className="mt-3 pt-2 border-t border-black/10 dark:border-white/10 text-[11px] font-bold uppercase tracking-wider">
                {active ? 'Selected Account Type' : 'Select Account Type'}
              </span>
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-5 space-y-4 text-[13px]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
            {selectedTypeMeta.title} Registration &amp; Compliance Form
          </h2>
          <span className="px-2.5 py-0.5 rounded bg-slate-100 dark:bg-[#242424] text-[11.5px] font-bold text-slate-700 dark:text-[#D4D4D4]">
            Admin Approval Required
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              {orgType === 'independent_courier' ? 'Rider Trading / Dispatch Name *' : 'Legal / Company Name *'}
            </label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder={
                orgType === 'pickup_station_operator'
                  ? 'e.g. Kilimani Express Collection Hub'
                  : 'e.g. Safari Linehaul Logistics Ltd'
              }
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Registration / National ID Ref *
            </label>
            <input
              type="text"
              required
              value={registrationNumber}
              onChange={(e) => setRegistrationNumber(e.target.value)}
              placeholder="PVT-2026-9941 or ID Ref"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              KRA PIN (Optional)
            </label>
            <input
              type="text"
              value={taxPin}
              onChange={(e) => setTaxPin(e.target.value)}
              placeholder="P051XXXXXXX"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Primary Contact Full Name *
            </label>
            <input
              type="text"
              required
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Operations Phone Number *
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+254712345678"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Daily Parcel Capacity *
            </label>
            <input
              type="number"
              min={5}
              required
              value={capacityParcelsPerDay}
              onChange={(e) => setCapacityParcelsPerDay(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Headquarters County *
            </label>
            <select
              value={county}
              onChange={(e) => {
                const nextCounty = e.target.value;
                setCounty(nextCounty);
                setTown((KENYA_COUNTY_TOWNS[nextCounty] || [])[0] || '');
              }}
              className={inputCls}
            >
              {KENYA_COUNTIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Headquarters Town *
            </label>
            <select
              required
              value={town}
              onChange={(e) => setTown(e.target.value)}
              className={inputCls}
            >
              {!(KENYA_COUNTY_TOWNS[county] || []).includes(town) && town.trim() && (
                <option value={town}>{town}</option>
              )}
              {(KENYA_COUNTY_TOWNS[county] || [county]).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Physical Business Address *
            </label>
            <input
              type="text"
              required
              value={businessAddress}
              onChange={(e) => setBusinessAddress(e.target.value)}
              placeholder="Building, Road, Floor / Suite"
              className={inputCls}
            />
          </div>
        </div>

        {orgType === 'independent_courier' && (
          <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Vehicle / Bike Type *
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleKind)}
                className={inputCls}
              >
                <option value="boda">Boda Boda</option>
                <option value="motorbike">Motorbike</option>
                <option value="van">Delivery Van</option>
                <option value="pickup">Pickup</option>
                <option value="truck">Cargo Truck</option>
                <option value="bicycle">Bicycle</option>
              </select>
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Vehicle Registration Plate
              </label>
              <input
                type="text"
                value={vehiclePlate}
                onChange={(e) => setVehiclePlate(e.target.value)}
                placeholder="KMFA 123B"
                className={`${inputCls} uppercase`}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                National ID Last 4 Digits
              </label>
              <input
                type="text"
                maxLength={4}
                value={nationalIdLast4}
                onChange={(e) => setNationalIdLast4(e.target.value)}
                placeholder="4812"
                className={inputCls}
              />
            </div>
          </div>
        )}

        {orgType === 'pickup_station_operator' && (
          <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] space-y-3">
            {pickupStations.some((s) => s.active !== false && s.status === 'approved') && (
              <PresetPickupAddressPicker
                stations={pickupStations}
                selectedStationId=""
                onSelectStation={(st) => {
                  if (st) {
                    setCounty(st.county);
                    setTown(st.town);
                    setStationName(st.name);
                    setStationPriceKES(String(Math.max(0, Number(st.feeKES) || 0)));
                    setBusinessAddress(st.address);
                  }
                }}
                title="Use Preset Pickup Address (Optional)"
                subtitle="Select an existing approved station address to pre-fill County, Town, Station Name, Price, and Address."
                showNoneOption
                noneLabel="-- Choose a preset pickup address to pre-fill --"
                inputClassName={inputCls}
              />
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  1. County *
                </label>
                <select
                  value={county}
                  onChange={(e) => {
                    const nextCounty = e.target.value;
                    setCounty(nextCounty);
                    setTown((KENYA_COUNTY_TOWNS[nextCounty] || [])[0] || nextCounty);
                  }}
                  className={inputCls}
                >
                  {KENYA_COUNTIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  2. Town *
                </label>
                <select
                  required
                  value={town}
                  onChange={(e) => setTown(e.target.value)}
                  className={inputCls}
                >
                  {!(KENYA_COUNTY_TOWNS[county] || []).includes(town) && town.trim() && (
                    <option value={town}>{town}</option>
                  )}
                  {(KENYA_COUNTY_TOWNS[county] || [county]).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  3. Pickup Station *
                </label>
                <input
                  type="text"
                  required
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  placeholder="e.g. Kilimani Argwings Point"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  4. Price (Prepaid Shipping KES)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={stationPriceKES}
                  onChange={(e) => setStationPriceKES(e.target.value)}
                  placeholder="0 = default rate"
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <p className="text-[11.5px] font-medium text-[#15803D] dark:text-[#1DB954]">
                Buyer collection fee at station: KES 0 (Price + shipping prepaid online). Must operate a secure, lockable, staffed physical store.
              </p>
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  Storage Racks / Bins Count
                </label>
                <input
                  type="number"
                  min={1}
                  value={storageRacksCount}
                  onChange={(e) => setStorageRacksCount(e.target.value)}
                  className={`${inputCls} tabular-nums`}
                />
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Fleet Summary / Equipment
            </label>
            <input
              type="text"
              value={fleetSummary}
              onChange={(e) => setFleetSummary(e.target.value)}
              placeholder="e.g. 6 Vans, 14 Motorbikes"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              NTSA / Courier License Ref
            </label>
            <input
              type="text"
              value={licenseNumber}
              onChange={(e) => setLicenseNumber(e.target.value)}
              placeholder="CAK / NTSA License #"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Goods-in-Transit Insurance Ref
            </label>
            <input
              type="text"
              value={insuranceRef}
              onChange={(e) => setInsuranceRef(e.target.value)}
              placeholder="Policy Number"
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Settlement Payout Channel *
            </label>
            <div className="flex gap-2">
              <select
                value={settlementMethod}
                onChange={(e) => setSettlementMethod(e.target.value as 'mpesa' | 'bank')}
                className="h-9 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-[12px]"
              >
                <option value="mpesa">M-Pesa</option>
                <option value="bank">Bank</option>
              </select>
              <input
                type="text"
                required
                value={settlementAccount}
                onChange={(e) => setSettlementAccount(e.target.value)}
                placeholder={settlementMethod === 'mpesa' ? 'Paybill / 07...' : 'Bank & Account #'}
                className={inputCls}
              />
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4]">
            Delivery Capabilities
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['home_delivery', 'Home Delivery'],
                ['office_delivery', 'Office Delivery'],
                ['pickup_station', 'Pickup Station'],
                ['seller_direct', 'Direct Seller Delivery'],
                ['intercounty_hub', 'Intercounty Linehaul'],
              ] as const
            ).map(([capId, label]) => {
              const selected = capabilities.includes(capId);
              return (
                <button
                  key={capId}
                  type="button"
                  onClick={() => toggleCapability(capId)}
                  className={`px-3 py-1 rounded-[6px] text-[12px] font-semibold border ${
                    selected
                      ? 'bg-[#9dfc03] border-[#0F172A] text-[#0F172A]'
                      : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#B3B3B3]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4]">
            Operating Counties across Kenya ({serviceCounties.length} selected)
          </p>
          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 border border-slate-200 dark:border-white/10 rounded-[6px]">
            {KENYA_COUNTIES.map((c) => {
              const picked = serviceCounties.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggleCounty(c)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    picked
                      ? 'bg-[#9dfc03] border-[#0F172A] text-[#0F172A]'
                      : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#B3B3B3]'
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
          <input
            type="text"
            value={serviceTownsText}
            onChange={(e) => setServiceTownsText(e.target.value)}
            placeholder="Primary towns covered (comma-separated) or All Towns"
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
            Operational Description &amp; SLA Statement
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe dispatch cutoffs, cold-chain/fragile handling, and regional stations..."
            className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[13px]"
          />
        </div>

        <div className="p-3.5 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0F172A] dark:text-[#9dfc03]" />
              <span>Licences, Insurance &amp; KYC Verification Documents</span>
            </p>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as VerificationDocType)}
              className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[12px]"
            >
              <option value="certificate_of_incorporation">Certificate of Incorporation</option>
              <option value="business_permit">County Business Permit</option>
              <option value="insurance_cover">Goods-in-Transit Insurance</option>
              <option value="ntsa_license">NTSA / CAK Courier License</option>
              <option value="national_id">National ID Copy</option>
              <option value="driving_license">Driving License</option>
              <option value="station_lease">Station Premises Lease</option>
              <option value="tax_pin">KRA Tax Compliance</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-[#181818] border border-slate-300 dark:border-white/15 rounded-[6px] cursor-pointer text-[12px] font-semibold">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Attach Compliance File'}</span>
              <input
                type="file"
                multiple
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => handleUploadDoc(e.target.files)}
              />
            </label>
            <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
              {uploadedDocs.length} compliance document(s) attached
            </span>
          </div>
          {uploadedDocs.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {uploadedDocs.map((d, idx) => (
                <span
                  key={`${d.fileUrl}-${idx}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[11.5px]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="max-w-[200px] truncate">{d.label}</span>
                  <button
                    type="button"
                    onClick={() => setUploadedDocs((p) => p.filter((_, i) => i !== idx))}
                    className="text-red-600 font-bold ml-1"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || uploading}
          className="w-full py-2.5 bg-[#9dfc03] hover:bg-[#8de600] disabled:opacity-50 text-[#0F172A] font-black rounded-[6px] text-[13.5px]"
        >
          {submitting ? 'Submitting Partner Application...' : `Submit ${selectedTypeMeta.title} Application`}
        </button>
      </form>
    </div>
  );
}
