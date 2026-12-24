import { doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  IMG_HEADPHONES,
  IMG_KITCHEN,
  IMG_POWERBANK,
  IMG_SKINCARE,
  IMG_SMART_TV,
  IMG_SMARTPHONE,
  IMG_SNEAKERS,
} from './seedCatalog';

export const FLASH_SALE_SLOTS = ['06:00', '12:00', '18:00', '20:00', '22:00', '00:00'] as const;
export type FlashSaleSlot = (typeof FLASH_SALE_SLOTS)[number];
export type FlashSlotStatus = 'OVER' | 'ON GOING' | 'COMING UP';

export interface FlashSaleItem {
  id: string;
  productId: string;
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

const SLOT_START_HOURS: Record<FlashSaleSlot, number> = {
  '06:00': 6,
  '12:00': 12,
  '18:00': 18,
  '20:00': 20,
  '22:00': 22,
  '00:00': 24,
};

const SLOT_DURATION_HOURS: Record<FlashSaleSlot, number> = {
  '06:00': 6,
  '12:00': 6,
  '18:00': 2,
  '20:00': 2,
  '22:00': 2,
  '00:00': 6,
};

export function getSlotWindow(slot: FlashSaleSlot, now: Date = new Date()): {
  startsAt: Date;
  endsAt: Date;
  status: FlashSlotStatus;
  elapsedPercent: number;
  endLabel: string;
} {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const startHour = SLOT_START_HOURS[slot];
  const durationHours = SLOT_DURATION_HOURS[slot];

  let startsAt = new Date(startOfDay.getTime() + startHour * 3600_000);
  let endsAt = new Date(startsAt.getTime() + durationHours * 3600_000);

  // Between 00:00 and 06:00 local time, treat the "00:00" slot as currently ongoing
  if (slot === '00:00' && now.getHours() < 6) {
    startsAt = new Date(startOfDay.getTime());
    endsAt = new Date(startOfDay.getTime() + 6 * 3600_000);
  }

  const nowMs = now.getTime();
  let status: FlashSlotStatus;
  if (nowMs >= endsAt.getTime()) {
    status = 'OVER';
  } else if (nowMs >= startsAt.getTime()) {
    status = 'ON GOING';
  } else {
    status = 'COMING UP';
  }

  const totalMs = Math.max(1, endsAt.getTime() - startsAt.getTime());
  const elapsedMs =
    status === 'OVER' ? totalMs : status === 'COMING UP' ? 0 : Math.max(0, nowMs - startsAt.getTime());
  const elapsedPercent = Math.min(100, Math.max(0, (elapsedMs / totalMs) * 100));

  const endHour = endsAt.getHours();
  const endHourStr = `${String(endHour).padStart(2, '0')}:00`;
  const isNextDay = endsAt.getDate() !== now.getDate();
  const endLabel =
    status === 'COMING UP'
      ? `Starts ${slot === '00:00' ? 'midnight' : `today ${slot}`}`
      : status === 'OVER'
        ? `Ended ${endHourStr}`
        : isNextDay
          ? `Ends tomorrow ${endHourStr}`
          : endHour >= 18
            ? `Ends tonight ${endHourStr}`
            : `Ends today ${endHourStr}`;

  return { startsAt, endsAt, status, elapsedPercent, endLabel };
}

export function getCurrentActiveSlot(now: Date = new Date()): FlashSaleSlot {
  const hour = now.getHours();
  if (hour < 6) return '00:00';
  if (hour < 12) return '06:00';
  if (hour < 18) return '12:00';
  if (hour < 20) return '18:00';
  if (hour < 22) return '20:00';
  return '22:00';
}

export function getNextSlot(slot: FlashSaleSlot): FlashSaleSlot {
  const idx = FLASH_SALE_SLOTS.indexOf(slot);
  return FLASH_SALE_SLOTS[(idx + 1) % FLASH_SALE_SLOTS.length];
}

export function formatCountdownParts(remainingMs: number): { hh: string; mm: string; ss: string } {
  const clamped = Math.max(0, Math.floor(remainingMs / 1000));
  const hh = Math.floor(clamped / 3600);
  const mm = Math.floor((clamped % 3600) / 60);
  const ss = clamped % 60;
  return {
    hh: String(hh).padStart(2, '0'),
    mm: String(mm).padStart(2, '0'),
    ss: String(ss).padStart(2, '0'),
  };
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
    .replace(/\b(\d+\s*YEAR(S)?\s*WARRANTY|1\s*YEAR|2\s*YEAR|WARRANTY|HOT\s*SALE|FLASH\s*DEAL|FREE\s*GIFT|BEST\s*SELLER|LIMITED\s*TIME|BRAND\s*NEW|AUTHENTIC|ORIGINAL|PROMO|DISCOUNT|OFFER|GENUINE)\b/gi, ' ')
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
    soldCount: 37, // 7.5% left -> Almost Gone!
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
    soldCount: 34, // 32% left -> Only X Left!
    imageUrl: IMG_HEADPHONES,
    sellerId: 'seed-seller-tech',
    sellerName: 'Savanna Tech Hub',
  },
  {
    id: 'flash-smartphone-x',
    productId: 'flash-prod-smartphone-x',
    title: 'adBay Prime Dual-SIM Smartphone 128GB',
    slug: 'adbay-prime-dual-sim-smartphone-128gb',
    category: 'Phones & Tablets',
    categoryId: 'phones-tablets',
    originalPrice: 24999,
    flashPrice: 14999, // -40%
    totalStock: 30,
    soldCount: 11, // 63% left -> X Left green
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
    soldCount: 44, // 26% left -> Only X Left!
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
    soldCount: 25, // 0% left -> SOLD OUT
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
    soldCount: 18, // 77% left -> X Left green
    imageUrl: IMG_SKINCARE,
    sellerId: 'seed-seller-beauty',
    sellerName: 'GlowCare Kenya',
  },
];

// Secondary showcase item rotated cleanly for non-active slots
export const EXTRA_TV_IMAGE = IMG_SMART_TV;

export function buildSampleFlashSalesForSlot(slot: FlashSaleSlot, now: Date = new Date()): FlashSaleItem[] {
  const { startsAt, endsAt } = getSlotWindow(slot, now);
  const slotIndex = FLASH_SALE_SLOTS.indexOf(slot);

  return BASE_SEED_PRODUCTS.map((base, idx) => {
    // Vary sold ratio across slots so switching slots feels alive and realistic
    const shift = (slotIndex * 3 + idx) % 4;
    const isSoldOut = base.soldCount >= base.totalStock;
    const adjustedSold = isSoldOut
      ? base.totalStock
      : slot === getCurrentActiveSlot(now)
        ? base.soldCount
        : Math.min(base.totalStock - 1, Math.max(0, Math.round(base.soldCount * (0.45 + shift * 0.16))));

    return {
      ...base,
      id: `${base.id}-${slot.replace(':', '')}`,
      slotTime: slot,
      soldCount: adjustedSold,
      startsAt,
      endsAt,
      active: true,
      isSeedPreview: true,
    };
  });
}

/**
 * Explicit admin-only action to write the 6 sample Flash Sale documents for a slot
 * into the live Firestore `flash_sales` collection. Never called automatically on mount.
 */
export async function seedFlashSalesToFirestore(slot: FlashSaleSlot = getCurrentActiveSlot()): Promise<number> {
  const items = buildSampleFlashSalesForSlot(slot);
  const batch = writeBatch(db);
  for (const item of items) {
    const ref = doc(db, 'flash_sales', item.id);
    batch.set(ref, {
      productId: item.productId,
      slotTime: item.slotTime,
      originalPrice: item.originalPrice,
      flashPrice: item.flashPrice,
      totalStock: item.totalStock,
      soldCount: item.soldCount,
      category: item.category,
      categoryId: item.categoryId || 'electronics',
      title: item.title,
      slug: item.slug || item.productId,
      imageUrl: item.imageUrl,
      sellerId: item.sellerId || 'adbay-official',
      sellerName: item.sellerName || 'adBay Official',
      startsAt: Timestamp.fromDate(item.startsAt),
      endsAt: Timestamp.fromDate(item.endsAt),
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return items.length;
}
