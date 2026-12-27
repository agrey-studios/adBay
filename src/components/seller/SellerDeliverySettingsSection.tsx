import { Building2, Home, Truck } from 'lucide-react';
import {
  parseAreasInput,
  SellerDeliveryConfig,
} from '../../lib/checkoutDeliveryOptions';
import type { PickupStation } from '../../types/logistics';

interface SellerDeliverySettingsSectionProps {
  config: SellerDeliveryConfig;
  onChange: (next: SellerDeliveryConfig) => void;
  inputClass: string;
  pickupStations?: PickupStation[];
}

export function SellerDeliverySettingsSection({
  config,
  onChange,
  inputClass,
  pickupStations = [],
}: SellerDeliverySettingsSectionProps) {
  const update = <K extends keyof SellerDeliveryConfig>(key: K, value: SellerDeliveryConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const neitherEnabled = !config.homeDeliveryEnabled && !config.pickupStationEnabled;
  const selectedIds = new Set(config.selectedPickupStationIds || []);

  const toggleStation = (stationId: string) => {
    const next = new Set(selectedIds);
    if (next.has(stationId)) next.delete(stationId);
    else next.add(stationId);
    update('selectedPickupStationIds', Array.from(next));
  };

  return (
    <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-4">
      <div className="space-y-0.5">
        <h3 className="text-[14.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Delivery Settings (Home Delivery &amp; Pickup Station)</span>
        </h3>
        <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
          Enable at least one mode to publish products. Buyer home addresses are revealed only after order confirmation.
        </p>
      </div>

      {neitherEnabled && (
        <div className="rounded-[8px] border border-amber-300 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 px-3 py-2 text-[12px] font-semibold text-amber-800 dark:text-amber-300">
          Turn on at least one mode (Home Delivery or Pickup Station) so buyers can order your products.
        </div>
      )}

      {/* 1. Home Delivery */}
      <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-3 space-y-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div className="flex items-start gap-2">
            <Home className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-white text-[12.5px]">
                1. Home Delivery
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                Deliver directly to the buyer&apos;s home/office address set at checkout.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={config.homeDeliveryEnabled}
            onChange={(e) => update('homeDeliveryEnabled', e.target.checked)}
            className="w-4 h-4 accent-[#1DB954]"
          />
        </label>

        {config.homeDeliveryEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Home Delivery Fee (KES)
              </label>
              <input
                type="number"
                min={0}
                value={config.homeDeliveryFeeKES || ''}
                onChange={(e) => update('homeDeliveryFeeKES', Math.max(0, Number(e.target.value) || 0))}
                placeholder="0 for FREE"
                className={`w-full ${inputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Free Delivery Threshold (KES, optional)
              </label>
              <input
                type="number"
                min={0}
                value={config.homeDeliveryFreeThresholdKES || ''}
                onChange={(e) =>
                  update(
                    'homeDeliveryFreeThresholdKES',
                    e.target.value ? Math.max(0, Number(e.target.value) || 0) : undefined
                  )
                }
                placeholder="e.g. 5000"
                className={`w-full ${inputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Areas / Towns Served
              </label>
              <input
                type="text"
                value={(config.homeDeliveryAreas || []).join(', ')}
                onChange={(e) => update('homeDeliveryAreas', parseAreasInput(e.target.value))}
                placeholder="e.g. Nairobi, Kiambu, Machakos"
                className={`w-full ${inputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Estimated Delivery Time
              </label>
              <input
                type="text"
                value={config.homeDeliveryEta || ''}
                onChange={(e) => update('homeDeliveryEta', e.target.value)}
                placeholder="e.g. Today / 1-2 days"
                className={`w-full ${inputClass}`}
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. Pickup Station */}
      <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-3 space-y-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div className="flex items-start gap-2">
            <Building2 className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-white text-[12.5px]">
                2. Pickup Station
              </p>
              <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                Drop off at a selected pickup station. Buyers collect with a unique pickup code.
              </p>
            </div>
          </div>
          <input
            type="checkbox"
            checked={config.pickupStationEnabled}
            onChange={(e) => update('pickupStationEnabled', e.target.checked)}
            className="w-4 h-4 accent-[#1DB954]"
          />
        </label>

        {config.pickupStationEnabled && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  Pickup Station Fee (KES)
                </label>
                <input
                  type="number"
                  min={0}
                  value={config.pickupStationFeeKES || ''}
                  onChange={(e) =>
                    update('pickupStationFeeKES', Math.max(0, Number(e.target.value) || 0))
                  }
                  placeholder="0 for FREE"
                  className={`w-full ${inputClass}`}
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  Estimated Time to Station
                </label>
                <input
                  type="text"
                  value={config.pickupStationEta || ''}
                  onChange={(e) => update('pickupStationEta', e.target.value)}
                  placeholder="e.g. Same day / 24h"
                  className={`w-full ${inputClass}`}
                />
              </div>
            </div>

            {pickupStations.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3]">
                  Select stations you can drop off to (leave all unchecked for all active stations):
                </p>
                <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {pickupStations.map((st) => (
                    <label
                      key={st.id}
                      className="flex items-center gap-2 text-[11.5px] text-slate-700 dark:text-[#D4D4D4] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(st.id)}
                        onChange={() => toggleStation(st.id)}
                        className="accent-[#1DB954]"
                      />
                      <span className="truncate">
                        {st.name} — {st.town}, {st.county}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
