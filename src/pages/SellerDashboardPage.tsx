import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  BarChart3,
  Boxes,
  Camera,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  FileText,
  FolderTree,
  HelpCircle,
  Image as ImageIcon,
  LayoutDashboard,
  MessageSquare,
  Package,
  Percent,
  PlusCircle,
  QrCode,
  ScanLine,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Star,
  Store as StoreIcon,
  Tag,
  Trash2,
  Truck,
  Upload,
  Users,
  Wallet,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  syncAuthUserProfile,
  uploadMarketplaceFile,
} from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import {
  buildListingLiveSnapshot,
  buildSellerLiveSnapshot,
  canSellerStayLive,
  getSellerContinuityState,
  hasMajorListingEdit,
  hasMajorSellerEdit,
} from '../lib/sellerContinuity';
import {
  resolveSellerDeliveryConfig,
  SellerDeliveryConfig,
} from '../lib/checkoutDeliveryOptions';
import { SellerDeliverySettingsSection } from '../components/seller/SellerDeliverySettingsSection';
import {
  BonleeSellerHomePanel,
  BonleeSellerOrderBreakdownBar,
  BonleeSellerPayoutStatementPanel,
} from '../components/seller/BonleeSellerDashboardPanels';
import {
  Brand,
  ChatMessage,
  CommissionRecord,
  Conversation,
  Coupon,
  FulfilmentMethod,
  InventoryRecord,
  Payout,
  Product,
  Refund,
  Review,
  Seller,
  SellerReview,
  Suborder,
  SuborderStatus,
  SupportTicket,
  VehicleKind,
} from '../types/marketplace';
import { SeoHead } from '../components/common/SeoHead';
import { DocumentsGallery } from '../components/common/DocumentsGallery';
import { AccountBadges, formatApprovalStatusLabel } from '../components/common/AccountBadges';
import { WpPortalShell } from '../components/layout/WpPortalShell';
import { WpPageHeader } from '../components/admin/WpDataTable';
import { PortalTeamTab } from '../components/common/PortalTeamTab';
import { StarRating } from '../components/common/StarRating';
import { OrderStatusTracker } from '../components/orders/OrderStatusTracker';
import { RichProductForm, RichProductSavePayload } from '../components/seller/RichProductForm';
import { formatProductWeight } from '../data/categoryTemplates';
import {
  loadLocalVariantTemplates,
  saveLocalVariantTemplates,
  SellerVariantTemplate,
} from '../lib/variants';
import { computeSellerRatingSummary, sortTimestampMs } from '../lib/reviews';
import {
  canAccessSellerTab,
  hasPortalPermission,
  resolveEffectivePortalRole,
} from '../lib/portalRbac';
import { notifyAdmins } from '../services/notificationService';
import {
  DELIVERY_COUNTIES,
  formatKES,
  formatTimestamp,
  getOrderModeSummary,
  getVehicleTypeLabel,
  matchesOrderSearch,
  matchesProductSearch,
  slugify,
} from '../utils/format';
import {
  computeWeeklySettlementStatement,
  getNextMondaySettlementDate,
} from '../lib/checkoutMath';
import {
  assignDeliveryPersonToSuborder,
  cancelOrReturnSuborderTransaction,
  checkSimilarOrRegisteredContacts,
  registerContactHashes,
  updateSuborderAndDeliveryStatus,
} from '../services/orderService';
import { assignShipmentToCourierOrCompany, markShipmentPacked } from '../services/logisticsService';
import type { DeliveryException, Shipment } from '../types/logistics';
import { ParcelLabelModal } from '../components/logistics/ParcelLabelModal';
import { QrBarcodeScannerModal } from '../components/logistics/QrBarcodeScannerModal';
import { ExceptionCenterPanel } from '../components/logistics/ExceptionCenterPanel';

type SellerTab =
  | 'overview'
  | 'products'
  | 'add_product'
  | 'categories'
  | 'inventory'
  | 'orders'
  | 'fulfilment'
  | 'messages'
  | 'promotions'
  | 'coupons'
  | 'reviews'
  | 'analytics'
  | 'earnings'
  | 'payouts'
  | 'settings'
  | 'documents'
  | 'verification'
  | 'team'
  | 'support';

const SELLER_NAV: Array<{
  id: SellerTab;
  label: string;
  group: string;
  icon: typeof LayoutDashboard;
  iconColor: string;
}> = [
  { id: 'overview', label: 'Overview', group: 'STORE', icon: LayoutDashboard, iconColor: 'text-emerald-600 dark:text-emerald-400' },
  { id: 'products', label: 'Products', group: 'STORE', icon: Package, iconColor: 'text-amber-600 dark:text-amber-400' },
  { id: 'add_product', label: 'Add Product', group: 'STORE', icon: PlusCircle, iconColor: 'text-green-600 dark:text-green-400' },
  { id: 'categories', label: 'Categories', group: 'STORE', icon: FolderTree, iconColor: 'text-orange-600 dark:text-orange-400' },
  { id: 'inventory', label: 'Inventory', group: 'STORE', icon: Boxes, iconColor: 'text-indigo-600 dark:text-indigo-400' },
  { id: 'orders', label: 'Orders', group: 'ORDERS & DISPATCH', icon: ClipboardList, iconColor: 'text-sky-600 dark:text-sky-400' },
  { id: 'fulfilment', label: 'Order Fulfilment', group: 'ORDERS & DISPATCH', icon: Truck, iconColor: 'text-blue-600 dark:text-blue-400' },
  { id: 'messages', label: 'Messages', group: 'ORDERS & DISPATCH', icon: MessageSquare, iconColor: 'text-cyan-600 dark:text-cyan-400' },
  { id: 'promotions', label: 'Promotions', group: 'GROWTH & FINANCE', icon: Tag, iconColor: 'text-pink-600 dark:text-pink-400' },
  { id: 'coupons', label: 'Discounts & Coupons', group: 'GROWTH & FINANCE', icon: Percent, iconColor: 'text-violet-600 dark:text-violet-400' },
  { id: 'reviews', label: 'Reviews', group: 'GROWTH & FINANCE', icon: Star, iconColor: 'text-yellow-500 dark:text-yellow-400' },
  { id: 'analytics', label: 'Sales Analytics', group: 'GROWTH & FINANCE', icon: BarChart3, iconColor: 'text-purple-600 dark:text-purple-400' },
  { id: 'earnings', label: 'Earnings', group: 'GROWTH & FINANCE', icon: DollarSign, iconColor: 'text-lime-600 dark:text-lime-400' },
  { id: 'payouts', label: 'Payouts', group: 'GROWTH & FINANCE', icon: Wallet, iconColor: 'text-emerald-600 dark:text-emerald-400' },
  { id: 'settings', label: 'Store Settings', group: 'ACCOUNT & COMPLIANCE', icon: Settings, iconColor: 'text-slate-600 dark:text-slate-300' },
  { id: 'documents', label: 'Official Documents', group: 'ACCOUNT & COMPLIANCE', icon: FileText, iconColor: 'text-teal-600 dark:text-teal-400' },
  { id: 'verification', label: 'Verification', group: 'ACCOUNT & COMPLIANCE', icon: ShieldCheck, iconColor: 'text-green-600 dark:text-green-400' },
  { id: 'team', label: 'Team & Roles', group: 'ACCOUNT & COMPLIANCE', icon: Users, iconColor: 'text-fuchsia-600 dark:text-fuchsia-400' },
  { id: 'support', label: 'Support', group: 'ACCOUNT & COMPLIANCE', icon: HelpCircle, iconColor: 'text-rose-600 dark:text-rose-400' },
];

export function SellerDashboardPage() {
  const navigate = useNavigate();
  const {
    user,
    userProfile,
    sellerProfile,
    sellerMemberships,
    stores,
    categories,
    brands,
    approvedCouriers,
    logisticsCompanies,
    liveProductIds,
    settings,
    siteContent,
    logout,
    showToast,
  } = useMarketplace();
  const { confirmAction } = useConfirmAction();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<SellerTab>(() => {
    const q = (searchParams.get('tab') || '').trim();
    const valid: SellerTab[] = [
      'overview', 'orders', 'products', 'add_product', 'inventory',
      'messages', 'reviews', 'promotions', 'payouts', 'documents',
      'verification', 'team', 'settings',
    ];
    return valid.includes(q as SellerTab) ? (q as SellerTab) : 'overview';
  });
  useEffect(() => {
    const q = (searchParams.get('tab') || '').trim();
    const valid: SellerTab[] = [
      'overview', 'orders', 'products', 'add_product', 'inventory',
      'messages', 'reviews', 'promotions', 'payouts', 'documents',
      'verification', 'team', 'settings',
    ];
    if (q && valid.includes(q as SellerTab)) {
      setTab(q as SellerTab);
    }
  }, [searchParams]);
  const [assignedSellers, setAssignedSellers] = useState<Seller[]>([]);
  const [selectedSellerId, setSelectedSellerId] = useState<string>('');
  const requestedSellerId = (searchParams.get('sellerId') || '').trim();

  // Load assigned seller stores from active portal memberships
  useEffect(() => {
    if (!user || sellerMemberships.length === 0) {
      setAssignedSellers([]);
      return;
    }
    let cancelled = false;
    Promise.all(
      sellerMemberships.map(async (m) => {
        try {
          const snap = await getDoc(doc(db, 'sellers', m.entityId));
          return snap.exists() ? ({ id: snap.id, ...(snap.data() as Omit<Seller, 'id'>) }) : null;
        } catch {
          return null;
        }
      })
    ).then((items) => {
      if (!cancelled) {
        setAssignedSellers(items.filter((x): x is Seller => Boolean(x)));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user, sellerMemberships]);

  const manageableSellers = useMemo(() => {
    const map = new Map<string, Seller>();
    if (sellerProfile) map.set(sellerProfile.id, sellerProfile);
    for (const s of assignedSellers) map.set(s.id, s);
    return Array.from(map.values());
  }, [sellerProfile, assignedSellers]);

  const activeSeller = useMemo(() => {
    if (manageableSellers.length === 0) return null;
    const preferredId = selectedSellerId || requestedSellerId;
    if (preferredId) {
      const match = manageableSellers.find((s) => s.id === preferredId);
      if (match) return match;
    }
    return sellerProfile || manageableSellers[0];
  }, [manageableSellers, selectedSellerId, requestedSellerId, sellerProfile]);

  const isActiveSellerOwner = Boolean(
    user && activeSeller && (activeSeller.id === user.uid || activeSeller.ownerId === user.uid)
  );

  const activeMembership = useMemo(() => {
    if (!user || !activeSeller) return null;
    return sellerMemberships.find((m) => m.entityId === activeSeller.id && m.status === 'active') || null;
  }, [user, activeSeller, sellerMemberships]);

  const effectiveRole = useMemo(
    () =>
      resolveEffectivePortalRole({
        portalType: 'seller',
        userUid: user?.uid,
        ownerId: activeSeller ? activeSeller.ownerId || activeSeller.id : undefined,
        isPlatformAdmin: false,
        activeMembership,
      }),
    [user?.uid, activeSeller, activeMembership]
  );

  const canManageProducts = hasPortalPermission(effectiveRole.permissions, 'seller:products', effectiveRole.isOwnerOrAdmin);
  const canManageInventory = hasPortalPermission(effectiveRole.permissions, 'seller:inventory', effectiveRole.isOwnerOrAdmin);
  const canManageOrders = hasPortalPermission(effectiveRole.permissions, 'seller:orders', effectiveRole.isOwnerOrAdmin);
  const canManageMessages = hasPortalPermission(effectiveRole.permissions, 'seller:messages', effectiveRole.isOwnerOrAdmin);
  const canManagePromos = hasPortalPermission(effectiveRole.permissions, 'seller:promotions', effectiveRole.isOwnerOrAdmin);
  const canManageReviews = hasPortalPermission(effectiveRole.permissions, 'seller:reviews', effectiveRole.isOwnerOrAdmin);
  const canRequestPayout = hasPortalPermission(effectiveRole.permissions, 'seller:payouts', effectiveRole.isOwnerOrAdmin);
  const canEditSettings = hasPortalPermission(effectiveRole.permissions, 'seller:settings', effectiveRole.isOwnerOrAdmin);
  const canEditDocs = hasPortalPermission(effectiveRole.permissions, 'seller:documents', effectiveRole.isOwnerOrAdmin);
  const canSubmitVerif = hasPortalPermission(effectiveRole.permissions, 'seller:verification', effectiveRole.isOwnerOrAdmin);
  const canManageTeam = hasPortalPermission(effectiveRole.permissions, 'seller:team', effectiveRole.isOwnerOrAdmin);

  const visibleNavItems = useMemo(
    () =>
      SELLER_NAV.filter((item) =>
        canAccessSellerTab(effectiveRole.permissions, item.id, effectiveRole.isOwnerOrAdmin)
      ),
    [effectiveRole]
  );

  useEffect(() => {
    if (visibleNavItems.length > 0 && !visibleNavItems.some((item) => item.id === tab)) {
      setTab(visibleNavItems[0].id);
    }
  }, [visibleNavItems, tab]);

  const sellerStore = useMemo(
    () =>
      activeSeller
        ? stores.find((s) => s.id === activeSeller.id || s.ownerId === (activeSeller.ownerId || activeSeller.id))
        : undefined,
    [stores, activeSeller]
  );

  const [myProducts, setMyProducts] = useState<Product[]>([]);
  const [suborders, setSuborders] = useState<Suborder[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryRecord[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [msgInput, setMsgInput] = useState('');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [sellerReviews, setSellerReviews] = useState<SellerReview[]>([]);
  const [sellerReviewReply, setSellerReviewReply] = useState<Record<string, string>>({});
  const [savingSellerReplyId, setSavingSellerReplyId] = useState<string | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  // Rich Product Add / Edit state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Official Documents state
  const [docRefEdit, setDocRefEdit] = useState('');
  const [docUrls, setDocUrls] = useState<string[]>([]);
  const [docPhotoUrls, setDocPhotoUrls] = useState<string[]>([]);
  const [uploadingDocAsset, setUploadingDocAsset] = useState(false);
  const [savingDocs, setSavingDocs] = useState(false);

  // Separate Verification Badge state
  const [verDocUrls, setVerDocUrls] = useState<string[]>([]);
  const [verPhotoUrls, setVerPhotoUrls] = useState<string[]>([]);
  const [uploadingVerAsset, setUploadingVerAsset] = useState(false);
  const [savingVer, setSavingVer] = useState(false);

  // Fulfilment method per suborder
  const [fulfilMethodBySub, setFulfilMethodBySub] = useState<Record<string, FulfilmentMethod>>({});
  const [trackingBySub, setTrackingBySub] = useState<Record<string, string>>({});
  const [providerBySub, setProviderBySub] = useState<Record<string, string>>({});
  const [assignModeBySub, setAssignModeBySub] = useState<Record<string, 'directory' | 'custom'>>({});
  const [assignCourierIdBySub, setAssignCourierIdBySub] = useState<Record<string, string>>({});
  const [assignDriverNameBySub, setAssignDriverNameBySub] = useState<Record<string, string>>({});
  const [assignDriverContactBySub, setAssignDriverContactBySub] = useState<Record<string, string>>({});
  const [assignVehicleBySub, setAssignVehicleBySub] = useState<Record<string, VehicleKind>>({});
  const [assignPlateBySub, setAssignPlateBySub] = useState<Record<string, string>>({});
  const [assigningDriverSubId, setAssigningDriverSubId] = useState<string | null>(null);

  // Coupon form
  const [cCode, setCCode] = useState('');
  const [cType, setCType] = useState<'percent' | 'fixed'>('percent');
  const [cVal, setCVal] = useState('');
  const [cMin, setCMin] = useState('');

  // Payout form
  const [payoutAmount, setPayoutAmount] = useState('');

  // Store & Seller Profile settings form
  const [ownerFullName, setOwnerFullName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerAvatarUrl, setOwnerAvatarUrl] = useState('');
  const [storeName, setStoreName] = useState('');
  const [storeLocation, setStoreLocation] = useState('');
  const [storeDesc, setStoreDesc] = useState('');
  const [storeWhatsapp, setStoreWhatsapp] = useState('');
  const [storeOpeningHours, setStoreOpeningHours] = useState('');
  const [payoutAcct, setPayoutAcct] = useState('');
  const [storeLogoUrl, setStoreLogoUrl] = useState('');
  const [storeBannerUrl, setStoreBannerUrl] = useState('');
  const [uploadingBrandAsset, setUploadingBrandAsset] = useState<'logo' | 'banner' | 'avatar' | null>(null);
  const [deliveryConfig, setDeliveryConfig] = useState<SellerDeliveryConfig>(() =>
    resolveSellerDeliveryConfig(null, null)
  );

  // Support ticket
  const [tSubj, setTSubj] = useState('');
  const [tMsg, setTMsg] = useState('');

  // Search & filter controls across subpages
  const [productSearch, setProductSearch] = useState('');
  const [productCatFilter, setProductCatFilter] = useState('all');
  const [productStatusFilter, setProductStatusFilter] = useState<'all' | 'active' | 'draft'>('all');
  const [catSearch, setCatSearch] = useState('');
  const [inventorySearch, setInventorySearch] = useState('');
  const [inventoryStockFilter, setInventoryStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderCountyFilter, setOrderCountyFilter] = useState('all');
  const [expandedTrackerSubId, setExpandedTrackerSubId] = useState<string | null>(null);
  const [msgSearch, setMsgSearch] = useState('');
  const [promoSearch, setPromoSearch] = useState('');
  const [promoFilter, setPromoFilter] = useState<'all' | 'flash' | 'regular'>('all');
  const [couponSearch, setCouponSearch] = useState('');
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewRatingFilter, setReviewRatingFilter] = useState('all');
  const [commSearch, setCommSearch] = useState('');
  const [commStatusFilter, setCommStatusFilter] = useState('all');
  const [payoutSearch, setPayoutSearch] = useState('');
  const [payoutStatusFilter, setPayoutStatusFilter] = useState('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketStatusFilter, setTicketStatusFilter] = useState('all');
  const [contactWarnings, setContactWarnings] = useState<string[]>([]);
  const [contactConfirmed, setContactConfirmed] = useState(false);

  // Central logistics engine fulfilment state
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [deliveryExceptions, setDeliveryExceptions] = useState<DeliveryException[]>([]);
  const [engineFilter, setEngineFilter] = useState<'all' | 'needs_dispatch' | 'in_transit' | 'delivered' | 'exceptions'>('all');
  const [parcelSpecsByShipment, setParcelSpecsByShipment] = useState<Record<string, { weightKg: string; dimensionsCm: string }>>({});
  const [dispatchCourierByShip, setDispatchCourierByShip] = useState<Record<string, string>>({});
  const [labelShipment, setLabelShipment] = useState<Shipment | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (!activeSeller) return;
    setOwnerFullName(activeSeller.fullName);
    setOwnerPhone(activeSeller.phone);
    setOwnerAvatarUrl(userProfile?.photoUrl || user?.photoURL || '');
    setStoreName(activeSeller.storeName);
    setStoreLocation(activeSeller.location);
    setStoreDesc(activeSeller.description);
    setStoreWhatsapp(activeSeller.whatsapp || activeSeller.phone || '');
    setStoreOpeningHours(activeSeller.openingHours || sellerStore?.openingHours || '');
    setPayoutAcct(activeSeller.payoutAccountMasked);
    setStoreLogoUrl(sellerStore?.logoUrl || '');
    setStoreBannerUrl(sellerStore?.bannerUrl || '');
    const resolvedDelCfg = resolveSellerDeliveryConfig(activeSeller, sellerStore);
    setDeliveryConfig(resolvedDelCfg);
    setDocRefEdit(activeSeller.idDocumentRef || '');
    setDocUrls(
      Array.from(new Set([activeSeller.documentUrl, ...(activeSeller.documentUrls || [])].filter((u): u is string => Boolean(u))))
    );
    setDocPhotoUrls(
      Array.from(new Set([activeSeller.photoUrl, ...(activeSeller.photoUrls || [])].filter((u): u is string => Boolean(u))))
    );
    setVerDocUrls(activeSeller.verificationDocUrls || []);
    setVerPhotoUrls(activeSeller.verificationPhotoUrls || []);
  }, [activeSeller, sellerStore, userProfile, user]);

  useEffect(() => {
    if (!user || !activeSeller) return;

    const targetSellerId = activeSeller.id;
    const isOwnerQuery = isActiveSellerOwner;

    const u1 = onSnapshot(
      isOwnerQuery
        ? query(collection(db, 'products'), where('sellerId', '==', targetSellerId))
        : query(collection(db, 'products'), where('staffUids', 'array-contains', user.uid)),
      (s) =>
        setMyProducts(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
            .filter((p) => p.sellerId === targetSellerId)
        ),
      (e) => {
        if (isOwnerQuery) handleFirestoreError(e, OperationType.LIST, 'products');
      }
    );

    const u2 = onSnapshot(
      isOwnerQuery
        ? query(collection(db, 'suborders'), where('sellerId', '==', targetSellerId), orderBy('createdAt', 'desc'))
        : query(collection(db, 'suborders'), where('staffUids', 'array-contains', user.uid)),
      (s) =>
        setSuborders(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Suborder, 'id'>) }))
            .filter((sub) => sub.sellerId === targetSellerId)
            .sort((a, b) => sortTimestampMs(b.createdAt) - sortTimestampMs(a.createdAt))
        ),
      (e) => {
        if (isOwnerQuery) handleFirestoreError(e, OperationType.LIST, 'suborders');
      }
    );

    const u3 = onSnapshot(
      isOwnerQuery
        ? query(collection(db, 'payouts'), where('sellerId', '==', targetSellerId), orderBy('createdAt', 'desc'))
        : query(collection(db, 'payouts'), where('staffUids', 'array-contains', user.uid)),
      (s) =>
        setPayouts(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Payout, 'id'>) }))
            .filter((p) => p.sellerId === targetSellerId)
            .sort((a, b) => sortTimestampMs(b.createdAt) - sortTimestampMs(a.createdAt))
        ),
      (e) => {
        if (isOwnerQuery) handleFirestoreError(e, OperationType.LIST, 'payouts');
      }
    );

    const u4 = onSnapshot(
      isOwnerQuery
        ? query(collection(db, 'coupons'), where('sellerId', '==', targetSellerId))
        : query(collection(db, 'coupons'), where('staffUids', 'array-contains', user.uid)),
      (s) =>
        setCoupons(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }))
            .filter((c) => c.sellerId === targetSellerId)
        ),
      () => {}
    );

    let u5 = () => {};
    if (isOwnerQuery) {
      u5 = onSnapshot(
        query(collection(db, 'conversations'), where('sellerId', '==', targetSellerId), orderBy('updatedAt', 'desc')),
        (s) => {
          const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, 'id'>) }));
          setConversations(list);
          if (list.length > 0 && !activeConvId) setActiveConvId(list[0].id);
        },
        (e) => handleFirestoreError(e, OperationType.LIST, 'conversations')
      );
    } else {
      setConversations([]);
      setActiveConvId('');
    }

    const u6 = onSnapshot(
      query(collection(db, 'supportTickets'), where('userId', '==', user.uid), orderBy('createdAt', 'desc')),
      (s) => setTickets(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }))),
      () => {}
    );

    const u7 = onSnapshot(
      isOwnerQuery
        ? query(collection(db, 'inventory'), where('sellerId', '==', targetSellerId), orderBy('createdAt', 'desc'))
        : query(collection(db, 'inventory'), where('staffUids', 'array-contains', user.uid)),
      (s) =>
        setInventoryLogs(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryRecord, 'id'>) }))
            .filter((log) => log.sellerId === targetSellerId)
            .sort((a, b) => sortTimestampMs(b.createdAt) - sortTimestampMs(a.createdAt))
        ),
      () => {}
    );

    const u8 = onSnapshot(
      isOwnerQuery
        ? query(collection(db, 'commissions'), where('sellerId', '==', targetSellerId), orderBy('createdAt', 'desc'))
        : query(collection(db, 'commissions'), where('staffUids', 'array-contains', user.uid)),
      (s) =>
        setCommissions(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<CommissionRecord, 'id'>) }))
            .filter((c) => c.sellerId === targetSellerId)
            .sort((a, b) => sortTimestampMs(b.createdAt) - sortTimestampMs(a.createdAt))
        ),
      () => {}
    );

    let u9 = () => {};
    if (isOwnerQuery) {
      u9 = onSnapshot(
        query(collection(db, 'refunds'), where('sellerId', '==', targetSellerId), orderBy('createdAt', 'desc')),
        (s) => setRefunds(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Refund, 'id'>) }))),
        () => {}
      );
    } else {
      setRefunds([]);
    }

    const u10 = onSnapshot(
      query(collection(db, 'sellerReviews'), where('sellerId', '==', targetSellerId), where('status', '==', 'published')),
      (s) => {
        const list = s.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SellerReview, 'id'>) }))
          .sort((a, b) => sortTimestampMs(b.createdAt) - sortTimestampMs(a.createdAt));
        setSellerReviews(list);
      },
      () => {}
    );

    const u11 = onSnapshot(
      isOwnerQuery
        ? query(collection(db, 'shipments'), where('sellerId', '==', targetSellerId))
        : query(collection(db, 'shipments'), where('staffUids', 'array-contains', user.uid)),
      (s) =>
        setShipments(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Shipment, 'id'>) }))
            .filter((sh) => sh.sellerId === targetSellerId)
        ),
      () => {}
    );

    const u12 = isOwnerQuery
      ? onSnapshot(
          query(collection(db, 'delivery_exceptions'), where('sellerId', '==', targetSellerId)),
          (s) =>
            setDeliveryExceptions(
              s.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryException, 'id'>) }))
                .filter((ex) => ex.sellerId === targetSellerId)
            ),
          () => {}
        )
      : () => {};

    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
      u6();
      u7();
      u8();
      u9();
      u10();
      u11();
      u12();
    };
  }, [user, activeSeller, isActiveSellerOwner]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'conversations', activeConvId, 'messages'), orderBy('createdAt', 'asc')),
      (s) => setMessages(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))),
      () => {}
    );
  }, [activeConvId]);

  useEffect(() => {
    if (myProducts.length === 0) return;
    const ids = new Set(myProducts.map((p) => p.id));
    return onSnapshot(
      query(collection(db, 'reviews'), where('status', '==', 'published')),
      (s) => {
        setReviews(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))
            .filter((r) => ids.has(r.productId))
        );
      },
      () => {}
    );
  }, [myProducts]);

  const stats = useMemo(() => {
    const commBySubId = new Map<string, CommissionRecord>();
    for (const c of commissions) commBySubId.set(c.suborderId, c);

    const disputedSubIds = new Set(
      refunds
        .filter((r) => r.status === 'requested' || r.status === 'approved')
        .map((r) => r.suborderId)
    );

    const settlementEntries = suborders.map((sub) => {
      const comm = commBySubId.get(sub.id);
      const grossProductSalesKES = Math.max(0, sub.subtotalKES - (sub.discountKES ?? 0));
      return {
        suborderId: sub.id,
        status: sub.status,
        grossProductSalesKES,
        refundedKES: comm?.refundedAmountKES ?? sub.refundedAmountKES ?? 0,
        commissionRate: comm?.ratePercent ?? sub.commissionRate,
        commissionKES: comm ? comm.commissionAmountKES : sub.commissionKES,
        sellerEarningKES: comm ? comm.sellerEarningKES : sub.sellerEarningKES,
        commissionStatus: comm?.status,
        hasOpenDispute: disputedSubIds.has(sub.id),
      };
    });

    const settledOrActivePayoutsKES = payouts
      .filter((p) => p.status !== 'rejected' && p.status !== 'failed')
      .map((p) => p.amountKES);

    const settlement = computeWeeklySettlementStatement({
      entries: settlementEntries,
      settledOrActivePayoutsKES,
      settlementDay: settings.settlementDay || 'Monday',
    });

    const grossSales = suborders.reduce((s, o) => {
      if (o.status === 'Cancelled' || o.status === 'Returned') return s;
      const refunded = commBySubId.get(o.id)?.refundedAmountKES ?? o.refundedAmountKES ?? 0;
      return s + Math.max(0, o.subtotalKES - (o.discountKES ?? 0) - refunded);
    }, 0);

    const totalCommission = suborders.reduce((s, o) => {
      if (o.status === 'Cancelled' || o.status === 'Returned') return s;
      const comm = commBySubId.get(o.id);
      if (comm?.status === 'refunded') return s;
      return s + (comm ? comm.commissionAmountKES : o.commissionKES);
    }, 0);

    const totalEarnings = suborders.reduce((s, o) => {
      if (o.status === 'Cancelled' || o.status === 'Returned') return s;
      const comm = commBySubId.get(o.id);
      if (comm?.status === 'refunded') return s;
      return s + (comm ? comm.sellerEarningKES : o.sellerEarningKES);
    }, 0);

    return {
      grossSales,
      totalCommission,
      totalEarnings,
      pendingPayoutBalance: settlement.withdrawableNetEarningsKES,
      settlement,
      totalOrders: suborders.length,
      pendingOrders: suborders.filter((o) => o.status === 'Pending').length,
      processingOrders: suborders.filter((o) => ['Confirmed', 'Processing', 'Ready for Pickup'].includes(o.status)).length,
      shippedOrders: suborders.filter((o) => ['Assigned to Courier', 'Picked Up', 'In Transit', 'Out for Delivery'].includes(o.status)).length,
      completedOrders: suborders.filter((o) => o.status === 'Delivered' || o.status === 'Picked by Buyer').length,
      cancelledOrders: suborders.filter((o) => o.status === 'Cancelled' || o.status === 'Returned').length,
    };
  }, [suborders, payouts, commissions, refunds, settings.settlementDay]);

  const effectiveCommissionRate = activeSeller?.commissionRate ?? settings.defaultCommissionRate;
  const nextMondayDate = getNextMondaySettlementDate();

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#1DB954]';

  const approvedDirectoryCouriers = useMemo(
    () => approvedCouriers.filter((c) => c.status === 'approved'),
    [approvedCouriers]
  );

  if (!user || !activeSeller || effectiveRole.roleId === 'none') {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-3 shadow-xs dark:shadow-none">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Seller Dashboard</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">Register your store, company, or official brand — or accept a store team invitation — to access the partner dashboard.</p>
          <Link to="/sell" className="inline-block px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px]">
            Register Partner Account
          </Link>
        </div>
      </div>
    );
  }

  const sellerContinuityState = getSellerContinuityState(activeSeller);
  const isApproved = canSellerStayLive(activeSeller);
  const ownedBrands: Brand[] = brands.filter((b) => b.ownerId === activeSeller.id);

  const handleSyncSellerStaffUids = async (uids: string[]) => {
    try {
      await updateDoc(doc(db, 'sellers', activeSeller.id), {
        staffUids: uids,
        updatedAt: serverTimestamp(),
      });
      if (sellerStore) {
        await updateDoc(doc(db, 'stores', activeSeller.id), {
          staffUids: uids,
          updatedAt: serverTimestamp(),
        });
      }
      setAssignedSellers((prev) =>
        prev.map((s) => (s.id === activeSeller.id ? { ...s, staffUids: uids } : s))
      );
    } catch {
      // ignore if user lacks write permission on entity doc
    }
  };

  const handleUploadOfficialFiles = async (files: FileList | null, target: 'doc' | 'photo') => {
    if (!files || files.length === 0 || !canEditDocs) return;
    setUploadingDocAsset(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const url = await uploadMarketplaceFile(`sellers/${user.uid}`, file);
        uploaded.push(url);
      }
      if (target === 'doc') {
        setDocUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 12));
      } else {
        setDocPhotoUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 12));
      }
      showToast(`Uploaded ${uploaded.length} official file(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingDocAsset(false);
    }
  };

  const handleSaveOfficialDocuments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditDocs) {
      showToast('Your role does not permit updating official documents.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Save Official Documents',
      message: `Save updated official documents (${docUrls.length} files, ${docPhotoUrls.length} photos)? Saving sets review status to Pending Admin Approval.`,
      confirmLabel: 'Save Documents',
    });
    if (!ok) return;
    setSavingDocs(true);
    try {
      await updateDoc(doc(db, 'sellers', activeSeller.id), {
        idDocumentRef: docRefEdit.trim() || activeSeller.idDocumentRef,
        documentUrl: docUrls[0] || '',
        photoUrl: docPhotoUrls[0] || '',
        documentUrls: docUrls,
        photoUrls: docPhotoUrls,
        documentReviewStatus: 'awaiting_review',
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
      await notifyAdmins({
        actorId: user.uid,
        actorName: activeSeller.storeName,
        entityType: 'document_update',
        entityId: activeSeller.id,
        title: `Official documents updated: ${activeSeller.storeName}`,
        body: `${activeSeller.storeName} (${activeSeller.accountType || 'seller'}) uploaded/updated official docs (${docUrls.length}) and photos (${docPhotoUrls.length}). Status: Pending Admin Approval.`,
        link: '/admin?tab=sellers',
      });
      showToast('Official documents saved — Pending Admin Approval');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${activeSeller.id}`);
    } finally {
      setSavingDocs(false);
    }
  };

  const handleUploadVerificationFiles = async (files: FileList | null, target: 'doc' | 'photo') => {
    if (!files || files.length === 0 || !canSubmitVerif) return;
    setUploadingVerAsset(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const url = await uploadMarketplaceFile(`sellers/${user.uid}`, file);
        uploaded.push(url);
      }
      if (target === 'doc') {
        setVerDocUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 12));
      } else {
        setVerPhotoUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 12));
      }
      showToast(`Uploaded ${uploaded.length} verification file(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingVerAsset(false);
    }
  };

  const handleSubmitForVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitVerif) {
      showToast('Your role does not permit submitting store verification.', 'error');
      return;
    }
    if (verDocUrls.length === 0 && verPhotoUrls.length === 0) {
      showToast('Upload at least one verification document or photo first', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Submit Store Verification',
      message: `Submit ${verDocUrls.length} document(s) and ${verPhotoUrls.length} photo(s) for Verified Badge review?`,
      confirmLabel: 'Submit Verification',
    });
    if (!ok) return;
    setSavingVer(true);
    try {
      await updateDoc(doc(db, 'sellers', activeSeller.id), {
        verificationDocUrls: verDocUrls,
        verificationPhotoUrls: verPhotoUrls,
        verificationStatus: 'awaiting_verification',
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
      await notifyAdmins({
        actorId: user.uid,
        actorName: activeSeller.storeName,
        entityType: 'verification',
        entityId: activeSeller.id,
        title: `Verification request: ${activeSeller.storeName}`,
        body: `${activeSeller.storeName} submitted ${verDocUrls.length} verification document(s) and ${verPhotoUrls.length} photo(s). Status: Pending Admin Approval.`,
        link: '/admin?tab=sellers',
      });
      showToast('Verification documents submitted — Pending Admin Approval');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${activeSeller.id}`);
    } finally {
      setSavingVer(false);
    }
  };

  const handleSaveRichProduct = async (data: RichProductSavePayload) => {
    if (!canManageProducts) {
      showToast('Your role does not permit managing products.', 'error');
      return;
    }
    if (!isApproved) {
      showToast('Your account is awaiting admin approval before you can publish products', 'error');
      return;
    }
    const ok = await confirmAction({
      title: editingProduct ? 'Update Product Listing' : 'Publish New Product',
      message: editingProduct
        ? `Save changes to "${data.name}" (${formatKES(data.priceKES)})?`
        : `Publish "${data.name}" at ${formatKES(data.priceKES)} to Bonlee?`,
      confirmLabel: editingProduct ? 'Save Changes' : 'Publish Product',
    });
    if (!ok) return;

    try {
      if (editingProduct) {
        const isLiveListing = editingProduct.status === 'active';
        const liveSnap = buildListingLiveSnapshot(editingProduct);
        const proposedMajor = {
          name: data.name,
          slug: data.slug,
          priceKES: data.priceKES,
          originalPriceKES: data.originalPriceKES ?? null,
          discountPercent: data.discountPercent ?? null,
          categoryId: data.categoryId,
          subcategory: data.subcategory || '',
          images: data.images,
          condition: data.condition,
        };
        const majorChanged = hasMajorListingEdit(liveSnap, proposedMajor);

        const existingProdLive =
          editingProduct.live_data && typeof editingProduct.live_data === 'object'
            ? { ...(editingProduct.live_data as Record<string, unknown>) }
            : {};
        if (data.variantConfig) {
          existingProdLive.variantConfig = data.variantConfig;
        } else {
          delete existingProdLive.variantConfig;
        }
        const mergedLiveSnap = {
          ...liveSnap,
          ...(data.variantConfig ? { variantConfig: data.variantConfig } : {}),
        };

        if (isLiveListing && majorChanged) {
          // Keep live listing active and untouched; queue major edit in pending_data
          await updateDoc(doc(db, 'products', editingProduct.id), {
            description: data.description,
            stock: data.stock,
            shippingInfo: data.shippingInfo,
            freeDelivery: data.freeDelivery,
            deliveryFeeKES: data.deliveryFeeKES,
            everApproved: true,
            live_data: mergedLiveSnap,
            pending_data: proposedMajor,
            hasPendingChanges: true,
            pendingSubmittedAt: serverTimestamp(),
            status: 'active',
            updatedAt: serverTimestamp(),
          });
          await notifyAdmins({
            actorId: user.uid,
            actorName: activeSeller.storeName,
            entityType: 'seller',
            entityId: editingProduct.id,
            title: `Listing edit pending review: ${data.name}`,
            body: `${activeSeller.storeName} edited a live listing. Old version remains live until approved.`,
            link: '/admin?tab=products',
          });
          showToast('Changes submitted. Your listing remains live while we review.');
        } else {
          // Minor instant-live edit (description typo fix, stock, shipping, variants, pause/resume)
          await updateDoc(doc(db, 'products', editingProduct.id), {
            name: isLiveListing ? (liveSnap.name as string) || data.name : data.name,
            slug: isLiveListing ? (liveSnap.slug as string) || data.slug : data.slug,
            sku: data.sku.toUpperCase(),
            categoryId: isLiveListing ? (liveSnap.categoryId as string) || data.categoryId : data.categoryId,
            subcategory: isLiveListing ? (liveSnap.subcategory as string) ?? data.subcategory : data.subcategory,
            brand: data.brand,
            description: data.description,
            specs: data.specs,
            categoryAttributes: data.categoryAttributes,
            priceKES: isLiveListing ? Number(liveSnap.priceKES || data.priceKES) : data.priceKES,
            originalPriceKES: isLiveListing ? (liveSnap.originalPriceKES ?? data.originalPriceKES) : data.originalPriceKES,
            discountPercent: isLiveListing ? (liveSnap.discountPercent ?? data.discountPercent) : data.discountPercent,
            stock: data.stock,
            images: isLiveListing ? ((liveSnap.images as string[])?.length ? liveSnap.images : data.images) : data.images,
            variations: data.variations,
            live_data: isLiveListing ? mergedLiveSnap : existingProdLive,
            weightKg: data.weightKg,
            weightValue: data.weightValue,
            weightUnit: data.weightUnit,
            dimensionsCm: data.dimensionsCm,
            shippingInfo: data.shippingInfo,
            handlingTags: data.handlingTags,
            expressDeliveryEnabled: data.expressDeliveryEnabled,
            expressDeliveryFeeKES: data.expressDeliveryFeeKES,
            condition: data.condition,
            freeDelivery: data.freeDelivery,
            deliveryFeeKES: data.deliveryFeeKES,
            deliveryLocations: data.deliveryLocations,
            isFlashDeal: data.isFlashDeal,
            status: data.status,
            updatedAt: serverTimestamp(),
          });
          showToast('Listing updated live');
        }
      } else {
        // New listings go to pending approval while existing live listings remain live
        await addDoc(collection(db, 'products'), {
          sellerId: activeSeller.id,
          storeId: activeSeller.id,
          sellerName: activeSeller.storeName,
          sellerVerified: activeSeller.verified,
          ...(activeSeller.staffUids && activeSeller.staffUids.length > 0
            ? { staffUids: activeSeller.staffUids }
            : {}),
          name: data.name,
          slug: data.slug,
          sku: data.sku.toUpperCase(),
          categoryId: data.categoryId,
          subcategory: data.subcategory,
          brand: data.brand,
          description: data.description,
          specs: data.specs,
          categoryAttributes: data.categoryAttributes,
          priceKES: data.priceKES,
          originalPriceKES: data.originalPriceKES,
          discountPercent: data.discountPercent,
          stock: data.stock,
          images: data.images,
          variations: data.variations,
          ...(data.variantConfig ? { live_data: { variantConfig: data.variantConfig } } : {}),
          weightKg: data.weightKg,
          weightValue: data.weightValue,
          weightUnit: data.weightUnit,
          dimensionsCm: data.dimensionsCm,
          shippingInfo: data.shippingInfo,
          handlingTags: data.handlingTags,
          expressDeliveryEnabled: data.expressDeliveryEnabled,
          expressDeliveryFeeKES: data.expressDeliveryFeeKES,
          condition: data.condition,
          freeDelivery: data.freeDelivery,
          deliveryFeeKES: data.deliveryFeeKES,
          deliveryLocations: data.deliveryLocations,
          ratingAvg: 5,
          reviewCount: 0,
          salesCount: 0,
          isFlashDeal: data.isFlashDeal,
          isFeatured: false,
          isDemo: false,
          everApproved: false,
          status: data.status === 'draft' ? 'draft' : 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(
          data.status === 'draft'
            ? 'Draft saved'
            : 'Listing submitted for approval. Your existing live listings stay active.'
        );
      }
      setEditingProduct(null);
      setTab('products');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  };

  const handleToggleProductStatus = async (prod: Product) => {
    if (!canManageProducts) {
      showToast('Your role does not permit changing product status.', 'error');
      return;
    }
    if (!isApproved) {
      showToast('Your account is awaiting approval before publishing products', 'error');
      return;
    }
    const next = prod.status === 'active' ? 'draft' : 'active';
    const ok = await confirmAction({
      title: next === 'active' ? 'Publish Product' : 'Deactivate Product',
      message: `Change status of "${prod.name}" from ${prod.status} to ${next}?`,
      confirmLabel: next === 'active' ? 'Publish' : 'Deactivate',
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'products', prod.id), { status: next, updatedAt: serverTimestamp() });
      showToast(`Product set to ${next}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${prod.id}`);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!canManageProducts) {
      showToast('Your role does not permit deleting products.', 'error');
      return;
    }
    const target = myProducts.find((p) => p.id === id);
    const ok = await confirmAction({
      title: 'Delete Product Listing',
      message: `Permanently delete "${target?.name || id}"? This action cannot be undone.`,
      confirmLabel: 'Delete Product',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteDoc(doc(db, 'products', id));
      showToast('Product deleted', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
    }
  };

  const handleUpdateStock = async (prod: Product, nextStock: number) => {
    if (!canManageInventory) {
      showToast('Your role does not permit adjusting stock levels.', 'error');
      return;
    }
    const clamped = Math.max(0, nextStock);
    const delta = clamped - prod.stock;
    const ok = await confirmAction({
      title: 'Update Stock Level',
      message: `Adjust inventory stock for "${prod.name}" from ${prod.stock} to ${clamped} units?`,
      confirmLabel: 'Update Stock',
    });
    if (!ok) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'products', prod.id), {
        stock: clamped,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(collection(db, 'inventory')), {
        productId: prod.id,
        productName: prod.name.slice(0, 180),
        sellerId: activeSeller.id,
        storeId: activeSeller.id,
        ...(activeSeller.staffUids && activeSeller.staffUids.length > 0
          ? { staffUids: activeSeller.staffUids }
          : {}),
        changeQty: delta,
        previousStock: prod.stock,
        newStock: clamped,
        reason: delta >= 0 ? 'restock' : 'adjustment',
        actorId: user.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      showToast('Stock & inventory ledger updated');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${prod.id}`);
    }
  };

  const handleAdvanceSuborder = async (sub: Suborder, nextStatus: SuborderStatus) => {
    if (!canManageOrders) {
      showToast('Your role does not permit updating order fulfilment.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: nextStatus === 'Cancelled' ? 'Cancel Order & Restore Stock' : 'Update Order Status',
      message:
        nextStatus === 'Cancelled'
          ? `Cancel order ${sub.orderNumber} and restore item stock? This cannot be undone.`
          : `Update order ${sub.orderNumber} status from ${sub.status} to ${nextStatus}?`,
      confirmLabel: nextStatus === 'Cancelled' ? 'Cancel Order' : `Set ${nextStatus}`,
      destructive: nextStatus === 'Cancelled',
    });
    if (!ok) return;
    try {
      if (nextStatus === 'Cancelled') {
        await cancelOrReturnSuborderTransaction({
          suborder: sub,
          targetStatus: 'Cancelled',
          actorId: user.uid,
          liveProductIds,
          restoreStock: true,
        });
        showToast(`Order ${sub.orderNumber} cancelled and stock restored`);
        return;
      }

      const method = fulfilMethodBySub[sub.id] || sub.fulfilmentMethod || 'adbay_courier';
      await updateSuborderAndDeliveryStatus({
        suborder: sub,
        nextStatus,
        actorRole: 'seller',
        actorUid: user.uid,
        actorName: activeSeller?.storeName || user.displayName || 'Seller',
        fulfilmentMethod: method,
        deliveryMethod: method === 'pickup_station' ? 'pickup' : 'standard',
        trackingCode: trackingBySub[sub.id] || sub.trackingCode,
      });
      showToast(`Order ${sub.orderNumber} updated to ${nextStatus}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `suborders/${sub.id}`);
    }
  };

  const handleAssignDeliveryUser = async (sub: Suborder) => {
    if (!canManageOrders || !isApproved) {
      showToast('Approved seller order permission is required to assign delivery riders.', 'error');
      return;
    }
    const mode = assignModeBySub[sub.id] || (approvedDirectoryCouriers.length > 0 ? 'directory' : 'custom');
    let courierId: string | undefined;
    let driverName = '';
    const driverContact = assignDriverContactBySub[sub.id] || '';
    let vehicleType: VehicleKind = assignVehicleBySub[sub.id] || sub.vehicleType || 'boda';
    let vehiclePlate = assignPlateBySub[sub.id] ?? sub.vehiclePlate ?? '';

    if (mode === 'directory') {
      const selectedId = assignCourierIdBySub[sub.id] || approvedDirectoryCouriers[0]?.userId;
      const rider = approvedDirectoryCouriers.find((c) => c.userId === selectedId || c.id === selectedId);
      if (!rider) {
        showToast('Select an approved delivery rider or switch to Custom Driver / Boda.', 'error');
        return;
      }
      courierId = rider.userId;
      driverName = rider.fullName;
      vehicleType = assignVehicleBySub[sub.id] || rider.vehicleType;
      vehiclePlate = assignPlateBySub[sub.id] ?? rider.vehiclePlate ?? '';
    } else {
      driverName = (assignDriverNameBySub[sub.id] || '').trim();
      if (driverName.length < 2) {
        showToast('Enter the delivery person full name.', 'error');
        return;
      }
    }

    const ok = await confirmAction({
      title: 'Assign Delivery Rider',
      message: `Assign ${driverName} (${getVehicleTypeLabel(vehicleType)}) to order ${sub.orderNumber}?`,
      confirmLabel: 'Assign Rider',
    });
    if (!ok) return;

    setAssigningDriverSubId(sub.id);
    try {
      const method = fulfilMethodBySub[sub.id] || sub.fulfilmentMethod || 'adbay_courier';
      await assignDeliveryPersonToSuborder({
        suborder: sub,
        actorRole: 'seller',
        fulfilmentMethod: method,
        courierId,
        courierName: courierId ? driverName : undefined,
        driverUid: courierId,
        driverName,
        driverContact,
        vehicleType,
        vehiclePlate,
        trackingCode: trackingBySub[sub.id] || sub.trackingCode,
      });
      showToast(`Assigned ${driverName} (${getVehicleTypeLabel(vehicleType)}) to ${sub.orderNumber}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `suborders/${sub.id}`);
    } finally {
      setAssigningDriverSubId(null);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePromos) {
      showToast('Your role does not permit managing coupons.', 'error');
      return;
    }
    if (!isApproved) {
      showToast('Approval required to create coupons', 'error');
      return;
    }
    const clean = cCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (clean.length < 3) return;
    const ok = await confirmAction({
      title: 'Create Store Coupon',
      message: `Activate coupon code "${clean}" (${cType === 'percent' ? `${cVal}%` : formatKES(Number(cVal))} off, min spend ${formatKES(Number(cMin))})?`,
      confirmLabel: 'Create Coupon',
    });
    if (!ok) return;
    try {
      await setDoc(doc(db, 'coupons', `${activeSeller.id.slice(0, 6)}_${clean}`), {
        code: clean,
        discountType: cType,
        discountValue: Number(cVal),
        minSpendKES: Number(cMin),
        sellerId: activeSeller.id,
        ...(activeSeller.staffUids && activeSeller.staffUids.length > 0
          ? { staffUids: activeSeller.staffUids }
          : {}),
        active: true,
        createdAt: serverTimestamp(),
      });
      setCCode('');
      showToast(`Coupon ${clean} created`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'coupons');
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canRequestPayout) {
      showToast('Your role does not permit requesting payouts.', 'error');
      return;
    }
    const amt = Number(payoutAmount);
    if (!isApproved || amt <= 0 || amt > stats.pendingPayoutBalance) {
      showToast('Enter an amount within your available completed earnings balance', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Submit Payout Request',
      message: `Request a seller payout of ${formatKES(amt)} via ${activeSeller.payoutMethod.toUpperCase()}?`,
      confirmLabel: 'Request Payout',
    });
    if (!ok) return;
    try {
      await addDoc(collection(db, 'payouts'), {
        sellerId: activeSeller.id,
        sellerName: activeSeller.storeName,
        ...(activeSeller.staffUids && activeSeller.staffUids.length > 0
          ? { staffUids: activeSeller.staffUids }
          : {}),
        amountKES: amt,
        method: activeSeller.payoutMethod,
        destinationMasked: activeSeller.payoutAccountMasked,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPayoutAmount('');
      showToast('Payout request submitted for admin settlement');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'payouts');
    }
  };

  const handleUploadStoreAsset = async (
    file: File | null,
    target: 'logo' | 'banner' | 'avatar'
  ) => {
    if (!file || !user) return;
    if (target !== 'avatar' && !canEditSettings) {
      showToast('Your role does not permit editing store branding.', 'error');
      return;
    }
    if (target === 'avatar' && !isActiveSellerOwner) {
      showToast('Only the store owner can update the owner avatar.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: `Upload ${target === 'logo' ? 'Store Logo' : target === 'banner' ? 'Store Banner' : 'Profile Avatar'}`,
      message:
        target === 'avatar'
          ? `Upload "${file.name}" as your owner profile picture?`
          : `Upload "${file.name}" as your store ${target}? Store branding updates require admin review.`,
      confirmLabel: 'Upload Asset',
    });
    if (!ok) return;
    setUploadingBrandAsset(target);
    try {
      const folder = target === 'avatar' ? `users/${user.uid}` : `stores/${user.uid}`;
      const uploadedUrl = await uploadMarketplaceFile(folder, file);
      if (target === 'logo') {
        setStoreLogoUrl(uploadedUrl);
        if (sellerStore) {
          await updateDoc(doc(db, 'stores', activeSeller.id), {
            logoUrl: uploadedUrl,
            status: 'pending',
            updatedAt: serverTimestamp(),
          });
        }
        await updateDoc(doc(db, 'sellers', activeSeller.id), {
          status: 'pending',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        await notifyAdmins({
          actorId: user.uid,
          actorName: activeSeller.storeName,
          entityType: 'seller',
          entityId: activeSeller.id,
          title: `Store logo updated: ${activeSeller.storeName}`,
          body: `${activeSeller.storeName} uploaded a new store logo. Store & seller status set to Pending Admin Approval.`,
          link: '/admin?tab=stores',
        });
        showToast('Store logo uploaded — Pending Admin Approval');
      } else if (target === 'banner') {
        setStoreBannerUrl(uploadedUrl);
        if (sellerStore) {
          await updateDoc(doc(db, 'stores', activeSeller.id), {
            bannerUrl: uploadedUrl,
            status: 'pending',
            updatedAt: serverTimestamp(),
          });
        }
        await updateDoc(doc(db, 'sellers', activeSeller.id), {
          status: 'pending',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        await notifyAdmins({
          actorId: user.uid,
          actorName: activeSeller.storeName,
          entityType: 'seller',
          entityId: activeSeller.id,
          title: `Store banner updated: ${activeSeller.storeName}`,
          body: `${activeSeller.storeName} uploaded a new store banner. Store & seller status set to Pending Admin Approval.`,
          link: '/admin?tab=stores',
        });
        showToast('Store banner uploaded — Pending Admin Approval');
      } else {
        setOwnerAvatarUrl(uploadedUrl);
        await updateDoc(doc(db, 'users', user.uid), {
          photoUrl: uploadedUrl,
          updatedAt: serverTimestamp(),
        });
        await syncAuthUserProfile({ photoURL: uploadedUrl });
        showToast('Profile picture updated');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingBrandAsset(null);
    }
  };

  const handleSaveStoreSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSettings) {
      showToast('Your role does not permit editing store settings.', 'error');
      return;
    }
    try {
      const trimmedPhone = ownerPhone.trim() || activeSeller.phone;
      if (isActiveSellerOwner && trimmedPhone) {
        const check = await checkSimilarOrRegisteredContacts({
          user,
          email: activeSeller.email,
          phone: trimmedPhone,
        });
        setContactWarnings(check.warnings);
        if (check.warnings.length > 0 && !contactConfirmed) {
          showToast('Please confirm the similar/registered phone notice before saving.', 'error');
          return;
        }
      }

      const sSlug = slugify(storeName) || activeSeller.slug;
      const trimmedOwner = ownerFullName.trim() || activeSeller.fullName;
      const trimmedWhatsapp = storeWhatsapp.trim() || trimmedPhone;
      const trimmedHours = storeOpeningHours.trim();
      const liveSnap = buildSellerLiveSnapshot(activeSeller, sellerStore);
      const proposed = {
        fullName: trimmedOwner,
        phone: trimmedPhone,
        whatsapp: trimmedWhatsapp,
        storeName: storeName.trim(),
        slug: sSlug,
        location: storeLocation.trim(),
        description: storeDesc.trim(),
        openingHours: trimmedHours,
        logoUrl: storeLogoUrl.trim(),
        bannerUrl: storeBannerUrl.trim(),
        payoutAccountMasked: payoutAcct.trim(),
      };
      const majorChanged = hasMajorSellerEdit(liveSnap, proposed);
      const sellerIsCurrentlyLive = canSellerStayLive(activeSeller);

      const ok = await confirmAction({
        title: sellerIsCurrentlyLive && majorChanged ? 'Submit Changes for Review' : 'Save Store Settings',
        message:
          sellerIsCurrentlyLive && majorChanged
            ? `Your shop "${activeSeller.storeName}" will STAY LIVE with the old approved version while admin reviews your changes.`
            : `Save changes to "${storeName.trim()}"?`,
        confirmLabel: sellerIsCurrentlyLive && majorChanged ? 'Submit Changes' : 'Save Settings',
      });
      if (!ok) return;

      const existingLiveData =
        ((activeSeller.live_data as Record<string, unknown> | undefined) && {
          ...(activeSeller.live_data as Record<string, unknown>),
        }) || {};
      const { pickupExactAddress: _privatePickupAddr, ...publicDeliveryConfig } = deliveryConfig;
      void _privatePickupAddr;
      const nextLiveData = {
        ...existingLiveData,
        deliveryConfig: JSON.parse(JSON.stringify(publicDeliveryConfig)),
      };

      const batch = writeBatch(db);
      if (sellerIsCurrentlyLive) {
        if (majorChanged) {
          // Version the edit in pending_data — DO NOT overwrite live fields or take shop offline!
          batch.update(doc(db, 'sellers', activeSeller.id), {
            description: storeDesc.trim(),
            openingHours: trimmedHours,
            everApproved: true,
            live_data: { ...liveSnap, deliveryConfig: nextLiveData.deliveryConfig },
            pending_data: proposed,
            hasPendingChanges: true,
            pendingSubmittedAt: serverTimestamp(),
            status: 'approved_with_pending_changes',
            updatedAt: serverTimestamp(),
          });
          if (sellerStore) {
            batch.update(doc(db, 'stores', activeSeller.id), {
              description: storeDesc.trim(),
              openingHours: trimmedHours,
              everApproved: true,
              live_data: { ...liveSnap, deliveryConfig: nextLiveData.deliveryConfig },
              pending_data: {
                storeName: proposed.storeName,
                slug: proposed.slug,
                location: proposed.location,
                description: proposed.description,
                logoUrl: proposed.logoUrl,
                bannerUrl: proposed.bannerUrl,
              },
              hasPendingChanges: true,
              status: 'approved_with_pending_changes',
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          // Minor instant-live edit (opening hours / delivery settings / description typo fix) — zero admin queue!
          batch.update(doc(db, 'sellers', activeSeller.id), {
            description: storeDesc.trim(),
            openingHours: trimmedHours,
            live_data: nextLiveData,
            updatedAt: serverTimestamp(),
          });
          if (sellerStore) {
            batch.update(doc(db, 'stores', activeSeller.id), {
              description: storeDesc.trim(),
              openingHours: trimmedHours,
              live_data: nextLiveData,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } else {
        // First-time pending/rejected seller edits their application
        batch.update(doc(db, 'sellers', activeSeller.id), {
          fullName: trimmedOwner,
          phone: trimmedPhone,
          whatsapp: trimmedWhatsapp,
          openingHours: trimmedHours,
          storeName: storeName.trim(),
          slug: sSlug,
          location: storeLocation.trim(),
          description: storeDesc.trim(),
          payoutAccountMasked: payoutAcct.trim(),
          live_data: nextLiveData,
          status: 'pending',
          updatedAt: serverTimestamp(),
        });
        if (sellerStore) {
          batch.update(doc(db, 'stores', activeSeller.id), {
            storeName: storeName.trim(),
            slug: sSlug,
            location: storeLocation.trim(),
            description: storeDesc.trim(),
            openingHours: trimmedHours,
            logoUrl: storeLogoUrl.trim(),
            bannerUrl: storeBannerUrl.trim(),
            live_data: nextLiveData,
            status: 'pending',
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (isActiveSellerOwner) {
        batch.update(doc(db, 'users', user.uid), {
          displayName: trimmedOwner,
          phone: trimmedPhone,
          photoUrl: ownerAvatarUrl.trim(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      if (isActiveSellerOwner) {
        await syncAuthUserProfile({
          displayName: trimmedOwner,
          photoURL: ownerAvatarUrl.trim() || undefined,
        });
        await registerContactHashes({ userId: user.uid, email: activeSeller.email, phone: trimmedPhone });
      }
      if (majorChanged || !sellerIsCurrentlyLive) {
        await notifyAdmins({
          actorId: user.uid,
          actorName: storeName.trim() || activeSeller.storeName,
          entityType: 'seller',
          entityId: activeSeller.id,
          title: sellerIsCurrentlyLive
            ? `Pending shop edits: ${activeSeller.storeName}`
            : `Store application updated: ${storeName.trim() || activeSeller.storeName}`,
          body: sellerIsCurrentlyLive
            ? `${activeSeller.storeName} submitted profile/shop changes. Shop remains live while awaiting review.`
            : `${storeName.trim()} updated their seller application.`,
          link: '/admin?tab=sellers',
        });
      }
      showToast(
        sellerIsCurrentlyLive && majorChanged
          ? 'Changes submitted. Your shop remains live while we review.'
          : sellerIsCurrentlyLive
          ? 'Store details updated live.'
          : 'Application saved — awaiting review.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${activeSeller.id}`);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageMessages || !activeConvId || !msgInput.trim()) return;
    const text = msgInput.trim();
    setMsgInput('');
    try {
      await addDoc(collection(db, 'conversations', activeConvId, 'messages'), {
        senderId: user.uid,
        senderName: activeSeller.storeName,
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

  return (
    <WpPortalShell
      portalTitle="Seller Dashboard"
      portalBadgeText="SL"
      navItems={visibleNavItems.map((n) => ({
        id: n.id,
        label: n.label,
        group: n.group,
        icon: n.icon,
        iconColor: n.iconColor,
        badge: n.id === 'orders' ? stats.pendingOrders : undefined,
      }))}
      activeTab={tab}
      onSelectTab={(id) => setTab(id as SellerTab)}
      userDisplayName={userProfile?.displayName || activeSeller.fullName || activeSeller.storeName}
      userEmail={user.email || ''}
      roleLabel={effectiveRole.roleLabel}
      dashboardKey="seller"
      dashboardEntityId={sellerStore?.id || activeSeller.id}
      userAvatarUrl={storeLogoUrl || sellerStore?.logoUrl}
      onAvatarUpdated={async (url) => {
        setStoreLogoUrl(url);
        if (sellerStore?.id) {
          try {
            await updateDoc(doc(db, 'stores', sellerStore.id), {
              logoUrl: url,
              updatedAt: serverTimestamp(),
            });
          } catch {
            showToast('Store logo saved for this browser.', 'info');
          }
        }
      }}
      onLogout={async () => {
        await logout();
        navigate('/');
      }}
      headerExtra={
        <div className="flex items-center gap-2">
          {manageableSellers.length > 1 && (
            <select
              aria-label="Select store workspace"
              value={activeSeller.id}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedSellerId(id);
                setSearchParams((prev) => {
                  const next = new URLSearchParams(prev);
                  next.set('sellerId', id);
                  return next;
                });
              }}
              className="h-9 px-2.5 border border-[#171717]/70 dark:border-white/25 rounded-[8px] bg-[#F3F5F2] dark:bg-[#222222] text-[#171717] dark:text-white text-[12px] font-medium"
            >
              {manageableSellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.storeName}
                </option>
              ))}
            </select>
          )}
          {canManageProducts && (
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setTab('add_product');
              }}
              className="h-9 px-3 bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] text-[12px] font-bold rounded-[8px] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isApproved ? 'Add Product' : 'Add Product (Draft)'}</span>
            </button>
          )}
        </div>
      }
      sidebarTopSlot={
        <div className="flex items-center gap-2.5">
          {storeLogoUrl ? (
            <img
              src={storeLogoUrl}
              alt={activeSeller.storeName}
              className="w-8 h-8 rounded-[4px] object-cover border border-[#C3C4C7] dark:border-white/15 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-[4px] bg-[#1DB954]/20 text-[#0F7B36] dark:text-[#6EE798] flex items-center justify-center shrink-0">
              <StoreIcon className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="text-xs font-bold truncate text-[#1D2327] dark:text-white">
                {activeSeller.storeName}
              </span>
              {isApproved && activeSeller.verified && (
                <BadgeCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
              )}
            </div>
            <div className="text-[10.5px] text-[#646970] dark:text-white/60 truncate">
              {formatApprovalStatusLabel(activeSeller.status)} · {effectiveRole.roleLabel}
            </div>
          </div>
        </div>
      }
    >
      <SeoHead title="Partner Dashboard | Bonlee" description="Manage your products, official documents, verification, orders, and payouts on Bonlee." />

      <div className="max-w-6xl mx-auto space-y-[10px]">
        <WpPageHeader
          title={activeSeller.storeName}
          description={`Status: ${formatApprovalStatusLabel(activeSeller.status)} · Role: ${effectiveRole.roleLabel}`}
          secondaryActions={
            <div className="flex flex-wrap items-center gap-2">
              <AccountBadges
                roleKind="seller"
                accountType={activeSeller.accountType}
                status={activeSeller.status}
                verified={isApproved && Boolean(activeSeller.verified)}
                isOfficial={isApproved && Boolean(activeSeller.isOfficial)}
                documentReviewStatus={activeSeller.documentReviewStatus}
                verificationStatus={activeSeller.verificationStatus}
              />
              {sellerStore?.slug && (
                <Link
                  to={`/store/${sellerStore.slug}`}
                  className="px-3 h-8 border border-[#C3C4C7] dark:border-white/15 bg-white hover:bg-[#F6F7F7] dark:bg-[#26292C] dark:hover:bg-white/10 text-[#1D2327] dark:text-white text-[12px] font-semibold rounded-[4px] inline-flex items-center whitespace-nowrap"
                >
                  View My Store
                </Link>
              )}
              <Link
                to="/shop"
                className="px-3 h-8 border border-[#C3C4C7] dark:border-white/15 bg-[#F6F7F7] hover:bg-[#EAEBEC] dark:bg-[#26292C] dark:hover:bg-white/10 text-[#1D2327] dark:text-white text-[12px] font-semibold rounded-[4px] inline-flex items-center whitespace-nowrap"
              >
                Go to Bonlee Shop
              </Link>
              {canEditSettings && (
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="px-3 h-8 border border-[#C3C4C7] dark:border-white/15 bg-[#F6F7F7] hover:bg-[#EAEBEC] dark:bg-[#26292C] dark:hover:bg-white/10 text-[#1D2327] dark:text-white text-[12px] font-semibold rounded-[4px] whitespace-nowrap cursor-pointer"
                >
                  Edit Store
                </button>
              )}
            </div>
          }
        />

        {sellerContinuityState === 'approved_with_pending_changes' && (
          <div className="p-3.5 bg-emerald-50 dark:bg-[#1DB954]/10 border border-emerald-300 dark:border-[#1DB954]/30 rounded-[8px] text-[12.5px] text-emerald-950 dark:text-[#BBF7D0] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#00C853] shrink-0" />
                <span>Changes pending approval — you can still sell</span>
              </p>
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 text-[11px] font-bold">
                Pending Approval
              </span>
            </div>
            <p className="text-[12px] text-emerald-900/90 dark:text-[#D1FAE5]">
              Your shop and existing approved listings stay live with your previous approved details while our team reviews your submitted edits.
            </p>
          </div>
        )}

        {sellerContinuityState === 'suspended' && (
          <div className="p-3.5 bg-red-50 dark:bg-red-500/10 border border-red-300 dark:border-red-500/30 rounded-[8px] text-[12.5px] text-red-900 dark:text-red-200">
            <p className="font-bold">Account suspended by admin</p>
            <p className="text-[12px] mt-0.5">Your listings are hidden until an administrator reinstates your shop.</p>
          </div>
        )}

        {!isApproved && sellerContinuityState !== 'suspended' && (
          <div className="p-3.5 bg-amber-50 dark:bg-[#F59E0B]/10 border border-amber-300 dark:border-[#F59E0B]/30 rounded-[8px] text-[12.5px] text-amber-900 dark:text-[#FDE68A] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p>
                  {sellerContinuityState === 'rejected_first_application' ? (
                    <>
                      <strong>Application not approved.</strong>{' '}
                      {activeSeller.pendingRejectionReason || activeSeller.documentReviewNote || 'Please update your details and re-apply.'}
                    </>
                  ) : (
                    <>
                      <strong>Application under review.</strong> Your listings are not live yet — you can prepare drafts now and start selling once approved.
                    </>
                  )}
                </p>
                {(siteContent.contactPhone || siteContent.whatsappNumber) && (
                  <p className="text-[11.5px] text-amber-800/90 dark:text-[#FDE68A]/85">
                    Approval usually takes 1–2 working days after documents are submitted. Need help?{' '}
                    <strong>{siteContent.contactPhone || siteContent.whatsappNumber}</strong>
                  </p>
                )}
              </div>
              {canEditDocs && (
                <button
                  type="button"
                  onClick={() => setTab('documents')}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-[6px] text-[12px] font-bold cursor-pointer shrink-0"
                >
                  Manage Official Documents
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-[10px] pt-1">
              {[
                { label: 'Business Registration', done: Boolean(activeSeller.documentUrl || (activeSeller.documentUrls && activeSeller.documentUrls.length > 0)) },
                { label: 'ID / Passport', done: Boolean(activeSeller.idDocumentRef) },
                { label: 'Verification Docs', done: Boolean(activeSeller.verificationDocUrls && activeSeller.verificationDocUrls.length > 0) },
                { label: 'Bank / M-Pesa Details', done: Boolean(activeSeller.payoutAccountMasked) },
              ].map((item) => (
                <div
                  key={item.label}
                  className="px-2.5 py-1.5 rounded-[6px] bg-white/80 dark:bg-black/25 border border-amber-200 dark:border-amber-500/20 flex items-center justify-between gap-2 text-[11.5px]"
                >
                  <span className="font-medium truncate">{item.label}</span>
                  <span className={`font-bold shrink-0 ${item.done ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-amber-700 dark:text-amber-300'}`}>
                    {item.done ? 'Uploaded' : 'Needed'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-[10px]">
          {tab === 'overview' && (
            <div className="space-y-[10px]">
              <BonleeSellerHomePanel
                suborders={suborders}
                products={myProducts}
                payouts={payouts}
                refunds={refunds}
                sellerRating={activeSeller?.ratingAvg}
                sellerId={activeSeller?.id}
                kycIncomplete={Boolean(activeSeller && !activeSeller.verified)}
                onAddProduct={() => {
                  setEditingProduct(null);
                  setTab('add_product');
                }}
                onViewOrders={() => setTab('orders')}
                onViewPayouts={() => setTab('payouts')}
                onOpenVerification={() => setTab('verification')}
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-[10px] hidden">
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 shadow-xs dark:shadow-none">
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">Total Sales</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">{formatKES(stats.grossSales)}</p>
                </div>
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 shadow-xs dark:shadow-none">
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">Net Earnings</p>
                  <p className="text-lg font-bold tabular-nums text-[#15803D] dark:text-[#1DB954]">{formatKES(stats.totalEarnings)}</p>
                </div>
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 shadow-xs dark:shadow-none">
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">Available Payout</p>
                  <p className="text-lg font-bold tabular-nums text-amber-600 dark:text-[#F59E0B]">{formatKES(stats.pendingPayoutBalance)}</p>
                </div>
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 shadow-xs dark:shadow-none">
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">Total Orders</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">{stats.totalOrders}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-[10px] text-[12.5px]">
                {[
                  { label: 'Pending', val: stats.pendingOrders },
                  { label: 'Processing', val: stats.processingOrders },
                  { label: 'Shipped', val: stats.shippedOrders },
                  { label: 'Completed', val: stats.completedOrders },
                  { label: 'Cancelled', val: stats.cancelledOrders },
                ].map((k) => (
                  <div key={k.label} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 shadow-xs dark:shadow-none">
                    <p className="text-slate-600 dark:text-[#B3B3B3]">{k.label}</p>
                    <p className="text-base font-bold text-slate-900 dark:text-white tabular-nums">{k.val}</p>
                  </div>
                ))}
              </div>

              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-2 shadow-xs dark:shadow-none">
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Best-Selling Products</h2>
                {myProducts.length === 0 ? (
                  <div className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] space-y-2">
                    <p>
                      {isApproved
                        ? 'No products published yet. Add your first listing to start receiving orders.'
                        : 'No products added yet. You can prepare draft products while your store application is reviewed.'}
                    </p>
                    {canManageProducts && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProduct(null);
                          setTab('add_product');
                        }}
                        className="px-3.5 py-1.5 rounded-full border-[1.5px] border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] text-[12px] font-bold cursor-pointer"
                      >
                        {isApproved ? '+ Add First Product' : '+ Add Draft Product'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
                    {[...myProducts]
                      .sort((a, b) => (b.salesCount ?? 0) - (a.salesCount ?? 0))
                      .slice(0, 5)
                      .map((p) => (
                        <div key={p.id} className="py-2 flex justify-between">
                          <span className="font-medium text-slate-900 dark:text-white truncate pr-4">{p.name}</span>
                          <span className="tabular-nums text-slate-600 dark:text-[#B3B3B3] shrink-0">
                            {formatKES(p.priceKES)}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'products' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">My Products ({myProducts.length})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Product #, SKU, name, brand..."
                      className={`${inputClass} pl-8 w-52`}
                    />
                  </div>
                  <select value={productCatFilter} onChange={(e) => setProductCatFilter(e.target.value)} className={inputClass}>
                    <option value="all">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <select
                    value={productStatusFilter}
                    onChange={(e) => setProductStatusFilter(e.target.value as 'all' | 'active' | 'draft')}
                    className={inputClass}
                  >
                    <option value="all">All Status</option>
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
              </div>
              {myProducts.length === 0 ? (
                <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">Add your first retail product to start selling.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {myProducts
                    .filter((p) => {
                      if (productCatFilter !== 'all' && p.categoryId !== productCatFilter) return false;
                      if (productStatusFilter !== 'all' && p.status !== productStatusFilter) return false;
                      return matchesProductSearch(p, productSearch);
                    })
                    .map((p) => (
                    <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                      <div className="flex items-center gap-3 min-w-0">
                        <img src={p.images[0]} alt="" className="w-12 h-12 object-contain border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424]" />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">{p.name}</p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {p.status === 'active' && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[#15803D] dark:bg-[#1DB954]/20 dark:text-[#4ADE80] text-[10px] font-bold uppercase">
                                Live
                              </span>
                            )}
                            {p.hasPendingChanges && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 text-[10px] font-bold uppercase">
                                Pending Approval
                              </span>
                            )}
                            {p.status === 'pending' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 text-[10px] font-bold uppercase">
                                Awaiting Review
                              </span>
                            )}
                          </div>
                          {p.hasPendingChanges && p.pending_data && (
                            <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                              Pending edit:{' '}
                              <strong>{String(p.pending_data.name || p.name)}</strong>
                              {p.pending_data.priceKES != null
                                ? ` · ${formatKES(Number(p.pending_data.priceKES))}`
                                : ''}{' '}
                              (old version stays live)
                            </p>
                          )}
                          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3] tabular-nums">
                            Product #: <span className="font-mono text-slate-800 dark:text-white">{p.id}</span> · SKU: <span className="font-mono">{p.sku}</span> · {formatKES(p.priceKES)} · Stock: {p.stock} · Status: {p.status}
                            {p.expressDeliveryEnabled ? ` · Express: ${formatKES(p.expressDeliveryFeeKES || 0)}` : ''}
                          </p>
                          {p.handlingTags && p.handlingTags.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-0.5">
                              {p.handlingTags.map((tag) => (
                                <span key={tag} className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold uppercase">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {canManageProducts && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProduct(p);
                                setTab('add_product');
                              }}
                              className="px-2.5 py-1 border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#2A2A2A] rounded-[6px] text-[12px]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleProductStatus(p)}
                              className="px-2.5 py-1 border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#2A2A2A] rounded-[6px] text-[12px]"
                            >
                              {p.status === 'active' ? 'Deactivate' : 'Publish'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p.id)}
                              className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-[6px]"
                              aria-label="Delete product"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'add_product' && canManageProducts && (
            <RichProductForm
              sellerId={activeSeller.id}
              categories={categories}
              brands={brands}
              editingProduct={editingProduct}
              variantTemplates={(() => {
                const liveTpls = (activeSeller.live_data as Record<string, unknown> | undefined)
                  ?.variantTemplates;
                return Array.isArray(liveTpls) && liveTpls.length > 0
                  ? (liveTpls as SellerVariantTemplate[])
                  : loadLocalVariantTemplates(activeSeller.id);
              })()}
              onSaveVariantTemplates={async (nextTemplates) => {
                saveLocalVariantTemplates(activeSeller.id, nextTemplates);
                try {
                  const prevLive =
                    activeSeller.live_data && typeof activeSeller.live_data === 'object'
                      ? { ...(activeSeller.live_data as Record<string, unknown>) }
                      : {};
                  await updateDoc(doc(db, 'sellers', activeSeller.id), {
                    live_data: {
                      ...prevLive,
                      variantTemplates: JSON.parse(JSON.stringify(nextTemplates)),
                    },
                    updatedAt: serverTimestamp(),
                  });
                } catch {
                  // Saved locally if remote seller doc update isn't permitted
                }
              }}
              onSave={handleSaveRichProduct}
              onCancel={() => {
                setEditingProduct(null);
                setTab('products');
              }}
              onNotify={showToast}
            />
          )}

          {tab === 'categories' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Marketplace Categories &amp; Commission Rates</h2>
                  <span className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                    Default store commission: <strong className="text-[#15803D] dark:text-[#1DB954]">{effectiveCommissionRate}% ({(effectiveCommissionRate / 100).toFixed(2)})</strong> · Delivery excluded
                  </span>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={catSearch}
                    onChange={(e) => setCatSearch(e.target.value)}
                    placeholder="Filter categories..."
                    className={`${inputClass} pl-8 w-44`}
                  />
                </div>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
                {categories
                  .filter((c) => {
                    const q = catSearch.trim().toLowerCase();
                    return !q || c.name.toLowerCase().includes(q) || c.subcategories.some((s) => s.toLowerCase().includes(q));
                  })
                  .map((c) => (
                  <div key={c.id} className="py-2.5 flex justify-between items-center">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                      <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">{c.subcategories.join(', ')}</p>
                    </div>
                    <span className="font-mono font-semibold text-[#15803D] dark:text-[#1DB954]">
                      {activeSeller.commissionRate ?? c.commissionRate}% fee
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'inventory' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Inventory Stock Management</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={inventorySearch}
                        onChange={(e) => setInventorySearch(e.target.value)}
                        placeholder="Product #, SKU, name..."
                        className={`${inputClass} pl-8 w-48`}
                      />
                    </div>
                    <select
                      value={inventoryStockFilter}
                      onChange={(e) => setInventoryStockFilter(e.target.value as 'all' | 'low' | 'out')}
                      className={inputClass}
                    >
                      <option value="all">All Stock Levels</option>
                      <option value="low">Low Stock (1–5)</option>
                      <option value="out">Out of Stock (0)</option>
                    </select>
                  </div>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
                  {myProducts
                    .filter((p) => {
                      if (inventoryStockFilter === 'low' && (p.stock === 0 || p.stock > 5)) return false;
                      if (inventoryStockFilter === 'out' && p.stock !== 0) return false;
                      return matchesProductSearch(p, inventorySearch);
                    })
                    .map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">{p.name}</p>
                        <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                          Product #: <span className="font-mono">{p.id}</span> · SKU: <span className="font-mono">{p.sku}</span> · {formatProductWeight(p.weightValue, p.weightUnit, p.weightKg) || 'Std'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!canManageInventory}
                          onClick={() => handleUpdateStock(p, p.stock - 1)}
                          className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] disabled:opacity-40"
                        >
                          -
                        </button>
                        <span className="font-mono font-bold text-slate-900 dark:text-white w-10 text-center tabular-nums">{p.stock}</span>
                        <button
                          type="button"
                          disabled={!canManageInventory}
                          onClick={() => handleUpdateStock(p, p.stock + 1)}
                          className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-2 text-[13px] shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">Recent Stock Movement Ledger ({inventoryLogs.length})</h3>
                  <input
                    type="search"
                    value={ledgerSearch}
                    onChange={(e) => setLedgerSearch(e.target.value)}
                    placeholder="Filter ledger..."
                    className={`${inputClass} w-44`}
                  />
                </div>
                {inventoryLogs.length === 0 ? (
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Stock sales, restocks, and cancellation restores appear here.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10">
                    {inventoryLogs
                      .filter((log) => {
                        return matchesOrderSearch(
                          {
                            id: log.id,
                            orderId: log.referenceId,
                            items: [{ productId: log.productId, name: log.productName }],
                            extraFields: [log.reason],
                          },
                          ledgerSearch
                        );
                      })
                      .slice(0, 15)
                      .map((log) => (
                      <div key={log.id} className="py-2 flex flex-wrap justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">{log.productName || log.productId}</span>
                          <span className="text-slate-300 dark:text-white/25 mx-2">·</span>
                          <span className="uppercase text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3]">{log.reason.replace('_', ' ')}</span>
                        </div>
                        <span className={`font-mono font-bold tabular-nums ${log.changeQty >= 0 ? 'text-[#15803D] dark:text-[#1DB954]' : 'text-amber-600 dark:text-[#F59E0B]'}`}>
                          {log.changeQty >= 0 ? `+${log.changeQty}` : log.changeQty} ({log.previousStock} → {log.newStock})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {(tab === 'orders' || tab === 'fulfilment') && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
                  {tab === 'fulfilment' ? 'Order Fulfilment & Pickup Code Verification' : 'Seller Orders'}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Order #, Product #, SKU, tracking..."
                      className={`${inputClass} pl-8 w-56`}
                    />
                  </div>
                  <select value={orderStatusFilter} onChange={(e) => setOrderStatusFilter(e.target.value)} className={inputClass}>
                    <option value="all">All Status</option>
                    <option value="Pending">Pending</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="Processing">Processing</option>
                    <option value="Ready for Pickup">Ready for Pickup</option>
                    <option value="Assigned to Courier">Assigned to Courier</option>
                    <option value="Picked Up">Picked Up</option>
                    <option value="In Transit">In Transit</option>
                    <option value="Out for Delivery">Out for Delivery</option>
                    <option value="Arrived at Pickup Station">Arrived at Pickup Station</option>
                    <option value="Delivered">Delivered</option>
                    <option value="Picked by Buyer">Picked by Buyer</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                  <select value={orderCountyFilter} onChange={(e) => setOrderCountyFilter(e.target.value)} className={inputClass}>
                    <option value="all">All Counties</option>
                    {DELIVERY_COUNTIES.filter((c) => c !== 'Nationwide').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
              {suborders.length === 0 ? (
                <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">No orders for your store yet.</p>
              ) : (
                <div className="space-y-3">
                  {suborders
                    .filter((sub) => {
                      if (orderStatusFilter !== 'all' && sub.status !== orderStatusFilter) return false;
                      if (orderCountyFilter !== 'all' && sub.deliveryCounty !== orderCountyFilter) return false;
                      return matchesOrderSearch(
                        {
                          id: sub.id,
                          orderId: sub.orderId,
                          orderNumber: sub.orderNumber,
                          trackingCode: sub.trackingCode,
                          deliveryCounty: sub.deliveryCounty,
                          pickupPointName: sub.pickupPointName,
                          logisticsCompanyName: sub.logisticsCompanyName,
                          items: sub.items,
                        },
                        orderSearch
                      );
                    })
                    .map((sub) => {
                    const activeMethod = fulfilMethodBySub[sub.id] || sub.fulfilmentMethod || 'adbay_courier';
                    const isClosed = ['Delivered', 'Picked by Buyer', 'Cancelled', 'Returned'].includes(sub.status);
                    const allowedButtons: SuborderStatus[] =
                      activeMethod === 'adbay_courier'
                        ? ['Confirmed', 'Processing', 'Ready for Pickup', 'Cancelled']
                        : ['Confirmed', 'Processing', 'Ready for Pickup', 'In Transit', 'Delivered', 'Cancelled'];
                    const nextStepMap: Partial<Record<SuborderStatus, { next: SuborderStatus; label: string }>> = {
                      Pending: { next: 'Confirmed', label: 'Confirm Order' },
                      Confirmed: { next: 'Processing', label: 'Start Packing' },
                      Processing: { next: 'Ready for Pickup', label: 'Ready for Dispatch' },
                      ...(activeMethod !== 'adbay_courier'
                        ? {
                            'Ready for Pickup': { next: 'In Transit', label: 'Mark In Transit' },
                            'In Transit': { next: 'Delivered', label: 'Mark Delivered' },
                            'Out for Delivery': { next: 'Delivered', label: 'Mark Delivered' },
                          }
                        : {}),
                    };
                    const nextAction = nextStepMap[sub.status];
                    const trackerOpen = expandedTrackerSubId === sub.id;
                    const modeSummary = getOrderModeSummary({
                      deliveryMethod: sub.deliveryMethod,
                      fulfilmentMethod: activeMethod,
                      pickupPointName: sub.pickupPointName,
                      pickupPointId: sub.pickupPointId,
                      logisticsCompanyName: sub.logisticsCompanyName,
                    });
                    return (
                      <div key={sub.id} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 text-[13px] space-y-2.5">
                        <div className="flex flex-wrap justify-between items-start gap-2">
                          <div className="space-y-1 text-slate-900 dark:text-white">
                            <div>
                              <span className="font-mono font-bold">{sub.orderNumber}</span>
                              <span className="text-slate-300 dark:text-white/25 mx-2">·</span>
                              <span>{sub.deliveryCounty}</span>
                              {sub.pickupPointName && (
                                <span className="text-slate-500 dark:text-[#B3B3B3]"> · Station: {sub.pickupPointName}</span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 font-semibold text-slate-800 dark:text-white">
                                Shipping: {modeSummary.shippingModeLabel}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-[#1DB954]/10 border border-emerald-200 dark:border-[#1DB954]/30 font-semibold text-[#15803D] dark:text-[#1DB954]">
                                Collection: {modeSummary.pickupCollectionLabel}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#B3B3B3]">
                                {modeSummary.carrierLabel}
                              </span>
                            </div>
                          </div>
                          <span className="font-semibold text-amber-600 dark:text-[#F59E0B]">{sub.status}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                          {sub.items.map((it, idx) => (
                            <span
                              key={`${it.productId}-${idx}`}
                              className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#D4D4D4]"
                            >
                              {it.quantity}× {it.name} · Product #: <span className="font-mono">{it.productId}</span>
                              {it.sku ? <> · SKU: <span className="font-mono">{it.sku}</span></> : ''}
                            </span>
                          ))}
                        </div>
                        <BonleeSellerOrderBreakdownBar suborder={sub} />
                        {!isClosed && canManageOrders && (
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                            <select
                              aria-label="Shipping method"
                              value={activeMethod}
                              onChange={(e) => setFulfilMethodBySub((p) => ({ ...p, [sub.id]: e.target.value as FulfilmentMethod }))}
                              className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white"
                            >
                              <option value="adbay_courier">Bonlee Managed Courier</option>
                              <option value="pickup_station">Pick-Up Station</option>
                              <option value="logistics_partner">Logistics Company</option>
                              <option value="third_party">Third-Party Courier</option>
                            </select>
                            {activeMethod === 'third_party' && (
                              <input
                                type="text"
                                placeholder="Courier provider (e.g. G4S, Fargo)"
                                value={providerBySub[sub.id] || ''}
                                onChange={(e) => setProviderBySub((p) => ({ ...p, [sub.id]: e.target.value }))}
                                className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373]"
                              />
                            )}
                            <input
                              type="text"
                              placeholder="Tracking Ref"
                              value={trackingBySub[sub.id] ?? (sub.trackingCode || '')}
                              onChange={(e) => setTrackingBySub((p) => ({ ...p, [sub.id]: e.target.value }))}
                              className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] font-mono bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373]"
                            />
                            <button
                              type="button"
                              onClick={() => handleAdvanceSuborder(sub, sub.status === 'Pending' ? 'Confirmed' : sub.status)}
                              className="h-8 px-2.5 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#181818] hover:bg-slate-100 dark:hover:bg-[#2A2A2A] text-[11.5px] font-semibold text-slate-900 dark:text-white"
                            >
                              Save Delivery Method
                            </button>
                          </div>
                        )}
                        {(sub.driverName || sub.vehicleType || sub.driverConfirmedReceipt || sub.stationArrivalConfirmed || sub.stationManagerConfirmedPickup || sub.buyerConfirmedPickup) && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            {sub.driverName && (
                              <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 font-semibold text-slate-800 dark:text-white">
                                Delivery User: {sub.driverName}
                              </span>
                            )}
                            {(sub.vehicleType || sub.vehiclePlate) && (
                              <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 font-semibold text-slate-700 dark:text-[#E5E5E5]">
                                {getVehicleTypeLabel(sub.vehicleType)}
                                {sub.vehiclePlate ? ` · ${sub.vehiclePlate}` : ''}
                              </span>
                            )}
                            {sub.driverConfirmedReceipt && (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-[#1DB954]/15 border border-emerald-200 dark:border-[#1DB954]/30 font-semibold text-[#15803D] dark:text-[#1DB954]">
                                Rider Receipt ✓
                              </span>
                            )}
                            {sub.stationArrivalConfirmed && (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-[#1DB954]/15 border border-emerald-200 dark:border-[#1DB954]/30 font-semibold text-[#15803D] dark:text-[#1DB954]">
                                At Pickup Station ✓
                              </span>
                            )}
                            {(sub.stationManagerConfirmedPickup || sub.buyerConfirmedPickup) && (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-[#1DB954]/15 border border-emerald-200 dark:border-[#1DB954]/30 font-semibold text-[#15803D] dark:text-[#1DB954]">
                                Pickup Mgr {sub.stationManagerConfirmedPickup ? '✓' : '…'} · Buyer {sub.buyerConfirmedPickup ? '✓' : '…'}
                              </span>
                            )}
                          </div>
                        )}
                        {!isClosed && canManageOrders && isApproved && (() => {
                          const assignMode = assignModeBySub[sub.id] || (approvedDirectoryCouriers.length > 0 ? 'directory' : 'custom');
                          return (
                            <div className="p-2.5 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11.5px] font-bold text-slate-800 dark:text-white">
                                  Assign Delivery Person &amp; Vehicle / Boda
                                </span>
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => setAssignModeBySub((p) => ({ ...p, [sub.id]: 'directory' }))}
                                    className={`px-2 py-0.5 rounded border font-semibold ${
                                      assignMode === 'directory'
                                        ? 'bg-[#1DB954] border-[#1DB954] text-black'
                                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#B3B3B3]'
                                    }`}
                                  >
                                    Approved Couriers ({approvedDirectoryCouriers.length})
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setAssignModeBySub((p) => ({ ...p, [sub.id]: 'custom' }))}
                                    className={`px-2 py-0.5 rounded border font-semibold ${
                                      assignMode === 'custom'
                                        ? 'bg-[#1DB954] border-[#1DB954] text-black'
                                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#B3B3B3]'
                                    }`}
                                  >
                                    Custom Driver / Boda
                                  </button>
                                </div>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                {assignMode === 'directory' ? (
                                  <select
                                    aria-label="Approved courier rider"
                                    value={assignCourierIdBySub[sub.id] || approvedDirectoryCouriers[0]?.userId || ''}
                                    onChange={(e) => {
                                      const cid = e.target.value;
                                      const r = approvedDirectoryCouriers.find((x) => x.userId === cid);
                                      setAssignCourierIdBySub((p) => ({ ...p, [sub.id]: cid }));
                                      if (r) {
                                        setAssignVehicleBySub((p) => ({ ...p, [sub.id]: r.vehicleType }));
                                        setAssignPlateBySub((p) => ({ ...p, [sub.id]: r.vehiclePlate || '' }));
                                      }
                                    }}
                                    className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
                                  >
                                    {approvedDirectoryCouriers.length === 0 ? (
                                      <option value="">No approved riders yet</option>
                                    ) : (
                                      approvedDirectoryCouriers.map((r) => (
                                        <option key={r.userId} value={r.userId}>
                                          {r.fullName} ({getVehicleTypeLabel(r.vehicleType)}{r.vehiclePlate ? ` · ${r.vehiclePlate}` : ''})
                                        </option>
                                      ))
                                    )}
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    placeholder="Driver / Boda Rider Name"
                                    value={assignDriverNameBySub[sub.id] || ''}
                                    onChange={(e) => setAssignDriverNameBySub((p) => ({ ...p, [sub.id]: e.target.value }))}
                                    className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
                                  />
                                )}
                                <input
                                  type="tel"
                                  placeholder="Driver Contact (optional)"
                                  value={assignDriverContactBySub[sub.id] || ''}
                                  onChange={(e) => setAssignDriverContactBySub((p) => ({ ...p, [sub.id]: e.target.value }))}
                                  className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
                                />
                                <select
                                  aria-label="Vehicle or boda type"
                                  value={assignVehicleBySub[sub.id] || sub.vehicleType || 'boda'}
                                  onChange={(e) => setAssignVehicleBySub((p) => ({ ...p, [sub.id]: e.target.value as VehicleKind }))}
                                  className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
                                >
                                  <option value="boda">Boda Boda</option>
                                  <option value="motorbike">Motorbike / Rider</option>
                                  <option value="van">Delivery Van</option>
                                  <option value="pickup">Pickup Truck</option>
                                  <option value="truck">Cargo Truck</option>
                                  <option value="bicycle">Bicycle</option>
                                </select>
                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    placeholder="Plate #"
                                    value={assignPlateBySub[sub.id] ?? sub.vehiclePlate ?? ''}
                                    onChange={(e) => setAssignPlateBySub((p) => ({ ...p, [sub.id]: e.target.value.toUpperCase() }))}
                                    className="flex-1 min-w-0 h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] font-mono uppercase bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white"
                                  />
                                  <button
                                    type="button"
                                    disabled={assigningDriverSubId === sub.id}
                                    onClick={() => handleAssignDeliveryUser(sub)}
                                    className="px-3 h-8 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-60 text-black text-[11.5px] font-bold shrink-0"
                                  >
                                    {assigningDriverSubId === sub.id ? 'Assigning...' : 'Assign'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {!isClosed && canManageOrders && nextAction ? (
                              <button
                                type="button"
                                onClick={() => handleAdvanceSuborder(sub, nextAction.next)}
                                className="px-3.5 py-1.5 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold"
                              >
                                {nextAction.label}
                              </button>
                            ) : !isClosed && sub.status === 'Ready for Pickup' && activeMethod === 'adbay_courier' ? (
                              <span className="text-[12px] font-medium text-[#15803D] dark:text-[#1DB954]">
                                Listed in Courier Pool · Awaiting Rider Pickup
                              </span>
                            ) : null}
                            {!isClosed && canManageOrders && (
                              <select
                                aria-label="Override shipping status"
                                value=""
                                onChange={(e) => {
                                  const val = e.target.value as SuborderStatus;
                                  if (val) handleAdvanceSuborder(sub, val);
                                }}
                                className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] bg-white dark:bg-[#181818] text-slate-700 dark:text-[#E5E5E5]"
                              >
                                <option value="">More statuses...</option>
                                {allowedButtons
                                  .filter((st) => st !== sub.status && st !== nextAction?.next)
                                  .map((st) => (
                                    <option key={st} value={st}>
                                      Set: {st}
                                    </option>
                                  ))}
                              </select>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setExpandedTrackerSubId(trackerOpen ? null : sub.id)}
                            className="text-[12px] font-bold text-[#15803D] dark:text-[#1DB954] hover:underline"
                          >
                            {trackerOpen ? 'Hide Timeline & Pickup Verification' : 'Verify Pickup Code / View Timeline'}
                          </button>
                        </div>
                        {trackerOpen && (
                          <div className="pt-2">
                            <OrderStatusTracker
                              suborder={sub}
                              viewerRole="seller"
                              userId={user.uid}
                              onNotify={showToast}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Delivery Users & Assigned Orders Manifest */}
              {suborders.some((s) => s.driverName || s.courierName) && (
                <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                  <h3 className="text-[14px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                    <span>Delivery Users &amp; Assigned Orders</span>
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                    {Array.from(
                      suborders
                        .filter((s) => s.driverName || s.courierName)
                        .reduce((acc, s) => {
                          const key = s.driverUid || s.courierId || s.driverName || s.courierName || 'driver';
                          const list = acc.get(key) || [];
                          list.push(s);
                          acc.set(key, list);
                          return acc;
                        }, new Map<string, Suborder[]>())
                        .entries()
                    ).map(([key, list]) => {
                      const sample = list[0];
                      return (
                        <div
                          key={key}
                          className="h-full flex flex-col justify-between gap-2 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 text-[12px]"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900 dark:text-white truncate">
                                {sample.driverName || sample.courierName}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-700 dark:text-[#E5E5E5] shrink-0">
                                {list.length} {list.length === 1 ? 'order' : 'orders'}
                              </span>
                            </div>
                            <p className="text-slate-600 dark:text-[#B3B3B3]">
                              {getVehicleTypeLabel(sample.vehicleType)}
                              {sample.vehiclePlate ? ` · ${sample.vehiclePlate}` : ''}
                              {sample.driverContact ? ` · ${sample.driverContact}` : ''}
                            </p>
                          </div>
                          <div className="space-y-1 pt-1 border-t border-slate-200 dark:border-white/10">
                            {list.map((ord) => (
                              <div key={ord.id} className="flex items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                  {ord.orderNumber}
                                </span>
                                <span className="text-slate-600 dark:text-[#B3B3B3] truncate">
                                  {ord.pickupPointName || ord.deliveryCounty}
                                </span>
                                <span className="font-semibold text-[#15803D] dark:text-[#1DB954] shrink-0">
                                  {ord.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Central Logistics Parcel Prep, QR Labels & Handover Manifest */}
              {tab === 'fulfilment' && (
                <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <QrCode className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                        <span>Central Logistics Parcels, Labels &amp; Handover ({shipments.length})</span>
                      </h3>
                      <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                        Prepare parcel weights/dimensions, generate QR &amp; barcode waybills, and scan courier handovers.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="px-3.5 py-1.5 bg-[#9dfc03] hover:bg-[#8de600] text-[#0F172A] font-bold text-[12px] rounded-[6px] inline-flex items-center gap-1.5"
                    >
                      <ScanLine className="w-3.5 h-3.5" />
                      <span>Scan Parcel Handover</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                    {(
                      [
                        { id: 'all', label: `All (${shipments.length})` },
                        {
                          id: 'needs_dispatch',
                          label: `Needs Prep / Payment (${shipments.filter((s) => ['awaiting_payment', 'pending_seller_prep', 'ready_for_dispatch'].includes(s.status)).length})`,
                        },
                        {
                          id: 'in_transit',
                          label: `In Transit (${shipments.filter((s) => ['assigned', 'picked_up', 'at_origin_hub', 'in_transit', 'intercounty_transfer', 'at_destination_hub', 'out_for_delivery', 'at_pickup_station', 'ready_for_collection'].includes(s.status)).length})`,
                        },
                        {
                          id: 'delivered',
                          label: `Delivered (${shipments.filter((s) => ['delivered', 'collected'].includes(s.status)).length})`,
                        },
                        {
                          id: 'exceptions',
                          label: `Exceptions (${deliveryExceptions.length})`,
                        },
                      ] as const
                    ).map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setEngineFilter(pill.id)}
                        className={`px-2.5 py-1 rounded-[6px] font-semibold border ${
                          engineFilter === pill.id
                            ? 'bg-[#1DB954] border-[#1DB954] text-black'
                            : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#D4D4D4]'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>

                  {engineFilter === 'exceptions' ? (
                    <ExceptionCenterPanel
                      exceptions={deliveryExceptions}
                      shipments={shipments}
                      actorUid={user.uid}
                      actorName={activeSeller.storeName}
                      actorRole="seller"
                      onNotify={showToast}
                    />
                  ) : (
                    (() => {
                      const visibleShipments = shipments.filter((s) => {
                        if (engineFilter === 'needs_dispatch') {
                          return ['awaiting_payment', 'pending_seller_prep', 'ready_for_dispatch'].includes(s.status);
                        }
                        if (engineFilter === 'in_transit') {
                          return [
                            'assigned',
                            'picked_up',
                            'at_origin_hub',
                            'in_transit',
                            'intercounty_transfer',
                            'at_destination_hub',
                            'out_for_delivery',
                            'at_pickup_station',
                            'ready_for_collection',
                          ].includes(s.status);
                        }
                        if (engineFilter === 'delivered') {
                          return ['delivered', 'collected'].includes(s.status);
                        }
                        return true;
                      });

                      if (visibleShipments.length === 0) {
                        return (
                          <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
                            No shipments in this dispatch queue.
                          </p>
                        );
                      }

                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
                          {visibleShipments.map((sh) => {
                            const draft = parcelSpecsByShipment[sh.id] || {
                              weightKg: String(sh.weightKg || 1),
                              dimensionsCm: sh.dimensionsCm || '30x22x16',
                            };
                            const locked = !sh.paymentVerified || !sh.releasedForFulfilment;
                            const chosenCourierUid =
                              dispatchCourierByShip[sh.id] || approvedDirectoryCouriers[0]?.userId || '';
                            const chosenCourier = approvedDirectoryCouriers.find(
                              (c) => c.userId === chosenCourierUid
                            );
                            return (
                              <div
                                key={sh.id}
                                className="h-full flex flex-col justify-between p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2.5 text-[12px]"
                              >
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <Link
                                      to={`/shipments/${sh.id}`}
                                      className="font-mono font-bold text-slate-900 dark:text-white hover:underline"
                                    >
                                      {sh.trackingNumber}
                                    </Link>
                                    <span className="px-2 py-0.5 rounded bg-white dark:bg-[#181818] text-[10.5px] font-bold uppercase text-[#15803D] dark:text-[#1DB954]">
                                      {sh.status.replace(/_/g, ' ')}
                                    </span>
                                  </div>
                                  <p className="text-slate-600 dark:text-[#B3B3B3]">
                                    Order <span className="font-mono">{sh.orderNumber}</span> · {sh.destinationTown}, {sh.destinationCounty} · Carrier: {sh.assignedCompanyName}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-[#8E8E8E]">
                                    Method: {sh.deliveryMethodCode.replace(/_/g, ' ')}
                                    {sh.assignedCourierName ? ` · Courier: ${sh.assignedCourierName}` : ''}
                                  </p>
                                  {locked && (
                                    <p className="px-2 py-1 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 text-[11px] font-bold">
                                      Awaiting Payment Verification — Packing &amp; courier dispatch locked until order payment confirms.
                                    </p>
                                  )}
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="number"
                                    min="0.1"
                                    step="0.1"
                                    aria-label={`Weight kg for ${sh.trackingNumber}`}
                                    value={draft.weightKg}
                                    onChange={(e) =>
                                      setParcelSpecsByShipment((prev) => ({
                                        ...prev,
                                        [sh.id]: { ...draft, weightKg: e.target.value },
                                      }))
                                    }
                                    placeholder="Weight kg"
                                    className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                                  />
                                  <input
                                    type="text"
                                    aria-label={`Dimensions cm for ${sh.trackingNumber}`}
                                    value={draft.dimensionsCm}
                                    onChange={(e) =>
                                      setParcelSpecsByShipment((prev) => ({
                                        ...prev,
                                        [sh.id]: { ...draft, dimensionsCm: e.target.value },
                                      }))
                                    }
                                    placeholder="L x W x H cm"
                                    className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                                  />
                                </div>

                                {!locked && canManageOrders && approvedDirectoryCouriers.length > 0 && ['pending_seller_prep', 'ready_for_dispatch'].includes(sh.status) && (
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      aria-label={`Dispatch courier for ${sh.trackingNumber}`}
                                      value={chosenCourierUid}
                                      onChange={(e) =>
                                        setDispatchCourierByShip((prev) => ({ ...prev, [sh.id]: e.target.value }))
                                      }
                                      className="flex-1 h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                                    >
                                      {approvedDirectoryCouriers.map((c) => (
                                        <option key={c.userId} value={c.userId}>
                                          {c.fullName} ({c.vehicleType})
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (!chosenCourier) return;
                                        const ok = await confirmAction({
                                          title: 'Dispatch Shipment to Courier',
                                          message: `Assign shipment ${sh.trackingNumber} to ${chosenCourier.fullName} (${chosenCourier.vehicleType})?`,
                                          confirmLabel: 'Dispatch Shipment',
                                        });
                                        if (!ok) return;
                                        try {
                                          const comp = logisticsCompanies.find((x) => x.id === sh.assignedCompanyId);
                                          await assignShipmentToCourierOrCompany({
                                            shipment: sh,
                                            companyId: comp?.id || sh.assignedCompanyId,
                                            companyName: comp?.companyName || sh.assignedCompanyName,
                                            courierUid: chosenCourier.userId,
                                            courierName: chosenCourier.fullName,
                                            vehicleType: chosenCourier.vehicleType,
                                            vehiclePlate: chosenCourier.vehiclePlate,
                                            allocationMode: 'manual',
                                            assignedByUid: user.uid,
                                            assignedByName: activeSeller.storeName,
                                          });
                                          showToast(`Dispatched ${sh.trackingNumber} to ${chosenCourier.fullName}`);
                                        } catch (err) {
                                          showToast(err instanceof Error ? err.message : 'Dispatch failed', 'error');
                                        }
                                      }}
                                      className="px-2.5 h-8 bg-[#0F172A] text-[#9dfc03] font-bold rounded-[6px] text-[11px]"
                                    >
                                      Dispatch
                                    </button>
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center gap-2 pt-1 mt-auto">
                                  {canManageOrders && !locked && sh.status === 'pending_seller_prep' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const wKg = Math.max(0.1, Number(draft.weightKg) || 1);
                                        const ok = await confirmAction({
                                          title: 'Mark Parcel Packed',
                                          message: `Confirm parcel ${sh.trackingNumber} (${wKg} kg, ${draft.dimensionsCm.trim() || '30x22x16'}) is packed and Ready for Dispatch?`,
                                          confirmLabel: 'Mark Packed',
                                        });
                                        if (!ok) return;
                                        try {
                                          await updateDoc(doc(db, 'shipments', sh.id), {
                                            weightKg: wKg,
                                            dimensionsCm: draft.dimensionsCm.trim() || '30x22x16',
                                            updatedAt: serverTimestamp(),
                                          });
                                          await markShipmentPacked({
                                            shipment: sh,
                                            actorUid: user.uid,
                                            actorName: activeSeller.storeName,
                                          });
                                          showToast(`Parcel packed (${wKg} kg) — ${sh.trackingNumber} Ready for Dispatch`);
                                        } catch (err) {
                                          showToast(err instanceof Error ? err.message : 'Unable to mark packed', 'error');
                                        }
                                      }}
                                      className="px-2.5 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px] text-[11.5px]"
                                    >
                                      Mark Parcel Packed
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setLabelShipment(sh)}
                                    className="px-2.5 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] rounded-[6px] text-[11.5px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <QrCode className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                                    <span>Waybill &amp; QR</span>
                                  </button>
                                  <Link
                                    to={`/shipments/${sh.id}`}
                                    className="px-2.5 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] rounded-[6px] text-[11.5px] font-semibold text-[#15803D] dark:text-[#9dfc03]"
                                  >
                                    Dossier →
                                  </Link>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'messages' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[400px] shadow-xs dark:shadow-none">
              <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/10 p-3 space-y-2">
                <h2 className="text-[14px] font-bold text-slate-900 dark:text-white px-1">Buyer Inquiries</h2>
                <input
                  type="search"
                  value={msgSearch}
                  onChange={(e) => setMsgSearch(e.target.value)}
                  placeholder="Search inquiries..."
                  className={`w-full ${inputClass}`}
                />
                {conversations
                  .filter((c) => {
                    const q = msgSearch.trim().toLowerCase();
                    return !q || `${c.productName || ''} ${c.lastMessage || ''}`.toLowerCase().includes(q);
                  })
                  .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveConvId(c.id)}
                    className={`w-full text-left p-2.5 rounded-[6px] text-[12.5px] ${
                      activeConvId === c.id ? 'bg-emerald-50 dark:bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]' : 'text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#242424]'
                    }`}
                  >
                    <p className="font-semibold">Buyer Inquiry</p>
                    <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] truncate">{c.productName || c.lastMessage}</p>
                  </button>
                ))}
              </div>
              <div className="md:col-span-8 p-4 flex flex-col justify-between">
                <div className="space-y-2 overflow-y-auto max-h-[290px]">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-2.5 rounded-[6px] max-w-[80%] text-[13px] ${
                        m.senderId === user.uid ? 'ml-auto bg-[#1DB954] text-black font-medium' : 'bg-slate-100 dark:bg-[#242424] text-slate-900 dark:text-white'
                      }`}
                    >
                      <p className="text-[11px] opacity-75">{m.senderId === user.uid ? 'You' : 'Customer'}</p>
                      <p>{m.body}</p>
                    </div>
                  ))}
                </div>
                {activeConvId && (
                  <form onSubmit={handleSendMessage} className="flex gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                    <input type="text" value={msgInput} onChange={(e) => setMsgInput(e.target.value)} placeholder="Reply to buyer..." className={`flex-1 ${inputClass}`} />
                    <button type="submit" className="px-4 h-9 bg-[#1DB954] hover:bg-[#1ED760] text-black rounded-[6px] text-[13px] font-bold inline-flex items-center gap-1">
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {tab === 'promotions' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Flash Deal &amp; Campaign Participation</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={promoSearch}
                    onChange={(e) => setPromoSearch(e.target.value)}
                    placeholder="Product #, SKU, or name..."
                    className={`${inputClass} w-48`}
                  />
                  <select
                    value={promoFilter}
                    onChange={(e) => setPromoFilter(e.target.value as 'all' | 'flash' | 'regular')}
                    className={inputClass}
                  >
                    <option value="all">All Listings</option>
                    <option value="flash">In Flash Deals</option>
                    <option value="regular">Standard Listings</option>
                  </select>
                </div>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
                {myProducts
                  .filter((p) => {
                    if (promoFilter === 'flash' && !p.isFlashDeal) return false;
                    if (promoFilter === 'regular' && p.isFlashDeal) return false;
                    return matchesProductSearch(p, promoSearch);
                  })
                  .map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-slate-900 dark:text-white truncate">{p.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">
                        Product #: <span className="font-mono">{p.id}</span> · SKU: <span className="font-mono">{p.sku}</span>
                      </p>
                    </div>
                    {canManageProducts && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: p.isFlashDeal ? 'Remove from Flash Deals' : 'Add to Flash Deals',
                            message: `${p.isFlashDeal ? 'Remove' : 'Enroll'} "${p.name}" ${p.isFlashDeal ? 'from' : 'in'} Flash Deals?`,
                            confirmLabel: p.isFlashDeal ? 'Remove' : 'Add to Flash Deals',
                          });
                          if (!ok) return;
                          await updateDoc(doc(db, 'products', p.id), { isFlashDeal: !p.isFlashDeal, updatedAt: serverTimestamp() });
                          showToast(p.isFlashDeal ? 'Removed from Flash Deals' : 'Added to Flash Deals');
                        }}
                        className={`px-3 py-1 rounded-[6px] border text-[12px] font-semibold ${
                          p.isFlashDeal ? 'bg-[#EA580C] text-white border-[#EA580C]' : 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {p.isFlashDeal ? 'In Flash Deals' : 'Add to Flash Deals'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'coupons' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Store Discounts &amp; Coupons</h2>
                <input
                  type="search"
                  value={couponSearch}
                  onChange={(e) => setCouponSearch(e.target.value)}
                  placeholder="Search coupon codes..."
                  className={`${inputClass} w-44`}
                />
              </div>
              {canManagePromos && (
                <form onSubmit={handleCreateCoupon} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input type="text" required value={cCode} onChange={(e) => setCCode(e.target.value)} placeholder="Code (e.g. SAVE15)" className={`uppercase ${inputClass}`} />
                  <select value={cType} onChange={(e) => setCType(e.target.value as 'percent' | 'fixed')} className={inputClass}>
                    <option value="percent">Percent (%)</option>
                    <option value="fixed">Fixed (KES)</option>
                  </select>
                  <input type="number" required min={1} value={cVal} onChange={(e) => setCVal(e.target.value)} placeholder="Value" className={inputClass} />
                  <input type="number" required min={0} value={cMin} onChange={(e) => setCMin(e.target.value)} placeholder="Min Spend KES" className={inputClass} />
                  <button type="submit" className="sm:col-span-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">Create Seller Coupon</button>
                </form>
              )}
              <div className="divide-y divide-slate-200 dark:divide-white/10">
                {coupons
                  .filter((c) => !couponSearch.trim() || c.code.toLowerCase().includes(couponSearch.trim().toLowerCase()))
                  .map((c) => (
                  <div key={c.id} className="py-2 flex justify-between items-center">
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{c.code} ({c.discountType === 'percent' ? `${c.discountValue}%` : formatKES(c.discountValue)} off min {formatKES(c.minSpendKES)})</span>
                    {canManagePromos && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: 'Delete Store Coupon',
                            message: `Permanently delete coupon "${c.code}"?`,
                            confirmLabel: 'Delete Coupon',
                            destructive: true,
                          });
                          if (!ok) return;
                          await deleteDoc(doc(db, 'coupons', c.id));
                          showToast(`Coupon ${c.code} deleted`, 'info');
                        }}
                        className="text-red-600 dark:text-red-400 text-[12px] hover:underline"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'reviews' && (
            <div className="space-y-4">
              {/* Verified-Buyer Seller Ratings & Reviews */}
              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
                {(() => {
                  const summary = computeSellerRatingSummary(sellerReviews);
                  const visibleSellerReviews = sellerReviews.filter((sr) => {
                    if (reviewRatingFilter !== 'all' && String(Math.round(sr.rating)) !== reviewRatingFilter) return false;
                    const q = reviewSearch.trim().toLowerCase();
                    return (
                      !q ||
                      `${sr.comment} ${sr.orderNumber || ''} ${sr.sellerReply || ''}`
                        .toLowerCase()
                        .includes(q)
                    );
                  });

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
                            Seller Ratings &amp; Reviews ({summary.totalCount})
                          </h2>
                          <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600 dark:text-[#B3B3B3] tabular-nums mt-0.5">
                            {summary.totalCount > 0 ? (
                              <>
                                <StarRating rating={summary.average} size="xs" showScore />
                                <span>Store average from verified buyers</span>
                              </>
                            ) : (
                              <span>Verified buyers can rate your store from any of your product pages.</span>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="search"
                            value={reviewSearch}
                            onChange={(e) => setReviewSearch(e.target.value)}
                            placeholder="Filter reviews or order #..."
                            className={`${inputClass} w-44`}
                          />
                          <select
                            value={reviewRatingFilter}
                            onChange={(e) => setReviewRatingFilter(e.target.value)}
                            className={inputClass}
                          >
                            <option value="all">All Ratings</option>
                            <option value="5">5 Stars</option>
                            <option value="4">4 Stars</option>
                            <option value="3">3 Stars</option>
                            <option value="2">2 Stars</option>
                            <option value="1">1 Star</option>
                          </select>
                        </div>
                      </div>

                      {visibleSellerReviews.length === 0 ? (
                        <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
                          No verified buyer seller reviews match this filter yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
                          {visibleSellerReviews.map((sr) => {
                            const draftReply = sellerReviewReply[sr.id] ?? sr.sellerReply ?? '';
                            return (
                              <div key={sr.id} className="py-3 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900 dark:text-white">
                                    <span>Verified Buyer</span>
                                    <StarRating rating={sr.rating} size="xs" />
                                    {sr.orderNumber ? (
                                      <span className="font-mono text-[11.5px] font-normal text-slate-500 dark:text-[#B3B3B3]">
                                        {sr.orderNumber}
                                      </span>
                                    ) : null}
                                  </div>
                                  <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                                    {sr.status === 'hidden' ? 'Hidden by moderation · ' : ''}
                                    {formatTimestamp(sr.createdAt)}
                                  </span>
                                </div>
                                <p className="text-slate-600 dark:text-[#B3B3B3]">{sr.comment}</p>

                                {sr.sellerReply && (
                                  <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5 text-[12px]">
                                    <p className="font-semibold text-[#15803D] dark:text-[#1DB954]">Your Published Reply</p>
                                    <p className="text-slate-700 dark:text-[#D4D4D4] mt-0.5">{sr.sellerReply}</p>
                                  </div>
                                )}

                                {activeSeller.status === 'approved' && isActiveSellerOwner && canManageReviews && (
                                  <form
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      const trimmed = draftReply.trim().slice(0, 1000);
                                      if (trimmed.length < 2) {
                                        showToast('Reply must be at least 2 characters.', 'error');
                                        return;
                                      }
                                      const ok = await confirmAction({
                                        title: 'Publish Store Reply',
                                        message: 'Publish your official store response to this buyer review?',
                                        confirmLabel: 'Publish Reply',
                                      });
                                      if (!ok) return;
                                      setSavingSellerReplyId(sr.id);
                                      try {
                                        await updateDoc(doc(db, 'sellerReviews', sr.id), {
                                          sellerReply: trimmed,
                                          sellerReplyAt: serverTimestamp(),
                                          updatedAt: serverTimestamp(),
                                        });
                                        showToast('Seller reply saved');
                                      } catch (err) {
                                        handleFirestoreError(err, OperationType.UPDATE, `sellerReviews/${sr.id}`);
                                      } finally {
                                        setSavingSellerReplyId(null);
                                      }
                                    }}
                                    className="flex flex-wrap items-center gap-2 pt-1"
                                  >
                                    <input
                                      type="text"
                                      maxLength={1000}
                                      value={draftReply}
                                      onChange={(e) =>
                                        setSellerReviewReply((prev) => ({ ...prev, [sr.id]: e.target.value }))
                                      }
                                      placeholder="Write an official response to this buyer..."
                                      className={`flex-1 min-w-[220px] ${inputClass}`}
                                    />
                                    <button
                                      type="submit"
                                      disabled={savingSellerReplyId === sr.id || draftReply.trim().length < 2}
                                      className="px-3 h-8 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-40 text-black font-bold rounded-[6px] text-[12px] whitespace-nowrap"
                                    >
                                      {savingSellerReplyId === sr.id
                                        ? 'Saving...'
                                        : sr.sellerReply
                                          ? 'Update Reply'
                                          : 'Post Reply'}
                                    </button>
                                  </form>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Product Reviews */}
              <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Product Reviews ({reviews.length})</h2>
                </div>
                {reviews.length === 0 ? (
                  <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">No buyer reviews on your products yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
                    {reviews
                      .filter((r) => {
                        if (reviewRatingFilter !== 'all' && String(r.rating) !== reviewRatingFilter) return false;
                        const q = reviewSearch.trim().toLowerCase();
                        return !q || r.comment.toLowerCase().includes(q);
                      })
                      .map((r) => (
                        <div key={r.id} className="py-2.5 space-y-1">
                          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                            <span>Verified Buyer</span>
                            <StarRating rating={r.rating} size="xs" />
                          </div>
                          <p className="text-slate-600 dark:text-[#B3B3B3]">{r.comment}</p>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'analytics' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px] shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Sales Analytics</h2>
                <span className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                  Commission Rate: <strong className="text-[#15803D] dark:text-[#1DB954]">{effectiveCommissionRate}%</strong> · Weekly Settlement: <strong className="text-slate-900 dark:text-white">{stats.settlement.settlementDay}</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px]">
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Average Order Value</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatKES(stats.totalOrders > 0 ? stats.grossSales / stats.totalOrders : 0)}
                  </p>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px]">
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Fulfilment Completion</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {stats.totalOrders > 0 ? Math.round((stats.completedOrders / stats.totalOrders) * 100) : 0}%
                  </p>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px]">
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Active SKUs</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">{myProducts.filter((p) => p.status === 'active').length}</p>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px]">
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Commission Paid</p>
                  <p className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400">-{formatKES(stats.totalCommission)}</p>
                </div>
              </div>
            </div>
          )}

          {tab === 'earnings' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Earnings &amp; Commission Breakdown</h2>
                <span className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                  Current Store Rate: <strong className="text-[#15803D] dark:text-[#1DB954]">{effectiveCommissionRate}% ({(effectiveCommissionRate / 100).toFixed(2)})</strong> · Delivery Excluded
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px]">
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Eligible Product Sales</p>
                  <p className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">{formatKES(stats.grossSales)}</p>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px]">
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Bonlee Commission ({effectiveCommissionRate}% default)</p>
                  <p className="text-lg font-bold tabular-nums text-red-600 dark:text-red-400">-{formatKES(stats.totalCommission)}</p>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px]">
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Net Seller Earnings</p>
                  <p className="text-lg font-bold tabular-nums text-[#15803D] dark:text-[#1DB954]">{formatKES(stats.totalEarnings)}</p>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
                    Weekly Settlement Statement ({stats.settlement.settlementDay})
                  </h3>
                  <span className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                    Next Settlement: <strong className="text-slate-900 dark:text-white">{nextMondayDate}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[12px]">
                  <div>
                    <p className="text-slate-600 dark:text-[#B3B3B3]">Eligible Sales ({stats.settlement.eligibleOrderCount})</p>
                    <p className="font-bold text-slate-900 dark:text-white tabular-nums">{formatKES(stats.settlement.eligibleProductSalesKES)}</p>
                  </div>
                  <div>
                    <p className="text-slate-600 dark:text-[#B3B3B3]">Marketplace Fee</p>
                    <p className="font-bold tabular-nums text-red-600 dark:text-red-400">-{formatKES(stats.settlement.marketplaceCommissionKES)}</p>
                  </div>
                  <div>
                    <p className="text-slate-600 dark:text-[#B3B3B3]">Refunds &amp; Adjustments</p>
                    <p className="font-bold tabular-nums text-slate-600 dark:text-[#B3B3B3]">-{formatKES(stats.settlement.refundsAndAdjustmentsKES)}</p>
                  </div>
                  <div>
                    <p className="text-slate-600 dark:text-[#B3B3B3]">Disputed Withheld ({stats.settlement.disputedOrderCount})</p>
                    <p className="font-bold tabular-nums text-amber-600 dark:text-[#F59E0B]">{formatKES(stats.settlement.withheldDisputedEarningsKES)}</p>
                  </div>
                  <div>
                    <p className="text-slate-600 dark:text-[#B3B3B3]">Available for Payout</p>
                    <p className="font-bold tabular-nums text-[#15803D] dark:text-[#1DB954]">{formatKES(stats.settlement.withdrawableNetEarningsKES)}</p>
                  </div>
                </div>
                <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                  Formula: Product amount + Delivery fee held by Bonlee until buyer marks Complete − <strong>6% product commission</strong> − <strong>6% shipping commission</strong> − refunds/adjustments = Net seller payout. Historical rates preserved on prior orders. Disputed orders are withheld until resolved.
                </p>
              </div>
              <BonleeSellerPayoutStatementPanel suborders={suborders} />

              <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">Commission Ledger ({commissions.length})</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="search"
                      value={commSearch}
                      onChange={(e) => setCommSearch(e.target.value)}
                      placeholder="Filter suborder ID..."
                      className={`${inputClass} w-40`}
                    />
                    <select value={commStatusFilter} onChange={(e) => setCommStatusFilter(e.target.value)} className={inputClass}>
                      <option value="all">All Status</option>
                      <option value="held">Held</option>
                      <option value="eligible">Eligible</option>
                      <option value="paid">Paid</option>
                      <option value="refunded">Refunded</option>
                    </select>
                  </div>
                </div>
                {commissions.length === 0 ? (
                  <p className="text-slate-600 dark:text-[#B3B3B3]">Commission entries are recorded automatically per order shipment.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-white/10">
                    {commissions
                      .filter((c) => {
                        if (commStatusFilter !== 'all' && c.status !== commStatusFilter) return false;
                        const q = commSearch.trim().toLowerCase();
                        return !q || c.suborderId.toLowerCase().includes(q);
                      })
                      .map((c) => (
                      <div key={c.id} className="py-2 flex flex-wrap justify-between items-center gap-2">
                        <div>
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">{c.suborderId.slice(0, 10)}</span>
                          <span className="text-slate-600 dark:text-[#B3B3B3] ml-2">
                            Net Product Sales: {formatKES(c.netSalesKES)} · Fee ({c.ratePercent}%): -{formatKES(c.commissionAmountKES)}
                            {(c.refundedAmountKES ?? 0) > 0 ? ` · Refunded: -${formatKES(c.refundedAmountKES ?? 0)}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 tabular-nums">
                          <span className="font-bold text-[#15803D] dark:text-[#1DB954]">+{formatKES(c.sellerEarningKES)}</span>
                          <span className="uppercase text-[11px] font-semibold px-2 py-0.5 bg-slate-100 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] rounded-[4px]">{c.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'payouts' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Seller Payouts (Weekly {stats.settlement.settlementDay} Settlement)</h2>
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                    Next scheduled settlement day: <strong className="text-slate-900 dark:text-white">{nextMondayDate}</strong>
                    {stats.settlement.withheldDisputedEarningsKES > 0
                      ? ` · ${formatKES(stats.settlement.withheldDisputedEarningsKES)} withheld pending refund/dispute resolution`
                      : ''}
                  </p>
                </div>
                <span className="font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                  Withdrawable Balance: {formatKES(stats.pendingPayoutBalance)}
                </span>
              </div>
              {canRequestPayout && (
                <form onSubmit={handleRequestPayout} className="flex flex-wrap gap-2">
                  <input
                    type="number"
                    min={100}
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    placeholder="Amount in KES"
                    className={`tabular-nums ${inputClass}`}
                  />
                  <button type="submit" className="px-4 h-9 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
                    Request Payout ({activeSeller.payoutMethod.toUpperCase()})
                  </button>
                </form>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                <input
                  type="search"
                  value={payoutSearch}
                  onChange={(e) => setPayoutSearch(e.target.value)}
                  placeholder="Filter payouts..."
                  className={`${inputClass} w-44`}
                />
                <select value={payoutStatusFilter} onChange={(e) => setPayoutStatusFilter(e.target.value)} className={inputClass}>
                  <option value="all">All Status</option>
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="paid">Paid</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-white/10">
                {payouts
                  .filter((po) => {
                    if (payoutStatusFilter !== 'all' && po.status !== payoutStatusFilter) return false;
                    const q = payoutSearch.trim().toLowerCase();
                    return !q || `${po.destinationMasked} ${po.status} ${po.reference || ''}`.toLowerCase().includes(q);
                  })
                  .map((po) => (
                  <div key={po.id} className="py-2.5 flex justify-between">
                    <span className="text-slate-900 dark:text-white">{formatKES(po.amountKES)} · <span className="text-slate-600 dark:text-[#B3B3B3]">{po.destinationMasked} ({formatTimestamp(po.createdAt)})</span></span>
                    <span className="font-semibold uppercase text-amber-600 dark:text-[#F59E0B]">{po.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <form onSubmit={handleSaveStoreSettings} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 sm:p-5 space-y-5 text-[13px] shadow-xs dark:shadow-none">
              <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Store Branding &amp; Profile Settings</h2>

              {/* Storefront Banner & Logo */}
              <div className="space-y-3">
                <div className="rounded-[8px] border border-slate-200 dark:border-white/10 overflow-hidden bg-slate-50 dark:bg-[#242424]">
                  {storeBannerUrl ? (
                    <div className="relative h-32 sm:h-40 w-full">
                      <img src={storeBannerUrl} alt="Store banner" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setStoreBannerUrl('')}
                        className="absolute top-2 right-2 px-2.5 py-1 rounded-[6px] bg-black/70 text-white text-[11px] font-semibold hover:bg-black"
                      >
                        Remove Banner
                      </button>
                    </div>
                  ) : (
                    <div className="h-24 flex flex-col items-center justify-center text-slate-500 dark:text-[#B3B3B3] text-[12px] gap-1">
                      <span>No Store Banner Uploaded</span>
                    </div>
                  )}
                  <div className="p-3 bg-white dark:bg-[#181818] border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {storeLogoUrl ? (
                        <img
                          src={storeLogoUrl}
                          alt="Store logo"
                          className="w-14 h-14 rounded-[8px] object-cover border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424]"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-[8px] bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] flex items-center justify-center font-black text-lg">
                          {(storeName || 'S').slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">Store Logo &amp; Cover Banner</p>
                        <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Displayed on your storefront &amp; product pages.</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[12px] cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingBrandAsset === 'logo' ? 'Uploading...' : 'Upload Logo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingBrandAsset !== null}
                          className="hidden"
                          onChange={(e) => handleUploadStoreAsset(e.target.files?.[0] || null, 'logo')}
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] text-slate-800 dark:text-white font-semibold text-[12px] cursor-pointer">
                        <ImageIcon className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                        <span>{uploadingBrandAsset === 'banner' ? 'Uploading...' : 'Upload Banner'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingBrandAsset !== null}
                          className="hidden"
                          onChange={(e) => handleUploadStoreAsset(e.target.files?.[0] || null, 'banner')}
                        />
                      </label>
                      {storeLogoUrl && (
                        <button
                          type="button"
                          onClick={() => setStoreLogoUrl('')}
                          className="px-2.5 py-1.5 rounded-[6px] border border-slate-200 dark:border-white/15 text-[12px] text-slate-600 dark:text-[#B3B3B3] hover:text-red-600"
                        >
                          Clear Logo
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Owner Personal Profile Picture */}
              <div className="flex flex-wrap items-center gap-4 p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10">
                <div className="relative shrink-0">
                  {ownerAvatarUrl ? (
                    <img
                      src={ownerAvatarUrl}
                      alt={ownerFullName || 'Owner avatar'}
                      className="w-14 h-14 rounded-full object-cover border border-slate-200 dark:border-white/15"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-[#1DB954] text-black font-black text-xl flex items-center justify-center">
                      {(ownerFullName || 'U').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <label
                    title="Upload owner profile photo"
                    className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-slate-900 dark:bg-white text-white dark:text-black flex items-center justify-center cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingBrandAsset !== null}
                      className="hidden"
                      onChange={(e) => handleUploadStoreAsset(e.target.files?.[0] || null, 'avatar')}
                    />
                  </label>
                </div>
                <div className="flex-1 min-w-[200px]">
                  <p className="font-semibold text-slate-900 dark:text-white">Account Owner Profile Picture</p>
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                    {uploadingBrandAsset === 'avatar' ? 'Uploading profile picture...' : 'Shown in your account header and partner profile.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Owner Full Name</label>
                  <input type="text" required value={ownerFullName} onChange={(e) => setOwnerFullName(e.target.value)} className={`w-full ${inputClass}`} />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Business Phone</label>
                  <input type="tel" required value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} className={`w-full ${inputClass}`} />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Store Name</label>
                  <input type="text" required value={storeName} onChange={(e) => setStoreName(e.target.value)} className={`w-full ${inputClass}`} />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Physical Location</label>
                  <input type="text" required value={storeLocation} onChange={(e) => setStoreLocation(e.target.value)} className={`w-full ${inputClass}`} />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                    WhatsApp Number <span className="text-[10.5px] text-amber-600">(needs approval)</span>
                  </label>
                  <input type="tel" value={storeWhatsapp} onChange={(e) => setStoreWhatsapp(e.target.value)} placeholder="07XX XXX XXX" className={`w-full ${inputClass}`} />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                    Opening Hours <span className="text-[10.5px] text-[#15803D]">(updates instantly)</span>
                  </label>
                  <input type="text" value={storeOpeningHours} onChange={(e) => setStoreOpeningHours(e.target.value)} placeholder="Mon–Sat, 8:00 AM – 6:00 PM" className={`w-full ${inputClass}`} />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Payout Destination (Masked)</label>
                  <input type="text" required value={payoutAcct} onChange={(e) => setPayoutAcct(e.target.value)} className={`w-full ${inputClass}`} />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Store Description</label>
                  <textarea rows={3} required value={storeDesc} onChange={(e) => setStoreDesc(e.target.value)} className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]" />
                </div>
              </div>
              {contactWarnings.length > 0 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-[8px] space-y-2 text-[12.5px]">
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
                    <span>I confirm this business phone number belongs to our store.</span>
                  </label>
                </div>
              )}
              <SellerDeliverySettingsSection
                config={deliveryConfig}
                onChange={setDeliveryConfig}
                inputClass={inputClass}
              />
              <button type="submit" className="px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">Save Store &amp; Profile Settings</button>
            </form>
          )}

          {tab === 'documents' && (
            <div className="space-y-4">
              <form onSubmit={handleSaveOfficialDocuments} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                      <span>Official Documents &amp; Uploaded Photos</span>
                    </h2>
                    <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                      All registration permits, IDs, and premises photos are stored here. Updating them sets review status to Awaiting Review and notifies administrators.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold border ${
                      activeSeller.documentReviewStatus === 'approved'
                        ? 'bg-emerald-50 dark:bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] border-emerald-300 dark:border-[#1DB954]/30'
                        : activeSeller.documentReviewStatus === 'rejected'
                        ? 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400 border-red-300 dark:border-red-500/30'
                        : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30'
                    }`}
                  >
                    {activeSeller.documentReviewStatus === 'awaiting_review'
                      ? 'Awaiting Review'
                      : activeSeller.documentReviewStatus === 'approved'
                      ? 'Docs Approved'
                      : activeSeller.documentReviewStatus === 'rejected'
                      ? 'Docs Rejected'
                      : 'Submitted'}
                  </span>
                </div>

                {activeSeller.documentReviewNote && (
                  <div className="p-2.5 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] text-[12px] text-slate-700 dark:text-[#D4D4D4]">
                    Admin Review Note: {activeSeller.documentReviewNote}
                  </div>
                )}

                <div>
                  <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">ID / CR12 / Business Permit Reference</label>
                  <input
                    type="text"
                    value={docRefEdit}
                    onChange={(e) => setDocRefEdit(e.target.value)}
                    className={`w-full max-w-md ${inputClass}`}
                  />
                </div>

                <DocumentsGallery
                  documentUrls={docUrls}
                  photoUrls={docPhotoUrls}
                  onRemoveDoc={(u) => setDocUrls((p) => p.filter((x) => x !== u))}
                  onRemovePhoto={(u) => setDocPhotoUrls((p) => p.filter((x) => x !== u))}
                />

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] rounded-[6px] cursor-pointer text-[12.5px] font-medium text-slate-900 dark:text-white">
                    <Upload className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>{uploadingDocAsset ? 'Uploading...' : 'Upload / Update Documents'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={(e) => handleUploadOfficialFiles(e.target.files, 'doc')}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] rounded-[6px] cursor-pointer text-[12.5px] font-medium text-slate-900 dark:text-white">
                    <ImageIcon className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>{uploadingDocAsset ? 'Uploading...' : 'Upload / Update Photos'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadOfficialFiles(e.target.files, 'photo')}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingDocs || uploadingDocAsset}
                    className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold rounded-[6px]"
                  >
                    {savingDocs ? 'Saving...' : 'Save Updated Documents (Awaiting Review)'}
                  </button>
                </div>
              </form>

              {ownedBrands.map((ob) => (
                <div key={ob.id} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 text-[13px] shadow-xs dark:shadow-none">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 dark:text-white">
                      Brand Authorization Documents — {ob.name}
                    </h3>
                    <span className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-300">
                      {ob.documentReviewStatus === 'awaiting_review'
                        ? 'Awaiting Review'
                        : ob.documentReviewStatus === 'approved'
                        ? 'Docs Approved'
                        : 'Pending'}
                    </span>
                  </div>
                  <DocumentsGallery documentUrls={ob.documentUrls} photoUrls={ob.photoUrls} />
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] rounded-[6px] cursor-pointer text-[12px] text-slate-900 dark:text-white">
                      <Upload className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                      <span>Upload Updated Brand Authorization</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={async (e) => {
                          if (!e.target.files?.length) return;
                          const files = Array.from(e.target.files).slice(0, 4);
                          const ok = await confirmAction({
                            title: 'Upload Brand Authorization Files',
                            message: `Upload ${files.length} brand authorization file(s) for ${ob.name}? This sets review status to Awaiting Review.`,
                            confirmLabel: 'Upload Files',
                          });
                          if (!ok) return;
                          const urls: string[] = [];
                          for (const f of files) {
                            urls.push(await uploadMarketplaceFile(`sellers/${user.uid}`, f));
                          }
                          const nextDocs = Array.from(new Set([...(ob.documentUrls || []), ...urls])).slice(0, 12);
                          await updateDoc(doc(db, 'brands', ob.id), {
                            documentUrls: nextDocs,
                            documentReviewStatus: 'awaiting_review',
                            updatedAt: serverTimestamp(),
                          });
                          await notifyAdmins({
                            actorId: user.uid,
                            actorName: ob.name,
                            entityType: 'brand',
                            entityId: ob.id,
                            title: `Brand documents updated: ${ob.name}`,
                            body: `${ob.name} updated brand authorization files. Status: Awaiting Review.`,
                            link: '/admin?tab=promotions',
                          });
                          showToast('Brand documents updated — Awaiting Review');
                        }}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'verification' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 sm:p-5 space-y-4 text-[13px] text-slate-600 dark:text-[#B3B3B3] shadow-xs dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                    <span>Store Verification &amp; Verified Badge</span>
                  </h2>
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                    Initial approval lets you sell on Bonlee. To earn the <strong className="text-slate-900 dark:text-white">Verified</strong> badge, upload supporting business verification documents and photos below for dedicated verification review.
                  </p>
                </div>
                <AccountBadges
                  roleKind="seller"
                  accountType={activeSeller.accountType}
                  status={activeSeller.status}
                  verified={activeSeller.verified}
                  isOfficial={activeSeller.isOfficial}
                  verificationStatus={activeSeller.verificationStatus}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-3">
                <div>
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Selling Approval</p>
                  <p className="font-bold text-slate-900 dark:text-white">{formatApprovalStatusLabel(activeSeller.status)}</p>
                </div>
                <div>
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Verification Status</p>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {activeSeller.verified
                      ? 'Verified'
                      : activeSeller.verificationStatus === 'awaiting_verification'
                      ? 'Awaiting Verification'
                      : activeSeller.verificationStatus === 'rejected'
                      ? 'Verification Rejected'
                      : 'Not Yet Submitted'}
                  </p>
                </div>
                <div>
                  <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Commission / Settlement</p>
                  <p className="font-bold text-[#15803D] dark:text-[#1DB954]">
                    {effectiveCommissionRate}% · Weekly ({settings.settlementDay || 'Monday'})
                  </p>
                </div>
              </div>

              {activeSeller.verificationNote && (
                <div className="p-2.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-[6px] text-[12px] text-amber-900 dark:text-amber-200">
                  Admin Verification Note: {activeSeller.verificationNote}
                </div>
              )}

              <form onSubmit={handleSubmitForVerification} className="space-y-3 border-t border-slate-200 dark:border-white/10 pt-3">
                <DocumentsGallery
                  title="Verification Supporting Files"
                  documentUrls={verDocUrls}
                  photoUrls={verPhotoUrls}
                  onRemoveDoc={(u) => setVerDocUrls((p) => p.filter((x) => x !== u))}
                  onRemovePhoto={(u) => setVerPhotoUrls((p) => p.filter((x) => x !== u))}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] rounded-[6px] cursor-pointer text-[12.5px] font-medium text-slate-900 dark:text-white">
                    <Upload className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>{uploadingVerAsset ? 'Uploading...' : 'Upload Verification Documents'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={(e) => handleUploadVerificationFiles(e.target.files, 'doc')}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] rounded-[6px] cursor-pointer text-[12.5px] font-medium text-slate-900 dark:text-white">
                    <ImageIcon className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>{uploadingVerAsset ? 'Uploading...' : 'Upload Verification Photos'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleUploadVerificationFiles(e.target.files, 'photo')}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingVer || uploadingVerAsset}
                    className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold rounded-[6px]"
                  >
                    {savingVer ? 'Submitting...' : 'Submit for Verified Badge'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {tab === 'team' && canManageTeam && (
            <PortalTeamTab
              portalType="seller"
              entityId={activeSeller.id}
              entityName={activeSeller.storeName}
              ownerId={activeSeller.ownerId || activeSeller.id}
              currentUserUid={user.uid}
              currentUserName={userProfile?.displayName || user.displayName || activeSeller.fullName}
              canManageTeam={canManageTeam}
              onStaffUidsChanged={handleSyncSellerStaffUids}
              showToast={showToast}
            />
          )}

          {tab === 'support' && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
              <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Seller Support</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await confirmAction({
                    title: 'Submit Support Ticket',
                    message: `Send support inquiry "${tSubj.trim()}" to Bonlee Support?`,
                    confirmLabel: 'Submit Ticket',
                  });
                  if (!ok) return;
                  await addDoc(collection(db, 'supportTickets'), {
                    userId: user.uid,
                    userName: activeSeller.storeName,
                    subject: tSubj.trim(),
                    message: tMsg.trim(),
                    status: 'open',
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                  setTSubj('');
                  setTMsg('');
                  showToast('Seller support ticket submitted');
                }}
                className="space-y-2.5"
              >
                <input type="text" required value={tSubj} onChange={(e) => setTSubj(e.target.value)} placeholder="Subject" className={`w-full ${inputClass}`} />
                <textarea rows={3} required value={tMsg} onChange={(e) => setTMsg(e.target.value)} placeholder="Describe your inquiry..." className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]" />
                <button type="submit" className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">Submit Ticket</button>
              </form>
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                <input
                  type="search"
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  placeholder="Search tickets..."
                  className={`${inputClass} w-44`}
                />
                <select value={ticketStatusFilter} onChange={(e) => setTicketStatusFilter(e.target.value)} className={inputClass}>
                  <option value="all">All Status</option>
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-white/10">
                {tickets
                  .filter((t) => {
                    if (ticketStatusFilter !== 'all' && t.status !== ticketStatusFilter) return false;
                    const q = ticketSearch.trim().toLowerCase();
                    return !q || `${t.subject} ${t.message}`.toLowerCase().includes(q);
                  })
                  .map((t) => (
                  <div key={t.id} className="py-2">
                    <p className="font-semibold text-slate-900 dark:text-white">{t.subject} — <span className="uppercase text-[#15803D] dark:text-[#1DB954]">{t.status}</span></p>
                    <p className="text-slate-600 dark:text-[#B3B3B3]">{t.message}</p>
                    {t.adminReply && <p className="text-[#15803D] dark:text-[#1DB954] mt-1">Reply: {t.adminReply}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      {labelShipment && (
        <ParcelLabelModal
          shipment={labelShipment}
          onClose={() => setLabelShipment(null)}
        />
      )}
      {scannerOpen && (
        <QrBarcodeScannerModal
          shipments={shipments}
          actorUid={user.uid}
          actorName={activeSeller.storeName}
          actorRole="seller"
          actorOrgName={activeSeller.storeName}
          defaultScanType="pickup"
          onClose={() => setScannerOpen(false)}
          onScanComplete={(msg) => showToast(msg)}
        />
      )}
    </WpPortalShell>
  );
}
