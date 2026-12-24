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
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  PlusCircle,
  Zap,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { Product } from '../types/marketplace';
import {
  buildSampleFlashSalesForSlot,
  cleanFlashTitle,
  FLASH_SALE_SLOTS,
  FlashSaleItem,
  FlashSaleSlot,
  formatCountdownParts,
  getCurrentActiveSlot,
  getDiscountPercent,
  getNextSlot,
  getSlotWindow,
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
const slotCache = new Map<FlashSaleSlot, CachedSlotPayload>();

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

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedSlot, setSelectedSlot] = useState<FlashSaleSlot>(() => getCurrentActiveSlot());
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
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const slotStripRef = useRef<HTMLDivElement | null>(null);
  const slotBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lastAutoSwitchedEndRef = useRef<number | null>(null);
  const addedTimersRef = useRef<Record<string, number>>({});
  const cooldownTimersRef = useRef<Record<string, number>>({});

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

  // Tick live clock once per second
  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const slotWindow = useMemo(() => getSlotWindow(selectedSlot, now), [selectedSlot, now]);

  const countdownMs = useMemo(() => {
    if (slotWindow.status === 'COMING UP') {
      return Math.max(0, slotWindow.startsAt.getTime() - nowMs);
    }
    if (slotWindow.status === 'ON GOING') {
      return Math.max(0, slotWindow.endsAt.getTime() - nowMs);
    }
    return 0;
  }, [slotWindow, nowMs]);

  const countdown = useMemo(() => formatCountdownParts(countdownMs), [countdownMs]);

  // Auto-switch to next slot when live ongoing countdown reaches 00:00:00
  useEffect(() => {
    if (
      slotWindow.status === 'ON GOING' &&
      countdownMs === 0 &&
      lastAutoSwitchedEndRef.current !== slotWindow.endsAt.getTime()
    ) {
      lastAutoSwitchedEndRef.current = slotWindow.endsAt.getTime();
      const next = getNextSlot(selectedSlot);
      setSelectedSlot(next);
      showToast(`Flash slot switched to ${next}`, 'info');
    }
  }, [countdownMs, selectedSlot, slotWindow, showToast]);

  // Auto-scroll active slot pill into center view
  useEffect(() => {
    const btn = slotBtnRefs.current[selectedSlot];
    if (btn) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedSlot]);

  // Update swipe chevron indicators for the horizontal slot strip
  const updateSlotScrollIndicators = useCallback(() => {
    const el = slotStripRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateSlotScrollIndicators();
    window.addEventListener('resize', updateSlotScrollIndicators);
    return () => window.removeEventListener('resize', updateSlotScrollIndicators);
  }, [updateSlotScrollIndicators]);

  const scrollSlotsBy = (delta: number) => {
    slotStripRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  // Fetch flash sales for active slot with 60s in-memory cache
  const loadSlotSales = useCallback(async (slot: FlashSaleSlot, forceRefresh = false) => {
    const cached = slotCache.get(slot);
    if (!forceRefresh && cached && Date.now() - cached.fetchedAt < SLOT_CACHE_TTL_MS) {
      setItems(cached.items);
      setIsFromFirestore(cached.isFromFirestore);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const q = query(
        collection(db, 'flash_sales'),
        where('slotTime', '==', slot),
        limit(40)
      );
      const snap = await getDocs(q);
      const fallbackWin = getSlotWindow(slot);

      if (!snap.empty) {
        const fetched: FlashSaleItem[] = snap.docs
          .map((d) => {
            const raw = d.data();
            const originalPrice = Number(raw.originalPrice) || 0;
            const flashPrice = Number(raw.flashPrice) || originalPrice;
            const totalStock = Math.max(1, Number(raw.totalStock) || 1);
            const soldCount = Math.min(totalStock, Math.max(0, Number(raw.soldCount) || 0));
            return {
              id: d.id,
              productId: String(raw.productId || d.id),
              slotTime: (raw.slotTime as FlashSaleSlot) || slot,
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
              startsAt: toDate(raw.startsAt, fallbackWin.startsAt),
              endsAt: toDate(raw.endsAt, fallbackWin.endsAt),
              active: raw.active !== false,
              isSeedPreview: false,
            };
          })
          .filter((item) => item.active !== false && item.originalPrice > 0);

        slotCache.set(slot, { items: fetched, fetchedAt: Date.now(), isFromFirestore: true });
        setItems(fetched);
        setIsFromFirestore(true);
      } else {
        const previewItems = buildSampleFlashSalesForSlot(slot);
        slotCache.set(slot, { items: previewItems, fetchedAt: Date.now(), isFromFirestore: false });
        setItems(previewItems);
        setIsFromFirestore(false);
      }
    } catch (err) {
      // Surface rich diagnostic info without crashing the storefront for guests
      try {
        handleFirestoreError(err, OperationType.LIST, 'flash_sales');
      } catch {
        // Logged above; fall back cleanly to local preview deals
      }
      const previewItems = buildSampleFlashSalesForSlot(slot);
      slotCache.set(slot, { items: previewItems, fetchedAt: Date.now(), isFromFirestore: false });
      setItems(previewItems);
      setIsFromFirestore(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSlotSales(selectedSlot);
  }, [selectedSlot, loadSlotSales]);

  // Derived category pills from live/preview items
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
      // Push sold out items cleanly to the end while keeping urgency visible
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
      const count = await seedFlashSalesToFirestore(selectedSlot);
      slotCache.delete(selectedSlot);
      await loadSlotSales(selectedSlot, true);
      showToast(`Seeded ${count} flash deals for ${selectedSlot}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to seed flash deals', 'error');
    } finally {
      setSeeding(false);
    }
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
      sellerName: item.sellerName || 'adBay Official',
      sellerVerified: true,
      name: cleanFlashTitle(item.title),
      slug: item.slug || item.productId,
      sku: `FL-${item.id.slice(0, 8).toUpperCase()}`,
      categoryId: item.categoryId || 'electronics',
      description: `Limited-time adBay Flash Sale deal (${item.slotTime} slot).`,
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
        const cached = slotCache.get(selectedSlot);
        if (cached) {
          slotCache.set(selectedSlot, { ...cached, items: next });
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
          // Roll back optimistic stock increment on failed transaction
          applyStockDelta(-1);
        }
      }
    }

    // 4. Add product to cart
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
      {/* 1. Sticky adBay Green Gradient Header + Time Slots */}
      <div
        style={{ top: stickyTop }}
        className="sticky z-20 shadow-md"
      >
        <div className="bg-gradient-to-r from-[#76FF03] via-[#00E676] to-[#00C853] px-2.5 sm:px-4 pt-2 pb-2">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-7 h-7 rounded-full bg-white/25 backdrop-blur-xs flex items-center justify-center shrink-0">
                <Zap className="w-4.5 h-4.5 fill-[#FFD600] text-[#FFD600] drop-shadow-xs" />
              </span>
              <h1 className="flash-header-title text-white tracking-tight truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
                Flash Sales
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

          {/* Horizontal Scrollable Time Slots with swipe indicators */}
          <div className="relative">
            {canScrollLeft && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-0 bottom-0 w-7 bg-gradient-to-r from-[#45EE22] to-transparent z-10 rounded-l-[8px]"
                />
                <button
                  type="button"
                  onClick={() => scrollSlotsBy(-140)}
                  aria-label="Scroll earlier time slots"
                  className="absolute left-0.5 top-1/2 -translate-y-1/2 z-20 w-6 h-6 rounded-full bg-white/90 text-slate-900 shadow flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </>
            )}

            <div
              ref={slotStripRef}
              onScroll={updateSlotScrollIndicators}
              className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory px-1 py-1"
            >
              {FLASH_SALE_SLOTS.map((slot) => {
                const win = getSlotWindow(slot, now);
                const isActive = slot === selectedSlot;
                const statusPillClass =
                  win.status === 'ON GOING'
                    ? isActive
                      ? 'bg-[#E53935] text-white'
                      : 'bg-[#FFD600] text-slate-950'
                    : win.status === 'OVER'
                      ? isActive
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-black/25 text-white/85'
                      : isActive
                        ? 'bg-[#00C853]/15 text-[#007E33]'
                        : 'bg-white/25 text-white';

                return (
                  <button
                    key={slot}
                    ref={(el) => {
                      slotBtnRefs.current[slot] = el;
                    }}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className={`snap-center shrink-0 min-w-[78px] px-2.5 py-1.5 rounded-[10px] flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                      isActive
                        ? 'bg-white text-slate-950 scale-105 shadow-md font-extrabold'
                        : 'bg-black/15 hover:bg-black/25 text-white font-semibold'
                    }`}
                  >
                    <span className="tabular-nums font-extrabold leading-none">{slot}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none whitespace-nowrap ${statusPillClass}`}
                    >
                      {win.status}
                    </span>
                  </button>
                );
              })}
            </div>

            {canScrollRight && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 top-0 bottom-0 w-7 bg-gradient-to-l from-[#00C853] to-transparent z-10 rounded-r-[8px]"
                />
                <button
                  type="button"
                  onClick={() => scrollSlotsBy(140)}
                  aria-label="Scroll later time slots"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 z-20 w-6 h-6 rounded-full bg-white/90 text-slate-900 shadow flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* 2. Sticky Countdown + Urgency Bar */}
        <div className="bg-white dark:bg-[#181818] border-b border-slate-200 dark:border-white/10 px-2.5 sm:px-4 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                  slotWindow.status === 'ON GOING'
                    ? 'bg-[#E53935] flash-live-dot'
                    : slotWindow.status === 'COMING UP'
                      ? 'bg-amber-500'
                      : 'bg-slate-400'
                }`}
                aria-hidden="true"
              />
              <span className="font-bold text-slate-800 dark:text-white whitespace-nowrap">
                {slotWindow.status === 'COMING UP'
                  ? 'Starts in:'
                  : slotWindow.status === 'OVER'
                    ? 'Slot ended'
                    : 'Closing in:'}
              </span>

              {slotWindow.status !== 'OVER' && (
                <div className="flex items-center gap-1 tabular-nums" aria-live="polite">
                  <span className="flash-countdown-digit px-1.5 py-1 rounded-[5px] bg-[#E53935] text-white shadow-xs">
                    {countdown.hh}
                  </span>
                  <span className="font-extrabold text-[#E53935]">:</span>
                  <span className="flash-countdown-digit px-1.5 py-1 rounded-[5px] bg-[#E53935] text-white shadow-xs">
                    {countdown.mm}
                  </span>
                  <span className="font-extrabold text-[#E53935]">:</span>
                  <span className="flash-countdown-digit px-1.5 py-1 rounded-[5px] bg-[#E53935] text-white shadow-xs">
                    {countdown.ss}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300 font-semibold whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-[#00A844]" />
              <span>{slotWindow.endLabel}</span>
            </div>
          </div>

          {/* Live elapsed progress bar */}
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#00C853] via-[#FFD600] to-[#E53935] transition-all duration-700"
              style={{ width: `${slotWindow.elapsedPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Content Container */}
      <div className="max-w-[960px] mx-auto px-[7px] sm:px-4 pt-2 space-y-2">
        {/* 3. Instant Category Pills + Sort Dropdown */}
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

        {/* 4. Flash Sale Product Cards */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-[7px] sm:gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <FlashSaleSkeletonCard key={idx} />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-6 text-center space-y-2">
            <Flame className="w-7 h-7 text-orange-500 mx-auto" />
            <p className="font-bold text-slate-900 dark:text-white">
              No deals in {selectedCategory} for {selectedSlot}.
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
              const isSoldOut = stock.stockLeft === 0;
              const isAdded = addedIds.has(item.id);
              const isCoolingDown = cooldownIds.has(item.id);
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
                    isSoldOut ? 'opacity-75 grayscale-[35%]' : 'hover:border-[#00C853]/50 hover:shadow-md'
                  }`}
                >
                  {/* Left: 110x110 Clean Image + Yellow Discount Badge */}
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
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-[5px] bg-[#FFD600] text-slate-950 font-extrabold leading-none shadow-xs">
                        -{discountPct}%
                      </span>
                    )}
                    {isSoldOut && (
                      <span className="absolute inset-x-1 bottom-1 py-0.5 rounded bg-black/75 text-white text-center font-extrabold leading-none">
                        SOLD OUT
                      </span>
                    )}
                  </Link>

                  {/* Right: Title, Price, Stock Bar, Grab Button */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
                    <div>
                      <Link
                        to={productHref}
                        className="block font-bold text-slate-900 dark:text-white leading-snug line-clamp-2 hover:text-[#00A844]"
                      >
                        {cleanTitle}
                      </Link>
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
                    </div>

                    {/* Real Stock Progress Bar + Grab It CTA */}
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
