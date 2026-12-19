import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, CloudOff, Lock, RefreshCw, ScanLine, ShieldCheck, X } from 'lucide-react';
import type { OfflineScanQueueItem, ParcelCustodyEvent, Shipment, ShipmentLifecycleStatus } from '../../types/logistics';
import {
  enqueueOfflineScan,
  getOfflineScanQueue,
  recordShipmentCustodyTransfer,
  syncOfflineScanQueue,
} from '../../services/logisticsService';
import { useConfirmAction } from '../../context/ConfirmActionContext';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export type ScannerActionKey =
  | 'pickup'
  | 'hub_in'
  | 'hub_out'
  | 'custody_handoff'
  | 'station_in'
  | 'delivery'
  | 'return';

interface QrBarcodeScannerModalProps {
  shipments: Shipment[];
  actorUid: string;
  actorName: string;
  actorRole: string;
  actorOrgName: string;
  defaultScanType?: ScannerActionKey;
  onClose: () => void;
  onScanComplete?: (message: string) => void;
}

const OFFLINE_SCAN_STORAGE_KEY = 'adbay_offline_scan_queue_v2';

function removeOfflineScanLocally(localId: string): OfflineScanQueueItem[] {
  const next = getOfflineScanQueue().filter((item) => item.localId !== localId);
  try {
    localStorage.setItem(OFFLINE_SCAN_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function QrBarcodeScannerModal({
  shipments,
  actorUid,
  actorName,
  actorRole,
  actorOrgName,
  defaultScanType = 'pickup',
  onClose,
  onScanComplete,
}: QrBarcodeScannerModalProps) {
  const { confirmAction } = useConfirmAction();
  const [scanType, setScanType] = useState<ScannerActionKey>(defaultScanType);
  const [scannedInput, setScannedInput] = useState('');
  const [locationLabel, setLocationLabel] = useState(`${actorOrgName} Scan Point`);
  const [storageBinCode, setStorageBinCode] = useState('');
  const [offlineMode, setOfflineMode] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineScanQueueItem[]>(() => getOfflineScanQueue());
  const [statusFeedback, setStatusFeedback] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const onOnline = () => setOfflineMode(false);
    const onOffline = () => setOfflineMode(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!cameraActive) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafTimer: number | null = null;

    const startCamera = async () => {
      try {
        setCameraError('');
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera API unavailable in this browser. Enter barcode or tracking number manually below.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;
        if (DetectorCtor && videoRef.current) {
          const detector = new DetectorCtor({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] });
          const scanLoop = async () => {
            if (cancelled || !videoRef.current) return;
            try {
              const found = await detector.detect(videoRef.current);
              if (found.length > 0 && found[0].rawValue) {
                setScannedInput(found[0].rawValue);
                setCameraActive(false);
                return;
              }
            } catch {
              // ignore transient camera frame decode failures
            }
            rafTimer = window.setTimeout(scanLoop, 350);
          };
          rafTimer = window.setTimeout(scanLoop, 350);
        }
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : 'Unable to start camera. Enter code manually.');
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      if (rafTimer) window.clearTimeout(rafTimer);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [cameraActive]);

  const resolveMatchedShipment = (rawValue: string): Shipment | undefined => {
    const clean = rawValue.trim();
    if (!clean) return undefined;
    let parsedTrack = '';
    if (clean.startsWith('{')) {
      try {
        const obj = JSON.parse(clean) as { t?: string; s?: string; p?: string };
        parsedTrack = (obj.t || '').toUpperCase();
        if (obj.s) {
          const byId = shipments.find((s) => s.id === obj.s);
          if (byId) return byId;
        }
      } catch {
        // ignore JSON parse errors
      }
    }
    const upper = (parsedTrack || clean).toUpperCase();
    return shipments.find(
      (s) =>
        s.trackingNumber.toUpperCase() === upper ||
        s.barcodeValue.toUpperCase() === upper ||
        upper.startsWith(s.trackingNumber.toUpperCase()) ||
        s.orderNumber.toUpperCase() === upper
    );
  };

  const handoverByAction: Record<ScannerActionKey, ParcelCustodyEvent['handoverType']> = {
    pickup: 'seller_to_courier',
    hub_in: 'courier_to_hub',
    hub_out: 'hub_to_linehaul',
    custody_handoff: 'hub_to_courier',
    station_in: 'courier_to_station',
    delivery: 'courier_to_buyer',
    return: 'return_to_seller',
  };

  const statusByAction: Record<ScannerActionKey, ShipmentLifecycleStatus> = {
    pickup: 'picked_up',
    hub_in: 'at_origin_hub',
    hub_out: 'in_transit',
    custody_handoff: 'in_transit',
    station_in: 'ready_for_collection',
    delivery: 'out_for_delivery',
    return: 'returned',
  };

  const custodyTypeByAction: Record<ScannerActionKey, Shipment['currentCustodyType']> = {
    pickup: 'courier',
    hub_in: 'hub',
    hub_out: 'courier',
    custody_handoff: 'courier',
    station_in: 'station',
    delivery: 'courier',
    return: 'courier',
  };

  const handleSubmitScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const matched = resolveMatchedShipment(scannedInput);
    if (!matched) {
      setStatusFeedback('No active shipment matched that QR/barcode or tracking number.');
      return;
    }
    if (!matched.paymentVerified || !matched.releasedForFulfilment) {
      setStatusFeedback(
        'Payment-Before-Fulfilment Lock: This shipment is awaiting payment verification and cannot be scanned into custody.'
      );
      return;
    }

    const ok = await confirmAction({
      title: offlineMode ? 'Queue Offline Custody Scan' : 'Record Custody Scan',
      message: `${offlineMode ? 'Queue offline' : 'Confirm'} "${scanType.replace(/_/g, ' ')}" custody scan for ${matched.trackingNumber} at ${locationLabel.trim() || matched.currentLocationLabel}?`,
      confirmLabel: offlineMode ? 'Queue Scan' : 'Confirm Scan',
    });
    if (!ok) return;

    setSubmitting(true);
    setStatusFeedback('');

    const handoverType = handoverByAction[scanType];
    const nextStatus = statusByAction[scanType];
    const newCustodyType = custodyTypeByAction[scanType];
    const scanMethod: ParcelCustodyEvent['scanMethod'] = scannedInput.trim().startsWith('{') ? 'qr' : 'barcode';

    try {
      if (offlineMode) {
        enqueueOfflineScan({
          parcelId: `${matched.trackingNumber}-P01`,
          shipmentId: matched.id,
          trackingNumber: matched.trackingNumber,
          handoverType,
          scanMethod,
          scannedCode: scannedInput.trim(),
          scannerUid: actorUid,
          scannerName: actorName,
          locationLabel: locationLabel.trim() || matched.currentLocationLabel,
        });
        setOfflineQueue(getOfflineScanQueue());
        const msg = `Queued offline ${scanType.replace(/_/g, ' ')} scan for ${matched.trackingNumber}. Custody syncs once online.`;
        setStatusFeedback(msg);
        onScanComplete?.(msg);
        setScannedInput('');
        return;
      }

      await recordShipmentCustodyTransfer({
        shipment: matched,
        handoverType,
        scanMethod,
        nextStatus,
        newCustodyType,
        toUid: actorUid,
        toName: actorName,
        locationLabel: locationLabel.trim() || matched.currentLocationLabel,
        county: matched.destinationCounty,
        storageBinCode: storageBinCode.trim() || undefined,
        actorUid,
        actorName,
        actorRole,
        stationCountDelta: scanType === 'station_in' ? 1 : 0,
      });

      const msg = `Recorded ${scanType.replace(/_/g, ' ')} custody scan for ${matched.trackingNumber}.`;
      setStatusFeedback(msg);
      onScanComplete?.(msg);
      setScannedInput('');
    } catch (err) {
      setStatusFeedback(err instanceof Error ? err.message : 'Unable to save scan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncQueue = async () => {
    const ok = await confirmAction({
      title: 'Sync Offline Custody Scans',
      message: `Upload ${offlineQueue.length} queued offline custody scan(s) to Firestore now?`,
      confirmLabel: 'Sync Scans',
    });
    if (!ok) return;
    setSyncing(true);
    try {
      const res = await syncOfflineScanQueue();
      setOfflineQueue(getOfflineScanQueue());
      const msg = `Synced ${res.synced} offline scan(s)${res.failed > 0 ? ` (${res.failed} failed)` : ''}.`;
      setStatusFeedback(msg);
      onScanComplete?.(msg);
    } finally {
      setSyncing(false);
    }
  };

  const matchedPreview = resolveMatchedShipment(scannedInput);

  return (
    <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[12px] max-w-xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScanLine className="w-4 h-4 text-[#0F172A] dark:text-[#9dfc03]" />
            <h3 className="text-[14.5px] font-bold text-slate-900 dark:text-white">
              QR &amp; Barcode Custody Scanner
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOfflineMode((v) => !v)}
              className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-bold inline-flex items-center gap-1 border ${
                offlineMode
                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                  : 'bg-slate-100 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-800 dark:text-white'
              }`}
            >
              <CloudOff className="w-3.5 h-3.5" />
              <span>{offlineMode ? 'Offline Queue Mode' : 'Online Sync'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close scanner"
              className="p-1.5 rounded-[6px] text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-[13px]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCameraActive((v) => !v)}
              className="px-3.5 py-1.5 bg-[#9dfc03] hover:bg-[#8de600] text-[#0F172A] font-bold text-[12px] rounded-[6px] inline-flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{cameraActive ? 'Stop Camera' : 'Open Camera Scanner'}</span>
            </button>
            <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
              Supports QR labels, Code-128 barcodes, or manual tracking lookup.
            </span>
          </div>

          {cameraActive && (
            <div className="rounded-[8px] overflow-hidden border border-slate-200 dark:border-white/10 bg-black aspect-video relative">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            </div>
          )}
          {cameraError && (
            <p className="text-[12px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-[6px] p-2.5">
              {cameraError}
            </p>
          )}

          <form onSubmit={handleSubmitScan} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  Scan Checkpoint Type
                </label>
                <select
                  value={scanType}
                  onChange={(e) => setScanType(e.target.value as ScannerActionKey)}
                  className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px]"
                >
                  <option value="pickup">First-Mile Seller Pickup</option>
                  <option value="hub_in">Sorting Hub Arrival (In)</option>
                  <option value="hub_out">Sorting Hub Dispatch (Out)</option>
                  <option value="custody_handoff">Multi-Provider Custody Handoff</option>
                  <option value="station_in">Pickup Station Intake</option>
                  <option value="delivery">Last-Mile Out For Delivery</option>
                  <option value="return">Return Intake Scan</option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  Scan Location / Checkpoint
                </label>
                <input
                  type="text"
                  required
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                  className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Tracking Number, Parcel Code, or Scanned QR Payload *
              </label>
              <input
                type="text"
                required
                list="scanner-active-shipments"
                value={scannedInput}
                onChange={(e) => setScannedInput(e.target.value)}
                placeholder="e.g. ADB-KE-XXXXX-YYYY"
                className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white font-mono text-[12.5px]"
              />
              <datalist id="scanner-active-shipments">
                {shipments.slice(0, 40).map((s) => (
                  <option key={s.id} value={s.trackingNumber}>
                    {s.orderNumber} · {s.destinationCounty} ({s.status})
                  </option>
                ))}
              </datalist>
            </div>

            {scanType === 'station_in' && (
              <div>
                <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                  Station Rack / Bin Code (Optional)
                </label>
                <input
                  type="text"
                  value={storageBinCode}
                  onChange={(e) => setStorageBinCode(e.target.value)}
                  placeholder="e.g. RACK-B-04"
                  className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px]"
                />
              </div>
            )}

            {matchedPreview && (
              <div className="p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {matchedPreview.trackingNumber} · {matchedPreview.destinationTown}, {matchedPreview.destinationCounty}
                  </p>
                  <p className="text-slate-600 dark:text-[#B3B3B3]">
                    Status: <strong>{matchedPreview.status.replace(/_/g, ' ')}</strong> · Carrier:{' '}
                    {matchedPreview.assignedCompanyName}
                  </p>
                </div>
                {matchedPreview.paymentVerified && matchedPreview.releasedForFulfilment ? (
                  <ShieldCheck className="w-4 h-4 text-[#0F172A] dark:text-[#9dfc03]" />
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-bold">
                    <Lock className="w-3 h-3" />
                    Awaiting Payment Verification
                  </span>
                )}
              </div>
            )}

            {statusFeedback && (
              <div className="p-2.5 rounded-[6px] bg-slate-100 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#0F172A] dark:text-[#9dfc03] shrink-0" />
                <span>{statusFeedback}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || Boolean(matchedPreview && (!matchedPreview.paymentVerified || !matchedPreview.releasedForFulfilment))}
              className="w-full py-2 bg-[#9dfc03] hover:bg-[#8de600] disabled:opacity-50 text-[#0F172A] font-bold rounded-[6px]"
            >
              {submitting
                ? 'Recording Scan...'
                : offlineMode
                  ? 'Queue Scan Offline'
                  : 'Confirm Custody Scan'}
            </button>
          </form>

          {offlineQueue.length > 0 && (
            <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12.5px] font-bold text-slate-900 dark:text-white">
                  Offline Queued Scans ({offlineQueue.length})
                </p>
                <button
                  type="button"
                  disabled={syncing || offlineMode}
                  onClick={handleSyncQueue}
                  className="px-3 py-1 bg-[#9dfc03] disabled:opacity-40 text-[#0F172A] font-bold rounded-[6px] text-[11.5px] inline-flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'Syncing...' : 'Sync Pending Scans'}</span>
                </button>
              </div>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {offlineQueue.map((item) => (
                  <div
                    key={item.localId}
                    className="p-2 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] flex items-center justify-between gap-2 text-[11.5px]"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-slate-900 dark:text-white truncate">
                        {item.trackingNumber} · {item.handoverType.replace(/_/g, ' ')}
                      </p>
                      <p className="text-slate-500 dark:text-[#B3B3B3] truncate">{item.locationLabel}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Discard Offline Scan',
                          message: `Remove unsynced ${item.handoverType.replace(/_/g, ' ')} scan for ${item.trackingNumber} from the local queue?`,
                          confirmLabel: 'Remove Scan',
                          destructive: true,
                        });
                        if (ok) setOfflineQueue(removeOfflineScanLocally(item.localId));
                      }}
                      className="text-[11px] font-semibold text-red-600 dark:text-red-400 shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
