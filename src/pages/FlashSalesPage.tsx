import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  ArrowUpDown,
  Bell,
  BellRing,
  Check,
  Clock,
  Flame,
  PlusCircle,
  Zap,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatDurationCompact,
  getCurrentAndFutureSlots,
  isFlashItemValidForSlot,
  type ScheduledFlashSlot,
} from '../lib/flashSaleTime';
import { useServerNairobiTime } from '../lib/serverTime';
import { useMarketplace } from '../context/MarketplaceContext';
import { Product } from '../types/marketplace';
import { FlashSaleTabs } from '../components/flash/FlashSaleTabs';
import { FlashSaleCountdown } from '../components/common/FlashSaleCountdown';
import {
  cleanFlashTitle,
  type FlashSaleItem,
  type FlashSaleSlot,
  getDiscountPercent,
  getStockMeta,
  seedFlashSalesToFirestore,
} from '../data/flashSalesSeed';

type SortMode = 'discount' | 'price_asc' | 'almost_gone';

interface CachedSlotPayload {
  items: FlashSaleItem[];
  fetchedAt: number;
  isFromFirestore: boolean;
}

const SLOT_CACHE_TTL_MS = 60_000;
const NOTIFY_STORAGE_KEY = 'adbay_flash_notify_v1';
const slotCache = new Map<string, CachedSlotPayload>();

function toDate(value: unknown, fallback: Date): Date {
  if (value instanceof Date) return value;
  if (value && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return fallback;
}

function formatKES(amount: number): string {
  return `KSh ${Math.round(amount).toLocaleString('en-KE')}`;
}

function loadNotifySet(): Set<string> {
  try {
    const raw = window.localStorage.getItem(NOTIFY_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveNotifySet(ids: Set<string>) {
  try {
    window.localStorage.setItem(NOTIFY_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // Ignore storage quota errors
  }
}

function FlashImage({
  src,
  alt,
  soldOut,
}: {
  src: string;
  alt: string;
  soldOut: boolean;
}) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div className="relative w-[110px] h-[110px] shrink-0 rounded-[8px] bg-white border border-slate-100 overflow-hidden flex items-center justify-center">
      {!loaded && (
        <div className="absolute inset-0 bg-slate-100 animate-pulse" aria-hidden="true" />
      )}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={`w-full h-full object-contain p-1 transition-all duration-300 ${
          loaded ? 'blur-0 opacity-100' : 'blur-sm opacity-0'
        } ${soldOut ? 'grayscale opacity-50' : ''}`}
      />
    </div>
  );
}

function FlashSaleSkeletonCard() {
  return (
    <div
      className="flex gap-2.5 p-2 rounded-[10px] bg-white dark:bg-[#181818] border border-slate-200/80 dark:border-white/10"
      aria-hidden="true"
    >
      <div className="w-[110px] h-[110px] shrink-0 rounded-[8px] bg-slate-200 dark:bg-white/10 animate-pulse" />
      <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5 gap-2">
        <div className="space-y-1.5">
          <div className="h-3.5 w-11/12 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
          <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
        </div>
        <div className="space-y-1">
          <div className="h-4 w-28 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
          <div className="h-3 w-20 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
        </div>
        <div className="flex items-end justify-between gap-2">
          <div className="flex-1 space-y-1">
            <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-white/10 animate-pulse" />
            <div className="h-2.5 w-16 rounded bg-slate-200 dark:bg-white/10 animate-pulse" />
          </div>
          <div className="h-8 w-[84px] rounded-[8px] bg-slate-200 dark:bg-white/10 animate-pulse shrink-0" />
        </div>
      </div>
    </div>
  );
}

export function FlashSalesPage() {
  const { user, isAdmin, products, addToCart, showToast } = useMarketplace();
  const { nowMs } = useServerNairobiTime();

  const schedule = useMemo(() => getCurrentAndFutureSlots(nowMs), [nowMs]);

  const [selectedSlotKey, setSelectedSlotKey] = useState<string>(() => {
    const initial = getCurrentAndFutureSlots(nowMs);
    return initial.liveSlot?.key ?? initial.visibleSlots[0]?.key ?? '';
  });

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<SortMode>('discount');
  const [items, setItems] = useState<FlashSaleItem[]>([]);
  const [isFromFirestore, setIsFromFirestore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [stickyTop, setStickyTop] = useState(0);

  // Per-item UI feedback states
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const [cooldownIds, setCooldownIds] = useState<Set<string>>(() => new Set());
  const [notifyIds, setNotifyIds] = useState<Set<string>>(() => loadNotifySet());

  const addedTimersRef = useRef<Record<string, number>>({});
  const cooldownTimersRef = useRef<Record<string, number>>({});

  // Resolve active slot strictly from visible current + future slots
  const activeSlotObj: ScheduledFlashSlot = useMemo(() => {
    return (
      schedule.visibleSlots.find((s) => s.key === selectedSlotKey) ??
      schedule.liveSlot ??
      schedule.visibleSlots[0]
    );
  }, [schedule.visibleSlots, schedule.liveSlot, selectedSlotKey]);

  const isSelectedSlotLive = activeSlotObj.status === 'LIVE';

  // Ensure selectedSlotKey always points to a current or future slot (auto-drops past slots at boundary)
  useEffect(() => {
    if (!schedule.visibleSlots.some((s) => s.key === selectedSlotKey)) {
      const nextSlot = schedule.liveSlot ?? schedule.visibleSlots[0];
      if (nextSlot && nextSlot.key !== selectedSlotKey) {
        setSelectedSlotKey(nextSlot.key);
        setSelectedCategory('All');
      }
    }
  }, [schedule.visibleSlots, schedule.liveSlot, selectedSlotKey]);

  // Dock Flash Sales sticky header directly under the main site Header with zero overlap
  useEffect(() => {
    const headerEl = document.querySelector('header');
    if (!headerEl) return;

    const syncHeight = () => {
      const rect = headerEl.getBoundingClientRect();
      setStickyTop(Math.max(0, Math.round(rect.height)));
    };

    syncHeight();
    const ro = new ResizeObserver(syncHeight);
    ro.observe(headerEl);
    window.addEventListener('resize', syncHeight);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncHeight);
    };
  }, []);

  // Cleanup per-button timers on unmount
  useEffect(() => {
    const addedTimers = addedTimersRef.current;
    const cooldownTimers = cooldownTimersRef.current;
    return () => {
      Object.values(addedTimers).forEach((id) => window.clearTimeout(id));
      Object.values(cooldownTimers).forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Fetch flash sales strictly for the selected Nairobi slotDate + slotTime
  const loadSlotSales = useCallback(
    async (targetSlot: ScheduledFlashSlot, currentServerMs: number, forceRefresh = false) => {
      const cacheKey = targetSlot.key;
      const cached = slotCache.get(cacheKey);
      if (!forceRefresh && cached && Date.now() - cached.fetchedAt < SLOT_CACHE_TTL_MS) {
        const stillValid = cached.items.filter((item) =>
          isFlashItemValidForSlot(item, targetSlot, currentServerMs)
        );
        setItems(stillValid);
        setIsFromFirestore(cached.isFromFirestore);
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        // Single-field query avoids composite index errors; date/expiry enforced client-side
        const q = query(
          collection(db, 'flash_sales'),
          where('slotTime', '==', targetSlot.slot),
          limit(60)
        );
        const snap = await getDocs(q);

        if (!snap.empty) {
          const fetched: FlashSaleItem[] = snap.docs
            .map((d) => {
              const raw = d.data();
              const originalPrice = Number(raw.originalPrice) || 0;
              const flashPrice = Number(raw.flashPrice) || originalPrice;
              const totalStock = Math.max(1, Number(raw.totalStock) || 1);
              const soldCount = Math.min(totalStock, Math.max(0, Number(raw.soldCount) || 0));
              const startsAt = toDate(raw.startsAt, targetSlot.startsAt);
              const endsAt = toDate(raw.endsAt, targetSlot.endsAt);
              return {
                id: d.id,
                productId: String(raw.productId || d.id),
                slotDate: raw.slotDate ? String(raw.slotDate) : '',
                slotTime: (raw.slotTime as FlashSaleSlot) || targetSlot.slot,
                originalPrice,
                flashPrice,
                totalStock,
                soldCount,
                category: String(raw.category || 'Electronics'),
                categoryId: raw.categoryId ? String(raw.categoryId) : undefined,
                title: String(raw.title || 'Flash Deal'),
                slug: raw.slug ? String(raw.slug) : undefined,
                imageUrl: String(raw.imageUrl || ''),
                sellerId: raw.sellerId ? String(raw.sellerId) : undefined,
                sellerName: raw.sellerName ? String(raw.sellerName) : undefined,
                startsAt,
                endsAt,
                active: raw.active !== false,
                isSeedPreview: false,
              };
            })
            .filter(
              (item) =>
                item.originalPrice > 0 &&
                isFlashItemValidForSlot(item, targetSlot, currentServerMs)
            );

          slotCache.set(cacheKey, {
            items: fetched,
            fetchedAt: Date.now(),
            isFromFirestore: fetched.length > 0,
          });
          setItems(fetched);
          setIsFromFirestore(fetched.length > 0);
        } else {
          slotCache.set(cacheKey, { items: [], fetchedAt: Date.now(), isFromFirestore: false });
          setItems([]);
          setIsFromFirestore(false);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.LIST, 'flash_sales');
        } catch {
          // Keep flash sales empty if Firestore cannot be read
        }
        slotCache.set(cacheKey, { items: [], fetchedAt: Date.now(), isFromFirestore: false });
        setItems([]);
        setIsFromFirestore(false);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Refetch whenever selected slot key changes (including automatic boundary switch)
  const latestNowRef = useRef(nowMs);
  latestNowRef.current = nowMs;

  useEffect(() => {
    void loadSlotSales(activeSlotObj, latestNowRef.current);
  }, [activeSlotObj.key, loadSlotSales]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-switch immediately at 00:00:00 without page refresh and refetch new slot products
  const handleCountdownExpire = useCallback(
    (expiredSlot: ScheduledFlashSlot) => {
      const updatedSchedule = getCurrentAndFutureSlots(latestNowRef.current + 1000);
      const nextSlot = updatedSchedule.liveSlot ?? updatedSchedule.visibleSlots[0];
      if (!nextSlot || nextSlot.key === expiredSlot.key) return;

      slotCache.delete(nextSlot.key);
      setSelectedSlotKey(nextSlot.key);
      setSelectedCategory('All');
      void loadSlotSales(nextSlot, latestNowRef.current + 1000, true);
      showToast(
        nextSlot.status === 'LIVE'
          ? `Flash Sale live now: ${nextSlot.rangeLabel}`
          : `Next Flash Sale: ${nextSlot.dayLabel}`,
        'info'
      );
    },
    [loadSlotSales, showToast]
  );

  // Derived category pills from active slot's items
  const categories = useMemo(() => {
    const base = new Set<string>(['All', 'Grocery', 'Home & Kitchen', 'Electronics']);
    items.forEach((item) => {
      if (item.category) base.add(item.category);
    });
    return Array.from(base);
  }, [items]);

  // Instant client-side filter & sort
  const visibleItems = useMemo(() => {
    const filtered =
      selectedCategory === 'All'
        ? items
        : items.filter(
            (item) => item.category.toLowerCase() === selectedCategory.toLowerCase()
          );

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      const aStock = getStockMeta(a.totalStock, a.soldCount);
      const bStock = getStockMeta(b.totalStock, b.soldCount);
      if ((aStock.stockLeft === 0) !== (bStock.stockLeft === 0)) {
        return aStock.stockLeft === 0 ? 1 : -1;
      }
      if (sortBy === 'price_asc') {
        return a.flashPrice - b.flashPrice;
      }
      if (sortBy === 'almost_gone') {
        return aStock.pctLeft - bStock.pctLeft;
      }
      return (
        getDiscountPercent(b.originalPrice, b.flashPrice) -
        getDiscountPercent(a.originalPrice, a.flashPrice)
      );
    });

    return sorted;
  }, [items, selectedCategory, sortBy]);

  const handleSeedSlot = async () => {
    if (!isAdmin || seeding) return;
    setSeeding(true);
    try {
      const count = await seedFlashSalesToFirestore(activeSlotObj);
      slotCache.delete(activeSlotObj.key);
      await loadSlotSales(activeSlotObj, latestNowRef.current, true);
      showToast(
        `Seeded ${count} flash deals for ${activeSlotObj.isTomorrow ? 'Tomorrow ' : ''}${activeSlotObj.rangeLabel}`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to seed flash deals', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleNotify = (item: FlashSaleItem) => {
    setNotifyIds((prev) => {
      const next = new Set(prev);
      const willNotify = !next.has(item.id);
      if (willNotify) {
        next.add(item.id);
        showToast(
          `Reminder set for ${activeSlotObj.isTomorrow ? 'Tomorrow ' : ''}${activeSlotObj.startTimeLabel}`,
          'success'
        );
      } else {
        next.delete(item.id);
        showToast('Reminder removed', 'info');
      }
      saveNotifySet(next);
      return next;
    });
  };

  const resolveCartProduct = (item: FlashSaleItem, stockLeft: number): Product => {
    const matched = products.find((p) => p.id === item.productId || p.slug === item.slug);
    if (matched) {
      return {
        ...matched,
        priceKES: item.flashPrice,
        originalPriceKES: item.originalPrice,
        discountPercent: getDiscountPercent(item.originalPrice, item.flashPrice),
        isFlashDeal: true,
        stock: Math.max(matched.stock, stockLeft),
      };
    }

    return {
      id: item.productId,
      sellerId: item.sellerId || 'adbay-official',
      sellerName: item.sellerName || 'Bonlee Official',
      sellerVerified: true,
      name: cleanFlashTitle(item.title),
      slug: item.slug || item.productId,
      sku: `FL-${item.id.slice(0, 8).toUpperCase()}`,
      categoryId: item.categoryId || 'electronics',
      description: `Limited-time Bonlee Flash Sale deal (${activeSlotObj.rangeLabel} EAT).`,
      priceKES: item.flashPrice,
      originalPriceKES: item.originalPrice,
      discountPercent: getDiscountPercent(item.originalPrice, item.flashPrice),
      stock: Math.max(1, stockLeft),
      images: [item.imageUrl],
      condition: 'new',
      freeDelivery: true,
      isFlashDeal: true,
      status: 'active',
    };
  };

  const handleGrabIt = async (item: FlashSaleItem) => {
    // Hard guard: disallow flash-price checkout on non-live / past / future slots
    const freshSchedule = getCurrentAndFutureSlots(latestNowRef.current);
    const liveMatch = freshSchedule.liveSlot;
    if (!liveMatch || liveMatch.key !== activeSlotObj.key) {
      showToast('This flash slot is not live right now. Tap Notify Me for upcoming deals.', 'info');
      return;
    }

    const meta = getStockMeta(item.totalStock, item.soldCount);
    if (meta.stockLeft <= 0 || cooldownIds.has(item.id)) return;

    // 1. Prevent double-add spam (800ms cooldown)
    setCooldownIds((prev) => new Set(prev).add(item.id));
    if (cooldownTimersRef.current[item.id]) {
      window.clearTimeout(cooldownTimersRef.current[item.id]);
    }
    cooldownTimersRef.current[item.id] = window.setTimeout(() => {
      setCooldownIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }, 800);

    // 2. Optimistically decrement remaining stock in UI + cache
    const cacheKey = activeSlotObj.key;
    const applyStockDelta = (delta: number) => {
      setItems((prev) => {
        const next = prev.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                soldCount: Math.min(
                  entry.totalStock,
                  Math.max(0, entry.soldCount + delta)
                ),
              }
            : entry
        );
        const cached = slotCache.get(cacheKey);
        if (cached) {
          slotCache.set(cacheKey, { ...cached, items: next });
        }
        return next;
      });
    };

    applyStockDelta(1);

    // 3. Atomic Firestore transaction when backed by live Firestore & signed-in active user
    if (!item.isSeedPreview && user) {
      try {
        await runTransaction(db, async (tx) => {
          const ref = doc(db, 'flash_sales', item.id);
          const snap = await tx.get(ref);
          if (!snap.exists()) return;
          const data = snap.data();
          const currentSold = Number(data.soldCount) || 0;
          const maxStock = Math.max(1, Number(data.totalStock) || 1);
          if (currentSold >= maxStock) {
            throw new Error('SOLD_OUT');
          }
          tx.update(ref, {
            soldCount: currentSold + 1,
            updatedAt: serverTimestamp(),
          });
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'SOLD_OUT') {
          setItems((prev) =>
            prev.map((e) => (e.id === item.id ? { ...e, soldCount: e.totalStock } : e))
          );
          showToast('Just sold out! Pick another deal.', 'error');
          return;
        }
        try {
          handleFirestoreError(err, OperationType.UPDATE, `flash_sales/${item.id}`);
        } catch {
          applyStockDelta(-1);
        }
      }
    }

    // 4. Add product to cart at flash price
    try {
      await addToCart(resolveCartProduct(item, meta.stockLeft), 1);
    } catch {
      applyStockDelta(-1);
      return;
    }

    // 5. Green "Added ✓" button state for 1.5s
    setAddedIds((prev) => new Set(prev).add(item.id));
    if (addedTimersRef.current[item.id]) {
      window.clearTimeout(addedTimersRef.current[item.id]);
    }
    addedTimersRef.current[item.id] = window.setTimeout(() => {
      setAddedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }, 1500);

    // 6. Bounce cart badge in mobile bottom nav + show toast
    window.dispatchEvent(new CustomEvent('adbay:cart-bounce'));
    showToast('Added to cart', 'success', {
      actionLabel: 'View Cart',
      actionLink: '/cart',
    });
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#121212] pb-6">
      {/* 1. Sticky Bonlee Green Gradient Header + Current/Future Time Slots ONLY */}
      <div style={{ top: stickyTop }} className="sticky z-20 shadow-md">
        <div className="bg-gradient-to-r from-[#76FF03] via-[#00E676] to-[#00C853] px-2.5 sm:px-4 pt-2 pb-2">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-7 h-7 rounded-full bg-white/25 backdrop-blur-xs flex items-center justify-center shrink-0">
                <Zap className="w-4.5 h-4.5 fill-[#FFD600] text-[#FFD600] drop-shadow-xs" />
              </span>
              <h1 className="flash-header-title text-white tracking-tight truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
                {schedule.headerTitle}
              </h1>
            </div>

            {isAdmin && !isFromFirestore && !loading && (
              <button
                type="button"
                onClick={handleSeedSlot}
                disabled={seeding}
                className="h-7 px-2.5 rounded-full bg-white text-[#007E33] hover:bg-[#F0FDF4] text-[12px] font-bold inline-flex items-center gap-1 shadow-xs disabled:opacity-60 shrink-0 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>{seeding ? 'Seeding…' : 'Seed 6 Deals'}</span>
              </button>
            )}
          </div>

          <FlashSaleTabs
            slots={schedule.visibleSlots}
            selectedSlotKey={activeSlotObj.key}
            onSelectSlot={setSelectedSlotKey}
          />
        </div>

        {/* 2. Sticky Nairobi Server-Time Countdown Bar */}
        <FlashSaleCountdown
          variant="page"
          slot={activeSlotObj}
          nowMs={nowMs}
          onExpire={handleCountdownExpire}
        />
      </div>

      {/* Main Content Container */}
      <div className="max-w-[960px] mx-auto px-[7px] sm:px-4 pt-2 space-y-2">
        {/* Coming Up Preview Banner */}
        {!isSelectedSlotLive && (
          <div className="rounded-[10px] bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30 px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <p className="text-[12.5px] font-semibold text-amber-950 dark:text-amber-100 leading-snug">
                <span className="font-extrabold">Coming Up:</span>{' '}
                {activeSlotObj.isTomorrow
                  ? `Tomorrow ${activeSlotObj.rangeLabel}`
                  : activeSlotObj.rangeLabel}{' '}
                EAT ({activeSlotObj.startsInLabel}). Flash prices unlock when this slot goes live.
              </p>
            </div>
          </div>
        )}

        {/* 3. Instant Category Pills + Sort Dropdown */}
        {items.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-white dark:bg-[#181818] border border-slate-200/80 dark:border-white/10 rounded-[10px] p-[5px] sm:p-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`shrink-0 h-7 px-3 rounded-full font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#00C853] text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-1.5 shrink-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              <label htmlFor="flash-sort" className="sr-only">
                Sort flash sales
              </label>
              <select
                id="flash-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortMode)}
                className="h-7 px-2 rounded-[8px] border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#00C853]"
              >
                <option value="discount">Biggest Discount</option>
                <option value="price_asc">Lowest Price</option>
                <option value="almost_gone">Almost Gone</option>
              </select>
            </div>
          </div>
        )}

        {/* 4. Flash Sale Product Cards */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[7px] sm:gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <FlashSaleSkeletonCard key={idx} />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-8 text-center space-y-2.5">
            <Zap className="w-8 h-8 text-[#00C853] mx-auto" />
            <p className="font-bold text-slate-900 dark:text-white">
              No flash sale products set for{' '}
              {activeSlotObj.isTomorrow
                ? `Tomorrow ${activeSlotObj.rangeLabel}`
                : activeSlotObj.rangeLabel}{' '}
              yet.
            </p>
            <p className="text-[13px] text-slate-600 dark:text-slate-300">
              {isSelectedSlotLive
                ? 'Check back soon or browse all available products.'
                : `Starts in ${formatDurationCompact(activeSlotObj.remainingMs)}. Browse all available products meanwhile.`}
            </p>
            <Link
              to="/shop"
              className="inline-flex items-center justify-center h-8 px-4 rounded-full bg-[#00C853] hover:bg-[#00A844] text-white font-bold"
            >
              Browse All Products
            </Link>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-6 text-center space-y-2">
            <Flame className="w-7 h-7 text-orange-500 mx-auto" />
            <p className="font-bold text-slate-900 dark:text-white">
              No deals in {selectedCategory} for {activeSlotObj.rangeLabel}.
            </p>
            <button
              type="button"
              onClick={() => setSelectedCategory('All')}
              className="h-8 px-4 rounded-full bg-[#00C853] hover:bg-[#00A844] text-white font-bold cursor-pointer"
            >
              Show All Deals
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[7px] sm:gap-3">
            {visibleItems.map((item) => {
              const discountPct = getDiscountPercent(item.originalPrice, item.flashPrice);
              const savingsKES = Math.max(0, item.originalPrice - item.flashPrice);
              const stock = getStockMeta(item.totalStock, item.soldCount);
              const isSoldOut = isSelectedSlotLive && stock.stockLeft === 0;
              const isAdded = addedIds.has(item.id);
              const isCoolingDown = cooldownIds.has(item.id);
              const isNotified = notifyIds.has(item.id);
              const cleanTitle = cleanFlashTitle(item.title);
              const productHref = item.slug ? `/product/${item.slug}` : '/shop';

              const stockTextClass =
                stock.tone === 'sold_out'
                  ? 'text-slate-500 font-bold'
                  : stock.tone === 'critical'
                    ? 'text-[#E53935] font-extrabold flash-low-pulse'
                    : stock.tone === 'low'
                      ? 'text-orange-600 dark:text-orange-400 font-bold flash-low-pulse'
                      : 'text-[#00A844] dark:text-[#1ED760] font-bold';

              return (
                <article
                  key={item.id}
                  className={`flex gap-2.5 p-[6px] sm:p-2 rounded-[10px] bg-white dark:bg-[#181818] border border-slate-200/90 dark:border-white/10 shadow-xs transition-all ${
                    isSoldOut
                      ? 'opacity-75 grayscale-[35%]'
                      : 'hover:border-[#00C853]/50 hover:shadow-md'
                  }`}
                >
                  {/* Left: 110x110 Clean Image + Badge */}
                  <Link
                    to={productHref}
                    className="relative shrink-0 self-center block"
                    aria-label={cleanTitle}
                  >
                    <FlashImage
                      src={item.imageUrl}
                      alt={cleanTitle}
                      soldOut={isSoldOut}
                    />
                    {discountPct > 0 && (
                      <span
                        className={`absolute top-1 left-1 px-1.5 py-0.5 rounded-[5px] font-extrabold leading-none shadow-xs ${
                          isSelectedSlotLive
                            ? 'bg-[#FFD600] text-slate-950'
                            : 'bg-slate-900/85 text-[#FFD600]'
                        }`}
                      >
                        -{discountPct}%
                      </span>
                    )}
                    {!isSelectedSlotLive && (
                      <span className="absolute inset-x-1 bottom-1 py-0.5 rounded bg-slate-900/80 text-white text-[10px] text-center font-bold leading-none">
                        Coming Up
                      </span>
                    )}
                    {isSoldOut && (
                      <span className="absolute inset-x-1 bottom-1 py-0.5 rounded bg-black/75 text-white text-center font-extrabold leading-none">
                        SOLD OUT
                      </span>
                    )}
                  </Link>

                  {/* Right: Title, Price, Stock Bar / Preview, CTA */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
                    <div>
                      <Link
                        to={productHref}
                        className="block font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 hover:text-[#00A844]"
                      >
                        {cleanTitle}
                      </Link>

                      {isSelectedSlotLive ? (
                        <>
                          <div className="flex items-baseline gap-2 mt-1 flex-wrap">
                            <span className="flash-price-new tabular-nums">
                              {formatKES(item.flashPrice)}
                            </span>
                            {item.originalPrice > item.flashPrice && (
                              <span className="flash-price-old text-slate-400 dark:text-slate-500 line-through tabular-nums">
                                {formatKES(item.originalPrice)}
                              </span>
                            )}
                          </div>
                          {savingsKES > 0 && (
                            <p className="text-[#00A844] dark:text-[#1ED760] font-semibold leading-tight mt-0.5 tabular-nums">
                              Save {formatKES(savingsKES)}
                            </p>
                          )}
                        </>
                      ) : (
                        <div className="mt-1 space-y-1">
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            <span className="text-[16px] font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {formatKES(item.originalPrice)}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Normal price
                            </span>
                          </div>
                          <p className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[#FFD600]/25 text-slate-900 dark:text-[#FFD600] text-[11.5px] font-bold tabular-nums">
                            <Zap className="w-3 h-3 fill-[#FFD600] text-amber-600 shrink-0" />
                            <span>Flash preview: {formatKES(item.flashPrice)}</span>
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Footer: Real Stock Bar + Grab It (LIVE) OR Countdown + Notify Me (Coming Up) */}
                    {isSelectedSlotLive ? (
                      <div className="flex items-end justify-between gap-2">
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="w-full h-2.5 rounded-full bg-slate-200/90 dark:bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isSoldOut
                                  ? 'bg-slate-400'
                                  : 'bg-gradient-to-r from-orange-500 to-red-600'
                              }`}
                              style={{ width: `${stock.pctLeft}%` }}
                            />
                          </div>
                          <p className={`leading-none truncate ${stockTextClass}`}>
                            {stock.label}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={isSoldOut || isCoolingDown}
                          onClick={() => handleGrabIt(item)}
                          className={`shrink-0 h-8 min-w-[82px] px-3 rounded-[8px] font-extrabold text-white inline-flex items-center justify-center gap-1 transition-all shadow-xs ${
                            isSoldOut
                              ? 'bg-slate-400 dark:bg-slate-600 cursor-not-allowed'
                              : isAdded
                                ? 'bg-[#00C853] scale-95 cursor-pointer'
                                : 'bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 active:scale-95 cursor-pointer disabled:opacity-75'
                          }`}
                        >
                          {isSoldOut ? (
                            <span>SOLD OUT</span>
                          ) : isAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                              <span>Added</span>
                            </>
                          ) : (
                            <span>Grab It</span>
                          )}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-300 truncate tabular-nums">
                          {activeSlotObj.isTomorrow ? 'Tomorrow ' : ''}
                          {activeSlotObj.startTimeLabel} · {activeSlotObj.startsInLabel}
                        </span>

                        <button
                          type="button"
                          onClick={() => handleToggleNotify(item)}
                          className={`shrink-0 h-8 px-3 rounded-[8px] text-[12px] font-extrabold inline-flex items-center justify-center gap-1 transition-all cursor-pointer ${
                            isNotified
                              ? 'bg-[#00C853] text-white'
                              : 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-950'
                          }`}
                        >
                          {isNotified ? (
                            <>
                              <BellRing className="w-3.5 h-3.5 shrink-0" />
                              <span>Notified</span>
                            </>
                          ) : (
                            <>
                              <Bell className="w-3.5 h-3.5 shrink-0" />
                              <span>Notify Me</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
