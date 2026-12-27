import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { User } from 'firebase/auth';
import {
  Activity,
  Archive,
  Bell,
  Building2,
  CheckCircle2,
  Compass,
  Lock,
  Receipt,
  Route,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  evaluateShipmentSlaAndExceptions,
  scoreAndSelectLogisticsCompany,
  SHIPMENT_STATUS_LABELS,
} from '../../lib/logisticsEngine';
import {
  assignShipmentToCourierOrCompany,
  reviewPartnerApplication,
  settleLogisticsTransaction,
} from '../../services/logisticsService';
import {
  backupLegacyDeliveryCollections,
  triggerJsonBackupDownload,
} from '../../services/logisticsBackupService';
import type {
  Courier,
  CourierDocument,
  DeliveryException,
  DeliveryMethodConfig,
  DeliveryRate,
  DeliveryZone,
  GpsTrackingRecord,
  LogisticsArchive,
  LogisticsBranch,
  LogisticsCompany,
  LogisticsTransaction,
  PickupStation,
  Shipment,
  ShipmentLifecycleStatus,
  TrackingEvent,
} from '../../types/logistics';
import type { AdminNotification } from '../../types/marketplace';
import { formatKES, formatTimestamp } from '../../utils/format';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { ExceptionCenterPanel } from '../logistics/ExceptionCenterPanel';
import { AdminPricingZonesPanel } from './AdminPricingZonesPanel';
import { LogisticsNetworkMap } from './LogisticsNetworkMap';
import type { AdminAuditFn } from './UsersManagementTab';

interface CentralLogisticsControlPanelProps {
  adminUser: User;
  canApprove: boolean;
  canManage: boolean;
  companies: LogisticsCompany[];
  branches: LogisticsBranch[];
  pickupStations: PickupStation[];
  couriers: Courier[];
  courierDocuments: CourierDocument[];
  deliveryZones: DeliveryZone[];
  deliveryMethods: DeliveryMethodConfig[];
  deliveryRates: DeliveryRate[];
  shipments: Shipment[];
  gpsRecords: GpsTrackingRecord[];
  exceptions: DeliveryException[];
  transactions: LogisticsTransaction[];
  archives: LogisticsArchive[];
  trackingEvents?: TrackingEvent[];
  adminNotifications?: AdminNotification[];
  onMarkNotificationRead?: (id: string) => void;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type EngineSection =
  | 'map'
  | 'feed'
  | 'alerts'
  | 'applications'
  | 'pricing'
  | 'dispatch'
  | 'exceptions'
  | 'settlements'
  | 'backups';

type DispatchBucket =
  | 'all'
  | 'active'
  | 'awaiting_prep'
  | 'ready_dispatch'
  | 'unassigned'
  | 'in_transit'
  | 'station_arrival'
  | 'awaiting_collection'
  | 'completed'
  | 'failed_delayed';

export function CentralLogisticsControlPanel({
  adminUser,
  canApprove,
  canManage,
  companies,
  branches,
  pickupStations,
  couriers,
  courierDocuments,
  deliveryZones,
  deliveryMethods,
  deliveryRates,
  shipments,
  gpsRecords,
  exceptions,
  transactions,
  archives,
  trackingEvents = [],
  adminNotifications = [],
  onMarkNotificationRead,
  logAudit,
  showToast,
}: CentralLogisticsControlPanelProps) {
  const { confirmAction } = useConfirmAction();
  const [section, setSection] = useState<EngineSection>('map');
  const [dispatchBucket, setDispatchBucket] = useState<DispatchBucket>('all');
  const [dispatchSearch, setDispatchSearch] = useState('');
  const [feedSearch, setFeedSearch] = useState('');
  const [feedRoleFilter, setFeedRoleFilter] = useState('all');
  const [feedEventFilter, setFeedEventFilter] = useState('all');
  const [selectedEvent, setSelectedEvent] = useState<TrackingEvent | null>(null);
  const [overrideCompanyByShipment, setOverrideCompanyByShipment] = useState<Record<string, string>>({});
  const [overrideDriverByShipment, setOverrideDriverByShipment] = useState<Record<string, string>>({});
  const [overrideStationByShipment, setOverrideStationByShipment] = useState<Record<string, string>>({});
  const [overrideStatusByShipment, setOverrideStatusByShipment] = useState<Record<string, ShipmentLifecycleStatus>>({});
  const [overrideReasonByShipment, setOverrideReasonByShipment] = useState<Record<string, string>>({});
  const [reviewNotesByEntity, setReviewNotesByEntity] = useState<Record<string, string>>({});
  const [settlementRefDraft, setSettlementRefDraft] = useState('');
  const [backingUp, setBackingUp] = useState(false);

  const approvedCompanies = useMemo(
    () => companies.filter((o) => o.status === 'approved'),
    [companies]
  );
  const approvedCouriers = useMemo(
    () => couriers.filter((d) => d.status === 'approved'),
    [couriers]
  );

  const partnerApps = useMemo(() => {
    const items: Array<{
      collection: 'logistics_companies' | 'couriers' | 'pickup_stations';
      id: string;
      name: string;
      typeLabel: string;
      county: string;
      town: string;
      status: string;
      ownerUid: string;
      detail: string;
    }> = [
      ...companies
        .filter((c) => c.companyType !== 'adbay_internal')
        .map((c) => ({
          collection: 'logistics_companies' as const,
          id: c.id,
          name: c.companyName,
          typeLabel: c.companyType.replace(/_/g, ' '),
          county: c.county,
          town: c.town,
          status: c.status,
          ownerUid: c.ownerUid,
          detail: `Reg ${c.registrationNumber} · Cap ${c.capacityParcelsPerDay}/day · ${c.settlementMethod.toUpperCase()}`,
        })),
      ...couriers.map((c) => ({
        collection: 'couriers' as const,
        id: c.id,
        name: c.fullName,
        typeLabel: c.courierType === 'independent' ? 'Independent Courier' : 'Company Driver',
        county: c.homeCounty,
        town: c.homeTown,
        status: c.status,
        ownerUid: c.userId,
        detail: `${c.vehicleType.toUpperCase()}${c.vehiclePlate ? ` · ${c.vehiclePlate}` : ''}`,
      })),
      ...pickupStations.map((st) => ({
        collection: 'pickup_stations' as const,
        id: st.id,
        name: st.name,
        typeLabel: 'Pickup Station',
        county: st.county,
        town: st.town,
        status: st.status,
        ownerUid: st.ownerUid,
        detail: `Code ${st.stationCode} · Cap ${st.capacityParcels} · KES 0 collection (prepaid)`,
      })),
    ];
    return items.sort((a, b) => (a.status === 'pending' ? -1 : b.status === 'pending' ? 1 : 0));
  }, [companies, couriers, pickupStations]);

  const pendingCount = useMemo(
    () => partnerApps.filter((a) => a.status === 'pending' || a.status === 'under_review').length,
    [partnerApps]
  );
  const slaBreachesCount = useMemo(
    () => shipments.reduce((acc, s) => acc + evaluateShipmentSlaAndExceptions(s).length, 0),
    [shipments]
  );
  const slaBreachList = useMemo(
    () =>
      shipments.flatMap((sh) =>
        evaluateShipmentSlaAndExceptions(sh).map((b) => ({
          shipmentId: sh.id,
          trackingNumber: sh.trackingNumber,
          county: sh.destinationCounty,
          ...b,
        }))
      ),
    [shipments]
  );
  const deliveryAlerts = useMemo(
    () =>
      adminNotifications.filter((n) =>
        !n.read &&
        /deliver|ship|dispatch|courier|station|parcel|otp|sla|exception|logistics/i.test(
          `${n.entityType || ''} ${n.title || ''} ${n.body || ''}`
        )
      ),
    [adminNotifications]
  );
  const openHighExceptions = useMemo(
    () =>
      exceptions.filter(
        (e) =>
          (e.status === 'open' || e.status === 'investigating') &&
          (e.severity === 'critical' || e.severity === 'high')
      ),
    [exceptions]
  );
  const totalAlertsCount = slaBreachList.length + openHighExceptions.length + deliveryAlerts.length;

  const shipmentCounts = useMemo(() => {
    const active = shipments.filter((s) => !['delivered', 'collected', 'cancelled', 'returned'].includes(s.status)).length;
    const awaitingPrep = shipments.filter((s) => s.status === 'pending_seller_prep' || s.status === 'awaiting_payment').length;
    const readyDispatch = shipments.filter((s) => s.status === 'ready_for_dispatch').length;
    const unassigned = shipments.filter(
      (s) => s.paymentVerified && s.releasedForFulfilment && !s.assignedCourierUid && ['pending_seller_prep', 'ready_for_dispatch'].includes(s.status)
    ).length;
    const inTransit = shipments.filter((s) =>
      ['picked_up', 'at_origin_hub', 'in_transit', 'intercounty_transfer', 'at_destination_hub', 'out_for_delivery'].includes(s.status)
    ).length;
    const stationArrival = shipments.filter((s) => s.status === 'at_pickup_station').length;
    const awaitingCollection = shipments.filter((s) => s.status === 'ready_for_collection').length;
    const completed = shipments.filter((s) => s.status === 'delivered' || s.status === 'collected').length;
    const failedDelayed = shipments.filter((s) =>
      ['failed_delivery', 'expired', 'damaged', 'lost', 'exception'].includes(s.status)
    ).length;
    return {
      active,
      awaitingPrep,
      readyDispatch,
      unassigned,
      inTransit,
      stationArrival,
      awaitingCollection,
      completed,
      failedDelayed,
    };
  }, [shipments]);

  const filteredShipments = useMemo(() => {
    const q = dispatchSearch.trim().toLowerCase();
    return shipments.filter((sh) => {
      if (dispatchBucket === 'active' && ['delivered', 'collected', 'cancelled', 'returned'].includes(sh.status)) return false;
      if (dispatchBucket === 'awaiting_prep' && !['pending_seller_prep', 'awaiting_payment'].includes(sh.status)) return false;
      if (dispatchBucket === 'ready_dispatch' && sh.status !== 'ready_for_dispatch') return false;
      if (
        dispatchBucket === 'unassigned' &&
        !(sh.paymentVerified && sh.releasedForFulfilment && !sh.assignedCourierUid && ['pending_seller_prep', 'ready_for_dispatch'].includes(sh.status))
      ) return false;
      if (
        dispatchBucket === 'in_transit' &&
        !['picked_up', 'at_origin_hub', 'in_transit', 'intercounty_transfer', 'at_destination_hub', 'out_for_delivery'].includes(sh.status)
      ) return false;
      if (dispatchBucket === 'station_arrival' && sh.status !== 'at_pickup_station') return false;
      if (dispatchBucket === 'awaiting_collection' && sh.status !== 'ready_for_collection') return false;
      if (dispatchBucket === 'completed' && !['delivered', 'collected'].includes(sh.status)) return false;
      if (dispatchBucket === 'failed_delayed' && !['failed_delivery', 'expired', 'damaged', 'lost', 'exception'].includes(sh.status)) return false;

      if (q) {
        const hay = `${sh.trackingNumber} ${sh.orderNumber} ${sh.originCounty} ${sh.destinationCounty} ${sh.destinationTown} ${sh.assignedCompanyName} ${sh.assignedCourierName || ''} ${sh.pickupStationName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [shipments, dispatchBucket, dispatchSearch]);

  const filteredEvents = useMemo(() => {
    const q = feedSearch.trim().toLowerCase();
    return trackingEvents.filter((ev) => {
      if (feedRoleFilter !== 'all' && ev.actorRole !== feedRoleFilter) return false;
      if (feedEventFilter !== 'all' && ev.eventType !== feedEventFilter) return false;
      if (q) {
        const hay = `${ev.trackingNumber} ${ev.shipmentId} ${ev.eventType} ${ev.description} ${ev.actorName || ''} ${ev.locationLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [trackingEvents, feedSearch, feedRoleFilter, feedEventFilter]);

  const approvedStations = useMemo(
    () => pickupStations.filter((st) => st.active !== false && st.status === 'approved'),
    [pickupStations]
  );

  const eligibleTxIds = useMemo(
    () => transactions.filter((t) => t.status === 'eligible').map((t) => t.id),
    [transactions]
  );
  const heldTxIds = useMemo(
    () => transactions.filter((t) => t.status === 'held').map((t) => t.id),
    [transactions]
  );

  const handleReviewPartner = async (
    item: (typeof partnerApps)[number],
    decision: 'approved' | 'rejected' | 'suspended'
  ) => {
    if (!canApprove && !canManage) return;
    const ok = await confirmAction({
      title: `${decision === 'approved' ? 'Approve' : decision === 'rejected' ? 'Reject' : 'Suspend'} Partner?`,
      message: `Update ${item.name} (${item.typeLabel}) status to "${decision}"?`,
      confirmLabel: decision === 'approved' ? 'Approve Partner' : decision === 'rejected' ? 'Reject Partner' : 'Suspend Partner',
      destructive: decision !== 'approved',
    });
    if (!ok) return;
    try {
      await reviewPartnerApplication({
        targetCollection: item.collection,
        entityId: item.id,
        recipientUid: item.ownerUid,
        entityName: item.name,
        decision,
        adminUid: adminUser.uid,
        reviewNote: reviewNotesByEntity[item.id] || `Marked ${decision} by admin`,
      });
      await logAudit(`partner_${decision}`, item.collection, item.id, `${item.name} -> ${decision}`);
      showToast(`${item.name} marked ${decision}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to review application', 'error');
    }
  };

  const handleDispatchOverride = async (sh: Shipment) => {
    if (!canManage) return;
    if (!sh.paymentVerified || !sh.releasedForFulfilment) {
      showToast('Payment pending: Verify order payment before dispatch.', 'error');
      return;
    }
    const chosenCompanyId = overrideCompanyByShipment[sh.id] || sh.assignedCompanyId;
    const alloc = scoreAndSelectLogisticsCompany({
      companies,
      rates: deliveryRates,
      zones: deliveryZones,
      stations: pickupStations,
      originCounty: sh.originCounty,
      destinationCounty: sh.destinationCounty,
      destinationTown: sh.destinationTown,
      deliveryMethodCode: sh.deliveryMethodCode,
      speedTier: sh.speedTier,
      orchestrationMode: 'auto_admin_override',
      overrideCompanyId: chosenCompanyId,
      adminOverride: true,
    });
    const driverId = overrideDriverByShipment[sh.id];
    const driver = approvedCouriers.find((d) => d.userId === driverId || d.id === driverId) || approvedCouriers[0];

    const ok = await confirmAction({
      title: 'Override Shipment Dispatch?',
      message: `Reassign ${sh.trackingNumber} to ${alloc.selectedCompany.companyName}${driver ? ` (${driver.fullName})` : ' (open job board)'}?`,
      confirmLabel: 'Override Dispatch',
    });
    if (!ok) return;

    try {
      await assignShipmentToCourierOrCompany({
        shipment: sh,
        companyId: alloc.selectedCompany.id,
        companyName: alloc.selectedCompany.companyName,
        courierUid: driver?.userId || null,
        courierName: driver?.fullName,
        vehicleType: driver?.vehicleType,
        vehiclePlate: driver?.vehiclePlate,
        allocationMode: 'auto_admin_override',
        assignedByUid: adminUser.uid,
        assignedByName: adminUser.displayName || adminUser.email || 'Admin Dispatch',
      });
      await logAudit(
        'admin_dispatch_override',
        'shipments',
        sh.id,
        `Assigned ${driver?.fullName || 'Open Job'} via ${alloc.selectedCompany.companyName}`
      );
      showToast(
        `Assigned ${sh.trackingNumber} via ${alloc.selectedCompany.companyName}${driver ? ` (${driver.fullName})` : ''}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Dispatch override failed', 'error');
    }
  };

  const handleReassignStation = async (sh: Shipment) => {
    if (!canManage) return;
    const nextStationId = overrideStationByShipment[sh.id];
    const station = approvedStations.find((st) => st.id === nextStationId);
    if (!station) {
      showToast('Select an approved destination pickup station.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Reassign Pickup Station?',
      message: `Move ${sh.trackingNumber} destination station to ${station.name} (${station.town}, ${station.county})?`,
      confirmLabel: 'Reassign Station',
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'shipments', sh.id), {
        pickupStationId: station.id,
        pickupStationName: station.name,
        destinationCounty: station.county,
        destinationTown: station.town,
        destinationAddress: `${station.name} (${station.stationCode}) — ${station.address}`,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'tracking_events'), {
        shipmentId: sh.id,
        trackingNumber: sh.trackingNumber,
        customerId: sh.customerId,
        sellerId: sh.sellerId,
        companyId: sh.assignedCompanyId,
        eventType: 'admin_station_reassign',
        description: `Admin moved destination pickup station to ${station.name} (${station.town}, ${station.county}).`,
        locationLabel: `${station.town}, ${station.county}`,
        county: station.county,
        actorUid: adminUser.uid,
        actorName: adminUser.displayName || adminUser.email || 'Admin',
        actorRole: 'admin',
        createdAt: serverTimestamp(),
      });
      await logAudit('admin_station_reassign', 'shipments', sh.id, `Moved to ${station.name} (${station.stationCode})`);
      showToast(`Reassigned ${sh.trackingNumber} to ${station.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Station reassignment failed', 'error');
    }
  };

  const handleControlledStatusOverride = async (sh: Shipment) => {
    if (!canManage) return;
    const nextStatus = overrideStatusByShipment[sh.id] || sh.status;
    const reason = (overrideReasonByShipment[sh.id] || '').trim();
    if (nextStatus === sh.status) {
      showToast('Choose a different target status to override.', 'info');
      return;
    }
    if (reason.length < 5) {
      showToast('Enter an audit reason (at least 5 characters) for manual status override.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Apply Controlled Status Override?',
      message: `Override ${sh.trackingNumber} from "${SHIPMENT_STATUS_LABELS[sh.status] || sh.status}" to "${SHIPMENT_STATUS_LABELS[nextStatus] || nextStatus}"? Reason: ${reason}`,
      confirmLabel: 'Confirm Override',
      destructive: nextStatus === 'cancelled' || nextStatus === 'lost' || nextStatus === 'damaged',
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'shipments', sh.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'tracking_events'), {
        shipmentId: sh.id,
        trackingNumber: sh.trackingNumber,
        customerId: sh.customerId,
        sellerId: sh.sellerId,
        companyId: sh.assignedCompanyId,
        eventType: 'admin_status_override',
        description: `Status override: ${SHIPMENT_STATUS_LABELS[sh.status] || sh.status} → ${SHIPMENT_STATUS_LABELS[nextStatus] || nextStatus}. Reason: ${reason}`,
        locationLabel: `${sh.destinationTown}, ${sh.destinationCounty}`,
        county: sh.destinationCounty,
        actorUid: adminUser.uid,
        actorName: adminUser.displayName || adminUser.email || 'Admin',
        actorRole: 'admin',
        createdAt: serverTimestamp(),
      });
      await logAudit('admin_status_override', 'shipments', sh.id, `${sh.status} -> ${nextStatus}: ${reason}`);
      setOverrideReasonByShipment((p) => ({ ...p, [sh.id]: '' }));
      showToast(`${sh.trackingNumber} overridden to ${SHIPMENT_STATUS_LABELS[nextStatus] || nextStatus}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status override failed', 'error');
    }
  };

  const handleBackupLegacy = async () => {
    const ok = await confirmAction({
      title: 'Create Logistics Archive Snapshot?',
      message: 'This creates a persistent recovery snapshot and downloads a JSON archive.',
      confirmLabel: 'Create & Download',
    });
    if (!ok) return;
    setBackingUp(true);
    try {
      const res = await backupLegacyDeliveryCollections({
        actorUid: adminUser.uid,
        actorEmail: adminUser.email || 'admin@bonlee.co.ke',
        backupLabel: `Admin Logistics Snapshot ${new Date().toISOString().slice(0, 10)}`,
      });
      triggerJsonBackupDownload(`adbay-logistics-archive-${res.createdAtIso.slice(0, 10)}.json`, res.jsonPayload);
      await logAudit('logistics_archive_snapshot', 'logistics_archives', res.backupId, JSON.stringify(res.countsByCollection));
      showToast('Logistics snapshot archived & downloaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup failed', 'error');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Central Logistics Control — Dispatch, Track &amp; Settle Deliveries</span>
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
              Manage logistics companies, couriers, pickup stations, 47-county delivery rates, and live tracking updates.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11.5px]">
            {(
              [
                { id: 'map', label: 'Network Map', icon: Compass },
                { id: 'feed', label: `Activity Feed (${trackingEvents.length})`, icon: Activity },
                { id: 'alerts', label: `Alert Centre (${totalAlertsCount})`, icon: Bell },
                { id: 'applications', label: `Partners & KYC (${pendingCount})`, icon: Building2 },
                { id: 'pricing', label: `Pricing & Zones (${deliveryRates.length})`, icon: Receipt },
                { id: 'dispatch', label: `Shipments (${shipments.length})`, icon: Route },
                { id: 'exceptions', label: `Exceptions (${exceptions.length})`, icon: ShieldAlert },
                { id: 'settlements', label: `Transactions (${transactions.length})`, icon: Wallet },
                { id: 'backups', label: `Archives (${archives.length})`, icon: Archive },
              ] as const
            ).map((tabItem) => {
              const Icon = tabItem.icon;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setSection(tabItem.id)}
                  className={`px-3 py-1.5 rounded-[6px] font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                    section === tabItem.id
                      ? 'bg-[#9dfc03] border-[#9dfc03] text-[#0F172A]'
                      : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#D4D4D4]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tabItem.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Clickable Global Delivery Overview KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-[12px] items-stretch">
          {(
            [
              { label: 'Active Shipments', value: shipmentCounts.active, bucket: 'active' as DispatchBucket, tone: 'text-slate-900 dark:text-white' },
              { label: 'Awaiting Prep', value: shipmentCounts.awaitingPrep, bucket: 'awaiting_prep' as DispatchBucket, tone: 'text-amber-600 dark:text-amber-400' },
              { label: 'Ready for Dispatch', value: shipmentCounts.readyDispatch, bucket: 'ready_dispatch' as DispatchBucket, tone: 'text-sky-600 dark:text-sky-400' },
              { label: 'Unassigned', value: shipmentCounts.unassigned, bucket: 'unassigned' as DispatchBucket, tone: 'text-orange-600 dark:text-orange-400' },
              { label: 'In Transit', value: shipmentCounts.inTransit, bucket: 'in_transit' as DispatchBucket, tone: 'text-indigo-600 dark:text-indigo-400' },
              { label: 'Station Arrivals', value: shipmentCounts.stationArrival, bucket: 'station_arrival' as DispatchBucket, tone: 'text-purple-600 dark:text-purple-400' },
              { label: 'Awaiting Collection', value: shipmentCounts.awaitingCollection, bucket: 'awaiting_collection' as DispatchBucket, tone: 'text-teal-600 dark:text-teal-400' },
              { label: 'Completed', value: shipmentCounts.completed, bucket: 'completed' as DispatchBucket, tone: 'text-[#15803D] dark:text-[#1DB954]' },
              { label: 'Failed / Delayed', value: shipmentCounts.failedDelayed, bucket: 'failed_delayed' as DispatchBucket, tone: 'text-red-600 dark:text-red-400' },
              { label: 'Open Alerts / SLA', value: totalAlertsCount, bucket: 'all' as DispatchBucket, jumpTo: 'alerts' as EngineSection, tone: 'text-red-600 dark:text-red-400' },
            ]
          ).map((kpi) => (
            <button
              key={kpi.label}
              type="button"
              onClick={() => {
                if ('jumpTo' in kpi && kpi.jumpTo) {
                  setSection(kpi.jumpTo);
                } else {
                  setDispatchBucket(kpi.bucket);
                  setSection('dispatch');
                }
              }}
              className="text-left h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 hover:border-[#1DB954] transition-colors cursor-pointer"
            >
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#B3B3B3]">{kpi.label}</span>
              <span className={`text-[19px] font-extrabold tabular-nums mt-1 ${kpi.tone}`}>
                {kpi.value}
              </span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-[10px] text-[12px] items-stretch">
          <div className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <span className="text-slate-500 dark:text-[#B3B3B3]">Approved Carrier Networks</span>
            <span className="text-[19px] font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
              {approvedCompanies.length} / {companies.length}
            </span>
            <span className="text-[10.5px] text-slate-500 dark:text-[#8E8E8E] mt-0.5">
              Registered fleets (riders tracked separately)
            </span>
          </div>
          <div className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <span className="text-slate-500 dark:text-[#B3B3B3]">Pending Logistics Partner KYC</span>
            <span className="text-[19px] font-extrabold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
              {pendingCount}
            </span>
            <span className="text-[10.5px] text-slate-500 dark:text-[#8E8E8E] mt-0.5">
              Carriers &amp; riders awaiting review
            </span>
          </div>
          <div className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <span className="text-slate-500 dark:text-[#B3B3B3]">SLA Alerts / Exceptions</span>
            <span className="text-[19px] font-extrabold text-red-600 dark:text-red-400 tabular-nums mt-1">
              {slaBreachesCount} SLA · {exceptions.filter((e) => e.status === 'open').length} Open
            </span>
          </div>
          <div className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <span className="text-slate-500 dark:text-[#B3B3B3]">Logistics Ledger Pool</span>
            <span className="text-[19px] font-extrabold text-[#15803D] dark:text-[#1DB954] tabular-nums mt-1">
              {formatKES(transactions.reduce((s, x) => s + (x.netKES || 0), 0))}
            </span>
            <span className="text-[10.5px] text-slate-500 dark:text-[#8E8E8E] mt-0.5">
              Pending partner settlements
            </span>
          </div>
        </div>
      </div>

      {section === 'map' && (
        <LogisticsNetworkMap
          branches={branches}
          pickupStations={pickupStations}
          couriers={couriers}
          shipments={shipments}
          gpsRecords={gpsRecords}
        />
      )}

      {section === 'feed' && (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                <span>Live Delivery Activity Feed ({filteredEvents.length})</span>
              </h3>
              <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                Real-time chronological stream of tracking scans, dispatches, station handovers, and admin overrides.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={feedSearch}
                  onChange={(e) => setFeedSearch(e.target.value)}
                  placeholder="Order / tracking #..."
                  className="h-8 pl-8 pr-2.5 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]"
                />
              </div>
              <select
                value={feedRoleFilter}
                onChange={(e) => setFeedRoleFilter(e.target.value)}
                className="h-8 px-2 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]"
              >
                <option value="all">All Roles</option>
                <option value="admin">Admin</option>
                <option value="seller">Seller</option>
                <option value="courier">Courier</option>
                <option value="station">Pickup Station</option>
                <option value="logistics">Logistics</option>
                <option value="customer">Customer</option>
                <option value="system">System</option>
              </select>
              <select
                value={feedEventFilter}
                onChange={(e) => setFeedEventFilter(e.target.value)}
                className="h-8 px-2 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424]"
              >
                <option value="all">All Events</option>
                {Array.from(new Set(trackingEvents.map((e) => e.eventType))).map((et) => (
                  <option key={et} value={et}>
                    {et.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
              No delivery tracking events match your current filters.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/10">
              {filteredEvents.slice(0, 60).map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedEvent(selectedEvent?.id === ev.id ? null : ev)}
                  className="w-full text-left py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-[#242424] rounded-[6px] transition-colors flex flex-wrap items-start justify-between gap-2 text-[12px]"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">{ev.trackingNumber}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#2E2E2E] text-[10px] font-bold uppercase text-slate-700 dark:text-[#D4D4D4]">
                        {ev.actorRole || 'system'}
                      </span>
                      <span className="font-semibold text-[#15803D] dark:text-[#1DB954]">
                        {ev.eventType.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-[#B3B3B3]">{ev.description}</p>
                    {selectedEvent?.id === ev.id && (
                      <div className="mt-2 p-2.5 rounded-[6px] bg-slate-100 dark:bg-[#1E1E1E] border border-slate-200 dark:border-white/10 text-[11.5px] space-y-1">
                        <p><strong>Event Type:</strong> {ev.eventType}</p>
                        <p><strong>Actor:</strong> {ev.actorName || ev.actorUid || 'System'}</p>
                        <p><strong>Location:</strong> {ev.locationLabel || 'Not reported'}</p>
                        <p>
                          <strong>Shipment:</strong>{' '}
                          <Link
                            to={`/shipments/${ev.shipmentId}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-[#15803D] dark:text-[#9DFC03] font-semibold hover:underline"
                          >
                            Open Shipment Dossier →
                          </Link>
                        </p>
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-[#8E8E8E] shrink-0">
                    {formatTimestamp(ev.createdAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'alerts' && (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-red-600 dark:text-red-400" />
              <span>Delivery Alert Centre ({totalAlertsCount})</span>
            </h3>
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
              Active SLA breaches, high/critical exceptions, and unread delivery notifications requiring admin attention.
            </p>
          </div>

          {totalAlertsCount === 0 ? (
            <div className="p-4 rounded-[6px] bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-[12.5px] text-emerald-800 dark:text-emerald-300 font-medium">
              All clear — no active SLA breaches, critical exceptions, or unread delivery alerts.
            </div>
          ) : (
            <div className="space-y-3">
              {slaBreachList.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-[12.5px] font-bold uppercase tracking-wide text-red-600 dark:text-red-400">
                    SLA Breaches ({slaBreachList.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {slaBreachList.map((b, idx) => (
                      <div key={`${b.shipmentId}-${idx}`} className="p-3 rounded-[6px] bg-red-50/70 dark:bg-red-500/10 border border-red-200 dark:border-red-500/25 text-[12px] flex justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">{b.title}</p>
                          <p className="text-slate-600 dark:text-[#B3B3B3]">{b.description}</p>
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold uppercase">
                            {b.severity}
                          </span>
                        </div>
                        <Link to={`/shipments/${b.shipmentId}`} className="text-[11.5px] font-bold text-[#15803D] dark:text-[#9DFC03] hover:underline shrink-0">
                          Inspect
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {openHighExceptions.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-[12.5px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
                    High / Critical Open Exceptions ({openHighExceptions.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {openHighExceptions.map((ex) => (
                      <div key={ex.id} className="p-3 rounded-[6px] bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-[12px] flex justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">{ex.trackingNumber} · {ex.exceptionType.replace(/_/g, ' ')}</p>
                          <p className="text-slate-600 dark:text-[#B3B3B3]">{ex.title || ex.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSection('exceptions')}
                          className="text-[11.5px] font-bold text-[#15803D] dark:text-[#9DFC03] hover:underline shrink-0"
                        >
                          Resolve
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {deliveryAlerts.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-[12.5px] font-bold uppercase tracking-wide text-slate-700 dark:text-[#D4D4D4]">
                    Unread Delivery Notifications ({deliveryAlerts.length})
                  </h4>
                  <div className="space-y-1.5">
                    {deliveryAlerts.map((n) => (
                      <div key={n.id} className="p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px] flex items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
                          <p className="text-slate-600 dark:text-[#B3B3B3]">{n.body}</p>
                        </div>
                        {onMarkNotificationRead && (
                          <button
                            type="button"
                            onClick={() => onMarkNotificationRead(n.id)}
                            className="px-2.5 py-1 rounded bg-white dark:bg-[#181818] border border-slate-300 dark:border-white/15 text-[11px] font-semibold shrink-0"
                          >
                            Acknowledge
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {section === 'pricing' && (
        <AdminPricingZonesPanel
          deliveryZones={deliveryZones}
          deliveryMethods={deliveryMethods}
          deliveryRates={deliveryRates}
          companies={companies}
          canManage={canManage}
          onNotify={showToast}
        />
      )}

      {section === 'applications' && (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>4-Tier Partner Verification &amp; KYC ({partnerApps.length})</span>
          </h3>
          {partnerApps.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">No partner accounts registered yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
              {partnerApps.map((app) => {
                const docs = courierDocuments.filter(
                  (d) =>
                    d.companyId === app.id ||
                    d.courierId === app.id ||
                    d.stationId === app.id
                );
                return (
                  <div
                    key={`${app.collection}_${app.id}`}
                    className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px] space-y-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white text-[13.5px]">{app.name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                            {app.typeLabel.toUpperCase()} · {app.county} ({app.town})
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[10.5px] font-bold uppercase shrink-0">
                          {app.status}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-[#B3B3B3]">{app.detail}</p>
                      {docs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {docs.map((d) => (
                            <a
                              key={d.id}
                              href={d.fileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[10.5px] font-semibold text-[#15803D] dark:text-[#9dfc03] hover:underline"
                            >
                              Doc: {d.label}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    {(canApprove || canManage) && (
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10 mt-auto">
                        <input
                          type="text"
                          value={reviewNotesByEntity[app.id] || ''}
                          onChange={(e) => setReviewNotesByEntity((p) => ({ ...p, [app.id]: e.target.value }))}
                          placeholder="KYC review note or suspension reason..."
                          className="w-full h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleReviewPartner(app, 'approved')}
                            className="px-2.5 py-1 bg-[#1DB954] text-black font-bold rounded-[6px] text-[11.5px] inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewPartner(app, 'rejected')}
                            className="px-2.5 py-1 border border-red-300 text-red-700 dark:text-red-400 font-semibold rounded-[6px] text-[11.5px] inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewPartner(app, 'suspended')}
                            className="px-2.5 py-1 border border-slate-300 dark:border-white/15 font-semibold rounded-[6px] text-[11.5px]"
                          >
                            Suspend
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {section === 'dispatch' && (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Central Dispatch Monitor &amp; Admin Override ({filteredShipments.length} / {shipments.length})</span>
            </h3>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={dispatchSearch}
                onChange={(e) => setDispatchSearch(e.target.value)}
                placeholder="Search tracking, order, county..."
                className="h-8 pl-8 pr-2.5 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-[12px]"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {(
              [
                ['all', 'All'],
                ['active', 'Active'],
                ['awaiting_prep', 'Awaiting Prep'],
                ['ready_dispatch', 'Ready Dispatch'],
                ['unassigned', 'Unassigned'],
                ['in_transit', 'In Transit'],
                ['station_arrival', 'At Station'],
                ['awaiting_collection', 'Ready Collection'],
                ['completed', 'Completed'],
                ['failed_delayed', 'Failed / Delayed'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDispatchBucket(key)}
                className={`px-2.5 py-1 rounded-[5px] font-semibold border cursor-pointer ${
                  dispatchBucket === key
                    ? 'bg-[#171717] text-[#9DFC03] border-[#171717] dark:bg-[#9DFC03] dark:text-[#171717]'
                    : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#B3B3B3]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {filteredShipments.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
              No shipments match the selected filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
              {filteredShipments.map((sh) => {
                const locked = !sh.paymentVerified || !sh.releasedForFulfilment;
                return (
                  <div
                    key={sh.id}
                    className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px] space-y-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/shipments/${sh.id}`}
                          className="font-mono font-bold text-slate-900 dark:text-white hover:underline"
                        >
                          {sh.trackingNumber}
                        </Link>
                        <div className="flex items-center gap-1.5">
                          {locked && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                              <Lock className="w-2.5 h-2.5" /> Payment Lock
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[10.5px] font-bold uppercase text-[#15803D] dark:text-[#1DB954]">
                            {SHIPMENT_STATUS_LABELS[sh.status] || sh.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                      </div>
                      <p className="text-slate-600 dark:text-[#B3B3B3]">
                        {sh.originCounty} → {sh.destinationTown}, {sh.destinationCounty} · Carrier: {sh.assignedCompanyName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#8E8E8E]">
                        Score: {sh.allocationScore || 80}/100 ({sh.orchestrationMode}) · Courier:{' '}
                        {sh.assignedCourierName || 'Pending'} · Charge: {formatKES(sh.shippingChargeKES)}
                        {sh.pickupStationName ? ` · Station: ${sh.pickupStationName}` : ''}
                      </p>
                    </div>

                    {canManage && !locked && (
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10 mt-auto">
                        {!['delivered', 'collected', 'returned'].includes(sh.status) && (
                          <div className="flex flex-wrap gap-1.5">
                            <select
                              value={overrideCompanyByShipment[sh.id] || sh.assignedCompanyId}
                              onChange={(e) =>
                                setOverrideCompanyByShipment((p) => ({ ...p, [sh.id]: e.target.value }))
                              }
                              className="flex-1 min-w-[125px] h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                            >
                              {approvedCompanies.map((org) => (
                                <option key={org.id} value={org.id}>
                                  {org.companyName}
                                </option>
                              ))}
                            </select>
                            <select
                              value={overrideDriverByShipment[sh.id] || approvedCouriers[0]?.userId || ''}
                              onChange={(e) =>
                                setOverrideDriverByShipment((p) => ({ ...p, [sh.id]: e.target.value }))
                              }
                              className="flex-1 min-w-[125px] h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                            >
                              {approvedCouriers.length === 0 ? (
                                <option value="">Broadcast to job board</option>
                              ) : (
                                approvedCouriers.map((d) => (
                                  <option key={d.id} value={d.userId}>
                                    {d.fullName} ({d.homeCounty})
                                  </option>
                                ))
                              )}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleDispatchOverride(sh)}
                              className="px-3 h-8 bg-[#9dfc03] text-[#0F172A] font-bold rounded-[6px] text-[11.5px]"
                            >
                              Override Dispatch
                            </button>
                          </div>
                        )}

                        {sh.deliveryMethodCode === 'pickup_station' && approvedStations.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            <select
                              value={overrideStationByShipment[sh.id] || sh.pickupStationId || ''}
                              onChange={(e) =>
                                setOverrideStationByShipment((p) => ({ ...p, [sh.id]: e.target.value }))
                              }
                              className="flex-1 min-w-[150px] h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                            >
                              <option value="">Select pickup station...</option>
                              {approvedStations.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.county} — {st.town}: {st.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleReassignStation(sh)}
                              className="px-2.5 h-8 border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181818] font-semibold rounded-[6px] text-[11px]"
                            >
                              Reassign Station
                            </button>
                          </div>
                        )}

                        <details className="text-[11px]">
                          <summary className="cursor-pointer font-semibold text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white">
                            Controlled Status Override (Audited)
                          </summary>
                          <div className="mt-1.5 space-y-1.5">
                            <select
                              value={overrideStatusByShipment[sh.id] || sh.status}
                              onChange={(e) =>
                                setOverrideStatusByShipment((p) => ({
                                  ...p,
                                  [sh.id]: e.target.value as ShipmentLifecycleStatus,
                                }))
                              }
                              className="w-full h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                            >
                              {(Object.keys(SHIPMENT_STATUS_LABELS) as ShipmentLifecycleStatus[]).map((st) => (
                                <option key={st} value={st}>
                                  {SHIPMENT_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={overrideReasonByShipment[sh.id] || ''}
                                onChange={(e) =>
                                  setOverrideReasonByShipment((p) => ({ ...p, [sh.id]: e.target.value }))
                                }
                                placeholder="Mandatory audit reason..."
                                className="flex-1 h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                              />
                              <button
                                type="button"
                                onClick={() => handleControlledStatusOverride(sh)}
                                className="px-2.5 h-8 bg-[#171717] text-[#9DFC03] font-bold rounded-[6px] text-[11px] shrink-0"
                              >
                                Apply
                              </button>
                            </div>
                          </div>
                        </details>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {section === 'exceptions' && (
        <ExceptionCenterPanel
          exceptions={exceptions}
          shipments={shipments}
          actorUid={adminUser.uid}
          actorName={adminUser.displayName || 'Bonlee Admin'}
          actorRole="admin"
          isAdmin
          onNotify={showToast}
        />
      )}

      {section === 'settlements' && (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
              <span>Separated Logistics Ledger ({transactions.length})</span>
            </h3>
            {canManage && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={settlementRefDraft}
                  onChange={(e) => setSettlementRefDraft(e.target.value)}
                  placeholder="M-Pesa / Bank payout ref"
                  className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-[12px] font-mono"
                />
                {heldTxIds.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Mark Held Entries Eligible?',
                        message: `Release ${heldTxIds.length} held logistics ledger item(s) as eligible for settlement?`,
                        confirmLabel: 'Mark Eligible',
                      });
                      if (!ok) return;
                      await settleLogisticsTransaction({
                        txIds: heldTxIds,
                        adminUid: adminUser.uid,
                        settlementRef: settlementRefDraft || `ELIG-${Date.now().toString(36).toUpperCase()}`,
                        nextStatus: 'eligible',
                      });
                      showToast(`Marked ${heldTxIds.length} ledger item(s) eligible`);
                    }}
                    className="px-3 h-8 border border-slate-300 dark:border-white/15 rounded-[6px] text-[11.5px] font-bold"
                  >
                    Mark Held Eligible ({heldTxIds.length})
                  </button>
                )}
                {eligibleTxIds.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Settle Eligible Logistics Payouts?',
                        message: `Settle ${eligibleTxIds.length} eligible logistics ledger item(s)?`,
                        confirmLabel: 'Settle Now',
                      });
                      if (!ok) return;
                      await settleLogisticsTransaction({
                        txIds: eligibleTxIds,
                        adminUid: adminUser.uid,
                        settlementRef: settlementRefDraft || `PAY-${Date.now().toString(36).toUpperCase()}`,
                        nextStatus: 'settled',
                      });
                      showToast(`Settled ${eligibleTxIds.length} eligible ledger item(s)`);
                    }}
                    className="px-3 h-8 bg-[#1DB954] text-black font-bold rounded-[6px] text-[11.5px]"
                  >
                    Settle Eligible ({eligibleTxIds.length})
                  </button>
                )}
              </div>
            )}
          </div>

          {transactions.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">No logistics fee ledger entries recorded yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
              {transactions.slice(0, 40).map((tx) => (
                <div
                  key={tx.id}
                  className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {tx.trackingNumber} · {tx.txType.replace(/_/g, ' ')}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[10.5px] font-bold uppercase">
                      {tx.status}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-[#B3B3B3]">
                    Gross: {formatKES(tx.grossKES)} · Fee: {formatKES(tx.feeKES)} · WHT: {formatKES(tx.taxKES)} · Net:{' '}
                    <strong className="text-[#15803D] dark:text-[#1DB954]">{formatKES(tx.netKES)}</strong>
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'backups' && (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Archive className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                <span>Logistics Archive &amp; Recovery Snapshots ({archives.length})</span>
              </h3>
              <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                Preserve historical delivery records, couriers, rates, and stations as downloadable JSON snapshots.
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                disabled={backingUp}
                onClick={handleBackupLegacy}
                className="px-3.5 py-2 bg-[#9dfc03] hover:bg-[#8de600] disabled:opacity-50 text-[#0F172A] font-bold text-[12px] rounded-[6px]"
              >
                {backingUp ? 'Creating Snapshot...' : 'Create & Download Snapshot'}
              </button>
            )}
          </div>
          {archives.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">No archive snapshots created yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
              {archives.map((bk) => (
                <div
                  key={bk.id}
                  className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-[12px]"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{bk.backupLabel}</p>
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                      Created by {bk.createdByEmail} · Legacy Decommissioned: {bk.legacyDecommissioned ? 'Yes' : 'No'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {Object.entries(bk.countsByCollection || {}).map(([col, count]) => (
                      <span
                        key={col}
                        className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[11px]"
                      >
                        {col}: <strong>{count}</strong>
                      </span>
                    ))}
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
