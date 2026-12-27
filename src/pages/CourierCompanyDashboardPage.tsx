import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ClipboardList,
  Compass,
  DollarSign,
  FileBarChart2,
  LayoutDashboard,
  Navigation,
  Package,
  QrCode,
  Route,
  Settings,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import {
  canAccessCompanyWorkspace,
  hasOrgPermission,
  resolveCompanyEffectiveRole,
} from '../lib/logisticsRbac';
import { updateLogisticsCompanyProfile } from '../services/logisticsService';
import type {
  Courier,
  DeliveryException,
  GpsTrackingRecord,
  LogisticsTransaction,
  OrgPermission,
  Shipment,
} from '../types/logistics';
import { SeoHead } from '../components/common/SeoHead';
import { AccountBadges } from '../components/common/AccountBadges';
import { WpPortalShell } from '../components/layout/WpPortalShell';
import { WpPageHeader } from '../components/admin/WpDataTable';
import { LogisticsCompanyEngineTabs } from '../components/logistics/LogisticsCompanyEngineTabs';
import { QrBarcodeScannerModal } from '../components/logistics/QrBarcodeScannerModal';

type CourierCompanyTab =
  | 'overview'
  | 'shipments'
  | 'dispatch'
  | 'drivers'
  | 'vehicles'
  | 'service_areas'
  | 'rates'
  | 'gps'
  | 'settlements'
  | 'reports'
  | 'staff_org'
  | 'settings';

const COURIER_CO_NAV: Array<{
  id: CourierCompanyTab;
  label: string;
  group: string;
  icon: typeof LayoutDashboard;
  iconColor: string;
  perm: OrgPermission;
}> = [
  { id: 'overview', label: 'Overview', group: 'DISPATCH', icon: LayoutDashboard, iconColor: 'text-emerald-600 dark:text-emerald-400', perm: 'org:overview' },
  { id: 'shipments', label: 'Courier Shipments', group: 'DISPATCH', icon: Package, iconColor: 'text-blue-600 dark:text-blue-400', perm: 'org:shipments' },
  { id: 'dispatch', label: 'Assign Delivery Jobs', group: 'DISPATCH', icon: ClipboardList, iconColor: 'text-amber-600 dark:text-amber-400', perm: 'org:dispatch' },
  { id: 'gps', label: 'Live GPS Tracking', group: 'DISPATCH', icon: Navigation, iconColor: 'text-cyan-600 dark:text-cyan-400', perm: 'org:gps' },
  { id: 'drivers', label: 'Drivers & Riders', group: 'FLEET & COVERAGE', icon: Truck, iconColor: 'text-sky-600 dark:text-sky-400', perm: 'org:drivers' },
  { id: 'vehicles', label: 'Fleet Vehicles', group: 'FLEET & COVERAGE', icon: Compass, iconColor: 'text-teal-600 dark:text-teal-400', perm: 'org:vehicles' },
  { id: 'service_areas', label: 'Operating Areas', group: 'FLEET & COVERAGE', icon: Route, iconColor: 'text-orange-600 dark:text-orange-400', perm: 'org:service_areas' },
  { id: 'rates', label: 'Courier Rates', group: 'FINANCE & TEAM', icon: DollarSign, iconColor: 'text-lime-600 dark:text-lime-400', perm: 'org:rates' },
  { id: 'settlements', label: 'Settlements', group: 'FINANCE & TEAM', icon: ShieldCheck, iconColor: 'text-green-600 dark:text-green-400', perm: 'org:settlements' },
  { id: 'reports', label: 'SLA & Performance', group: 'FINANCE & TEAM', icon: FileBarChart2, iconColor: 'text-violet-600 dark:text-violet-400', perm: 'org:reports' },
  { id: 'staff_org', label: 'Dispatch Officers', group: 'FINANCE & TEAM', icon: Users, iconColor: 'text-fuchsia-600 dark:text-fuchsia-400', perm: 'org:staff' },
  { id: 'settings', label: 'Organisation Settings', group: 'FINANCE & TEAM', icon: Settings, iconColor: 'text-slate-600 dark:text-slate-300', perm: 'org:settings' },
];

export function CourierCompanyDashboardPage() {
  const { orgId } = useParams<{ orgId?: string }>();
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

  const [tab, setTab] = useState<CourierCompanyTab>('overview');
  const [selectedId, setSelectedId] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [companyDrivers, setCompanyDrivers] = useState<Courier[]>([]);
  const [transactions, setTransactions] = useState<LogisticsTransaction[]>([]);
  const [exceptions, setExceptions] = useState<DeliveryException[]>([]);
  const [gpsRecords, setGpsRecords] = useState<GpsTrackingRecord[]>([]);

  const manageableCompanies = useMemo(() => {
    const courierCompanies = logisticsCompanies.filter((c) => c.companyType === 'courier_company');
    if (isAdmin) return courierCompanies;
    if (!user) return [];
    const list = courierCompanies.filter((c) => {
      const staffRec = logisticsStaffRecords.find((s) => s.companyId === c.id && s.status === 'active');
      return canAccessCompanyWorkspace({
        userUid: user.uid,
        companyId: c.id,
        company: c,
        staffRecord: staffRec,
        isPlatformAdmin: false,
      });
    });
    if (
      myLogisticsCompany &&
      myLogisticsCompany.companyType === 'courier_company' &&
      !list.some((x) => x.id === myLogisticsCompany.id)
    ) {
      return [myLogisticsCompany, ...list];
    }
    return list;
  }, [isAdmin, logisticsCompanies, logisticsStaffRecords, myLogisticsCompany, user]);

  const activeCompany = useMemo(() => {
    const wanted = selectedId || orgId;
    if (wanted) {
      const match = manageableCompanies.find((c) => c.id === wanted);
      if (match) return match;
    }
    return manageableCompanies[0] || null;
  }, [manageableCompanies, orgId, selectedId]);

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
      COURIER_CO_NAV.filter((item) =>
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
      setTransactions([]);
      setExceptions([]);
      setGpsRecords([]);
      return;
    }
    const companyId = activeCompany.id;

    const u1 = onSnapshot(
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

    const u2 = onSnapshot(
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

    const u3 = onSnapshot(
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

    const u4 = onSnapshot(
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

    const u5 = onSnapshot(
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
      u1();
      u2();
      u3();
      u4();
      u5();
    };
  }, [user, activeCompany, hasAccess, isAdmin]);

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

  const companyBranches = useMemo(
    () => (activeCompany ? logisticsBranches.filter((b) => b.companyId === activeCompany.id) : []),
    [activeCompany, logisticsBranches]
  );

  const companyStations = useMemo(
    () => (activeCompany ? pickupStations.filter((s) => s.companyId === activeCompany.id) : []),
    [activeCompany, pickupStations]
  );

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Courier Company Portal</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Sign in to access courier fleet dispatch, riders, and settlements.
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
          <Truck className="w-8 h-8 mx-auto text-[#15803D] dark:text-[#9dfc03]" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Courier Company Portal</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Register a courier company account or accept a dispatch officer invite to manage drivers and delivery jobs.
          </p>
          <Link
            to="/partner/register"
            className="inline-block px-5 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[13px]"
          >
            Register Courier Company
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

  return (
    <WpPortalShell
      portalTitle="Courier Agency"
      portalBadgeText="CA"
      navItems={visibleNav.map((n) => ({
        id: n.id,
        label: n.label,
        group: n.group,
        icon: n.icon,
        iconColor: n.iconColor,
      }))}
      activeTab={tab}
      onSelectTab={(id) => setTab(id as CourierCompanyTab)}
      userDisplayName={userProfile?.displayName || activeCompany.contactName || 'Dispatch Officer'}
      userEmail={user.email || ''}
      roleLabel={effectiveRole.roleLabel}
      dashboardKey="courier_company"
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
          // Locally cached in WpPortalShell via dashboardBranding helper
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
              aria-label="Select courier company"
              value={activeCompany.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="h-9 px-2.5 border border-[#171717]/70 dark:border-white/25 rounded-[8px] bg-[#F3F5F2] dark:bg-[#222222] text-[#171717] dark:text-white text-[12px] font-medium"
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
            className="px-3 h-9 rounded-[8px] bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] font-bold text-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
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
        title={`${activeCompany.companyName} · Courier Company | Bonlee`}
        description="Bonlee courier company management dashboard for dispatch officers, fleet drivers, rates, and GPS tracking."
      />

      <div className="max-w-6xl mx-auto space-y-4">
        <WpPageHeader
          title={activeCompany.companyName}
          description={`Courier Company · Role: ${effectiveRole.roleLabel} · ${activeCompany.town}, ${activeCompany.county}`}
          secondaryActions={
            <AccountBadges
              roleKind="courier"
              status={activeCompany.status}
              verified={activeCompany.verified}
              isOfficial={activeCompany.isOfficial}
            />
          }
        />

        <LogisticsCompanyEngineTabs
          tab={tab}
          company={activeCompany}
          currentUserUid={user.uid}
          currentUserName={userProfile?.displayName || activeCompany.contactName || 'Dispatch Officer'}
          isPlatformAdmin={isAdmin}
          canManageShipments={canManageShipments}
          canManageStations={canManageStations}
          canEditRates={canEditRates}
          shipments={shipments}
          branches={companyBranches}
          couriers={mergedDrivers}
          stations={companyStations}
          rates={companyRates}
          transactions={transactions}
          exceptions={exceptions}
          gpsRecords={gpsRecords}
          showToast={showToast}
        />
      </div>

      {scannerOpen && (
        <QrBarcodeScannerModal
          shipments={shipments}
          actorUid={user.uid}
          actorName={userProfile?.displayName || activeCompany.contactName || 'Dispatcher'}
          actorRole="courier_company"
          actorOrgName={activeCompany.companyName}
          defaultScanType="pickup"
          onClose={() => setScannerOpen(false)}
          onScanComplete={(msg) => showToast(msg)}
        />
      )}
    </WpPortalShell>
  );
}
