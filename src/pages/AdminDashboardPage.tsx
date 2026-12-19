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
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { AdminModuleKey, SYSTEM_ROLE_LABELS } from '../lib/rbac';
import {
  AdminNotification,
  AuditLog,
  Brand,
  Category,
  CommissionRecord,
  Coupon,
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
  PickupStation,
  Shipment,
} from '../types/logistics';
import { SeoHead } from '../components/common/SeoHead';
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
  const { confirmAction, confirmEnabled, setConfirmEnabled } = useConfirmAction();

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

  // Audit & Settings state
  const [auditSearch, setAuditSearch] = useState('');
  const [inspectAudit, setInspectAudit] = useState<AuditLog | null>(null);
  const [defComm, setDefComm] = useState(String(settings.defaultCommissionRate));
  const [settlementDay, setSettlementDay] = useState(settings.settlementDay || DEFAULT_SETTLEMENT_DAY);
  const [stdFee, setStdFee] = useState(String(settings.standardDeliveryFeeKES || 250));
  const [expFee, setExpFee] = useState(String(settings.expressDeliveryFeeKES || 550));
  const [pickupFee, setPickupFee] = useState(String(settings.pickupBaseFeeKES ?? 120));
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
    setPickupFee(String(settings.pickupBaseFeeKES ?? 120));
    const nextCat: Record<string, string> = {};
    Object.entries(settings.categoryShippingRates || {}).forEach(([k, v]) => {
      nextCat[k] = String(v);
    });
    setCatShippingRates(nextCat);
    setSupportEmail(settings.supportEmail);
  }, [settings]);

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
            This console is strictly restricted to verified adBay administrators and support operators.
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

  const renderSidebarNav = (collapsed: boolean) => (
    <nav aria-label="Administration menu" className="py-2 space-y-1">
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
                    className={`w-full h-9 rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#26292C] ring-1 ring-[#1DB954] shadow-2xs'
                        : 'hover:bg-white/80 dark:hover:bg-[#26292C]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${item.iconColor}`} />
                  </button>
                );
              })}
            </div>
          );
        }

        const isGroupOpen = openGroup === groupName || items.some((i) => i.id === tab);
        return (
          <div key={groupName} className="border-b border-[#DCDCDE] dark:border-white/10 last:border-b-0 pb-1">
            <button
              type="button"
              onClick={() => setOpenGroup((prev) => (prev === groupName ? null : groupName))}
              className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] font-bold tracking-wider uppercase text-[#646970] dark:text-[#8C8F94] hover:text-[#1D2327] dark:hover:text-white cursor-pointer"
            >
              <span className="truncate">{groupName}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  isGroupOpen ? 'rotate-0' : '-rotate-90'
                }`}
              />
            </button>
            {isGroupOpen && (
              <div className="px-1.5 space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectPage(item.id)}
                      className={`w-full h-[34px] px-2.5 rounded-[4px] flex items-center gap-2.5 text-[13px] text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-[#26292C] text-[#1D2327] dark:text-white font-bold border-l-[3px] border-[#1DB954] shadow-2xs'
                          : 'border-l-[3px] border-transparent text-[#2C3338] dark:text-[#D4D4D4] hover:bg-white/80 dark:hover:bg-[#26292C] hover:text-[#1D2327] dark:hover:text-white font-medium'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${item.iconColor}`} />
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
        title={`${activeNavItem.label} | adBay Admin`}
        description="WordPress-inspired administration console for adBay."
      />

      {/* TOP ADMINISTRATION BAR (~52px) */}
      <header
        ref={topBarRef}
        className="h-[52px] sticky top-0 z-40 bg-white dark:bg-[#181818] border-b border-[#C3C4C7] dark:border-white/10 px-3 sm:px-4 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden w-8 h-8 rounded-[4px] border border-[#C3C4C7] dark:border-white/15 flex items-center justify-center text-[#1D2327] dark:text-white hover:bg-[#F0F0F1] dark:hover:bg-[#242424] cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex w-8 h-8 rounded-[4px] border border-[#C3C4C7] dark:border-white/15 items-center justify-center text-[#50575E] dark:text-[#D4D4D4] hover:bg-[#F0F0F1] dark:hover:bg-[#242424] cursor-pointer"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => selectPage('overview')}
            className="flex items-center gap-1.5 font-bold text-[15px] tracking-tight text-[#1D2327] dark:text-white cursor-pointer shrink-0"
          >
            <span className="w-6 h-6 rounded-[4px] bg-[#1DB954] text-[#051B0C] font-extrabold text-[12px] inline-flex items-center justify-center">
              aB
            </span>
            <span className="hidden sm:inline">adBay Admin</span>
          </button>

          <span className="hidden md:inline text-[#C3C4C7] dark:text-white/20">/</span>
          <span className="text-[13.5px] font-semibold text-[#50575E] dark:text-[#B3B3B3] truncate">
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

          {/* View Website Link */}
          <Link
            to="/"
            className="h-[32px] px-2.5 rounded-[4px] border border-[#C3C4C7] dark:border-white/15 bg-white dark:bg-[#1E1E1E] text-[12.5px] font-medium text-[#1D2327] dark:text-white hover:bg-[#F6F7F7] dark:hover:bg-[#262626] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden md:inline">View Website</span>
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
              className="h-[32px] px-2.5 rounded-[4px] border border-[#C3C4C7] dark:border-white/15 bg-[#F6F7F7] dark:bg-[#222222] text-[12.5px] font-medium text-[#1D2327] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="max-w-[110px] truncate">{userProfile?.displayName || actorRoleLabel}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-70" />
            </button>
            {profileOpen && (
              <div className="absolute right-0 mt-1.5 w-60 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] shadow-lg overflow-hidden z-50 text-[12.5px]">
                <div className="px-3.5 py-2.5 border-b border-[#EAEAEA] dark:border-white/10 bg-[#F6F7F7] dark:bg-[#252526]">
                  <p className="font-bold text-[#1D2327] dark:text-white truncate">{userProfile?.displayName || 'Administrator'}</p>
                  <p className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] truncate">{maskEmail(user.email || '')}</p>
                  <p className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] mt-0.5">{actorRoleLabel}</p>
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
                  <button
                    type="button"
                    onClick={() => setConfirmEnabled(!confirmEnabled)}
                    className="w-full px-3.5 py-2 text-left hover:bg-[#F6F7F7] dark:hover:bg-[#262626] flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Confirm Actions</span>
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        confirmEnabled
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                          : 'bg-gray-200 text-gray-700 dark:bg-white/10 dark:text-white/60'
                      }`}
                    >
                      {confirmEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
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
          className={`hidden lg:block shrink-0 bg-[#F0F0F1] dark:bg-[#1B1D1F] border-r border-[#C3C4C7] dark:border-white/10 transition-[width] duration-150 ${
            sidebarCollapsed ? 'w-[56px]' : 'w-[220px]'
          }`}
        >
          <div className="sticky top-[52px] max-h-[calc(100vh-52px)] overflow-y-auto">
            {renderSidebarNav(sidebarCollapsed)}
          </div>
        </aside>

        {/* Mobile Slide-over Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/45"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 w-[240px] max-w-[82vw] h-full bg-[#F0F0F1] dark:bg-[#1B1D1F] border-r border-[#C3C4C7] dark:border-white/10 flex flex-col">
              <div className="h-[52px] px-3 border-b border-[#C3C4C7] dark:border-white/10 flex items-center justify-between">
                <span className="font-bold text-[14px]">adBay Admin Menu</span>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-8 h-8 rounded-[4px] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">{renderSidebarNav(false)}</div>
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
                            title: 'Sync Demo Catalog',
                            message: 'Synchronize demo categories, brands, and catalog items into Firestore?',
                            confirmLabel: 'Sync Catalog',
                          });
                          if (!ok) return;
                          await seedCatalogNow();
                        }}
                        className="h-[34px] px-3 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[12.5px] font-medium hover:bg-[#F6F7F7] dark:hover:bg-[#262626] cursor-pointer"
                      >
                        Sync Demo Catalog
                      </button>
                    ) : undefined
                  }
                />

                {/* 4 Compact Summary Indicators */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: 'Total Orders', value: orders.length, target: 'orders' as AdminPageId },
                    { label: 'Total Products', value: products.length, target: 'products' as AdminPageId },
                    { label: 'Registered Users', value: users.length, target: 'users' as AdminPageId },
                    { label: 'Total Sellers', value: sellers.length, target: 'sellers' as AdminPageId },
                  ].map((stat) => (
                    <button
                      key={stat.label}
                      type="button"
                      onClick={() => {
                        const navTarget = visibleNavItems.find((i) => i.id === stat.target);
                        if (navTarget) selectPage(stat.target);
                      }}
                      className="text-left bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 hover:border-[#1DB954] rounded-[4px] p-3.5 transition-colors cursor-pointer"
                    >
                      <div className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">{stat.label}</div>
                      <div className="text-[22px] font-bold text-[#1D2327] dark:text-white tabular-nums mt-0.5">
                        {stat.value.toLocaleString()}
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
                actorEmail={user.email || 'admin@adbay.co.ke'}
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
                actorEmail={user.email || 'admin@adbay.co.ke'}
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
                actorEmail={user.email || 'admin@adbay.co.ke'}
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
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
