import type { PartnerApplication } from '../types/logistics';
import type { Seller, UserProfile } from '../types/marketplace';
import { canSellerStayLive } from './sellerContinuity';

export type SellPageUserState =
  | 'guest'
  | 'new_user'
  | 'pending_approval'
  | 'approved_seller'
  | 'other_role'
  | 'rejected'
  | 'suspended';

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
    if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
      d = (raw as { toDate: () => Date }).toDate();
    } else if (typeof raw === 'object' && raw !== null && 'seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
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
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
    return (raw as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
    return (raw as { seconds: number }).seconds * 1000;
  }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const t = new Date(raw).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
}

function buildHandle(nameOrSlug?: string): string {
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
  const { userProfile, isAdmin, hasLogisticsPortalAccess, hasCourierAccess, applications = [] } = params;
  const roleSet = new Set<string>();
  if (userProfile?.role) roleSet.add(String(userProfile.role).toLowerCase());
  if (Array.isArray(userProfile?.roles)) {
    for (const r of userProfile.roles) {
      if (r) roleSet.add(String(r).toLowerCase());
    }
  }

  if (isAdmin || roleSet.has('admin') || roleSet.has('super_admin') || roleSet.has('superadmin')) {
    return { label: 'Admin', article: 'an', canSell: true };
  }
  if (roleSet.has('moderator') || roleSet.has('mod')) {
    return { label: 'Moderator', article: 'a', canSell: false };
  }
  if (hasCourierAccess || roleSet.has('courier') || roleSet.has('delivery_partner') || roleSet.has('rider')) {
    return { label: 'Delivery Partner', article: 'a', canSell: false };
  }
  if (hasLogisticsPortalAccess || roleSet.has('logistics') || roleSet.has('logistics_partner') || roleSet.has('partner')) {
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
  applications?: PartnerApplication[];
  isAdmin?: boolean;
  hasLogisticsPortalAccess?: boolean;
  hasCourierAccess?: boolean;
}): SellPageStatusResult {
  const {
    isAuthenticated,
    userProfile,
    sellerDoc,
    applications = [],
    isAdmin = false,
    hasLogisticsPortalAccess = false,
    hasCourierAccess = false,
  } = params;

  // 1. Guest
  if (!isAuthenticated) {
    return { state: 'guest', appliedDate: '' };
  }

  // Sort applications newest first
  const sortedApps = [...applications].sort(
    (a, b) => getTimestampMillis(b.updatedAt || b.createdAt) - getTimestampMillis(a.updatedAt || a.createdAt)
  );
  const latestSellerApp = sortedApps.find((a) => a.category === 'seller');
  const latestAnyApp = sortedApps[0];

  // 2. Suspended seller (highest priority for signed-in users)
  if (sellerDoc?.status === 'suspended') {
    const suspReason =
      (sellerDoc as { suspensionReason?: string; reviewNote?: string; rejectionReason?: string })
        .suspensionReason ||
      (sellerDoc as { reviewNote?: string }).reviewNote ||
      'Your seller account has been suspended by an adBay administrator pending review.';
    return {
      state: 'suspended',
      appliedDate: formatAppliedDate(sellerDoc.createdAt),
      shopName: sellerDoc.storeName,
      shopHandle: buildHandle(sellerDoc.slug || sellerDoc.storeName),
      reason: suspReason,
    };
  }

  // 3. Approved Seller (approved_live or approved_with_pending_changes)
  if (sellerDoc && canSellerStayLive(sellerDoc)) {
    const hasPendingChanges = Boolean(
      sellerDoc.hasPendingChanges ||
        sellerDoc.status === 'approved_with_pending_changes' ||
        (sellerDoc.pending_data && Object.keys(sellerDoc.pending_data).length > 0)
    );
    return {
      state: 'approved_seller',
      appliedDate: formatAppliedDate(sellerDoc.createdAt),
      shopName: sellerDoc.storeName || 'My Shop',
      shopHandle: buildHandle(sellerDoc.slug || sellerDoc.storeName),
      shopSlug: sellerDoc.slug,
      shopId: sellerDoc.id || sellerDoc.ownerId,
      hasPendingChanges,
    };
  }

  // 4. Pending approval (first application — either sellers/{uid} or partner_applications)
  if (
    sellerDoc?.status === 'pending' ||
    sellerDoc?.status === 'under_review' ||
    latestAnyApp?.status === 'pending'
  ) {
    const app = latestAnyApp?.status === 'pending' ? latestAnyApp : undefined;
    return {
      state: 'pending_approval',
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
      appliedDate: '',
      roleLabel: otherRole.label,
      roleArticle: otherRole.article,
      canSell: otherRole.canSell,
    };
  }

  // 6. Rejected application (pre-fill previous details for Edit and Re-apply)
  const isSellerDocRejected =
    sellerDoc?.status === 'rejected' || sellerDoc?.status === 'rejected_first_application';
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
      appliedDate: formatAppliedDate(latestSellerApp?.createdAt || sellerDoc?.createdAt),
      applicationId: latestSellerApp?.id || sellerDoc?.id,
      reason,
      prefill: {
        fullName: latestSellerApp?.applicantName || sellerDoc?.fullName || userProfile?.displayName || '',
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
  return { state: 'new_user', appliedDate: '' };
}

export function getSellCtaTarget(params: {
  isAuthenticated: boolean;
  sellerDoc?: Partial<Seller> | null;
}): { to: string; requireAuth: boolean } {
  if (!params.isAuthenticated) {
    return { to: '/sell', requireAuth: true };
  }
  if (params.sellerDoc && canSellerStayLive(params.sellerDoc)) {
    return { to: '/seller?tab=add_product', requireAuth: false };
  }
  return { to: '/sell', requireAuth: false };
}
