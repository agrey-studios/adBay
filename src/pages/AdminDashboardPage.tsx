import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Building2,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Compass,
  CreditCard,
  Database,
  ExternalLink,
  FileText,
  FolderTree,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Package,
  Percent,
  RefreshCcw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Store as StoreIcon,
  Sun,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, uploadMarketplaceFile } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { AdminModuleKey, SYSTEM_ROLE_LABELS } from '../lib/rbac';
import { AdminDeliveryAndNotifPanel } from '../components/admin/AdminDeliveryAndNotifPanel';
import { BonleeAdminEscrowPanel } from '../components/admin/BonleeAdminEscrowPanel';
import {
  AdminNotification,
  AuditLog,
  Brand,
  Category,
  CommissionRecord,
  Coupon,
  FaqItem,
  Order,
  PaymentRecord,
  Payout,
  Product,
  Promotion,
  Refund,
  Review,
  Seller,
  SellerReview,
  Store,
  Suborder,
  SupportTicket,
  TransactionRecord,
  UserProfile,
} from '../types/marketplace';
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
  PartnerApplication,
  PickupStation,
  Shipment,
  TrackingEvent,
} from '../types/logistics';
import {
  approveAndRegisterPartnerApplication,
  rejectPartnerApplication,
} from '../services/logisticsService';
import { SeoHead } from '../components/common/SeoHead';
import { KenyaFlagIcon } from '../components/common/KenyaFlagIcon';
import { RoleSwitcher } from '../components/common/RoleSwitcher';
import {
  getStoredDashboardAvatar,
  setStoredDashboardAvatar,
} from '../utils/dashboardBranding';
import { formatKES, formatTimestamp } from '../utils/format';
import { maskEmail } from '../utils/privacy';
import {
  computeWeeklySettlementStatement,
  DEFAULT_SETTLEMENT_DAY,
} from '../lib/checkoutMath';
import type { AdminAuditFn } from '../components/admin/UsersManagementTab';
import { PromotionsBrandsTab } from '../components/admin/PromotionsBrandsTab';
import { WebsiteCmsTab } from '../components/admin/WebsiteCmsTab';
import { SeoSettingsTab } from '../components/admin/SeoSettingsTab';
import { CentralLogisticsControlPanel } from '../components/admin/CentralLogisticsControlPanel';
import { AdminPricingZonesPanel } from '../components/admin/AdminPricingZonesPanel';
import { DatabaseManagementTab } from '../components/admin/DatabaseManagementTab';
import { WpDataTable, WpDetailModal, WpPageHeader } from '../components/admin/WpDataTable';
import {
  WpCategoriesPage,
  WpOrdersPage,
  WpProductsPage,
  WpSellersPage,
  WpStatusText,
  WpStoresPage,
  WpUsersPage,
} from '../components/admin/WpMarketplaceTables';
import {
  WpCommissionsPage,
  WpLogisticsPartnersPage,
  WpPaymentsPage,
  WpPayoutsPage,
  WpPickupPointsPage,
  WpRefundsPage,
  WpReportsPage,
  WpTrackingPage,
} from '../components/admin/WpFinanceAndLogisticsPages';

type AdminPageId =
  | 'overview'
  | 'audit'
  | 'users'
  | 'sellers'
  | 'partner_applications'
  | 'stores'
  | 'products'
  | 'categories'
  | 'subcategories'
  | 'orders'
  | 'payments'
  | 'commissions'
  | 'payouts'
  | 'refunds'
  | 'logistics'
  | 'pickups'
  | 'delivery_rates'
  | 'shipments'
  | 'tracking'
  | 'promotions'
  | 'cms'
  | 'seo'
  | 'reports'
  | 'database'
  | 'settings';

type NavGroupId =
  | 'MAIN'
  | 'MARKETPLACE'
  | 'FINANCIAL MANAGEMENT'
  | 'LOGISTICS'
  | 'MARKETING & CONTENT'
  | 'SYSTEM';

interface NavItemConfig {
  id: AdminPageId;
  label: string;
  group: NavGroupId;
  icon: typeof LayoutDashboard;
  iconColor: string;
  permissionCheck: (hasPerm: (mod: AdminModuleKey) => boolean) => boolean;
}

const ADMIN_NAV_ITEMS: NavItemConfig[] = [
  // MAIN
  { id: 'overview', label: 'Dashboard', group: 'MAIN', icon: LayoutDashboard, iconColor: 'text-emerald-600 dark:text-emerald-400', permissionCheck: (p) => p('overview') },
  { id: 'audit', label: 'Activity Log', group: 'MAIN', icon: FileText, iconColor: 'text-slate-600 dark:text-slate-300', permissionCheck: (p) => p('audit') },

  // MARKETPLACE
  { id: 'users', label: 'Users', group: 'MARKETPLACE', icon: Users, iconColor: 'text-blue-600 dark:text-blue-400', permissionCheck: (p) => p('users') },
  { id: 'sellers', label: 'Sellers', group: 'MARKETPLACE', icon: ShieldCheck, iconColor: 'text-teal-600 dark:text-teal-400', permissionCheck: (p) => p('sellers') },
  { id: 'partner_applications', label: 'Partner Applications', group: 'MARKETPLACE', icon: FileText, iconColor: 'text-emerald-600 dark:text-emerald-400', permissionCheck: (p) => p('sellers') || p('logistics') },
  { id: 'stores', label: 'Stores', group: 'MARKETPLACE', icon: StoreIcon, iconColor: 'text-indigo-600 dark:text-indigo-400', permissionCheck: (p) => p('stores') },
  { id: 'products', label: 'Products', group: 'MARKETPLACE', icon: Package, iconColor: 'text-amber-600 dark:text-amber-400', permissionCheck: (p) => p('products') },
  { id: 'categories', label: 'Categories', group: 'MARKETPLACE', icon: FolderTree, iconColor: 'text-orange-600 dark:text-orange-400', permissionCheck: (p) => p('categories') },
  { id: 'subcategories', label: 'Subcategories', group: 'MARKETPLACE', icon: Layers, iconColor: 'text-purple-600 dark:text-purple-400', permissionCheck: (p) => p('subcategories') },
  { id: 'orders', label: 'Orders', group: 'MARKETPLACE', icon: ClipboardList, iconColor: 'text-sky-600 dark:text-sky-400', permissionCheck: (p) => p('orders') },

  // FINANCIAL MANAGEMENT
  { id: 'payments', label: 'Payments', group: 'FINANCIAL MANAGEMENT', icon: CreditCard, iconColor: 'text-green-600 dark:text-green-400', permissionCheck: (p) => p('payments') },
  { id: 'commissions', label: 'Commissions', group: 'FINANCIAL MANAGEMENT', icon: Percent, iconColor: 'text-violet-600 dark:text-violet-400', permissionCheck: (p) => p('commissions') },
  { id: 'payouts', label: 'Payouts', group: 'FINANCIAL MANAGEMENT', icon: Wallet, iconColor: 'text-lime-600 dark:text-lime-400', permissionCheck: (p) => p('payouts') },
  { id: 'refunds', label: 'Refunds', group: 'FINANCIAL MANAGEMENT', icon: RefreshCcw, iconColor: 'text-rose-600 dark:text-rose-400', permissionCheck: (p) => p('refunds') },

  // LOGISTICS
  { id: 'logistics', label: 'Logistics Partners', group: 'LOGISTICS', icon: Building2, iconColor: 'text-cyan-600 dark:text-cyan-400', permissionCheck: (p) => p('logistics') },
  { id: 'pickups', label: 'Pickup Points', group: 'LOGISTICS', icon: MapPin, iconColor: 'text-red-600 dark:text-red-400', permissionCheck: (p) => p('pickups') },
  { id: 'delivery_rates', label: 'Delivery Rates', group: 'LOGISTICS', icon: SlidersHorizontal, iconColor: 'text-fuchsia-600 dark:text-fuchsia-400', permissionCheck: (p) => p('pickups') || p('logistics') },
  { id: 'shipments', label: 'Shipments', group: 'LOGISTICS', icon: Truck, iconColor: 'text-blue-600 dark:text-blue-400', permissionCheck: (p) => p('logistics') },
  { id: 'tracking', label: 'Tracking', group: 'LOGISTICS', icon: Compass, iconColor: 'text-emerald-600 dark:text-emerald-400', permissionCheck: (p) => p('logistics') },

  // MARKETING & CONTENT
  { id: 'promotions', label: 'Promotions', group: 'MARKETING & CONTENT', icon: ImageIcon, iconColor: 'text-pink-600 dark:text-pink-400', permissionCheck: (p) => p('promotions') },
  { id: 'cms', label: 'Website CMS', group: 'MARKETING & CONTENT', icon: Globe, iconColor: 'text-sky-600 dark:text-sky-400', permissionCheck: (p) => p('cms') },
  { id: 'seo', label: 'SEO Settings', group: 'MARKETING & CONTENT', icon: Search, iconColor: 'text-amber-600 dark:text-amber-400', permissionCheck: (p) => p('seo') },

  // SYSTEM
  { id: 'reports', label: 'Reports', group: 'SYSTEM', icon: BarChart3, iconColor: 'text-indigo-600 dark:text-indigo-400', permissionCheck: (p) => p('reports') },
  { id: 'database', label: 'Database Management', group: 'SYSTEM', icon: Database, iconColor: 'text-purple-600 dark:text-purple-400', permissionCheck: (p) => p('database') },
  { id: 'settings', label: 'Settings', group: 'SYSTEM', icon: Settings, iconColor: 'text-teal-600 dark:text-teal-400', permissionCheck: (p) => p('settings') },
];

const NAV_GROUPS: NavGroupId[] = [
  'MAIN',
  'MARKETPLACE',
  'FINANCIAL MANAGEMENT',
  'LOGISTICS',
  'MARKETING & CONTENT',
  'SYSTEM',
];

function resolveQueryPageId(raw: string | null): AdminPageId {
  if (!raw) return 'overview';
  if (raw === 'roles') return 'users';
  if (raw === 'support') return 'orders';
  const match = ADMIN_NAV_ITEMS.find((item) => item.id === raw);
  return match ? match.id : 'overview';
}

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    user,
    userProfile,
    isAdmin,
    isSuperAdmin,
    hasPermission,
    roles,
    cmsPages,
    siteContent,
    settings,
    theme,
    toggleTheme,
    logout,
    seedCatalogNow,
    showToast,
  } = useMarketplace();
  const { confirmAction } = useConfirmAction();

  const visibleNavItems = useMemo(
    () => ADMIN_NAV_ITEMS.filter((item) => item.permissionCheck((m) => hasPermission(m))),
    [hasPermission]
  );

  const [tab, setTabState] = useState<AdminPageId>(() =>
    resolveQueryPageId(searchParams.get('tab'))
  );

  useEffect(() => {
    const requested = resolveQueryPageId(searchParams.get('tab'));
    if (visibleNavItems.some((i) => i.id === requested)) {
      setTabState(requested);
    } else if (visibleNavItems.length > 0 && !visibleNavItems.some((i) => i.id === tab)) {
      setTabState(visibleNavItems[0].id);
    }
  }, [searchParams, visibleNavItems, tab]);

  const activeNavItem = useMemo(
    () => visibleNavItems.find((i) => i.id === tab) || visibleNavItems[0] || ADMIN_NAV_ITEMS[0],
    [visibleNavItems, tab]
  );

  // WordPress Shell UI state (collapsed sidebar, mobile drawer, single open accordion group, top-bar popovers)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<NavGroupId | null>(activeNavItem.group);

  const [globalSearch, setGlobalSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const topBarRef = useRef<HTMLDivElement | null>(null);

  const selectPage = (nextId: AdminPageId) => {
    const target = ADMIN_NAV_ITEMS.find((i) => i.id === nextId);
    if (target) {
      setOpenGroup(target.group);
    }
    setTabState(nextId);
    setSearchParams(nextId === 'overview' ? {} : { tab: nextId }, { replace: true });
    setMobileMenuOpen(false);
    setSearchOpen(false);
    setNotifOpen(false);
  };

  useEffect(() => {
    setOpenGroup(activeNavItem.group);
  }, [activeNavItem.group]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (topBarRef.current && !topBarRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  // Firestore Collections State
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [suborders, setSuborders] = useState<Suborder[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [sellerReviews, setSellerReviews] = useState<SellerReview[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<AdminNotification[]>([]);

  // Canonical 24-Collection Logistics State
  const [companies, setCompanies] = useState<LogisticsCompany[]>([]);
  const [branches, setBranches] = useState<LogisticsBranch[]>([]);
  const [pickupStations, setPickupStations] = useState<PickupStation[]>([]);
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [courierDocuments, setCourierDocuments] = useState<CourierDocument[]>([]);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [deliveryMethods, setDeliveryMethods] = useState<DeliveryMethodConfig[]>([]);
  const [deliveryRates, setDeliveryRates] = useState<DeliveryRate[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [gpsRecords, setGpsRecords] = useState<GpsTrackingRecord[]>([]);
  const [logisticsExceptions, setLogisticsExceptions] = useState<DeliveryException[]>([]);
  const [logisticsTransactions, setLogisticsTransactions] = useState<LogisticsTransaction[]>([]);
  const [logisticsArchives, setLogisticsArchives] = useState<LogisticsArchive[]>([]);
  const [trackingEvents, setTrackingEvents] = useState<TrackingEvent[]>([]);
  const [partnerApps, setPartnerApps] = useState<PartnerApplication[]>([]);
  const [partnerAppSearch, setPartnerAppSearch] = useState('');
  const [processingAppId, setProcessingAppId] = useState<string | null>(null);
  const [adminAvatarUrl, setAdminAvatarUrl] = useState('');
  const [uploadingAdminAvatar, setUploadingAdminAvatar] = useState(false);

  // Audit & Settings state
  const [auditSearch, setAuditSearch] = useState('');
  const [inspectAudit, setInspectAudit] = useState<AuditLog | null>(null);
  const [defComm, setDefComm] = useState(String(settings.defaultCommissionRate));
  const [settlementDay, setSettlementDay] = useState(settings.settlementDay || DEFAULT_SETTLEMENT_DAY);
  const [stdFee, setStdFee] = useState(String(settings.standardDeliveryFeeKES || 250));
  const [expFee, setExpFee] = useState(String(settings.expressDeliveryFeeKES || 550));
  const [pickupFee, setPickupFee] = useState(String(settings.pickupBaseFeeKES ?? 100));
  const [catShippingRates, setCatShippingRates] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    Object.entries(settings.categoryShippingRates || {}).forEach(([k, v]) => {
      out[k] = String(v);
    });
    return out;
  });
  const [supportEmail, setSupportEmail] = useState(settings.supportEmail);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    setDefComm(String(settings.defaultCommissionRate));
    setSettlementDay(settings.settlementDay || DEFAULT_SETTLEMENT_DAY);
    setStdFee(String(settings.standardDeliveryFeeKES || 250));
    setExpFee(String(settings.expressDeliveryFeeKES || 550));
    setPickupFee(String(settings.pickupBaseFeeKES ?? 100));
    const nextCat: Record<string, string> = {};
    Object.entries(settings.categoryShippingRates || {}).forEach(([k, v]) => {
      nextCat[k] = String(v);
    });
    setCatShippingRates(nextCat);
    setSupportEmail(settings.supportEmail);
  }, [settings]);

  useEffect(() => {
    if (!user?.uid) {
      setAdminAvatarUrl('');
      return;
    }
    setAdminAvatarUrl(getStoredDashboardAvatar(user.uid, 'admin'));
  }, [user?.uid]);

  useEffect(() => {
    if (!user || !isAdmin) return;
    const subs = [
      onSnapshot(collection(db, 'users'), (s) => setUsers(s.docs.map((d) => d.data() as UserProfile)), () => {}),
      onSnapshot(collection(db, 'sellers'), (s) => setSellers(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Seller, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'stores'), (s) => setStores(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Store, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'products'), (s) => setProducts(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'categories'), orderBy('sortOrder', 'asc')), (s) => setCategories(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'brands'), (s) => setBrands(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Brand, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'orders'), orderBy('createdAt', 'desc')), (s) => setOrders(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'suborders'), orderBy('createdAt', 'desc')), (s) => setSuborders(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Suborder, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'payments'), orderBy('createdAt', 'desc')), (s) => setPayments(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'transactions'), orderBy('createdAt', 'desc')), (s) => setTransactions(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'commissions'), orderBy('createdAt', 'desc')), (s) => setCommissions(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommissionRecord, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'payouts'), orderBy('createdAt', 'desc')), (s) => setPayouts(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Payout, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'refunds'), orderBy('createdAt', 'desc')), (s) => setRefunds(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Refund, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'reviews'), (s) => setReviews(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'sellerReviews'), (s) => setSellerReviews(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SellerReview, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'promotions'), orderBy('sortOrder', 'asc')), (s) => setPromotions(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Promotion, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'coupons'), (s) => setCoupons(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'faqs'), limit(200)), (s) => setFaqs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FaqItem, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'supportTickets'), orderBy('createdAt', 'desc')), (s) => setTickets(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc')), (s) => setAuditLogs(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'adminNotifications'), orderBy('createdAt', 'desc')), (s) => setAdminNotifications(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminNotification, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'logistics_companies'), (s) => setCompanies(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsCompany, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'logistics_branches'), (s) => setBranches(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsBranch, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'pickup_stations'), (s) => setPickupStations(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PickupStation, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'couriers'), (s) => setCouriers(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Courier, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'courier_documents'), (s) => setCourierDocuments(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CourierDocument, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'delivery_zones'), (s) => setDeliveryZones(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryZone, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'delivery_methods'), (s) => setDeliveryMethods(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryMethodConfig, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'delivery_rates'), (s) => setDeliveryRates(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRate, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'shipments'), (s) => setShipments(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Shipment, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'gps_tracking_records'), (s) => setGpsRecords(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GpsTrackingRecord, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'delivery_exceptions'), (s) => setLogisticsExceptions(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryException, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'logistics_transactions'), (s) => setLogisticsTransactions(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsTransaction, 'id'>) }))), () => {}),
      onSnapshot(collection(db, 'logistics_archives'), (s) => setLogisticsArchives(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsArchive, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'tracking_events'), orderBy('createdAt', 'desc'), limit(120)), (s) => setTrackingEvents(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TrackingEvent, 'id'>) }))), () => {}),
      onSnapshot(query(collection(db, 'partner_applications'), orderBy('createdAt', 'desc'), limit(100)), (s) => setPartnerApps(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PartnerApplication, 'id'>) }))), () => {}),
    ];
    return () => subs.forEach((u) => u());
  }, [user, isAdmin]);

  const gmvKES = useMemo(() => orders.reduce((s, o) => s + o.totalKES, 0), [orders]);
  const totalCommissionKES = useMemo(
    () =>
      commissions.length > 0
        ? commissions.reduce((s, c) => s + (c.status === 'refunded' ? 0 : c.commissionAmountKES), 0)
        : suborders.reduce((s, o) => s + o.commissionKES, 0),
    [commissions, suborders]
  );
  const liveProductIds = useMemo(() => new Set(products.map((p) => p.id)), [products]);
  const unreadAdminNotifications = useMemo(
    () => adminNotifications.filter((n) => !n.read),
    [adminNotifications]
  );

  const weeklySettlementStatements = useMemo(() => {
    const commBySubId = new Map<string, CommissionRecord>();
    for (const c of commissions) commBySubId.set(c.suborderId, c);
    const openDisputeSubIds = new Set(
      refunds
        .filter((r) => r.status === 'requested' || r.status === 'approved')
        .map((r) => r.suborderId)
    );
    return sellers.map((seller) => {
      const sellerSubs = suborders.filter((s) => s.sellerId === seller.id);
      const entries = sellerSubs.map((sub) => {
        const comm = commBySubId.get(sub.id);
        return {
          suborderId: sub.id,
          status: sub.status,
          grossProductSalesKES: Math.max(0, sub.subtotalKES - (sub.discountKES ?? 0)),
          refundedKES: comm?.refundedAmountKES ?? sub.refundedAmountKES ?? 0,
          commissionRate: comm?.ratePercent ?? sub.commissionRate,
          commissionKES: comm ? comm.commissionAmountKES : sub.commissionKES,
          sellerEarningKES: comm ? comm.sellerEarningKES : sub.sellerEarningKES,
          commissionStatus: comm?.status,
          hasOpenDispute: openDisputeSubIds.has(sub.id),
        };
      });
      const paidPayouts = payouts
        .filter((p) => p.sellerId === seller.id && p.status === 'paid')
        .map((p) => p.amountKES);
      const summary = computeWeeklySettlementStatement({
        entries,
        settledOrActivePayoutsKES: paidPayouts,
        settlementDay: settings.settlementDay || DEFAULT_SETTLEMENT_DAY,
      });
      return { seller, summary };
    });
  }, [sellers, suborders, commissions, refunds, payouts, settings.settlementDay]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) =>
      `${l.action} ${l.targetCollection} ${l.targetId} ${l.actorEmail || ''} ${l.details || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [auditLogs, auditSearch]);

  const globalSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return { modules: [], records: [] as Array<{ label: string; sub: string; page: AdminPageId }> };
    const modules = visibleNavItems.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
    const records: Array<{ label: string; sub: string; page: AdminPageId }> = [];

    if (hasPermission('orders')) {
      for (const o of orders) {
        if (`${o.orderNumber} ${o.customerName} ${o.deliveryCounty}`.toLowerCase().includes(q)) {
          records.push({ label: `Order ${o.orderNumber}`, sub: `${o.customerName} · ${formatKES(o.totalKES)}`, page: 'orders' });
          if (records.length >= 4) break;
        }
      }
    }
    if (hasPermission('products')) {
      for (const p of products) {
        if (`${p.name} ${p.sku}`.toLowerCase().includes(q)) {
          records.push({ label: p.name, sub: `SKU ${p.sku} · ${formatKES(p.priceKES)}`, page: 'products' });
          if (records.length >= 7) break;
        }
      }
    }
    if (hasPermission('sellers')) {
      for (const s of sellers) {
        if (`${s.storeName} ${s.fullName}`.toLowerCase().includes(q)) {
          records.push({ label: s.storeName, sub: `Seller · ${s.status}`, page: 'sellers' });
          if (records.length >= 10) break;
        }
      }
    }
    if (hasPermission('users')) {
      for (const u of users) {
        if (`${u.displayName} ${u.email}`.toLowerCase().includes(q)) {
          records.push({ label: u.displayName || maskEmail(u.email), sub: `User · ${u.role}`, page: 'users' });
          if (records.length >= 12) break;
        }
      }
    }
    return { modules: modules.slice(0, 5), records };
  }, [globalSearch, visibleNavItems, hasPermission, orders, products, sellers, users]);

  // Guard strictly AFTER all hooks
  if (!user || !isAdmin) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[6px] p-6 space-y-2">
          <ShieldAlert className="w-10 h-10 text-red-600 dark:text-red-400 mx-auto" />
          <h1 className="text-lg font-bold text-[#1D2327] dark:text-white">Administrator Access Required</h1>
          <p className="text-[13px] text-[#646970] dark:text-[#A0A5AA]">
            This console is strictly restricted to verified Bonlee administrators and support operators.
          </p>
        </div>
      </div>
    );
  }

  const logAudit: AdminAuditFn = async (
    action,
    targetCollection,
    targetId,
    details,
    previousValue,
    newValue
  ) => {
    try {
      const payload: Record<string, unknown> = {
        actorId: user.uid,
        actorEmail: user.email || '',
        action,
        targetCollection,
        targetId,
        details: details.slice(0, 480),
        deviceInfo: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : 'web',
        createdAt: serverTimestamp(),
      };
      if (previousValue !== undefined && previousValue !== '') {
        payload.previousValue = previousValue.slice(0, 950);
      }
      if (newValue !== undefined && newValue !== '') {
        payload.newValue = newValue.slice(0, 950);
      }
      await addDoc(collection(db, 'auditLogs'), payload);
    } catch {
      // non-blocking
    }
  };

  const resolveNotifTargetPage = (entityType: AdminNotification['entityType']): AdminPageId => {
    if (entityType === 'logistics') return hasPermission('logistics') ? 'logistics' : 'overview';
    if (entityType === 'brand') return hasPermission('promotions') ? 'promotions' : 'sellers';
    if (entityType === 'courier' || entityType === 'order') return hasPermission('orders') ? 'orders' : 'overview';
    if (entityType === 'support') return hasPermission('orders') ? 'orders' : 'overview';
    if (entityType === 'document_update' || entityType === 'verification' || entityType === 'seller') {
      return hasPermission('sellers') ? 'sellers' : 'overview';
    }
    return 'overview';
  };

  const handleMarkAllAdminNotifsRead = async () => {
    if (unreadAdminNotifications.length === 0) return;
    const ok = await confirmAction({
      title: 'Mark All Notifications Read',
      message: `Mark ${unreadAdminNotifications.length} unread administrator notifications as read?`,
      confirmLabel: 'Mark Read',
    });
    if (!ok) return;
    try {
      const batch = writeBatch(db);
      for (const n of unreadAdminNotifications.slice(0, 50)) {
        batch.update(doc(db, 'adminNotifications', n.id), { read: true });
      }
      await batch.commit();
      showToast('Marked all admin alerts read');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'adminNotifications');
    }
  };

  const getSellerWithdrawableKES = (sellerId: string) => {
    const commBySubId = new Map<string, CommissionRecord>();
    for (const c of commissions) commBySubId.set(c.suborderId, c);
    const openDisputeSubIds = new Set(
      refunds
        .filter((r) => r.status === 'requested' || r.status === 'approved')
        .map((r) => r.suborderId)
    );
    const entries = suborders
      .filter((s) => s.sellerId === sellerId)
      .map((sub) => {
        const comm = commBySubId.get(sub.id);
        return {
          suborderId: sub.id,
          status: sub.status,
          grossProductSalesKES: Math.max(0, sub.subtotalKES - (sub.discountKES ?? 0)),
          refundedKES: comm?.refundedAmountKES ?? sub.refundedAmountKES ?? 0,
          commissionRate: comm?.ratePercent ?? sub.commissionRate,
          commissionKES: comm ? comm.commissionAmountKES : sub.commissionKES,
          sellerEarningKES: comm ? comm.sellerEarningKES : sub.sellerEarningKES,
          commissionStatus: comm?.status,
          hasOpenDispute: openDisputeSubIds.has(sub.id),
        };
      });
    const alreadyPaid = payouts
      .filter((p) => p.sellerId === sellerId && p.status === 'paid')
      .map((p) => p.amountKES);
    return computeWeeklySettlementStatement({
      entries,
      settledOrActivePayoutsKES: alreadyPaid,
      settlementDay: settings.settlementDay || DEFAULT_SETTLEMENT_DAY,
    }).withdrawableNetEarningsKES;
  };

  const handleExportCsv = () => {
    const header = 'OrderNumber,Customer,County,TotalKES,PaymentMethod,PaymentStatus,OrderStatus\n';
    const rows = orders
      .map((o) =>
        [o.orderNumber, `"${o.customerName}"`, o.deliveryCounty, o.totalKES, o.paymentMethod, o.paymentStatus, o.status].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adbay-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Orders CSV report exported');
  };

  const handleExportSettlementsCsv = () => {
    const header = 'Seller,SettlementDay,EligibleOrders,DisputedOrders,EligibleProductSalesKES,CommissionKES,RefundsAdjustmentsKES,DisputedWithheldKES,NetSellerEarningsKES,AlreadyPaidKES,WithdrawableBalanceKES\n';
    const rows = weeklySettlementStatements
      .map(({ seller, summary }) =>
        [
          `"${seller.storeName}"`,
          summary.settlementDay,
          summary.eligibleOrderCount,
          summary.disputedOrderCount,
          summary.eligibleProductSalesKES,
          summary.marketplaceCommissionKES,
          summary.refundsAndAdjustmentsKES,
          summary.withheldDisputedEarningsKES,
          summary.netSellerEarningsKES,
          summary.alreadySettledOrPendingPayoutsKES,
          summary.withdrawableNetEarningsKES,
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adbay-weekly-settlements-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Weekly settlement & commission CSV exported');
  };

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    navigate('/');
  };

  const actorRoleLabel = isSuperAdmin
    ? 'Super Admin'
    : SYSTEM_ROLE_LABELS[userProfile?.role || ''] || userProfile?.role || 'Operator';

  const wpInput =
    'w-full h-[34px] px-2.5 bg-white dark:bg-[#1E1E1E] border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] text-[13px] text-[#1D2327] dark:text-white placeholder-[#646970] focus:outline-none focus:border-[#1DB954]';

  const renderSidebarNav = (collapsed: boolean, isMobile = false) => (
    <nav aria-label="Administration menu" className={isMobile ? 'py-1.5 flex flex-col gap-[4px]' : 'py-2 space-y-1'}>
      {NAV_GROUPS.map((groupName) => {
        const items = visibleNavItems.filter((i) => i.group === groupName);
        if (items.length === 0) return null;

        if (collapsed) {
          return (
            <div key={groupName} className="px-1.5 py-1 border-b border-[#DCDCDE] dark:border-white/10 last:border-b-0 space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => selectPage(item.id)}
                    className={`w-full h-9 rounded-[7px] flex items-center justify-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#171717] dark:bg-[#262626] ring-1 ring-[#9DFC03] shadow-2xs'
                        : 'hover:bg-white dark:hover:bg-[#242424]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-[#9DFC03]' : item.iconColor}`} />
                  </button>
                );
              })}
            </div>
          );
        }

        const isGroupOpen = openGroup === groupName || items.some((i) => i.id === tab);
        return (
          <div key={groupName} className="border-b border-[#D4D9D1] dark:border-white/10 last:border-b-0 pb-1">
            <button
              type="button"
              onClick={() => setOpenGroup((prev) => (prev === groupName ? null : groupName))}
              className="w-full px-3 py-1.5 flex items-center justify-between text-[10.5px] font-bold tracking-wider uppercase text-[#666666] dark:text-[#A3A3A3] hover:text-[#171717] dark:hover:text-white cursor-pointer"
            >
              <span className="truncate">{groupName}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  isGroupOpen ? 'rotate-0' : '-rotate-90'
                }`}
              />
            </button>
            {isGroupOpen && (
              <div className={isMobile ? 'px-1.5 flex flex-col gap-[4px]' : 'px-1.5 space-y-0.5'}>
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectPage(item.id)}
                      className={`w-full ${
                        isMobile
                          ? 'h-[36px] min-h-[36px] py-[8px] px-[12px] text-[13px]'
                          : 'h-[35px] px-2.5 text-[12.5px]'
                      } rounded-[7px] flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#171717] dark:bg-[#262626] text-white font-bold border-l-[3px] border-[#9DFC03] shadow-xs'
                          : 'border-l-[3px] border-transparent text-[#171717] dark:text-[#D4D4D4] hover:bg-white dark:hover:bg-[#242424] hover:text-[#171717] dark:hover:text-white font-medium'
                      }`}
                    >
                      <Icon
                        className={`${isMobile ? 'w-[18px] h-[18px]' : 'w-4 h-4'} shrink-0 ${
                          active ? 'text-[#9DFC03]' : item.iconColor
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#121212] text-[#1D2327] dark:text-white">
      <SeoHead
        title={`${activeNavItem.label} | Bonlee Admin`}
        description="WordPress-inspired administration console for Bonlee."
      />

      {/* TOP ADMINISTRATION BAR */}
      <header
        ref={topBarRef}
        className="h-[58px] sticky top-0 z-40 bg-white dark:bg-[#141414] border-b border-[#E5E8E3] dark:border-white/10 px-3 sm:px-5 flex items-center justify-between gap-3 shadow-2xs"
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden w-9 h-9 rounded-[8px] border border-[#171717]/70 dark:border-white/25 bg-[#F3F5F2] dark:bg-[#222222] flex items-center justify-center text-[#171717] dark:text-white hover:bg-[#E7EBE5] dark:hover:bg-[#2C2C2C] cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex w-8 h-8 rounded-[7px] border border-[#171717]/60 dark:border-white/25 bg-[#F3F5F2] dark:bg-[#222222] items-center justify-center text-[#171717] dark:text-white hover:bg-[#E7EBE5] dark:hover:bg-[#2C2C2C] cursor-pointer"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => selectPage('overview')}
            className="flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <span className="font-display font-black text-[20px] sm:text-[22px] tracking-tight text-[#171717] dark:text-white leading-none">
              Bonlee
            </span>
            <KenyaFlagIcon className="w-[17px] h-[17px] sm:w-[18px] sm:h-[18px] shrink-0 translate-y-[1px]" />
          </button>

          <span className="hidden sm:inline-block h-5 w-px bg-[#171717]/20 dark:bg-white/20 mx-0.5 shrink-0" />
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#171717] text-[#9DFC03] text-[11px] font-bold whitespace-nowrap shrink-0 dark:bg-[#9DFC03]/15 dark:border dark:border-[#9DFC03]/30">
            Admin Console
          </span>

          <span className="hidden md:inline text-[#171717]/25 dark:text-white/20">/</span>
          <span className="text-[13px] font-semibold text-[#666666] dark:text-[#A3A3A3] truncate">
            {activeNavItem.label}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Global Search */}
          <div className="relative hidden sm:block">
            <Search className="w-3.5 h-3.5 text-[#646970] dark:text-[#8C8F94] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={globalSearch}
              onFocus={() => {
                setSearchOpen(true);
                setNotifOpen(false);
                setProfileOpen(false);
              }}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Jump to page or record..."
              className="w-44 md:w-64 h-[32px] pl-8 pr-2.5 text-[12.5px] bg-[#F6F7F7] dark:bg-[#222222] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[#1D2327] dark:text-white placeholder-[#646970] focus:outline-none focus:border-[#1DB954]"
            />
            {searchOpen && globalSearch.trim() && (
              <div className="absolute right-0 mt-1.5 w-80 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] shadow-lg overflow-hidden z-50">
                {globalSearchResults.modules.length === 0 && globalSearchResults.records.length === 0 ? (
                  <p className="p-3 text-[12.5px] text-[#646970] dark:text-[#A0A5AA]">
                    No matching modules or records.
                  </p>
                ) : (
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#EAEAEA] dark:divide-white/10">
                    {globalSearchResults.modules.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          selectPage(m.id);
                          setGlobalSearch('');
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-[#F6F7F7] dark:hover:bg-[#262626] flex items-center justify-between text-[12.5px] cursor-pointer"
                      >
                        <span className="font-semibold text-[#1D2327] dark:text-white">{m.label}</span>
                        <span className="text-[11px] text-[#646970] dark:text-[#A0A5AA]">{m.group}</span>
                      </button>
                    ))}
                    {globalSearchResults.records.map((rec, idx) => (
                      <button
                        key={`${rec.page}-${idx}`}
                        type="button"
                        onClick={() => {
                          selectPage(rec.page);
                          setGlobalSearch('');
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-[#F6F7F7] dark:hover:bg-[#262626] cursor-pointer"
                      >
                        <div className="text-[12.5px] font-medium text-[#1D2327] dark:text-white truncate">{rec.label}</div>
                        <div className="text-[11px] text-[#646970] dark:text-[#A0A5AA] truncate">{rec.sub}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Notifications Bell */}
          <div className="relative">
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => {
                setNotifOpen((v) => !v);
                setProfileOpen(false);
                setSearchOpen(false);
              }}
              className="relative w-8 h-8 rounded-[4px] border border-[#C3C4C7] dark:border-white/15 bg-white dark:bg-[#1E1E1E] flex items-center justify-center text-[#50575E] dark:text-[#D4D4D4] hover:text-[#1D2327] dark:hover:text-white cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadAdminNotifications.length > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadAdminNotifications.length > 9 ? '9+' : unreadAdminNotifications.length}
                </span>
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-1.5 w-80 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] shadow-lg overflow-hidden z-50">
                <div className="px-3 py-2 bg-[#F6F7F7] dark:bg-[#252526] border-b border-[#C3C4C7] dark:border-white/10 flex items-center justify-between">
                  <span className="text-[12.5px] font-bold">
                    Notifications ({unreadAdminNotifications.length})
                  </span>
                  {unreadAdminNotifications.length > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllAdminNotifsRead}
                      className="text-[11.5px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark read</span>
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#EAEAEA] dark:divide-white/10">
                  {adminNotifications.length === 0 ? (
                    <p className="p-4 text-[12.5px] text-[#646970] dark:text-[#A0A5AA] text-center">
                      No admin notifications yet.
                    </p>
                  ) : (
                    adminNotifications.slice(0, 12).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={async () => {
                          if (!n.read) {
                            await updateDoc(doc(db, 'adminNotifications', n.id), { read: true }).catch(() => {});
                          }
                          setNotifOpen(false);
                          selectPage(resolveNotifTargetPage(n.entityType));
                        }}
                        className={`w-full px-3 py-2.5 text-left hover:bg-[#F6F7F7] dark:hover:bg-[#262626] cursor-pointer ${
                          !n.read ? 'bg-[#F0FDF4] dark:bg-[#1DB954]/10' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold text-[#1D2327] dark:text-white truncate">{n.title}</span>
                          <span className="text-[11px] text-[#646970] dark:text-[#A0A5AA] shrink-0">{formatTimestamp(n.createdAt)}</span>
                        </div>
                        <p className="text-[12px] text-[#646970] dark:text-[#A0A5AA] line-clamp-2 mt-0.5">{n.body}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Go to Shop Link */}
          <Link
            to="/shop"
            className="h-9 px-2.5 sm:px-3 rounded-[8px] border border-[#171717] bg-[#171717] hover:bg-[#262626] text-[12px] font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 dark:border-white/25 dark:bg-[#222222] dark:hover:bg-[#2E2E2E]"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-[#9DFC03]" />
            <span className="hidden md:inline">Go to Shop</span>
          </Link>

          {/* View Website Link */}
          <Link
            to="/"
            title="View Website"
            className="hidden xl:inline-flex h-9 px-2.5 rounded-[8px] border border-[#171717]/70 dark:border-white/25 bg-[#F3F5F2] dark:bg-[#222222] text-[12px] font-semibold text-[#171717] dark:text-white hover:bg-[#E7EBE5] dark:hover:bg-[#2C2C2C] items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Home</span>
          </Link>

          {/* Admin Profile Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((v) => !v);
                setNotifOpen(false);
                setSearchOpen(false);
              }}
              className={`h-9 pl-0.5 pr-2 rounded-full border text-[12px] font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                profileOpen
                  ? 'bg-[#171717] border-[#171717] text-white'
                  : 'border-[#171717]/70 dark:border-white/25 bg-[#F3F5F2]/70 dark:bg-[#222222] text-[#171717] dark:text-white hover:bg-[#E7EBE5] dark:hover:bg-[#2C2C2C]'
              }`}
            >
              {adminAvatarUrl || userProfile?.photoUrl || user.photoURL ? (
                <img
                  src={adminAvatarUrl || userProfile?.photoUrl || user.photoURL || ''}
                  alt={userProfile?.displayName || 'Admin avatar'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover ring-2 ring-[#9DFC03]/70 shrink-0"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-[#9DFC03] text-[#171717] text-[12px] font-extrabold flex items-center justify-center shrink-0">
                  {(userProfile?.displayName || actorRoleLabel).slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden md:inline max-w-[100px] truncate">{userProfile?.displayName || actorRoleLabel}</span>
              <ChevronDown className={`w-3.5 h-3.5 opacity-75 ${profileOpen ? 'rotate-180 text-[#9DFC03]' : ''}`} />
            </button>
            {profileOpen && (
              <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-[#1E1E1E] border border-[#E2E6E0] dark:border-white/10 rounded-[10px] shadow-2xl overflow-hidden z-50 text-[12.5px]">
                <div className="px-3.5 py-2.5 bg-[#171717] text-white space-y-2">
                  <div className="flex items-center gap-2.5">
                    {adminAvatarUrl || userProfile?.photoUrl || user.photoURL ? (
                      <img
                        src={adminAvatarUrl || userProfile?.photoUrl || user.photoURL || ''}
                        alt={userProfile?.displayName || 'Admin avatar'}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover ring-2 ring-[#9DFC03]/70 shrink-0"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-[#9DFC03] text-[#171717] text-[12px] font-extrabold flex items-center justify-center shrink-0">
                        {(userProfile?.displayName || actorRoleLabel).slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{userProfile?.displayName || 'Administrator'}</p>
                      <p className="text-[11.5px] text-white/70 truncate">{maskEmail(user.email || '')}</p>
                      <p className="text-[11px] font-bold text-[#9DFC03] mt-0.5">{actorRoleLabel}</p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#9DFC03] hover:underline cursor-pointer">
                    <ImageIcon className="w-3 h-3" />
                    <span>{uploadingAdminAvatar ? 'Uploading...' : 'Change Admin Logo / Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingAdminAvatar}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || !user?.uid) return;
                        setUploadingAdminAvatar(true);
                        try {
                          const url = await uploadMarketplaceFile(`dashboard-avatars/${user.uid}/admin`, file);
                          setStoredDashboardAvatar(user.uid, 'admin', url);
                          setAdminAvatarUrl(url);
                          showToast('Admin dashboard photo updated');
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
                        } finally {
                          setUploadingAdminAvatar(false);
                        }
                      }}
                    />
                  </label>
                </div>
                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      toggleTheme();
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#F6F7F7] dark:hover:bg-[#262626] flex items-center justify-between cursor-pointer"
                  >
                    <span>Appearance</span>
                    <span className="inline-flex items-center gap-1 text-[#646970] dark:text-[#A0A5AA]">
                      {theme === 'dark' ? <Moon className="w-3.5 h-3.5 text-indigo-400" /> : <Sun className="w-3.5 h-3.5 text-amber-500" />}
                      <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
                    </span>
                  </button>
                  <div className="w-full px-3.5 py-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-[#9DFC03]" />
                      <span>Confirm Actions</span>
                    </span>
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-[#9DFC03] text-[#171717]">
                      Always ON
                    </span>
                  </div>
                  <RoleSwitcher currentRoleId="admin" onSwitched={() => setProfileOpen(false)} />
                  {hasPermission('database') && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        selectPage('database');
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-[#F6F7F7] dark:hover:bg-[#262626] flex items-center gap-2 cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5 text-[#646970]" />
                      <span>Database Management</span>
                    </button>
                  )}
                  {hasPermission('settings') && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        selectPage('settings');
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-[#F6F7F7] dark:hover:bg-[#262626] flex items-center gap-2 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-[#646970]" />
                      <span>Settings</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-[#EAEAEA] dark:border-white/10" />
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-3.5 py-2 text-left text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center gap-2 font-medium cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Log Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* BODY: FIXED LEFT SIDEBAR + WORKSPACE */}
      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={`hidden lg:block shrink-0 bg-[#F3F5F2] dark:bg-[#1A1A1A] border-r border-[#D4D9D1] dark:border-white/10 transition-[width] duration-150 ${
            sidebarCollapsed ? 'w-[60px]' : 'w-[228px]'
          }`}
        >
          <div className="sticky top-[58px] max-h-[calc(100vh-58px)] overflow-y-auto dark-scrollbar">
            {renderSidebarNav(sidebarCollapsed)}
          </div>
        </aside>

        {/* Mobile Slide-over Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 w-[256px] max-w-[82vw] h-full bg-[#F3F5F2] dark:bg-[#1A1A1A] border-r border-[#D4D9D1] dark:border-white/10 flex flex-col">
              <div className="h-[58px] px-3.5 bg-white dark:bg-[#141414] border-b border-[#D4D9D1] dark:border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-black text-[18px] text-[#171717] dark:text-white">Bonlee</span>
                  <KenyaFlagIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="ml-1 rounded bg-[#171717] px-1.5 py-0.5 text-[10px] font-bold text-[#9DFC03]">Admin</span>
                </div>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-8 h-8 rounded-[6px] border border-[#171717]/40 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto dark-scrollbar">{renderSidebarNav(false, true)}</div>
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-5 bg-white dark:bg-[#121212]">
          <div className="max-w-[1360px] mx-auto space-y-5">
            {/* 1. DASHBOARD HOMEPAGE */}
            {tab === 'overview' && hasPermission('overview') && (
              <div className="space-y-5">
                <WpPageHeader
                  title="Dashboard"
                  description={`Welcome back, ${userProfile?.displayName || actorRoleLabel}. Select a module from the menu to manage database records.`}
                  secondaryActions={
                    isSuperAdmin ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: 'Sync Default Catalog',
                            message: 'Synchronize default categories, brands, and catalog items?',
                            confirmLabel: 'Sync Catalog',
                          });
                          if (!ok) return;
                          await seedCatalogNow();
                        }}
                        title="Re-adds default categories, brands, and sample catalog items if missing"
                        className="h-[34px] px-3 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[12.5px] font-medium hover:bg-[#F6F7F7] dark:hover:bg-[#262626] cursor-pointer"
                      >
                        Sync Default Catalog
                      </button>
                    ) : undefined
                  }
                />

                <BonleeAdminEscrowPanel
                  suborders={suborders}
                  sellers={sellers}
                  products={products}
                  buyersCount={users.filter((u) => !(Array.isArray(u.roles) && u.roles.includes('super_admin'))).length}
                  refunds={refunds}
                  payouts={payouts}
                  onNavigateTab={(tabId) => setTabState(tabId as AdminPageId)}
                />

                {/* Summary Indicators */}
                <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-[10px]">
                  {(() => {
                    const totalRevenueKES = orders
                      .filter((o) => o.status !== 'cancelled')
                      .reduce((sum, o) => sum + (Number(o.totalKES) || 0), 0);
                    const pendingSellers = sellers.filter((s) => s.status === 'pending').length;
                    const customerCount = users.filter((u) => {
                      const roles = Array.isArray(u.roles) ? u.roles : [u.role];
                      return roles.includes('customer');
                    }).length;
                    const sellerUserCount = users.filter((u) => {
                      const roles = Array.isArray(u.roles) ? u.roles : [u.role];
                      return roles.includes('seller');
                    }).length;
                    return [
                      {
                        label: 'Total Orders',
                        value: orders.length.toLocaleString(),
                        sub: `${orders.filter((o) => o.status === 'pending').length} pending`,
                        target: 'orders' as AdminPageId,
                      },
                      {
                        label: 'Gross Revenue',
                        value: formatKES(totalRevenueKES),
                        sub: 'Non-cancelled orders',
                        target: 'payments' as AdminPageId,
                      },
                      {
                        label: 'Pending Approvals',
                        value: pendingSellers.toLocaleString(),
                        sub: 'Sellers awaiting KYC',
                        target: 'sellers' as AdminPageId,
                      },
                      {
                        label: 'Total Products',
                        value: products.length.toLocaleString(),
                        sub: `${categories.filter((c) => !c.parentId).length} top categories`,
                        target: 'products' as AdminPageId,
                      },
                      {
                        label: 'Registered Users',
                        value: users.length.toLocaleString(),
                        sub: `${customerCount} Buyers · ${sellerUserCount} Sellers`,
                        target: 'users' as AdminPageId,
                      },
                      {
                        label: 'Total Sellers',
                        value: sellers.length.toLocaleString(),
                        sub: `${sellers.filter((s) => s.status === 'approved').length} approved`,
                        target: 'sellers' as AdminPageId,
                      },
                    ];
                  })().map((stat) => (
                    <button
                      key={stat.label}
                      type="button"
                      onClick={() => {
                        const navTarget = visibleNavItems.find((i) => i.id === stat.target);
                        if (navTarget) selectPage(stat.target);
                      }}
                      className="text-left bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 hover:border-[#1DB954] rounded-[6px] p-3 transition-colors cursor-pointer"
                    >
                      <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">{stat.label}</div>
                      <div className="text-[19px] font-bold text-[#1D2327] dark:text-white tabular-nums mt-0.5 truncate">
                        {stat.value}
                      </div>
                      <div className="text-[10.5px] text-[#646970] dark:text-[#8E8E8E] mt-0.5 truncate">
                        {stat.sub}
                      </div>
                    </button>
                  ))}
                </div>

                {/* 3 Compact Recent Tables */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Recent Orders */}
                  <section className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-[#F6F7F7] dark:bg-[#222222] border-b border-[#C3C4C7] dark:border-white/10 flex items-center justify-between">
                      <h2 className="text-[14px] font-bold text-[#1D2327] dark:text-white">Recent Orders</h2>
                      {hasPermission('orders') && (
                        <button
                          type="button"
                          onClick={() => selectPage('orders')}
                          className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline cursor-pointer"
                        >
                          View all
                        </button>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[13px] border-collapse">
                        <thead>
                          <tr className="border-b border-[#EAEAEA] dark:border-white/10 text-[12px] text-[#646970] dark:text-[#A0A5AA]">
                            <th className="px-3.5 py-2 font-semibold">Order #</th>
                            <th className="px-3.5 py-2 font-semibold">Customer</th>
                            <th className="px-3.5 py-2 font-semibold text-right">Total</th>
                            <th className="px-3.5 py-2 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EAEAEA] dark:divide-white/10">
                          {orders.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="px-3.5 py-5 text-center text-[#646970] dark:text-[#A0A5AA]">
                                No orders recorded yet.
                              </td>
                            </tr>
                          ) : (
                            orders.slice(0, 5).map((o) => (
                              <tr key={o.id} className="hover:bg-[#F9FAFA] dark:hover:bg-[#202020]">
                                <td className="px-3.5 py-2 font-mono font-semibold text-[12.5px]">{o.orderNumber}</td>
                                <td className="px-3.5 py-2 truncate max-w-[140px]">{o.customerName}</td>
                                <td className="px-3.5 py-2 text-right tabular-nums font-medium">{formatKES(o.totalKES)}</td>
                                <td className="px-3.5 py-2"><WpStatusText status={o.status} /></td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Recent Seller Applications */}
                  <section className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-[#F6F7F7] dark:bg-[#222222] border-b border-[#C3C4C7] dark:border-white/10 flex items-center justify-between">
                      <h2 className="text-[14px] font-bold text-[#1D2327] dark:text-white">Recent Seller Applications</h2>
                      {hasPermission('sellers') && (
                        <button
                          type="button"
                          onClick={() => selectPage('sellers')}
                          className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline cursor-pointer"
                        >
                          View all
                        </button>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[13px] border-collapse">
                        <thead>
                          <tr className="border-b border-[#EAEAEA] dark:border-white/10 text-[12px] text-[#646970] dark:text-[#A0A5AA]">
                            <th className="px-3.5 py-2 font-semibold">Store</th>
                            <th className="px-3.5 py-2 font-semibold">Owner</th>
                            <th className="px-3.5 py-2 font-semibold">Location</th>
                            <th className="px-3.5 py-2 font-semibold">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EAEAEA] dark:divide-white/10">
                          {sellers.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="px-3.5 py-5 text-center text-[#646970] dark:text-[#A0A5AA]">
                                No seller applications yet.
                              </td>
                            </tr>
                          ) : (
                            sellers.slice(0, 5).map((s) => (
                              <tr key={s.id} className="hover:bg-[#F9FAFA] dark:hover:bg-[#202020]">
                                <td className="px-3.5 py-2 font-semibold truncate max-w-[140px]">{s.storeName}</td>
                                <td className="px-3.5 py-2 truncate max-w-[120px]">{s.fullName}</td>
                                <td className="px-3.5 py-2 truncate max-w-[110px] text-[#646970] dark:text-[#A0A5AA]">{s.location}</td>
                                <td className="px-3.5 py-2"><WpStatusText status={s.status} /></td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                {/* Recent Activity */}
                <section className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-[#F6F7F7] dark:bg-[#222222] border-b border-[#C3C4C7] dark:border-white/10 flex items-center justify-between">
                    <h2 className="text-[14px] font-bold text-[#1D2327] dark:text-white">Recent Activity</h2>
                    {hasPermission('audit') && (
                      <button
                        type="button"
                        onClick={() => selectPage('audit')}
                        className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline cursor-pointer"
                      >
                        View all
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13px] border-collapse">
                      <thead>
                        <tr className="border-b border-[#EAEAEA] dark:border-white/10 text-[12px] text-[#646970] dark:text-[#A0A5AA]">
                          <th className="px-3.5 py-2 font-semibold">Action</th>
                          <th className="px-3.5 py-2 font-semibold">Details</th>
                          <th className="px-3.5 py-2 font-semibold">Actor</th>
                          <th className="px-3.5 py-2 font-semibold text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EAEAEA] dark:divide-white/10">
                        {auditLogs.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-3.5 py-5 text-center text-[#646970] dark:text-[#A0A5AA]">
                              No activity log entries recorded yet.
                            </td>
                          </tr>
                        ) : (
                          auditLogs.slice(0, 6).map((l) => (
                            <tr key={l.id} className="hover:bg-[#F9FAFA] dark:hover:bg-[#202020]">
                              <td className="px-3.5 py-2 font-mono text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] whitespace-nowrap">
                                {l.action}
                              </td>
                              <td className="px-3.5 py-2 truncate max-w-[340px]">{l.details}</td>
                              <td className="px-3.5 py-2 text-[#646970] dark:text-[#A0A5AA] whitespace-nowrap">
                                {l.actorEmail ? maskEmail(l.actorEmail) : l.actorId}
                              </td>
                              <td className="px-3.5 py-2 text-right text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums whitespace-nowrap">
                                {formatTimestamp(l.createdAt)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>
            )}

            {/* 2. ACTIVITY LOG */}
            {tab === 'audit' && hasPermission('audit') && (
              <div className="space-y-4">
                <WpPageHeader
                  title="Activity Log"
                  description="Immutable trail of administrative actions, KYC decisions, database edits, and system updates."
                />
                <WpDataTable
                  rows={filteredAuditLogs}
                  getRowId={(l) => l.id}
                  searchValue={auditSearch}
                  onSearchChange={setAuditSearch}
                  searchPlaceholder="Search action, collection, actor, details..."
                  columns={[
                    {
                      key: 'action',
                      label: 'Action',
                      sortValue: (l) => l.action,
                      render: (l) => (
                        <div>
                          <div className="font-mono text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954]">{l.action}</div>
                          <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] font-mono">
                            {l.targetCollection}/{l.targetId}
                          </div>
                        </div>
                      ),
                    },
                    {
                      key: 'details',
                      label: 'Details',
                      render: (l) => <span className="line-clamp-2 max-w-[360px]">{l.details}</span>,
                    },
                    {
                      key: 'actor',
                      label: 'Actor',
                      sortValue: (l) => l.actorEmail || l.actorId,
                      render: (l) => (
                        <span className="text-[12.5px] text-[#50575E] dark:text-[#D4D4D4]">
                          {l.actorEmail ? maskEmail(l.actorEmail) : l.actorId}
                        </span>
                      ),
                    },
                    {
                      key: 'time',
                      label: 'Timestamp',
                      render: (l) => (
                        <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums whitespace-nowrap">
                          {formatTimestamp(l.createdAt)}
                        </span>
                      ),
                    },
                  ]}
                  renderRowActions={(l) => (
                    <button
                      type="button"
                      onClick={() => setInspectAudit(l)}
                      className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium cursor-pointer"
                    >
                      Inspect
                    </button>
                  )}
                />
                <WpDetailModal
                  open={Boolean(inspectAudit)}
                  title={inspectAudit ? `Audit Event: ${inspectAudit.action}` : 'Audit Event'}
                  subtitle={inspectAudit ? `${inspectAudit.targetCollection}/${inspectAudit.targetId}` : undefined}
                  onClose={() => setInspectAudit(null)}
                >
                  {inspectAudit && (
                    <div className="space-y-2.5 text-[12.5px]">
                      <p><strong>Actor:</strong> {inspectAudit.actorEmail ? maskEmail(inspectAudit.actorEmail) : inspectAudit.actorId}</p>
                      <p><strong>Details:</strong> {inspectAudit.details}</p>
                      {(inspectAudit.previousValue || inspectAudit.newValue) && (
                        <p>
                          <strong>Change:</strong> {inspectAudit.previousValue || 'none'} → {inspectAudit.newValue || 'none'}
                        </p>
                      )}
                      {inspectAudit.deviceInfo && (
                        <p className="text-[#646970] dark:text-[#A0A5AA]">
                          <strong>Device:</strong> {inspectAudit.deviceInfo}
                        </p>
                      )}
                    </div>
                  )}
                </WpDetailModal>
              </div>
            )}

            {/* 3. USERS (+ ROLES SUB-TAB) */}
            {tab === 'users' && hasPermission('users') && (
              <WpUsersPage
                users={users}
                roles={roles}
                actorUid={user.uid}
                actorIsSuperAdmin={isSuperAdmin}
                canCreate={hasPermission('users', 'create')}
                canEdit={hasPermission('users', 'edit')}
                canDelete={hasPermission('users', 'delete')}
                canManage={hasPermission('users', 'manage')}
                canViewRoles={hasPermission('roles')}
                canCreateRoles={hasPermission('roles', 'create')}
                canEditRoles={hasPermission('roles', 'edit')}
                canDeleteRoles={hasPermission('roles', 'delete')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 4. SELLERS */}
            {tab === 'sellers' && hasPermission('sellers') && (
              <WpSellersPage
                sellers={sellers}
                stores={stores}
                products={products}
                defaultCommissionRate={settings.defaultCommissionRate}
                canEdit={hasPermission('sellers', 'edit')}
                canApprove={hasPermission('sellers', 'approve')}
                canDelete={hasPermission('sellers', 'delete')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 4B. PARTNER APPLICATIONS (ADMIN-ONLY REGISTRATION QUEUE) */}
            {tab === 'partner_applications' && (hasPermission('sellers') || hasPermission('logistics')) && (
              <div className="space-y-4">
                <WpPageHeader
                  title="Partner Applications"
                  description="Review submitted Seller, Courier, and Logistics Partner applications. Only administrators can approve and register partner accounts."
                />
                <WpDataTable
                  rows={
                    partnerAppSearch.trim()
                      ? partnerApps.filter((a) =>
                          [a.businessName, a.applicantName, a.county, a.town, a.category, a.orgType, a.status]
                            .join(' ')
                            .toLowerCase()
                            .includes(partnerAppSearch.trim().toLowerCase())
                        )
                      : partnerApps
                  }
                  getRowId={(a) => a.id}
                  searchValue={partnerAppSearch}
                  onSearchChange={setPartnerAppSearch}
                  searchPlaceholder="Search applicant, business, county..."
                  columns={[
                    {
                      key: 'business',
                      label: 'Applicant / Business',
                      sortValue: (a) => a.businessName,
                      render: (a) => (
                        <div>
                          <div className="font-semibold text-[#1D2327] dark:text-white">{a.businessName}</div>
                          <div className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
                            {a.applicantName} · {maskEmail(a.applicantEmail)}
                          </div>
                        </div>
                      ),
                    },
                    {
                      key: 'category',
                      label: 'Category',
                      sortValue: (a) => a.category,
                      render: (a) => (
                        <div>
                          <div className="font-medium capitalize">
                            {a.category.replace('_', ' ')}
                          </div>
                          <div className="text-[11px] text-[#646970] dark:text-[#A0A5AA]">
                            {a.orgType.replace(/_/g, ' ')}
                          </div>
                        </div>
                      ),
                    },
                    {
                      key: 'location',
                      label: 'Location & Phone',
                      render: (a) => (
                        <div className="text-[12px]">
                          <div>{a.town}, {a.county}</div>
                          <div className="text-[#646970] dark:text-[#A0A5AA]">{a.phone}</div>
                        </div>
                      ),
                    },
                    {
                      key: 'docs',
                      label: 'Documents',
                      render: (a) =>
                        a.documentUrls && a.documentUrls.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {a.documentUrls.slice(0, 3).map((url, idx) => (
                              <a
                                key={`${a.id}-doc-${idx}`}
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] text-[#15803D] dark:text-[#9DFC03] underline font-medium"
                              >
                                Doc {idx + 1}
                              </a>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">None</span>
                        ),
                    },
                    {
                      key: 'status',
                      label: 'Status',
                      sortValue: (a) => a.status,
                      render: (a) => <WpStatusText status={a.status} />,
                    },
                    {
                      key: 'submitted',
                      label: 'Submitted',
                      render: (a) => (
                        <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums whitespace-nowrap">
                          {formatTimestamp(a.createdAt)}
                        </span>
                      ),
                    },
                  ]}
                  renderRowActions={(a) =>
                    a.status === 'pending' ? (
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={processingAppId === a.id}
                          onClick={async () => {
                            const ok = await confirmAction({
                              title: 'Approve & Register Partner',
                              message: `Register "${a.businessName}" as an approved ${a.category.replace('_', ' ')} partner?`,
                              confirmLabel: 'Approve & Register',
                            });
                            if (!ok) return;
                            setProcessingAppId(a.id);
                            try {
                              const { entityId } = await approveAndRegisterPartnerApplication({
                                app: a,
                                adminUid: user.uid,
                              });
                              await logAudit(
                                'partner.register_approved',
                                'partner_applications',
                                a.id,
                                `Approved & registered ${a.businessName} (${a.orgType}) -> ${entityId}`
                              );
                              showToast(`${a.businessName} registered as an approved partner.`);
                            } catch (err) {
                              showToast(
                                err instanceof Error ? err.message : 'Unable to register partner.',
                                'error'
                              );
                            } finally {
                              setProcessingAppId(null);
                            }
                          }}
                          className="text-[12px] font-semibold text-[#15803D] dark:text-[#9DFC03] hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          Approve &amp; Register
                        </button>
                        <button
                          type="button"
                          disabled={processingAppId === a.id}
                          onClick={async () => {
                            const ok = await confirmAction({
                              title: 'Reject Partner Application',
                              message: `Reject "${a.businessName}" application?`,
                              confirmLabel: 'Reject',
                              destructive: true,
                            });
                            if (!ok) return;
                            setProcessingAppId(a.id);
                            try {
                              await rejectPartnerApplication({
                                applicationId: a.id,
                                adminUid: user.uid,
                              });
                              await logAudit(
                                'partner.application_rejected',
                                'partner_applications',
                                a.id,
                                `Rejected application for ${a.businessName}`
                              );
                              showToast(`Rejected application for ${a.businessName}.`, 'info');
                            } catch (err) {
                              showToast(
                                err instanceof Error ? err.message : 'Unable to reject application.',
                                'error'
                              );
                            } finally {
                              setProcessingAppId(null);
                            }
                          }}
                          className="text-[12px] font-semibold text-red-600 dark:text-red-400 hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
                        {a.status === 'approved' ? 'Registered' : 'Reviewed'}
                      </span>
                    )
                  }
                />
              </div>
            )}

            {/* 5. STORES */}
            {tab === 'stores' && hasPermission('stores') && (
              <WpStoresPage
                stores={stores}
                sellers={sellers}
                users={users}
                defaultCommissionRate={settings.defaultCommissionRate}
                canCreate={hasPermission('stores', 'create')}
                canEdit={hasPermission('stores', 'edit')}
                canApprove={hasPermission('stores', 'approve')}
                canDelete={hasPermission('stores', 'delete')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 6. PRODUCTS */}
            {tab === 'products' && hasPermission('products') && (
              <WpProductsPage
                products={products}
                categories={categories}
                brands={brands}
                sellers={sellers}
                stores={stores}
                actorUid={user.uid}
                canCreate={hasPermission('products', 'create')}
                canEdit={hasPermission('products', 'edit')}
                canApprove={hasPermission('products', 'approve')}
                canDelete={hasPermission('products', 'delete')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 7. CATEGORIES */}
            {tab === 'categories' && hasPermission('categories') && (
              <WpCategoriesPage
                mode="categories"
                categories={categories}
                products={products}
                canCreate={hasPermission('categories', 'create')}
                canEdit={hasPermission('categories', 'edit')}
                canDelete={hasPermission('categories', 'delete')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 8. SUBCATEGORIES */}
            {tab === 'subcategories' && hasPermission('subcategories') && (
              <WpCategoriesPage
                mode="subcategories"
                categories={categories}
                products={products}
                canCreate={hasPermission('subcategories', 'create')}
                canEdit={hasPermission('subcategories', 'edit')}
                canDelete={hasPermission('subcategories', 'delete')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 9. ORDERS (+ SUPPORT SUB-TAB) */}
            {tab === 'orders' && hasPermission('orders') && (
              <WpOrdersPage
                orders={orders}
                suborders={suborders}
                tickets={tickets}
                reviews={reviews}
                sellerReviews={sellerReviews}
                liveProductIds={liveProductIds}
                actorUid={user.uid}
                actorEmail={user.email || 'admin@bonlee.co.ke'}
                canManage={hasPermission('orders', 'manage')}
                canEdit={hasPermission('orders', 'edit')}
                canViewSupport={hasPermission('support')}
                canManageSupport={hasPermission('support', 'manage')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 10. PAYMENTS */}
            {tab === 'payments' && hasPermission('payments') && (
              <WpPaymentsPage
                payments={payments}
                transactions={transactions}
                orders={orders}
                actorUid={user.uid}
                actorEmail={user.email || 'admin@bonlee.co.ke'}
                canManage={hasPermission('payments', 'manage')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 11. COMMISSIONS */}
            {tab === 'commissions' && hasPermission('commissions') && (
              <WpCommissionsPage
                sellers={sellers}
                suborders={suborders}
                commissions={commissions}
                refunds={refunds}
                payouts={payouts}
                defaultCommissionRate={settings.defaultCommissionRate}
                settlementDay={settings.settlementDay || DEFAULT_SETTLEMENT_DAY}
                canExport={hasPermission('commissions', 'export')}
                onExportSettlementsCsv={handleExportSettlementsCsv}
              />
            )}

            {/* 12. PAYOUTS */}
            {tab === 'payouts' && hasPermission('payouts') && (
              <WpPayoutsPage
                payouts={payouts}
                getSellerWithdrawableKES={getSellerWithdrawableKES}
                settlementDay={settings.settlementDay || DEFAULT_SETTLEMENT_DAY}
                actorUid={user.uid}
                canApprove={hasPermission('payouts', 'approve')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 13. REFUNDS */}
            {tab === 'refunds' && hasPermission('refunds') && (
              <WpRefundsPage
                refunds={refunds}
                suborders={suborders}
                liveProductIds={liveProductIds}
                actorUid={user.uid}
                canApprove={hasPermission('refunds', 'approve') || hasPermission('refunds', 'manage')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 14. LOGISTICS PARTNERS */}
            {tab === 'logistics' && hasPermission('logistics') && (
              <WpLogisticsPartnersPage
                companies={companies}
                couriers={couriers}
                courierDocuments={courierDocuments}
                adminUid={user.uid}
                canApprove={hasPermission('logistics', 'approve')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 15. PICKUP POINTS */}
            {tab === 'pickups' && hasPermission('pickups') && (
              <WpPickupPointsPage
                pickupStations={pickupStations}
                companies={companies}
                adminUid={user.uid}
                canCreate={hasPermission('pickups', 'create')}
                canManage={hasPermission('pickups', 'manage') || hasPermission('pickups', 'edit')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 16. DELIVERY RATES & ZONES */}
            {tab === 'delivery_rates' && (hasPermission('pickups') || hasPermission('logistics')) && (
              <div className="space-y-4">
                <WpPageHeader
                  title="Delivery Rates & Zones"
                  description="Configure Kenyan county delivery zones, volumetric shipping multipliers, and carrier rate schedules."
                />
                <AdminPricingZonesPanel
                  deliveryZones={deliveryZones}
                  deliveryMethods={deliveryMethods}
                  deliveryRates={deliveryRates}
                  companies={companies}
                  canManage={
                    hasPermission('pickups', 'manage') ||
                    hasPermission('pickups', 'edit') ||
                    hasPermission('logistics', 'manage')
                  }
                  onNotify={showToast}
                />
              </div>
            )}

            {/* 17. SHIPMENTS & CENTRAL LOGISTICS CONTROL */}
            {tab === 'shipments' && hasPermission('logistics') && (
              <div className="space-y-4">
                <WpPageHeader
                  title="Shipments & Dispatch Engine"
                  description="Control multi-leg shipments, override carrier dispatches, review exceptions, and settle logistics ledgers."
                />
                <CentralLogisticsControlPanel
                  adminUser={user}
                  canApprove={hasPermission('logistics', 'approve')}
                  canManage={hasPermission('logistics', 'manage')}
                  companies={companies}
                  branches={branches}
                  pickupStations={pickupStations}
                  couriers={couriers}
                  courierDocuments={courierDocuments}
                  deliveryZones={deliveryZones}
                  deliveryMethods={deliveryMethods}
                  deliveryRates={deliveryRates}
                  shipments={shipments}
                  gpsRecords={gpsRecords}
                  exceptions={logisticsExceptions}
                  transactions={logisticsTransactions}
                  archives={logisticsArchives}
                  trackingEvents={trackingEvents}
                  adminNotifications={adminNotifications}
                  onMarkNotificationRead={async (notifId) => {
                    try {
                      await updateDoc(doc(db, 'adminNotifications', notifId), { read: true });
                    } catch {
                      // non-fatal
                    }
                  }}
                  logAudit={logAudit}
                  showToast={showToast}
                />
              </div>
            )}

            {/* 18. TRACKING */}
            {tab === 'tracking' && hasPermission('logistics') && (
              <WpTrackingPage
                branches={branches}
                pickupStations={pickupStations}
                couriers={couriers}
                shipments={shipments}
                gpsRecords={gpsRecords}
                exceptions={logisticsExceptions}
              />
            )}

            {/* 19. PROMOTIONS */}
            {tab === 'promotions' && hasPermission('promotions') && (
              <div className="space-y-4">
                <WpPageHeader
                  title="Promotions & Brands"
                  description="Manage homepage banners, coupon codes, flash deals, and official brand verifications."
                />
                <PromotionsBrandsTab
                  promotions={promotions}
                  coupons={coupons}
                  brands={brands}
                  products={products}
                  users={users}
                  actorUid={user.uid}
                  canCreate={hasPermission('promotions', 'create')}
                  canEdit={hasPermission('promotions', 'edit')}
                  canDelete={hasPermission('promotions', 'delete')}
                  logAudit={logAudit}
                  showToast={showToast}
                />
              </div>
            )}

            {/* 20. WEBSITE CMS */}
            {tab === 'cms' && hasPermission('cms') && (
              <div className="space-y-4">
                <WpPageHeader
                  title="Website CMS"
                  description="Edit global announcement bars, storefront hero messaging, and static information pages."
                />
                <WebsiteCmsTab
                  cmsPages={cmsPages}
                  faqs={faqs}
                  siteContent={siteContent}
                  actorUid={user.uid}
                  canCreate={hasPermission('cms', 'create')}
                  canEdit={hasPermission('cms', 'edit')}
                  canDelete={hasPermission('cms', 'delete')}
                  logAudit={logAudit}
                  showToast={showToast}
                />
              </div>
            )}

            {/* 21. SEO SETTINGS */}
            {tab === 'seo' && hasPermission('seo') && (
              <div className="space-y-4">
                <WpPageHeader
                  title="SEO Settings"
                  description="Configure marketplace default meta titles, descriptions, keywords, and per-page SEO overrides."
                />
                <SeoSettingsTab
                  siteContent={siteContent}
                  cmsPages={cmsPages}
                  actorUid={user.uid}
                  canConfigure={hasPermission('seo', 'configure')}
                  logAudit={logAudit}
                  showToast={showToast}
                />
              </div>
            )}

            {/* 22. REPORTS */}
            {tab === 'reports' && hasPermission('reports') && (
              <WpReportsPage
                orders={orders}
                suborders={suborders}
                sellers={sellers}
                shipments={shipments}
                gmvKES={gmvKES}
                totalCommissionKES={totalCommissionKES}
                defaultCommissionRate={settings.defaultCommissionRate}
                settlementDay={settings.settlementDay || DEFAULT_SETTLEMENT_DAY}
                canExport={hasPermission('reports', 'export')}
                onExportOrdersCsv={handleExportCsv}
                onExportSettlementsCsv={handleExportSettlementsCsv}
              />
            )}

            {/* 23. DATABASE MANAGEMENT */}
            {tab === 'database' && hasPermission('database') && (
              <DatabaseManagementTab
                actorUid={user.uid}
                actorEmail={user.email || 'admin@bonlee.co.ke'}
                isSuperAdmin={isSuperAdmin}
                canEdit={hasPermission('database', 'edit')}
                canDelete={hasPermission('database', 'delete')}
                canExport={hasPermission('database', 'export')}
                logAudit={logAudit}
                showToast={showToast}
              />
            )}

            {/* 24. SETTINGS */}
            {tab === 'settings' && hasPermission('settings') && (
              <div className="space-y-4">
                <WpPageHeader
                  title="Settings"
                  description="Configure platform commission rate, weekly settlement day, fallback delivery rates, and support contact."
                />
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!hasPermission('settings', 'configure')) {
                      showToast('Permission denied', 'error');
                      return;
                    }
                    const ok = await confirmAction({
                      title: 'Save Marketplace Settings',
                      message: `Update commission rate to ${defComm}%, weekly settlement day to ${settlementDay}, and fallback delivery rates?`,
                      confirmLabel: 'Save Settings',
                    });
                    if (!ok) return;
                    setSavingSettings(true);
                    try {
                      const rateNum = Number(defComm);
                      const cleanedCatRates: Record<string, number> = {};
                      Object.entries(catShippingRates).forEach(([catId, val]) => {
                        if (val.trim() !== '' && Number.isFinite(Number(val)) && Number(val) >= 0) {
                          cleanedCatRates[catId] = Math.round(Number(val));
                        }
                      });
                      await setDoc(
                        doc(db, 'settings', 'marketplace'),
                        {
                          defaultCommissionRate: rateNum,
                          defaultCommissionDecimal: Number((rateNum / 100).toFixed(4)),
                          settlementSchedule: 'weekly',
                          settlementDay,
                          standardDeliveryFeeKES: Math.max(0, Math.round(Number(stdFee) || 0)),
                          expressDeliveryFeeKES: Math.max(0, Math.round(Number(expFee) || 0)),
                          pickupBaseFeeKES: Math.max(0, Math.round(Number(pickupFee) || 0)),
                          categoryShippingRates: cleanedCatRates,
                          freeDeliveryThresholdKES: 0,
                          supportEmail: supportEmail.trim(),
                          updatedAt: serverTimestamp(),
                        },
                        { merge: true }
                      );
                      await logAudit(
                        'update_settings',
                        'settings',
                        'marketplace',
                        `Default commission ${rateNum}% (${(rateNum / 100).toFixed(2)}), weekly ${settlementDay}`,
                        `${settings.defaultCommissionRate}% / ${settings.settlementDay}`,
                        `${rateNum}% / ${settlementDay}`
                      );
                      showToast('Marketplace settings updated');
                    } catch (err) {
                      handleFirestoreError(err, OperationType.WRITE, 'settings/marketplace');
                    } finally {
                      setSavingSettings(false);
                    }
                  }}
                  className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] p-4 sm:p-5 space-y-4 max-w-3xl text-[13px]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[12px] font-semibold text-[#1D2327] dark:text-[#E5E7EB] mb-1">
                        Default Commission (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step="0.1"
                        value={defComm}
                        onChange={(e) => setDefComm(e.target.value)}
                        className={wpInput}
                      />
                      <p className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] mt-1">
                        {(Number(defComm || 0) / 100).toFixed(2)} decimal · Delivery excluded
                      </p>
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-[#1D2327] dark:text-[#E5E7EB] mb-1">
                        Weekly Settlement Day
                      </label>
                      <select
                        value={settlementDay}
                        onChange={(e) => setSettlementDay(e.target.value as typeof settlementDay)}
                        className={wpInput}
                      >
                        {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
                          <option key={d} value={d}>{d} (Weekly)</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-[#1D2327] dark:text-[#E5E7EB] mb-1">
                        Home Delivery Base Fee (KES)
                      </label>
                      <input type="number" min={0} value={stdFee} onChange={(e) => setStdFee(e.target.value)} className={wpInput} />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-[#1D2327] dark:text-[#E5E7EB] mb-1">
                        Pick-Up Station Base Fee (KES)
                      </label>
                      <input type="number" min={0} value={pickupFee} onChange={(e) => setPickupFee(e.target.value)} className={wpInput} />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-[#1D2327] dark:text-[#E5E7EB] mb-1">
                        Priority / Express Base Fee (Admin Dispatch, KES)
                      </label>
                      <input type="number" min={0} value={expFee} onChange={(e) => setExpFee(e.target.value)} className={wpInput} />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-[#1D2327] dark:text-[#E5E7EB] mb-1">
                        Support Email
                      </label>
                      <input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} className={wpInput} />
                    </div>
                  </div>
                  {categories.length > 0 && (
                    <div className="pt-3 border-t border-[#EAEAEA] dark:border-white/10 space-y-2.5">
                      <div>
                        <h4 className="text-[12.5px] font-bold text-[#1D2327] dark:text-white">
                          Per-Category Delivery Fees (KES)
                        </h4>
                        <p className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
                          Used as fallback when an individual product does not have its own delivery fee set. Leave blank to use the Home Delivery Base Fee.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {categories.map((cat) => (
                          <div key={cat.id}>
                            <label className="block text-[11.5px] font-medium text-[#1D2327] dark:text-[#D4D4D4] mb-1 truncate">
                              {cat.name}
                            </label>
                            <input
                              type="number"
                              min={0}
                              placeholder={`Default (${stdFee || 250})`}
                              value={catShippingRates[cat.id] ?? ''}
                              onChange={(e) =>
                                setCatShippingRates((prev) => ({ ...prev, [cat.id]: e.target.value }))
                              }
                              className={`${wpInput} tabular-nums`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">
                    Updating default commission applies only to new orders and preserves historical commission records on completed transactions.
                  </p>
                  {hasPermission('settings', 'configure') && (
                    <div className="pt-2 border-t border-[#EAEAEA] dark:border-white/10">
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="h-[36px] px-4 bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C] font-bold rounded-[4px] text-[13px] cursor-pointer disabled:opacity-50"
                      >
                        {savingSettings ? 'Saving...' : 'Save Settings'}
                      </button>
                    </div>
                  )}
                </form>

                <AdminDeliveryAndNotifPanel
                  canConfigure={hasPermission('settings', 'configure')}
                  wpInput={wpInput}
                />
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
