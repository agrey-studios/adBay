import type { PartnerApplication } from '../types/logistics';
import type { Seller, Store, UserProfile } from '../types/marketplace';
import { canSellerStayLive } from './sellerContinuity';

export type SellPageUserState =
  | 'guest'
  | 'new_user'
  | 'pending_approval'
  | 'approved_seller'
  | 'other_role'
  | 'rejected'
  | 'suspended';

/**
 * Single source of truth seller lifecycle status used across Menu, Account,
 * Become Seller (/sell, /become-seller), Add Product, and Seller Portal.
 */
export type UnifiedSellerStatus =
  | 'none'
  | 'pending'
  | 'approved_live'
  | 'suspended'
  | 'rejected';

export interface UnifiedSellerMenuItem {
  id: string;
  label: string;
  to: string;
  badge?: string;
  disabled?: boolean;
  highlight?: boolean;
}

export interface SellApplicationPrefill {
  fullName: string;
  storeName: string;
  category: string;
  phone: string;
  whatsapp: string;
  email: string;
  county: string;
  town: string;
  location: string;
  idDocumentRef: string;
  description: string;
  documentUrls: string[];
}

export interface SellPageStatusResult {
  state: SellPageUserState;
  sellerStatus: UnifiedSellerStatus;
  appliedDate: string;
  applicationId?: string;
  shopName?: string;
  shopHandle?: string;
  shopSlug?: string;
  shopId?: string;
  hasPendingChanges?: boolean;
  roleLabel?: string;
  roleArticle?: 'a' | 'an';
  canSell?: boolean;
  reason?: string;
  prefill?: SellApplicationPrefill;
}

export function formatAppliedDate(raw: unknown): string {
  if (!raw) return 'recently';
  try {
    let d: Date | null = null;
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'toDate' in raw &&
      typeof (raw as { toDate: () => Date }).toDate === 'function'
    ) {
      d = (raw as { toDate: () => Date }).toDate();
    } else if (
      typeof raw === 'object' &&
      raw !== null &&
      'seconds' in raw &&
      typeof (raw as { seconds: number }).seconds === 'number'
    ) {
      d = new Date((raw as { seconds: number }).seconds * 1000);
    } else if (typeof raw === 'string' || typeof raw === 'number') {
      d = new Date(raw);
    } else if (raw instanceof Date) {
      d = raw;
    }
    if (!d || Number.isNaN(d.getTime())) return 'recently';
    return d.toLocaleDateString('en-KE', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return 'recently';
  }
}

export function normalizeKenyaPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('254') && digits.length >= 12) {
    return `+${digits.slice(0, 12)}`;
  }
  if (digits.startsWith('0') && digits.length >= 10) {
    return `+254${digits.slice(1, 10)}`;
  }
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length >= 9) {
    return `+254${digits.slice(0, 9)}`;
  }
  return input.trim().startsWith('+') ? `+${digits}` : `+254${digits}`;
}

export function isValidKenyaPhone(input: string): boolean {
  const norm = normalizeKenyaPhone(input);
  return /^\+254[17]\d{8}$/.test(norm);
}

function getTimestampMillis(raw: unknown): number {
  if (!raw) return 0;
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'toDate' in raw &&
    typeof (raw as { toDate: () => Date }).toDate === 'function'
  ) {
    return (raw as { toDate: () => Date }).toDate().getTime();
  }
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'seconds' in raw &&
    typeof (raw as { seconds: number }).seconds === 'number'
  ) {
    return (raw as { seconds: number }).seconds * 1000;
  }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const t = new Date(raw).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}

export function buildShopHandle(nameOrSlug?: string): string {
  const clean = (nameOrSlug || 'myshop')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 28);
  return `@${clean || 'myshop'}`;
}

function detectOtherRole(params: {
  userProfile?: Partial<UserProfile> | null;
  isAdmin?: boolean;
  hasLogisticsPortalAccess?: boolean;
  hasCourierAccess?: boolean;
  applications?: PartnerApplication[];
}): { label: string; article: 'a' | 'an'; canSell: boolean } | null {
  const { userProfile, isAdmin, hasLogisticsPortalAccess, hasCourierAccess, applications = [] } =
    params;
  const roleSet = new Set<string>();
  if (userProfile?.role) roleSet.add(String(userProfile.role).toLowerCase());
  if (Array.isArray(userProfile?.roles)) {
    for (const r of userProfile.roles) {
      if (r) roleSet.add(String(r).toLowerCase());
    }
  }

  if (
    isAdmin ||
    roleSet.has('admin') ||
    roleSet.has('super_admin') ||
    roleSet.has('superadmin')
  ) {
    return { label: 'Admin', article: 'an', canSell: true };
  }
  if (roleSet.has('moderator') || roleSet.has('mod')) {
    return { label: 'Moderator', article: 'a', canSell: false };
  }
  if (
    hasCourierAccess ||
    roleSet.has('courier') ||
    roleSet.has('delivery_partner') ||
    roleSet.has('rider')
  ) {
    return { label: 'Delivery Partner', article: 'a', canSell: false };
  }
  if (
    hasLogisticsPortalAccess ||
    roleSet.has('logistics') ||
    roleSet.has('logistics_partner') ||
    roleSet.has('partner')
  ) {
    return { label: 'Partner', article: 'a', canSell: false };
  }

  const approvedNonSellerApp = applications.find(
    (app) => app.status === 'approved' && app.category !== 'seller'
  );
  if (approvedNonSellerApp) {
    if (approvedNonSellerApp.category === 'courier') {
      return { label: 'Delivery Partner', article: 'a', canSell: false };
    }
    return { label: 'Partner', article: 'a', canSell: false };
  }

  return null;
}

export function resolveSellPageStatus(params: {
  isAuthenticated: boolean;
  userProfile?: Partial<UserProfile> | null;
  sellerDoc?: Partial<Seller> | null;
  storeDoc?: Partial<Store> | null;
  applications?: PartnerApplication[];
  isAdmin?: boolean;
  hasLogisticsPortalAccess?: boolean;
  hasCourierAccess?: boolean;
}): SellPageStatusResult {
  const {
    isAuthenticated,
    userProfile,
    sellerDoc,
    storeDoc,
    applications = [],
    isAdmin = false,
    hasLogisticsPortalAccess = false,
    hasCourierAccess = false,
  } = params;

  // 1. Guest
  if (!isAuthenticated) {
    return { state: 'guest', sellerStatus: 'none', appliedDate: '' };
  }

  // Sort applications newest first
  const sortedApps = [...applications].sort(
    (a, b) =>
      getTimestampMillis(b.updatedAt || b.createdAt) -
      getTimestampMillis(a.updatedAt || a.createdAt)
  );
  const latestSellerApp = sortedApps.find((a) => a.category === 'seller');
  const latestAnyApp = sortedApps[0];

  const userSellerStatus = (
    userProfile as { seller_status?: UnifiedSellerStatus } | null | undefined
  )?.seller_status;

  // 2. Suspended seller (highest priority for signed-in users)
  if (sellerDoc?.status === 'suspended' || storeDoc?.status === 'suspended' || userSellerStatus === 'suspended') {
    const suspReason =
      (sellerDoc as { suspensionReason?: string; reviewNote?: string; rejectionReason?: string })
        ?.suspensionReason ||
      (sellerDoc as { reviewNote?: string })?.reviewNote ||
      'Your seller account has been suspended by an Bonlee administrator pending review.';
    const name = sellerDoc?.storeName || storeDoc?.storeName;
    const slug = sellerDoc?.slug || storeDoc?.slug;
    return {
      state: 'suspended',
      sellerStatus: 'suspended',
      appliedDate: formatAppliedDate(sellerDoc?.createdAt),
      shopName: name,
      shopHandle: buildShopHandle(slug || name),
      shopSlug: slug,
      shopId: sellerDoc?.id || sellerDoc?.ownerId || storeDoc?.id,
      reason: suspReason,
    };
  }

  // 3. Approved Seller (approved_live or approved_with_pending_changes — also checks linked live store doc)
  const storeIsLive = Boolean(storeDoc && storeDoc.status === 'approved');
  if (
    (sellerDoc && canSellerStayLive(sellerDoc)) ||
    storeIsLive ||
    userSellerStatus === 'approved_live'
  ) {
    const hasPendingChanges = Boolean(
      sellerDoc?.hasPendingChanges ||
        sellerDoc?.status === 'approved_with_pending_changes' ||
        (sellerDoc?.pending_data && Object.keys(sellerDoc.pending_data).length > 0) ||
        storeDoc?.hasPendingChanges ||
        (storeDoc?.pending_data && Object.keys(storeDoc.pending_data).length > 0)
    );
    const shopName = sellerDoc?.storeName || storeDoc?.storeName || 'My Shop';
    const shopSlug = sellerDoc?.slug || storeDoc?.slug;
    const shopId =
      sellerDoc?.id ||
      sellerDoc?.ownerId ||
      storeDoc?.id ||
      (userProfile as { shop_id?: string } | null | undefined)?.shop_id;
    return {
      state: 'approved_seller',
      sellerStatus: 'approved_live',
      appliedDate: formatAppliedDate(sellerDoc?.createdAt),
      shopName,
      shopHandle: buildShopHandle(shopSlug || shopName),
      shopSlug,
      shopId,
      hasPendingChanges,
    };
  }

  // 4. Pending approval (first application — either sellers/{uid}, user.seller_status, or partner_applications)
  if (
    sellerDoc?.status === 'pending' ||
    sellerDoc?.status === 'under_review' ||
    userSellerStatus === 'pending' ||
    latestAnyApp?.status === 'pending'
  ) {
    const app = latestAnyApp?.status === 'pending' ? latestAnyApp : undefined;
    return {
      state: 'pending_approval',
      sellerStatus: 'pending',
      appliedDate: formatAppliedDate(app?.createdAt || sellerDoc?.createdAt),
      applicationId: app?.id || sellerDoc?.id,
      shopName: app?.businessName || sellerDoc?.storeName,
    };
  }

  // 5. Already Partner / Other role (Admin, Moderator, Partner, Delivery Partner, etc.)
  const otherRole = detectOtherRole({
    userProfile,
    isAdmin,
    hasLogisticsPortalAccess,
    hasCourierAccess,
    applications: sortedApps,
  });
  if (otherRole) {
    return {
      state: 'other_role',
      sellerStatus: 'none',
      appliedDate: '',
      roleLabel: otherRole.label,
      roleArticle: otherRole.article,
      canSell: otherRole.canSell,
    };
  }

  // 6. Rejected application (pre-fill previous details for Edit and Re-apply)
  const isSellerDocRejected =
    sellerDoc?.status === 'rejected' ||
    sellerDoc?.status === 'rejected_first_application' ||
    userSellerStatus === 'rejected';
  const isAppRejected = latestSellerApp?.status === 'rejected';
  if (isSellerDocRejected || isAppRejected) {
    const reason =
      latestSellerApp?.adminNotes ||
      (latestSellerApp as { rejectionReason?: string; reviewNote?: string } | undefined)
        ?.rejectionReason ||
      (latestSellerApp as { reviewNote?: string } | undefined)?.reviewNote ||
      (sellerDoc as { rejectionReason?: string; reviewNote?: string; adminNotes?: string } | undefined)
        ?.rejectionReason ||
      (sellerDoc as { adminNotes?: string } | undefined)?.adminNotes ||
      (sellerDoc as { reviewNote?: string } | undefined)?.reviewNote ||
      'Your application did not meet our verification requirements. Please review your details and re-apply.';
    return {
      state: 'rejected',
      sellerStatus: 'rejected',
      appliedDate: formatAppliedDate(latestSellerApp?.createdAt || sellerDoc?.createdAt),
      applicationId: latestSellerApp?.id || sellerDoc?.id,
      reason,
      prefill: {
        fullName:
          latestSellerApp?.applicantName || sellerDoc?.fullName || userProfile?.displayName || '',
        storeName: latestSellerApp?.businessName || sellerDoc?.storeName || '',
        category:
          (latestSellerApp as { primaryCategory?: string } | undefined)?.primaryCategory || '',
        phone: latestSellerApp?.phone || sellerDoc?.phone || userProfile?.phone || '',
        whatsapp: sellerDoc?.whatsapp || latestSellerApp?.phone || sellerDoc?.phone || '',
        email: latestSellerApp?.applicantEmail || sellerDoc?.email || userProfile?.email || '',
        county: latestSellerApp?.county || 'Nairobi',
        town: latestSellerApp?.town || 'CBD / City Centre',
        location: latestSellerApp?.address || sellerDoc?.location || '',
        idDocumentRef:
          latestSellerApp?.registrationNumber ||
          latestSellerApp?.nationalIdLast4 ||
          sellerDoc?.idDocumentRef ||
          '',
        description: latestSellerApp?.description || sellerDoc?.description || '',
        documentUrls: latestSellerApp?.documentUrls || sellerDoc?.documentUrls || [],
      },
    };
  }

  // 7. New user (never applied)
  return { state: 'new_user', sellerStatus: 'none', appliedDate: '' };
}

/**
 * Returns the exact seller menu configuration for the current unified status.
 * Ensures Become Seller is completely removed once approved_live / pending / suspended / rejected.
 */
export function buildSellerMenuConfig(status: SellPageStatusResult): {
  showBecomeSeller: boolean;
  showSellerSection: boolean;
  sectionTitle: string;
  items: UnifiedSellerMenuItem[];
} {
  if (status.sellerStatus === 'approved_live') {
    const shopUrl = status.shopId ? `/shop/${status.shopId}` : '/seller';
    const handleSuffix = status.shopHandle ? ` (${status.shopHandle})` : '';
    return {
      showBecomeSeller: false,
      showSellerSection: true,
      sectionTitle: 'Seller',
      items: [
        { id: 'dashboard', label: 'Seller Dashboard', to: '/seller' },
        { id: 'add_product', label: 'Add a Product', to: '/seller?tab=add_product' },
        { id: 'products', label: 'My Products', to: '/seller?tab=products' },
        { id: 'orders', label: 'Seller Orders', to: '/seller?tab=orders' },
        { id: 'shop', label: `Go to My Shop${handleSuffix}`, to: shopUrl },
        {
          id: 'edit_shop',
          label: 'Edit Shop',
          to: '/seller?tab=settings',
          badge: status.hasPendingChanges ? 'Changes pending approval' : undefined,
        },
      ],
    };
  }

  if (status.sellerStatus === 'pending') {
    return {
      showBecomeSeller: false,
      showSellerSection: false,
      sectionTitle: 'Seller Status',
      items: [
        {
          id: 'pending',
          label: 'Seller Application Pending',
          to: '/sell',
          badge: 'Under review',
        },
      ],
    };
  }

  if (status.sellerStatus === 'suspended') {
    return {
      showBecomeSeller: false,
      showSellerSection: false,
      sectionTitle: 'Seller Status',
      items: [
        {
          id: 'suspended',
          label: 'Seller Status: Suspended',
          to: '/sell',
          disabled: true,
        },
      ],
    };
  }

  if (status.sellerStatus === 'rejected') {
    return {
      showBecomeSeller: false,
      showSellerSection: false,
      sectionTitle: 'Seller Status',
      items: [
        {
          id: 'rejected',
          label: 'Seller Status: Rejected',
          to: '/sell',
        },
      ],
    };
  }

  // Guest or buyer-only (none)
  return {
    showBecomeSeller: true,
    showSellerSection: false,
    sectionTitle: '',
    items: [
      {
        id: 'become_seller',
        label: 'Become Seller',
        to: '/sell',
        highlight: true,
      },
    ],
  };
}

export function isShopHandleTaken(
  candidateHandleOrName: string,
  existingStores: Array<Partial<Store>>,
  excludeOwnerUid?: string
): boolean {
  const target = buildShopHandle(candidateHandleOrName).toLowerCase();
  return existingStores.some((s) => {
    if (excludeOwnerUid && (s.ownerId === excludeOwnerUid || s.id === excludeOwnerUid)) {
      return false;
    }
    const existing = buildShopHandle(s.slug || s.storeName).toLowerCase();
    return existing === target;
  });
}

export function getSellCtaTarget(params: {
  isAuthenticated: boolean;
  sellerDoc?: Partial<Seller> | null;
  storeDoc?: Partial<Store> | null;
  userProfile?: Partial<UserProfile> | null;
  applications?: PartnerApplication[];
}): { to: string; requireAuth: boolean } {
  if (!params.isAuthenticated) {
    return { to: '/sell', requireAuth: true };
  }
  const resolved = resolveSellPageStatus({
    isAuthenticated: true,
    sellerDoc: params.sellerDoc,
    storeDoc: params.storeDoc,
    userProfile: params.userProfile,
    applications: params.applications,
  });
  if (resolved.sellerStatus === 'approved_live') {
    return { to: '/seller?tab=add_product', requireAuth: false };
  }
  return { to: '/sell', requireAuth: false };
}
