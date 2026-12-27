import React, { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { PickupStation } from '../../types/logistics';
import {
  filterPickupStationsByTown,
  getTownsWithStations,
} from '../../data/kenyaLocations';
import { formatKES } from '../../utils/format';

interface PresetPickupAddressPickerProps {
  stations: PickupStation[];
  selectedStationId: string;
  onSelectStation: (station: PickupStation | null) => void;
  title?: string;
  subtitle?: string;
  showNoneOption?: boolean;
  noneLabel?: string;
  compact?: boolean;
  inputClassName?: string;
}

export function PresetPickupAddressPicker({
  stations,
  selectedStationId,
  onSelectStation,
  title = 'Select Preset Pickup Address',
  subtitle = 'Choose an approved Bonlee pickup station address (County → Town → Pickup Station).',
  showNoneOption = false,
  noneLabel = '-- Choose a preset pickup address --',
  compact = false,
  inputClassName = 'w-full h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12.5px] focus:outline-none focus:border-[#1DB954]',
}: PresetPickupAddressPickerProps) {
  const approvedStations = useMemo(
    () => stations.filter((st) => st.active !== false && st.status === 'approved'),
    [stations]
  );

  const selectedStation = useMemo(
    () => approvedStations.find((st) => st.id === selectedStationId) || null,
    [approvedStations, selectedStationId]
  );

  const countiesWithStations = useMemo(() => {
    const set = new Set<string>();
    for (const st of approvedStations) {
      if (st.county?.trim()) set.add(st.county.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [approvedStations]);

  const [pendingCounty, setPendingCounty] = useState<string>('');
  const [pendingTown, setPendingTown] = useState<string>('');

  const activeCounty =
    selectedStation?.county ||
    (pendingCounty && countiesWithStations.includes(pendingCounty) ? pendingCounty : '') ||
    countiesWithStations[0] ||
    '';

  const townsInCounty = useMemo(
    () => (activeCounty ? getTownsWithStations(approvedStations, activeCounty) : []),
    [approvedStations, activeCounty]
  );

  const activeTown =
    selectedStation && selectedStation.county === activeCounty
      ? selectedStation.town
      : (pendingTown && townsInCounty.includes(pendingTown) ? pendingTown : '') ||
        townsInCounty[0] ||
        '';

  const stationsInTown = useMemo(
    () =>
      activeCounty && activeTown
        ? filterPickupStationsByTown(approvedStations, activeCounty, activeTown)
        : [],
    [approvedStations, activeCounty, activeTown]
  );

  if (approvedStations.length === 0) {
    return (
      <div className="p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
        No preset pickup station addresses are currently available.
      </div>
    );
  }

  return (
    <div
      className={
        compact
          ? 'space-y-2'
          : 'p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2.5'
      }
    >
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[12.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03]" />
              <span>{title}</span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">{subtitle}</p>
          </div>
          <span className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954]">
            {approvedStations.length} preset addresses
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
            1. County
          </label>
          <select
            value={activeCounty}
            onChange={(e) => {
              const nextCounty = e.target.value;
              const nextTowns = getTownsWithStations(approvedStations, nextCounty);
              const nextTown = nextTowns[0] || '';
              const nextStations = nextTown
                ? filterPickupStationsByTown(approvedStations, nextCounty, nextTown)
                : [];
              setPendingCounty(nextCounty);
              setPendingTown(nextTown);
              onSelectStation(showNoneOption ? null : nextStations[0] || null);
            }}
            className={inputClassName}
          >
            {countiesWithStations.map((c) => {
              const count = filterPickupStationsByTown(approvedStations, c).length;
              return (
                <option key={c} value={c}>
                  {c} ({count})
                </option>
              );
            })}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
            2. Town
          </label>
          <select
            value={activeTown}
            onChange={(e) => {
              const nextTown = e.target.value;
              const nextStations = filterPickupStationsByTown(approvedStations, activeCounty, nextTown);
              setPendingCounty(activeCounty);
              setPendingTown(nextTown);
              onSelectStation(showNoneOption ? null : nextStations[0] || null);
            }}
            className={inputClassName}
          >
            {townsInCounty.map((t) => {
              const count = filterPickupStationsByTown(approvedStations, activeCounty, t).length;
              return (
                <option key={t} value={t}>
                  {t} ({count})
                </option>
              );
            })}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
            3. Preset Pickup Station
          </label>
          <select
            value={selectedStation?.id || ''}
            onChange={(e) => {
              const picked = approvedStations.find((st) => st.id === e.target.value) || null;
              onSelectStation(picked);
            }}
            className={inputClassName}
          >
            {showNoneOption && <option value="">{noneLabel}</option>}
            {stationsInTown.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
                {st.feeKES > 0 ? ` — ${formatKES(st.feeKES)}` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {selectedStation && (
        <div className="p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-[#1DB954]/45 text-[11.5px] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-bold text-slate-900 dark:text-white truncate">
              {selectedStation.name} ({selectedStation.stationCode})
            </p>
            <p className="text-slate-600 dark:text-[#B3B3B3] truncate">
              {selectedStation.address}, {selectedStation.town}, {selectedStation.county}
            </p>
          </div>
          <span className="font-semibold text-[#15803D] dark:text-[#1DB954] shrink-0">
            {selectedStation.feeKES > 0
              ? `${formatKES(selectedStation.feeKES)} prepaid · KES 0 at pickup`
              : 'KES 0 at pickup (Prepaid)'}
          </span>
        </div>
      )}
    </div>
  );
}
