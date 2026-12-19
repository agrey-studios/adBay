import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { User } from 'firebase/auth';
import {
  Archive,
  Building2,
  CheckCircle2,
  Compass,
  Lock,
  Receipt,
  Route,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  evaluateShipmentSlaAndExceptions,
  scoreAndSelectLogisticsCompany,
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
} from '../../types/logistics';
import { formatKES } from '../../utils/format';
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
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

type EngineSection =
  | 'map'
  | 'applications'
  | 'pricing'
  | 'dispatch'
  | 'exceptions'
  | 'settlements'
  | 'backups';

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
  logAudit,
  showToast,
}: CentralLogisticsControlPanelProps) {
  const { confirmAction } = useConfirmAction();
  const [section, setSection] = useState<EngineSection>('map');
  const [overrideCompanyByShipment, setOverrideCompanyByShipment] = useState<Record<string, string>>({});
  const [overrideDriverByShipment, setOverrideDriverByShipment] = useState<Record<string, string>>({});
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
        detail: `Code ${st.stationCode} · Cap ${st.capacityParcels} · ${formatKES(st.feeKES)}`,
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
      showToast('Payment-Before-Fulfilment Lock: Verify order payment before dispatch.', 'error');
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

  const handleBackupLegacy = async () => {
    const ok = await confirmAction({
      title: 'Create Logistics Archive Snapshot?',
      message: 'This creates a persistent recovery snapshot in Firestore and downloads a JSON archive.',
      confirmLabel: 'Create & Download',
    });
    if (!ok) return;
    setBackingUp(true);
    try {
      const res = await backupLegacyDeliveryCollections({
        actorUid: adminUser.uid,
        actorEmail: adminUser.email || 'admin@adbay.co.ke',
        backupLabel: `Admin Logistics Snapshot ${new Date().toISOString().slice(0, 10)}`,
      });
      triggerJsonBackupDownload(`adbay-logistics-archive-${res.createdAtIso.slice(0, 10)}.json`, res.jsonPayload);
      await logAudit('logistics_archive_snapshot', 'logistics_archives', res.backupId, JSON.stringify(res.countsByCollection));
      showToast('Logistics snapshot archived in Firestore & downloaded');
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
              <span>Central Logistics Control Engine &amp; 24-Table Relational Network</span>
            </h2>
            <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
              Orchestration across logistics companies, courier companies, independent riders, pickup stations, dynamic 47-county rates, and real device GPS.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11.5px]">
            {(
              [
                { id: 'map', label: 'Network Map', icon: Compass },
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

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[12px] items-stretch">
          <div className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <span className="text-slate-500 dark:text-[#B3B3B3]">Approved Carriers</span>
            <span className="text-[19px] font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
              {approvedCompanies.length} / {companies.length}
            </span>
          </div>
          <div className="h-full flex flex-col justify-between p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
            <span className="text-slate-500 dark:text-[#B3B3B3]">Pending Partner KYC</span>
            <span className="text-[19px] font-extrabold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
              {pendingCount}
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
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Central Dispatch Monitor &amp; Admin Override ({shipments.length})</span>
          </h3>
          {shipments.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
              No seller shipments created yet. Checkout automatically generates payment-locked seller shipments.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
              {shipments.map((sh) => {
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
                            {sh.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                      </div>
                      <p className="text-slate-600 dark:text-[#B3B3B3]">
                        {sh.originCounty} → {sh.destinationTown}, {sh.destinationCounty} · Carrier: {sh.assignedCompanyName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#8E8E8E]">
                        Score: {sh.allocationScore || 80}/100 ({sh.orchestrationMode}) · Courier:{' '}
                        {sh.assignedCourierName || 'Pending'} · Charge: {formatKES(sh.shippingChargeKES)}
                      </p>
                    </div>

                    {canManage && !locked && !['delivered', 'collected', 'returned'].includes(sh.status) && (
                      <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200 dark:border-white/10 mt-auto">
                        <select
                          value={overrideCompanyByShipment[sh.id] || sh.assignedCompanyId}
                          onChange={(e) =>
                            setOverrideCompanyByShipment((p) => ({ ...p, [sh.id]: e.target.value }))
                          }
                          className="flex-1 min-w-[130px] h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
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
                          className="flex-1 min-w-[130px] h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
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
          actorName={adminUser.displayName || 'adBay Admin'}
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
                Preserve historical delivery records, couriers, rates, and stations in Firestore + downloadable JSON.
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
