import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  DollarSign,
  KeyRound,
  Lock,
  MapPin,
  Navigation,
  QrCode,
  ScanLine,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { uploadMarketplaceFile } from '../../lib/firebase';
import {
  respondToShipmentAssignment,
  submitRealDeviceGpsCheckin,
  updateShipmentLifecycleStatus,
  uploadProofOfDelivery,
  verifyDeliveryOtp,
} from '../../services/logisticsService';
import type {
  LogisticsNotification,
  LogisticsTransaction,
  Shipment,
  ShipmentAssignment,
} from '../../types/logistics';
import { formatKES } from '../../utils/format';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { ParcelLabelModal } from './ParcelLabelModal';
import { QrBarcodeScannerModal } from './QrBarcodeScannerModal';

interface CourierEngineTasksPanelProps {
  mode: 'tasks' | 'earnings' | 'notifications' | 'history';
  user: User;
  courierId?: string;
  courierName: string;
  assignments: ShipmentAssignment[];
  shipments: Shipment[];
  transactions: LogisticsTransaction[];
  notifications: LogisticsNotification[];
  showToast: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export function CourierEngineTasksPanel({
  mode,
  user,
  courierId,
  courierName,
  assignments,
  shipments,
  transactions,
  notifications,
  showToast,
}: CourierEngineTasksPanelProps) {
  const { confirmAction } = useConfirmAction();
  const [otpInputByShipment, setOtpInputByShipment] = useState<Record<string, string>>({});
  const [notesByShipment, setNotesByShipment] = useState<Record<string, string>>({});
  const [outcomeByShipment, setOutcomeByShipment] = useState<
    Record<string, 'succeeded' | 'customer_unavailable' | 'wrong_address' | 'refused'>
  >({});
  const [evidenceUploadingId, setEvidenceUploadingId] = useState<string | null>(null);
  const [verifyingOtpId, setVerifyingOtpId] = useState<string | null>(null);
  const [gpsCheckinId, setGpsCheckinId] = useState<string | null>(null);
  const [scannerShipment, setScannerShipment] = useState<Shipment | null>(null);
  const [labelShipment, setLabelShipment] = useState<Shipment | null>(null);

  const offeredAssignments = assignments.filter((a) => a.status === 'offered');
  const activeEngineShipments = shipments.filter(
    (s) => !['delivered', 'collected', 'returned', 'cancelled'].includes(s.status)
  );
  const completedEngineShipments = shipments.filter((s) =>
    ['delivered', 'collected'].includes(s.status)
  );

  const eligibleEarningsKES = transactions
    .filter((t) => t.status === 'eligible' || t.status === 'settled')
    .reduce((s, t) => s + (t.netKES || 0), 0);
  const heldEarningsKES = transactions
    .filter((t) => t.status === 'held')
    .reduce((s, t) => s + (t.netKES || 0), 0);

  const handleRespondOffer = async (a: ShipmentAssignment, accept: boolean) => {
    const matchedShip = shipments.find((s) => s.id === a.shipmentId);
    if (!matchedShip) {
      showToast('Shipment record unavailable yet.', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: accept ? 'Accept Dispatch Job' : 'Decline Dispatch Job',
      message: accept
        ? `Accept delivery assignment ${a.trackingNumber} from ${a.companyName}?`
        : `Decline delivery assignment ${a.trackingNumber}?`,
      confirmLabel: accept ? 'Accept Job' : 'Decline Job',
      destructive: !accept,
    });
    if (!confirmed) return;
    try {
      await respondToShipmentAssignment({
        assignment: a,
        shipment: matchedShip,
        courierUid: user.uid,
        courierName,
        decision: accept ? 'accepted' : 'rejected',
        rejectedReason: accept ? undefined : 'Rider declined dispatch offer',
      });
      showToast(accept ? `Accepted ${a.trackingNumber}` : `Declined ${a.trackingNumber}`, accept ? 'success' : 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update offer', 'error');
    }
  };

  const handleRealGpsCheckin = async (sh: Shipment) => {
    if (!sh.paymentVerified || !sh.releasedForFulfilment) {
      showToast('Shipment is locked awaiting payment verification.', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Submit Live GPS Check-In',
      message: `Log your current hardware GPS position onto shipment ${sh.trackingNumber}?`,
      confirmLabel: 'Submit GPS Check-In',
    });
    if (!confirmed) return;
    setGpsCheckinId(sh.id);
    try {
      const rec = await submitRealDeviceGpsCheckin({
        user,
        shipment: sh,
        courierId,
      });
      showToast(
        `GPS check-in saved (${rec.lat.toFixed(4)}, ${rec.lng.toFixed(4)}, ±${rec.accuracyMeters}m)`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GPS check-in failed', 'error');
    } finally {
      setGpsCheckinId(null);
    }
  };

  const handleVerifyDeliveryOtp = async (sh: Shipment) => {
    const code = (otpInputByShipment[sh.id] || '').trim();
    if (!code) {
      showToast('Enter the 6-digit buyer Delivery OTP.', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Verify Delivery OTP',
      message: `Verify buyer Delivery OTP and complete shipment ${sh.trackingNumber}?`,
      confirmLabel: 'Verify & Complete',
    });
    if (!confirmed) return;
    setVerifyingOtpId(sh.id);
    try {
      await verifyDeliveryOtp({
        user,
        shipment: sh,
        verificationType: 'delivery_otp',
        code,
        verifierName: courierName,
        verifierRole: 'courier',
      });
      setOtpInputByShipment((p) => ({ ...p, [sh.id]: '' }));
      showToast(`Verified delivery OTP for ${sh.trackingNumber}. Settlement unlocked.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'OTP verification failed', 'error');
    } finally {
      setVerifyingOtpId(null);
    }
  };

  const handleUploadEvidence = async (sh: Shipment, file: File | null) => {
    if (!file) return;
    if (!sh.paymentVerified || !sh.releasedForFulfilment) {
      showToast('Payment must be verified before POD uploads.', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Upload Proof of Delivery Photo',
      message: `Upload "${file.name}" as proof of delivery evidence for ${sh.trackingNumber}?`,
      confirmLabel: 'Upload Evidence',
    });
    if (!confirmed) return;
    setEvidenceUploadingId(sh.id);
    try {
      const url = await uploadMarketplaceFile(`delivery-evidence/${sh.id}`, file);
      const outcome = outcomeByShipment[sh.id] || 'succeeded';
      await uploadProofOfDelivery({
        shipment: sh,
        capturedByUid: user.uid,
        uploaderRole: 'courier',
        evidenceType: outcome === 'succeeded' ? 'photo' : 'damage_photo',
        fileUrl: url,
        notes: `${outcome.replace(/_/g, ' ')}: ${notesByShipment[sh.id] || `Photo evidence uploaded by ${courierName}`}`,
      });
      await updateShipmentLifecycleStatus({
        shipment: sh,
        nextStatus: outcome === 'succeeded' ? 'out_for_delivery' : 'failed_delivery',
        locationLabel: sh.destinationTown || sh.destinationCounty,
        county: sh.destinationCounty,
        actorUid: user.uid,
        actorName: courierName,
        actorRole: 'courier',
        description: `Courier ${courierName} uploaded ${outcome.replace(/_/g, ' ')} photo POD`,
      });
      showToast(`Evidence uploaded for ${sh.trackingNumber}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Evidence upload failed', 'error');
    } finally {
      setEvidenceUploadingId(null);
    }
  };

  if (mode === 'earnings') {
    return (
      <section className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px]">
        <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <DollarSign className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Central Network Courier Settlement Ledger</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
          <div className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Eligible Verified Payouts</p>
            <p className="text-lg font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums mt-1">
              {formatKES(eligibleEarningsKES)}
            </p>
          </div>
          <div className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Held (Awaiting Buyer OTP)</p>
            <p className="text-lg font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
              {formatKES(heldEarningsKES)}
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (mode === 'notifications') {
    return (
      <section className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px]">
        <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Bell className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Dispatch Alerts &amp; Notifications ({notifications.length})</span>
        </h3>
        {notifications.length === 0 ? (
          <p className="text-slate-500 dark:text-[#B3B3B3]">No dispatch notifications yet.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {notifications.map((n) => (
              <div key={n.id} className="py-2.5">
                <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
                <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">{n.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  if (mode === 'history') {
    return (
      <section className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-2.5 text-[13px]">
        <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Central Network Shipment History ({completedEngineShipments.length})</span>
        </h3>
        {completedEngineShipments.length === 0 ? (
          <p className="text-slate-500 dark:text-[#B3B3B3]">No verified deliveries completed yet.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {completedEngineShipments.map((s) => (
              <div key={s.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Link
                    to={`/shipments/${s.id}`}
                    className="font-mono font-bold text-slate-900 dark:text-white hover:underline"
                  >
                    {s.trackingNumber} · {s.orderNumber}
                  </Link>
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                    {s.originTown} → {s.destinationTown}, {s.destinationCounty}
                  </p>
                </div>
                <span className="text-[12px] font-bold text-[#15803D] dark:text-[#1DB954] uppercase">
                  {s.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {offeredAssignments.length > 0 && (
        <section className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-2.5 text-[13px]">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
            Pending Dispatch Offers ({offeredAssignments.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {offeredAssignments.map((a) => (
              <div
                key={a.id}
                className="h-full flex flex-col justify-between p-3.5 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 gap-2.5"
              >
                <div>
                  <p className="font-mono font-bold text-slate-900 dark:text-white">{a.trackingNumber}</p>
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                    Carrier: {a.companyName} · Mode: {a.allocationMode.replace(/_/g, ' ')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleRespondOffer(a, true)}
                    className="px-3.5 py-1.5 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12px]"
                  >
                    Accept Job
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespondOffer(a, false)}
                    className="px-3 py-1.5 rounded-[6px] border border-slate-300 dark:border-white/15 text-slate-700 dark:text-[#D4D4D4] text-[12px] font-semibold"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeEngineShipments.length > 0 && (
        <section className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px]">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
            Central Network Active Parcel Tasks ({activeEngineShipments.length})
          </h3>
          <div className="space-y-3">
            {activeEngineShipments.map((sh) => {
              const locked = !sh.paymentVerified || !sh.releasedForFulfilment;
              const mapQuery = encodeURIComponent(
                `${sh.destinationAddress || sh.destinationTown}, ${sh.destinationCounty}, Kenya`
              );
              return (
                <div
                  key={sh.id}
                  className="p-3.5 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Link
                        to={`/shipments/${sh.id}`}
                        className="font-mono font-bold text-slate-900 dark:text-white hover:underline"
                      >
                        {sh.trackingNumber} · {sh.orderNumber}
                      </Link>
                      <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                        {sh.originTown} → {sh.destinationTown}, {sh.destinationCounty} (
                        {sh.deliveryMethodCode.replace(/_/g, ' ')})
                      </p>
                      {sh.pickupStationName && (
                        <p className="text-[11.5px] font-semibold text-[#15803D] dark:text-[#9dfc03]">
                          Target Station: {sh.pickupStationName} ({sh.pickupStationCode || 'Station'})
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {locked && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 text-[11px] font-bold">
                          <Lock className="w-3 h-3" />
                          Awaiting Payment
                        </span>
                      )}
                      <span className="px-2.5 py-1 rounded-[5px] bg-[#9dfc03]/20 text-[#0F172A] dark:text-[#9dfc03] text-[11px] font-bold uppercase">
                        {sh.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => setScannerShipment(sh)}
                      className="px-3 py-1.5 rounded-[6px] bg-[#9dfc03] disabled:opacity-45 text-[#0F172A] font-bold text-[12px] inline-flex items-center gap-1.5"
                    >
                      <ScanLine className="w-3.5 h-3.5" />
                      <span>Scan Parcel QR</span>
                    </button>
                    <button
                      type="button"
                      disabled={locked || gpsCheckinId === sh.id}
                      onClick={() => handleRealGpsCheckin(sh)}
                      className="px-3 py-1.5 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-45 text-black font-bold text-[12px] inline-flex items-center gap-1.5"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>
                        {gpsCheckinId === sh.id ? 'Checking GPS...' : 'GPS Check-In (Live Device)'}
                      </span>
                    </button>
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${mapQuery}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-800 dark:text-white font-semibold text-[12px] inline-flex items-center gap-1.5"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                      <span>Directions</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setLabelShipment(sh)}
                      className="px-3 py-1.5 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-800 dark:text-white font-semibold text-[12px] inline-flex items-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Label</span>
                    </button>
                  </div>

                  {/* Delivery Evidence Upload */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <select
                      aria-label="Attempt outcome"
                      value={outcomeByShipment[sh.id] || 'succeeded'}
                      onChange={(e) =>
                        setOutcomeByShipment((p) => ({
                          ...p,
                          [sh.id]: e.target.value as 'succeeded' | 'customer_unavailable' | 'wrong_address' | 'refused',
                        }))
                      }
                      className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[12px] text-slate-900 dark:text-white"
                    >
                      <option value="succeeded">Delivered Evidence</option>
                      <option value="customer_unavailable">Customer Unavailable</option>
                      <option value="wrong_address">Wrong Address</option>
                      <option value="refused">Buyer Refused</option>
                    </select>
                    <input
                      type="text"
                      value={notesByShipment[sh.id] || ''}
                      onChange={(e) => setNotesByShipment((p) => ({ ...p, [sh.id]: e.target.value }))}
                      placeholder="Delivery note / dropoff detail..."
                      className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[12px] text-slate-900 dark:text-white"
                    />
                    <label
                      className={`h-8 px-3 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181818] text-[12px] font-semibold text-slate-900 dark:text-white inline-flex items-center justify-center gap-1.5 ${
                        locked ? 'opacity-45 pointer-events-none' : 'cursor-pointer'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                      <span>{evidenceUploadingId === sh.id ? 'Uploading...' : 'Upload POD Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={locked || evidenceUploadingId === sh.id}
                        className="hidden"
                        onChange={(e) => handleUploadEvidence(sh, e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>

                  {/* Single-Use Delivery OTP Verification */}
                  {sh.deliveryMethodCode !== 'pickup_station' && (
                    <div className="p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 flex flex-wrap items-center gap-2">
                      <KeyRound className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                      <span className="text-[12px] font-semibold text-slate-800 dark:text-white">
                        Buyer Delivery OTP:
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        disabled={locked}
                        value={otpInputByShipment[sh.id] || ''}
                        onChange={(e) => setOtpInputByShipment((p) => ({ ...p, [sh.id]: e.target.value }))}
                        placeholder="6-digit OTP"
                        className="h-8 w-36 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] font-mono text-[12.5px] text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={locked || verifyingOtpId === sh.id}
                        onClick={() => handleVerifyDeliveryOtp(sh)}
                        className="px-3 h-8 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-45 text-black font-bold text-[12px]"
                      >
                        {verifyingOtpId === sh.id ? 'Verifying...' : 'Verify OTP & Complete Delivery'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {scannerShipment && (
        <QrBarcodeScannerModal
          shipments={[scannerShipment]}
          actorUid={user.uid}
          actorName={courierName}
          actorRole="courier"
          actorOrgName={scannerShipment.assignedCompanyName}
          defaultScanType={scannerShipment.status === 'assigned' ? 'pickup' : 'delivery'}
          onClose={() => setScannerShipment(null)}
          onScanComplete={(msg) => showToast(msg)}
        />
      )}

      {labelShipment && (
        <ParcelLabelModal shipment={labelShipment} onClose={() => setLabelShipment(null)} />
      )}
    </div>
  );
}
