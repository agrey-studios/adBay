import React, { useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { AlertCircle, Building2, Compass, MapPin, Navigation, Package } from 'lucide-react';
import type {
  Courier,
  GpsTrackingRecord,
  LogisticsBranch,
  PickupStation,
  Shipment,
} from '../../types/logistics';

interface LogisticsNetworkMapProps {
  branches: LogisticsBranch[];
  pickupStations: PickupStation[];
  couriers: Courier[];
  shipments: Shipment[];
  gpsRecords: GpsTrackingRecord[];
}

type LayerFilter = 'all' | 'branches' | 'stations' | 'gps' | 'couriers';

interface MapMarkerItem {
  id: string;
  kind: 'branch' | 'station' | 'courier' | 'gps';
  title: string;
  subtitle: string;
  detail: string;
  lat: number;
  lng: number;
  badge: string;
  bgColor: string;
  borderColor: string;
  glyphColor: string;
}

const KENYA_CENTER = { lat: 0.0236, lng: 37.9062 };

function hasValidCoords(lat?: number, lng?: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

interface AnchoredMarkerProps {
  item: MapMarkerItem;
  isSelected: boolean;
  onSelect: (item: MapMarkerItem | null) => void;
}

function AnchoredNetworkMarker({ item, isSelected, onSelect }: AnchoredMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: item.lat, lng: item.lng }}
        title={item.title}
        onClick={() => onSelect(isSelected ? null : item)}
      >
        <Pin
          background={item.bgColor}
          borderColor={item.borderColor}
          glyphColor={item.glyphColor}
          scale={isSelected ? 1.2 : 1.0}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => onSelect(null)}>
          <div className="p-1 max-w-[230px] text-[#0F172A] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-slate-100">
                {item.badge}
              </span>
              <span className="text-[10px] font-mono text-slate-500">
                {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
              </span>
            </div>
            <p className="text-[12.5px] font-bold leading-tight">{item.title}</p>
            <p className="text-[11px] text-slate-600">{item.subtitle}</p>
            <p className="text-[11px] font-medium text-slate-800">{item.detail}</p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function LogisticsNetworkMap({
  branches,
  pickupStations,
  couriers,
  shipments,
  gpsRecords,
}: LogisticsNetworkMapProps) {
  const [filter, setFilter] = useState<LayerFilter>('all');
  const [selectedMarker, setSelectedMarker] = useState<MapMarkerItem | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number; zoom: number }>({
    ...KENYA_CENTER,
    zoom: 6,
  });

  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

  // Strict real device GPS filter: never accept synthetic/defaulted coordinates
  const validGpsRecords = useMemo(() => {
    const latestByShipment = new Map<string, GpsTrackingRecord>();
    for (const rec of gpsRecords) {
      if (rec.source !== 'device_geolocation' || !hasValidCoords(rec.lat, rec.lng)) continue;
      const existing = latestByShipment.get(rec.shipmentId);
      if (!existing || rec.recordedAtMs > existing.recordedAtMs) {
        latestByShipment.set(rec.shipmentId, rec);
      }
    }
    return Array.from(latestByShipment.values());
  }, [gpsRecords]);

  const couriersWithLiveGps = useMemo(
    () => couriers.filter((c) => hasValidCoords(c.lastGpsLat, c.lastGpsLng)),
    [couriers]
  );

  const markers = useMemo<MapMarkerItem[]>(() => {
    const list: MapMarkerItem[] = [];

    if (filter === 'all' || filter === 'branches') {
      branches.forEach((br) => {
        if (!hasValidCoords(br.lat, br.lng)) return;
        list.push({
          id: `branch-${br.id}`,
          kind: 'branch',
          title: br.name,
          subtitle: `${br.town}, ${br.county} · ${br.companyName}`,
          detail: `${br.branchType === 'sorting_hub' ? 'Sorting Hub' : 'Branch'} · ${br.activeLoadCount}/${br.capacityParcels} parcels`,
          lat: br.lat,
          lng: br.lng,
          badge: br.branchType === 'sorting_hub' ? 'Sorting Hub' : 'Branch',
          bgColor: '#0F172A',
          borderColor: '#9dfc03',
          glyphColor: '#9dfc03',
        });
      });
    }

    if (filter === 'all' || filter === 'stations') {
      pickupStations.forEach((st) => {
        if (!hasValidCoords(st.lat, st.lng)) return;
        list.push({
          id: `station-${st.id}`,
          kind: 'station',
          title: st.name,
          subtitle: `${st.town}, ${st.county} · ${st.companyName}`,
          detail: `Load ${st.activeParcelsCount}/${st.capacityParcels} · No collection fee (prepaid)`,
          lat: st.lat,
          lng: st.lng,
          badge: 'Pickup Station',
          bgColor: '#15803D',
          borderColor: '#FFFFFF',
          glyphColor: '#FFFFFF',
        });
      });
    }

    if (filter === 'all' || filter === 'couriers') {
      couriersWithLiveGps.forEach((drv) => {
        list.push({
          id: `courier-${drv.id}`,
          kind: 'courier',
          title: drv.fullName,
          subtitle: `${drv.homeTown}, ${drv.homeCounty} · ${drv.companyName || 'Independent'}`,
          detail: `${drv.vehicleType.toUpperCase()}${drv.vehiclePlate ? ` · ${drv.vehiclePlate}` : ''} · ±${drv.lastGpsAccuracyMeters || 0}m GPS`,
          lat: drv.lastGpsLat!,
          lng: drv.lastGpsLng!,
          badge: drv.online ? 'Courier Live GPS' : 'Last Device GPS',
          bgColor: drv.online ? '#9dfc03' : '#64748B',
          borderColor: '#0F172A',
          glyphColor: '#0F172A',
        });
      });
    }

    if (filter === 'all' || filter === 'gps') {
      validGpsRecords.forEach((rec) => {
        const sh = shipments.find((s) => s.id === rec.shipmentId);
        list.push({
          id: `gps-${rec.id}`,
          kind: 'gps',
          title: rec.trackingNumber,
          subtitle: sh ? `${sh.originCounty} → ${sh.destinationTown}, ${sh.destinationCounty}` : 'Live Shipment Ping',
          detail: `Device GPS (±${rec.accuracyMeters}m) · ${new Date(rec.recordedAtMs).toLocaleTimeString()}`,
          lat: rec.lat,
          lng: rec.lng,
          badge: 'Live GPS Ping',
          bgColor: '#F59E0B',
          borderColor: '#0F172A',
          glyphColor: '#0F172A',
        });
      });
    }

    return list;
  }, [filter, branches, pickupStations, couriersWithLiveGps, validGpsRecords, shipments]);

  const activeInTransitCount = useMemo(
    () =>
      shipments.filter(
        (s) =>
          s.paymentVerified &&
          !['delivered', 'collected', 'returned', 'cancelled'].includes(s.status)
      ).length,
    [shipments]
  );

  return (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Kenya Logistics Network &amp; Real Device GPS Telemetry</span>
          </h3>
          <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
            Plots physical hubs/stations and verified real-device geolocation pings only (never estimated coordinates).
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11.5px]">
          {(
            [
              { id: 'all', label: `All Pins (${markers.length})` },
              { id: 'branches', label: `Branches/Hubs (${branches.filter((b) => hasValidCoords(b.lat, b.lng)).length})` },
              { id: 'stations', label: `Stations (${pickupStations.filter((s) => hasValidCoords(s.lat, s.lng)).length})` },
              { id: 'couriers', label: `Live Couriers (${couriersWithLiveGps.length})` },
              { id: 'gps', label: `Shipment Pings (${validGpsRecords.length})` },
            ] as const
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => {
                setFilter(btn.id);
                setSelectedMarker(null);
              }}
              className={`px-2.5 py-1 rounded-[6px] font-semibold border transition-colors ${
                filter === btn.id
                  ? 'bg-[#9dfc03] border-[#9dfc03] text-[#0F172A]'
                  : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#D4D4D4]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-[12px] items-stretch">
        <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
          <span className="text-slate-500 dark:text-[#B3B3B3] flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-900 dark:text-[#9dfc03]" /> Hubs &amp; Branches
          </span>
          <span className="text-[18px] font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
            {branches.length}
          </span>
        </div>
        <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
          <span className="text-slate-500 dark:text-[#B3B3B3] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" /> Pickup Stations
          </span>
          <span className="text-[18px] font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
            {pickupStations.length}
          </span>
          <span className="text-[10px] text-slate-500 dark:text-[#8E8E8E]">
            {pickupStations.filter((s) => s.active).length} active on map
          </span>
        </div>
        <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
          <span className="text-slate-500 dark:text-[#B3B3B3] flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" /> Live GPS Couriers
          </span>
          <span className="text-[18px] font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
            {couriersWithLiveGps.length} / {couriers.length}
          </span>
          {couriers.length > couriersWithLiveGps.length && (
            <span className="text-[10px] text-amber-700 dark:text-amber-300 truncate">
              Offline: {couriers.filter((c) => !hasValidCoords(c.lastGpsLat, c.lastGpsLng)).map((c) => c.fullName.split(' ')[0]).slice(0, 3).join(', ')}
            </span>
          )}
        </div>
        <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
          <span className="text-slate-500 dark:text-[#B3B3B3] flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" /> Active Shipments
          </span>
          <span className="text-[18px] font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
            {activeInTransitCount}
          </span>
        </div>
      </div>

      {/* Legend & Quick City Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-[#B3B3B3]">
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#0F172A] ring-1 ring-[#9dfc03]" /> Hub / Branch</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#15803D]" /> Pickup Station</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> Live Shipment GPS</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#64748B]" /> Last Known Courier</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {[
            { label: 'Kenya', lat: KENYA_CENTER.lat, lng: KENYA_CENTER.lng, zoom: 6 },
            { label: 'Nairobi', lat: -1.2921, lng: 36.8219, zoom: 11 },
            { label: 'Bungoma', lat: 0.5635, lng: 34.5606, zoom: 12 },
            { label: 'Mombasa', lat: -4.0435, lng: 39.6682, zoom: 11 },
          ].map((city) => (
            <button
              key={city.label}
              type="button"
              onClick={() => setMapCenter({ lat: city.lat, lng: city.lng, zoom: city.zoom })}
              className="min-h-[32px] px-2.5 rounded-full border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-slate-700 dark:text-white font-semibold hover:border-[#15803D] cursor-pointer"
            >
              {city.label}
            </button>
          ))}
        </div>
      </div>

      {validGpsRecords.length === 0 && (
        <div className="p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 flex items-center gap-2 text-[12px] text-slate-700 dark:text-[#D4D4D4]">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            No live GPS location reported yet for active shipments or couriers. Real hardware check-ins from courier devices appear here automatically.
          </span>
        </div>
      )}

      {mapsApiKey ? (
        <div className="w-full h-[380px] rounded-[8px] overflow-hidden border border-slate-200 dark:border-white/10">
          <APIProvider apiKey={mapsApiKey} region="KE" language="en" libraries={['marker']}>
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              center={{ lat: mapCenter.lat, lng: mapCenter.lng }}
              zoom={mapCenter.zoom}
              onCameraChanged={(ev) => {
                setMapCenter({
                  lat: ev.detail.center.lat,
                  lng: ev.detail.center.lng,
                  zoom: ev.detail.zoom,
                });
              }}
              gestureHandling="greedy"
              style={{ width: '100%', height: '100%' }}
            >
              {markers.map((item) => (
                <AnchoredNetworkMarker
                  key={item.id}
                  item={item}
                  isSelected={selectedMarker?.id === item.id}
                  onSelect={setSelectedMarker}
                />
              ))}
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        <div className="rounded-[8px] border border-amber-300 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-3.5 space-y-2">
          <p className="text-[12.5px] font-bold text-amber-900 dark:text-amber-200">
            Live map view unavailable — Verified logistics hubs, stations, and GPS pins ({markers.length}):
          </p>
          {markers.length === 0 ? (
            <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">No live GPS location reported or static coordinates registered.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[240px] overflow-y-auto items-stretch">
              {markers.slice(0, 18).map((item) => (
                <div
                  key={item.id}
                  className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[11.5px] gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white truncate">{item.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#242424] text-[10px] font-bold uppercase shrink-0">
                      {item.badge}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-[#B3B3B3] truncate">{item.subtitle}</p>
                  <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-[#8E8E8E] pt-1 border-t border-slate-100 dark:border-white/5">
                    <span className="truncate">{item.detail}</span>
                    <span className="font-mono shrink-0">
                      {item.lat.toFixed(3)},{item.lng.toFixed(3)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
