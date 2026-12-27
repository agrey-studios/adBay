import React, { useState } from 'react';
import { Edit2, Globe, Layers, Plus, Receipt, Trash2 } from 'lucide-react';
import { DEFAULT_ADBAY_COMPANY_ID, KENYA_COUNTIES, KENYA_COUNTY_COORDINATES } from '../../data/kenyaLocations';
import {
  deleteCanonicalLogisticsDoc,
  saveDeliveryMethod,
  saveDeliveryRate,
  saveDeliveryZone,
} from '../../services/logisticsService';
import type {
  DeliveryMethodCode,
  DeliveryMethodConfig,
  DeliveryRate,
  DeliverySpeedTier,
  DeliveryZone,
  DeliveryZoneTier,
  LogisticsCompany,
} from '../../types/logistics';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { formatKES } from '../../utils/format';

interface AdminPricingZonesPanelProps {
  deliveryZones: DeliveryZone[];
  deliveryMethods: DeliveryMethodConfig[];
  deliveryRates: DeliveryRate[];
  companies: LogisticsCompany[];
  canManage: boolean;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function AdminPricingZonesPanel({
  deliveryZones,
  deliveryMethods,
  deliveryRates,
  companies,
  canManage,
  onNotify,
}: AdminPricingZonesPanelProps) {
  const { confirmAction } = useConfirmAction();
  const [activeSubTab, setActiveSubTab] = useState<'rates' | 'zones' | 'methods'>('rates');

  // Zone form state
  const [zoneCounty, setZoneCounty] = useState('Nairobi');
  const [zoneName, setZoneName] = useState('');
  const [zoneTownsCsv, setZoneTownsCsv] = useState('');
  const [zoneTier, setZoneTier] = useState<DeliveryZoneTier>('urban');
  const [zoneSurcharge, setZoneSurcharge] = useState('0');

  // Method form state
  const [methodCode, setMethodCode] = useState<DeliveryMethodCode>('home_delivery');
  const [methodName, setMethodName] = useState('Home Doorstep Delivery');
  const [methodDesc, setMethodDesc] = useState('Direct parcel courier drop-off to customer residence or building gate.');
  const [methodStationSupport, setMethodStationSupport] = useState(false);
  const [methodSellerDirect, setMethodSellerDirect] = useState(false);

  // Rate form state
  const [editingRateId, setEditingRateId] = useState<string | null>(null);
  const [rateCompanyId, setRateCompanyId] = useState(DEFAULT_ADBAY_COMPANY_ID);
  const [rateName, setRateName] = useState('');
  const [rateMethod, setRateMethod] = useState<DeliveryMethodCode>('home_delivery');
  const [rateSpeed, setRateSpeed] = useState<DeliverySpeedTier>('standard');
  const [rateOriginCounty, setRateOriginCounty] = useState('*');
  const [rateDestCounty, setRateDestCounty] = useState('*');
  const [rateZoneTier, setRateZoneTier] = useState<'all' | DeliveryZoneTier>('urban');
  const [baseFee, setBaseFee] = useState('250');
  const [perKgFee, setPerKgFee] = useState('45');
  const [perKmFee, setPerKmFee] = useState('1');
  const [stationHandlingFee, setStationHandlingFee] = useState('45');
  const [fragileFee, setFragileFee] = useState('80');
  const [courierPct, setCourierPct] = useState('68');
  const [platformPct, setPlatformPct] = useState('14');
  const [etaMin, setEtaMin] = useState('12');
  const [etaMax, setEtaMax] = useState('36');

  const startEditRate = (r: DeliveryRate) => {
    setEditingRateId(r.id);
    setRateCompanyId(r.companyId || DEFAULT_ADBAY_COMPANY_ID);
    setRateName(r.name);
    setRateMethod(r.deliveryMethodCode);
    setRateSpeed(r.speedTier);
    setRateOriginCounty(r.originCounty || '*');
    setRateDestCounty(r.destinationCounty || '*');
    setRateZoneTier(r.zoneTier || 'all');
    setBaseFee(String(r.baseFeeKES ?? 0));
    setPerKgFee(String(r.perKgFeeKES ?? 0));
    setPerKmFee(String(r.perKmFeeKES ?? 0));
    setStationHandlingFee(String(r.stationHandlingFeeKES ?? 0));
    setFragileFee(String(r.fragileSurchargeKES ?? 0));
    setCourierPct(String(r.courierPayoutPercent ?? 68));
    setPlatformPct(String(r.platformCommissionPercent ?? 14));
    setEtaMin(String(r.estimatedHoursMin ?? 12));
    setEtaMax(String(r.estimatedHoursMax ?? 36));
    setActiveSubTab('rates');
  };

  const resetRateForm = () => {
    setEditingRateId(null);
    setRateName('');
    setBaseFee('250');
    setPerKgFee('45');
    setPerKmFee('1');
    setStationHandlingFee('45');
    setFragileFee('80');
  };

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const ok = await confirmAction({
      title: 'Save Delivery Zone?',
      message: `Save pricing zone configuration for ${zoneCounty} County (${zoneTier})?`,
      confirmLabel: 'Save Zone',
    });
    if (!ok) return;
    const coords = KENYA_COUNTY_COORDINATES[zoneCounty] || KENYA_COUNTY_COORDINATES.Nairobi;
    const id = `zone-${zoneCounty.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    try {
      await saveDeliveryZone({
        id,
        name: zoneName.trim() || `${zoneCounty} Zone`,
        county: zoneCounty,
        towns: zoneTownsCsv
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        tier: zoneTier,
        remoteSurchargeKES: Math.max(0, Number(zoneSurcharge) || 0),
        centroidLat: coords.lat,
        centroidLng: coords.lng,
        active: true,
      });
      setZoneName('');
      setZoneTownsCsv('');
      onNotify(`Saved delivery zone for ${zoneCounty}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save zone', 'error');
    }
  };

  const handleSaveMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const ok = await confirmAction({
      title: 'Save Delivery Method?',
      message: `Save checkout delivery method "${methodName.trim() || methodCode}"?`,
      confirmLabel: 'Save Method',
    });
    if (!ok) return;
    try {
      await saveDeliveryMethod({
        id: methodCode,
        code: methodCode,
        name: methodName.trim() || methodCode.replace(/_/g, ' '),
        description: methodDesc.trim(),
        supportsStationSelection: methodStationSupport || methodCode === 'pickup_station',
        supportsSellerDirect: methodSellerDirect || methodCode === 'seller_direct',
        speedTiers: ['standard', 'next_day', 'same_day', 'express'],
        active: true,
        sortOrder: deliveryMethods.length + 1,
      });
      onNotify(`Saved delivery method "${methodName}"`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save method', 'error');
    }
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const pickedCompany = companies.find((c) => c.id === rateCompanyId);
    const label =
      rateName.trim() ||
      `${rateMethod.replace(/_/g, ' ')} (${rateSpeed}, ${rateZoneTier})`;
    const ok = await confirmAction({
      title: 'Save Delivery Rate Card?',
      message: `Save delivery tariff "${label}" for ${pickedCompany?.companyName || 'Bonlee Express Network'}?`,
      confirmLabel: 'Save Rate',
    });
    if (!ok) return;
    try {
      await saveDeliveryRate({
        ...(editingRateId ? { id: editingRateId } : {}),
        companyId: rateCompanyId,
        companyName: pickedCompany?.companyName || 'Bonlee Express Network',
        name: label,
        deliveryMethodCode: rateMethod,
        speedTier: rateSpeed,
        originCounty: rateOriginCounty,
        destinationCounty: rateDestCounty,
        zoneTier: rateZoneTier,
        baseFeeKES: Math.max(0, Number(baseFee) || 0),
        perKgFeeKES: Math.max(0, Number(perKgFee) || 0),
        perKmFeeKES: Math.max(0, Number(perKmFee) || 0),
        volumetricDivisor: 5000,
        stationHandlingFeeKES: Math.max(0, Number(stationHandlingFee) || 0),
        remoteSurchargeKES: 0,
        fragileSurchargeKES: Math.max(0, Number(fragileFee) || 0),
        courierPayoutPercent: Math.min(90, Math.max(20, Number(courierPct) || 68)),
        platformCommissionPercent: Math.min(40, Math.max(0, Number(platformPct) || 14)),
        estimatedHoursMin: Math.max(1, Number(etaMin) || 12),
        estimatedHoursMax: Math.max(2, Number(etaMax) || 36),
        minWeightKg: 0.1,
        maxWeightKg: 500,
        active: true,
      });
      const wasEdit = Boolean(editingRateId);
      resetRateForm();
      onNotify(wasEdit ? 'Updated delivery rate card' : 'Saved delivery rate card');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to save rate', 'error');
    }
  };

  return (
    <div className="space-y-4 text-[13px]">
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[15.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Dynamic Delivery Pricing Engine, Zones &amp; Methods</span>
            </h3>
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
              Configure all 47 Kenyan county zones, weight/volumetric/distance tariffs, handling fees, and fulfilment methods synced live to Checkout.
            </p>
          </div>
          <div className="flex gap-1.5 text-[11.5px]">
            {(
              [
                { id: 'rates', label: `Delivery Rates (${deliveryRates.length})`, icon: Receipt },
                { id: 'zones', label: `47-County Zones (${deliveryZones.length})`, icon: Globe },
                { id: 'methods', label: `Methods (${deliveryMethods.length})`, icon: Layers },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveSubTab(t.id)}
                  className={`px-3 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1.5 border ${
                    activeSubTab === t.id
                      ? 'bg-[#9dfc03] border-[#9dfc03] text-[#0F172A]'
                      : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#D4D4D4]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {activeSubTab === 'rates' && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={handleSaveRate}
              className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                  <span>{editingRateId ? 'Edit Delivery Rate Card' : 'Add Delivery Rate Card'}</span>
                </h4>
                {editingRateId && (
                  <button
                    type="button"
                    onClick={resetRateForm}
                    className="text-[11.5px] font-semibold text-slate-500 hover:underline"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Carrier / Network</span>
                  <select value={rateCompanyId} onChange={(e) => setRateCompanyId(e.target.value)} className={`w-full ${inputClass}`}>
                    <option value={DEFAULT_ADBAY_COMPANY_ID}>Bonlee Express Network</option>
                    {companies
                      .filter((c) => c.id !== DEFAULT_ADBAY_COMPANY_ID)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Rate Card Name *</span>
                  <input
                    type="text"
                    required
                    value={rateName}
                    onChange={(e) => setRateName(e.target.value)}
                    placeholder="e.g. Nairobi Same-Day Standard"
                    className={`w-full ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Delivery Method</span>
                  <select
                    value={rateMethod}
                    onChange={(e) => setRateMethod(e.target.value as DeliveryMethodCode)}
                    className={`w-full ${inputClass}`}
                  >
                    <option value="home_delivery">Home Delivery</option>
                    <option value="office_delivery">Office Delivery</option>
                    <option value="pickup_station">Pickup Station</option>
                    <option value="seller_direct">Seller Direct</option>
                    <option value="intercounty_hub">Intercounty Hub</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Speed Tier</span>
                  <select
                    value={rateSpeed}
                    onChange={(e) => setRateSpeed(e.target.value as DeliverySpeedTier)}
                    className={`w-full ${inputClass}`}
                  >
                    <option value="standard">Regular</option>
                    <option value="next_day">Next Day</option>
                    <option value="same_day">Same Day</option>
                    <option value="express">Express</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Origin County</span>
                  <select value={rateOriginCounty} onChange={(e) => setRateOriginCounty(e.target.value)} className={`w-full ${inputClass}`}>
                    <option value="*">Any County (*)</option>
                    {KENYA_COUNTIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Destination County</span>
                  <select value={rateDestCounty} onChange={(e) => setRateDestCounty(e.target.value)} className={`w-full ${inputClass}`}>
                    <option value="*">Any County (*)</option>
                    {KENYA_COUNTIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Zone Tier</span>
                  <select
                    value={rateZoneTier}
                    onChange={(e) => setRateZoneTier(e.target.value as typeof rateZoneTier)}
                    className={`w-full ${inputClass}`}
                  >
                    <option value="all">All Zones</option>
                    <option value="urban">Urban</option>
                    <option value="peri_urban">Peri-Urban</option>
                    <option value="upcountry">Upcountry</option>
                    <option value="remote">Remote</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Base Fee (KES)</span>
                  <input
                    type="number"
                    min={0}
                    value={baseFee}
                    onChange={(e) => setBaseFee(e.target.value)}
                    placeholder="e.g. 250"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Per Extra Kg (KES)</span>
                  <input
                    type="number"
                    min={0}
                    value={perKgFee}
                    onChange={(e) => setPerKgFee(e.target.value)}
                    placeholder="e.g. 50"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Per Km (KES)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={perKmFee}
                    onChange={(e) => setPerKmFee(e.target.value)}
                    placeholder="e.g. 10"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Station Handling (KES)</span>
                  <input
                    type="number"
                    min={0}
                    value={stationHandlingFee}
                    onChange={(e) => setStationHandlingFee(e.target.value)}
                    placeholder="0 for free pickup"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Fragile Surcharge (KES)</span>
                  <input
                    type="number"
                    min={0}
                    value={fragileFee}
                    onChange={(e) => setFragileFee(e.target.value)}
                    placeholder="e.g. 100"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Courier Payout (%)</span>
                  <input
                    type="number"
                    min={20}
                    max={90}
                    value={courierPct}
                    onChange={(e) => setCourierPct(e.target.value)}
                    placeholder="e.g. 75"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">Platform Fee (%)</span>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    value={platformPct}
                    onChange={(e) => setPlatformPct(e.target.value)}
                    placeholder="e.g. 7"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">ETA Min (Hours)</span>
                  <input
                    type="number"
                    min={1}
                    value={etaMin}
                    onChange={(e) => setEtaMin(e.target.value)}
                    placeholder="e.g. 2"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold text-slate-700 dark:text-[#D4D4D4]">ETA Max (Hours)</span>
                  <input
                    type="number"
                    min={2}
                    value={etaMax}
                    onChange={(e) => setEtaMax(e.target.value)}
                    placeholder="e.g. 24"
                    className={`w-full tabular-nums ${inputClass}`}
                  />
                </label>
              </div>
              {rateOriginCounty === '*' && rateDestCounty === '*' && (
                <p className="text-[11.5px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 rounded-[6px] px-3 py-1.5">
                  Fallback rate (Any → Any): This card applies only when no county-specific route matches.
                </p>
              )}
              <button
                type="submit"
                className="px-4 py-2 rounded-[6px] bg-[#9dfc03] hover:bg-[#8de600] text-[#0F172A] font-bold text-[12.5px] cursor-pointer"
              >
                Save Delivery Rate
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {deliveryRates.map((r) => (
              <div
                key={r.id}
                className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 gap-1.5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-slate-900 dark:text-white">{r.name}</p>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[10.5px] font-bold uppercase">
                      {r.speedTier} · {r.zoneTier}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                    {r.companyName} · {r.deliveryMethodCode.replace(/_/g, ' ')} · {r.originCounty} → {r.destinationCounty}
                  </p>
                  <p className="text-[11.5px] font-semibold text-[#15803D] dark:text-[#1DB954] tabular-nums mt-1">
                    Base {formatKES(r.baseFeeKES)} + {formatKES(r.perKgFeeKES)}/kg + {formatKES(r.perKmFeeKES)}/km · ETA {r.estimatedHoursMin}–{r.estimatedHoursMax}h
                  </p>
                </div>
                {canManage && (
                  <div className="flex items-center gap-3 mt-1">
                    <button
                      type="button"
                      onClick={() => startEditRate(r)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
                    >
                      <Edit2 className="w-3 h-3" /> Edit Price
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Remove Delivery Rate?',
                          message: `Permanently remove rate card "${r.name}"?`,
                          confirmLabel: 'Remove Rate',
                          destructive: true,
                        });
                        if (!ok) return;
                        await deleteCanonicalLogisticsDoc('delivery_rates', r.id);
                        onNotify('Rate deleted', 'info');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeSubTab === 'zones' && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={handleSaveZone}
              className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
            >
              <h4 className="font-bold text-slate-900 dark:text-white">
                Configure Delivery Zone &amp; Remote Surcharge
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <select value={zoneCounty} onChange={(e) => setZoneCounty(e.target.value)} className={inputClass}>
                  {KENYA_COUNTIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  placeholder="Zone Display Name"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={zoneTownsCsv}
                  onChange={(e) => setZoneTownsCsv(e.target.value)}
                  placeholder="Towns comma-separated"
                  className={inputClass}
                />
                <select
                  value={zoneTier}
                  onChange={(e) => setZoneTier(e.target.value as DeliveryZoneTier)}
                  className={inputClass}
                >
                  <option value="urban">Urban</option>
                  <option value="peri_urban">Peri-Urban</option>
                  <option value="upcountry">Upcountry</option>
                  <option value="remote">Remote</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={zoneSurcharge}
                  onChange={(e) => setZoneSurcharge(e.target.value)}
                  placeholder="Remote Surcharge (KES)"
                  className={`tabular-nums ${inputClass}`}
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12.5px]"
              >
                Save Delivery Zone
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[420px] overflow-y-auto items-stretch">
            {deliveryZones.map((z) => (
              <div
                key={z.id}
                className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{z.county}</span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[10.5px] font-bold uppercase">
                      {z.tier}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
                    Surcharge: <strong>{formatKES(z.remoteSurchargeKES)}</strong> · {z.towns.slice(0, 4).join(', ')}
                  </p>
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => {
                      setZoneCounty(z.county);
                      setZoneName(z.name);
                      setZoneTownsCsv(z.towns.join(', '));
                      setZoneTier(z.tier);
                      setZoneSurcharge(String(z.remoteSurchargeKES ?? 0));
                    }}
                    className="self-start inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline mt-1.5"
                  >
                    <Edit2 className="w-3 h-3" /> Edit Zone / Surcharge
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeSubTab === 'methods' && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={handleSaveMethod}
              className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
            >
              <h4 className="font-bold text-slate-900 dark:text-white">
                Configure Checkout Fulfilment &amp; Delivery Methods
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={methodCode}
                  onChange={(e) => setMethodCode(e.target.value as DeliveryMethodCode)}
                  className={inputClass}
                >
                  <option value="home_delivery">home_delivery</option>
                  <option value="office_delivery">office_delivery</option>
                  <option value="pickup_station">pickup_station</option>
                  <option value="seller_direct">seller_direct</option>
                  <option value="intercounty_hub">intercounty_hub</option>
                </select>
                <input
                  type="text"
                  required
                  value={methodName}
                  onChange={(e) => setMethodName(e.target.value)}
                  placeholder="Display Name"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={methodDesc}
                  onChange={(e) => setMethodDesc(e.target.value)}
                  placeholder="Description shown at checkout"
                  className={inputClass}
                />
              </div>
              <div className="flex flex-wrap gap-4 text-[12px]">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={methodStationSupport}
                    onChange={(e) => setMethodStationSupport(e.target.checked)}
                  />
                  <span>Supports Pickup Station Selector</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={methodSellerDirect}
                    onChange={(e) => setMethodSellerDirect(e.target.checked)}
                  />
                  <span>Seller-Managed Fulfilment</span>
                </label>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12.5px]"
              >
                Save Delivery Method
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {deliveryMethods.map((m) => (
              <div
                key={m.id}
                className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{m.name}</span>
                    <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-white dark:bg-[#181818]">
                      {m.code}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-1">{m.description}</p>
                </div>
                <div className="flex items-center justify-between gap-2 mt-2">
                  <p className="text-[11px] text-[#15803D] dark:text-[#1DB954] font-semibold">
                    {m.active ? 'Active' : 'Disabled'}
                  </p>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setMethodCode(m.code);
                        setMethodName(m.name);
                        setMethodDesc(m.description);
                        setMethodStationSupport(Boolean(m.supportsStationSelection));
                        setMethodSellerDirect(Boolean(m.supportsSellerDirect));
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
                    >
                      <Edit2 className="w-3 h-3" /> Edit
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
