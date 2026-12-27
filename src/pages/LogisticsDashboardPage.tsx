import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Building2,
  ClipboardList,
  Compass,
  DollarSign,
  FileBarChart2,
  GitBranch,
  LayoutDashboard,
  MapPin,
  Navigation,
  Package,
  QrCode,
  Route,
  Settings,
  ShieldCheck,
  Truck,
  Upload,
  Users,
  Warehouse,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, uploadMarketplaceFile } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { KENYA_COUNTIES, KENYA_COUNTY_TOWNS } from '../data/kenyaLocations';
import {
  canAccessCompanyWorkspace,
  hasOrgPermission,
  resolveCompanyEffectiveRole,
} from '../lib/logisticsRbac';
import {
  savePickupStation,
  updateLogisticsCompanyProfile,
} from '../services/logisticsService';
import type {
  Courier,
  DeliveryException,
  GpsTrackingRecord,
  LogisticsBranch,
  LogisticsTransaction,
  OrgPermission,
  PickupStation,
  Shipment,
} from '../types/logistics';
import { SeoHead } from '../components/common/SeoHead';
import { AccountBadges } from '../components/common/AccountBadges';
import { WpPortalShell } from '../components/layout/WpPortalShell';
import { WpPageHeader } from '../components/admin/WpDataTable';
import { LogisticsCompanyEngineTabs } from '../components/logistics/LogisticsCompanyEngineTabs';
import { QrBarcodeScannerModal } from '../components/logistics/QrBarcodeScannerModal';
import { PresetPickupAddressPicker } from '../components/common/PresetPickupAddressPicker';
import { formatKES } from '../utils/format';

type LogisticsTabId =
  | 'overview'
  | 'shipments'
  | 'dispatch'
  | 'branches'
  | 'hubs'
  | 'stations'
  | 'drivers'
  | 'vehicles'
  | 'rates'
  | 'service_areas'
  | 'gps'
  | 'settlements'
  | 'reports'
  | 'staff_org'
  | 'settings';

const NAV_ITEMS: Array<{
  id: LogisticsTabId;
  label: string;
  group: string;
  icon: typeof LayoutDashboard;
  iconColor: string;
  perm: OrgPermission;
}> = [
  { id: 'overview', label: 'Overview', group: 'OPERATIONS', icon: LayoutDashboard, iconColor: 'text-emerald-600 dark:text-emerald-400', perm: 'org:overview' },
  { id: 'shipments', label: 'Shipments', group: 'OPERATIONS', icon: Package, iconColor: 'text-blue-600 dark:text-blue-400', perm: 'org:shipments' },
  { id: 'dispatch', label: 'Dispatch Control', group: 'OPERATIONS', icon: ClipboardList, iconColor: 'text-amber-600 dark:text-amber-400', perm: 'org:dispatch' },
  { id: 'gps', label: 'Live GPS Tracking', group: 'OPERATIONS', icon: Navigation, iconColor: 'text-cyan-600 dark:text-cyan-400', perm: 'org:gps' },
  { id: 'branches', label: 'Branches', group: 'NETWORK & FLEET', icon: GitBranch, iconColor: 'text-indigo-600 dark:text-indigo-400', perm: 'org:branches' },
  { id: 'hubs', label: 'Sorting Hubs', group: 'NETWORK & FLEET', icon: Warehouse, iconColor: 'text-purple-600 dark:text-purple-400', perm: 'org:hubs' },
  { id: 'stations', label: 'Pickup Stations', group: 'NETWORK & FLEET', icon: MapPin, iconColor: 'text-rose-600 dark:text-rose-400', perm: 'org:service_areas' },
  { id: 'drivers', label: 'Drivers & Fleet', group: 'NETWORK & FLEET', icon: Truck, iconColor: 'text-sky-600 dark:text-sky-400', perm: 'org:drivers' },
  { id: 'vehicles', label: 'Vehicles', group: 'NETWORK & FLEET', icon: Compass, iconColor: 'text-teal-600 dark:text-teal-400', perm: 'org:vehicles' },
  { id: 'service_areas', label: 'Service Areas', group: 'NETWORK & FLEET', icon: Route, iconColor: 'text-orange-600 dark:text-orange-400', perm: 'org:service_areas' },
  { id: 'rates', label: 'Delivery Rates', group: 'FINANCE & ADMIN', icon: DollarSign, iconColor: 'text-lime-600 dark:text-lime-400', perm: 'org:rates' },
  { id: 'settlements', label: 'Financial Settlements', group: 'FINANCE & ADMIN', icon: ShieldCheck, iconColor: 'text-green-600 dark:text-green-400', perm: 'org:settlements' },
  { id: 'reports', label: 'SLA & Reports', group: 'FINANCE & ADMIN', icon: FileBarChart2, iconColor: 'text-violet-600 dark:text-violet-400', perm: 'org:reports' },
  { id: 'staff_org', label: 'Staff & RBAC', group: 'FINANCE & ADMIN', icon: Users, iconColor: 'text-fuchsia-600 dark:text-fuchsia-400', perm: 'org:staff' },
  { id: 'settings', label: 'Company Profile & Logo', group: 'FINANCE & ADMIN', icon: Settings, iconColor: 'text-slate-600 dark:text-slate-300', perm: 'org:settings' },
];

export function LogisticsDashboardPage() {
  const { companyId: routeCompanyId } = useParams<{ companyId?: string }>();
  const navigate = useNavigate();
  const {
    user,
    userProfile,
    isAdmin,
    logisticsCompanies,
    myLogisticsCompany,
    logisticsBranches,
    pickupStations,
    deliveryRates,
    approvedCouriers,
    logisticsStaffRecords,
    logout,
    showToast,
  } = useMarketplace();
  const { confirmAction } = useConfirmAction();

  const [tab, setTab] = useState<LogisticsTabId>('overview');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState(false);

  // Scoped realtime data for active company
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [companyDrivers, setCompanyDrivers] = useState<Courier[]>([]);
  const [ownedStations, setOwnedStations] = useState<PickupStation[]>([]);
  const [ownedBranches, setOwnedBranches] = useState<LogisticsBranch[]>([]);
  const [transactions, setTransactions] = useState<LogisticsTransaction[]>([]);
  const [exceptions, setExceptions] = useState<DeliveryException[]>([]);
  const [gpsRecords, setGpsRecords] = useState<GpsTrackingRecord[]>([]);

  // Pickup Station creation state (for company-managed stations)
  const [stName, setStName] = useState('');
  const [stCounty, setStCounty] = useState('Nairobi');
  const [stTown, setStTown] = useState('CBD / City Centre');
  const [stAddress, setStAddress] = useState('');
  const [stFeeKES, setStFeeKES] = useState('0');
  const [stCapacity, setStCapacity] = useState('250');
  const [stHours, setStHours] = useState('Mon–Sat 8:00 AM – 6:30 PM');
  const [savingStation, setSavingStation] = useState(false);

  // Logo upload state
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const manageableCompanies = useMemo(() => {
    const logisticsTier = logisticsCompanies.filter(
      (c) => c.companyType === 'logistics_company' || c.companyType === 'adbay_internal'
    );
    if (isAdmin) {
      return logisticsTier.length > 0 ? logisticsTier : logisticsCompanies;
    }
    if (!user) return [];
    const matched = logisticsCompanies.filter((c) => {
      const staffRec = logisticsStaffRecords.find((s) => s.companyId === c.id && s.status === 'active');
      return canAccessCompanyWorkspace({
        userUid: user.uid,
        companyId: c.id,
        company: c,
        staffRecord: staffRec,
        isPlatformAdmin: false,
      });
    });
    if (myLogisticsCompany && !matched.some((m) => m.id === myLogisticsCompany.id)) {
      return [myLogisticsCompany, ...matched];
    }
    return matched;
  }, [isAdmin, logisticsCompanies, logisticsStaffRecords, myLogisticsCompany, user]);

  const activeCompany = useMemo(() => {
    const targetId = selectedCompanyId || routeCompanyId;
    if (targetId) {
      const found = manageableCompanies.find((c) => c.id === targetId);
      if (found) return found;
    }
    return (
      manageableCompanies.find((c) => c.companyType === 'logistics_company') ||
      manageableCompanies[0] ||
      null
    );
  }, [manageableCompanies, routeCompanyId, selectedCompanyId]);

  const activeStaffRecord = useMemo(() => {
    if (!activeCompany) return null;
    return (
      logisticsStaffRecords.find(
        (s) => s.companyId === activeCompany.id && s.status === 'active'
      ) || null
    );
  }, [activeCompany, logisticsStaffRecords]);

  const hasAccess = useMemo(
    () =>
      Boolean(
        user &&
          activeCompany &&
          canAccessCompanyWorkspace({
            userUid: user.uid,
            companyId: activeCompany.id,
            company: activeCompany,
            staffRecord: activeStaffRecord,
            isPlatformAdmin: isAdmin,
          })
      ),
    [user, activeCompany, activeStaffRecord, isAdmin]
  );

  const effectiveRole = useMemo(
    () =>
      resolveCompanyEffectiveRole({
        userUid: user?.uid,
        companyOwnerUid: activeCompany?.ownerUid,
        isPlatformAdmin: isAdmin,
        staffRecord: activeStaffRecord,
      }),
    [user?.uid, activeCompany?.ownerUid, isAdmin, activeStaffRecord]
  );

  const visibleNav = useMemo(
    () =>
      NAV_ITEMS.filter((item) =>
        hasOrgPermission(effectiveRole.permissions, item.perm, effectiveRole.isMasterOrPlatformAdmin)
      ),
    [effectiveRole]
  );

  useEffect(() => {
    if (visibleNav.length > 0 && !visibleNav.some((v) => v.id === tab)) {
      setTab(visibleNav[0].id);
    }
  }, [visibleNav, tab]);

  useEffect(() => {
    if (!user || !activeCompany || !hasAccess) {
      setShipments([]);
      setCompanyDrivers([]);
      setOwnedStations([]);
      setOwnedBranches([]);
      setTransactions([]);
      setExceptions([]);
      setGpsRecords([]);
      return;
    }

    const companyId = activeCompany.id;

    const uShip = onSnapshot(
      isAdmin
        ? query(collection(db, 'shipments'), where('assignedCompanyId', '==', companyId))
        : query(collection(db, 'shipments'), where('staffUids', 'array-contains', user.uid)),
      (snap) => {
        setShipments(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Shipment, 'id'>) }))
            .filter((s) => s.assignedCompanyId === companyId)
        );
      },
      () => {}
    );

    const uDrivers = onSnapshot(
      isAdmin
        ? query(collection(db, 'couriers'), where('companyId', '==', companyId))
        : query(collection(db, 'couriers'), where('status', '==', 'approved')),
      (snap) => {
        setCompanyDrivers(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Courier, 'id'>) }))
            .filter((c) => c.companyId === companyId)
        );
      },
      () => {}
    );

    const uStations = onSnapshot(
      isAdmin
        ? query(collection(db, 'pickup_stations'), where('companyId', '==', companyId))
        : query(collection(db, 'pickup_stations'), where('staffUids', 'array-contains', user.uid)),
      (snap) => {
        setOwnedStations(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<PickupStation, 'id'>) }))
            .filter((st) => st.companyId === companyId)
        );
      },
      () => {}
    );

    const uBranches = onSnapshot(
      isAdmin
        ? query(collection(db, 'logistics_branches'), where('companyId', '==', companyId))
        : query(collection(db, 'logistics_branches'), where('ownerUid', '==', activeCompany.ownerUid)),
      (snap) => {
        setOwnedBranches(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsBranch, 'id'>) }))
            .filter((b) => b.companyId === companyId)
        );
      },
      () => {}
    );

    const uTx = onSnapshot(
      isAdmin
        ? query(collection(db, 'logistics_transactions'), where('companyId', '==', companyId))
        : query(collection(db, 'logistics_transactions'), where('recipientUid', '==', user.uid)),
      (snap) => {
        setTransactions(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsTransaction, 'id'>) }))
            .filter((tx) => tx.companyId === companyId)
        );
      },
      () => {}
    );

    const uExc = onSnapshot(
      isAdmin
        ? query(collection(db, 'delivery_exceptions'), where('companyId', '==', companyId))
        : query(collection(db, 'delivery_exceptions'), where('raisedByUid', '==', user.uid)),
      (snap) => {
        setExceptions(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryException, 'id'>) }))
            .filter((ex) => ex.companyId === companyId)
        );
      },
      () => {}
    );

    const uGps = onSnapshot(
      isAdmin
        ? query(collection(db, 'gps_tracking_records'), where('companyId', '==', companyId))
        : query(collection(db, 'gps_tracking_records'), where('courierUid', '==', user.uid)),
      (snap) => {
        setGpsRecords(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<GpsTrackingRecord, 'id'>) }))
            .filter((g) => g.companyId === companyId)
        );
      },
      () => {}
    );

    return () => {
      uShip();
      uDrivers();
      uStations();
      uBranches();
      uTx();
      uExc();
      uGps();
    };
  }, [user, activeCompany, hasAccess, isAdmin]);

  const mergedBranches = useMemo(() => {
    if (!activeCompany) return [];
    const map = new Map<string, LogisticsBranch>();
    for (const b of logisticsBranches.filter((x) => x.companyId === activeCompany.id)) map.set(b.id, b);
    for (const b of ownedBranches) map.set(b.id, b);
    return Array.from(map.values());
  }, [activeCompany, logisticsBranches, ownedBranches]);

  const mergedStations = useMemo(() => {
    if (!activeCompany) return [];
    const map = new Map<string, PickupStation>();
    for (const s of pickupStations.filter((x) => x.companyId === activeCompany.id)) map.set(s.id, s);
    for (const s of ownedStations) map.set(s.id, s);
    return Array.from(map.values());
  }, [activeCompany, pickupStations, ownedStations]);

  const mergedDrivers = useMemo(() => {
    if (!activeCompany) return [];
    const map = new Map<string, Courier>();
    for (const c of approvedCouriers.filter((x) => x.companyId === activeCompany.id)) map.set(c.id, c);
    for (const c of companyDrivers) map.set(c.id, c);
    return Array.from(map.values());
  }, [activeCompany, approvedCouriers, companyDrivers]);

  const companyRates = useMemo(
    () => (activeCompany ? deliveryRates.filter((r) => r.companyId === activeCompany.id) : []),
    [activeCompany, deliveryRates]
  );

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[13px] focus:outline-none focus:border-[#1DB954]';

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Logistics Company Portal</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Sign in with an authorised logistics company owner, dispatcher, or manager account.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="px-5 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[13px]"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  if (!activeCompany || !hasAccess) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3">
          <Building2 className="w-8 h-8 mx-auto text-[#15803D] dark:text-[#9dfc03]" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Logistics Company Portal
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Register your Kenyan logistics company or accept a company staff invitation to manage hubs, pickup stations, fleet, and shipments.
          </p>
          <Link
            to="/partner/register"
            className="inline-block px-5 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[13px]"
          >
            Register Logistics Company
          </Link>
        </div>
      </div>
    );
  }

  const canManageShipments = hasOrgPermission(
    effectiveRole.permissions,
    'org:shipments',
    effectiveRole.isMasterOrPlatformAdmin
  );
  const canManageStations = hasOrgPermission(
    effectiveRole.permissions,
    'org:service_areas',
    effectiveRole.isMasterOrPlatformAdmin
  );
  const canEditRates = hasOrgPermission(
    effectiveRole.permissions,
    'org:rates',
    effectiveRole.isMasterOrPlatformAdmin
  );

  const handleUploadLogo = async (file: File | null) => {
    if (!file) return;
    const ok = await confirmAction({
      title: 'Upload Organisation Logo',
      message: `Upload "${file.name}" as the logo for ${activeCompany.companyName}?${isAdmin ? '' : ' This sets company status to Pending Admin Approval.'}`,
      confirmLabel: 'Upload Logo',
    });
    if (!ok) return;
    setUploadingLogo(true);
    try {
      const url = await uploadMarketplaceFile(`logistics/${activeCompany.id}`, file);
      await updateLogisticsCompanyProfile({
        companyId: activeCompany.id,
        actorUid: user.uid,
        isAdmin,
        updates: { logoUrl: url },
      });
      showToast(
        isAdmin
          ? 'Company logo updated'
          : 'Company logo uploaded — Pending Admin Approval'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Logo upload failed', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stName.trim() || !stAddress.trim()) return;
    const ok = await confirmAction({
      title: 'Submit Pickup Station',
      message: `Create pickup station "${stName.trim()}" in ${stTown}, ${stCounty} under ${activeCompany.companyName}?`,
      confirmLabel: 'Submit Station',
    });
    if (!ok) return;
    setSavingStation(true);
    try {
      const feeKES = Math.max(0, Math.round(Number(stFeeKES) || 0));
      await savePickupStation(
        {
          companyId: activeCompany.id,
          companyName: activeCompany.companyName,
          ownerUid: activeCompany.ownerUid,
          isIndependent: false,
          name: stName.trim(),
          stationCode: `STN-${Date.now().toString(36).toUpperCase().slice(-5)}`,
          county: stCounty,
          town: stTown.trim() || KENYA_COUNTY_TOWNS[stCounty]?.[0] || stCounty,
          address: stAddress.trim(),
          areaNote: stAddress.trim().slice(0, 120),
          lat: 0,
          lng: 0,
          operatingHours: stHours.trim(),
          feeKES,
          handlingFeeKES: 0,
          capacityParcels: Math.max(20, Number(stCapacity) || 250),
          activeParcelsCount: 0,
          storageRacksCount: 10,
          staffUids: Array.from(new Set([...(activeCompany.staffUids || []), user.uid])),
          status: isAdmin ? 'approved' : 'pending',
          active: isAdmin,
        },
        { isAdmin }
      );
      setStName('');
      setStAddress('');
      showToast(
        isAdmin
          ? 'Pickup station created & activated'
          : 'Pickup station submitted — Pending Admin Approval'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create station', 'error');
    } finally {
      setSavingStation(false);
    }
  };

  const wpCard =
    'bg-white dark:bg-[#1E2022] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] p-4';

  return (
    <WpPortalShell
      portalTitle="Logistics Dashboard"
      portalBadgeText="LG"
      navItems={visibleNav.map((n) => ({
        id: n.id,
        label: n.label,
        group: n.group,
        icon: n.icon,
        iconColor: n.iconColor,
      }))}
      activeTab={tab}
      onSelectTab={(id) => setTab(id as LogisticsTabId)}
      userDisplayName={userProfile?.displayName || activeCompany.contactName || 'Dispatcher'}
      userEmail={user.email || ''}
      roleLabel={effectiveRole.roleLabel}
      dashboardKey="logistics"
      dashboardEntityId={activeCompany.id}
      userAvatarUrl={activeCompany.logoUrl}
      onAvatarUpdated={async (url) => {
        try {
          await updateLogisticsCompanyProfile({
            companyId: activeCompany.id,
            actorUid: user.uid,
            isAdmin,
            updates: { logoUrl: url },
          });
        } catch {
          showToast('Logo saved locally; company profile sync requires org admin.', 'info');
        }
      }}
      onLogout={async () => {
        await logout();
        navigate('/');
      }}
      headerExtra={
        <div className="flex items-center gap-2">
          {manageableCompanies.length > 1 && (
            <select
              aria-label="Switch logistics company"
              value={activeCompany.id}
              onChange={(e) => setSelectedCompanyId(e.target.value)}
              className="h-9 px-2.5 border border-[#171717]/70 dark:border-white/25 rounded-[8px] bg-[#F3F5F2] dark:bg-[#222222] text-[12px] font-medium text-[#171717] dark:text-white"
            >
              {manageableCompanies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="h-9 px-3 rounded-[8px] bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] font-bold text-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Scan Parcel</span>
          </button>
        </div>
      }
      sidebarTopSlot={
        <div className="flex items-center gap-2.5">
          {activeCompany.logoUrl ? (
            <img
              src={activeCompany.logoUrl}
              alt={activeCompany.companyName}
              className="w-8 h-8 rounded-[4px] object-cover border border-[#C3C4C7] dark:border-white/15 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-[4px] bg-[#1DB954]/20 text-[#0F7B36] dark:text-[#6EE798] flex items-center justify-center font-black text-xs shrink-0">
              {activeCompany.companyName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold truncate text-[#1D2327] dark:text-white">
              {activeCompany.companyName}
            </div>
            <div className="text-[10.5px] text-[#646970] dark:text-white/60 truncate">
              {activeCompany.town}, {activeCompany.county}
            </div>
          </div>
        </div>
      }
    >
      <SeoHead
        title={`${activeCompany.companyName} · Logistics Dashboard | Bonlee`}
        description="Central Bonlee logistics organisation portal for shipments, dispatch, hubs, pickup stations, GPS tracking, and settlements."
      />

      <div className="max-w-6xl mx-auto space-y-4">
        <WpPageHeader
          title={activeCompany.companyName}
          description={`${effectiveRole.roleLabel} · ${activeCompany.town}, ${activeCompany.county} · Capacity ${activeCompany.capacityParcelsPerDay} parcels/day`}
          secondaryActions={
            <AccountBadges
              roleKind="logistics"
              status={activeCompany.status}
              verified={activeCompany.verified}
              isOfficial={activeCompany.isOfficial}
            />
          }
        />

        {activeCompany.status !== 'approved' && (
          <div className="p-3 rounded-[4px] bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-[12.5px] text-amber-900 dark:text-amber-200">
            Organisation status is currently <strong>{activeCompany.status.toUpperCase()}</strong>. Any edits to logo, profile, or stations require Bonlee Administrator approval before taking effect publicly.
          </div>
        )}

        <div className="space-y-4">
          {tab === 'stations' ? (
            <div className="space-y-4 text-[13px]">
              {canManageStations && (
                <form
                  onSubmit={handleCreateStation}
                  className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
                >
                  <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white">
                    Add Pickup Station under {activeCompany.companyName}
                  </h2>
                  <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                    Stations added by logistics companies require Bonlee admin verification before appearing at checkout.
                  </p>
                  {pickupStations.some((s) => s.active !== false && s.status === 'approved') && (
                    <PresetPickupAddressPicker
                      stations={pickupStations}
                      selectedStationId=""
                      onSelectStation={(st) => {
                        if (st) {
                          setStCounty(st.county);
                          setStTown(st.town);
                          setStName(st.name);
                          setStFeeKES(String(Math.max(0, Number(st.feeKES) || 0)));
                          setStAddress(st.address);
                          if (st.operatingHours) setStHours(st.operatingHours);
                        }
                      }}
                      title="Pre-fill from Preset Pickup Address (Optional)"
                      subtitle="Quickly populate County, Town, Station Name, Price, and Address from an existing approved pickup address."
                      showNoneOption
                      noneLabel="-- Choose a preset pickup address to pre-fill --"
                      inputClassName={inputClass}
                    />
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                        1. County
                      </label>
                      <select
                        aria-label="Station County"
                        value={stCounty}
                        onChange={(e) => {
                          const c = e.target.value;
                          setStCounty(c);
                          setStTown(KENYA_COUNTY_TOWNS[c]?.[0] || c);
                        }}
                        className={inputClass}
                      >
                        {KENYA_COUNTIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                        2. Town
                      </label>
                      <select
                        aria-label="Station Town"
                        required
                        value={stTown}
                        onChange={(e) => setStTown(e.target.value)}
                        className={inputClass}
                      >
                        {!(KENYA_COUNTY_TOWNS[stCounty] || []).includes(stTown) && stTown.trim() && (
                          <option value={stTown}>{stTown}</option>
                        )}
                        {(KENYA_COUNTY_TOWNS[stCounty] || [stCounty]).map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                        3. Pickup Station
                      </label>
                      <input
                        type="text"
                        required
                        value={stName}
                        onChange={(e) => setStName(e.target.value)}
                        placeholder="e.g. Nyeri Town Agent"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                        4. Price (Prepaid Shipping KES)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={stFeeKES}
                        onChange={(e) => setStFeeKES(e.target.value)}
                        placeholder="0 = default rate"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-[#15803D] dark:text-[#1DB954]">
                    Prepaid online at checkout · KES 0 collection fee at pickup station.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      required
                      value={stAddress}
                      onChange={(e) => setStAddress(e.target.value)}
                      placeholder="Building / Street / Shop #"
                      className={inputClass}
                    />
                    <input
                      type="number"
                      min={20}
                      value={stCapacity}
                      onChange={(e) => setStCapacity(e.target.value)}
                      placeholder="Parcel Capacity"
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={stHours}
                      onChange={(e) => setStHours(e.target.value)}
                      placeholder="Operating Hours"
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingStation}
                    className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12.5px]"
                  >
                    {savingStation ? 'Saving...' : 'Submit Pickup Station'}
                  </button>
                </form>
              )}

              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
                <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  Company Pickup Stations ({mergedStations.length})
                </h3>
                {mergedStations.length === 0 ? (
                  <p className="text-slate-500 dark:text-[#B3B3B3]">
                    No pickup stations registered under this company yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                    {mergedStations.map((st) => (
                      <div
                        key={st.id}
                        className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{st.name}</span>
                            <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[10.5px] font-bold uppercase">
                              {st.status}
                            </span>
                          </div>
                          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                            {st.town}, {st.county} · {st.address}
                          </p>
                          <p className="text-[11.5px] text-slate-500 dark:text-[#8E8E8E]">
                            Code: <span className="font-mono">{st.stationCode}</span> ·{' '}
                            {st.feeKES > 0 ? `Prepaid KES ${st.feeKES.toLocaleString()} · ` : ''}
                            No collection fee (prepaid) · {st.activeParcelsCount}/{st.capacityParcels} parcels
                          </p>
                        </div>
                        <Link
                          to={`/station/${st.id}`}
                          className="text-[12px] font-bold text-[#15803D] dark:text-[#9dfc03] hover:underline"
                        >
                          Open Station Desk →
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              {tab === 'settings' && (
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {activeCompany.logoUrl ? (
                      <img
                        src={activeCompany.logoUrl}
                        alt={activeCompany.companyName}
                        className="w-12 h-12 rounded-[8px] object-cover border border-slate-200 dark:border-white/10"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-[8px] bg-slate-100 dark:bg-[#242424] flex items-center justify-center font-bold">
                        LOGO
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-slate-900 dark:text-white text-[14px]">
                        Upload Organisation Logo
                      </p>
                      <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                        Logo updates set status to Pending Admin Approval.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-[#0F172A] text-[#9dfc03] font-bold text-[12px] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo Image'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingLogo}
                      className="hidden"
                      onChange={(e) => handleUploadLogo(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              )}

              <LogisticsCompanyEngineTabs
                tab={tab}
                company={activeCompany}
                currentUserUid={user.uid}
                currentUserName={userProfile?.displayName || activeCompany.contactName || 'Dispatcher'}
                isPlatformAdmin={isAdmin}
                canManageShipments={canManageShipments}
                canManageStations={canManageStations}
                canEditRates={canEditRates}
                shipments={shipments}
                branches={mergedBranches}
                couriers={mergedDrivers}
                stations={mergedStations}
                rates={companyRates}
                transactions={transactions}
                exceptions={exceptions}
                gpsRecords={gpsRecords}
                showToast={showToast}
              />
            </>
          )}
        </div>
      </div>

      {scannerOpen && (
        <QrBarcodeScannerModal
          shipments={shipments}
          actorUid={user.uid}
          actorName={userProfile?.displayName || activeCompany.contactName || 'Dispatcher'}
          actorRole="logistics"
          actorOrgName={activeCompany.companyName}
          defaultScanType="hub_in"
          onClose={() => setScannerOpen(false)}
          onScanComplete={(msg) => showToast(msg)}
        />
      )}
    </WpPortalShell>
  );
}
