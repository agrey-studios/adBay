import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  FileCheck,
  History,
  LayoutDashboard,
  MapPin,
  Navigation,
  QrCode,
  ShieldCheck,
  Truck,
  Upload,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db, uploadMarketplaceFile } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { KENYA_COUNTIES, KENYA_COUNTY_TOWNS } from '../data/kenyaLocations';
import {
  registerPartnerApplication,
  saveCourierDocument,
  saveCourierProfile,
  submitRealDeviceGpsCheckin,
  updateCourierOnlineStatus,
} from '../services/logisticsService';
import type {
  CourierDocument,
  GpsTrackingRecord,
  LogisticsNotification,
  LogisticsTransaction,
  Shipment,
  ShipmentAssignment,
  VerificationDocType,
} from '../types/logistics';
import type { VehicleKind } from '../types/marketplace';
import { SeoHead } from '../components/common/SeoHead';
import { AccountBadges } from '../components/common/AccountBadges';
import { WpPortalShell } from '../components/layout/WpPortalShell';
import { WpPageHeader } from '../components/admin/WpDataTable';
import { CourierEngineTasksPanel } from '../components/logistics/CourierEngineTasksPanel';
import { QrBarcodeScannerModal } from '../components/logistics/QrBarcodeScannerModal';
import { formatKES, getVehicleTypeLabel } from '../utils/format';

type CourierTab =
  | 'overview'
  | 'tasks'
  | 'scanner'
  | 'gps'
  | 'history'
  | 'earnings'
  | 'notifications'
  | 'verification';

const COURIER_NAV: Array<{
  id: CourierTab;
  label: string;
  group: string;
  icon: typeof LayoutDashboard;
  iconColor: string;
}> = [
  { id: 'overview', label: 'Overview', group: 'DELIVERY WORKSPACE', icon: LayoutDashboard, iconColor: 'text-emerald-600 dark:text-emerald-400' },
  { id: 'tasks', label: 'Jobs & Tasks', group: 'DELIVERY WORKSPACE', icon: ClipboardList, iconColor: 'text-blue-600 dark:text-blue-400' },
  { id: 'scanner', label: 'QR / Barcode Scan', group: 'DELIVERY WORKSPACE', icon: QrCode, iconColor: 'text-amber-600 dark:text-amber-400' },
  { id: 'gps', label: 'Live GPS Check-in', group: 'DELIVERY WORKSPACE', icon: Navigation, iconColor: 'text-cyan-600 dark:text-cyan-400' },
  { id: 'history', label: 'Shipment History', group: 'LEDGER & COMPLIANCE', icon: History, iconColor: 'text-indigo-600 dark:text-indigo-400' },
  { id: 'earnings', label: 'Earnings', group: 'LEDGER & COMPLIANCE', icon: DollarSign, iconColor: 'text-green-600 dark:text-green-400' },
  { id: 'notifications', label: 'Alerts', group: 'LEDGER & COMPLIANCE', icon: Bell, iconColor: 'text-rose-600 dark:text-rose-400' },
  { id: 'verification', label: 'Profile & KYC Docs', group: 'LEDGER & COMPLIANCE', icon: FileCheck, iconColor: 'text-violet-600 dark:text-violet-400' },
];

export function CourierDashboardPage() {
  const navigate = useNavigate();
  const { user, userProfile, myCourierProfile, isAdmin, openBecomePartnerModal, logout, showToast } = useMarketplace();
  const { confirmAction } = useConfirmAction();
  const [tab, setTab] = useState<CourierTab>('overview');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [checkingInGps, setCheckingInGps] = useState(false);

  // Scoped datasets
  const [assignments, setAssignments] = useState<ShipmentAssignment[]>([]);
  const [offeredAssignments, setOfferedAssignments] = useState<ShipmentAssignment[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [transactions, setTransactions] = useState<LogisticsTransaction[]>([]);
  const [notifications, setNotifications] = useState<LogisticsNotification[]>([]);
  const [documents, setDocuments] = useState<CourierDocument[]>([]);
  const [gpsRecords, setGpsRecords] = useState<GpsTrackingRecord[]>([]);

  // Quick independent courier application form
  const [appFullName, setAppFullName] = useState('');
  const [appPhone, setAppPhone] = useState('');
  const [appCounty, setAppCounty] = useState('Nairobi');
  const [appTown, setAppTown] = useState('CBD / City Centre');
  const [appVehicle, setAppVehicle] = useState<VehicleKind>('boda');
  const [appPlate, setAppPlate] = useState('');
  const [appLicense, setAppLicense] = useState('');
  const [appIdLast4, setAppIdLast4] = useState('');
  const [submittingApp, setSubmittingApp] = useState(false);

  // Verification doc upload
  const [docType, setDocType] = useState<VerificationDocType>('driving_license');
  const [docLabel, setDocLabel] = useState('Driving License / NTSA PSV');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Vehicle update
  const [editVehicle, setEditVehicle] = useState<VehicleKind>('boda');
  const [editPlate, setEditPlate] = useState('');
  const [editCounty, setEditCounty] = useState('Nairobi');
  const [editTown, setEditTown] = useState('CBD / City Centre');

  useEffect(() => {
    if (myCourierProfile) {
      setEditVehicle(myCourierProfile.vehicleType);
      setEditPlate(myCourierProfile.vehiclePlate || '');
      setEditCounty(myCourierProfile.homeCounty);
      setEditTown(myCourierProfile.homeTown);
    } else if (user) {
      setAppFullName(userProfile?.displayName || user.displayName || '');
      setAppPhone(userProfile?.phone || '');
    }
  }, [myCourierProfile, user, userProfile]);

  useEffect(() => {
    if (!user) {
      setAssignments([]);
      setOfferedAssignments([]);
      setShipments([]);
      setTransactions([]);
      setNotifications([]);
      setDocuments([]);
      setGpsRecords([]);
      return;
    }

    const uAss = onSnapshot(
      query(collection(db, 'shipment_assignments'), where('courierUid', '==', user.uid)),
      (snap) =>
        setAssignments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShipmentAssignment, 'id'>) }))),
      () => {}
    );

    const uOff =
      myCourierProfile?.status === 'approved'
        ? onSnapshot(
            query(collection(db, 'shipment_assignments'), where('status', '==', 'offered')),
            (snap) =>
              setOfferedAssignments(
                snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShipmentAssignment, 'id'>) }))
              ),
            () => {}
          )
        : () => {};

    const uShip = onSnapshot(
      query(collection(db, 'shipments'), where('assignedCourierUid', '==', user.uid)),
      (snap) =>
        setShipments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Shipment, 'id'>) }))),
      () => {}
    );

    const uTx = onSnapshot(
      query(collection(db, 'logistics_transactions'), where('recipientUid', '==', user.uid)),
      (snap) =>
        setTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsTransaction, 'id'>) }))
        ),
      () => {}
    );

    const uNotif = onSnapshot(
      query(collection(db, 'logistics_notifications'), where('recipientUid', '==', user.uid)),
      (snap) =>
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsNotification, 'id'>) }))
        ),
      () => {}
    );

    const uDocs = onSnapshot(
      query(collection(db, 'courier_documents'), where('userId', '==', user.uid)),
      (snap) =>
        setDocuments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourierDocument, 'id'>) }))
        ),
      () => {}
    );

    const uGps = onSnapshot(
      query(collection(db, 'gps_tracking_records'), where('courierUid', '==', user.uid)),
      (snap) =>
        setGpsRecords(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GpsTrackingRecord, 'id'>) }))
        ),
      () => {}
    );

    return () => {
      uAss();
      uOff();
      uShip();
      uTx();
      uNotif();
      uDocs();
      uGps();
    };
  }, [user, myCourierProfile?.status]);

  const mergedAssignments = useMemo(() => {
    const map = new Map<string, ShipmentAssignment>();
    for (const a of offeredAssignments) map.set(a.id, a);
    for (const a of assignments) map.set(a.id, a);
    return Array.from(map.values());
  }, [assignments, offeredAssignments]);

  const validGpsRecords = useMemo(
    () =>
      gpsRecords
        .filter(
          (g) =>
            g.source === 'device_geolocation' &&
            typeof g.lat === 'number' &&
            typeof g.lng === 'number' &&
            Number.isFinite(g.lat) &&
            Number.isFinite(g.lng) &&
            !(g.lat === 0 && g.lng === 0)
        )
        .sort((a, b) => (b.recordedAtMs || 0) - (a.recordedAtMs || 0)),
    [gpsRecords]
  );

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[13px] focus:outline-none focus:border-[#1DB954]';

  if (!user) {
    return (
      <div className="w-full sm:max-w-md sm:mx-auto px-1.5 sm:px-4 py-8 sm:py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3">
          <Truck className="w-8 h-8 mx-auto text-[#15803D] dark:text-[#9dfc03]" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Independent Courier Portal</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Sign in to apply or manage assigned pickups, barcode scans, live GPS check-ins, and earnings.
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

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appFullName.trim() || !appPhone.trim()) return;
    const ok = await confirmAction({
      title: 'Submit Courier Application',
      message: `Submit independent courier application for ${appFullName.trim()} (${appVehicle}, ${appTown}, ${appCounty})?`,
      confirmLabel: 'Submit Application',
    });
    if (!ok) return;
    setSubmittingApp(true);
    try {
      await registerPartnerApplication({
        applicantUid: user.uid,
        applicantEmail: user.email || '',
        applicantName: appFullName.trim(),
        orgType: 'independent_courier',
        companyName: `${appFullName.trim()} Courier`,
        businessAddress: `${appTown}, ${appCounty}`,
        county: appCounty,
        town: appTown.trim() || appCounty,
        phone: appPhone.trim(),
        vehicleType: appVehicle,
        vehiclePlate: appPlate.trim().toUpperCase(),
        licenseNumber: appLicense.trim(),
        nationalIdLast4: appIdLast4.trim().slice(-4),
      });
      showToast('Independent courier application submitted — Pending Admin Approval');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Application failed', 'error');
    } finally {
      setSubmittingApp(false);
    }
  };

  if (!myCourierProfile && !isAdmin) {
    return (
      <div className="w-full sm:max-w-lg sm:mx-auto px-1.5 sm:px-4 py-8 sm:py-12">
        <SeoHead title="Become a Courier | Bonlee" description="Apply as a courier partner across Kenya on Bonlee." />
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-6 text-center space-y-4">
          <ShieldCheck className="w-10 h-10 text-[#15803D] dark:text-[#9dfc03] mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Courier Partner Applications
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Only Bonlee administrators register courier accounts directly. Submit your application through the guided Sell on Bonlee form.
          </p>
          <button
            type="button"
            onClick={() => openBecomePartnerModal('courier')}
            className="inline-flex items-center justify-center px-5 py-2.5 bg-[#9dfc03] hover:bg-[#8de600] text-[#171717] text-[13px] font-bold rounded-full cursor-pointer"
          >
            Sell on Bonlee
          </button>
        </div>
      </div>
    );
  }

  if (!myCourierProfile) {
    return (
      <div className="w-full sm:max-w-2xl sm:mx-auto px-1.5 sm:px-4 py-4 sm:py-8 space-y-4">
        <SeoHead title="Register Courier (Admin) | Bonlee" description="Register an independent boda boda, van, or rider courier across Kenya on Bonlee." />
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-5 space-y-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Register Independent Courier (Admin)
            </h1>
            <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
              Only administrators can register courier accounts directly.
            </p>
          </div>
          <form onSubmit={handleSubmitApplication} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
            <input
              type="text"
              required
              value={appFullName}
              onChange={(e) => setAppFullName(e.target.value)}
              placeholder="Full Legal Name"
              className={inputClass}
            />
            <input
              type="tel"
              required
              value={appPhone}
              onChange={(e) => setAppPhone(e.target.value)}
              placeholder="Phone (e.g. 0712345678)"
              className={inputClass}
            />
            <select
              aria-label="Home County"
              value={appCounty}
              onChange={(e) => {
                const c = e.target.value;
                setAppCounty(c);
                setAppTown(KENYA_COUNTY_TOWNS[c]?.[0] || c);
              }}
              className={inputClass}
            >
              {KENYA_COUNTIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={appTown}
              onChange={(e) => setAppTown(e.target.value)}
              placeholder="Home Town / Area"
              className={inputClass}
            />
            <select
              aria-label="Vehicle Type"
              value={appVehicle}
              onChange={(e) => setAppVehicle(e.target.value as VehicleKind)}
              className={inputClass}
            >
              <option value="boda">Boda Boda</option>
              <option value="motorbike">Motorbike</option>
              <option value="van">Delivery Van</option>
              <option value="pickup">Pickup Truck</option>
              <option value="truck">Cargo Truck</option>
              <option value="bicycle">Bicycle</option>
            </select>
            <input
              type="text"
              value={appPlate}
              onChange={(e) => setAppPlate(e.target.value.toUpperCase())}
              placeholder="Plate Number (e.g. KMFD 412B)"
              className={inputClass}
            />
            <input
              type="text"
              value={appLicense}
              onChange={(e) => setAppLicense(e.target.value)}
              placeholder="Driving License Ref"
              className={inputClass}
            />
            <input
              type="text"
              maxLength={4}
              value={appIdLast4}
              onChange={(e) => setAppIdLast4(e.target.value)}
              placeholder="National ID Last 4 Digits"
              className={inputClass}
            />
            <button
              type="submit"
              disabled={submittingApp}
              className="sm:col-span-2 py-2.5 rounded-[6px] bg-[#9dfc03] hover:bg-[#8de600] text-[#0F172A] font-bold text-[13px]"
            >
              {submittingApp ? 'Submitting Application...' : 'Submit Courier Application'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isCourierApproved = myCourierProfile.status === 'approved';
  const activeShipments = shipments.filter(
    (s) => !['delivered', 'collected', 'returned', 'cancelled'].includes(s.status)
  );
  const completedShipments = shipments.filter((s) =>
    ['delivered', 'collected'].includes(s.status)
  );
  const totalEarnedKES = transactions
    .filter((t) => t.status === 'eligible' || t.status === 'settled')
    .reduce((s, t) => s + (t.netKES || 0), 0);

  const handleToggleOnline = async () => {
    if (!isCourierApproved) {
      showToast('Admin approval is required before going online for jobs.', 'error');
      return;
    }
    const nextOnline = !myCourierProfile.online;
    const ok = await confirmAction({
      title: nextOnline ? 'Go Online for Dispatch' : 'Go Offline',
      message: nextOnline
        ? 'Switch your courier status to ONLINE to receive dispatch offers?'
        : 'Switch your courier status to OFFLINE and pause new offers?',
      confirmLabel: nextOnline ? 'Go Online' : 'Go Offline',
    });
    if (!ok) return;
    setTogglingOnline(true);
    try {
      await updateCourierOnlineStatus({
        courierId: myCourierProfile.id,
        online: nextOnline,
      });
      showToast(nextOnline ? 'You are now ONLINE for delivery dispatch' : 'You are now OFFLINE');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to toggle online status', 'error');
    } finally {
      setTogglingOnline(false);
    }
  };

  const handleStandaloneGpsCheckin = async () => {
    const target = activeShipments[0];
    if (!target) {
      showToast('Accept or pick up an active shipment first to link a device GPS check-in.', 'info');
      return;
    }
    const ok = await confirmAction({
      title: 'Log Device GPS Check-In',
      message: `Record your current hardware GPS position on shipment ${target.trackingNumber}?`,
      confirmLabel: 'Log GPS Fix',
    });
    if (!ok) return;
    setCheckingInGps(true);
    try {
      const rec = await submitRealDeviceGpsCheckin({
        user,
        shipment: target,
        courierId: myCourierProfile.id,
      });
      showToast(`Real hardware GPS logged: ${rec.lat.toFixed(5)}, ${rec.lng.toFixed(5)}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'GPS check-in failed', 'error');
    } finally {
      setCheckingInGps(false);
    }
  };

  const handleUploadKycDoc = async (file: File | null) => {
    if (!file) return;
    const ok = await confirmAction({
      title: 'Upload KYC Document',
      message: `Upload "${file.name}" (${docLabel.trim() || docType.replace(/_/g, ' ')}) for admin verification?`,
      confirmLabel: 'Upload Document',
    });
    if (!ok) return;
    setUploadingDoc(true);
    try {
      const fileUrl = await uploadMarketplaceFile(`couriers/${user.uid}`, file);
      await saveCourierDocument({
        userId: user.uid,
        courierId: myCourierProfile.id,
        docType,
        label: docLabel.trim() || docType.replace(/_/g, ' '),
        fileUrl,
      });
      showToast('KYC verification document uploaded — awaiting admin review');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleUpdateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await confirmAction({
      title: 'Update Courier Profile',
      message: `Save vehicle (${editVehicle}) and operating zone (${editTown}, ${editCounty}) updates?`,
      confirmLabel: 'Save Profile',
    });
    if (!ok) return;
    try {
      await saveCourierProfile(
        {
          ...myCourierProfile,
          id: myCourierProfile.id,
          vehicleType: editVehicle,
          vehiclePlate: editPlate.trim().toUpperCase(),
          homeCounty: editCounty,
          homeTown: editTown.trim() || editCounty,
        },
        { isAdmin }
      );
      showToast(
        isAdmin
          ? 'Courier profile updated'
          : 'Courier profile saved — Pending Admin Approval'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const hasValidProfileGps =
    typeof myCourierProfile.lastGpsLat === 'number' &&
    typeof myCourierProfile.lastGpsLng === 'number' &&
    Number.isFinite(myCourierProfile.lastGpsLat) &&
    Number.isFinite(myCourierProfile.lastGpsLng) &&
    !(myCourierProfile.lastGpsLat === 0 && myCourierProfile.lastGpsLng === 0);

  return (
    <WpPortalShell
      portalTitle="Courier Dashboard"
      portalBadgeText="CR"
      navItems={COURIER_NAV.map((n) => ({
        ...n,
        badge: n.id === 'tasks' ? offeredAssignments.length : undefined,
      }))}
      activeTab={tab}
      onSelectTab={(id) => setTab(id as CourierTab)}
      userDisplayName={myCourierProfile.fullName}
      userEmail={user.email || ''}
      roleLabel={myCourierProfile.online ? 'Courier · ONLINE' : 'Courier · OFFLINE'}
      dashboardKey="courier"
      dashboardEntityId={myCourierProfile.id}
      userAvatarUrl={myCourierProfile.photoUrl}
      onAvatarUpdated={async (url) => {
        try {
          await updateDoc(doc(db, 'couriers', myCourierProfile.id), {
            photoUrl: url,
            updatedAt: serverTimestamp(),
          });
        } catch {
          showToast('Courier photo saved for this browser.', 'info');
        }
      }}
      onLogout={async () => {
        await logout();
        navigate('/');
      }}
      headerExtra={
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={togglingOnline || !isCourierApproved}
            onClick={handleToggleOnline}
            className={`px-3 h-9 rounded-[8px] font-bold text-[12px] disabled:opacity-50 transition-colors cursor-pointer ${
              myCourierProfile.online
                ? 'border border-[#171717]/60 bg-[#F3F5F2] hover:bg-[#E7EBE5] text-[#171717] dark:border-white/25 dark:bg-[#222222] dark:text-white'
                : 'bg-[#9DFC03] hover:bg-[#8de600] text-[#171717]'
            }`}
          >
            {togglingOnline
              ? 'Updating...'
              : myCourierProfile.online
                ? 'Go Offline'
                : 'Go Online'}
          </button>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="px-3 h-9 rounded-[8px] border border-[#171717]/70 dark:border-white/25 bg-[#F3F5F2] hover:bg-[#E7EBE5] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-[#171717] dark:text-white font-semibold text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="hidden sm:inline">Scan Parcel</span>
          </button>
        </div>
      }
      sidebarTopSlot={
        <div className="space-y-1">
          <div className="text-xs font-bold truncate text-[#1D2327] dark:text-white">
            {myCourierProfile.fullName}
          </div>
          <div className="text-[10.5px] text-[#646970] dark:text-white/60 truncate">
            {getVehicleTypeLabel(myCourierProfile.vehicleType)}
            {myCourierProfile.vehiclePlate ? ` · ${myCourierProfile.vehiclePlate}` : ''}
          </div>
        </div>
      }
    >
      <SeoHead
        title={`${myCourierProfile.fullName} · Courier Portal | Bonlee`}
        description="Mobile-first independent courier portal for pickup tasks, QR scanning, hardware GPS check-ins, OTP delivery, and earnings."
      />

      <div className="max-w-6xl mx-auto space-y-4">
        <WpPageHeader
          title={myCourierProfile.fullName}
          description={`${getVehicleTypeLabel(myCourierProfile.vehicleType)}${myCourierProfile.vehiclePlate ? ` · ${myCourierProfile.vehiclePlate}` : ''} · ${myCourierProfile.homeTown}, ${myCourierProfile.homeCounty}`}
          secondaryActions={
            <div className="flex items-center gap-2">
              <AccountBadges roleKind="courier" status={myCourierProfile.status} />
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                  myCourierProfile.online
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-[#1DB954]/20 dark:text-[#1DB954]'
                    : 'bg-slate-200 text-slate-700 dark:bg-[#242424] dark:text-[#B3B3B3]'
                }`}
              >
                {myCourierProfile.online ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
          }
        />

        {!isCourierApproved && (
          <div className="p-3 rounded-[4px] bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-[12.5px] text-amber-900 dark:text-amber-200">
            Your courier profile is currently <strong>{myCourierProfile.status.toUpperCase()}</strong>. Dispatch jobs and online availability unlock once approved by Bonlee Admin.
          </div>
        )}

        <div className="space-y-4">
          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-stretch">
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4">
                  <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Active Tasks</p>
                  <p className="text-xl font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                    {activeShipments.length}
                  </p>
                </div>
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4">
                  <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Open Dispatch Offers</p>
                  <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {offeredAssignments.length}
                  </p>
                </div>
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4">
                  <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Completed Deliveries</p>
                  <p className="text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {completedShipments.length}
                  </p>
                </div>
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4">
                  <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">Eligible Earnings</p>
                  <p className="text-xl font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                    {formatKES(totalEarnedKES)}
                  </p>
                </div>
              </div>

              <CourierEngineTasksPanel
                mode="tasks"
                user={user}
                courierId={myCourierProfile.id}
                courierName={myCourierProfile.fullName}
                assignments={mergedAssignments}
                shipments={shipments}
                transactions={transactions}
                notifications={notifications}
                showToast={showToast}
              />
            </div>
          )}

          {(tab === 'tasks' || tab === 'history' || tab === 'earnings' || tab === 'notifications') && (
            <CourierEngineTasksPanel
              mode={tab}
              user={user}
              courierId={myCourierProfile.id}
              courierName={myCourierProfile.fullName}
              assignments={mergedAssignments}
              shipments={shipments}
              transactions={transactions}
              notifications={notifications}
              showToast={showToast}
            />
          )}

          {tab === 'scanner' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-5 space-y-3 text-[13px]">
              <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#15803D] dark:text-[#9dfc03]" />
                <span>QR &amp; Code-128 Parcel Custody Scanner</span>
              </h2>
              <p className="text-slate-600 dark:text-[#B3B3B3]">
                Scan parcel barcodes at seller collection, hub transfer, or pickup station drop-off. Offline scans queue locally in your browser and sync automatically when online.
              </p>
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[13px] inline-flex items-center gap-2"
              >
                <QrCode className="w-4 h-4" />
                <span>Launch Camera &amp; Code Scanner</span>
              </button>
            </div>
          )}

          {tab === 'gps' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-5 space-y-4 text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-[#15803D] dark:text-[#9dfc03]" />
                    <span>Real Hardware GPS Check-In</span>
                  </h2>
                  <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                    Coordinates are captured exclusively from your browser device GPS hardware — never estimated.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={checkingInGps}
                  onClick={handleStandaloneGpsCheckin}
                  className="px-4 py-2 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold text-[12.5px] inline-flex items-center gap-1.5"
                >
                  <MapPin className="w-4 h-4" />
                  <span>{checkingInGps ? 'Acquiring GPS Fix...' : 'Check In Real GPS Now'}</span>
                </button>
              </div>

              <div className="p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
                {hasValidProfileGps ? (
                  <p className="font-mono text-[12.5px] text-slate-900 dark:text-white">
                    Last Device GPS Fix: {myCourierProfile.lastGpsLat?.toFixed(6)},{' '}
                    {myCourierProfile.lastGpsLng?.toFixed(6)}
                    {myCourierProfile.lastGpsAtMs
                      ? ` · ${new Date(myCourierProfile.lastGpsAtMs).toLocaleString()}`
                      : ''}
                  </p>
                ) : (
                  <p className="text-slate-600 dark:text-[#B3B3B3] font-medium">
                    No live GPS location reported
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  Recent Hardware GPS Log ({validGpsRecords.length})
                </h3>
                {validGpsRecords.length === 0 ? (
                  <p className="text-slate-500 dark:text-[#B3B3B3]">
                    No live GPS location reported yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10">
                    {validGpsRecords.slice(0, 12).map((g) => (
                      <div key={g.id} className="py-2 flex flex-wrap justify-between gap-2 text-[12px]">
                        <Link
                          to={`/shipments/${g.shipmentId}`}
                          className="font-mono font-bold text-slate-900 dark:text-white hover:underline"
                        >
                          {g.trackingNumber}
                        </Link>
                        <span className="font-mono text-[#15803D] dark:text-[#1DB954]">
                          {g.lat.toFixed(5)}, {g.lng.toFixed(5)} (±{g.accuracyMeters}m)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'verification' && (
            <div className="space-y-4 text-[13px]">
              <form
                onSubmit={handleUpdateVehicle}
                className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
              >
                <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#9dfc03]" />
                  <span>Vehicle &amp; Operating Zone Profile</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={editVehicle}
                    onChange={(e) => setEditVehicle(e.target.value as VehicleKind)}
                    className={inputClass}
                  >
                    <option value="boda">Boda Boda</option>
                    <option value="motorbike">Motorbike</option>
                    <option value="van">Delivery Van</option>
                    <option value="pickup">Pickup Truck</option>
                    <option value="truck">Cargo Truck</option>
                    <option value="bicycle">Bicycle</option>
                  </select>
                  <input
                    type="text"
                    value={editPlate}
                    onChange={(e) => setEditPlate(e.target.value.toUpperCase())}
                    placeholder="Plate Number"
                    className={inputClass}
                  />
                  <select
                    value={editCounty}
                    onChange={(e) => {
                      const c = e.target.value;
                      setEditCounty(c);
                      setEditTown(KENYA_COUNTY_TOWNS[c]?.[0] || c);
                    }}
                    className={inputClass}
                  >
                    {KENYA_COUNTIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={editTown}
                    onChange={(e) => setEditTown(e.target.value)}
                    placeholder="Home Town"
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-[6px] bg-[#9dfc03] text-[#0F172A] font-bold text-[12.5px]"
                >
                  Save Profile Changes
                </button>
              </form>

              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
                <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  Courier KYC Documents ({documents.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as VerificationDocType)}
                    className={inputClass}
                  >
                    <option value="national_id">National ID</option>
                    <option value="driving_license">Driving License</option>
                    <option value="good_conduct">Certificate of Good Conduct</option>
                    <option value="insurance">Vehicle Insurance</option>
                    <option value="vehicle_logbook">Vehicle Logbook</option>
                  </select>
                  <input
                    type="text"
                    value={docLabel}
                    onChange={(e) => setDocLabel(e.target.value)}
                    placeholder="Document Label"
                    className={inputClass}
                  />
                  <label className="h-9 px-3 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{uploadingDoc ? 'Uploading...' : 'Upload KYC File'}</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      disabled={uploadingDoc}
                      className="hidden"
                      onChange={(e) => handleUploadKycDoc(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                {documents.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-white/10">
                    {documents.map((d) => (
                      <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                        <a
                          href={d.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#15803D] dark:text-[#9dfc03] hover:underline truncate"
                        >
                          {d.label} ({d.docType.replace(/_/g, ' ')})
                        </a>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-[#242424] text-[11px] font-bold uppercase inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          {d.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {scannerOpen && (
        <QrBarcodeScannerModal
          shipments={shipments}
          actorUid={user.uid}
          actorName={myCourierProfile.fullName}
          actorRole="courier"
          actorOrgName={myCourierProfile.companyName || 'Independent Courier'}
          defaultScanType="pickup"
          onClose={() => setScannerOpen(false)}
          onScanComplete={(msg) => showToast(msg)}
        />
      )}
    </WpPortalShell>
  );
}
