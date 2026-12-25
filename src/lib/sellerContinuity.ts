import type { Product, Seller, Store } from '../types/marketplace';

export type SellerContinuityState =
  | 'pending_first_approval'
  | 'approved_live'
  | 'approved_with_pending_changes'
  | 'suspended'
  | 'rejected_first_application';

export interface DiffRow {
  key: string;
  label: string;
  oldValue: string;
  newValue: string;
  isImage?: boolean;
  isImageList?: boolean;
  oldImages?: string[];
  newImages?: string[];
}

export const MAJOR_SELLER_FIELDS = [
  'storeName',
  'fullName',
  'phone',
  'whatsapp',
  'location',
  'logoUrl',
  'bannerUrl',
  'idDocumentRef',
  'documentUrl',
  'documentUrls',
  'photoUrl',
  'photoUrls',
] as const;

export const MINOR_SELLER_FIELDS = ['description', 'openingHours'] as const;

export const MAJOR_LISTING_FIELDS = [
  'name',
  'priceKES',
  'originalPriceKES',
  'categoryId',
  'subcategory',
  'images',
] as const;

export const MINOR_LISTING_FIELDS = [
  'description',
  'stock',
  'status',
  'shippingInfo',
  'deliveryFeeKES',
  'freeDelivery',
] as const;

export function isValidReturnUrl(raw: string | null | undefined): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/';
  }
  return trimmed;
}

export function getSellerContinuityState(
  seller: Partial<Seller> | null | undefined
): SellerContinuityState {
  if (!seller) return 'pending_first_approval';
  if (seller.status === 'suspended') return 'suspended';

  const hasPending = Boolean(
    seller.hasPendingChanges ||
      seller.status === 'approved_with_pending_changes' ||
      (seller.pending_data && Object.keys(seller.pending_data).length > 0)
  );
  const wasEverApproved = Boolean(
    seller.everApproved ||
      seller.status === 'approved' ||
      seller.status === 'approved_with_pending_changes' ||
      (seller.live_data && Object.keys(seller.live_data).length > 0)
  );

  if (wasEverApproved) {
    return hasPending ? 'approved_with_pending_changes' : 'approved_live';
  }
  if (seller.status === 'rejected' || seller.status === 'rejected_first_application') {
    return 'rejected_first_application';
  }
  return 'pending_first_approval';
}

export function canSellerStayLive(seller: Partial<Seller> | null | undefined): boolean {
  const state = getSellerContinuityState(seller);
  return state === 'approved_live' || state === 'approved_with_pending_changes';
}

export function getSellerContinuityLabel(state: SellerContinuityState): string {
  switch (state) {
    case 'approved_live':
      return 'Approved & Live';
    case 'approved_with_pending_changes':
      return 'Changes Pending Approval';
    case 'suspended':
      return 'Suspended';
    case 'rejected_first_application':
      return 'Application Not Approved';
    default:
      return 'Application Under Review';
  }
}

export function buildSellerLiveSnapshot(
  seller: Seller,
  store?: Store | null
): Record<string, unknown> {
  if (seller.live_data && Object.keys(seller.live_data).length > 0) {
    return { ...seller.live_data };
  }
  return {
    fullName: seller.fullName,
    storeName: seller.storeName,
    slug: seller.slug,
    phone: seller.phone,
    whatsapp: seller.whatsapp || seller.phone,
    location: seller.location,
    description: seller.description,
    openingHours: seller.openingHours || '',
    logoUrl: store?.logoUrl || '',
    bannerUrl: store?.bannerUrl || '',
    payoutAccountMasked: seller.payoutAccountMasked,
  };
}

export function hasMajorSellerEdit(
  live: Record<string, unknown>,
  next: Record<string, unknown>
): boolean {
  const norm = (v: unknown) => String(v ?? '').trim();
  return (
    norm(live.storeName) !== norm(next.storeName) ||
    norm(live.fullName) !== norm(next.fullName) ||
    norm(live.phone) !== norm(next.phone) ||
    norm(live.whatsapp) !== norm(next.whatsapp) ||
    norm(live.location) !== norm(next.location) ||
    norm(live.logoUrl) !== norm(next.logoUrl) ||
    norm(live.bannerUrl) !== norm(next.bannerUrl)
  );
}

export function buildListingLiveSnapshot(product: Product): Record<string, unknown> {
  if (product.live_data && Object.keys(product.live_data).length > 0) {
    return { ...product.live_data };
  }
  return {
    name: product.name,
    slug: product.slug,
    priceKES: product.priceKES,
    originalPriceKES: product.originalPriceKES ?? null,
    discountPercent: product.discountPercent ?? null,
    categoryId: product.categoryId,
    subcategory: product.subcategory || '',
    images: Array.isArray(product.images) ? [...product.images] : [],
    condition: product.condition,
  };
}

export function hasMajorListingEdit(
  live: Record<string, unknown>,
  next: Record<string, unknown>
): boolean {
  const norm = (v: unknown) => String(v ?? '').trim();
  const sameImages =
    JSON.stringify(Array.isArray(live.images) ? live.images : []) ===
    JSON.stringify(Array.isArray(next.images) ? next.images : []);
  return (
    norm(live.name) !== norm(next.name) ||
    Number(live.priceKES ?? 0) !== Number(next.priceKES ?? 0) ||
    Number(live.originalPriceKES ?? 0) !== Number(next.originalPriceKES ?? 0) ||
    norm(live.categoryId) !== norm(next.categoryId) ||
    norm(live.subcategory) !== norm(next.subcategory) ||
    !sameImages
  );
}

export function computeSellerDiff(
  live: Record<string, unknown> | undefined,
  pending: Record<string, unknown> | undefined
): DiffRow[] {
  if (!pending) return [];
  const base = live || {};
  const specs: Array<{ key: string; label: string; isImage?: boolean }> = [
    { key: 'storeName', label: 'Shop Name' },
    { key: 'fullName', label: 'Owner Name' },
    { key: 'phone', label: 'Phone' },
    { key: 'whatsapp', label: 'WhatsApp' },
    { key: 'location', label: 'Location' },
    { key: 'logoUrl', label: 'Shop Logo', isImage: true },
    { key: 'bannerUrl', label: 'Shop Banner', isImage: true },
    { key: 'description', label: 'Description' },
  ];
  const rows: DiffRow[] = [];
  for (const spec of specs) {
    if (!(spec.key in pending)) continue;
    const oldVal = String(base[spec.key] ?? '').trim();
    const newVal = String(pending[spec.key] ?? '').trim();
    if (oldVal !== newVal) {
      rows.push({
        key: spec.key,
        label: spec.label,
        oldValue: oldVal || '—',
        newValue: newVal || '—',
        isImage: spec.isImage,
      });
    }
  }
  return rows;
}

export function computeListingDiff(
  live: Record<string, unknown> | undefined,
  pending: Record<string, unknown> | undefined
): DiffRow[] {
  if (!pending) return [];
  const base = live || {};
  const rows: DiffRow[] = [];
  const textFields: Array<{ key: string; label: string; format?: (v: unknown) => string }> = [
    { key: 'name', label: 'Listing Title' },
    {
      key: 'priceKES',
      label: 'Price',
      format: (v) => (v != null && v !== '' ? `KSh ${Number(v).toLocaleString('en-KE')}` : '—'),
    },
    {
      key: 'originalPriceKES',
      label: 'Original Price',
      format: (v) => (v != null && Number(v) > 0 ? `KSh ${Number(v).toLocaleString('en-KE')}` : '—'),
    },
    { key: 'categoryId', label: 'Category' },
    { key: 'subcategory', label: 'Subcategory' },
  ];
  for (const field of textFields) {
    if (!(field.key in pending)) continue;
    const fmt = field.format || ((v: unknown) => String(v ?? '').trim() || '—');
    const oldVal = fmt(base[field.key]);
    const newVal = fmt(pending[field.key]);
    if (oldVal !== newVal) {
      rows.push({ key: field.key, label: field.label, oldValue: oldVal, newValue: newVal });
    }
  }
  if ('images' in pending) {
    const oldImgs = Array.isArray(base.images) ? (base.images as string[]) : [];
    const newImgs = Array.isArray(pending.images) ? (pending.images as string[]) : [];
    if (JSON.stringify(oldImgs) !== JSON.stringify(newImgs)) {
      rows.push({
        key: 'images',
        label: 'Photos',
        oldValue: `${oldImgs.length} photo(s)`,
        newValue: `${newImgs.length} photo(s)`,
        isImageList: true,
        oldImages: oldImgs,
        newImages: newImgs,
      });
    }
  }
  return rows;
}

/** Public view strictly exposes live approved fields — never leaks pending_data */
export function getPublicProductView(product: Product): Product {
  const live = product.live_data;
  if (!live || Object.keys(live).length === 0) return product;
  return {
    ...product,
    name: typeof live.name === 'string' && live.name ? live.name : product.name,
    slug: typeof live.slug === 'string' && live.slug ? live.slug : product.slug,
    priceKES: typeof live.priceKES === 'number' && live.priceKES > 0 ? live.priceKES : product.priceKES,
    originalPriceKES:
      typeof live.originalPriceKES === 'number'
        ? live.originalPriceKES
        : product.originalPriceKES,
    discountPercent:
      typeof live.discountPercent === 'number'
        ? live.discountPercent
        : product.discountPercent,
    categoryId:
      typeof live.categoryId === 'string' && live.categoryId
        ? live.categoryId
        : product.categoryId,
    subcategory:
      typeof live.subcategory === 'string' ? live.subcategory : product.subcategory,
    images:
      Array.isArray(live.images) && live.images.length > 0
        ? (live.images as string[])
        : product.images,
  };
}

/** Public store view strictly exposes live approved fields — never leaks pending_data */
export function getPublicStoreView(store: Store): Store {
  const live = store.live_data;
  if (!live || Object.keys(live).length === 0) return store;
  return {
    ...store,
    storeName:
      typeof live.storeName === 'string' && live.storeName ? live.storeName : store.storeName,
    slug: typeof live.slug === 'string' && live.slug ? live.slug : store.slug,
    location:
      typeof live.location === 'string' && live.location ? live.location : store.location,
    logoUrl: typeof live.logoUrl === 'string' ? live.logoUrl : store.logoUrl,
    bannerUrl: typeof live.bannerUrl === 'string' ? live.bannerUrl : store.bannerUrl,
    description:
      typeof live.description === 'string' && live.description
        ? live.description
        : store.description,
  };
}
