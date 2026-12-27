import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { getPublicProductView, getPublicStoreView } from '../lib/sellerContinuity';
import {
  ActiveRoleOption,
  AdminModuleKey,
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  DEFAULT_ROLE_DEFINITIONS,
  getUserRolesList,
  hasModulePermission,
  isAdminTierAccount,
  isProtectedSuperAdminEmail,
  isSuperAdminUser,
  PermissionAction,
  resolveAvailableRoleOptions,
  resolveEffectivePermissions,
  SYSTEM_ROLE_LABELS,
} from '../lib/rbac';
import {
  AdminRecord,
  AppNotification,
  Brand,
  CartItem,
  Category,
  CmsPage,
  FaqItem,
  MarketplaceSettings,
  PortalMembership,
  Product,
  Promotion,
  RoleDefinition,
  Seller,
  SiteContentConfig,
  Store,
  UserProfile,
} from '../types/marketplace';
import type {
  Courier,
  DeliveryMethodConfig,
  DeliveryRate,
  DeliveryZone,
  LogisticsBranch,
  LogisticsCompany,
  LogisticsStaff,
  PartnerApplication,
  PartnerApplicationCategory,
  PickupStation,
  PickupStationStaff,
} from '../types/logistics';
import {
  resolveSellPageStatus,
  type SellPageStatusResult,
} from '../lib/sellApplicationStatus';
import {
  DEFAULT_ADBAY_COMPANY,
  DEFAULT_DELIVERY_METHODS,
  DEFAULT_DELIVERY_RATES,
  DEFAULT_DELIVERY_ZONES,
  DEFAULT_LOGISTICS_BRANCHES,
  DEFAULT_PICKUP_STATIONS,
} from '../data/kenyaLocations';
import { resetDeliveryPreference } from '../utils/deliveryPreference';
import {
  DEFAULT_FAQS,
  DEFAULT_SITE_CONTENT,
  DEMO_BRANDS,
  DEMO_CATEGORIES,
  DEMO_CMS_PAGES,
  DEMO_PRODUCTS,
  DEMO_PROMOTIONS,
  DEMO_STORES,
  INITIAL_SETTINGS,
  seedDefaultLogisticsEngineIfEmpty,
  seedDemoCatalogToFirestore,
} from '../data/seedCatalog';

export type ThemeMode = 'light' | 'dark';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
  actionLabel?: string;
  actionLink?: string;
}

interface MarketplaceContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  authReady: boolean;
  user: User | null;
  userProfile: UserProfile | null;
  adminRecord: AdminRecord | null;
  sellerProfile: Seller | null;
  courierProfile: Courier | null;
  logisticsProfile: LogisticsCompany | null;
  sellerMemberships: PortalMembership[];
  logisticsMemberships: PortalMembership[];
  hasSellerPortalAccess: boolean;
  hasLogisticsPortalAccess: boolean;
  hasStationPortalAccess: boolean;
  availableRoleOptions: ActiveRoleOption[];
  activeRole: string;
  setActiveRole: (roleId: string) => void;
  isSuspended: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isSupportStaff: boolean;
  permissions: string[];
  hasPermission: (module: AdminModuleKey, action?: PermissionAction) => boolean;
  roles: RoleDefinition[];
  categories: Category[];
  brands: Brand[];
  products: Product[];
  stores: Store[];
  logisticsCompanies: LogisticsCompany[];
  myLogisticsCompany: LogisticsCompany | null;
  logisticsBranches: LogisticsBranch[];
  pickupStations: PickupStation[];
  deliveryZones: DeliveryZone[];
  deliveryMethods: DeliveryMethodConfig[];
  deliveryRates: DeliveryRate[];
  approvedCouriers: Courier[];
  myCourierProfile: Courier | null;
  logisticsStaffRecords: LogisticsStaff[];
  pickupStationStaffRecords: PickupStationStaff[];
  promotions: Promotion[];
  cmsPages: CmsPage[];
  faqs: FaqItem[];
  siteContent: SiteContentConfig;
  settings: MarketplaceSettings;
  liveProductIds: Set<string>;
  usingDemoFallback: boolean;
  cart: CartItem[];
  wishlistIds: Set<string>;
  notifications: AppNotification[];
  unreadNotificationCount: number;
  myPartnerApplications: PartnerApplication[];
  sellerStatusState: SellPageStatusResult;
  recentlyViewedIds: string[];
  searchHistory: string[];
  toasts: ToastMessage[];
  showToast: (
    text: string,
    type?: 'success' | 'error' | 'info',
    action?: { actionLabel?: string; actionLink?: string }
  ) => void;
  dismissToast: (id: string) => void;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  addToCart: (product: Product, quantity?: number, selectedVariation?: string) => Promise<void>;
  updateCartQty: (cartItemId: string, quantity: number) => Promise<void>;
  removeFromCart: (cartItemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  toggleWishlist: (productId: string) => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
  clearReadNotifications: () => Promise<void>;
  recordProductView: (productId: string) => void;
  recordSearchQuery: (term: string) => void;
  seedCatalogNow: () => Promise<void>;
  partnerModalOpen: boolean;
  partnerModalInitialCategory: PartnerApplicationCategory | null;
  openBecomePartnerModal: (category?: PartnerApplicationCategory | null) => void;
  closeBecomePartnerModal: () => void;
  guestAuthSheet: {
    open: boolean;
    title: string;
    subtitle?: string;
    returnUrl?: string;
    onAuthenticated?: () => void;
  } | null;
  openGuestAuthSheet: (opts?: {
    title?: string;
    subtitle?: string;
    returnUrl?: string;
    onAuthenticated?: () => void;
  }) => void;
  closeGuestAuthSheet: () => void;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

const LS_CART_KEY = 'adbay_guest_cart_v1';
const LS_WISHLIST_KEY = 'adbay_guest_wishlist_v1';
const LS_RECENT_KEY = 'adbay_recent_views_v1';
const LS_SEARCH_KEY = 'adbay_search_history_v1';
const LS_THEME_KEY = 'adbay_theme_v1';

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem(LS_THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);
  const [sellerProfile, setSellerProfile] = useState<Seller | null>(null);
  const [myPartnerApplications, setMyPartnerApplications] = useState<PartnerApplication[]>([]);
  const [portalMemberships, setPortalMemberships] = useState<PortalMembership[]>([]);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [partnerModalInitialCategory, setPartnerModalInitialCategory] =
    useState<PartnerApplicationCategory | null>(null);
  const [guestAuthSheet, setGuestAuthSheet] = useState<{
    open: boolean;
    title: string;
    subtitle?: string;
    returnUrl?: string;
    onAuthenticated?: () => void;
  } | null>(null);

  const openGuestAuthSheet = useCallback(
    (opts?: {
      title?: string;
      subtitle?: string;
      returnUrl?: string;
      onAuthenticated?: () => void;
    }) => {
      setGuestAuthSheet({
        open: true,
        title: opts?.title || 'Sign in to contact seller',
        subtitle: opts?.subtitle,
        returnUrl: opts?.returnUrl,
        onAuthenticated: opts?.onAuthenticated,
      });
    },
    []
  );
  const closeGuestAuthSheet = useCallback(() => setGuestAuthSheet(null), []);

  const openBecomePartnerModal = useCallback((category?: PartnerApplicationCategory | null) => {
    setPartnerModalInitialCategory(category ?? null);
    setPartnerModalOpen(true);
  }, []);

  const closeBecomePartnerModal = useCallback(() => {
    setPartnerModalOpen(false);
  }, []);

  // Canonical 24-collection logistics state
  const [liveCompanies, setLiveCompanies] = useState<LogisticsCompany[]>([]);
  const [ownedLogisticsCompany, setOwnedLogisticsCompany] = useState<LogisticsCompany | null>(null);
  const [liveBranches, setLiveBranches] = useState<LogisticsBranch[]>([]);
  const [livePickupStations, setLivePickupStations] = useState<PickupStation[]>([]);
  const [liveDeliveryZones, setLiveDeliveryZones] = useState<DeliveryZone[]>([]);
  const [liveDeliveryMethods, setLiveDeliveryMethods] = useState<DeliveryMethodConfig[]>([]);
  const [liveDeliveryRates, setLiveDeliveryRates] = useState<DeliveryRate[]>([]);
  const [approvedCouriers, setApprovedCouriers] = useState<Courier[]>([]);
  const [myCourierProfile, setMyCourierProfile] = useState<Courier | null>(null);
  const [logisticsStaffRecords, setLogisticsStaffRecords] = useState<LogisticsStaff[]>([]);
  const [pickupStationStaffRecords, setPickupStationStaffRecords] = useState<PickupStationStaff[]>([]);

  const [liveRoles, setLiveRoles] = useState<RoleDefinition[]>([]);
  const [liveCategories, setLiveCategories] = useState<Category[]>([]);
  const [liveBrands, setLiveBrands] = useState<Brand[]>([]);
  const [liveProducts, setLiveProducts] = useState<Product[]>([]);
  const [catalogReady, setCatalogReady] = useState(false);
  const [liveStores, setLiveStores] = useState<Store[]>([]);
  const [livePromotions, setLivePromotions] = useState<Promotion[]>([]);
  const [liveCmsPages, setLiveCmsPages] = useState<CmsPage[]>([]);
  const [liveFaqs, setLiveFaqs] = useState<FaqItem[]>([]);
  const [siteContent, setSiteContent] = useState<SiteContentConfig>(DEFAULT_SITE_CONTENT);
  const [settings, setSettings] = useState<MarketplaceSettings>(INITIAL_SETTINGS);

  const [firestoreCart, setFirestoreCart] = useState<CartItem[]>([]);
  const [localCart, setLocalCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(LS_CART_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [firestoreWishlist, setFirestoreWishlist] = useState<Set<string>>(new Set());
  const [localWishlist, setLocalWishlist] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(LS_WISHLIST_KEY);
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(LS_RECENT_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [searchHistory, setSearchHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(LS_SEARCH_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback(
    (
      text: string,
      type: 'success' | 'error' | 'info' = 'success',
      action?: { actionLabel?: string; actionLink?: string }
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [
        ...prev.slice(-3),
        { id, type, text, actionLabel: action?.actionLabel, actionLink: action?.actionLink },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = theme;
    const themeColor = isDark ? '#121212' : '#F6F7F9';
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', themeColor);
    } else {
      const meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.content = themeColor;
      document.head.appendChild(meta);
    }
    try {
      localStorage.setItem(LS_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);

      if (!fbUser) {
        setUserProfile(null);
        setAdminRecord(null);
        setSellerProfile(null);
        setMyPartnerApplications([]);
        setOwnedLogisticsCompany(null);
        setMyCourierProfile(null);
        setApprovedCouriers([]);
        setLogisticsStaffRecords([]);
        setPickupStationStaffRecords([]);
        setPortalMemberships([]);
        setFirestoreCart([]);
        setFirestoreWishlist(new Set());
        setNotifications([]);
        return;
      }

      const isBootstrapped =
        isProtectedSuperAdminEmail(fbUser.email) && fbUser.emailVerified;

      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const initialRole = isBootstrapped ? 'super_admin' : 'customer';
          const newUser: UserProfile = {
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Bonlee Shopper',
            photoUrl: fbUser.photoURL || '',
            role: initialRole,
            roles: [initialRole],
            status: 'active',
            emailVerified: fbUser.emailVerified,
          };
          await setDoc(userRef, {
            ...newUser,
            lastLoginAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setUserProfile(newUser);
        } else if (snap.exists()) {
          const existingData = snap.data() as UserProfile;
          setUserProfile(existingData);
          if (existingData.status !== 'suspended') {
            updateDoc(userRef, {
              lastLoginAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }

        if (isBootstrapped) {
          const admRef = doc(db, 'admins', fbUser.uid);
          const admSnap = await getDoc(admRef);
          if (!admSnap.exists() || !admSnap.data()?.isSuperAdmin) {
            await setDoc(
              admRef,
              {
                uid: fbUser.uid,
                email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
                isSuperAdmin: true,
                role: 'super_admin',
                roles: ['super_admin'],
                permissions: ['*:*'],
                status: 'active',
                grantedBy: 'system',
                createdAt: admSnap.exists() ? admSnap.data()?.createdAt || serverTimestamp() : serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            ).catch(() => {});
          }
          if (snap.exists() && snap.data()?.role !== 'super_admin') {
            await updateDoc(userRef, {
              role: 'super_admin',
              roles: ['super_admin'],
              status: 'active',
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          seedDemoCatalogToFirestore().catch(() => {});
          seedDefaultLogisticsEngineIfEmpty().catch(() => {});
        }
      } catch (err) {
        console.warn('User profile sync:', err);
      }
    });
    return () => unsub();
  }, []);

  // Public catalog, CMS & canonical public logistics engine config listeners
  useEffect(() => {
    const unsubCats = onSnapshot(
      query(collection(db, 'categories'), where('active', '==', true), orderBy('sortOrder', 'asc')),
      (snap) => setLiveCategories(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }))),
      (err) => console.warn('Categories listener fallback:', err.message)
    );

    const unsubBrands = onSnapshot(
      query(collection(db, 'brands'), where('active', '==', true)),
      (snap) => setLiveBrands(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Brand, 'id'>) }))),
      (err) => console.warn('Brands listener fallback:', err.message)
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('status', '==', 'active')),
      (snap) => {
        setLiveProducts(
          snap.docs.map((d) =>
            getPublicProductView({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })
          )
        );
        setCatalogReady(true);
      },
      (err) => {
        console.warn('Products listener fallback:', err.message);
        setCatalogReady(true);
      }
    );

    const unsubStores = onSnapshot(
      query(collection(db, 'stores'), where('status', 'in', ['approved', 'approved_with_pending_changes'])),
      (snap) =>
        setLiveStores(
          snap.docs.map((d) =>
            getPublicStoreView({ id: d.id, ...(d.data() as Omit<Store, 'id'>) })
          )
        ),
      (err) => console.warn('Stores listener fallback:', err.message)
    );

    const unsubPromos = onSnapshot(
      query(collection(db, 'promotions'), where('active', '==', true), orderBy('sortOrder', 'asc')),
      (snap) => setLivePromotions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Promotion, 'id'>) }))),
      (err) => console.warn('Promotions listener fallback:', err.message)
    );

    const unsubCms = onSnapshot(
      query(collection(db, 'cmsPages'), where('published', '==', true)),
      (snap) => setLiveCmsPages(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CmsPage, 'id'>) }))),
      () => {}
    );

    const unsubFaqs = onSnapshot(
      query(collection(db, 'faqs'), where('active', '==', true), limit(100)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<FaqItem, 'id'>) }))
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        setLiveFaqs(items);
      },
      () => {}
    );

    const unsubSiteContent = onSnapshot(
      doc(db, 'siteContent', 'global'),
      (snap) => {
        if (snap.exists()) setSiteContent({ id: snap.id, ...(snap.data() as Omit<SiteContentConfig, 'id'>) });
      },
      () => {}
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'marketplace'),
      (snap) => {
        if (snap.exists()) setSettings(snap.data() as MarketplaceSettings);
      },
      () => {}
    );

    const unsubRoles = onSnapshot(
      query(collection(db, 'roles'), where('isSystem', '==', true)),
      (snap) => setLiveRoles(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoleDefinition, 'id'>) }))),
      () => {}
    );

    const unsubCompanies = onSnapshot(
      query(collection(db, 'logistics_companies'), where('status', '==', 'approved')),
      (snap) => setLiveCompanies(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsCompany, 'id'>) }))),
      () => {}
    );

    const unsubBranches = onSnapshot(
      query(collection(db, 'logistics_branches'), where('active', '==', true)),
      (snap) => setLiveBranches(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsBranch, 'id'>) }))),
      () => {}
    );

    const unsubStations = onSnapshot(
      query(
        collection(db, 'pickup_stations'),
        where('active', '==', true),
        where('status', '==', 'approved')
      ),
      (snap) => setLivePickupStations(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PickupStation, 'id'>) }))),
      () => {}
    );

    const unsubZones = onSnapshot(
      query(collection(db, 'delivery_zones'), where('active', '==', true)),
      (snap) => setLiveDeliveryZones(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryZone, 'id'>) }))),
      () => {}
    );

    const unsubMethods = onSnapshot(
      query(collection(db, 'delivery_methods'), where('active', '==', true)),
      (snap) => setLiveDeliveryMethods(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryMethodConfig, 'id'>) }))),
      () => {}
    );

    const unsubRates = onSnapshot(
      query(collection(db, 'delivery_rates'), where('active', '==', true)),
      (snap) => setLiveDeliveryRates(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryRate, 'id'>) }))),
      () => {}
    );

    return () => {
      unsubCats();
      unsubBrands();
      unsubProducts();
      unsubStores();
      unsubPromos();
      unsubCms();
      unsubFaqs();
      unsubSiteContent();
      unsubSettings();
      unsubRoles();
      unsubCompanies();
      unsubBranches();
      unsubStations();
      unsubZones();
      unsubMethods();
      unsubRates();
    };
  }, []);

  // User-scoped listeners
  useEffect(() => {
    if (!authReady || !user) return;

    const unsubAdmin = onSnapshot(
      doc(db, 'admins', user.uid),
      (snap) => setAdminRecord(snap.exists() ? { uid: snap.id, ...(snap.data() as Omit<AdminRecord, 'uid'>) } : null),
      () => setAdminRecord(null)
    );

    const unsubUser = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) setUserProfile(snap.data() as UserProfile);
      },
      () => {}
    );

    const unsubSeller = onSnapshot(
      doc(db, 'sellers', user.uid),
      (snap) => setSellerProfile(snap.exists() ? { id: snap.id, ...(snap.data() as Omit<Seller, 'id'>) } : null),
      () => {}
    );

    const unsubPartnerApps = onSnapshot(
      query(collection(db, 'partner_applications'), where('applicantUid', '==', user.uid), limit(10)),
      (snap) =>
        setMyPartnerApplications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PartnerApplication, 'id'>) }))
        ),
      () => setMyPartnerApplications([])
    );

    const unsubOwnedCompany = onSnapshot(
      query(collection(db, 'logistics_companies'), where('ownerUid', '==', user.uid)),
      (snap) => {
        const first = snap.docs[0];
        setOwnedLogisticsCompany(first ? { id: first.id, ...(first.data() as Omit<LogisticsCompany, 'id'>) } : null);
      },
      () => {}
    );

    const unsubMyCourier = onSnapshot(
      query(collection(db, 'couriers'), where('userId', '==', user.uid)),
      (snap) => {
        const first = snap.docs[0];
        setMyCourierProfile(first ? { id: first.id, ...(first.data() as Omit<Courier, 'id'>) } : null);
      },
      () => {}
    );

    const unsubApprovedCouriers = onSnapshot(
      query(collection(db, 'couriers'), where('status', '==', 'approved')),
      (snap) => setApprovedCouriers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Courier, 'id'>) }))),
      () => {}
    );

    const unsubCart = onSnapshot(
      collection(db, 'users', user.uid, 'cart'),
      (snap) => setFirestoreCart(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CartItem, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/cart`)
    );

    const unsubWishlist = onSnapshot(
      collection(db, 'users', user.uid, 'wishlist'),
      (snap) => setFirestoreWishlist(new Set(snap.docs.map((d) => d.id))),
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/wishlist`)
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'users', user.uid, 'notifications'), orderBy('createdAt', 'desc')),
      (snap) => setNotifications(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/notifications`)
    );

    let uidMemberships: PortalMembership[] = [];
    let emailMemberships: PortalMembership[] = [];
    const syncCombinedMemberships = () => {
      const merged = new Map<string, PortalMembership>();
      for (const m of [...uidMemberships, ...emailMemberships]) {
        if (m.status === 'active') merged.set(m.id, m);
      }
      setPortalMemberships(Array.from(merged.values()));
    };

    const unsubMembershipsByUid = onSnapshot(
      query(collection(db, 'portalMemberships'), where('memberUid', '==', user.uid)),
      (snap) => {
        uidMemberships = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PortalMembership, 'id'>) }));
        syncCombinedMemberships();
      },
      () => {
        uidMemberships = [];
        syncCombinedMemberships();
      }
    );

    let unsubMembershipsByEmail = () => {};
    if (user.email && user.emailVerified) {
      unsubMembershipsByEmail = onSnapshot(
        query(collection(db, 'portalMemberships'), where('memberEmail', '==', user.email.trim().toLowerCase())),
        (snap) => {
          emailMemberships = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PortalMembership, 'id'>) }));
          syncCombinedMemberships();
        },
        () => {
          emailMemberships = [];
          syncCombinedMemberships();
        }
      );
    }

    // Canonical logistics_staff listener + email invitation claim
    let uidStaff: LogisticsStaff[] = [];
    let emailStaff: LogisticsStaff[] = [];
    const syncLogStaff = () => {
      const merged = new Map<string, LogisticsStaff>();
      for (const s of [...uidStaff, ...emailStaff]) {
        if (s.status === 'active' || s.status === 'invited') merged.set(s.id, s);
      }
      setLogisticsStaffRecords(Array.from(merged.values()));
    };

    const unsubLogStaffByUid = onSnapshot(
      query(collection(db, 'logistics_staff'), where('memberUid', '==', user.uid)),
      (snap) => {
        uidStaff = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsStaff, 'id'>) }));
        syncLogStaff();
      },
      () => {
        uidStaff = [];
        syncLogStaff();
      }
    );

    let unsubLogStaffByEmail = () => {};
    if (user.email && user.emailVerified) {
      unsubLogStaffByEmail = onSnapshot(
        query(collection(db, 'logistics_staff'), where('memberEmail', '==', user.email.trim().toLowerCase())),
        (snap) => {
          emailStaff = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogisticsStaff, 'id'>) }));
          syncLogStaff();
        },
        () => {
          emailStaff = [];
          syncLogStaff();
        }
      );
    }

    // Canonical pickup_station_staff listener
    let uidStationStaff: PickupStationStaff[] = [];
    let emailStationStaff: PickupStationStaff[] = [];
    const syncStationStaff = () => {
      const merged = new Map<string, PickupStationStaff>();
      for (const s of [...uidStationStaff, ...emailStationStaff]) {
        if (s.status === 'active' || s.status === 'invited') merged.set(s.id, s);
      }
      setPickupStationStaffRecords(Array.from(merged.values()));
    };

    const unsubStStaffByUid = onSnapshot(
      query(collection(db, 'pickup_station_staff'), where('memberUid', '==', user.uid)),
      (snap) => {
        uidStationStaff = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PickupStationStaff, 'id'>) }));
        syncStationStaff();
      },
      () => {
        uidStationStaff = [];
        syncStationStaff();
      }
    );

    let unsubStStaffByEmail = () => {};
    if (user.email && user.emailVerified) {
      unsubStStaffByEmail = onSnapshot(
        query(collection(db, 'pickup_station_staff'), where('memberEmail', '==', user.email.trim().toLowerCase())),
        (snap) => {
          emailStationStaff = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PickupStationStaff, 'id'>) }));
          syncStationStaff();
        },
        () => {
          emailStationStaff = [];
          syncStationStaff();
        }
      );
    }

    return () => {
      unsubAdmin();
      unsubUser();
      unsubSeller();
      unsubPartnerApps();
      unsubOwnedCompany();
      unsubMyCourier();
      unsubApprovedCouriers();
      unsubCart();
      unsubWishlist();
      unsubNotifs();
      unsubMembershipsByUid();
      unsubMembershipsByEmail();
      unsubLogStaffByUid();
      unsubLogStaffByEmail();
      unsubStStaffByUid();
      unsubStStaffByEmail();
    };
  }, [authReady, user]);

  // Self-claim invited logistics_staff / pickup_station_staff & portalMemberships
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    for (const s of logisticsStaffRecords) {
      if (!s.memberUid && s.memberEmail === (user.email || '').toLowerCase()) {
        updateDoc(doc(db, 'logistics_staff', s.id), {
          memberUid: user.uid,
          status: 'active',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }

    for (const st of pickupStationStaffRecords) {
      if (!st.memberUid && st.memberEmail === (user.email || '').toLowerCase()) {
        updateDoc(doc(db, 'pickup_station_staff', st.id), {
          memberUid: user.uid,
          status: 'active',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
  }, [authReady, user, logisticsStaffRecords, pickupStationStaffRecords]);

  // Seller portalMemberships self-claim
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || portalMemberships.length === 0) return;

    let cancelled = false;
    const syncMembershipsForUser = async () => {
      for (const membership of portalMemberships) {
        if (cancelled || membership.status !== 'active') continue;
        try {
          if (!membership.memberUid) {
            await updateDoc(doc(db, 'portalMemberships', membership.id), {
              memberUid: user.uid,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          const accessId = `${membership.entityId}_${user.uid}`;
          await setDoc(
            doc(db, 'portalAccess', accessId),
            {
              membershipId: membership.id,
              portalType: membership.portalType,
              entityId: membership.entityId,
              memberUid: user.uid,
              roleId: membership.roleId,
              permissions: membership.permissions,
              status: 'active',
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch(() => {});

          if (membership.portalType === 'seller') {
            for (const colName of ['sellers', 'stores']) {
              const parentRef = doc(db, colName, membership.entityId);
              const parentSnap = await getDoc(parentRef).catch(() => null);
              if (!parentSnap?.exists()) continue;
              const currentStaff: string[] = Array.isArray(parentSnap.data()?.staffUids)
                ? (parentSnap.data()?.staffUids as string[])
                : [];
              if (!currentStaff.includes(user.uid)) {
                await updateDoc(parentRef, {
                  staffUids: Array.from(new Set([...currentStaff, user.uid])).slice(0, 25),
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
              }
            }
          }
        } catch {
          // Retry next snapshot
        }
      }
    };

    syncMembershipsForUser();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, portalMemberships]);

  // Full RBAC roles listener for admin-tier accounts
  useEffect(() => {
    const hasAdminAccess = Boolean(
      authReady &&
        user &&
        user.emailVerified &&
        (isProtectedSuperAdminEmail(user.email) || (adminRecord && adminRecord.status !== 'suspended'))
    );
    if (!hasAdminAccess) return;
    const unsubAllRoles = onSnapshot(
      collection(db, 'roles'),
      (snap) => setLiveRoles(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoleDefinition, 'id'>) }))),
      () => {}
    );
    return () => unsubAllRoles();
  }, [authReady, user, adminRecord]);

  const roles = useMemo(
    () => (liveRoles.length > 0 ? liveRoles : DEFAULT_ROLE_DEFINITIONS),
    [liveRoles]
  );

  const isSuspended = Boolean(
    userProfile?.status === 'suspended' && !isProtectedSuperAdminEmail(user?.email)
  );

  const isSuperAdmin = Boolean(
    user && user.emailVerified && isSuperAdminUser(userProfile || { email: user.email || '', role: 'customer' }, adminRecord)
  );

  const isSupportStaff = Boolean(
    user &&
      user.emailVerified &&
      !isSuspended &&
      getUserRolesList(userProfile).includes('support_staff')
  );

  const isAdmin = Boolean(
    user &&
      user.emailVerified &&
      !isSuspended &&
      (isSuperAdmin || isAdminTierAccount(userProfile, adminRecord, roles))
  );

  const permissions = useMemo(() => {
    if (!user || !user.emailVerified) return [];
    return resolveEffectivePermissions(
      userProfile ||
        (isProtectedSuperAdminEmail(user.email)
          ? { uid: user.uid, email: user.email || '', displayName: user.displayName || 'Super Admin', role: 'super_admin' }
          : null),
      adminRecord,
      roles
    );
  }, [user, userProfile, adminRecord, roles]);

  const hasPermission = useCallback(
    (module: AdminModuleKey, action?: PermissionAction) =>
      hasModulePermission(permissions, isSuperAdmin, module, action),
    [permissions, isSuperAdmin]
  );

  const sellerMemberships = useMemo(
    () => portalMemberships.filter((m) => m.portalType === 'seller' && m.status === 'active'),
    [portalMemberships]
  );

  const logisticsMemberships = useMemo(
    () => portalMemberships.filter((m) => m.portalType === 'logistics' && m.status === 'active'),
    [portalMemberships]
  );

  const hasSellerPortalAccess = Boolean(!isSuspended && (sellerProfile || sellerMemberships.length > 0));

  const hasStationPortalAccess = Boolean(
    !isSuspended && pickupStationStaffRecords.some((s) => s.status === 'active')
  );

  const hasLogisticsPortalAccess = Boolean(
    !isSuspended &&
      (ownedLogisticsCompany ||
        logisticsStaffRecords.some((s) => s.status === 'active') ||
        hasStationPortalAccess ||
        logisticsMemberships.length > 0 ||
        isAdmin)
  );

  const availableRoleOptions = useMemo(
    () =>
      resolveAvailableRoleOptions({
        isAuthenticated: Boolean(user),
        isSuspended,
        isAdmin,
        isSuperAdmin,
        userRoleLabel: userProfile?.role ? SYSTEM_ROLE_LABELS[userProfile.role] : undefined,
        hasSellerAccess: hasSellerPortalAccess,
        hasLogisticsAccess: hasLogisticsPortalAccess,
        hasCourierAccess: Boolean(!isSuspended && myCourierProfile),
        hasStationAccess: hasStationPortalAccess || isAdmin,
      }),
    [
      user,
      isSuspended,
      isAdmin,
      isSuperAdmin,
      userProfile?.role,
      hasSellerPortalAccess,
      hasLogisticsPortalAccess,
      myCourierProfile,
      hasStationPortalAccess,
    ]
  );

  const [activeRole, setActiveRoleState] = useState<string>('customer');

  useEffect(() => {
    if (!user) {
      setActiveRoleState('customer');
      return;
    }
    try {
      const saved = localStorage.getItem(`adbay_active_role_${user.uid}`);
      if (saved && availableRoleOptions.some((o) => o.id === saved)) {
        setActiveRoleState(saved);
        return;
      }
    } catch {
      // ignore storage errors
    }
    if (isAdmin) setActiveRoleState('admin');
    else if (hasSellerPortalAccess) setActiveRoleState('seller');
    else if (hasLogisticsPortalAccess) setActiveRoleState('logistics');
    else if (myCourierProfile) setActiveRoleState('courier');
    else setActiveRoleState('customer');
  }, [user, availableRoleOptions, isAdmin, hasSellerPortalAccess, hasLogisticsPortalAccess, myCourierProfile]);

  const setActiveRole = useCallback(
    (roleId: string) => {
      if (!availableRoleOptions.some((o) => o.id === roleId)) return;
      setActiveRoleState(roleId);
      if (user) {
        try {
          localStorage.setItem(`adbay_active_role_${user.uid}`, roleId);
        } catch {
          // ignore storage errors
        }
      }
    },
    [availableRoleOptions, user]
  );

  const liveProductIds = useMemo(() => new Set(liveProducts.map((p) => p.id)), [liveProducts]);
  const usingDemoFallback = catalogReady && liveProducts.length === 0;

  const categories = liveCategories.length > 0 ? liveCategories : DEMO_CATEGORIES;
  const brands = liveBrands.length > 0 ? liveBrands : DEMO_BRANDS;
  const products = liveProducts.length > 0 ? liveProducts : DEMO_PRODUCTS;
  const stores = liveStores.length > 0 ? liveStores : DEMO_STORES;

  const logisticsCompanies = useMemo(
    () =>
      liveCompanies.length > 0
        ? liveCompanies
        : ([
            {
              ...DEFAULT_ADBAY_COMPANY,
              deliveryCapabilities: [...DEFAULT_ADBAY_COMPANY.deliveryCapabilities],
              serviceCounties: [...DEFAULT_ADBAY_COMPANY.serviceCounties],
              serviceTowns: [...DEFAULT_ADBAY_COMPANY.serviceTowns],
            } as unknown as LogisticsCompany,
          ]),
    [liveCompanies]
  );

  const logisticsBranches = useMemo(
    () =>
      liveBranches.length > 0
        ? liveBranches
        : (DEFAULT_LOGISTICS_BRANCHES as unknown as LogisticsBranch[]),
    [liveBranches]
  );

  const pickupStations = useMemo(
    () =>
      livePickupStations.length > 0
        ? livePickupStations
        : (DEFAULT_PICKUP_STATIONS as unknown as PickupStation[]),
    [livePickupStations]
  );

  const deliveryZones = useMemo(
    () =>
      liveDeliveryZones.length > 0
        ? liveDeliveryZones
        : (DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[]),
    [liveDeliveryZones]
  );

  const deliveryMethods = useMemo(
    () =>
      liveDeliveryMethods.length > 0
        ? [...liveDeliveryMethods].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
        : (DEFAULT_DELIVERY_METHODS as unknown as DeliveryMethodConfig[]),
    [liveDeliveryMethods]
  );

  const deliveryRates = useMemo(
    () =>
      liveDeliveryRates.length > 0
        ? liveDeliveryRates
        : (DEFAULT_DELIVERY_RATES as unknown as DeliveryRate[]),
    [liveDeliveryRates]
  );

  const promotions = livePromotions.length > 0 ? livePromotions : DEMO_PROMOTIONS;
  const cmsPages = liveCmsPages.length > 0 ? liveCmsPages : DEMO_CMS_PAGES;
  const faqs = liveFaqs.length > 0 ? liveFaqs : DEFAULT_FAQS;

  const cart = useMemo(() => {
    if (!user) return localCart;
    const merged = [...firestoreCart];
    for (const lc of localCart) {
      if (!merged.some((fc) => fc.id === lc.id)) merged.push(lc);
    }
    return merged;
  }, [user, firestoreCart, localCart]);

  const wishlistIds = useMemo(() => {
    if (!user) return localWishlist;
    return new Set([...firestoreWishlist, ...localWishlist]);
  }, [user, firestoreWishlist, localWishlist]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const matchedOwnedStore = useMemo(() => {
    if (!user) return null;
    return (
      liveStores.find(
        (s) =>
          s.ownerId === user.uid ||
          s.id === user.uid ||
          (sellerProfile?.id && (s.id === sellerProfile.id || s.ownerId === sellerProfile.id))
      ) || null
    );
  }, [user, liveStores, sellerProfile?.id]);

  const sellerStatusState = useMemo(
    () =>
      resolveSellPageStatus({
        isAuthenticated: Boolean(user),
        userProfile,
        sellerDoc: sellerProfile,
        storeDoc: matchedOwnedStore,
        applications: myPartnerApplications,
        isAdmin,
        hasLogisticsPortalAccess,
        hasCourierAccess: Boolean(myCourierProfile),
      }),
    [
      user,
      userProfile,
      sellerProfile,
      matchedOwnedStore,
      myPartnerApplications,
      isAdmin,
      hasLogisticsPortalAccess,
      myCourierProfile,
    ]
  );

  const effectiveSettings = useMemo<MarketplaceSettings>(
    () => ({
      ...settings,
      logisticsCompaniesEnabled: settings.logisticsCompaniesEnabled === true,
      homeDeliveryEnabled: settings.homeDeliveryEnabled !== false,
      pickupStationsEnabled: settings.pickupStationsEnabled !== false,
    }),
    [settings]
  );

  useEffect(() => {
    try {
      localStorage.setItem(LS_CART_KEY, JSON.stringify(localCart));
    } catch {
      // ignore
    }
  }, [localCart]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_WISHLIST_KEY, JSON.stringify([...localWishlist]));
    } catch {
      // ignore
    }
  }, [localWishlist]);

  useEffect(() => {
    if (!authReady || !user || isSuspended || liveProductIds.size === 0) return;

    const cartItemsToSync = localCart.filter((item) => liveProductIds.has(item.productId));
    if (cartItemsToSync.length > 0) {
      Promise.all(
        cartItemsToSync.map(async (item) => {
          const ref = doc(db, 'users', user.uid, 'cart', item.id);
          await setDoc(
            ref,
            {
              userId: user.uid,
              productId: item.productId,
              sellerId: item.sellerId,
              quantity: Math.min(99, Math.max(1, item.quantity)),
              selectedVariation: item.selectedVariation || '',
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        })
      )
        .then(() => {
          setLocalCart((prev) => prev.filter((item) => !liveProductIds.has(item.productId)));
        })
        .catch(() => {});
    }

    const wishlistToSync = [...localWishlist].filter((pid) => liveProductIds.has(pid));
    if (wishlistToSync.length > 0) {
      Promise.all(
        wishlistToSync.map(async (pid) => {
          await setDoc(
            doc(db, 'users', user.uid, 'wishlist', pid),
            {
              userId: user.uid,
              productId: pid,
              createdAt: serverTimestamp(),
            },
            { merge: true }
          );
        })
      )
        .then(() => {
          setLocalWishlist((prev) => {
            const next = new Set(prev);
            wishlistToSync.forEach((pid) => next.delete(pid));
            return next;
          });
        })
        .catch(() => {});
    }
  }, [authReady, user, isSuspended, liveProductIds, localCart, localWishlist]);

  const loginWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
    showToast('Signed in to Bonlee successfully');
  };

  const loginWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
    showToast('Signed in to Bonlee');
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name });
    await sendEmailVerification(cred.user);
    showToast('Account created. Check your inbox to verify your email.', 'info');
  };

  const sendResetEmail = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
    showToast('Password reset link sent to your email', 'info');
  };

  const resendVerification = async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
    showToast('Verification email sent', 'info');
  };

  const logout = async () => {
    resetDeliveryPreference();
    await signOut(auth);
    showToast('Signed out');
  };

  const addToCart = async (product: Product, quantity = 1, selectedVariation?: string) => {
    if (isSuspended) {
      showToast('Your account is suspended. Contact c-care@bonlee.co.ke.', 'error');
      return;
    }
    const varSuffix = selectedVariation ? `_${selectedVariation.replace(/[^a-zA-Z0-9]/g, '')}` : '';
    const cartItemId = `${product.id}${varSuffix}`.slice(0, 120);

    if (user && liveProductIds.has(product.id)) {
      const path = `users/${user.uid}/cart`;
      try {
        const ref = doc(db, path, cartItemId);
        const existingItem = firestoreCart.find((c) => c.id === cartItemId);
        if (existingItem) {
          await updateDoc(ref, {
            quantity: Math.min(99, existingItem.quantity + quantity),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            userId: user.uid,
            productId: product.id,
            sellerId: product.sellerId,
            quantity: Math.min(99, quantity),
            selectedVariation: selectedVariation || '',
            updatedAt: serverTimestamp(),
          });
        }
        showToast('Added to Cart ✓', 'success', {
          actionLabel: 'View Cart',
          actionLink: '/cart',
        });
        return;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${path}/${cartItemId}`);
      }
    }

    setLocalCart((prev) => {
      const idx = prev.findIndex((i) => i.id === cartItemId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: Math.min(99, copy[idx].quantity + quantity) };
        return copy;
      }
      return [
        ...prev,
        {
          id: cartItemId,
          userId: user?.uid || 'guest',
          productId: product.id,
          sellerId: product.sellerId,
          quantity: Math.min(99, quantity),
          selectedVariation: selectedVariation || '',
          updatedAt: Date.now(),
        },
      ];
    });
    showToast('Added to Cart ✓', 'success', {
      actionLabel: 'View Cart',
      actionLink: '/cart',
    });
  };

  const updateCartQty = async (cartItemId: string, quantity: number) => {
    if (quantity <= 0) {
      await removeFromCart(cartItemId);
      return;
    }
    const clamped = Math.min(99, Math.max(1, quantity));
    if (user && firestoreCart.some((c) => c.id === cartItemId)) {
      const path = `users/${user.uid}/cart/${cartItemId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'cart', cartItemId), {
          quantity: clamped,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
      return;
    }
    setLocalCart((prev) => prev.map((i) => (i.id === cartItemId ? { ...i, quantity: clamped } : i)));
  };

  const removeFromCart = async (cartItemId: string) => {
    if (user && firestoreCart.some((c) => c.id === cartItemId)) {
      const path = `users/${user.uid}/cart/${cartItemId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'cart', cartItemId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    }
    setLocalCart((prev) => prev.filter((i) => i.id !== cartItemId));
  };

  const clearCart = async () => {
    if (user && auth.currentUser && auth.currentUser.uid === user.uid) {
      for (const item of firestoreCart) {
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'cart', item.id));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/cart/${item.id}`);
        }
      }
    }
    setLocalCart([]);
  };

  const toggleWishlist = async (productId: string) => {
    if (!user) {
      openGuestAuthSheet({
        title: 'Sign in to save favourite',
        subtitle: 'Save items to your favourites and access them on any device.',
      });
      return;
    }
    if (isSuspended) {
      showToast('Your account is suspended.', 'error');
      return;
    }
    const exists = wishlistIds.has(productId);
    if (user && liveProductIds.has(productId)) {
      const ref = doc(db, 'users', user.uid, 'wishlist', productId);
      try {
        if (exists) {
          await deleteDoc(ref);
          showToast('Removed from wishlist', 'info');
        } else {
          await setDoc(ref, {
            userId: user.uid,
            productId,
            createdAt: serverTimestamp(),
          });
          showToast('Saved to Wishlist');
        }
        return;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/wishlist/${productId}`);
      }
    }

    setLocalWishlist((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
        showToast('Removed from wishlist', 'info');
      } else {
        next.add(productId);
        showToast('Saved to Wishlist');
      }
      return next;
    });
  };

  const markNotificationRead = async (notificationId: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'notifications', notificationId), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/notifications/${notificationId}`);
    }
  };

  const markAllNotificationsRead = async () => {
    if (!user) return;
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    try {
      for (let i = 0; i < unread.length; i += 450) {
        const chunk = unread.slice(i, i + 450);
        const batch = writeBatch(db);
        chunk.forEach((n) => {
          batch.update(doc(db, 'users', user.uid, 'notifications', n.id), { read: true });
        });
        await batch.commit();
      }
      showToast('All notifications marked as read');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/notifications`);
    }
  };

  const deleteNotification = async (notificationId: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'notifications', notificationId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/notifications/${notificationId}`);
    }
  };

  const clearReadNotifications = async () => {
    if (!user) return;
    const readItems = notifications.filter((n) => n.read);
    if (readItems.length === 0) return;
    try {
      for (let i = 0; i < readItems.length; i += 450) {
        const chunk = readItems.slice(i, i + 450);
        const batch = writeBatch(db);
        chunk.forEach((n) => {
          batch.delete(doc(db, 'users', user.uid, 'notifications', n.id));
        });
        await batch.commit();
      }
      showToast('Cleared read notifications');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/notifications`);
    }
  };

  const recordProductView = useCallback((productId: string) => {
    setRecentlyViewedIds((prev) => {
      const next = [productId, ...prev.filter((id) => id !== productId)].slice(0, 12);
      try {
        localStorage.setItem(LS_RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const recordSearchQuery = useCallback((term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setSearchHistory((prev) => {
      const next = [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
      try {
        localStorage.setItem(LS_SEARCH_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const seedCatalogNow = async () => {
    const seeded = await seedDemoCatalogToFirestore();
    await seedDefaultLogisticsEngineIfEmpty();
    if (seeded) {
      showToast('Marketplace catalog & logistics defaults loaded');
    } else {
      showToast('Catalog & logistics defaults synced', 'info');
    }
  };

  return (
    <MarketplaceContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        authReady,
        user,
        userProfile,
        adminRecord,
        sellerProfile,
        courierProfile: myCourierProfile,
        logisticsProfile: ownedLogisticsCompany,
        sellerMemberships,
        logisticsMemberships,
        hasSellerPortalAccess,
        hasLogisticsPortalAccess,
        hasStationPortalAccess,
        availableRoleOptions,
        activeRole,
        setActiveRole,
        isSuspended,
        isAdmin,
        isSuperAdmin,
        isSupportStaff,
        permissions,
        hasPermission,
        roles,
        categories,
        brands,
        products,
        stores,
        logisticsCompanies,
        myLogisticsCompany: ownedLogisticsCompany,
        logisticsBranches,
        pickupStations,
        deliveryZones,
        deliveryMethods,
        deliveryRates,
        approvedCouriers,
        myCourierProfile,
        logisticsStaffRecords,
        pickupStationStaffRecords,
        promotions,
        cmsPages,
        faqs,
        siteContent,
        settings: effectiveSettings,
        liveProductIds,
        usingDemoFallback,
        cart,
        wishlistIds,
        notifications,
        unreadNotificationCount,
        myPartnerApplications,
        sellerStatusState,
        recentlyViewedIds,
        searchHistory,
        toasts,
        showToast,
        dismissToast,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        sendResetEmail,
        resendVerification,
        logout,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        toggleWishlist,
        markNotificationRead,
        markAllNotificationsRead,
        deleteNotification,
        clearReadNotifications,
        recordProductView,
        recordSearchQuery,
        seedCatalogNow,
        partnerModalOpen,
        partnerModalInitialCategory,
        openBecomePartnerModal,
        closeBecomePartnerModal,
        guestAuthSheet,
        openGuestAuthSheet,
        closeGuestAuthSheet,
      }}
    >
      {children}
    </MarketplaceContext.Provider>
  );
}

export function useMarketplace() {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) throw new Error('useMarketplace must be used inside MarketplaceProvider');
  return ctx;
}
