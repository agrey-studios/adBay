import { AlertTriangle, Building2, Clock, MapPin, Store, Truck } from 'lucide-react';
import {
  DeliveryOptionChoice,
  SellerDeliveryOptionCode,
  SellerGroupDeliverySelection,
} from '../../lib/checkoutDeliveryOptions';
import type { PickupStation } from '../../types/logistics';
import { formatKES } from '../../utils/format';

interface CheckoutSellerDeliveryOptionsProps {
  sellerId: string;
  sellerName: string;
  options: DeliveryOptionChoice[];
  selection: SellerGroupDeliverySelection;
  onChange: (next: SellerGroupDeliverySelection) => void;
  pickupStations: PickupStation[];
  isMultiSeller: boolean;
}

export function CheckoutSellerDeliveryOptions({
  sellerName,
  options,
  selection,
  onChange,
  pickupStations,
  isMultiSeller,
}: CheckoutSellerDeliveryOptionsProps) {
  const activeOption = options.find((o) => o.code === selection.option) || null;

  const getIcon = (code: SellerDeliveryOptionCode) => {
    if (code === 'seller_pickup') return Store;
    if (code === 'courier_delivery') return Truck;
    return Building2;
  };

  return (
    <div className="space-y-2 rounded-[6px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
          <span>Delivery for items from {sellerName}</span>
        </p>
        {activeOption && (
          <span className="text-[11px] font-bold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
            {activeOption.isToBeConfirmed
              ? 'Fee: To Be Confirmed'
              : activeOption.isFree
                ? 'FREE'
                : formatKES(activeOption.feeKES)}
          </span>
        )}
      </div>

      {options.length === 0 ? (
        <div className="rounded-[6px] bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-2.5 text-[11.5px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>No delivery options enabled by this seller. Please contact the seller.</span>
        </div>
      ) : (
        <div className="space-y-2">
          {options.map((opt) => {
            const selected = selection.option === opt.code;
            const Icon = getIcon(opt.code);
            return (
              <div
                key={opt.code}
                className={`border rounded-[6px] p-2.5 transition-colors ${
                  selected
                    ? 'border-[#1DB954] bg-[#1DB954]/10'
                    : opt.available
                      ? 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]'
                      : 'border-amber-200 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-500/5 opacity-85'
                }`}
              >
                <label className="flex items-start justify-between gap-2 cursor-pointer">
                  <div className="flex items-start gap-2 min-w-0">
                    <input
                      type="radio"
                      name={`delivery-opt-${sellerName}-${isMultiSeller ? 'multi' : 'single'}`}
                      checked={selected}
                      onChange={() =>
                        onChange({
                          ...selection,
                          option: opt.code,
                          stationId: opt.code === 'pickup_station' ? selection.stationId || '' : '',
                        })
                      }
                      className="mt-0.5 accent-[#1DB954] shrink-0"
                    />
                    <Icon className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[12px] font-semibold text-slate-900 dark:text-white leading-tight">
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] leading-snug">
                        {opt.description}
                      </p>
                      {opt.etaText && (
                        <p className="text-[10.5px] text-slate-500 dark:text-[#A3A3A3] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{opt.etaText}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`text-[11.5px] font-bold tabular-nums shrink-0 ${
                      opt.isFree
                        ? 'text-[#15803D] dark:text-[#4ADE80]'
                        : opt.isToBeConfirmed
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {opt.isToBeConfirmed
                      ? 'To Be Confirmed'
                      : opt.isFree
                        ? 'FREE'
                        : formatKES(opt.feeKES)}
                  </span>
                </label>

                {!opt.available && opt.unavailableReason && (
                  <p className="mt-1.5 pl-6 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.unavailableReason}</span>
                  </p>
                )}

                {opt.available && opt.freeThresholdKES && opt.freeThresholdRemainingKES && opt.freeThresholdRemainingKES > 0 && (
                  <p className="mt-1 pl-6 text-[10.5px] font-medium text-[#15803D] dark:text-[#4ADE80]">
                    Add {formatKES(opt.freeThresholdRemainingKES)} more for FREE delivery
                  </p>
                )}

                {selected && opt.code === 'seller_pickup' && (
                  <div className="mt-2 pl-6 rounded-[5px] bg-white/80 dark:bg-[#181818] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-[#D4D4D4] space-y-0.5">
                    <p className="flex items-center gap-1 font-medium">
                      <MapPin className="w-3 h-3 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
                      <span>Pickup area: {opt.pickupArea || 'Shown after confirmation'}</span>
                    </p>
                    {opt.pickupHours && <p>Opening hours: {opt.pickupHours}</p>}
                    <p className="text-[10.5px] text-slate-500 dark:text-[#A3A3A3]">
                      No delivery address needed. Exact pickup address &amp; seller phone revealed after order confirmation.
                    </p>
                  </div>
                )}

                {selected && opt.code === 'pickup_station' && (
                  <div className="mt-2 pl-6 space-y-1">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3]">
                      Choose Pickup Station / Parcel Office
                    </label>
                    <select
                      aria-label={`Pickup station for ${sellerName}`}
                      value={selection.stationId || ''}
                      onChange={(e) => onChange({ ...selection, stationId: e.target.value })}
                      className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#1DB954]"
                    >
                      <option value="">Select a pickup station...</option>
                      {pickupStations.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.name} — {st.town}, {st.county}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {selected && opt.isToBeConfirmed && (
                  <p className="mt-1.5 pl-6 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    Bulky item: delivery fee is To Be Confirmed by the seller before dispatch.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
