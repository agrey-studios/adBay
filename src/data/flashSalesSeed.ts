import { doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  FLASH_SALE_SLOTS,
  type FlashSaleSlot,
  type FlashSlotStatus,
  formatCountdownParts,
  getCurrentAndFutureSlots,
  makeNairobiDate,
  type ScheduledFlashSlot,
  SLOT_DEFINITIONS,
} from '../lib/flashSaleTime';
import {
  IMG_HEADPHONES,
  IMG_KITCHEN,
  IMG_POWERBANK,
  IMG_SKINCARE,
  IMG_SMART_TV,
  IMG_SMARTPHONE,
  IMG_SNEAKERS,
} from './seedCatalog';

export {
  FLASH_SALE_SLOTS,
  type FlashSaleSlot,
  type FlashSlotStatus,
  formatCountdownParts,
  getCurrentAndFutureSlots,
  type ScheduledFlashSlot,
  SLOT_DEFINITIONS,
};

export interface FlashSaleItem {
  id: string;
  productId: string;
  /** Nairobi wall-clock date assignment e.g. "2026-12-24" */
  slotDate: string;
  /** Fixed 2-hour slot e.g. "14:00-16:00" */
  slotTime: FlashSaleSlot;
  originalPrice: number;
  flashPrice: number;
  totalStock: number;
  soldCount: number;
  category: string;
  categoryId?: string;
  title: string;
  slug?: string;
  imageUrl: string;
  sellerId?: string;
  sellerName?: string;
  startsAt: Date;
  endsAt: Date;
  active?: boolean;
  isSeedPreview?: boolean;
}

/**
 * Strips supplier caps, promo spam, and baked watermark tokens like "2L", "1 YEAR",
 * "HOT SALE", "FREE GIFT", "ORIGINAL", etc., returning a clean title.
 */
export function cleanFlashTitle(raw: string): string {
  if (!raw) return 'Flash Deal';
  const cleaned = raw
    .replace(/\[[^\]]*\]|\([^)]*(warranty|year|free|gift|hot|sale|promo|new|orig)[^)]*\)/gi, ' ')
    .replace(/\b(\d+(\.\d+)?\s?(L|LT|LTR|ML|KG|G|W|MAH|INCH|PCS|PACK))\b/gi, (match) =>
      match.length <= 4 ? '' : match
    )
    .replace(
      /\b(\d+\s*YEAR(S)?\s*WARRANTY|1\s*YEAR|2\s*YEAR|WARRANTY|HOT\s*SALE|FLASH\s*DEAL|FREE\s*GIFT|BEST\s*SELLER|LIMITED\s*TIME|BRAND\s*NEW|AUTHENTIC|ORIGINAL|PROMO|DISCOUNT|OFFER|GENUINE)\b/gi,
      ' '
    )
    .replace(/[!|•·*_~]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // If supplier sent ALL CAPS text, normalize to Title Case
  const letters = cleaned.replace(/[^A-Za-z]/g, '');
  const isMostlyUpper =
    letters.length > 6 && cleaned.replace(/[^A-Z]/g, '').length / letters.length > 0.72;

  const finalTitle = isMostlyUpper
    ? cleaned
        .toLowerCase()
        .replace(/\b([a-z])/g, (m) => m.toUpperCase())
        .replace(/\b(Usb|Led|Tv|Hd|Uhd|Pro|Max|Ac|Dc|Sms)\b/g, (m) => m.toUpperCase())
    : cleaned;

  return finalTitle || raw.trim();
}

export function getDiscountPercent(originalPrice: number, flashPrice: number): number {
  if (originalPrice <= 0 || flashPrice >= originalPrice) return 0;
  return Math.min(99, Math.max(1, Math.round(((originalPrice - flashPrice) / originalPrice) * 100)));
}

export function getStockMeta(totalStock: number, soldCount: number): {
  stockLeft: number;
  pctLeft: number;
  label: string;
  tone: 'sold_out' | 'critical' | 'low' | 'healthy';
} {
  const safeTotal = Math.max(1, Math.round(totalStock));
  const safeSold = Math.min(safeTotal, Math.max(0, Math.round(soldCount)));
  const stockLeft = Math.max(0, safeTotal - safeSold);
  const pctLeft = Math.round((stockLeft / safeTotal) * 100);

  if (stockLeft === 0) {
    return { stockLeft: 0, pctLeft: 0, label: 'SOLD OUT', tone: 'sold_out' };
  }
  if (pctLeft < 10) {
    return {
      stockLeft,
      pctLeft,
      label: `Almost Gone! ${stockLeft} Left`,
      tone: 'critical',
    };
  }
  if (pctLeft <= 50) {
    return {
      stockLeft,
      pctLeft,
      label: `Only ${stockLeft} Left!`,
      tone: 'low',
    };
  }
  return {
    stockLeft,
    pctLeft,
    label: `${stockLeft} Left`,
    tone: 'healthy',
  };
}

interface RawSeedFlashSale {
  id: string;
  productId: string;
  title: string;
  slug: string;
  category: string;
  categoryId: string;
  originalPrice: number;
  flashPrice: number;
  totalStock: number;
  soldCount: number;
  imageUrl: string;
  sellerId: string;
  sellerName: string;
}

const BASE_SEED_PRODUCTS: RawSeedFlashSale[] = [
  {
    id: 'flash-blender-pro',
    productId: 'flash-prod-blender-pro',
    title: 'High-Speed Countertop Kitchen Blender',
    slug: 'high-speed-countertop-kitchen-blender',
    category: 'Home & Kitchen',
    categoryId: 'home-living',
    originalPrice: 6999,
    flashPrice: 2499, // -64%
    totalStock: 40,
    soldCount: 37,
    imageUrl: IMG_KITCHEN,
    sellerId: 'seed-seller-home',
    sellerName: 'Nairobi Home Mart',
  },
  {
    id: 'flash-anc-headphones',
    productId: 'flash-prod-anc-headphones',
    title: 'Studio Wireless Noise-Cancelling Headphones',
    slug: 'studio-wireless-noise-cancelling-headphones',
    category: 'Electronics',
    categoryId: 'electronics',
    originalPrice: 8500,
    flashPrice: 3299, // -61%
    totalStock: 50,
    soldCount: 34,
    imageUrl: IMG_HEADPHONES,
    sellerId: 'seed-seller-tech',
    sellerName: 'Savanna Tech Hub',
  },
  {
    id: 'flash-smartphone-x',
    productId: 'flash-prod-smartphone-x',
    title: 'Bonlee Prime Dual-SIM Smartphone 128GB',
    slug: 'adbay-prime-dual-sim-smartphone-128gb',
    category: 'Phones & Tablets',
    categoryId: 'phones-tablets',
    originalPrice: 24999,
    flashPrice: 14999, // -40%
    totalStock: 30,
    soldCount: 11,
    imageUrl: IMG_SMARTPHONE,
    sellerId: 'seed-seller-mobile',
    sellerName: 'KiliMobile Official',
  },
  {
    id: 'flash-solar-powerbank',
    productId: 'flash-prod-solar-powerbank',
    title: 'Fast-Charge Solar Power Bank',
    slug: 'fast-charge-solar-power-bank',
    category: 'Grocery',
    categoryId: 'groceries',
    originalPrice: 3800,
    flashPrice: 1399, // -63%
    totalStock: 60,
    soldCount: 44,
    imageUrl: IMG_POWERBANK,
    sellerId: 'seed-seller-essentials',
    sellerName: 'Metro Essentials KE',
  },
  {
    id: 'flash-running-sneakers',
    productId: 'flash-prod-running-sneakers',
    title: 'Breathable Road Running Sneakers',
    slug: 'breathable-road-running-sneakers',
    category: 'Fashion',
    categoryId: 'fashion',
    originalPrice: 5400,
    flashPrice: 2150, // -60%
    totalStock: 25,
    soldCount: 25,
    imageUrl: IMG_SNEAKERS,
    sellerId: 'seed-seller-style',
    sellerName: 'Westlands Kicks',
  },
  {
    id: 'flash-glow-serum',
    productId: 'flash-prod-glow-serum',
    title: 'Vitamin C Daily Brightening Serum',
    slug: 'vitamin-c-daily-brightening-serum',
    category: 'Health & Beauty',
    categoryId: 'beauty',
    originalPrice: 2950,
    flashPrice: 899, // -70%
    totalStock: 80,
    soldCount: 18,
    imageUrl: IMG_SKINCARE,
    sellerId: 'seed-seller-beauty',
    sellerName: 'GlowCare Kenya',
  },
];

export const EXTRA_TV_IMAGE = IMG_SMART_TV;

/**
 * Explicit admin-only action to write 6 Flash Sale documents assigned to a specific
 * Nairobi date + 2-hour slot into the live Firestore `flash_sales` collection.
 * Never called automatically on mount or as a fallback when no deals are set.
 */
export async function seedFlashSalesToFirestore(
  targetSlot?: Pick<ScheduledFlashSlot, 'slotDate' | 'slot' | 'startsAt' | 'endsAt'>
): Promise<number> {
  const resolved = targetSlot ?? getCurrentAndFutureSlots(Date.now()).visibleSlots[0];
  const def = SLOT_DEFINITIONS[resolved.slot];
  const startsAt = resolved.startsAt ?? makeNairobiDate(resolved.slotDate, def.startHour, 0, 0);
  const endsAt = resolved.endsAt ?? makeNairobiDate(resolved.slotDate, def.endHour, 0, 0);

  const batch = writeBatch(db);
  for (const base of BASE_SEED_PRODUCTS) {
    const docId = `${base.id}-${resolved.slotDate.replace(/-/g, '')}-${resolved.slot.replace(/[^0-9]/g, '')}`;
    const ref = doc(db, 'flash_sales', docId);
    batch.set(ref, {
      productId: base.productId,
      slotDate: resolved.slotDate,
      slotTime: resolved.slot,
      originalPrice: base.originalPrice,
      flashPrice: base.flashPrice,
      totalStock: base.totalStock,
      soldCount: base.soldCount,
      category: base.category,
      categoryId: base.categoryId || 'electronics',
      title: base.title,
      slug: base.slug || base.productId,
      imageUrl: base.imageUrl,
      sellerId: base.sellerId || 'adbay-official',
      sellerName: base.sellerName || 'Bonlee Official',
      startsAt: Timestamp.fromDate(startsAt),
      endsAt: Timestamp.fromDate(endsAt),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return BASE_SEED_PRODUCTS.length;
}
