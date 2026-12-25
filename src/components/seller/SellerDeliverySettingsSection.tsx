import { Truck } from 'lucide-react';
import { SellerDeliveryConfig } from '../../lib/checkoutDeliveryOptions';

interface SellerDeliverySettingsSectionProps {
  config: SellerDeliveryConfig;
  onChange: (next: SellerDeliveryConfig) => void;
  inputClass: string;
}

export function SellerDeliverySettingsSection({
  config,
  onChange,
  inputClass,
}: SellerDeliverySettingsSectionProps) {
  const update = <K extends keyof SellerDeliveryConfig>(key: K, value: SellerDeliveryConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  return (
    <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-4">
      <div className="space-y-0.5">
        <h3 className="text-[14.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Delivery &amp; Pickup Settings</span>
        </h3>
        <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
          Choose which delivery options buyers see at checkout. Exact pickup address and phone are only revealed after order confirmation.
        </p>
      </div>

      {/* 1. Pickup from Seller */}
      <div className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-3 space-y-3">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <p className="font-semibold text-slate-900 dark:text-white text-[12.5px]">
              1. Pickup from Seller (Free)
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
              Show town/area publicly; reveal exact address &amp; phone after order confirmation.
            </p>
          </div>
          <input
            type="checkbox"
            checked={config.pickupEnabled}
            onChange={(e) => update('pickupEnabled', e.target.checked)}
            className="w-4 h-4 accent-[#1DB954]"
          />
        </label>
        {config.pickupEnabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Public Pickup Area / Town
              </label>
              <input
                type="text"
                value={config.pickupArea}
                onChange={(e) => update('pickupArea', e.target.value)}
                placeholder="e.g. Kilimani, Nairobi"
                className={`w-full ${inputClass}`}
              />
            </div>
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Pickup Opening Hours
              </label>
              <input
                type="text"
                value={config.pickupHours}
                onChange={(e) => update('pickupHours', e.target.value)}
                placeholder="e.g. Mon–Sat, 8:00 AM – 6:00 PM"
                className={`w-full ${inputClass}`}
              />
            </div>
          </div>
        )}
      </div>

      {/* 2. Courier Delivery & Cash on Delivery */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-3 flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <p className="font-semibold text-slate-900 dark:text-white text-[12.5px]">
              2. Courier Delivery
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
              Tracked town/zone shipping via partner courier.
            </p>
          </div>
          <input
            type="checkbox"
            checked={config.courierEnabled}
            onChange={(e) => update('courierEnabled', e.target.checked)}
            className="w-4 h-4 accent-[#1DB954]"
          />
        </label>

        <label className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-3 flex items-center justify-between gap-3 cursor-pointer">
          <div>
            <p className="font-semibold text-slate-900 dark:text-white text-[12.5px]">
              Cash / Pay on Delivery
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
              Available for Pickup from Seller only.
            </p>
          </div>
          <input
            type="checkbox"
            checked={Boolean(config.codEnabled)}
            onChange={(e) => update('codEnabled', e.target.checked)}
            className="w-4 h-4 accent-[#1DB954]"
          />
        </label>
      </div>
    </div>
  );
}
