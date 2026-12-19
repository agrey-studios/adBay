import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  DollarSign,
  Lock,
  MapPin,
  Navigation,
  QrCode,
  ScanLine,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react';
import { KENYA_COUNTIES, KENYA_COUNTY_TOWNS } from '../../data/kenyaLocations';
import {
  assignShipmentToCourierOrCompany,
  deleteCanonicalLogisticsDoc,
  saveCourierProfile,
  saveDeliveryRate,
  saveLogisticsBranch,
  updateLogisticsCompanyProfile,
} from '../../services/logisticsService';
import type {
  Courier,
  DeliveryException,
  DeliveryMethodCode,
  DeliveryRate,
  DeliverySpeedTier,
  DeliveryZoneTier,
  GpsTrackingRecord,
  LogisticsBranch,
  LogisticsCompany,
  LogisticsTransaction,
  PickupStation,
  Shipment,
} from '../../types/logistics';
import type { VehicleKind } from '../../types/marketplace';
import { formatKES, getVehicleTypeLabel } from '../../utils/format';
import { LogisticsNetworkMap } from '../admin/LogisticsNetworkMap';
import { ExceptionCenterPanel } from './ExceptionCenterPanel';
import { OrgStaffManagerTab } from './OrgStaffManagerTab';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { ParcelLabelModal } from './ParcelLabelModal';
import { QrBarcodeScannerModal } from './QrBarcodeScannerModal';

interface LogisticsCompanyEngineTabsProps {
  tab: string;
  company: LogisticsCompany;
  currentUserUid: string;
  currentUserName: string;
  isPlatformAdmin: boolean;
  canManageShipments: boolean;
  canManageStations: boolean;
  canEditRates: boolean;
  shipments: Shipment[];
  branches: LogisticsBranch[];
  couriers: Courier[];
  stations: PickupStation[];
  rates: DeliveryRate[];
  transactions: LogisticsTransaction[];
  exceptions: DeliveryException[];
  gpsRecords: GpsTrackingRecord[];
  showToast: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function LogisticsCompanyEngineTabs({
  tab,
  company,
  currentUserUid,
  currentUserName,
  isPlatformAdmin,
  canManageShipments,
  canManageStations,
  canEditRates,
  shipments,
  branches,
  couriers,
  stations,
  rates,
  transactions,
  exceptions,
  gpsRecords,
  showToast,
}: LogisticsCompanyEngineTabsProps) {
  const { confirmAction } = useConfirmAction();
  const [labelShipment, setLabelShipment] = useState<Shipment | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [assignDriverByShipment, setAssignDriverByShipment] = useState<Record<string, string>>({});
  const [dispatchModeByShipment, setDispatchModeByShipment] = useState<
    Record<string, 'auto' | 'manual' | 'auto_admin_override'>
  >({});

  // Branch & Hub unified creation form
  const [branchName, setBranchName] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [branchType, setBranchType] = useState<'branch' | 'sorting_hub'>('branch');
  const [branchCounty, setBranchCounty] = useState('Nairobi');
  const [branchTown, setBranchTown] = useState('CBD / City Centre');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchPhone, setBranchPhone] = useState('');
  const [branchLat, setBranchLat] = useState('');
  const [branchLng, setBranchLng] = useState('');
  const [branchCapacity, setBranchCapacity] = useState('500');

  // Driver form
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverVehicle, setDriverVehicle] = useState<VehicleKind>('van');
  const [driverPlate, setDriverPlate] = useState('');
  const [driverCounty, setDriverCounty] = useState('Nairobi');
  const [driverUid, setDriverUid] = useState('');

  // Rate form
  const [rateName, setRateName] = useState('');
  const [rateMethod, setRateMethod] = useState<DeliveryMethodCode>('home_delivery');
  const [rateSpeed, setRateSpeed] = useState<DeliverySpeedTier>('standard');
  const [rateZoneTier, setRateZoneTier] = useState<'all' | DeliveryZoneTier>('urban');
  const [rateBaseKES, setRateBaseKES] = useState('180');
  const [ratePerKgKES, setRatePerKgKES] = useState('45');

  // Settings form
  const [logoDraft, setLogoDraft] = useState(company.logoUrl || '');
  const [serviceCountiesDraft, setServiceCountiesDraft] = useState(company.serviceCounties.join(', '));
  const [capacityDraft, setCapacityDraft] = useState(String(company.capacityParcelsPerDay || 200));

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#1DB954]';

  const companyDrivers = useMemo(
    () => couriers.filter((d) => d.companyId === company.id || d.status === 'approved'),
    [couriers, company.id]
  );

  const branchOnlyList = useMemo(
    () => branches.filter((b) => b.branchType === 'branch'),
    [branches]
  );
  const hubOnlyList = useMemo(
    () => branches.filter((b) => b.branchType === 'sorting_hub'),
    [branches]
  );

  const eligibleTx = useMemo(
    () => transactions.filter((t) => t.status === 'eligible' && t.eligibleForSettlement),
    [transactions]
  );
  const heldTx = useMemo(
    () => transactions.filter((t) => t.status === 'held' || !t.eligibleForSettlement),
    [transactions]
  );
  const settledTx = useMemo(
    () => transactions.filter((t) => t.status === 'settled'),
    [transactions]
  );
  const eligibleTotalKES = useMemo(() => eligibleTx.reduce((s, t) => s + (t.netKES || 0), 0), [eligibleTx]);
  const heldTotalKES = useMemo(() => heldTx.reduce((s, t) => s + (t.netKES || 0), 0), [heldTx]);
  const settledTotalKES = useMemo(() => settledTx.reduce((s, t) => s + (t.netKES || 0), 0), [settledTx]);
  const deliveredCount = useMemo(
    () => shipments.filter((s) => s.status === 'delivered' || s.status === 'collected').length,
    [shipments]
  );

  const handleAssign = async (sh: Shipment) => {
    if (!sh.paymentVerified || !sh.releasedForFulfilment) {
      showToast('Payment-Before-Fulfilment Lock: Order payment must verify first.', 'error');
      return;
    }
    const selectedDriverId = assignDriverByShipment[sh.id];
    const mode = dispatchModeByShipment[sh.id] || 'manual';
    const pickedDriver = selectedDriverId
      ? companyDrivers.find((d) => d.id === selectedDriverId || d.userId === selectedDriverId)
      : companyDrivers.find((d) => d.online && d.status === 'approved') || companyDrivers[0];

    const confirmed = await confirmAction({
      title: pickedDriver ? 'Dispatch Shipment to Driver' : 'Broadcast to Open Job Board',
      message: pickedDriver
        ? `Assign shipment ${sh.trackingNumber} to ${pickedDriver.fullName} (${mode} dispatch)?`
        : `Publish shipment ${sh.trackingNumber} to the open courier dispatch board?`,
      confirmLabel: 'Dispatch',
    });
    if (!confirmed) return;

    try {
      await assignShipmentToCourierOrCompany({
        shipment: sh,
        companyId: company.id,
        companyName: company.companyName,
        courierUid: pickedDriver?.userId || null,
        courierName: pickedDriver?.fullName,
        vehicleType: pickedDriver?.vehicleType,
        vehiclePlate: pickedDriver?.vehiclePlate,
        allocationMode: mode,
        assignedByUid: currentUserUid,
        assignedByName: currentUserName,
      });
      showToast(
        pickedDriver
          ? `Dispatched ${sh.trackingNumber} to ${pickedDriver.fullName}`
          : `Published ${sh.trackingNumber} to open courier dispatch board`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to assign driver', 'error');
    }
  };

  const handleCreateBranch = async (e: React.FormEvent, forcedType?: 'branch' | 'sorting_hub') => {
    e.preventDefault();
    if (!branchName.trim()) return;
    const chosenType = forcedType || branchType;
    const confirmed = await confirmAction({
      title: chosenType === 'sorting_hub' ? 'Save Sorting Hub' : 'Save Branch Office',
      message: `Create ${chosenType === 'sorting_hub' ? 'sorting hub' : 'branch office'} "${branchName.trim()}" in ${branchCounty}?`,
      confirmLabel: chosenType === 'sorting_hub' ? 'Save Hub' : 'Save Branch',
    });
    if (!confirmed) return;
    const parsedLat = Number(branchLat);
    const parsedLng = Number(branchLng);
    try {
      await saveLogisticsBranch({
        companyId: company.id,
        companyName: company.companyName,
        ownerUid: company.ownerUid,
        name: branchName.trim(),
        code: (branchCode.trim() || `${chosenType === 'sorting_hub' ? 'HUB' : 'BR'}-${branchCounty.slice(0, 3)}`).toUpperCase(),
        branchType: chosenType,
        county: branchCounty,
        town: branchTown.trim() || KENYA_COUNTY_TOWNS[branchCounty]?.[0] || branchCounty,
        address: branchAddress.trim() || `${branchTown}, ${branchCounty}`,
        phone: branchPhone.trim() || company.phone,
        lat: Number.isFinite(parsedLat) ? parsedLat : 0,
        lng: Number.isFinite(parsedLng) ? parsedLng : 0,
        capacityParcels: Math.max(20, Number(branchCapacity) || 500),
        activeLoadCount: 0,
        operatingHours: 'Mon–Sat 7:30 AM – 7:00 PM',
        isMainIntercountyHub: chosenType === 'sorting_hub',
        staffUids: Array.from(new Set([...(company.staffUids || []), currentUserUid])),
        active: true,
      });
      setBranchName('');
      setBranchCode('');
      setBranchAddress('');
      setBranchPhone('');
      setBranchLat('');
      setBranchLng('');
      showToast(chosenType === 'sorting_hub' ? 'Sorting hub saved' : 'Branch office saved');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save facility', 'error');
    }
  };

  const handleCreateDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverName.trim() || !driverPhone.trim()) return;
    const confirmed = await confirmAction({
      title: 'Register Fleet Driver',
      message: `Save fleet driver "${driverName.trim()}" (${getVehicleTypeLabel(driverVehicle)}) for ${company.companyName}?`,
      confirmLabel: 'Save Driver',
    });
    if (!confirmed) return;
    try {
      const uid = driverUid.trim() || `drv_${Date.now().toString(36)}`;
      await saveCourierProfile(
        {
          id: uid,
          userId: uid,
          companyId: company.id,
          companyName: company.companyName,
          courierType: 'company_driver',
          fullName: driverName.trim(),
          phone: driverPhone.trim(),
          vehicleType: driverVehicle,
          ...(driverPlate.trim() ? { vehiclePlate: driverPlate.trim().toUpperCase() } : {}),
          homeCounty: driverCounty,
          homeTown: KENYA_COUNTY_TOWNS[driverCounty]?.[0] || driverCounty,
          online: false,
          availability: 'offline',
          status: isPlatformAdmin ? 'approved' : 'pending',
          completedJobsCount: 0,
          ratingAvg: 5,
          staffUids: Array.from(new Set([...(company.staffUids || []), currentUserUid, uid])),
        },
        { isAdmin: isPlatformAdmin }
      );
      setDriverName('');
      setDriverPhone('');
      setDriverPlate('');
      setDriverUid('');
      showToast(isPlatformAdmin ? 'Driver added & approved' : 'Driver registered — Pending Admin Approval');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save driver', 'error');
    }
  };

  const handleCreateRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditRates && !isPlatformAdmin) return;
    const confirmed = await confirmAction({
      title: 'Save Delivery Rate Card',
      message: `Save rate card "${rateName.trim() || rateMethod.replace(/_/g, ' ')}" (Base ${formatKES(Number(rateBaseKES) || 150)})?`,
      confirmLabel: 'Save Rate Card',
    });
    if (!confirmed) return;
    try {
      await saveDeliveryRate({
        companyId: company.id,
        companyName: company.companyName,
        ownerUid: company.ownerUid,
        name: rateName.trim() || `${company.companyName} ${rateMethod.replace(/_/g, ' ')}`,
        deliveryMethodCode: rateMethod,
        speedTier: rateSpeed,
        originCounty: '*',
        destinationCounty: '*',
        zoneTier: rateZoneTier,
        baseFeeKES: Math.max(0, Number(rateBaseKES) || 150),
        perKgFeeKES: Math.max(0, Number(ratePerKgKES) || 40),
        perKmFeeKES: 1,
        volumetricDivisor: 5000,
        stationHandlingFeeKES: 45,
        remoteSurchargeKES: 0,
        fragileSurchargeKES: 80,
        courierPayoutPercent: 68,
        platformCommissionPercent: 14,
        estimatedHoursMin: 12,
        estimatedHoursMax: 48,
        minWeightKg: 0.1,
        maxWeightKg: 500,
        active: true,
        staffUids: company.staffUids,
      });
      setRateName('');
      showToast('Company delivery rate card saved');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save rate card', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const confirmed = await confirmAction({
      title: 'Save Company Settings',
      message: `Save updated profile and coverage settings for ${company.companyName}?`,
      confirmLabel: 'Save Settings',
    });
    if (!confirmed) return;
    try {
      await updateLogisticsCompanyProfile({
        companyId: company.id,
        actorUid: currentUserUid,
        isAdmin: isPlatformAdmin,
        updates: {
          ...(logoDraft.trim() ? { logoUrl: logoDraft.trim() } : {}),
          serviceCounties: serviceCountiesDraft
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean),
          capacityParcelsPerDay: Math.max(10, Number(capacityDraft) || 200),
        },
      });
      showToast(
        isPlatformAdmin
          ? 'Company settings updated'
          : 'Profile updates submitted — Pending Admin Approval'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  return (
    <div className="space-y-4 text-[13px]">
      {(tab === 'dispatch' || tab === 'shipments') && (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                <span>Shipments &amp; Dispatch Allocation ({shipments.length})</span>
              </h2>
              <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                Print Zero-PII Code-128 &amp; QR labels, scan parcel handovers, and assign approved drivers once payment is verified.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="px-3.5 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12px] inline-flex items-center gap-1.5"
            >
              <ScanLine className="w-4 h-4" />
              <span>Scan Parcel QR / Barcode</span>
            </button>
          </div>

          {shipments.length === 0 ? (
            <p className="text-slate-500 dark:text-[#B3B3B3]">
              No Central Engine shipments allocated to {company.companyName} yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {shipments.map((sh) => {
                const locked = !sh.paymentVerified || !sh.releasedForFulfilment;
                return (
                  <div
                    key={sh.id}
                    className="p-3.5 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Link
                          to={`/shipments/${sh.id}`}
                          className="font-bold text-slate-900 dark:text-white hover:underline"
                        >
                          <span className="font-mono">{sh.trackingNumber}</span> · {sh.orderNumber}
                        </Link>
                        <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                          Route: {sh.originCounty} ({sh.originTown}) → {sh.destinationCounty} ({sh.destinationTown}) ·{' '}
                          {sh.chargeableWeightKg} kg · {sh.dimensionsCm}
                        </p>
                        <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                          Method: <strong className="text-slate-800 dark:text-white">{sh.deliveryMethodCode.replace(/_/g, ' ')}</strong> ·
                          Custody: <strong className="text-slate-800 dark:text-white">{sh.currentCustodyType}</strong> ·
                          Carrier Fee: <strong className="text-[#15803D] dark:text-[#1DB954]">{formatKES(sh.carrierFeeKES)}</strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {locked && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 text-[11px] font-bold">
                            <Lock className="w-3 h-3" /> Awaiting Payment
                          </span>
                        )}
                        <span className="px-2.5 py-1 rounded-[5px] bg-[#9dfc03]/20 text-[#0F172A] dark:text-[#9dfc03] text-[11px] font-bold uppercase">
                          {sh.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canManageShipments && !locked && (
                        <>
                          <select
                            aria-label="Dispatch mode"
                            value={dispatchModeByShipment[sh.id] || 'manual'}
                            onChange={(e) =>
                              setDispatchModeByShipment((p) => ({
                                ...p,
                                [sh.id]: e.target.value as 'auto' | 'manual' | 'auto_admin_override',
                              }))
                            }
                            className={`h-8 text-[12px] ${inputClass}`}
                          >
                            <option value="manual">Manual Dispatch</option>
                            <option value="auto">Auto Dispatch</option>
                          </select>
                          <select
                            aria-label="Select driver"
                            value={assignDriverByShipment[sh.id] || ''}
                            onChange={(e) =>
                              setAssignDriverByShipment((p) => ({ ...p, [sh.id]: e.target.value }))
                            }
                            className={`h-8 text-[12px] ${inputClass}`}
                          >
                            <option value="">Broadcast to Open Job Board ({companyDrivers.length} drivers)</option>
                            {companyDrivers.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.fullName} ({getVehicleTypeLabel(d.vehicleType)}
                                {d.vehiclePlate ? ` · ${d.vehiclePlate}` : ''})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleAssign(sh)}
                            className="px-3 h-8 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[12px]"
                          >
                            Dispatch
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setLabelShipment(sh)}
                        className="px-3 h-8 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-800 dark:text-white font-semibold text-[12px] inline-flex items-center gap-1"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Waybill Label</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {(tab === 'branches' || tab === 'hubs') && (
        <div className="space-y-4">
          {canManageStations && (
            <form
              onSubmit={(e) => handleCreateBranch(e, tab === 'hubs' ? 'sorting_hub' : 'branch')}
              className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
            >
              <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                {tab === 'hubs' ? (
                  <Warehouse className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                ) : (
                  <Building2 className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                )}
                <span>{tab === 'hubs' ? 'Add Intercounty Sorting Hub' : 'Add Regional Branch Office'}</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  placeholder={tab === 'hubs' ? 'Sorting Hub Name' : 'Branch Office Name'}
                  className={inputClass}
                />
                <input
                  type="text"
                  value={branchCode}
                  onChange={(e) => setBranchCode(e.target.value)}
                  placeholder="Code (e.g. HUB-NBO)"
                  className={inputClass}
                />
                <select
                  value={branchCounty}
                  onChange={(e) => {
                    setBranchCounty(e.target.value);
                    setBranchTown(KENYA_COUNTY_TOWNS[e.target.value]?.[0] || e.target.value);
                  }}
                  className={inputClass}
                >
                  {KENYA_COUNTIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={branchTown}
                  onChange={(e) => setBranchTown(e.target.value)}
                  placeholder="Town"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={branchAddress}
                  onChange={(e) => setBranchAddress(e.target.value)}
                  placeholder="Physical Street / Industrial Address"
                  className={inputClass}
                />
                <input
                  type="number"
                  value={branchCapacity}
                  onChange={(e) => setBranchCapacity(e.target.value)}
                  placeholder="Parcel Capacity"
                  className={`tabular-nums ${inputClass}`}
                />
                <input
                  type="number"
                  step="any"
                  value={branchLat}
                  onChange={(e) => setBranchLat(e.target.value)}
                  placeholder="Latitude (optional e.g. -1.31)"
                  className={`tabular-nums ${inputClass}`}
                />
                <input
                  type="number"
                  step="any"
                  value={branchLng}
                  onChange={(e) => setBranchLng(e.target.value)}
                  placeholder="Longitude (optional e.g. 36.85)"
                  className={`tabular-nums ${inputClass}`}
                />
                <input
                  type="tel"
                  value={branchPhone}
                  onChange={(e) => setBranchPhone(e.target.value)}
                  placeholder="Dispatch Phone"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[12.5px]"
              >
                {tab === 'hubs' ? 'Save Sorting Hub' : 'Save Branch'}
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
              {tab === 'hubs' ? `Sorting Hubs (${hubOnlyList.length})` : `Operating Branches (${branchOnlyList.length})`}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
              {(tab === 'hubs' ? hubOnlyList : branchOnlyList).map((br) => (
                <div
                  key={br.id}
                  className="h-full flex flex-col justify-between p-3.5 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 gap-2"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {br.name} <span className="font-mono text-[11px] text-[#15803D] dark:text-[#1DB954]">({br.code})</span>
                    </p>
                    <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                      {br.town}, {br.county} · {br.address} · Cap {br.capacityParcels}
                    </p>
                  </div>
                  {canManageStations && (
                    <button
                      type="button"
                      onClick={async () => {
                        const confirmed = await confirmAction({
                          title: 'Remove Facility',
                          message: `Delete facility "${br.name}" (${br.code})?`,
                          confirmLabel: 'Remove',
                          destructive: true,
                        });
                        if (!confirmed) return;
                        await deleteCanonicalLogisticsDoc('logistics_branches', br.id);
                        showToast(`Removed ${br.name}`, 'info');
                      }}
                      className="self-start text-[11.5px] font-semibold text-red-600 dark:text-red-400 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {(tab === 'drivers' || tab === 'vehicles') && (
        <div className="space-y-4">
          {canManageShipments && (
            <form
              onSubmit={handleCreateDriver}
              className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
            >
              <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                <span>Register Fleet Driver &amp; Assigned Vehicle</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="Driver Full Name *"
                  className={inputClass}
                />
                <input
                  type="tel"
                  required
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  placeholder="Phone (07...) *"
                  className={inputClass}
                />
                <select
                  value={driverVehicle}
                  onChange={(e) => setDriverVehicle(e.target.value as VehicleKind)}
                  className={inputClass}
                >
                  <option value="boda">Boda Boda</option>
                  <option value="motorbike">Motorbike</option>
                  <option value="van">Delivery Van</option>
                  <option value="pickup">Pickup Truck</option>
                  <option value="truck">Cargo Truck</option>
                  <option value="bicycle">Bicycle</option>
                </select>
                <input
                  type="text"
                  value={driverPlate}
                  onChange={(e) => setDriverPlate(e.target.value)}
                  placeholder="Vehicle Reg Plate"
                  className={`uppercase ${inputClass}`}
                />
                <select
                  value={driverCounty}
                  onChange={(e) => setDriverCounty(e.target.value)}
                  className={inputClass}
                >
                  {KENYA_COUNTIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={driverUid}
                  onChange={(e) => setDriverUid(e.target.value)}
                  placeholder="Driver Account UID (optional)"
                  className={`font-mono ${inputClass}`}
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[12.5px]"
              >
                Save Driver &amp; Vehicle
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {companyDrivers.map((drv) => (
              <div
                key={drv.id}
                className="h-full flex flex-col justify-between p-3.5 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-slate-900 dark:text-white">{drv.fullName}</p>
                    <span className="px-2 py-0.5 rounded text-[10.5px] font-bold uppercase bg-white dark:bg-[#181818] text-slate-700 dark:text-[#9dfc03]">
                      {drv.online ? 'ONLINE' : 'OFFLINE'} · {drv.status}
                    </span>
                  </div>
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                    {getVehicleTypeLabel(drv.vehicleType)}
                    {drv.vehiclePlate ? ` · ${drv.vehiclePlate}` : ''} · {drv.homeCounty} ({drv.homeTown})
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(tab === 'rates' || tab === 'service_areas') && (
        <div className="space-y-4">
          {canEditRates && (
            <form
              onSubmit={handleCreateRate}
              className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
            >
              <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white">
                Company Delivery Rate Card
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={rateName}
                  onChange={(e) => setRateName(e.target.value)}
                  placeholder="Rate Card Name"
                  className={inputClass}
                />
                <select
                  value={rateMethod}
                  onChange={(e) => setRateMethod(e.target.value as DeliveryMethodCode)}
                  className={inputClass}
                >
                  <option value="home_delivery">Home Delivery</option>
                  <option value="office_delivery">Office Delivery</option>
                  <option value="pickup_station">Pickup Station</option>
                  <option value="intercounty_hub">Intercounty Hub</option>
                </select>
                <select
                  value={rateSpeed}
                  onChange={(e) => setRateSpeed(e.target.value as DeliverySpeedTier)}
                  className={inputClass}
                >
                  <option value="standard">Standard</option>
                  <option value="next_day">Next Day</option>
                  <option value="same_day">Same Day</option>
                  <option value="express">Express</option>
                </select>
                <select
                  value={rateZoneTier}
                  onChange={(e) => setRateZoneTier(e.target.value as typeof rateZoneTier)}
                  className={inputClass}
                >
                  <option value="all">All Zones</option>
                  <option value="urban">Urban</option>
                  <option value="peri_urban">Peri-Urban</option>
                  <option value="upcountry">Upcountry</option>
                  <option value="remote">Remote</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={rateBaseKES}
                  onChange={(e) => setRateBaseKES(e.target.value)}
                  placeholder="Base Fee (KES)"
                  className={inputClass}
                />
                <input
                  type="number"
                  min={0}
                  value={ratePerKgKES}
                  onChange={(e) => setRatePerKgKES(e.target.value)}
                  placeholder="Per Kg Fee (KES)"
                  className={inputClass}
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12.5px]">
                Save Rate Card
              </button>
            </form>
          )}
          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {rates.map((r) => (
              <div
                key={r.id}
                className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10"
              >
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{r.name}</p>
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                    {r.deliveryMethodCode.replace(/_/g, ' ')} · {r.speedTier} · Base {formatKES(r.baseFeeKES)} +{' '}
                    {formatKES(r.perKgFeeKES)}/kg
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'staff_org' && (
        <OrgStaffManagerTab
          company={company}
          currentUserUid={currentUserUid}
          currentUserName={currentUserName}
          stations={stations}
          branches={branches}
          onNotify={showToast}
        />
      )}

      {tab === 'gps' && (
        <div className="space-y-4">
          <LogisticsNetworkMap
            branches={branches}
            pickupStations={stations}
            couriers={companyDrivers}
            shipments={shipments}
            gpsRecords={gpsRecords}
          />
          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Navigation className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Real Device GPS Ping Log ({gpsRecords.length})</span>
            </h3>
            {gpsRecords.length === 0 ? (
              <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
                No live GPS location reported yet by field drivers.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                {gpsRecords.slice(0, 12).map((rec) => (
                  <div
                    key={rec.id}
                    className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        to={`/shipments/${rec.shipmentId}`}
                        className="font-mono font-bold text-slate-900 dark:text-white hover:underline"
                      >
                        {rec.trackingNumber}
                      </Link>
                      <span className="text-[11px] font-mono text-[#15803D] dark:text-[#1DB954]">
                        ±{rec.accuracyMeters}m
                      </span>
                    </div>
                    <p className="font-mono text-[11.5px] text-slate-600 dark:text-[#B3B3B3] flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {rec.lat.toFixed(5)}, {rec.lng.toFixed(5)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'settlements' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
            <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4">
              <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Held (Awaiting Delivery OTP)</p>
              <p className="text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
                {formatKES(heldTotalKES)}
              </p>
            </div>
            <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4">
              <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Eligible for Payout</p>
              <p className="text-xl font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums mt-1">
                {formatKES(eligibleTotalKES)}
              </p>
            </div>
            <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4">
              <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Total Settled</p>
              <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                {formatKES(settledTotalKES)}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-2.5">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Separated Logistics Ledger ({transactions.length})</span>
            </h3>
            {transactions.length === 0 ? (
              <p className="text-slate-500 dark:text-[#B3B3B3]">No logistics ledger transactions recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-white/10">
                {transactions.slice(0, 25).map((tx) => (
                  <div key={tx.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-semibold text-slate-900 dark:text-white">
                        {tx.trackingNumber} · {tx.txType.replace(/_/g, ' ')}
                      </p>
                      <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                        Gross {formatKES(tx.grossKES)} · Fee {formatKES(tx.feeKES)} · Tax {formatKES(tx.taxKES)}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-bold text-[#15803D] dark:text-[#1DB954]">{formatKES(tx.netKES)}</p>
                      <span className="text-[11px] uppercase font-semibold text-slate-500 dark:text-[#B3B3B3]">
                        {tx.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-stretch">
            <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
              <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Total Shipments</p>
              <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">{shipments.length}</p>
            </div>
            <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
              <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Verified Delivered</p>
              <p className="text-xl font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums mt-1">{deliveredCount}</p>
            </div>
            <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
              <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Active Rate Cards</p>
              <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">{rates.length}</p>
            </div>
            <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
              <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Open Exceptions</p>
              <p className="text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
                {exceptions.filter((e) => e.status === 'open').length}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-2">
            <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>SLA, Exceptions &amp; Reverse Logistics</span>
            </h2>
            <ExceptionCenterPanel
              exceptions={exceptions}
              shipments={shipments}
              actorUid={currentUserUid}
              actorName={currentUserName}
              actorRole="logistics"
              isAdmin={isPlatformAdmin}
              onNotify={showToast}
            />
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
        >
          <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white">
            Organisation Settings &amp; Coverage
          </h2>
          <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
            Non-admin profile edits put the organisation into pending review until approved by adBay Admin.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Company Logo URL
              </label>
              <input
                type="url"
                value={logoDraft}
                onChange={(e) => setLogoDraft(e.target.value)}
                placeholder="https://..."
                className={`w-full ${inputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Daily Parcel Capacity
              </label>
              <input
                type="number"
                min={10}
                value={capacityDraft}
                onChange={(e) => setCapacityDraft(e.target.value)}
                className={`w-full ${inputClass}`}
              />
            </div>
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Covered Counties (comma-separated)
            </label>
            <input
              type="text"
              value={serviceCountiesDraft}
              onChange={(e) => setServiceCountiesDraft(e.target.value)}
              className={`w-full ${inputClass}`}
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12.5px]"
          >
            Save Profile Settings
          </button>
        </form>
      )}

      {labelShipment && (
        <ParcelLabelModal shipment={labelShipment} onClose={() => setLabelShipment(null)} />
      )}

      {scannerOpen && (
        <QrBarcodeScannerModal
          shipments={shipments}
          actorUid={currentUserUid}
          actorName={currentUserName}
          actorRole="dispatcher"
          actorOrgName={company.companyName}
          defaultScanType="hub_in"
          onClose={() => setScannerOpen(false)}
          onScanComplete={(msg) => showToast(msg)}
        />
      )}
    </div>
  );
}
