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
import { KenyaFlagIcon } from '../components/common/KenyaFlagIcon';
import { StarRating } from '../components/common/StarRating';
import {
  DELIVERY_COUNTIES,
  formatKES,
  formatTimestamp,
  getOrderModeSummary,
  matchesOrderSearch,
  matchesProductSearch,
} from '../utils/format';
import { maskEmail, maskPhone } from '../utils/privacy';
import { deriveParentOrderStatus } from '../lib/checkoutMath';
import { KENYA_COUNTY_TOWNS } from '../data/kenyaLocations';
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
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrCounty, setAddrCounty] = useState('Nairobi');
  const [addrTown, setAddrTown] = useState('');
  const [addrStreet, setAddrStreet] = useState('');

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

  const MarketplaceLinksSection = () => (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14.5px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <FileText className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Marketplace Info, Policies &amp; Support</span>
        </h2>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-[#B3B3B3]">KES · Retail</span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[12.5px]">
        {!isAdmin && (
          <button
            type="button"
            onClick={() => openBecomePartnerModal()}
            className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium cursor-pointer text-left"
          >
            <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Become Partner</span>
          </button>
        )}
        {hasSellerPortalAccess && (
          <Link
            to="/seller"
            className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium"
          >
            <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Seller Dashboard</span>
          </Link>
        )}
        {Boolean(courierProfile) && (
          <Link
            to="/courier"
            className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium"
          >
            <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Courier Portal</span>
          </Link>
        )}
        {Boolean(logisticsProfile || hasLogisticsPortalAccess || isAdmin) && (
          <Link
            to="/logistics"
            className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium"
          >
            <Building2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Logistics Dashboard</span>
          </Link>
        )}
        {isAdmin && (
          <Link
            to="/station"
            className="flex items-center gap-2 px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium"
          >
            <MapPin className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span className="truncate">Pickup Station Desk</span>
          </Link>
        )}
        <Link
          to="/brands"
          className="px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium truncate"
        >
          Official Brands
        </Link>
        <Link
          to="/page/about-us"
          className="px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium truncate"
        >
          About adBay
        </Link>
        <Link
          to="/page/contact-us"
          className="px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium truncate"
        >
          Contact &amp; Help
        </Link>
        <Link
          to="/page/faqs"
          className="px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium truncate"
        >
          FAQs
        </Link>
        <Link
          to="/page/return-policy"
          className="px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium truncate"
        >
          Return Policy
        </Link>
        <Link
          to="/page/terms-and-conditions"
          className="px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium truncate"
        >
          Terms &amp; Conditions
        </Link>
        <Link
          to="/page/privacy-policy"
          className="px-3 py-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-800 dark:text-white font-medium truncate"
        >
          Privacy Policy
        </Link>
      </div>
      <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center gap-4 text-[12px] text-slate-600 dark:text-[#B3B3B3]">
        <a href={`mailto:${siteContent.contactEmail}`} className="inline-flex items-center gap-1.5 hover:text-[#15803D] dark:hover:text-[#1DB954]">
          <Mail className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
          <span>{siteContent.contactEmail}</span>
        </a>
        <span className="inline-flex items-center gap-1.5">
          <Phone className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
          <span>{siteContent.contactPhone}</span>
        </span>
      </div>
    </div>
  );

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
        await addDoc(collection(db, 'users', user.uid, 'addresses'), {
          userId: user.uid,
          label,
          recipientName: displayName || user.displayName || 'Customer',
          phone: addrPhone.trim() || phone || '0712345678',
          county: station.county,
          town: townVal,
          street: streetVal,
          isDefault: addresses.length === 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSelectedPresetStationId('');
        showToast('Preset pickup address saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/addresses`);
      }
      return;
    }

    if (!addrTown.trim() || !addrStreet.trim()) return;
    const ok = await confirmAction({
      title: 'Save Delivery Address',
      message: `Add "${addrLabel.trim() || 'Home'}" delivery address (${addrStreet.trim()}, ${addrTown.trim()}, ${addrCounty})?`,
      confirmLabel: 'Save Address',
    });
    if (!ok) return;
    try {
      await addDoc(collection(db, 'users', user.uid, 'addresses'), {
        userId: user.uid,
        label: (addrLabel.trim() || 'Home').slice(0, 60),
        recipientName: displayName || user.displayName || 'Customer',
        phone: addrPhone.trim() || phone || '0712345678',
        county: addrCounty,
        town: addrTown.trim().slice(0, 80),
        street: addrStreet.trim().slice(0, 200),
        isDefault: addresses.length === 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAddrTown('');
      setAddrStreet('');
      showToast('Delivery address saved');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/addresses`);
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
      showToast('Address removed', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/addresses/${id}`);
    }
  };

  const handleAvatarUpload = async (file: File | null) => {
    if (!file || !user) return;
    const ok = await confirmAction({
      title: 'Update Profile Picture',
      message: `Upload and set "${file.name}" as your profile picture?`,
      confirmLabel: 'Upload Photo',
    });
    if (!ok) return;
    setUploadingAvatar(true);
    try {
      const uploadedUrl = await uploadMarketplaceFile(`users/${user.uid}`, file);
      setPhotoUrl(uploadedUrl);
      await updateDoc(doc(db, 'users', user.uid), {
        photoUrl: uploadedUrl,
        updatedAt: serverTimestamp(),
      });
      await syncAuthUserProfile({ photoURL: uploadedUrl });
      showToast('Profile picture updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not upload profile picture', 'error');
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
    { id: 'wishlist', label: 'Saved Items', icon: Heart, color: 'text-rose-600 dark:text-rose-400' },
    { id: 'reviews', label: 'My Reviews', icon: Star, color: 'text-yellow-500 dark:text-yellow-400' },
    { id: 'messages', label: 'Messages', icon: MessageSquare, color: 'text-indigo-600 dark:text-indigo-400' },
    { id: 'addresses', label: 'Addresses', icon: MapPin, color: 'text-teal-600 dark:text-teal-400' },
    { id: 'settings', label: 'Account Settings', icon: Settings, color: 'text-violet-600 dark:text-violet-400' },
    { id: 'support', label: 'Help & Support', icon: HelpCircle, color: 'text-cyan-600 dark:text-cyan-400' },
  ];

  const inputClass =
    'h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12px] focus:outline-none focus:border-[#1DB954]';

  return (
    <div className="px-3 sm:px-5 py-3">
      <SeoHead title="My Account | adBay" description="Manage your adBay orders, delivery tracking, addresses, wishlist, and seller messages." />

      {!user.emailVerified && (
        <div className="mb-3 p-2.5 bg-amber-50 dark:bg-[#F59E0B]/10 border border-amber-300 dark:border-[#F59E0B]/30 rounded-[6px] flex flex-wrap items-center justify-between gap-2 text-[12px] text-amber-900 dark:text-[#FDE68A]">
          <span>Verify your email address ({user.email}) for added account security. Email verification is optional to shop and check out.</span>
          <button
            type="button"
            onClick={() => resendVerification()}
            className="px-2.5 py-1 bg-[#1DB954] text-black rounded-[6px] text-[11px] font-bold"
          >
            Resend Email
          </button>
        </div>
      )}

      <div className="mb-3 bg-white dark:bg-[#181818] border border-[#D4D9D1] dark:border-white/10 rounded-[10px] p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs dark:shadow-none">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            {photoUrl || user.photoURL ? (
              <img
                src={photoUrl || user.photoURL || ''}
                alt={displayName || 'Profile avatar'}
                className="w-11 h-11 rounded-full object-cover ring-2 ring-[#9DFC03] bg-[#F3F5F2] dark:bg-[#242424]"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-[#9DFC03] text-[#171717] text-base font-black flex items-center justify-center">
                {(displayName || user.email || 'U').slice(0, 1).toUpperCase()}
              </div>
            )}
            <label
              title="Change profile picture"
              className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#171717] dark:bg-white text-[#9DFC03] dark:text-[#171717] flex items-center justify-center cursor-pointer shadow-sm hover:scale-105 transition-transform"
            >
              <Camera className="w-3 h-3" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleAvatarUpload(e.target.files?.[0] || null)}
              />
            </label>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-display font-black text-[12px] text-[#171717] dark:text-white">adBay</span>
              <KenyaFlagIcon className="w-3 h-3 shrink-0" />
              <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-[#171717] text-[#9DFC03] leading-none">Account</span>
            </div>
            <h1 className="text-[14.5px] sm:text-[15.5px] font-bold text-[#171717] dark:text-white truncate mt-0.5">
              {displayName || user.email?.split('@')[0] || 'adBay Member'}
            </h1>
            <p className="text-[11.5px] text-[#666666] dark:text-[#A3A3A3] truncate">
              {maskEmail(user.email || undefined)} {phone ? `· ${maskPhone(phone)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/shop"
            className="px-3 py-1.5 rounded-[8px] bg-[#171717] hover:bg-[#262626] text-white text-[11.5px] font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-[#9DFC03]" />
            <span>Go to Shop</span>
          </Link>
          <button
            type="button"
            onClick={() => setTab('settings')}
            className="px-3 py-1.5 rounded-[8px] border border-[#171717]/60 dark:border-white/20 bg-[#F3F5F2] hover:bg-[#E7EBE5] dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-[11.5px] font-semibold text-[#171717] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03]" />
            <span>Edit Profile</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
        <aside className="lg:col-span-3 bg-[#F3F5F2] dark:bg-[#181818] border border-[#D4D9D1] dark:border-white/10 rounded-[10px] p-1.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-0.5 shadow-xs dark:shadow-none">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-[#171717] text-white font-bold border-l-[3px] border-[#9DFC03]'
                    : 'border-l-[3px] border-transparent font-medium text-[#171717] hover:bg-white dark:text-[#B3B3B3] dark:hover:bg-[#242424] dark:hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${activeTab === item.id ? 'text-[#9DFC03]' : item.color}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </aside>

        <main className="lg:col-span-9 space-y-3.5 text-[12px]">
          {activeTab === 'overview' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-stretch">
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
                  <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Saved Items</p>
                  <p className="text-[17px] font-bold text-slate-900 dark:text-white tabular-nums">{wishlistIds.size}</p>
                </div>
                <div className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 shadow-xs dark:shadow-none">
                  <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Saved Addresses</p>
                  <p className="text-[17px] font-bold text-slate-900 dark:text-white tabular-nums">{addresses.length}</p>
                </div>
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
                  </div>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-[13px] text-slate-500 dark:text-[#B3B3B3]">No notifications yet.</p>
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
                      <span>Live Per-Product Order Tracking &amp; Pickup Proof</span>
                    </h2>
                    <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
                      Real-time per-product milestones and unique buyer pickup code verification.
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
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <select
                      aria-label="Select shipment to track"
                      value={selectedTrackingSub?.id || ''}
                      onChange={(e) => {
                        setSelectedTrackingSubId(e.target.value);
                        setTab('tracking', { sub: e.target.value });
                      }}
                      className={inputClass}
                    >
                      {filteredTrackingSubs.map((s) => {
                        const mode = getOrderModeSummary({
                          deliveryMethod: s.deliveryMethod,
                          fulfilmentMethod: s.fulfilmentMethod,
                          pickupPointName: s.pickupPointName,
                          pickupPointId: s.pickupPointId,
                          logisticsCompanyName: s.logisticsCompanyName,
                        });
                        return (
                          <option key={s.id} value={s.id}>
                            {s.orderNumber} — {s.sellerName} · {mode.shippingModeLabel} ({s.status})
                          </option>
                        );
                      })}
                    </select>
                    {filteredTrackingSubs.length > 1 && (
                      <div className="flex gap-2 overflow-x-auto no-scrollbar">
                        {filteredTrackingSubs.map((s) => {
                          const active = selectedTrackingSub?.id === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => {
                                setSelectedTrackingSubId(s.id);
                                setTab('tracking', { sub: s.id });
                              }}
                              className={`px-3 py-1.5 rounded-[6px] text-[12px] font-semibold whitespace-nowrap border transition-colors ${
                                active
                                  ? 'bg-[#1DB954] border-[#1DB954] text-black font-bold'
                                  : 'bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#E5E5E5]'
                              }`}
                            >
                              <span className="font-mono">{s.orderNumber}</span> · {s.status}
                            </button>
                          );
                        })}
                      </div>
                    )}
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
                    className="inline-block mt-1 px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12.5px] font-bold rounded-[6px]"
                  >
                    Browse Marketplace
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
                            <span>Central Logistics Shipment &amp; Single-Use Verification OTP</span>
                          </h3>
                          <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                            Tracking <span className="font-mono font-bold text-slate-900 dark:text-white">{activeShip.trackingNumber}</span> · Carrier: {activeShip.assignedCompanyName}
                            {activeShip.pickupStationName ? ` · Station: ${activeShip.pickupStationName}` : ''}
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
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Saved Items ({filteredWishlistProducts.length})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={savedSearch}
                      onChange={(e) => setSavedSearch(e.target.value)}
                      placeholder="Search saved items..."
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
                <p className="text-[13px] text-slate-500 dark:text-[#B3B3B3]">No saved items match your filter.</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-stretch">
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
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Saved Delivery Addresses</h2>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={addrSearch}
                    onChange={(e) => setAddrSearch(e.target.value)}
                    placeholder="Filter addresses..."
                    className={`${inputClass} pl-8 w-44`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
                {addresses
                  .filter((a) => {
                    const q = addrSearch.trim().toLowerCase();
                    return !q || `${a.label} ${a.county} ${a.town} ${a.street}`.toLowerCase().includes(q);
                  })
                  .map((a) => {
                    const isPickupAddr = /^pickup:/i.test(a.label || '');
                    return (
                      <div key={a.id} className="h-full p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] flex justify-between gap-2 text-[13px]">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">{a.label}</p>
                            {isPickupAddr && (
                              <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]">
                                Preset Station
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600 dark:text-[#B3B3B3] break-words">{a.street}, {a.town}</p>
                          <p className="text-slate-600 dark:text-[#B3B3B3]">{a.county} · {maskPhone(a.phone)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteAddress(a.id)}
                          className="text-slate-500 hover:text-red-600 dark:text-[#B3B3B3] dark:hover:text-red-400 self-start shrink-0"
                          aria-label="Delete address"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
              </div>

              <form onSubmit={handleAddAddress} className="border-t border-slate-200 dark:border-white/10 pt-4 space-y-3 text-[13px]">
                <div className="inline-flex rounded-[6px] border border-slate-200 dark:border-white/10 p-0.5 bg-slate-50 dark:bg-[#242424]">
                  <button
                    type="button"
                    onClick={() => setAddrMode('street')}
                    className={`px-3 py-1.5 rounded-[5px] text-[12px] font-semibold transition-colors ${
                      addrMode === 'street'
                        ? 'bg-white dark:bg-[#181818] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-[#B3B3B3]'
                    }`}
                  >
                    Home / Office Address
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddrMode('preset_pickup')}
                    className={`px-3 py-1.5 rounded-[5px] text-[12px] font-semibold transition-colors ${
                      addrMode === 'preset_pickup'
                        ? 'bg-white dark:bg-[#181818] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-[#B3B3B3]'
                    }`}
                  >
                    Preset Pickup Station
                  </button>
                </div>

                {addrMode === 'preset_pickup' ? (
                  <div className="space-y-3">
                    <PresetPickupAddressPicker
                      stations={pickupStations}
                      selectedStationId={selectedPresetStationId}
                      onSelectStation={(st) => setSelectedPresetStationId(st?.id || '')}
                      title="Choose Preset Pickup Address"
                      subtitle="Select from already preset approved pickup stations — no manual address typing required."
                      showNoneOption
                      noneLabel="-- Select a preset pickup station --"
                      inputClassName={inputClass}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="tel"
                        required
                        value={addrPhone}
                        onChange={(e) => setAddrPhone(e.target.value)}
                        placeholder="Recipient phone (e.g. 0712345678)"
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={!selectedPresetStationId}
                        className="py-2 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold rounded-[6px]"
                      >
                        Save Preset Pickup Address
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={addrLabel}
                      onChange={(e) => setAddrLabel(e.target.value)}
                      placeholder="Label (e.g. Home, Office)"
                      className={inputClass}
                    />
                    <input
                      type="tel"
                      required
                      value={addrPhone}
                      onChange={(e) => setAddrPhone(e.target.value)}
                      placeholder="Phone (e.g. 0712345678)"
                      className={inputClass}
                    />
                    <select
                      value={addrCounty}
                      onChange={(e) => {
                        const nextCounty = e.target.value;
                        setAddrCounty(nextCounty);
                        setAddrTown((KENYA_COUNTY_TOWNS[nextCounty] || [])[0] || '');
                      }}
                      className={inputClass}
                    >
                      {DELIVERY_COUNTIES.filter((c) => c !== 'Nationwide').map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <>
                      <input
                        type="text"
                        required
                        list="customer-addr-towns"
                        value={addrTown}
                        onChange={(e) => setAddrTown(e.target.value)}
                        placeholder="Town / Estate"
                        className={inputClass}
                      />
                      <datalist id="customer-addr-towns">
                        {(KENYA_COUNTY_TOWNS[addrCounty] || []).map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                    </>
                    <input
                      type="text"
                      required
                      value={addrStreet}
                      onChange={(e) => setAddrStreet(e.target.value)}
                      placeholder="Street / Building / Landmark"
                      className={`sm:col-span-2 ${inputClass}`}
                    />
                    <button type="submit" className="sm:col-span-2 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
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
                  <div className="flex-1 min-w-[200px] space-y-2">
                    <p className="font-semibold text-slate-900 dark:text-white">Customer Account Profile Photo</p>
                    <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                      Each dashboard (Seller, Logistics, Courier, Station, Admin) supports its own separate logo or profile photo from its header menu.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[12px] cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingAvatar ? 'Uploading...' : 'Upload Photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingAvatar}
                          className="hidden"
                          onChange={(e) => handleAvatarUpload(e.target.files?.[0] || null)}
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
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
                  <button type="submit" className="px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
                    Save Profile
                  </button>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-slate-800 dark:text-white font-semibold"
                  >
                    {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
                    <span>{theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}</span>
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
                  <button type="submit" className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
                    Submit Ticket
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
    </div>
  );
}
