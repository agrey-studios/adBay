import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardList,
  Compass,
  KeyRound,
  Lock,
  MapPin,
  Navigation,
  Package,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, uploadMarketplaceFile } from '../lib/firebase';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { SeoHead } from '../components/common/SeoHead';
import { ParcelLabelModal } from '../components/logistics/ParcelLabelModal';
import { ExceptionCenterPanel } from '../components/logistics/ExceptionCenterPanel';
import {
  getShipmentDossierData,
  issueDeliveryOtp,
  submitRealDeviceGpsCheckin,
  uploadProofOfDelivery,
  verifyDeliveryOtp,
} from '../services/logisticsService';
import { formatKES, formatTimestamp } from '../utils/format';
import type {
  DeliveryException,
  DeliveryVerification,
  GpsTrackingRecord,
  Parcel,
  ParcelCustodyEvent,
  ProofOfDelivery,
  Shipment,
  ShipmentItem,
  TrackingEvent,
} from '../types/logistics';

interface DossierPin {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  lat: number;
  lng: number;
  bgColor: string;
  borderColor: string;
  glyphColor: string;
}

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

function AnchoredDossierMarker({
  item,
  isSelected,
  onSelect,
}: {
  item: DossierPin;
  isSelected: boolean;
  onSelect: (pin: DossierPin | null) => void;
}) {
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
          scale={isSelected ? 1.2 : 1}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => onSelect(null)}>
          <div className="p-1 max-w-[230px] text-[#0F172A] space-y-1">
            <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-slate-100 inline-block">
              {item.badge}
            </span>
            <p className="text-[12.5px] font-bold leading-tight">{item.title}</p>
            <p className="text-[11px] text-slate-600">{item.subtitle}</p>
            <p className="text-[10px] font-mono text-slate-500">
              {item.lat.toFixed(5)}, {item.lng.toFixed(5)}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function ShipmentDetailPage() {
  const { shipmentId = '' } = useParams<{ shipmentId: string }>();
  const { authReady, user, userProfile, isAdmin, pickupStations, showToast } = useMarketplace();
  const { confirmAction } = useConfirmAction();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [items, setItems] = useState<ShipmentItem[]>([]);
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [trackingEvents, setTrackingEvents] = useState<TrackingEvent[]>([]);
  const [custodyEvents, setCustodyEvents] = useState<ParcelCustodyEvent[]>([]);
  const [gpsRecords, setGpsRecords] = useState<GpsTrackingRecord[]>([]);
  const [verifications, setVerifications] = useState<DeliveryVerification[]>([]);
  const [proofs, setProofs] = useState<ProofOfDelivery[]>([]);
  const [exceptions, setExceptions] = useState<DeliveryException[]>([]);

  const [selectedPin, setSelectedPin] = useState<DossierPin | null>(null);
  const [labelTarget, setLabelTarget] = useState<{ shipment: Shipment; parcel?: Parcel | null } | null>(null);

  const [issuedOtpPreview, setIssuedOtpPreview] = useState<{
    code: string;
    expiresAtMs: number;
    verificationType: DeliveryVerification['verificationType'];
  } | null>(null);
  const [otpLoading, setOtpLoading] = useState(false);
  const [verifyOtpInput, setVerifyOtpInput] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [confirmingBuyerReceipt, setConfirmingBuyerReceipt] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);

  const [podType, setPodType] = useState<ProofOfDelivery['evidenceType']>('photo');
  const [podUrl, setPodUrl] = useState('');
  const [podNotes, setPodNotes] = useState('');
  const [podUploading, setPodUploading] = useState(false);

  const loadDossier = useCallback(async () => {
    if (!shipmentId || !authReady || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await getShipmentDossierData(shipmentId);
      setShipment(data.shipment);
      setItems(data.items);
      setParcels(data.parcels);
      setTrackingEvents(data.trackingEvents);
      setCustodyEvents(data.custodyEvents);
      setGpsRecords(data.gpsRecords);
      setVerifications(data.verifications);
      setProofs(data.proofs);
      setExceptions(data.exceptions);
      if (!data.shipment) {
        setErrorMsg('Shipment dossier not found or you do not have permission to view it.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load shipment dossier.');
    } finally {
      setLoading(false);
    }
  }, [shipmentId, authReady, user]);

  useEffect(() => {
    void loadDossier();
  }, [loadDossier]);

  const isAuthorized = useMemo(() => {
    if (!user || !shipment) return false;
    return (
      isAdmin ||
      shipment.customerId === user.uid ||
      shipment.sellerId === user.uid ||
      shipment.assignedCourierUid === user.uid ||
      (Array.isArray(shipment.staffUids) && shipment.staffUids.includes(user.uid))
    );
  }, [user, shipment, isAdmin]);

  const isCustomer = Boolean(user && shipment && shipment.customerId === user.uid);
  const isOperator = Boolean(
    user &&
      shipment &&
      (isAdmin ||
        shipment.sellerId === user.uid ||
        shipment.assignedCourierUid === user.uid ||
        (Array.isArray(shipment.staffUids) && shipment.staffUids.includes(user.uid)))
  );

  // Strict hardware-only GPS records
  const validGpsRecords = useMemo(
    () =>
      gpsRecords
        .filter((g) => g.source === 'device_geolocation' && hasValidCoords(g.lat, g.lng))
        .sort((a, b) => b.recordedAtMs - a.recordedAtMs),
    [gpsRecords]
  );

  const destinationStation = useMemo(
    () =>
      shipment?.pickupStationId
        ? pickupStations.find((s) => s.id === shipment.pickupStationId) || null
        : null,
    [shipment, pickupStations]
  );

  const mapPins = useMemo<DossierPin[]>(() => {
    const pins: DossierPin[] = [];
    validGpsRecords.slice(0, 15).forEach((rec, idx) => {
      pins.push({
        id: `gps-${rec.id}`,
        title: idx === 0 ? `Latest Device GPS (${rec.trackingNumber})` : `GPS Ping #${idx + 1}`,
        subtitle: `Device geolocation ±${rec.accuracyMeters}m · ${new Date(rec.recordedAtMs).toLocaleString()}`,
        badge: idx === 0 ? 'Live Device GPS' : 'GPS Breadcrumb',
        lat: rec.lat,
        lng: rec.lng,
        bgColor: idx === 0 ? '#9dfc03' : '#F59E0B',
        borderColor: '#0F172A',
        glyphColor: '#0F172A',
      });
    });
    if (destinationStation && hasValidCoords(destinationStation.lat, destinationStation.lng)) {
      pins.push({
        id: `station-${destinationStation.id}`,
        title: destinationStation.name,
        subtitle: `${destinationStation.town}, ${destinationStation.county} · ${destinationStation.address}`,
        badge: 'Pickup Station',
        lat: destinationStation.lat,
        lng: destinationStation.lng,
        bgColor: '#15803D',
        borderColor: '#FFFFFF',
        glyphColor: '#FFFFFF',
      });
    }
    return pins;
  }, [validGpsRecords, destinationStation]);

  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const mapCenter = useMemo(() => {
    if (mapPins.length > 0) return { lat: mapPins[0].lat, lng: mapPins[0].lng };
    return { lat: 0.0236, lng: 37.9062 };
  }, [mapPins]);

  if (!authReady) {
    return (
      <div className="w-full px-1.5 sm:px-6 py-8 sm:py-12 text-center text-[14px] text-slate-500 dark:text-[#B3B3B3]">
        Loading shipment dossier...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="w-full sm:max-w-lg sm:mx-auto px-1.5 sm:px-6 py-8 sm:py-12 text-center space-y-3">
        <SeoHead title="Sign In Required | Shipment Dossier | Bonlee" description="Sign in to view shipment dossier and live GPS telemetry." />
        <h1 className="text-[20px] font-bold text-slate-900 dark:text-white">Sign in to view shipment dossier</h1>
        <Link
          to="/auth"
          className="inline-block px-5 py-2 bg-[#1DB954] text-black font-bold rounded-[6px] text-[13px]"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="w-full px-1.5 sm:px-6 py-8 sm:py-12 text-center text-[14px] text-slate-500 dark:text-[#B3B3B3]">
        Loading live shipment dossier &amp; custody chain...
      </div>
    );
  }

  if (errorMsg || !shipment || !isAuthorized) {
    return (
      <div className="w-full sm:max-w-xl sm:mx-auto px-1.5 sm:px-6 py-6 sm:py-10 space-y-4">
        <SeoHead title="Shipment Access Restricted | Bonlee" description="Protected shipment dossier." />
        <div className="bg-white dark:bg-[#181818] border border-red-300 dark:border-red-500/30 rounded-[8px] p-6 text-center space-y-3">
          <Lock className="w-8 h-8 text-red-600 dark:text-red-400 mx-auto" />
          <h1 className="text-[18px] font-bold text-slate-900 dark:text-white">
            {errorMsg || 'Shipment Dossier Restricted'}
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Shipment dossiers are scoped strictly to the order buyer, seller, assigned courier, assigned company/station staff, and administrators.
          </p>
          <Link
            to="/account?tab=tracking"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F172A] text-white dark:bg-[#9dfc03] dark:text-[#0F172A] text-[12.5px] font-bold rounded-[6px]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Account Tracking</span>
          </Link>
        </div>
      </div>
    );
  }

  const isPaymentLocked = !shipment.paymentVerified || !shipment.releasedForFulfilment;
  const verificationType: DeliveryVerification['verificationType'] =
    shipment.deliveryMethodCode === 'pickup_station' ? 'station_collection_otp' : 'delivery_otp';
  const canBuyerConfirm =
    isCustomer &&
    !isPaymentLocked &&
    ['picked_up', 'in_transit', 'out_for_delivery', 'at_pickup_station', 'ready_for_collection', 'delivered'].includes(shipment.status) &&
    !shipment.buyerConfirmedAt;

  const actorRole = isAdmin
    ? 'admin'
    : shipment.sellerId === user.uid
      ? 'seller'
      : shipment.assignedCourierUid === user.uid
        ? 'courier'
        : isCustomer
          ? 'customer'
          : 'logistics_operator';

  const handleIssueOtp = async () => {
    const confirmed = await confirmAction({
      title: 'Generate Single-Use Delivery OTP',
      message: `Issue a new 6-digit single-use ${verificationType.replace(/_/g, ' ')} for shipment ${shipment.trackingNumber}?`,
      confirmLabel: 'Generate OTP',
    });
    if (!confirmed) return;
    setOtpLoading(true);
    try {
      const res = await issueDeliveryOtp({ user, shipment, verificationType });
      setIssuedOtpPreview({
        code: res.previewCode,
        expiresAtMs: res.expiresAtMs,
        verificationType,
      });
      showToast(`Single-use 6-digit OTP issued for ${shipment.trackingNumber}`);
      await loadDossier();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to issue OTP', 'error');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyOtpInput.trim()) return;
    const confirmed = await confirmAction({
      title: 'Verify OTP & Complete Delivery',
      message: `Verify 6-digit OTP and mark shipment ${shipment.trackingNumber} as completed?`,
      confirmLabel: 'Verify & Complete',
    });
    if (!confirmed) return;
    setVerifyingOtp(true);
    try {
      await verifyDeliveryOtp({
        user,
        shipment,
        verificationType,
        code: verifyOtpInput.trim(),
        verifierName: userProfile?.displayName || user.displayName || 'Operator',
        verifierRole: actorRole,
      });
      setVerifyOtpInput('');
      showToast(`OTP verified — shipment ${shipment.trackingNumber} marked complete!`);
      await loadDossier();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'OTP verification failed', 'error');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleRealGpsCheckin = async () => {
    const confirmed = await confirmAction({
      title: 'Log Real Device GPS Ping',
      message: `Record your current hardware GPS coordinates onto shipment ${shipment.trackingNumber}?`,
      confirmLabel: 'Log GPS Ping',
    });
    if (!confirmed) return;
    setGpsBusy(true);
    try {
      const rec = await submitRealDeviceGpsCheckin({
        user,
        shipment,
        courierId: user.uid,
      });
      showToast(`Hardware GPS ping logged (±${rec.accuracyMeters}m)`);
      await loadDossier();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not read device GPS', 'error');
    } finally {
      setGpsBusy(false);
    }
  };

  const handlePodUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPodUploading(true);
    try {
      const url = await uploadMarketplaceFile(`pod/${shipment.id}`, file);
      setPodUrl(url);
      showToast('Proof of delivery file uploaded. Click Save POD Evidence to attach.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setPodUploading(false);
    }
  };

  const handleSavePod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podUrl.trim()) {
      showToast('Upload a POD image/signature or paste an evidence URL.', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Save Proof of Delivery',
      message: `Attach this ${podType.replace(/_/g, ' ')} evidence to shipment ${shipment.trackingNumber}?`,
      confirmLabel: 'Save Evidence',
    });
    if (!confirmed) return;
    setPodUploading(true);
    try {
      await uploadProofOfDelivery({
        shipment,
        capturedByUid: user.uid,
        uploaderRole: actorRole,
        evidenceType: podType,
        fileUrl: podUrl.trim(),
        notes: podNotes.trim() || undefined,
      });
      setPodUrl('');
      setPodNotes('');
      showToast('Proof of delivery saved to dossier.');
      await loadDossier();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save proof of delivery', 'error');
    } finally {
      setPodUploading(false);
    }
  };

  return (
    <div className="w-full sm:max-w-6xl sm:mx-auto px-1.5 sm:px-6 py-2.5 sm:py-5 space-y-3.5 sm:space-y-5">
      <SeoHead
        title={`Shipment ${shipment.trackingNumber} | Bonlee Central Logistics`}
        description={`Live shipment tracking, delivery timeline, and parcel status for ${shipment.trackingNumber}.`}
      />

      {/* Top Header */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 sm:p-5 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <Link
                to="/account?tab=tracking"
                className="inline-flex items-center gap-1 text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white font-semibold"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Tracking</span>
              </Link>
              <span className="text-slate-300 dark:text-white/20">/</span>
              <span className="font-mono text-slate-500 dark:text-[#B3B3B3]">Order {shipment.orderNumber}</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#242424] text-[10.5px] font-bold uppercase text-slate-700 dark:text-[#D4D4D4]">
                Protected View
              </span>
            </div>
            <h1 className="text-[20px] sm:text-[22px] font-black font-mono tracking-tight text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <Package className="w-5 h-5 text-[#15803D] dark:text-[#1DB954]" />
              <span>{shipment.trackingNumber}</span>
              <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-sans font-bold uppercase bg-emerald-50 dark:bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] border border-emerald-200 dark:border-[#1DB954]/30">
                {shipment.status.replace(/_/g, ' ')}
              </span>
            </h1>
            <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
              Seller: <strong className="text-slate-900 dark:text-white">{shipment.sellerName}</strong> · Carrier:{' '}
              <strong className="text-slate-900 dark:text-white">{shipment.assignedCompanyName}</strong> · Method:{' '}
              <strong className="uppercase">{shipment.deliveryMethodCode.replace(/_/g, ' ')}</strong> ({shipment.speedTier.replace(/_/g, ' ')})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDossier()}
              className="px-3 h-9 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-[12px] font-semibold inline-flex items-center gap-1.5 text-slate-800 dark:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setLabelTarget({ shipment, parcel: parcels[0] || null })}
              className="px-3.5 h-9 rounded-[6px] bg-[#9dfc03] hover:bg-[#8de600] text-[#0F172A] text-[12px] font-bold inline-flex items-center gap-1.5"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Waybill &amp; QR</span>
            </button>
          </div>
        </div>

        {isPaymentLocked && (
          <div className="p-3 rounded-[6px] bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-[12.5px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              <strong>Awaiting Payment Confirmation:</strong> Fulfilment, handover scans, and delivery verification remain locked until checkout payment is verified.
            </span>
          </div>
        )}

        {/* Summary Cards — Equal Height */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch text-[12.5px]">
          <div className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <div>
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-[#B3B3B3]">Corridor &amp; Zone</p>
              <p className="font-bold text-slate-900 dark:text-white mt-1">
                {shipment.originTown}, {shipment.originCounty} → {shipment.destinationTown}, {shipment.destinationCounty}
              </p>
            </div>
            <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] mt-1.5">
              Zone: {shipment.zoneTier.replace(/_/g, ' ')} · ~{shipment.distanceKm} km
            </p>
          </div>

          <div className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <div>
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-[#B3B3B3]">Carrier &amp; Driver</p>
              <p className="font-bold text-slate-900 dark:text-white mt-1">
                {shipment.assignedCompanyName}
              </p>
              <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                {shipment.assignedCourierName
                  ? `${shipment.assignedCourierName}${shipment.vehicleType ? ` · ${shipment.vehicleType.toUpperCase()}` : ''}${shipment.vehiclePlate ? ` (${shipment.vehiclePlate})` : ''}`
                  : 'Pending rider assignment'}
              </p>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#8E8E8E] mt-1.5">
              Orchestration: {shipment.orchestrationMode.replace(/_/g, ' ')}
            </p>
          </div>

          <div className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <div>
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-[#B3B3B3]">Custody &amp; Station</p>
              <p className="font-bold text-slate-900 dark:text-white mt-1 capitalize">
                {shipment.currentCustodyType} · {shipment.currentLocationLabel}
              </p>
              {shipment.pickupStationName && (
                <p className="text-[11.5px] text-[#15803D] dark:text-[#1DB954] font-semibold">
                  Station: {shipment.pickupStationName} {shipment.storageBinCode ? `· Bin ${shipment.storageBinCode}` : ''}
                </p>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#8E8E8E] mt-1.5">
              SLA Delivery: {new Date(shipment.slaDeliveryDeadlineMs).toLocaleString()}
            </p>
          </div>

          <div className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <div>
              <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-[#B3B3B3]">Weight &amp; Fee Split</p>
              <p className="font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                {formatKES(shipment.shippingChargeKES)} ({shipment.parcelCount} parcel(s), {shipment.chargeableWeightKg} kg)
              </p>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3] mt-1.5 tabular-nums">
              Carrier {formatKES(shipment.carrierFeeKES)} · Rider {formatKES(shipment.courierPayoutKES)} · Station {formatKES(shipment.stationHandlingFeeKES)}
            </p>
          </div>
        </div>
      </div>

      {/* Real-Device-Only GPS Telemetry & Interactive Map */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 sm:p-5 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Real Device GPS Telemetry &amp; Station Coordinates</span>
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
              Only verified hardware geolocation check-ins (<code className="font-mono">device_geolocation</code>) and registered pickup station coordinates are plotted.
            </p>
          </div>
          {isOperator && !isPaymentLocked && (
            <button
              type="button"
              disabled={gpsBusy}
              onClick={handleRealGpsCheckin}
              className="px-3.5 h-8 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[12px] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{gpsBusy ? 'Reading Device GPS...' : 'Log Real Device GPS Ping'}</span>
            </button>
          )}
        </div>

        {validGpsRecords.length === 0 ? (
          <div className="p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12.5px] text-slate-700 dark:text-[#D4D4D4] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>No live GPS location reported</strong> for this shipment yet. Coordinates appear only when the assigned courier submits a real hardware geolocation check-in.
            </span>
          </div>
        ) : (
          <div className="p-3 rounded-[6px] bg-emerald-50 dark:bg-[#1DB954]/10 border border-emerald-200 dark:border-[#1DB954]/30 text-[12.5px] text-slate-800 dark:text-white flex flex-wrap items-center justify-between gap-2">
            <span>
              Latest Hardware GPS: <strong className="font-mono">{validGpsRecords[0].lat.toFixed(5)}, {validGpsRecords[0].lng.toFixed(5)}</strong> (±{validGpsRecords[0].accuracyMeters}m)
            </span>
            <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
              {new Date(validGpsRecords[0].recordedAtMs).toLocaleString()}
            </span>
          </div>
        )}

        {mapsApiKey && mapPins.length > 0 ? (
          <div className="w-full h-[320px] rounded-[8px] overflow-hidden border border-slate-200 dark:border-white/10">
            <APIProvider apiKey={mapsApiKey} region="KE" language="en" libraries={['marker']}>
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                defaultCenter={mapCenter}
                defaultZoom={validGpsRecords.length > 0 ? 12 : 9}
                gestureHandling="greedy"
                style={{ width: '100%', height: '100%' }}
              >
                {mapPins.map((pin) => (
                  <AnchoredDossierMarker
                    key={pin.id}
                    item={pin}
                    isSelected={selectedPin?.id === pin.id}
                    onSelect={setSelectedPin}
                  />
                ))}
              </GoogleMap>
            </APIProvider>
          </div>
        ) : mapPins.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 items-stretch text-[12px]">
            {mapPins.map((pin) => (
              <div
                key={pin.id}
                className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10"
              >
                <div>
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white dark:bg-[#181818] text-slate-700 dark:text-[#D4D4D4]">
                    {pin.badge}
                  </span>
                  <p className="font-bold text-slate-900 dark:text-white mt-1">{pin.title}</p>
                  <p className="text-slate-600 dark:text-[#B3B3B3]">{pin.subtitle}</p>
                </div>
                <p className="font-mono text-[11px] text-slate-500 dark:text-[#8E8E8E] mt-1">
                  {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Verification OTP & Proof of Delivery */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="h-full bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 space-y-3 shadow-xs dark:shadow-none">
          <h2 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Single-Use Delivery / Collection OTP</span>
          </h2>
          <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
            Status — Delivery OTP: <strong className="uppercase">{shipment.deliveryOtpStatus}</strong> · Collection OTP:{' '}
            <strong className="uppercase">{shipment.collectionOtpStatus}</strong>
          </p>

          {isCustomer && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={otpLoading || isPaymentLocked}
                onClick={handleIssueOtp}
                className="px-4 h-9 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold text-[12.5px] rounded-[6px] inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{otpLoading ? 'Generating...' : 'Generate Single-Use 6-Digit OTP'}</span>
              </button>
              {canBuyerConfirm && (
                <button
                  type="button"
                  disabled={confirmingBuyerReceipt}
                  onClick={async () => {
                    const confirmed = await confirmAction({
                      title: 'Confirm Parcel Received',
                      message: `Confirm you have received shipment ${shipment.trackingNumber}?`,
                      confirmLabel: 'Confirm Receipt',
                    });
                    if (!confirmed) return;
                    setConfirmingBuyerReceipt(true);
                    try {
                      const nextStatus =
                        shipment.deliveryMethodCode === 'pickup_station' ? 'collected' : 'delivered';
                      await updateDoc(doc(db, 'shipments', shipment.id), {
                        status: nextStatus,
                        buyerConfirmedAt: Date.now(),
                        updatedAt: serverTimestamp(),
                      });
                      showToast('Receipt confirmed on shipment.');
                      await loadDossier();
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Unable to confirm receipt', 'error');
                    } finally {
                      setConfirmingBuyerReceipt(false);
                    }
                  }}
                  className="px-4 h-9 bg-[#0F172A] hover:bg-slate-800 dark:bg-[#9dfc03] dark:text-[#0F172A] text-white font-bold text-[12.5px] rounded-[6px] disabled:opacity-50"
                >
                  {confirmingBuyerReceipt ? 'Saving...' : 'Confirm Parcel Received'}
                </button>
              )}
            </div>
          )}

          {issuedOtpPreview && (
            <div className="p-3 rounded-[6px] bg-emerald-50 dark:bg-[#1DB954]/10 border border-emerald-200 dark:border-[#1DB954]/30 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[12px]">
                <p className="font-bold text-[#15803D] dark:text-[#1DB954]">
                  Active OTP ({issuedOtpPreview.verificationType.replace(/_/g, ' ')})
                </p>
                <p className="text-slate-600 dark:text-[#B3B3B3]">
                  Expires {new Date(issuedOtpPreview.expiresAtMs).toLocaleTimeString()} · Single-use only
                </p>
              </div>
              <span className="font-mono text-[20px] font-black tracking-[0.2em] px-3 py-1 rounded bg-white dark:bg-[#181818] text-slate-900 dark:text-white border border-emerald-300 dark:border-[#1DB954]/40">
                {issuedOtpPreview.code}
              </span>
            </div>
          )}

          {isOperator && (
            <form onSubmit={handleVerifyOtp} className="flex flex-wrap gap-2 pt-1">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                disabled={isPaymentLocked}
                value={verifyOtpInput}
                onChange={(e) => setVerifyOtpInput(e.target.value)}
                placeholder="Enter buyer 6-digit OTP..."
                className="flex-1 min-w-[160px] h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white font-mono text-[13px]"
              />
              <button
                type="submit"
                disabled={verifyingOtp || isPaymentLocked}
                className="px-4 h-9 bg-[#0F172A] hover:bg-slate-800 dark:bg-[#9dfc03] dark:text-[#0F172A] text-white font-bold text-[12.5px] rounded-[6px] disabled:opacity-50"
              >
                {verifyingOtp ? 'Verifying...' : 'Verify OTP & Complete'}
              </button>
            </form>
          )}

          {verifications.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-white/10 text-[12px]">
              {verifications.map((v) => (
                <div key={v.id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-[#B3B3B3]">
                  <span className="capitalize">
                    {v.verificationType.replace(/_/g, ' ')} ({v.attempts}/{v.maxAttempts} attempts)
                  </span>
                  <span className="font-bold uppercase text-[#15803D] dark:text-[#1DB954]">{v.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="h-full bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 space-y-3 shadow-xs dark:shadow-none">
          <h2 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Proof of Delivery Evidence ({proofs.length})</span>
          </h2>

          {isOperator && (
            <form onSubmit={handleSavePod} className="space-y-2 text-[12.5px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label="Evidence type"
                  value={podType}
                  onChange={(e) => setPodType(e.target.value as ProofOfDelivery['evidenceType'])}
                  className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
                >
                  <option value="photo">Delivery Photo</option>
                  <option value="signature">Recipient Signature</option>
                  <option value="damage_photo">Damage Photo</option>
                </select>
                <label className="h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-700 dark:text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{podUploading ? 'Uploading...' : 'Upload Photo'}</span>
                  <input type="file" accept="image/*" onChange={handlePodUploadFile} className="hidden" />
                </label>
              </div>
              <input
                type="text"
                value={podUrl}
                onChange={(e) => setPodUrl(e.target.value)}
                placeholder="Uploaded POD URL or reference..."
                className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={podNotes}
                  onChange={(e) => setPodNotes(e.target.value)}
                  placeholder="Optional handover notes..."
                  className="flex-1 h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={podUploading || isPaymentLocked}
                  className="px-4 h-9 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px] disabled:opacity-50"
                >
                  Save POD
                </button>
              </div>
            </form>
          )}

          {proofs.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
              No proof of delivery artifacts uploaded yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto text-[12px]">
              {proofs.map((pod) => (
                <div key={pod.id} className="p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white uppercase text-[11px]">
                      {pod.evidenceType.replace(/_/g, ' ')} · {pod.uploaderRole}
                    </p>
                    {pod.notes && <p className="text-slate-600 dark:text-[#B3B3B3]">{pod.notes}</p>}
                    <p className="text-[11px] text-slate-500">{formatTimestamp(pod.createdAt)}</p>
                  </div>
                  {pod.fileUrl.startsWith('http') ? (
                    <a
                      href={pod.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 font-semibold text-[#15803D] dark:text-[#1DB954] shrink-0"
                    >
                      View
                    </a>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-500">{pod.fileUrl}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tracking Timeline (always visible for quick progress checks) */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <h2 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Tracking Timeline ({trackingEvents.length})</span>
        </h2>
        {trackingEvents.length === 0 ? (
          <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">No tracking milestones logged yet.</p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto text-[12px]">
            {trackingEvents.map((ev) => (
              <div key={ev.id} className="p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase text-slate-900 dark:text-white text-[11px]">
                    {ev.eventType.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-[#8E8E8E]">{formatTimestamp(ev.createdAt)}</span>
                </div>
                <p className="text-slate-700 dark:text-[#D4D4D4]">{ev.description}</p>
                <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                  <MapPin className="w-3 h-3 inline mr-1" />
                  {ev.locationLabel} ({ev.county}) · {ev.actorName} ({ev.actorRole})
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Technical Delivery Details (expanded by default for operators, collapsed for buyers) */}
      <details open={isOperator} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 shadow-xs dark:shadow-none">
        <summary className="cursor-pointer text-[14.5px] font-bold text-slate-900 dark:text-white select-none">
          Delivery Details (Items, Parcels, Chain of Custody &amp; Exceptions)
        </summary>
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            <div className="h-full bg-slate-50/70 dark:bg-[#202020] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 space-y-3">
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                <span>Shipment Items ({items.length})</span>
              </h2>
              {items.length === 0 ? (
                <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">No itemized manifest rows available.</p>
              ) : (
                <div className="space-y-2 text-[12.5px]">
                  {items.map((it) => (
                    <div key={it.id} className="p-2.5 rounded-[6px] bg-white dark:bg-[#242424] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">
                          {it.quantity}× {it.name}
                        </p>
                        <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                          SKU: <span className="font-mono">{it.sku}</span> · {it.weightKg} kg
                          {it.fragile ? ' · FRAGILE' : ''}
                        </p>
                      </div>
                      {it.handlingTags && it.handlingTags.length > 0 && (
                        <span className="text-[10.5px] font-bold uppercase px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300">
                          {it.handlingTags.join(', ')}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="h-full bg-slate-50/70 dark:bg-[#202020] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 space-y-3">
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Package className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                <span>Parcels &amp; Barcode Manifest ({parcels.length})</span>
              </h2>
              {parcels.length === 0 ? (
                <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">No parcel records linked yet.</p>
              ) : (
                <div className="space-y-2 text-[12.5px]">
                  {parcels.map((p) => (
                    <div key={p.id} className="p-2.5 rounded-[6px] bg-white dark:bg-[#242424] border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-slate-900 dark:text-white">{p.parcelCode}</p>
                        <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                          {p.weightKg} kg · {p.lengthCm}×{p.widthCm}×{p.heightCm} cm
                          {p.storageBinCode ? ` · Bin ${p.storageBinCode}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLabelTarget({ shipment, parcel: p })}
                        className="px-2.5 py-1 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[11.5px] font-semibold inline-flex items-center gap-1"
                      >
                        <QrCode className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                        <span>Print Parcel Label</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="bg-slate-50/70 dark:bg-[#202020] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 space-y-3">
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Chain of Parcel Custody ({custodyEvents.length})</span>
            </h2>
            {custodyEvents.length === 0 ? (
              <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">No custody handovers recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto text-[12px]">
                {custodyEvents.map((ce) => (
                  <div key={ce.id} className="p-2.5 rounded-[6px] bg-white dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold uppercase text-[#15803D] dark:text-[#1DB954] text-[11px]">
                        {ce.handoverType.replace(/_/g, ' ')} ({ce.scanMethod.toUpperCase()})
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-[#8E8E8E]">{formatTimestamp(ce.createdAt)}</span>
                    </div>
                    <p className="text-slate-800 dark:text-white font-medium">
                      {ce.fromName} → {ce.toName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                      {ce.parcelId} · {ce.locationLabel}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <ExceptionCenterPanel
            exceptions={exceptions}
            shipments={[shipment]}
            actorUid={user.uid}
            actorName={userProfile?.displayName || user.displayName || 'User'}
            actorRole={actorRole}
            isAdmin={isAdmin}
            onNotify={showToast}
          />
        </div>
      </details>

      {labelTarget && (
        <ParcelLabelModal
          shipment={labelTarget.shipment}
          parcel={labelTarget.parcel}
          onClose={() => setLabelTarget(null)}
        />
      )}
    </div>
  );
}
