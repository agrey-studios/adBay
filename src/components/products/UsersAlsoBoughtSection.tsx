import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Product } from '../../types/marketplace';
import { ProductCard } from './ProductCard';
import { trackRecommendationEvent } from '../../lib/recommendationPrefs';

interface UsersAlsoBoughtSectionProps {
  productId: string;
  products: Product[];
}

export function UsersAlsoBoughtSection({
  productId,
  products,
}: UsersAlsoBoughtSectionProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const impressionSentRef = useRef<string | null>(null);
  const scrollStorageKey = `adbay_uab_scroll:${productId}`;

  // Restore carousel scroll position when returning from a clicked listing
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    try {
      const saved = window.sessionStorage.getItem(scrollStorageKey);
      if (saved) {
        const pos = Number(saved);
        if (Number.isFinite(pos) && pos > 0) {
          el.scrollLeft = pos;
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, [scrollStorageKey, products.length]);

  // Track impression once per product view
  useEffect(() => {
    if (products.length === 0) return;
    if (impressionSentRef.current === productId) return;
    impressionSentRef.current = productId;
    trackRecommendationEvent('also_bought', 'impression', productId);
  }, [productId, products.length]);

  if (products.length === 0) return null;

  const saveScrollPos = () => {
    try {
      if (trackRef.current) {
        window.sessionStorage.setItem(scrollStorageKey, String(trackRef.current.scrollLeft));
      }
    } catch {
      // Ignore storage errors
    }
  };

  const scrollShelf = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const firstItem = el.firstElementChild as HTMLElement | null;
    const stepWidth = firstItem
      ? firstItem.getBoundingClientRect().width + 3
      : Math.max(180, el.clientWidth / 2);
    el.scrollBy({
      left: direction === 'left' ? -stepWidth : stepWidth,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-[7px]" aria-label="Users Also Bought">
      <div className="rounded-[6px] sm:rounded-[8px] px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-2 bg-[#171717] text-white">
        <h2 className="text-[14px] sm:text-[16px] font-extrabold text-white tracking-tight truncate">
          Users Also Bought
        </h2>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => scrollShelf('left')}
            aria-label="Scroll Users Also Bought left"
            className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => scrollShelf('right')}
            aria-label="Scroll Users Also Bought right"
            className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* Horizontal carousel matching existing ProductShelf card sizing & scroll snap */}
      <div
        ref={trackRef}
        onScroll={saveScrollPos}
        className="flex items-stretch gap-[3px] overflow-x-auto no-scrollbar scroll-smooth pb-0.5 snap-x snap-mandatory"
      >
        {products.slice(0, 10).map((item) => (
          <div
            key={item.id}
            className="snap-start snap-always shrink-0 w-[calc((100%-3px)/2)] sm:w-[calc((100%-6px)/3)] lg:w-[calc((100%-15px)/6)] flex flex-col"
          >
            <ProductCard
              product={item}
              accentColor="#171717"
              hideCounts
              onCardClick={() => {
                saveScrollPos();
                trackRecommendationEvent('also_bought', 'click', item.id);
              }}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
