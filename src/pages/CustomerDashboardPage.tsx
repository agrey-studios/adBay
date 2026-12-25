import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Building2,
  Camera,
  FileText,
  Heart,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  Mail,
  MapPin,
  MessageSquare,
  Moon,
  Package,
  Phone,
  QrCode,
  Search,
  Send,
  Settings,
  ShoppingBag,
  Star,
  Store,
  Sun,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, syncAuthUserProfile, uploadMarketplaceFile } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import {
  Address,
  ChatMessage,
  Conversation,
  Order,
  PaymentMethod,
  Review,
  Suborder,
  SupportTicket,
} from '../types/marketplace';
import { ProductCard } from '../components/products/ProductCard';
import { OrderMiniProgressBar, OrderStatusTracker } from '../components/orders/OrderStatusTracker';
import { SeoHead } from '../components/common/SeoHead';
import { PWAInstallButton } from '../components/common/PWAInstallButton';
import { DeliveryLocationCascade } from '../components/common/DeliveryLocationCascade';
import { ImageEditorModal } from '../components/common/ImageEditorModal';
import { StarRating } from '../components/common/StarRating';
import { RoleActionButton } from '../components/common/RoleActionButton';
import {
  formatKES,
  formatTimestamp,
  getOrderModeSummary,
  matchesOrderSearch,
  matchesProductSearch,
} from '../utils/format';
import { maskEmail, maskPhone } from '../utils/privacy';
import {
  getPersonalizedRecommendationsEnabled,
  setPersonalizedRecommendationsEnabled,
} from '../lib/recommendationPrefs';
import { deriveParentOrderStatus } from '../lib/checkoutMath';
import {
  getCanonicalTown,
  isValidDeliveryLocation,
  normalizeDeliveryCounty,
} from '../data/deliveryLocations.js';
import {
  cancelOrReturnSuborderTransaction,
  checkSimilarOrRegisteredContacts,
  confirmBuyerPickupWithManager,
  registerContactHashes,
  updateSuborderAndDeliveryStatus,
} from '../services/orderService';
import { issueDeliveryOtp } from '../services/logisticsService';
import type {
  DeliveryException,
  Shipment,
  TrackingEvent,
} from '../types/logistics';
import { ParcelLabelModal } from '../components/logistics/ParcelLabelModal';
import { ExceptionCenterPanel } from '../components/logistics/ExceptionCenterPanel';
import { PresetPickupAddressPicker } from '../components/common/PresetPickupAddressPicker';
import {
  classifyAddressType,
  loadDeliveryPreference,
  resetDeliveryPreference,
  saveDeliveryPreference,
} from '../utils/deliveryPreference';

type TabId =
  | 'overview'
  | 'orders'
  | 'tracking'
  | 'wishlist'
  | 'reviews'
  | 'messages'
  | 'addresses'
  | 'settings'
  | 'support';

export function CustomerDashboardPage() {
  const {
    theme,
    toggleTheme,
    authReady,
    user,
    userProfile,
    sellerProfile,
    courierProfile,
    logisticsProfile,
    hasSellerPortalAccess,
    hasLogisticsPortalAccess,
    isAdmin,
    categories,
    products,
    pickupStations,
    liveProductIds,
    cart,
    wishlistIds,
    notifications,
    siteContent,
    markNotificationRead,
    markAllNotificationsRead,
    resendVerification,
    openBecomePartnerModal,
    showToast,
  } = useMarketplace();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { confirmAction } = useConfirmAction();

  const activeTab = (searchParams.get('tab') as TabId) || 'overview';
  const setTab = (tab: TabId, extraParams?: Record<string, string>) => {
    setSearchParams({ tab, ...extraParams });
  };

  const [orders, setOrders] = useState<Order[]>([]);
  const [suborders, setSuborders] = useState<Suborder[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [myReviews, setMyReviews] = useState<Review[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>(searchParams.get('conv') || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [msgInput, setMsgInput] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  const [selectedTrackingSubId, setSelectedTrackingSubId] = useState<string>(
    searchParams.get('sub') || ''
  );
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [trackingEvents, setTrackingEvents] = useState<TrackingEvent[]>([]);
  const [deliveryExceptions, setDeliveryExceptions] = useState<DeliveryException[]>([]);
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>('');
  const [issuedOtpByShipment, setIssuedOtpByShipment] = useState<
    Record<string, { code: string; expiresAtMs: number; verificationType: 'delivery_otp' | 'station_collection_otp' }>
  >({});
  const [issuingOtpId, setIssuingOtpId] = useState<string | null>(null);
  const [confirmingShipmentId, setConfirmingShipmentId] = useState<string | null>(null);
  const [labelShipment, setLabelShipment] = useState<Shipment | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);

  const [refundReason, setRefundReason] = useState('');
  const [refundAmountKES, setRefundAmountKES] = useState('');
  const [refundTargetSub, setRefundTargetSub] = useState<Suborder | null>(null);

  // Per-tab search & filters
  const [notifSearch, setNotifSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [trackingSearch, setTrackingSearch] = useState('');
  const [trackingStatusFilter, setTrackingStatusFilter] = useState('all');
  const [savedSearch, setSavedSearch] = useState('');
  const [savedCatFilter, setSavedCatFilter] = useState('all');
  const [reviewSearch, setReviewSearch] = useState('');
  const [convSearch, setConvSearch] = useState('');
  const [addrSearch, setAddrSearch] = useState('');
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketStatusFilter, setTicketStatusFilter] = useState('all');

  // Address form
  const [addrMode, setAddrMode] = useState<'street' | 'preset_pickup'>('street');
  const [selectedPresetStationId, setSelectedPresetStationId] = useState('');
  const [addrFullName, setAddrFullName] = useState('');
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrCounty, setAddrCounty] = useState('');
  const [addrTown, setAddrTown] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrHouseNo, setAddrHouseNo] = useState('');
  const [addrError, setAddrError] = useState('');

  // Settings form
  const [displayName, setDisplayName] = useState(userProfile?.displayName || user?.displayName || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [photoUrl, setPhotoUrl] = useState(userProfile?.photoUrl || user?.photoURL || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [preferredPayment, setPreferredPayment] = useState<PaymentMethod>(
    userProfile?.preferredPayment && userProfile.preferredPayment !== 'cod'
      ? userProfile.preferredPayment
      : 'mpesa_stk'
  );
  const [contactWarnings, setContactWarnings] = useState<string[]>([]);
  const [contactConfirmed, setContactConfirmed] = useState(false);
  const [personalizedRecs, setPersonalizedRecs] = useState(() =>
    getPersonalizedRecommendationsEnabled(user?.uid)
  );

  // Inline quick M-Pesa form state on Overview
  const [showQuickMpesaForm, setShowQuickMpesaForm] = useState(false);
  const [quickMpesaInput, setQuickMpesaInput] = useState('');
  const [savingQuickMpesa, setSavingQuickMpesa] = useState(false);

  // Support ticket form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');

  useEffect(() => {
    const paramSub = searchParams.get('sub');
    if (paramSub) {
      setSelectedTrackingSubId(paramSub);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!user) return;
    setDisplayName(userProfile?.displayName || user.displayName || '');
    setPhone(userProfile?.phone || '');
    setPhotoUrl(userProfile?.photoUrl || user.photoURL || '');
    setPreferredPayment(
      userProfile?.preferredPayment && userProfile.preferredPayment !== 'cod'
        ? userProfile.preferredPayment
        : 'mpesa_stk'
    );
    setPersonalizedRecs(getPersonalizedRecommendationsEnabled(user.uid));
  }, [user, userProfile]);

  useEffect(() => {
    if (!authReady || !user) return;

    const u1 = onSnapshot(
      query(collection(db, 'orders'), where('customerId', '==', user.uid), orderBy('createdAt', 'desc')),
      (s) => setOrders(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))),
      (e) => handleFirestoreError(e, OperationType.LIST, 'orders')
    );

    const u2 = onSnapshot(
      query(collection(db, 'suborders'), where('customerId', '==', user.uid), orderBy('createdAt', 'desc')),
      (s) => {
        const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Suborder, 'id'>) }));
        setSuborders(list);
      },
      (e) => handleFirestoreError(e, OperationType.LIST, 'suborders')
    );

    const u3 = onSnapshot(
      collection(db, 'users', user.uid, 'addresses'),
      (s) => setAddresses(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Address, 'id'>) }))),
      (e) => handleFirestoreError(e, OperationType.LIST, `users/${user.uid}/addresses`)
    );

    const u4 = onSnapshot(
      query(collection(db, 'conversations'), where('buyerId', '==', user.uid), orderBy('updatedAt', 'desc')),
      (s) => {
        const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, 'id'>) }));
        setConversations(list);
        if (list.length > 0 && !activeConvId) setActiveConvId(list[0].id);
      },
      (e) => handleFirestoreError(e, OperationType.LIST, 'conversations')
    );

    const u5 = onSnapshot(
      query(collection(db, 'reviews'), where('userId', '==', user.uid), where('status', '==', 'published')),
      (s) => setMyReviews(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))),
      () => {}
    );

    const u6 = onSnapshot(
      query(collection(db, 'supportTickets'), where('userId', '==', user.uid), orderBy('createdAt', 'desc')),
      (s) => setTickets(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }))),
      (e) => handleFirestoreError(e, OperationType.LIST, 'supportTickets')
    );

    const u8 = onSnapshot(
      query(collection(db, 'shipments'), where('customerId', '==', user.uid)),
      (s) => setShipments(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Shipment, 'id'>) }))),
      () => {}
    );

    const u9 = onSnapshot(
      query(collection(db, 'tracking_events'), where('customerId', '==', user.uid)),
      (s) => setTrackingEvents(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TrackingEvent, 'id'>) }))),
      () => {}
    );

    const u10 = onSnapshot(
      query(collection(db, 'delivery_exceptions'), where('customerId', '==', user.uid)),
      (s) => setDeliveryExceptions(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryException, 'id'>) }))),
      () => {}
    );

    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
      u6();
      u8();
      u9();
      u10();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!user || !activeConvId) {
      setMessages([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'conversations', activeConvId, 'messages'), orderBy('createdAt', 'asc')),
      (s) => setMessages(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))),
      () => {}
    );
    return () => unsub();
  }, [user, activeConvId]);

  const MarketplaceLinksSection = () => {
    const rawPhone = siteContent.contactPhone || siteContent.whatsappNumber || '';
    const unifiedPhone = rawPhone.replace(/\D/g, '') === '254700123456' ? '' : rawPhone;
    const portalItems: Array<{ key: string; node: React.ReactNode }> = [];
    if (!isAdmin) {
      portalItems.push({
        key: 'sell-on-adbay',
        node: (
          <Link
            to="/sell"
            className="h-full flex items-center gap-2 px-3 py-2.5 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200/70 dark:border-white/5 text-slate-800 dark:text-white font-medium text-left"
          >
            <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Sell on adBay</span>
          </Link>
        ),
      });
    }
    if (hasSellerPortalAccess) {
      portalItems.push({
        key: 'seller',
        node: (
          <Link to="/seller" className="h-full flex items-center gap-2 px-3 py-2.5 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200/70 dark:border-white/5 text-slate-800 dark:text-white font-medium">
            <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Seller Dashboard</span>
          </Link>
        ),
      });
    }
    if (Boolean(courierProfile)) {
      portalItems.push({
        key: 'courier',
        node: (
          <Link to="/courier" className="h-full flex items-center gap-2 px-3 py-2.5 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200/70 dark:border-white/5 text-slate-800 dark:text-white font-medium">
            <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Courier Portal</span>
          </Link>
        ),
      });
    }
    if (Boolean(logisticsProfile || hasLogisticsPortalAccess || isAdmin)) {
      portalItems.push({
        key: 'logistics',
        node: (
          <Link to="/logistics" className="h-full flex items-center gap-2 px-3 py-2.5 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200/70 dark:border-white/5 text-slate-800 dark:text-white font-medium">
            <Building2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Logistics Dashboard</span>
          </Link>
        ),
      });
    }
    if (isAdmin) {
      portalItems.push({
        key: 'station',
        node: (
          <Link to="/station" className="h-full flex items-center gap-2 px-3 py-2.5 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200/70 dark:border-white/5 text-slate-800 dark:text-white font-medium">
            <MapPin className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Pickup Station Desk</span>
          </Link>
        ),
      });
    }
    const baseLinks = [
      { key: 'terms', label: 'Terms & Conditions', to: '/page/terms-and-conditions' },
      { key: 'privacy', label: 'Privacy Policy', to: '/page/privacy-policy' },
    ];
    for (const item of baseLinks) {
      portalItems.push({
        key: item.key,
        node: (
          <Link to={item.to} className="h-full flex items-center px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200/70 dark:border-white/5 text-slate-800 dark:text-white font-medium truncate">
            {item.label}
          </Link>
        ),
      });
    }
    const balancedItems = portalItems;

    return (
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 sm:p-4 space-y-[10px] shadow-xs dark:shadow-none">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span>Help &amp; Policies</span>
          </h2>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-[#B3B3B3]">Currency: KES</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-[10px] items-stretch text-[12.5px]">
          {balancedItems.map((entry) => (
            <React.Fragment key={entry.key}>{entry.node}</React.Fragment>
          ))}
        </div>
        <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
          <a href={`mailto:${siteContent.contactEmail}`} className="inline-flex items-center gap-1.5 hover:text-[#15803D] dark:hover:text-[#1DB954]">
            <Mail className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span>{siteContent.contactEmail}</span>
          </a>
          {unifiedPhone && (
            <>
              <span aria-hidden="true">•</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Phone className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                <span>{unifiedPhone}</span>
              </span>
            </>
          )}
        </div>
      </div>
    );
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-8 space-y-5">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3 text-center shadow-xs dark:shadow-none">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Customer Account</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">Sign in to view your orders, tracking, wishlist, and messages.</p>
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px]"
          >
            Sign In
          </button>
        </div>
        <MarketplaceLinksSection />
      </div>
    );
  }

  const wishlistProducts = products.filter((p) => wishlistIds.has(p.id));
  const filteredWishlistProducts = wishlistProducts.filter((p) => {
    if (savedCatFilter !== 'all' && p.categoryId !== savedCatFilter) return false;
    return matchesProductSearch(p, savedSearch);
  });
  const filteredTrackingSubs = suborders.filter((s) => {
    if (trackingStatusFilter !== 'all' && s.status !== trackingStatusFilter) return false;
    return matchesOrderSearch(
      {
        id: s.id,
        orderId: s.orderId,
        orderNumber: s.orderNumber,
        trackingCode: s.trackingCode,
        sellerName: s.sellerName,
        deliveryCounty: s.deliveryCounty,
        pickupPointName: s.pickupPointName,
        logisticsCompanyName: s.logisticsCompanyName,
        items: s.items,
      },
      trackingSearch
    );
  });
  const selectedTrackingSub =
    filteredTrackingSubs.find((s) => s.id === selectedTrackingSubId) ||
    filteredTrackingSubs[0] ||
    suborders.find((s) => s.id === selectedTrackingSubId) ||
    suborders[0] ||
    null;
  const activeFeaturedSub =
    suborders.find((s) => !['Delivered', 'Picked by Buyer', 'Cancelled', 'Returned'].includes(s.status)) ||
    suborders[0] ||
    null;

  const handleConfirmReceipt = async (sub: Suborder) => {
    const ok = await confirmAction({
      title: 'Confirm Parcel Delivery',
      message: `Confirm you have received shipment ${sub.orderNumber} from ${sub.sellerName} (${sub.items.length} item(s) · ${formatKES(sub.subtotalKES)})?`,
      confirmLabel: 'Confirm Delivery',
    });
    if (!ok) return;
    try {
      await updateSuborderAndDeliveryStatus({
        suborder: sub,
        nextStatus: 'Delivered',
        actorRole: 'customer',
        actorUid: user?.uid,
        actorName: displayName || user?.displayName || 'Customer',
      });
      showToast('Delivery confirmed! Thank you for shopping on adBay.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `suborders/${sub.id}`);
    }
  };

  const handleConfirmBuyerPickupWithManager = async (sub: Suborder) => {
    const ok = await confirmAction({
      title: 'Confirm Station Pickup',
      message: `Confirm you are collecting shipment ${sub.orderNumber} at ${sub.pickupPointName || 'the pickup station'} with the station manager?`,
      confirmLabel: 'Confirm Pickup',
    });
    if (!ok) return;
    try {
      const res = await confirmBuyerPickupWithManager({
        suborder: sub,
        actorRole: 'customer',
        actorUid: user?.uid,
        actorName: displayName || user?.displayName || 'Buyer',
      });
      showToast(
        res.finalizedPickedByBuyer
          ? 'Pickup confirmed by both you and the pickup station manager!'
          : 'Your pickup confirmation was recorded — awaiting pickup station manager confirmation.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `suborders/${sub.id}`);
    }
  };

  const handleCancelPendingSuborder = async (sub: Suborder) => {
    const ok = await confirmAction({
      title: 'Cancel Pending Shipment',
      message: `Cancel pending shipment ${sub.orderNumber} (${sub.sellerName} · ${sub.items.length} item(s) · ${formatKES(sub.subtotalKES)})?`,
      confirmLabel: 'Cancel Shipment',
      destructive: true,
    });
    if (!ok) return;
    try {
      await cancelOrReturnSuborderTransaction({
        suborder: sub,
        targetStatus: 'Cancelled',
        actorId: user.uid,
        liveProductIds,
        restoreStock: false,
      });
      showToast(`Shipment ${sub.orderNumber} cancelled`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `suborders/${sub.id}`);
    }
  };

  const handleRequestRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTargetSub || refundReason.trim().length < 5) return;
    const requestedAmt = Math.min(
      refundTargetSub.subtotalKES,
      Math.max(1, Number(refundAmountKES) || refundTargetSub.subtotalKES)
    );
    const ok = await confirmAction({
      title: 'Submit Refund Request',
      message: `Request a refund of ${formatKES(requestedAmt)} for shipment ${refundTargetSub.orderNumber}? Reason: ${refundReason.trim()}`,
      confirmLabel: 'Submit Request',
    });
    if (!ok) return;
    try {
      await addDoc(collection(db, 'refunds'), {
        orderId: refundTargetSub.orderId,
        suborderId: refundTargetSub.id,
        userId: user.uid,
        sellerId: refundTargetSub.sellerId,
        amountKES: requestedAmt,
        reason: refundReason.trim(),
        status: 'requested',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRefundTargetSub(null);
      setRefundReason('');
      setRefundAmountKES('');
      showToast('Refund request submitted for admin review');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'refunds');
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddrError('');
    if (addrMode === 'preset_pickup') {
      const station = pickupStations.find(
        (st) => st.id === selectedPresetStationId && st.active !== false && st.status === 'approved'
      );
      if (!station) {
        showToast('Select a preset pickup station address first.', 'error');
        return;
      }
      const label = `Pickup: ${station.name}`.slice(0, 60);
      const streetVal = `${station.name} (${station.stationCode}) — ${station.address}`.slice(0, 200);
      const townVal = station.town.slice(0, 80);
      const ok = await confirmAction({
        title: 'Save Preset Pickup Address',
        message: `Save "${label}" (${streetVal}, ${townVal}, ${station.county}) to your addresses?`,
        confirmLabel: 'Save Pickup Address',
      });
      if (!ok) return;
      try {
        const isFirst = addresses.length === 0;
        await addDoc(collection(db, 'users', user.uid, 'addresses'), {
          userId: user.uid,
          label,
          recipientName: (addrFullName.trim() || displayName || user.displayName || 'Customer').slice(0, 120),
          phone: addrPhone.trim() || phone || '0712345678',
          county: normalizeDeliveryCounty(station.county),
          town: townVal,
          street: streetVal,
          isDefault: isFirst,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (isFirst) {
          saveDeliveryPreference(
            {
              method: 'pickup_station',
              stationId: station.id,
              addressId: '',
              county: normalizeDeliveryCounty(station.county),
              town: townVal,
              explicit: true,
            },
            user.uid
          );
        }
        setSelectedPresetStationId('');
        showToast('Preset pickup address saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/addresses`);
      }
      return;
    }

    const canonicalCounty = normalizeDeliveryCounty(addrCounty);
    const canonicalTown = getCanonicalTown(canonicalCounty, addrTown);
    if (!canonicalCounty || !canonicalTown || !isValidDeliveryLocation(canonicalCounty, canonicalTown)) {
      setAddrError("We don't deliver to this town yet");
      showToast("We don't deliver to this town yet", 'error');
      return;
    }

    const cleanFullName = (addrFullName.trim() || displayName || user.displayName || 'Customer').slice(0, 120);
    const cleanPhone = (addrPhone.trim() || phone || '').slice(0, 20);
    const cleanEstate = addrStreet.trim();
    const cleanHouseNo = addrHouseNo.trim();
    if (!cleanPhone || !cleanEstate) {
      setAddrError('Please enter your phone number and estate / street.');
      return;
    }
    const combinedStreet = [cleanEstate, cleanHouseNo ? `House/Apt ${cleanHouseNo}` : '']
      .filter(Boolean)
      .join(', ')
      .slice(0, 200);

    const ok = await confirmAction({
      title: 'Save Delivery Address',
      message: `Add "${addrLabel.trim() || 'Home'}" delivery address (${combinedStreet}, ${canonicalTown}, ${canonicalCounty})?`,
      confirmLabel: 'Save Address',
    });
    if (!ok) return;
    try {
      const isFirst = addresses.length === 0;
      const addrLabelClean = (addrLabel.trim() || 'Home').slice(0, 60);
      const ref = await addDoc(collection(db, 'users', user.uid, 'addresses'), {
        userId: user.uid,
        label: addrLabelClean,
        recipientName: cleanFullName,
        phone: cleanPhone,
        county: canonicalCounty,
        town: canonicalTown,
        street: combinedStreet,
        isDefault: isFirst,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (isFirst) {
        saveDeliveryPreference(
          {
            method: classifyAddressType({ label: addrLabelClean }),
            stationId: '',
            addressId: ref.id,
            county: canonicalCounty,
            town: canonicalTown,
            explicit: true,
          },
          user.uid
        );
      }
      setAddrFullName('');
      setAddrPhone('');
      setAddrCounty('');
      setAddrTown('');
      setAddrStreet('');
      setAddrHouseNo('');
      setAddrError('');
      showToast('Delivery address saved');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/addresses`);
    }
  };

  const handleSetDefaultAddress = async (target: Address) => {
    if (!user?.uid) return;
    try {
      const batch = writeBatch(db);
      addresses.forEach((a) => {
        batch.update(doc(db, 'users', user.uid, 'addresses', a.id), {
          isDefault: a.id === target.id,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();

      const kind = classifyAddressType(target);
      if (kind === 'pickup_station') {
        const matchedStation = pickupStations.find(
          (st) =>
            st.active !== false &&
            st.status === 'approved' &&
            (target.street.includes(st.stationCode) || target.label.includes(st.name))
        );
        if (matchedStation) {
          saveDeliveryPreference(
            {
              method: 'pickup_station',
              stationId: matchedStation.id,
              addressId: '',
              county: matchedStation.county,
              town: matchedStation.town,
              explicit: true,
            },
            user.uid
          );
        }
      } else {
        saveDeliveryPreference(
          {
            method: kind,
            stationId: '',
            addressId: target.id,
            county: target.county,
            town: target.town,
            explicit: true,
          },
          user.uid
        );
      }
      showToast('Preferred delivery address updated');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/addresses/${target.id}`);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    const target = addresses.find((a) => a.id === id);
    const ok = await confirmAction({
      title: 'Delete Delivery Address',
      message: `Remove saved address "${target?.label || 'Address'}"${target ? ` (${target.street}, ${target.town}, ${target.county})` : ''}?`,
      confirmLabel: 'Delete Address',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'addresses', id));
      const pref = loadDeliveryPreference(user.uid);
      if (pref.addressId === id || target?.isDefault) {
        resetDeliveryPreference();
      }
      showToast('Address removed', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/addresses/${id}`);
    }
  };

  const handleAvatarUpload = (file: File | null) => {
    if (!file || !user) return;
    setPendingAvatarFile(file);
  };

  const commitAvatarUpload = async (file: File) => {
    if (!user) return;
    setUploadingAvatar(true);
    try {
      const uploadedUrl = await uploadMarketplaceFile(`users/${user.uid}`, file);
      setPhotoUrl(uploadedUrl);
      await updateDoc(doc(db, 'users', user.uid), {
        photoUrl: uploadedUrl,
        updatedAt: serverTimestamp(),
      });
      await syncAuthUserProfile({ photoURL: uploadedUrl });
      showToast('Profile photo updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const trimmedPhone = phone.trim();
      if (trimmedPhone) {
        const check = await checkSimilarOrRegisteredContacts({ user, email: user.email || undefined, phone: trimmedPhone });
        setContactWarnings(check.warnings);
        if (check.warnings.length > 0 && !contactConfirmed) {
          showToast('Please confirm the similar/registered phone notice below before saving.', 'error');
          return;
        }
      }
      const trimmedName = displayName.trim();
      const ok = await confirmAction({
        title: 'Save Account Settings',
        message: `Save changes to your profile (${trimmedName}${trimmedPhone ? ` · ${trimmedPhone}` : ''}) and preferred payment method?`,
        confirmLabel: 'Save Profile',
      });
      if (!ok) return;
      const trimmedPhoto = photoUrl.trim();
      const safePreferred: PaymentMethod = preferredPayment === 'cod' ? 'mpesa_stk' : preferredPayment;
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: trimmedName,
        phone: trimmedPhone,
        photoUrl: trimmedPhoto,
        preferredPayment: safePreferred,
        updatedAt: serverTimestamp(),
      });
      await syncAuthUserProfile({
        displayName: trimmedName,
        photoURL: trimmedPhoto || undefined,
      });
      await registerContactHashes({ userId: user.uid, email: user.email || undefined, phone: trimmedPhone });
      showToast('Account settings updated');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const handleSaveQuickMpesa = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickMpesaInput.trim();
    if (cleaned.replace(/\D/g, '').length < 9) {
      showToast('Enter a valid M-Pesa number (e.g. 0712345678)', 'error');
      return;
    }
    setSavingQuickMpesa(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        phone: cleaned,
        preferredPayment: 'mpesa_stk',
        updatedAt: serverTimestamp(),
      });
      setPhone(cleaned);
      setPreferredPayment('mpesa_stk');
      setShowQuickMpesaForm(false);
      setQuickMpesaInput('');
      showToast('M-Pesa number saved', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setSavingQuickMpesa(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConvId || !msgInput.trim()) return;
    const text = msgInput.trim();
    setMsgInput('');
    try {
      await addDoc(collection(db, 'conversations', activeConvId, 'messages'), {
        senderId: user.uid,
        senderName: displayName || user.displayName || 'Customer',
        body: text,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'conversations', activeConvId), {
        lastMessage: text.slice(0, 200),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `conversations/${activeConvId}/messages`);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketMessage.trim()) return;
    const ok = await confirmAction({
      title: 'Submit Support Ticket',
      message: `Send support ticket "${ticketSubject.trim()}" to the adBay support team?`,
      confirmLabel: 'Submit Ticket',
    });
    if (!ok) return;
    try {
      await addDoc(collection(db, 'supportTickets'), {
        userId: user.uid,
        userName: displayName || user.displayName || 'Customer',
        subject: ticketSubject.trim(),
        message: ticketMessage.trim(),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTicketSubject('');
      setTicketMessage('');
      showToast('Support ticket submitted');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'supportTickets');
    }
  };

  const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard; color: string }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, color: 'text-sky-600 dark:text-sky-400' },
    { id: 'orders', label: 'My Orders', icon: Package, color: 'text-emerald-600 dark:text-[#1DB954]' },
    { id: 'tracking', label: 'Order Tracking', icon: Truck, color: 'text-amber-600 dark:text-amber-400' },
    { id: 'wishlist', label: 'Wishlist', icon: Heart, color: 'text-rose-600 dark:text-rose-400' },
    { id: 'reviews', label: 'My Reviews', icon: Star, color: 'text-yellow-500 dark:text-yellow-400' },
    { id: 'messages', label: 'Messages', icon: MessageSquare, color: 'text-indigo-600 dark:text-indigo-400' },
    { id: 'addresses', label: 'Addresses', icon: MapPin, color: 'text-teal-600 dark:text-teal-400' },
    { id: 'settings', label: 'Account Settings', icon: Settings, color: 'text-violet-600 dark:text-violet-400' },
    { id: 'support', label: 'Help & Support', icon: HelpCircle, color: 'text-cyan-600 dark:text-cyan-400' },
  ];

  const inputClass =
    'h-[38px] px-[8px] py-[5px] border border-[#E5E7EB] dark:border-white/15 rounded-[8px] bg-white dark:bg-[#242424] text-slate-900 dark:text-white placeholder-[#6B7280] dark:placeholder-[#737373] text-[12px] focus:outline-none focus:border-[#00C853]';

  const primaryCountyPill = addresses[0]?.county || 'Nairobi';

  return (
    <div className="min-h-full w-full bg-[#F9FAFB] dark:bg-[#121212]">
      <div className="w-full max-w-[720px] mx-auto p-[7px] space-y-[7px]">
        <SeoHead title="My Account | adBay" description="Manage your adBay orders, delivery tracking, addresses, wishlist, and seller messages." />

        {!user.emailVerified && (
          <div className="p-[5px] bg-[#E6F4EA]/70 dark:bg-[#15803D]/15 border border-[#15803D]/30 rounded-[12px] flex flex-wrap items-center justify-between gap-[5px] text-[12px] text-slate-800 dark:text-white">
            <span>
              Verify your email to protect your account ({maskEmail(user.email || undefined)}).
            </span>
            <button
              type="button"
              onClick={() => resendVerification()}
              className="h-[32px] px-3 bg-white hover:bg-[#E6F4EA] border border-[#15803D] text-[#15803D] dark:bg-transparent dark:text-[#4ADE80] dark:border-[#4ADE80] rounded-[8px] text-[12px] font-semibold cursor-pointer"
            >
              Verify Now
            </button>
          </div>
        )}

        {/* Profile Card */}
        <section className="bg-white dark:bg-[#181818] border border-[#E5E7EB] dark:border-white/10 rounded-[12px] p-[5px] space-y-[5px]">
          <div className="flex items-center gap-[7px] min-w-0">
            <div className="relative shrink-0 w-[44px] h-[44px]">
              {photoUrl || user.photoURL ? (
                <img
                  src={photoUrl || user.photoURL || ''}
                  alt={displayName || 'Profile avatar'}
                  className="w-[44px] h-[44px] rounded-full object-cover border border-[#84CC16] bg-[#F3F5F2] dark:bg-[#242424]"
                />
              ) : (
                <div className="profile-avatar-initial w-[44px] h-[44px] rounded-full bg-[#4C1D95] text-white text-[16px] font-bold flex items-center justify-center border border-[#84CC16]">
                  {(displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                </div>
              )}
              <label
                title="Change profile picture"
                className="absolute bottom-0 right-0 w-[16px] h-[16px] rounded-full bg-white text-[#171717] border border-[#E5E7EB] flex items-center justify-center cursor-pointer shadow-xs"
              >
                <Camera className="w-[10px] h-[10px]" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleAvatarUpload(e.target.files?.[0] || null);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
            <div className="min-w-0 flex-1 space-y-[2px]">
              <h1 className="text-[12px] font-bold text-[#171717] dark:text-white truncate leading-tight">
                {displayName || user.email?.split('@')[0] || 'adBay Member'}
              </h1>
              <p className="text-[12px] text-[#6B7280] dark:text-[#A3A3A3] truncate leading-tight">
                {maskEmail(user.email || undefined)} {phone ? `· ${maskPhone(phone)}` : ''}
              </p>
              <div className="flex flex-wrap items-center gap-[5px] pt-[2px]">
                <span className="inline-flex items-center px-[8px] py-[3px] rounded-full bg-[#E6F4EA] dark:bg-[#00C853]/15 text-[#15803D] dark:text-[#4ADE80] text-[12px] font-semibold leading-none">
                  Buyer
                </span>
                <span className="inline-flex items-center px-[8px] py-[3px] rounded-full bg-[#F3F4F6] dark:bg-[#242424] text-[#374151] dark:text-[#E5E7EB] text-[12px] font-medium leading-none">
                  {primaryCountyPill}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-[5px]">
            <Link
              to="/shop"
              className="h-[32px] px-3 rounded-[8px] bg-[#171717] hover:bg-[#262626] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-[5px] transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-[14px] h-[14px] text-[#9DFC03] shrink-0" />
              <span>Go to Shop</span>
            </Link>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className="h-[32px] px-3 rounded-[8px] border border-[#E5E7EB] dark:border-white/20 bg-white hover:bg-[#F3F4F6] dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-[12px] font-semibold text-[#171717] dark:text-white inline-flex items-center justify-center gap-[5px] cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-[14px] h-[14px] text-[#00C853] shrink-0" />
              <span>Edit Profile</span>
            </button>
            <PWAInstallButton
              variant="menu-item"
              label="Install App"
              className="w-auto! h-[32px]! min-h-[32px]! py-0! px-3! md:h-[32px]! md:min-h-[32px]! md:px-3! md:py-0! rounded-[8px] border border-[#00C853] bg-[#00C853]/10 hover:bg-[#00C853]/20 text-[#15803D]! dark:text-[#4ADE80]! text-[12px]! md:text-[12px]! font-semibold! gap-[5px]! whitespace-nowrap"
            />
          </div>
          <RoleActionButton currentRoleId="customer" className="w-full pt-[2px] empty:hidden" />
        </section>

        {/* Sticky Horizontal Tabs */}
        <nav
          aria-label="Account navigation"
          className="sticky top-[93px] lg:top-[116px] z-20 bg-white dark:bg-[#181818] border-b border-[#E5E7EB] dark:border-white/10 rounded-[8px] flex flex-nowrap overflow-x-auto no-scrollbar gap-[5px] px-[5px]"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 whitespace-nowrap inline-flex items-center gap-[5px] h-[32px] px-2 text-[12px] leading-none border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#00C853] text-[#00C853] dark:text-[#4ADE80] font-semibold'
                    : 'border-transparent text-[#6B7280] dark:text-[#A3A3A3] hover:text-[#171717] dark:hover:text-white font-medium'
                }`}
              >
                <Icon className={`w-[14px] h-[14px] shrink-0 ${active ? 'text-[#00C853] dark:text-[#4ADE80]' : 'text-[#6B7280] dark:text-[#A3A3A3]'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <main className="w-full min-w-0 space-y-[7px] text-[12px]">
          {activeTab === 'overview' && (
            <div className="space-y-[7px]">
              {orders.length === 0 ? (
                (() => {
                  const bagCount = cart.reduce((sum, item) => sum + item.quantity, 0);
                  const firstName = (displayName || user.email?.split('@')[0] || 'there').trim().split(/\s+/)[0];
                  return (
                    <div className="bg-white dark:bg-[#181818] border border-[#E5E7EB] dark:border-white/10 rounded-[12px] p-3.5 space-y-3 shadow-xs dark:shadow-none">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-[14px] font-bold text-[#171717] dark:text-white">
                            Welcome, {firstName}
                          </h2>
                          <p className="text-[12px] text-[#6B7280] dark:text-[#A3A3A3]">
                            {bagCount > 0
                              ? `${bagCount} ${bagCount === 1 ? 'item' : 'items'} ready in your cart.`
                              : 'Fast M-Pesa checkout and tracked nationwide delivery.'}
                          </p>
                        </div>
                        <Link
                          to={bagCount > 0 ? '/cart' : '/deals'}
                          className="h-[34px] px-4 rounded-full bg-[#00C853] hover:bg-[#00A844] text-white text-[12px] font-bold inline-flex items-center justify-center whitespace-nowrap"
                        >
                          {bagCount > 0 ? 'Checkout' : 'Shop Deals'}
                        </Link>
                      </div>

                      {/* 3 Quick Actions */}
                      <div className="grid grid-cols-3 gap-[7px]">
                        <Link
                          to="/deals"
                          className="h-[36px] px-2 rounded-[8px] border border-[#E5E7EB] dark:border-white/15 bg-[#F9FAFB] hover:bg-[#E6F4EA] dark:bg-[#242424] text-[#171717] dark:text-white text-[12px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <ShoppingBag className="w-3.5 h-3.5 text-[#00C853] shrink-0" />
                          <span>Shop Deals</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => setTab('tracking')}
                          className="h-[36px] px-2 rounded-[8px] border border-[#E5E7EB] dark:border-white/15 bg-[#F9FAFB] hover:bg-[#E6F4EA] dark:bg-[#242424] text-[#171717] dark:text-white text-[12px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Truck className="w-3.5 h-3.5 text-[#00C853] shrink-0" />
                          <span>Track Order</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickMpesaInput(phone || '');
                            setShowQuickMpesaForm((prev) => !prev);
                          }}
                          className="h-[36px] px-2 rounded-[8px] border border-[#E5E7EB] dark:border-white/15 bg-[#F9FAFB] hover:bg-[#E6F4EA] dark:bg-[#242424] text-[#171717] dark:text-white text-[12px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#00C853] shrink-0" />
                          <span>Add M-Pesa</span>
                        </button>
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-[7px] items-stretch">
                  <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 shadow-xs dark:shadow-none">
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Total Orders</p>
                    <p className="text-[17px] font-bold text-slate-900 dark:text-white tabular-nums">{orders.length}</p>
                  </div>
                  <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 shadow-xs dark:shadow-none">
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Active Shipments</p>
                    <p className="text-[17px] font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                      {suborders.filter((s) => !['Delivered', 'Picked by Buyer', 'Cancelled'].includes(s.status)).length}
                    </p>
                  </div>
                  <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 shadow-xs dark:shadow-none">
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Wishlist</p>
                    <p className="text-[17px] font-bold text-slate-900 dark:text-white tabular-nums">{wishlistIds.size}</p>
                  </div>
                  <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 shadow-xs dark:shadow-none">
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Saved Addresses</p>
                    <p className="text-[17px] font-bold text-slate-900 dark:text-white tabular-nums">{addresses.length}</p>
                  </div>
                </div>
              )}

              {/* Default M-Pesa Payment Card with inline quick-add form */}
              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3]">Default Payment</p>
                    {phone ? (
                      <p className="font-bold text-slate-900 dark:text-white text-[12.5px] tabular-nums">
                        M-Pesa {maskPhone(phone)}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickMpesaInput('');
                          setShowQuickMpesaForm(true);
                        }}
                        className="font-bold text-[#00A844] hover:underline text-[12.5px] cursor-pointer text-left"
                      >
                        Add M-Pesa Number →
                      </button>
                    )}
                  </div>
                  {phone && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickMpesaInput(phone);
                        setShowQuickMpesaForm((prev) => !prev);
                      }}
                      className="px-3 h-[30px] rounded-full bg-white hover:bg-[#E6F4EA] border border-[#00C853] text-[#15803D] text-[12px] font-bold whitespace-nowrap cursor-pointer"
                    >
                      Change
                    </button>
                  )}
                </div>

                {showQuickMpesaForm && (
                  <form onSubmit={handleSaveQuickMpesa} className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200 dark:border-white/10">
                    <input
                      type="tel"
                      value={quickMpesaInput}
                      onChange={(e) => setQuickMpesaInput(e.target.value)}
                      placeholder="0712345678"
                      aria-label="M-Pesa phone number"
                      className="flex-1 min-w-[160px] h-[34px] px-3 rounded-[8px] border border-[#E5E7EB] dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] focus:outline-none focus:border-[#00C853]"
                    />
                    <button
                      type="submit"
                      disabled={savingQuickMpesa}
                      className="h-[34px] px-4 rounded-full bg-[#00C853] hover:bg-[#00A844] text-white text-[12px] font-bold disabled:opacity-60 cursor-pointer"
                    >
                      {savingQuickMpesa ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQuickMpesaForm(false)}
                      className="h-[34px] px-3 rounded-full border border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-200 text-[12px] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </form>
                )}
              </div>

              {activeFeaturedSub && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                      <span>
                        {['Delivered', 'Cancelled', 'Returned'].includes(activeFeaturedSub.status)
                          ? 'Latest Delivery Status'
                          : 'Active Delivery Progress'}
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTrackingSubId(activeFeaturedSub.id);
                        setTab('tracking', { sub: activeFeaturedSub.id });
                      }}
                      className="text-[11.5px] font-bold text-[#15803D] dark:text-[#1DB954] hover:underline"
                    >
                      All Shipments ({suborders.length})
                    </button>
                  </div>
                  <OrderStatusTracker
                    compact
                    viewerRole="customer"
                    userId={user.uid}
                    onNotify={showToast}
                    suborder={activeFeaturedSub}
                    delivery={undefined}
                    notifications={notifications}
                    onConfirmReceipt={handleConfirmReceipt}
                    onOpenFullTracking={(sub) => {
                      setSelectedTrackingSubId(sub.id);
                      setTab('tracking', { sub: sub.id });
                    }}
                  />
                </div>
              )}

              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                    <span>Recent Notifications</span>
                  </h2>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {notifications.some((n) => !n.read) && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: 'Mark All Notifications Read',
                            message: 'Mark every unread notification on your account as read?',
                            confirmLabel: 'Mark All Read',
                          });
                          if (ok) markAllNotificationsRead();
                        }}
                        className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline whitespace-nowrap"
                      >
                        Mark all as read
                      </button>
                    )}
                    {notifications.length >= 5 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={notifSearch}
                          onChange={(e) => setNotifSearch(e.target.value)}
                          placeholder="Filter notifications..."
                          className={`${inputClass} pl-8 w-48`}
                        />
                      </div>
                    )}
                  </div>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
                    We will notify you about orders, delivery, and deals here.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10">
                    {notifications
                      .filter((n) => {
                        const q = notifSearch.trim().toLowerCase();
                        return !q || `${n.title} ${n.body}`.toLowerCase().includes(q);
                      })
                      .slice(0, 6)
                      .map((n) => (
                      <div key={n.id} className="py-2.5 flex items-start justify-between gap-3 text-[13px]">
                        <div>
                          <p className={`font-semibold ${n.read ? 'text-slate-500 dark:text-[#B3B3B3]' : 'text-slate-900 dark:text-white'}`}>
                            {n.title}
                          </p>
                          <p className="text-slate-500 dark:text-[#B3B3B3] text-[12px]">{n.body}</p>
                        </div>
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => markNotificationRead(n.id)}
                            className="text-[11.5px] text-[#15803D] dark:text-[#1DB954] font-semibold shrink-0 hover:underline"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <MarketplaceLinksSection />
            </div>
          )}

          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 space-y-3 shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">My Orders</h2>
                    <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                      View your orders, check status, or track delivery progress.
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Order # or product..."
                      className={`${inputClass} pl-8 w-52`}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[12px]">
                  {(
                    [
                      ['all', 'All Orders'],
                      ['pending', 'Pending'],
                      ['processing', 'Processing'],
                      ['shipped', 'Shipped'],
                      ['delivered', 'Delivered'],
                      ['cancelled', 'Cancelled'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOrderStatusFilter(val)}
                      className={`px-3 py-1.5 rounded-[6px] font-semibold border transition-colors cursor-pointer ${
                        orderStatusFilter === val
                          ? 'bg-[#171717] text-[#9DFC03] border-[#171717] dark:bg-[#9DFC03] dark:text-[#171717]'
                          : 'bg-[#F3F5F2] dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#D4D4D4] hover:border-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {orders.length === 0 ? (
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] py-10 px-4 text-center space-y-2.5">
                  <p className="text-[14px] font-semibold text-slate-800 dark:text-white">You have not placed any orders yet.</p>
                  <Link to="/shop" className="inline-block px-5 py-2 bg-[#9DFC03] text-[#171717] text-[13px] font-bold rounded-[6px]">
                    Shop Marketplace
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders
                    .filter((ord) => {
                      const ordSubs = suborders.filter((s) => s.orderId === ord.id);
                      const statuses = ordSubs.map((s) => s.status);
                      if (orderStatusFilter === 'pending' && !statuses.some((st) => st === 'Pending')) return false;
                      if (
                        orderStatusFilter === 'processing' &&
                        !statuses.some((st) => st === 'Confirmed' || st === 'Ready for Pickup' || st === 'Assigned to Courier')
                      ) return false;
                      if (
                        orderStatusFilter === 'shipped' &&
                        !statuses.some((st) => st === 'Picked Up' || st === 'In Transit' || st === 'Out for Delivery' || st === 'Arrived at Pickup Station')
                      ) return false;
                      if (
                        orderStatusFilter === 'delivered' &&
                        !statuses.some((st) => st === 'Delivered' || st === 'Picked by Buyer')
                      ) return false;
                      if (
                        orderStatusFilter === 'cancelled' &&
                        !statuses.some((st) => st === 'Cancelled' || st === 'Returned' || st === 'Failed Delivery')
                      ) return false;

                      return (
                        matchesOrderSearch(
                          {
                            id: ord.id,
                            orderNumber: ord.orderNumber,
                            paymentRef: ord.paymentRef,
                            deliveryCounty: ord.deliveryCounty,
                            pickupPointName: ord.pickupPointName,
                            logisticsCompanyName: ord.logisticsCompanyName,
                            items: ordSubs.flatMap((s) => s.items),
                          },
                          orderSearch
                        ) ||
                        ordSubs.some((s) =>
                          matchesOrderSearch(
                            {
                              id: s.id,
                              orderId: s.orderId,
                              orderNumber: s.orderNumber,
                              trackingCode: s.trackingCode,
                              sellerName: s.sellerName,
                              deliveryCounty: s.deliveryCounty,
                              pickupPointName: s.pickupPointName,
                              logisticsCompanyName: s.logisticsCompanyName,
                              items: s.items,
                            },
                            orderSearch
                          )
                        )
                      );
                    })
                    .map((ord) => {
                      const ordSubs = suborders.filter((s) => s.orderId === ord.id);
                      const allItems = ordSubs.flatMap((s) => s.items);
                      const leadItem = allItems[0];
                      const leadProd = leadItem ? products.find((p) => p.id === leadItem.productId) : undefined;
                      const thumbUrl = leadItem?.image || leadProd?.images?.[0] || '';
                      const extraItemsCount = Math.max(0, allItems.length - 1);
                      const liveOrderStatus = deriveParentOrderStatus(ordSubs.map((s) => s.status));
                      const displayStatus =
                        liveOrderStatus === 'delivered'
                          ? 'Delivered'
                          : liveOrderStatus === 'cancelled'
                            ? 'Cancelled'
                            : liveOrderStatus === 'in_transit'
                              ? 'Shipped'
                              : liveOrderStatus === 'processing' || liveOrderStatus === 'confirmed'
                                ? 'Processing'
                                : 'Pending';
                      const statusTone =
                        displayStatus === 'Delivered'
                          ? 'bg-emerald-50 text-[#15803D] border-emerald-200 dark:bg-[#1DB954]/15 dark:text-[#1DB954] dark:border-[#1DB954]/30'
                          : displayStatus === 'Cancelled'
                            ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30'
                            : displayStatus === 'Shipped'
                              ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30'
                              : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30';
                      const isExpanded = expandedOrderId === ord.id;
                      const primarySub = ordSubs[0];

                      return (
                        <div
                          key={ord.id}
                          className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-4 shadow-xs dark:shadow-none space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
                            <div className="w-16 h-16 rounded-[8px] bg-[#F3F5F2] dark:bg-[#242424] border border-slate-200 dark:border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                              {thumbUrl ? (
                                <img src={thumbUrl} alt={leadItem?.name || 'Order item'} className="w-full h-full object-cover" />
                              ) : (
                                <Package className="w-6 h-6 text-slate-400" />
                              )}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-bold text-[14.5px] text-slate-900 dark:text-white truncate">
                                  {leadItem ? leadItem.name : `Order ${ord.orderNumber}`}
                                  {extraItemsCount > 0 ? ` + ${extraItemsCount} more` : ''}
                                </p>
                                <span className={`px-2.5 py-0.5 rounded-[5px] border text-[11px] font-bold ${statusTone}`}>
                                  {displayStatus}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                                <span className="font-mono font-semibold text-slate-700 dark:text-[#D4D4D4]">{ord.orderNumber}</span>
                                <span>{formatTimestamp(ord.createdAt)}</span>
                                <span className="font-bold text-slate-900 dark:text-white tabular-nums">{formatKES(ord.totalKES)}</span>
                              </div>
                            </div>

                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setExpandedOrderId(isExpanded ? null : ord.id)}
                                className="px-3.5 h-9 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] font-semibold hover:bg-slate-50 dark:hover:bg-[#2E2E2E] cursor-pointer"
                              >
                                {isExpanded ? 'Hide Order' : 'View Order'}
                              </button>
                              {primarySub && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTrackingSubId(primarySub.id);
                                    setTab('tracking', { sub: primarySub.id });
                                  }}
                                  className="px-3.5 h-9 rounded-[6px] bg-[#171717] text-[#9DFC03] dark:bg-[#9DFC03] dark:text-[#171717] text-[12px] font-bold cursor-pointer"
                                >
                                  Track Order
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="pt-3 border-t border-slate-100 dark:border-white/10 space-y-3 text-[12.5px]">
                              {ordSubs.map((sub) => {
                                const subMode = getOrderModeSummary({
                                  deliveryMethod: sub.deliveryMethod || ord.deliveryMethod,
                                  fulfilmentMethod: sub.fulfilmentMethod,
                                  pickupPointName: sub.pickupPointName || ord.pickupPointName,
                                  pickupPointId: sub.pickupPointId || ord.pickupPointId,
                                  logisticsCompanyName: sub.logisticsCompanyName || ord.logisticsCompanyName,
                                });
                                return (
                                  <div key={sub.id} className="p-3 rounded-[8px] bg-[#F3F5F2]/80 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="font-semibold text-slate-900 dark:text-white">
                                        {sub.sellerName} · <span className="text-slate-500 dark:text-[#B3B3B3] font-normal">{subMode.shippingModeLabel}</span>
                                      </span>
                                      <span className="font-semibold text-[#15803D] dark:text-[#1DB954]">{sub.status}</span>
                                    </div>
                                    <OrderMiniProgressBar status={sub.status} hasCourier={Boolean(sub.courierName)} />
                                    <div className="space-y-1">
                                      {sub.items.map((item, idx) => (
                                        <div key={`${item.productId}-${idx}`} className="flex items-center justify-between gap-3 text-[12px] text-slate-700 dark:text-[#D4D4D4]">
                                          <span>{item.quantity}× {item.name}</span>
                                          <span className="tabular-nums font-medium">{formatKES(item.priceKES * item.quantity)}</span>
                                        </div>
                                      ))}
                                    </div>
                                    <div className="flex flex-wrap gap-2 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedTrackingSubId(sub.id);
                                          setTab('tracking', { sub: sub.id });
                                        }}
                                        className="px-3 py-1 border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-900 dark:text-white rounded-[6px] text-[11.5px] font-semibold"
                                      >
                                        Track Shipment
                                      </button>
                                      {sub.status === 'Pending' && (
                                        <button
                                          type="button"
                                          onClick={() => handleCancelPendingSuborder(sub)}
                                          className="px-3 py-1 border border-slate-300 dark:border-white/15 text-slate-600 dark:text-[#B3B3B3] rounded-[6px] text-[11.5px] font-medium"
                                        >
                                          Cancel Order
                                        </button>
                                      )}
                                      {['Ready for Pickup', 'Assigned to Courier', 'Picked Up', 'In Transit', 'Out for Delivery', 'Arrived at Pickup Station', 'Delivered'].includes(sub.status) &&
                                        !sub.buyerConfirmedPickup && (
                                          <button
                                            type="button"
                                            onClick={() => handleConfirmBuyerPickupWithManager(sub)}
                                            className="px-2.5 py-1 bg-[#1DB954] text-black rounded-[6px] text-[11px] font-bold"
                                          >
                                            Confirm Pickup with Station Manager
                                          </button>
                                        )}
                                      {['Picked Up', 'In Transit', 'Out for Delivery'].includes(sub.status) && (
                                        <button
                                          type="button"
                                          onClick={() => handleConfirmReceipt(sub)}
                                          className="px-2.5 py-1 border border-[#15803D] dark:border-[#1DB954] text-[#15803D] dark:text-[#1DB954] rounded-[6px] text-[11px] font-bold"
                                        >
                                          Confirm Delivery
                                        </button>
                                      )}
                                      {['In Transit', 'Confirmed', 'Failed Delivery'].includes(sub.status) && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setRefundTargetSub(sub);
                                            setRefundAmountKES(String(sub.subtotalKES));
                                          }}
                                          className="px-3 py-1 border border-red-500/40 text-red-600 dark:text-red-400 rounded-[6px] text-[11.5px] font-medium"
                                        >
                                          Request Refund
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {refundTargetSub && (
                <form onSubmit={handleRequestRefund} className="border border-slate-200 dark:border-white/15 rounded-[8px] p-4 bg-slate-50 dark:bg-[#242424] space-y-3">
                  <p className="text-[13px] font-bold text-slate-900 dark:text-white">Request Refund for {refundTargetSub.orderNumber} ({refundTargetSub.sellerName})</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[13px]">
                    <div>
                      <label className="block text-[12px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Refund Amount (KES, max {formatKES(refundTargetSub.subtotalKES)})</label>
                      <input
                        type="number"
                        required
                        min={1}
                        max={refundTargetSub.subtotalKES}
                        value={refundAmountKES}
                        onChange={(e) => setRefundAmountKES(e.target.value)}
                        className={`w-full tabular-nums ${inputClass}`}
                      />
                    </div>
                  </div>
                  <textarea
                    required
                    minLength={5}
                    value={refundReason}
                    onChange={(e) => setRefundReason(e.target.value)}
                    placeholder="Describe the issue with your order..."
                    className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px]"
                  />
                  <div className="flex gap-2">
                    <button type="submit" className="px-4 py-1.5 bg-[#EA580C] text-white rounded-[6px] text-[12.5px] font-semibold">
                      Submit Refund Request
                    </button>
                    <button type="button" onClick={() => setRefundTargetSub(null)} className="px-4 py-1.5 border border-slate-300 dark:border-white/15 text-slate-600 dark:text-[#B3B3B3] rounded-[6px] text-[12.5px]">
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {activeTab === 'tracking' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                      <span>Order Tracking</span>
                    </h2>
                    <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                      Live delivery status and pickup code.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={trackingSearch}
                        onChange={(e) => setTrackingSearch(e.target.value)}
                        placeholder="Search order #, item..."
                        className={`${inputClass} pl-8 w-44`}
                      />
                    </div>
                    <select
                      value={trackingStatusFilter}
                      onChange={(e) => setTrackingStatusFilter(e.target.value)}
                      className={inputClass}
                    >
                      <option value="all">All Status</option>
                      <option value="Pending">Pending</option>
                      <option value="Assigned to Courier">Assigned to Courier</option>
                      <option value="Picked Up">Picked Up</option>
                      <option value="In Transit">In Transit</option>
                      <option value="Out for Delivery">Out for Delivery</option>
                      <option value="Arrived at Pickup Station">Arrived at Pickup Station</option>
                      <option value="Delivered">Delivered</option>
                      <option value="Picked by Buyer">Picked by Buyer</option>
                    </select>
                  </div>
                </div>

                {filteredTrackingSubs.length > 0 && (
                  <div className="pt-1">
                    <div className="flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1">
                      {filteredTrackingSubs.map((s) => {
                        const active = selectedTrackingSub?.id === s.id;
                        const itemCount = s.items?.length || 1;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setSelectedTrackingSubId(s.id);
                              setTab('tracking', { sub: s.id });
                            }}
                            className={`px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 snap-start border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#171717] border-[#171717] text-[#9DFC03] dark:bg-[#9DFC03] dark:border-[#9DFC03] dark:text-[#171717] font-bold'
                                : 'bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#E5E5E5]'
                            }`}
                          >
                            <span className="font-mono">{s.orderNumber}</span>
                            {itemCount > 1 ? ` · ${itemCount} items` : ''} · {s.status}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {!selectedTrackingSub ? (
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-8 text-center space-y-2 shadow-xs dark:shadow-none">
                  <Package className="w-8 h-8 text-slate-400 dark:text-[#737373] mx-auto" />
                  <p className="text-[13.5px] font-semibold text-slate-900 dark:text-white">
                    No shipments to track yet
                  </p>
                  <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
                    Once you place an order, live delivery milestones will appear here automatically.
                  </p>
                  <Link
                    to="/shop"
                    className="inline-block mt-1 h-[30px] leading-[30px] px-3 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold rounded-[6px]"
                  >
                    Shop Now
                  </Link>
                </div>
              ) : (
                <OrderStatusTracker
                  viewerRole="customer"
                  userId={user.uid}
                  onNotify={showToast}
                  suborder={selectedTrackingSub}
                  delivery={undefined}
                  notifications={notifications}
                  onConfirmReceipt={handleConfirmReceipt}
                  onCancelOrder={handleCancelPendingSuborder}
                />
              )}

              {/* Canonical Central Logistics Shipments, Live Dossier Link, Single-Use OTP & QR Pass */}
              {shipments.length > 0 && (() => {
                const activeShip =
                  shipments.find(
                    (sh) =>
                      sh.id === selectedShipmentId ||
                      (selectedTrackingSub && sh.suborderId === selectedTrackingSub.id)
                  ) || shipments[0];
                const shipEvents = trackingEvents.filter((ev) => ev.shipmentId === activeShip.id);
                const verificationType: 'delivery_otp' | 'station_collection_otp' =
                  activeShip.deliveryMethodCode === 'pickup_station'
                    ? 'station_collection_otp'
                    : 'delivery_otp';
                const otpInfo = issuedOtpByShipment[activeShip.id];
                const isPaymentLocked = !activeShip.paymentVerified || !activeShip.releasedForFulfilment;
                const canBuyerConfirm =
                  !isPaymentLocked &&
                  ['picked_up', 'in_transit', 'out_for_delivery', 'at_pickup_station', 'ready_for_collection', 'delivered'].includes(activeShip.status) &&
                  !activeShip.buyerConfirmedAt;

                return (
                  <div className="space-y-3.5">
                    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 shadow-xs dark:shadow-none">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-[14px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <KeyRound className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                            <span>Delivery Code</span>
                          </h3>
                          <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                            {activeShip.assignedCompanyName}
                            {activeShip.pickupStationName ? ` · ${activeShip.pickupStationName}` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label="Select central shipment"
                            value={activeShip.id}
                            onChange={(e) => setSelectedShipmentId(e.target.value)}
                            className={inputClass}
                          >
                            {shipments.map((sh) => (
                              <option key={sh.id} value={sh.id}>
                                {sh.trackingNumber} · {sh.status.replace(/_/g, ' ')}
                              </option>
                            ))}
                          </select>
                          <Link
                            to={`/shipments/${activeShip.id}`}
                            className="px-3 h-8 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1.5 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#2A2A2A]"
                          >
                            <MapPin className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                            <span>Live Map &amp; Dossier →</span>
                          </Link>
                          <button
                            type="button"
                            onClick={() => setLabelShipment(activeShip)}
                            className="px-3 h-8 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1.5"
                          >
                            <QrCode className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                            <span>QR Collection Pass</span>
                          </button>
                          <button
                            type="button"
                            disabled={issuingOtpId === activeShip.id || isPaymentLocked}
                            onClick={async () => {
                              if (!user) return;
                              const ok = await confirmAction({
                                title: 'Generate Single-Use OTP',
                                message: `Issue a new single-use 6-digit ${
                                  verificationType === 'station_collection_otp'
                                    ? 'pickup station collection'
                                    : 'doorstep delivery'
                                } OTP for shipment ${activeShip.trackingNumber}?`,
                                confirmLabel: 'Generate OTP',
                              });
                              if (!ok) return;
                              setIssuingOtpId(activeShip.id);
                              try {
                                const res = await issueDeliveryOtp({
                                  user,
                                  shipment: activeShip,
                                  verificationType,
                                });
                                setIssuedOtpByShipment((prev) => ({
                                  ...prev,
                                  [activeShip.id]: {
                                    code: res.previewCode,
                                    expiresAtMs: res.expiresAtMs,
                                    verificationType,
                                  },
                                }));
                                showToast(`Single-use 6-digit OTP issued for ${activeShip.trackingNumber}`);
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : 'Unable to generate OTP', 'error');
                              } finally {
                                setIssuingOtpId(null);
                              }
                            }}
                            className="px-3.5 h-8 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold text-[12px] rounded-[6px] inline-flex items-center gap-1.5"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>{issuingOtpId === activeShip.id ? 'Generating...' : 'Generate 1-Time OTP'}</span>
                          </button>
                        </div>
                      </div>

                      {isPaymentLocked && (
                        <div className="p-3 rounded-[6px] bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 text-[12.5px] text-amber-900 dark:text-amber-200 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>
                            <strong>Awaiting Payment Confirmation:</strong> Once payment is confirmed, the seller will release this shipment and your delivery OTP will become available.
                          </span>
                        </div>
                      )}

                      {canBuyerConfirm && (
                        <div className="p-3 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                          <span className="text-slate-700 dark:text-[#D4D4D4]">
                            Received your parcel or collected from the pickup station? Confirm receipt directly:
                          </span>
                          <button
                            type="button"
                            disabled={confirmingShipmentId === activeShip.id}
                            onClick={async () => {
                              const ok = await confirmAction({
                                title:
                                  activeShip.deliveryMethodCode === 'pickup_station'
                                    ? 'Confirm Pickup Collected'
                                    : 'Confirm Parcel Delivered',
                                message: `Mark shipment ${activeShip.trackingNumber} as ${
                                  activeShip.deliveryMethodCode === 'pickup_station' ? 'collected' : 'delivered'
                                }?`,
                                confirmLabel: 'Confirm Receipt',
                              });
                              if (!ok) return;
                              setConfirmingShipmentId(activeShip.id);
                              try {
                                const matchedSub = suborders.find((s) => s.id === activeShip.suborderId || s.id === activeShip.id);
                                if (matchedSub) {
                                  if (activeShip.deliveryMethodCode === 'pickup_station') {
                                    await confirmBuyerPickupWithManager({
                                      suborder: matchedSub,
                                      actorRole: 'customer',
                                      actorUid: user.uid,
                                      actorName: displayName || user.displayName || 'Buyer',
                                    });
                                  } else {
                                    await updateSuborderAndDeliveryStatus({
                                      suborder: matchedSub,
                                      nextStatus: 'Delivered',
                                      actorRole: 'customer',
                                      actorUid: user.uid,
                                      actorName: displayName || user.displayName || 'Customer',
                                    });
                                  }
                                } else {
                                  const nextStatus =
                                    activeShip.deliveryMethodCode === 'pickup_station' ? 'collected' : 'delivered';
                                  await updateDoc(doc(db, 'shipments', activeShip.id), {
                                    status: nextStatus,
                                    buyerConfirmedAt: Date.now(),
                                    updatedAt: serverTimestamp(),
                                  });
                                }
                                showToast(`Receipt confirmed for ${activeShip.trackingNumber}`);
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : 'Unable to confirm receipt', 'error');
                              } finally {
                                setConfirmingShipmentId(null);
                              }
                            }}
                            className="px-3 py-1 bg-[#0F172A] hover:bg-slate-800 dark:bg-[#9dfc03] dark:text-[#0F172A] text-white font-bold text-[11.5px] rounded-[6px] disabled:opacity-50"
                          >
                            {confirmingShipmentId === activeShip.id
                              ? 'Confirming...'
                              : activeShip.deliveryMethodCode === 'pickup_station'
                                ? 'Confirm Pickup Collected'
                                : 'Confirm Parcel Delivered'}
                          </button>
                        </div>
                      )}

                      {otpInfo && (
                        <div className="p-2.5 rounded-[6px] bg-emerald-50 dark:bg-[#1DB954]/10 border border-emerald-200 dark:border-[#1DB954]/30 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <div>
                            <p className="font-bold text-[#15803D] dark:text-[#1DB954]">
                              Present One-Time Verification OTP (
                              {otpInfo.verificationType === 'station_collection_otp'
                                ? 'Station Collection'
                                : activeShip.deliveryMethodCode === 'office_delivery'
                                  ? 'Office Delivery'
                                  : 'Home Delivery'}
                              )
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3]">
                              Expires at {new Date(otpInfo.expiresAtMs).toLocaleTimeString()} · Single-use only (max 5 attempts)
                            </p>
                          </div>
                          <span className="font-mono text-[16px] font-black tracking-[0.2em] px-2.5 py-1 rounded bg-white dark:bg-[#181818] text-slate-900 dark:text-white border border-emerald-300 dark:border-[#1DB954]/40">
                            {otpInfo.code}
                          </span>
                        </div>
                      )}

                      <details className="pt-2 border-t border-slate-200 dark:border-white/10">
                        <summary className="cursor-pointer text-[12.5px] font-bold text-slate-800 dark:text-white select-none">
                          Delivery Details (Route, Custody &amp; Report an Issue)
                        </summary>
                        <div className="mt-3 space-y-3">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-stretch text-[12px]">
                            <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
                              <span className="text-slate-500 dark:text-[#B3B3B3]">Route</span>
                              <span className="font-semibold text-slate-900 dark:text-white mt-0.5">
                                {activeShip.originTown}, {activeShip.originCounty} → {activeShip.destinationTown}, {activeShip.destinationCounty}
                              </span>
                            </div>
                            <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
                              <span className="text-slate-500 dark:text-[#B3B3B3]">Method &amp; Tier</span>
                              <span className="font-semibold text-slate-900 dark:text-white mt-0.5 uppercase">
                                {activeShip.deliveryMethodCode.replace(/_/g, ' ')} · {activeShip.speedTier.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
                              <span className="text-slate-500 dark:text-[#B3B3B3]">Current Custody</span>
                              <span className="font-semibold text-slate-900 dark:text-white mt-0.5 capitalize">
                                {activeShip.currentCustodyType} · {activeShip.currentLocationLabel}
                              </span>
                            </div>
                            <div className="h-full flex flex-col justify-between p-2.5 rounded-[6px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
                              <span className="text-slate-500 dark:text-[#B3B3B3]">Parcels &amp; Weight</span>
                              <span className="font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                                {activeShip.parcelCount} parcel(s) · {activeShip.chargeableWeightKg} kg
                              </span>
                            </div>
                          </div>

                          {shipEvents.length > 0 && (
                            <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1.5 text-[12px]">
                              <p className="font-bold text-slate-900 dark:text-white">
                                Tracking Events ({shipEvents.length})
                              </p>
                              <div className="space-y-1 max-h-40 overflow-y-auto">
                                {shipEvents.slice(0, 10).map((ev) => (
                                  <div key={ev.id} className="flex flex-wrap justify-between gap-2 text-slate-600 dark:text-[#B3B3B3]">
                                    <span>
                                      <strong className="text-slate-900 dark:text-white">{ev.eventType.replace(/_/g, ' ')}</strong> · {ev.description}
                                    </span>
                                    <span className="text-[11px]">{ev.locationLabel}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <ExceptionCenterPanel
                            exceptions={deliveryExceptions}
                            shipments={shipments}
                            actorUid={user.uid}
                            actorName={displayName || user.displayName || 'Customer'}
                            actorRole="customer"
                            isAdmin={isAdmin}
                            onNotify={showToast}
                          />
                        </div>
                      </details>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {activeTab === 'wishlist' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Wishlist ({filteredWishlistProducts.length})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={savedSearch}
                      onChange={(e) => setSavedSearch(e.target.value)}
                      placeholder="Search wishlist..."
                      className={`${inputClass} pl-8 w-44`}
                    />
                  </div>
                  <select value={savedCatFilter} onChange={(e) => setSavedCatFilter(e.target.value)} className={inputClass}>
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              {filteredWishlistProducts.length === 0 ? (
                <p className="text-[13px] text-slate-500 dark:text-[#B3B3B3]">Your wishlist is empty. Tap the heart on any product to save it here.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-[3px] items-stretch">
                  {filteredWishlistProducts.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">My Reviews ({myReviews.length})</h2>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={reviewSearch}
                    onChange={(e) => setReviewSearch(e.target.value)}
                    placeholder="Search reviews..."
                    className={`${inputClass} pl-8 w-48`}
                  />
                </div>
              </div>
              {myReviews.length === 0 ? (
                <p className="text-[13px] text-slate-500 dark:text-[#B3B3B3]">You have not written any product reviews yet.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {myReviews
                    .filter((r) => !reviewSearch.trim() || r.comment.toLowerCase().includes(reviewSearch.trim().toLowerCase()))
                    .map((r) => (
                    <div key={r.id} className="py-3 text-[13px]">
                      <div className="flex justify-between items-center gap-2">
                        <StarRating rating={r.rating} size="xs" showScore />
                        <span className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">{formatTimestamp(r.createdAt)}</span>
                      </div>
                      <p className="text-slate-600 dark:text-[#B3B3B3] mt-1">{r.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'messages' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[420px] shadow-xs dark:shadow-none">
              <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/10 p-3 space-y-2">
                <h2 className="text-[14px] font-bold text-slate-900 dark:text-white px-1">Seller Messages</h2>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={convSearch}
                    onChange={(e) => setConvSearch(e.target.value)}
                    placeholder="Search chats..."
                    className={`w-full ${inputClass} pl-8`}
                  />
                </div>
                {conversations.length === 0 ? (
                  <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3] px-2">
                    No conversations yet. Click &ldquo;Message Seller&rdquo; on any product page.
                  </p>
                ) : (
                  conversations
                    .filter((c) => {
                      const q = convSearch.trim().toLowerCase();
                      return !q || `${c.sellerName} ${c.productName || ''} ${c.lastMessage || ''}`.toLowerCase().includes(q);
                    })
                    .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveConvId(c.id)}
                      className={`w-full text-left p-2.5 rounded-[6px] text-[12.5px] ${
                        activeConvId === c.id
                          ? 'bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]'
                          : 'text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#242424]'
                      }`}
                    >
                      <p className="font-semibold truncate">{c.sellerName}</p>
                      <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] truncate">{c.productName || c.lastMessage}</p>
                    </button>
                  ))
                )}
              </div>

              <div className="md:col-span-8 flex flex-col justify-between p-4">
                <div className="space-y-2 overflow-y-auto max-h-[300px]">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-2.5 rounded-[6px] max-w-[80%] text-[13px] ${
                        m.senderId === user.uid
                          ? 'ml-auto bg-[#1DB954] text-black font-medium'
                          : 'bg-slate-100 dark:bg-[#242424] text-slate-900 dark:text-white'
                      }`}
                    >
                      <p className="text-[11px] opacity-75 mb-0.5">
                        {m.senderId === user.uid
                          ? 'You'
                          : conversations.find((c) => c.id === activeConvId)?.sellerName || 'Store Support'}
                      </p>
                      <p>{m.body}</p>
                    </div>
                  ))}
                </div>
                {activeConvId && (
                  <form onSubmit={handleSendMessage} className="flex gap-2 pt-3 border-t border-slate-200 dark:border-white/10 mt-3">
                    <input
                      type="text"
                      value={msgInput}
                      onChange={(e) => setMsgInput(e.target.value)}
                      placeholder="Write a message to the seller..."
                      className={`flex-1 ${inputClass}`}
                    />
                    <button
                      type="submit"
                      className="px-4 h-9 bg-[#1DB954] hover:bg-[#1ED760] text-black rounded-[6px] text-[13px] font-bold inline-flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {activeTab === 'addresses' && (
            <div className="bg-white dark:bg-[#181818] border border-[#E5E7EB] dark:border-white/10 rounded-[12px] p-[5px] space-y-[5px]">
              <div className="flex flex-wrap items-center justify-between gap-[5px]">
                <h2 className="text-[12px] font-bold text-slate-900 dark:text-white">Saved Addresses</h2>
                <div className="relative">
                  <Search className="w-[14px] h-[14px] text-[#6B7280] absolute left-[8px] top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={addrSearch}
                    onChange={(e) => setAddrSearch(e.target.value)}
                    placeholder="Filter addresses..."
                    className="h-[30px] w-[150px] pl-[26px] pr-[8px] border border-[#E5E7EB] dark:border-white/15 rounded-[8px] bg-white dark:bg-[#242424] text-[12px] text-slate-900 dark:text-white placeholder-[#6B7280] focus:outline-none focus:border-[#00C853]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-[5px] items-stretch">
                {addresses
                  .filter((a) => {
                    const q = addrSearch.trim().toLowerCase();
                    return !q || `${a.label} ${a.county} ${a.town} ${a.street}`.toLowerCase().includes(q);
                  })
                  .map((a) => {
                    const isPickupAddr = /^pickup:/i.test(a.label || '');
                    return (
                      <div key={a.id} className={`h-full p-[7px] bg-[#F9FAFB] dark:bg-[#242424] border rounded-[8px] flex justify-between gap-[5px] text-[12px] ${a.isDefault ? 'border-[#15803D] bg-[#E6F4EA]/50 dark:bg-[#15803D]/10' : 'border-[#E5E7EB] dark:border-white/10'}`}>
                        <div className="min-w-0 space-y-[3px]">
                          <div className="flex flex-wrap items-center gap-[5px]">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">{a.label}</p>
                            {a.isDefault && (
                              <span className="text-[10.5px] font-bold px-[7px] py-[2px] rounded-full bg-[#15803D] text-white">
                                Default
                              </span>
                            )}
                            {isPickupAddr && (
                              <span className="text-[10.5px] font-semibold px-[7px] py-[2px] rounded-full bg-[#00C853]/15 text-[#15803D] dark:text-[#4ADE80]">
                                Preset Station
                              </span>
                            )}
                          </div>
                          <p className="text-[#6B7280] dark:text-[#B3B3B3] break-words">{a.street}, {a.town}</p>
                          <p className="text-[#6B7280] dark:text-[#B3B3B3]">{a.county} · {maskPhone(a.phone)}</p>
                          {!a.isDefault && (
                            <button
                              type="button"
                              onClick={() => void handleSetDefaultAddress(a)}
                              className="mt-1 px-2.5 h-[26px] rounded-full border border-[#15803D] bg-white hover:bg-[#E6F4EA] dark:bg-[#181818] text-[#15803D] dark:text-[#4ADE80] text-[11px] font-bold cursor-pointer"
                            >
                              Set as Default
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteAddress(a.id)}
                          className="text-[#6B7280] hover:text-red-600 dark:text-[#B3B3B3] dark:hover:text-red-400 self-start shrink-0 cursor-pointer"
                          aria-label="Delete address"
                        >
                          <Trash2 className="w-[14px] h-[14px]" />
                        </button>
                      </div>
                    );
                  })}
              </div>

              <form onSubmit={handleAddAddress} className="border-t border-[#E5E7EB] dark:border-white/10 pt-[7px] space-y-[5px] text-[12px]">
                <div className="inline-flex rounded-[8px] border border-[#E5E7EB] dark:border-white/10 p-[2px] bg-[#F9FAFB] dark:bg-[#242424] gap-[3px]">
                  <button
                    type="button"
                    onClick={() => {
                      setAddrMode('street');
                      setAddrError('');
                    }}
                    className={`h-[30px] px-[8px] rounded-[6px] text-[12px] font-semibold transition-colors cursor-pointer ${
                      addrMode === 'street'
                        ? 'bg-white dark:bg-[#181818] text-slate-900 dark:text-white shadow-xs'
                        : 'text-[#6B7280] dark:text-[#B3B3B3]'
                    }`}
                  >
                    Home / Office Address
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddrMode('preset_pickup');
                      setAddrError('');
                    }}
                    className={`h-[30px] px-[8px] rounded-[6px] text-[12px] font-semibold transition-colors cursor-pointer ${
                      addrMode === 'preset_pickup'
                        ? 'bg-white dark:bg-[#181818] text-slate-900 dark:text-white shadow-xs'
                        : 'text-[#6B7280] dark:text-[#B3B3B3]'
                    }`}
                  >
                    Preset Pickup Station
                  </button>
                </div>

                {addrMode === 'preset_pickup' ? (
                  <div className="space-y-[5px]">
                    <PresetPickupAddressPicker
                      stations={pickupStations}
                      selectedStationId={selectedPresetStationId}
                      onSelectStation={(st) => setSelectedPresetStationId(st?.id || '')}
                      title="Choose Preset Pickup Address"
                      subtitle="Select from approved pickup stations."
                      showNoneOption
                      noneLabel="-- Select a preset pickup station --"
                      inputClassName={inputClass}
                    />
                    <div className="flex flex-col gap-[3px]">
                      <label htmlFor="preset-addr-phone" className="text-[12px] font-semibold text-slate-900 dark:text-white">
                        Phone *
                      </label>
                      <input
                        id="preset-addr-phone"
                        type="tel"
                        required
                        value={addrPhone}
                        onChange={(e) => setAddrPhone(e.target.value)}
                        placeholder="Recipient phone (e.g. 0712345678)"
                        className={`w-full ${inputClass}`}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!selectedPresetStationId}
                      className="w-full h-[38px] bg-[#00C853] hover:bg-[#00b248] disabled:opacity-50 text-black text-[12px] font-bold rounded-[8px] cursor-pointer"
                    >
                      Save Preset Pickup Address
                    </button>
                  </div>
                ) : (
                  <div className="space-y-[5px]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-[5px]">
                      <div className="flex flex-col gap-[3px]">
                        <label htmlFor="addr-full-name" className="text-[12px] font-semibold text-slate-900 dark:text-white">
                          Full Name *
                        </label>
                        <input
                          id="addr-full-name"
                          type="text"
                          required
                          value={addrFullName}
                          onChange={(e) => setAddrFullName(e.target.value)}
                          placeholder={displayName || 'Full Name'}
                          className={`w-full ${inputClass}`}
                        />
                      </div>
                      <div className="flex flex-col gap-[3px]">
                        <label htmlFor="addr-phone" className="text-[12px] font-semibold text-slate-900 dark:text-white">
                          Phone *
                        </label>
                        <input
                          id="addr-phone"
                          type="tel"
                          required
                          value={addrPhone}
                          onChange={(e) => setAddrPhone(e.target.value)}
                          placeholder="0712345678"
                          className={`w-full ${inputClass}`}
                        />
                      </div>
                    </div>

                    <DeliveryLocationCascade
                      county={addrCounty}
                      town={addrTown}
                      onCountyChange={(nextCounty) => {
                        setAddrCounty(nextCounty);
                        setAddrTown('');
                        setAddrError('');
                      }}
                      onTownChange={(nextTown) => {
                        setAddrTown(nextTown);
                        setAddrError('');
                      }}
                      countyId="customer-addr-county"
                      townId="customer-addr-town"
                      error={addrError}
                      supportLinkTo="/account?tab=support"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-[5px]">
                      <div className="flex flex-col gap-[3px]">
                        <label htmlFor="addr-estate" className="text-[12px] font-semibold text-slate-900 dark:text-white">
                          Estate / Street *
                        </label>
                        <input
                          id="addr-estate"
                          type="text"
                          required
                          value={addrStreet}
                          onChange={(e) => setAddrStreet(e.target.value)}
                          placeholder="Estate / Street / Landmark"
                          className={`w-full ${inputClass}`}
                        />
                      </div>
                      <div className="flex flex-col gap-[3px]">
                        <label htmlFor="addr-house-no" className="text-[12px] font-semibold text-slate-900 dark:text-white">
                          House No.
                        </label>
                        <input
                          id="addr-house-no"
                          type="text"
                          value={addrHouseNo}
                          onChange={(e) => setAddrHouseNo(e.target.value)}
                          placeholder="House / Apt / Floor"
                          className={`w-full ${inputClass}`}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-[3px]">
                      <label htmlFor="addr-label" className="text-[12px] font-semibold text-slate-900 dark:text-white">
                        Label
                      </label>
                      <input
                        id="addr-label"
                        type="text"
                        value={addrLabel}
                        onChange={(e) => setAddrLabel(e.target.value)}
                        placeholder="Home / Office"
                        className={`w-full ${inputClass}`}
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full h-[38px] bg-[#00C853] hover:bg-[#00b248] text-black text-[12px] font-bold rounded-[8px] cursor-pointer"
                    >
                      Add Delivery Address
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-3.5">
              <form onSubmit={handleSaveSettings} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 text-[12px] shadow-xs dark:shadow-none">
                <h2 className="text-[14px] font-bold text-slate-900 dark:text-white">Account Settings &amp; Profile</h2>

                <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
                  {photoUrl ? (
                    <img
                      src={photoUrl}
                      alt={displayName || 'Profile picture'}
                      className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-[#1DB954] text-black text-base font-black flex items-center justify-center shrink-0">
                      {(displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="flex-1 min-w-[180px] space-y-1.5">
                    <p className="font-semibold text-slate-900 dark:text-white">Profile Photo</p>
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                      Crop &amp; auto-optimize (≤1 MB).
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 h-[30px] px-2.5 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[12px] cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingAvatar ? 'Uploading...' : 'Upload'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingAvatar}
                          className="hidden"
                          onChange={(e) => {
                            handleAvatarUpload(e.target.files?.[0] || null);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {photoUrl && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirmAction({
                              title: 'Clear Profile Photo',
                              message: 'Remove the current profile photo from your profile form? Save Profile afterwards to persist.',
                              confirmLabel: 'Remove Photo',
                              destructive: true,
                            });
                            if (ok) setPhotoUrl('');
                          }}
                          className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 dark:border-white/15 text-[12px] font-medium text-slate-600 dark:text-[#B3B3B3] hover:text-red-600"
                        >
                          Remove Photo
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">JPG, PNG, or WebP up to 5 MB.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Display Name</label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className={`w-full ${inputClass}`}
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Phone Number</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0712345678"
                      className={`w-full ${inputClass}`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Preferred Payment Method</label>
                    <select
                      value={preferredPayment}
                      onChange={(e) => setPreferredPayment(e.target.value as PaymentMethod)}
                      className={`w-full ${inputClass}`}
                    >
                      <option value="mpesa_stk">M-Pesa STK Push</option>
                      <option value="mpesa_paybill">M-Pesa Paybill</option>
                      <option value="card">Mastercard / Visa / Credit &amp; Debit Card</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-between gap-3 rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Personalised recommendations
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                        When off, Users Also Bought shows popular similar items only.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={personalizedRecs}
                      aria-label="Personalised recommendations"
                      onClick={() => {
                        const next = !personalizedRecs;
                        setPersonalizedRecs(next);
                        setPersonalizedRecommendationsEnabled(next, user.uid);
                        showToast(
                          next
                            ? 'Personalised recommendations turned On'
                            : 'Personalised recommendations turned Off (showing popular similar only)',
                          'info'
                        );
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        personalizedRecs ? 'bg-[#15803D]' : 'bg-slate-300 dark:bg-white/20'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          personalizedRecs ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>
                {contactWarnings.length > 0 && (
                  <div className="p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-[8px] space-y-2 text-[12.5px]">
                    <p className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Similar or Existing Phone Notice</span>
                    </p>
                    <ul className="list-disc pl-5 text-amber-900 dark:text-amber-200">
                      {contactWarnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                    <label className="flex items-start gap-2 text-slate-800 dark:text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={contactConfirmed}
                        onChange={(e) => setContactConfirmed(e.target.checked)}
                        className="mt-0.5 accent-[#1DB954]"
                      />
                      <span>I confirm this phone number update is my own verified contact.</span>
                    </label>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                  <button type="submit" className="h-[30px] px-3 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold rounded-[6px] cursor-pointer">
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-slate-800 dark:text-white text-[12px] font-semibold cursor-pointer"
                  >
                    {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-700" />}
                    <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
                  </button>
                </div>
              </form>

              <MarketplaceLinksSection />
            </div>
          )}

          {activeTab === 'support' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Help &amp; Support</h2>
                <form onSubmit={handleCreateTicket} className="space-y-2.5 border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 bg-slate-50 dark:bg-[#242424]">
                  <input
                    type="text"
                    required
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder="Subject (e.g. Delivery inquiry for Order ADB-...)"
                    className={`w-full bg-white dark:bg-[#181818] ${inputClass}`}
                  />
                  <textarea
                    rows={3}
                    required
                    value={ticketMessage}
                    onChange={(e) => setTicketMessage(e.target.value)}
                    placeholder="How can our Nairobi support team help?"
                    className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]"
                  />
                  <button type="submit" className="h-[30px] px-3 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold rounded-[6px] cursor-pointer">
                    Send
                  </button>
                </form>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                  <span className="font-semibold text-slate-900 dark:text-white">Your Tickets</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={ticketSearch}
                        onChange={(e) => setTicketSearch(e.target.value)}
                        placeholder="Search tickets..."
                        className={`${inputClass} pl-8 w-44`}
                      />
                    </div>
                    <select value={ticketStatusFilter} onChange={(e) => setTicketStatusFilter(e.target.value)} className={inputClass}>
                      <option value="all">All Status</option>
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {tickets
                    .filter((t) => {
                      if (ticketStatusFilter !== 'all' && t.status !== ticketStatusFilter) return false;
                      const q = ticketSearch.trim().toLowerCase();
                      return !q || `${t.subject} ${t.message}`.toLowerCase().includes(q);
                    })
                    .map((t) => (
                    <div key={t.id} className="py-3 space-y-1">
                      <div className="flex justify-between">
                        <span className="font-semibold text-slate-900 dark:text-white">{t.subject}</span>
                        <span className="text-[12px] font-semibold uppercase text-[#15803D] dark:text-[#1DB954]">{t.status}</span>
                      </div>
                      <p className="text-slate-600 dark:text-[#B3B3B3]">{t.message}</p>
                      {t.adminReply && (
                        <p className="text-[12.5px] bg-[#1DB954]/10 border border-[#1DB954]/25 p-2 rounded-[6px] text-[#15803D] dark:text-[#1DB954]">
                          Support Reply: {t.adminReply}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <MarketplaceLinksSection />
            </div>
          )}
        </main>
      </div>
      {labelShipment && (
        <ParcelLabelModal
          shipment={labelShipment}
          onClose={() => setLabelShipment(null)}
        />
      )}
      <ImageEditorModal
        file={pendingAvatarFile}
        title="Crop Profile Photo"
        defaultAspect="1:1"
        maxOutputDimension={600}
        onCancel={() => setPendingAvatarFile(null)}
        onConfirm={(editedFile) => {
          setPendingAvatarFile(null);
          void commitAvatarUpload(editedFile);
        }}
      />
    </div>
  );
}
