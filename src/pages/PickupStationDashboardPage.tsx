import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  DollarSign,
  KeyRound,
  LayoutDashboard,
  Lock,
  MapPin,
  Package,
  Plus,
  QrCode,
  ScanLine,
  Trash2,
  Users,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { KENYA_COUNTIES, KENYA_COUNTY_TOWNS } from '../data/kenyaLocations';
import { canOperateStation } from '../lib/logisticsRbac';
import {
  addStationStaffMember,
  recordShipmentCustodyTransfer,
  removeStationStaffMember,
  savePickupStation,
  verifyDeliveryOtp,
} from '../services/logisticsService';
import type {
  DeliveryException,
  LogisticsTransaction,
  PickupStation,
  PickupStationStaff,
  Shipment,
} from '../types/logistics';
import { SeoHead } from '../components/common/SeoHead';
import { AccountBadges } from '../components/common/AccountBadges';
import { WpPortalShell } from '../components/layout/WpPortalShell';
import { WpPageHeader } from '../components/admin/WpDataTable';
import { ExceptionCenterPanel } from '../components/logistics/ExceptionCenterPanel';
import { ParcelLabelModal } from '../components/logistics/ParcelLabelModal';
import { QrBarcodeScannerModal } from '../components/logistics/QrBarcodeScannerModal';
import { PresetPickupAddressPicker } from '../components/common/PresetPickupAddressPicker';
import { formatKES } from '../utils/format';

type StationTab =
  | 'overview'
  | 'parcels'
  | 'scanner'
  | 'storage'
  | 'exceptions'
  | 'settlements'
  | 'staff'
  | 'branches';

const STATION_NAV: Array<{
  id: StationTab;
  label: string;
  group: string;
  icon: typeof LayoutDashboard;
  iconColor: string;
}> = [
  { id: 'overview', label: 'Station Overview', group: 'DESK OPERATIONS', icon: LayoutDashboard, iconColor: 'text-emerald-600 dark:text-emerald-400' },
  { id: 'parcels', label: 'Parcels & Handover', group: 'DESK OPERATIONS', icon: Package, iconColor: 'text-blue-600 dark:text-blue-400' },
  { id: 'scanner', label: 'QR / Barcode Desk', group: 'DESK OPERATIONS', icon: ScanLine, iconColor: 'text-amber-600 dark:text-amber-400' },
  { id: 'storage', label: 'Storage Bins & Racks', group: 'DESK OPERATIONS', icon: Boxes, iconColor: 'text-indigo-600 dark:text-indigo-400' },
  { id: 'exceptions', label: 'Damaged / Expired', group: 'MANAGEMENT', icon: AlertTriangle, iconColor: 'text-rose-600 dark:text-rose-400' },
  { id: 'settlements', label: 'Handling Ledger', group: 'MANAGEMENT', icon: DollarSign, iconColor: 'text-green-600 dark:text-green-400' },
  { id: 'staff', label: 'Station Clerks', group: 'MANAGEMENT', icon: Users, iconColor: 'text-purple-600 dark:text-purple-400' },
  { id: 'branches', label: 'Add Station Branch', group: 'MANAGEMENT', icon: MapPin, iconColor: 'text-cyan-600 dark:text-cyan-400' },
];

export function PickupStationDashboardPage() {
  const { stationId: routeStationId } = useParams<{ stationId?: string }>();
  const navigate = useNavigate();
  const {
    user,
    userProfile,
    isAdmin,
    pickupStations,
    pickupStationStaffRecords,
    logout,
    showToast,
  } = useMarketplace();
  const { confirmAction } = useConfirmAction();

  const [tab, setTab] = useState<StationTab>('overview');
  const [selectedStationId, setSelectedStationId] = useState<string>('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [labelShipment, setLabelShipment] = useState<Shipment | null>(null);

  // Scoped station data
  const [myOwnedStations, setMyOwnedStations] = useState<PickupStation[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [staffList, setStaffList] = useState<PickupStationStaff[]>([]);
  const [transactions, setTransactions] = useState<LogisticsTransaction[]>([]);
  const [exceptions, setExceptions] = useState<DeliveryException[]>([]);

  // Intake / Rack / OTP states
  const [binByShipment, setBinByShipment] = useState<Record<string, string>>({});
  const [otpByShipment, setOtpByShipment] = useState<Record<string, string>>({});
  const [busyShipId, setBusyShipId] = useState<string | null>(null);

  // Staff invite form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffUid, setStaffUid] = useState('');
  const [staffRole, setStaffRole] = useState<'station_manager' | 'station_clerk'>('station_clerk');

  // New branch form
  const [newStName, setNewStName] = useState('');
  const [newStCounty, setNewStCounty] = useState('Nairobi');
  const [newStTown, setNewStTown] = useState(KENYA_COUNTY_TOWNS['Nairobi']?.[0] || 'CBD / City Centre');
  const [newStPrice, setNewStPrice] = useState('0');
  const [newStAddress, setNewStAddress] = useState('');
  const [newStCapacity, setNewStCapacity] = useState('250');

  useEffect(() => {
    if (!user) {
      setMyOwnedStations([]);
      return;
    }
    const u1 = onSnapshot(
      query(collection(db, 'pickup_stations'), where('staffUids', 'array-contains', user.uid)),
      (snap) =>
        setMyOwnedStations(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PickupStation, 'id'>) }))
        ),
      () => {}
    );
    return () => u1();
  }, [user]);

  const manageableStations = useMemo(() => {
    const map = new Map<string, PickupStation>();
    for (const st of pickupStations) {
      if (isAdmin) map.set(st.id, st);
    }
    for (const st of myOwnedStations) map.set(st.id, st);
    if (user && !isAdmin) {
      for (const rec of pickupStationStaffRecords) {
        const matched = pickupStations.find((s) => s.id === rec.stationId);
        if (matched) map.set(matched.id, matched);
      }
      for (const st of pickupStations) {
        if (
          st.ownerUid === user.uid ||
          st.managerUid === user.uid ||
          st.staffUids?.includes(user.uid)
        ) {
          map.set(st.id, st);
        }
      }
    }
    return Array.from(map.values());
  }, [pickupStations, myOwnedStations, pickupStationStaffRecords, user, isAdmin]);

  const activeStation = useMemo(() => {
    const target = selectedStationId || routeStationId;
    if (target) {
      const m = manageableStations.find((s) => s.id === target);
      if (m) return m;
    }
    return manageableStations[0] || null;
  }, [manageableStations, routeStationId, selectedStationId]);

  const activeStaffRecord = useMemo(() => {
    if (!activeStation) return null;
    return (
      pickupStationStaffRecords.find(
        (s) => s.stationId === activeStation.id && s.status === 'active'
      ) || null
    );
  }, [activeStation, pickupStationStaffRecords]);

  const hasAccess = useMemo(
    () =>
      Boolean(
        user &&
          activeStation &&
          canOperateStation({
            userUid: user.uid,
            station: activeStation,
            stationStaff: activeStaffRecord,
            isPlatformAdmin: isAdmin,
          })
      ),
    [user, activeStation, activeStaffRecord, isAdmin]
  );

  useEffect(() => {
    if (!user || !activeStation || !hasAccess) {
      setShipments([]);
      setStaffList([]);
      setTransactions([]);
      setExceptions([]);
      return;
    }
    const stationId = activeStation.id;

    const uShip = onSnapshot(
      isAdmin
        ? query(collection(db, 'shipments'), where('pickupStationId', '==', stationId))
        : query(collection(db, 'shipments'), where('staffUids', 'array-contains', user.uid)),
      (snap) => {
        setShipments(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Shipment, 'id'>) }))
            .filter((s) => s.pickupStationId === stationId)
        );
      },
      () => {}
    );

    const uStaff = onSnapshot(
      isAdmin
        ? query(collection(db, 'pickup_station_staff'), where('stationId', '==', stationId))
        : query(collection(db, 'pickup_station_staff'), where('ownerUid', '==', activeStation.ownerUid)),
      (snap) => {
        setStaffList(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<PickupStationStaff, 'id'>) }))
            .filter((m) => m.stationId === stationId)
        );
      },
      () => {}
    );

    const uTx = onSnapshot(
      isAdmin
        ? query(collection(db, 'logistics_transactions'), where('stationId', '==', stationId))
        : query(collection(db, 'logistics_transactions'), where('recipientUid', '==', user.uid)),
      (snap) => {
        setTransactions(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsTransaction, 'id'>) }))
            .filter((tx) => tx.stationId === stationId)
        );
      },
      () => {}
    );

    const uExc = onSnapshot(
      isAdmin
        ? query(collection(db, 'delivery_exceptions'))
        : query(collection(db, 'delivery_exceptions'), where('raisedByUid', '==', user.uid)),
      (snap) => {
        const shipIds = new Set(shipments.map((s) => s.id));
        setExceptions(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryException, 'id'>) }))
            .filter((ex) => isAdmin || shipIds.has(ex.shipmentId) || ex.raisedByUid === user.uid)
        );
      },
      () => {}
    );

    return () => {
      uShip();
      uStaff();
      uTx();
      uExc();
    };
  }, [user, activeStation, hasAccess, isAdmin]);

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[13px] focus:outline-none focus:border-[#1DB954]';

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3">
          <MapPin className="w-8 h-8 mx-auto text-[#15803D] dark:text-[#9dfc03]" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Pickup Station Desk</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Sign in with your station manager or station clerk account.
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

  if (!activeStation || !hasAccess) {
    return (
      <div className="max-w-lg mx-auto px-4 py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3">
          <MapPin className="w-8 h-8 mx-auto text-[#15803D] dark:text-[#9dfc03]" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Pickup Station Desk</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Register a pickup collection hub or accept a station staff invitation to manage parcel intake and buyer OTP collection.
          </p>
          <Link
            to="/partner/register"
            className="inline-block px-5 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[13px]"
          >
            Register Pickup Station
          </Link>
        </div>
      </div>
    );
  }

  const incomingParcels = shipments.filter((s) =>
    ['assigned', 'picked_up', 'at_origin_hub', 'in_transit', 'intercounty_transfer', 'at_destination_hub', 'out_for_delivery'].includes(
      s.status
    )
  );
  const readyForCollection = shipments.filter((s) =>
    ['at_pickup_station', 'ready_for_collection'].includes(s.status)
  );
  const collectedParcels = shipments.filter((s) => s.status === 'collected');
  const nowMs = Date.now();
  const expiredParcels = readyForCollection.filter(
    (s) => s.collectionExpiresAtMs && s.collectionExpiresAtMs < nowMs
  );
  const returnedParcels = shipments.filter((s) => s.status === 'returned');

  const handleStationReceiveParcel = async (sh: Shipment) => {
    if (!sh.paymentVerified || !sh.releasedForFulfilment) {
      showToast('Payment pending: Cannot check in an unpaid shipment.', 'error');
      return;
    }
    const binCode = (binByShipment[sh.id] || sh.storageBinCode || `BIN-${activeStation.stationCode}-01`).trim();
    const ok = await confirmAction({
      title: 'Check In Parcel at Station',
      message: `Receive shipment ${sh.trackingNumber} into ${activeStation.name} (${binCode}) and mark Ready for Collection?`,
      confirmLabel: 'Check In Parcel',
    });
    if (!ok) return;
    setBusyShipId(sh.id);
    try {
      await recordShipmentCustodyTransfer({
        shipment: sh,
        handoverType: 'courier_to_station',
        scanMethod: 'manual',
        nextStatus: 'ready_for_collection',
        newCustodyType: 'station',
        toUid: user.uid,
        toName: `${activeStation.name} (${userProfile?.displayName || 'Station Desk'})`,
        locationLabel: `${activeStation.name}, ${activeStation.town}`,
        county: activeStation.county,
        storageBinCode: binCode,
        actorUid: user.uid,
        actorName: userProfile?.displayName || 'Station Manager',
        actorRole: 'pickup_station',
        stationCountDelta: 1,
      });
      showToast(`Checked in ${sh.trackingNumber} at Bin ${binCode} — Ready for Buyer Collection`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Station intake failed', 'error');
    } finally {
      setBusyShipId(null);
    }
  };

  const handleVerifyBuyerCollectionOtp = async (sh: Shipment) => {
    const code = (otpByShipment[sh.id] || '').trim();
    if (code.length < 4) {
      showToast('Enter the buyer 6-digit single-use collection OTP.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Verify Collection OTP & Release Parcel',
      message: `Verify OTP and release parcel ${sh.trackingNumber} as collected?`,
      confirmLabel: 'Verify & Release',
    });
    if (!ok) return;
    setBusyShipId(sh.id);
    try {
      await verifyDeliveryOtp({
        user,
        shipment: sh,
        verificationType: 'station_collection_otp',
        code,
        verifierName: userProfile?.displayName || activeStation.name,
        verifierRole: 'pickup_station',
      });
      setOtpByShipment((prev) => ({ ...prev, [sh.id]: '' }));
      showToast(`OTP Verified! ${sh.trackingNumber} collected.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'OTP verification failed', 'error');
    } finally {
      setBusyShipId(null);
    }
  };

  const handleInviteStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !staffEmail.trim()) return;
    const ok = await confirmAction({
      title: 'Add Station Staff Member',
      message: `Grant ${staffRole.replace(/_/g, ' ')} access at ${activeStation.name} to ${staffName.trim()} (${staffEmail.trim()})?`,
      confirmLabel: 'Add Staff',
    });
    if (!ok) return;
    try {
      await addStationStaffMember({
        station: {
          id: activeStation.id,
          name: activeStation.name,
          companyId: activeStation.companyId,
          ownerUid: activeStation.ownerUid,
        },
        memberName: staffName.trim(),
        memberEmail: staffEmail.trim(),
        memberUid: staffUid.trim() || undefined,
        roleId: staffRole,
        invitedByUid: user.uid,
      });
      setStaffName('');
      setStaffEmail('');
      setStaffUid('');
      showToast('Station staff member added');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add station clerk', 'error');
    }
  };

  const handleCreateBranchStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStName.trim() || !newStAddress.trim()) return;
    const ok = await confirmAction({
      title: 'Submit Station Branch',
      message: `Register pickup station branch "${newStName.trim()}" in ${newStTown}, ${newStCounty}?`,
      confirmLabel: 'Submit Branch',
    });
    if (!ok) return;
    try {
      const feeKES = Math.max(0, Math.round(Number(newStPrice) || 0));
      await savePickupStation(
        {
          companyId: activeStation.companyId,
          companyName: activeStation.companyName,
          ownerUid: user.uid,
          isIndependent: activeStation.isIndependent,
          name: newStName.trim(),
          stationCode: `STN-${Date.now().toString(36).toUpperCase().slice(-5)}`,
          county: newStCounty,
          town: newStTown.trim() || newStCounty,
          address: newStAddress.trim(),
          areaNote: newStAddress.trim().slice(0, 120),
          lat: 0,
          lng: 0,
          operatingHours: 'Mon–Sat 8:00 AM – 6:30 PM',
          feeKES,
          handlingFeeKES: 0,
          capacityParcels: Math.max(20, Number(newStCapacity) || 250),
          activeParcelsCount: 0,
          storageRacksCount: 8,
          managerUid: user.uid,
          managerName: userProfile?.displayName || 'Station Manager',
          staffUids: [user.uid],
          status: isAdmin ? 'approved' : 'pending',
          active: isAdmin,
        },
        { isAdmin }
      );
      setNewStName('');
      setNewStAddress('');
      showToast(isAdmin ? 'Station branch created & active' : 'Station branch submitted — Pending Admin Approval');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not create station branch', 'error');
    }
  };

  return (
    <WpPortalShell
      portalTitle="Pickup Station"
      portalBadgeText="PS"
      navItems={STATION_NAV.map((n) => ({
        ...n,
        badge: n.id === 'parcels' ? readyForCollection.length : undefined,
      }))}
      activeTab={tab}
      onSelectTab={(id) => setTab(id as StationTab)}
      userDisplayName={userProfile?.displayName || activeStation.name}
      userEmail={user.email || ''}
      roleLabel={`Station · ${activeStation.stationCode}`}
      dashboardKey="station"
      dashboardEntityId={activeStation.id}
      userAvatarUrl={activeStation.logoUrl}
      onAvatarUpdated={async (url) => {
        try {
          await updateDoc(doc(db, 'pickup_stations', activeStation.id), {
            logoUrl: url,
            updatedAt: serverTimestamp(),
          });
        } catch {
          showToast('Station logo saved for this browser.', 'info');
        }
      }}
      onLogout={async () => {
        await logout();
        navigate('/');
      }}
      headerExtra={
        <div className="flex items-center gap-2">
          {manageableStations.length > 1 && (
            <select
              aria-label="Select pickup station"
              value={activeStation.id}
              onChange={(e) => setSelectedStationId(e.target.value)}
              className="h-9 px-2.5 border border-[#171717]/70 dark:border-white/25 rounded-[8px] bg-[#F3F5F2] dark:bg-[#222222] text-[#171717] dark:text-white text-[12px] font-medium"
            >
              {manageableStations.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="px-3 h-9 rounded-[8px] bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] font-bold text-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Scan Intake</span>
          </button>
        </div>
      }
      sidebarTopSlot={
        <div className="space-y-0.5">
          <div className="text-xs font-bold truncate text-[#1D2327] dark:text-white">
            {activeStation.name}
          </div>
          <div className="text-[10.5px] font-mono text-[#646970] dark:text-white/60 truncate">
            {activeStation.stationCode} · {activeStation.town}
          </div>
        </div>
      }
    >
      <SeoHead
        title={`${activeStation.name} · Pickup Station Desk | Bonlee`}
        description="Bonlee pickup station parcel receiving, storage bin inventory, buyer OTP collection verification, and settlements."
      />

      <div className="max-w-6xl mx-auto space-y-4">
        <WpPageHeader
          title={activeStation.name}
          description={`${activeStation.address}, ${activeStation.town}, ${activeStation.county} · ${activeStation.activeParcelsCount}/${activeStation.capacityParcels} Parcels · No collection fee (prepaid)`}
          secondaryActions={
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11.5px] px-2 py-0.5 rounded bg-[#F0F0F1] dark:bg-[#26292C] text-[#1D2327] dark:text-white border border-[#C3C4C7] dark:border-white/15">
                {activeStation.stationCode}
              </span>
              <AccountBadges roleKind="logistics" status={activeStation.status} />
            </div>
          }
        />

        <div className="space-y-4">
          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 items-stretch">
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Incoming Parcels</p>
                  <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {incomingParcels.length}
                  </p>
                </div>
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Ready for Collection</p>
                  <p className="text-xl font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                    {readyForCollection.length}
                  </p>
                </div>
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Collected by Buyers</p>
                  <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {collectedParcels.length}
                  </p>
                </div>
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Expired Hold (&gt;7d)</p>
                  <p className="text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                    {expiredParcels.length}
                  </p>
                </div>
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5">
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Returned</p>
                  <p className="text-xl font-bold text-red-600 dark:text-red-400 tabular-nums">
                    {returnedParcels.length}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="text-slate-600 dark:text-[#B3B3B3]">
                  Open <strong className="text-slate-900 dark:text-white">Parcels &amp; Handover</strong> to receive couriers into storage racks and verify buyer single-use collection OTPs. Zero buyer PII is exposed.
                </span>
                <button
                  type="button"
                  onClick={() => setTab('parcels')}
                  className="px-3.5 py-1.5 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12px]"
                >
                  Open Parcel Desk
                </button>
              </div>
            </div>
          )}

          {tab === 'parcels' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px]">
              <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
                Station Shipments ({shipments.length}) — Parcel Custody &amp; Collection OTP
              </h2>
              {shipments.length === 0 ? (
                <p className="text-slate-500 dark:text-[#B3B3B3]">
                  No shipments routed to {activeStation.name} yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {shipments.map((sh) => {
                    const locked = !sh.paymentVerified || !sh.releasedForFulfilment;
                    const atStation = ['at_pickup_station', 'ready_for_collection'].includes(sh.status);
                    const canReceive =
                      !locked &&
                      !['collected', 'returned', 'cancelled', 'at_pickup_station', 'ready_for_collection'].includes(
                        sh.status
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
                              Carrier: {sh.assignedCompanyName}
                              {sh.assignedCourierName ? ` · Courier: ${sh.assignedCourierName}` : ''}
                              {sh.storageBinCode ? ` · Bin: ${sh.storageBinCode}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {locked && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-bold">
                                <Lock className="w-3 h-3" /> Awaiting Payment
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[11px] font-bold uppercase text-[#15803D] dark:text-[#1DB954]">
                              {sh.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {canReceive && (
                            <>
                              <input
                                type="text"
                                value={binByShipment[sh.id] ?? sh.storageBinCode ?? ''}
                                onChange={(e) =>
                                  setBinByShipment((prev) => ({ ...prev, [sh.id]: e.target.value.toUpperCase() }))
                                }
                                placeholder="Assign Rack/Bin (e.g. RACK-A2)"
                                className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[12px] font-mono"
                              />
                              <button
                                type="button"
                                disabled={busyShipId === sh.id}
                                onClick={() => handleStationReceiveParcel(sh)}
                                className="px-3 h-8 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12px] inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{busyShipId === sh.id ? 'Checking In...' : 'Check In at Station'}</span>
                              </button>
                            </>
                          )}

                          {atStation && !locked && (
                            <>
                              <input
                                type="text"
                                maxLength={8}
                                value={otpByShipment[sh.id] || ''}
                                onChange={(e) =>
                                  setOtpByShipment((prev) => ({ ...prev, [sh.id]: e.target.value }))
                                }
                                placeholder="Buyer 6-digit Collection OTP"
                                className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[12px] font-mono"
                              />
                              <button
                                type="button"
                                disabled={busyShipId === sh.id}
                                onClick={() => handleVerifyBuyerCollectionOtp(sh)}
                                className="px-3 h-8 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[12px] inline-flex items-center gap-1"
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>{busyShipId === sh.id ? 'Verifying...' : 'Verify OTP & Release'}</span>
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => setLabelShipment(sh)}
                            className="px-2.5 h-8 rounded-[6px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-[12px] font-semibold inline-flex items-center gap-1"
                          >
                            <QrCode className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                            <span>Waybill</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'scanner' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-5 space-y-3 text-[13px]">
              <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
                Station Barcode &amp; QR Custody Scanner
              </h2>
              <p className="text-slate-600 dark:text-[#B3B3B3]">
                Scan incoming parcels from couriers directly into your station storage bins. Works offline with automatic sync.
              </p>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[13px] inline-flex items-center gap-1.5"
              >
                <ScanLine className="w-4 h-4" />
                <span>Open Station Scanner</span>
              </button>
            </div>
          )}

          {tab === 'storage' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px]">
              <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
                Storage Racks &amp; Active Shelf Occupancy ({readyForCollection.length} parcels held)
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-stretch">
                {Array.from({ length: Math.min(24, Math.max(4, activeStation.storageRacksCount || 8)) }).map(
                  (_, idx) => {
                    const rackCode = `RACK-${String.fromCharCode(65 + idx)}`;
                    const heldHere = readyForCollection.filter((s) =>
                      (s.storageBinCode || '').toUpperCase().includes(rackCode)
                    );
                    return (
                      <div
                        key={rackCode}
                        className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10"
                      >
                        <p className="font-mono font-bold text-slate-900 dark:text-white">{rackCode}</p>
                        <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] mt-1">
                          {heldHere.length} parcel(s) assigned
                        </p>
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          )}

          {tab === 'exceptions' && (
            <ExceptionCenterPanel
              exceptions={exceptions}
              shipments={shipments}
              actorUid={user.uid}
              actorName={userProfile?.displayName || activeStation.name}
              actorRole="pickup_station"
              isAdmin={isAdmin}
              onNotify={showToast}
            />
          )}

          {tab === 'settlements' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px]">
              <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
                Station Handling Fee Ledger ({transactions.length})
              </h2>
              {transactions.length === 0 ? (
                <p className="text-slate-500 dark:text-[#B3B3B3]">
                  Station handling commissions appear automatically per order routed to this station.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {transactions.map((tx) => (
                    <div key={tx.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono font-semibold text-slate-900 dark:text-white">
                          {tx.trackingNumber}
                        </p>
                        <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                          {tx.txType.replace(/_/g, ' ')} · Status: {tx.status}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums text-[#15803D] dark:text-[#1DB954]">
                        +{formatKES(tx.netKES)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'staff' && (
            <div className="space-y-4 text-[13px]">
              <form
                onSubmit={handleInviteStaff}
                className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
              >
                <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white">
                  Add Station Clerk or Manager
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="Full Name"
                    className={inputClass}
                  />
                  <input
                    type="email"
                    required
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="Staff Email"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={staffUid}
                    onChange={(e) => setStaffUid(e.target.value)}
                    placeholder="User UID (optional — activates immediately)"
                    className={inputClass}
                  />
                  <select
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value as 'station_manager' | 'station_clerk')}
                    className={inputClass}
                  >
                    <option value="station_clerk">Station Clerk</option>
                    <option value="station_manager">Station Manager</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12.5px] inline-flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Station Staff</span>
                </button>
              </form>

              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-2">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  Station Team ({staffList.length})
                </h3>
                {staffList.map((m) => (
                  <div key={m.id} className="py-2 flex items-center justify-between gap-2 border-t border-slate-200 dark:border-white/10">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {m.memberName} ({m.roleLabel})
                      </p>
                      <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                        {m.memberEmail} · Status: {m.status}
                      </p>
                    </div>
                    {m.memberUid !== activeStation.ownerUid && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: 'Remove Station Staff',
                            message: `Remove ${m.memberName} (${m.roleLabel}) from ${activeStation.name}?`,
                            confirmLabel: 'Remove Staff',
                            destructive: true,
                          });
                          if (!ok) return;
                          await removeStationStaffMember(m.id);
                          showToast(`Removed ${m.memberName}`, 'info');
                        }}
                        className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 rounded"
                        aria-label="Remove staff member"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'branches' && (
            <form
              onSubmit={handleCreateBranchStation}
              className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px]"
            >
              <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white">
                Register Additional Pickup Station Location
              </h2>
              <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                New station branches remain Pending until verified by Bonlee Admin.
              </p>
              {pickupStations.some((s) => s.active !== false && s.status === 'approved') && (
                <PresetPickupAddressPicker
                  stations={pickupStations}
                  selectedStationId=""
                  onSelectStation={(st) => {
                    if (st) {
                      setNewStCounty(st.county);
                      setNewStTown(st.town);
                      setNewStName(st.name);
                      setNewStPrice(String(Math.max(0, Number(st.feeKES) || 0)));
                      setNewStAddress(st.address);
                    }
                  }}
                  title="Pre-fill from Preset Pickup Address (Optional)"
                  subtitle="Pick an existing approved station address to pre-fill location and shipping price."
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
                    value={newStCounty}
                    onChange={(e) => {
                      const c = e.target.value;
                      setNewStCounty(c);
                      setNewStTown(KENYA_COUNTY_TOWNS[c]?.[0] || c);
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
                    required
                    value={newStTown}
                    onChange={(e) => setNewStTown(e.target.value)}
                    className={inputClass}
                  >
                    {!(KENYA_COUNTY_TOWNS[newStCounty] || []).includes(newStTown) && newStTown.trim() && (
                      <option value={newStTown}>{newStTown}</option>
                    )}
                    {(KENYA_COUNTY_TOWNS[newStCounty] || [newStCounty]).map((t) => (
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
                    value={newStName}
                    onChange={(e) => setNewStName(e.target.value)}
                    placeholder="Station Branch Name"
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
                    value={newStPrice}
                    onChange={(e) => setNewStPrice(e.target.value)}
                    placeholder="0 = default rate"
                    className={`${inputClass} tabular-nums`}
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#15803D] dark:text-[#1DB954]">
                No collection fee (prepaid) — shipping price above is paid online at checkout.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={newStAddress}
                  onChange={(e) => setNewStAddress(e.target.value)}
                  placeholder="Street / Shop #"
                  className={inputClass}
                />
                <input
                  type="number"
                  min={20}
                  value={newStCapacity}
                  onChange={(e) => setNewStCapacity(e.target.value)}
                  placeholder="Capacity Parcels"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12.5px]"
              >
                Submit Station Branch
              </button>
            </form>
          )}
        </div>
      </div>

      {labelShipment && (
        <ParcelLabelModal shipment={labelShipment} onClose={() => setLabelShipment(null)} />
      )}

      {scannerOpen && (
        <QrBarcodeScannerModal
          shipments={shipments}
          actorUid={user.uid}
          actorName={userProfile?.displayName || activeStation.name}
          actorRole="pickup_station"
          actorOrgName={activeStation.name}
          defaultScanType="station_in"
          onClose={() => setScannerOpen(false)}
          onScanComplete={(msg) => showToast(msg)}
        />
      )}
    </WpPortalShell>
  );
}
