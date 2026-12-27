import { type ReactNode, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Product } from '../../types/marketplace';
import { ProductCard } from './ProductCard';

interface ProductShelfProps {
  title: string;
  seeAllLink?: string;
  products: Product[];
  compact?: boolean;
  headerColorClass?: string;
  accentColor?: string;
  badge?: ReactNode;
  showStockBar?: boolean;
}

export function ProductShelf({
  title,
  seeAllLink,
  products,
  compact = false,
  headerColorClass = 'bg-[#171717] text-white',
  accentColor,
  badge,
  showStockBar = false,
}: ProductShelfProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const resolvedAccentColor =
    accentColor || headerColorClass.match(/bg-\[(#[0-9a-fA-F]{6})\]/)?.[1] || '#171717';

  if (products.length === 0) return null;

  const scrollShelf = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const firstItem = el.firstElementChild as HTMLElement | null;
    const stepWidth = firstItem ? firstItem.getBoundingClientRect().width + 3 : Math.max(180, el.clientWidth / 2);
    el.scrollBy({
      left: direction === 'left' ? -stepWidth : stepWidth,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-[7px]">
      <div className={`rounded-[6px] sm:rounded-[8px] px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-2 ${headerColorClass}`}>
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <h2 className="text-[14px] sm:text-[16px] font-extrabold text-white tracking-tight truncate">
            {title}
          </h2>
          {badge}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollShelf('left')}
              aria-label={`Scroll ${title} left`}
              className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => scrollShelf('right')}
              aria-label={`Scroll ${title} right`}
              className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
          {seeAllLink && (
            <Link
              to={seeAllLink}
              className="text-[11.5px] font-bold text-[#9DFC03] hover:text-white hover:underline whitespace-nowrap shrink-0 ml-1"
            >
              View All
            </Link>
          )}
        </div>
      </div>

      {/* Exact full-card snapping: 2 cards mobile, 3 cards tablet, 6 cards desktop */}
      <div
        ref={trackRef}
        className="flex items-stretch gap-[3px] overflow-x-auto no-scrollbar scroll-smooth pt-1 pb-1 snap-x snap-mandatory"
      >
        {products.map((product) => (
          <div
            key={product.id}
            className="snap-start snap-always shrink-0 w-[calc((100%-3px)/2)] sm:w-[calc((100%-6px)/3)] lg:w-[calc((100%-15px)/6)] flex flex-col"
          >
            <ProductCard
              product={product}
              compact={compact}
              accentColor={resolvedAccentColor}
              showStockBar={showStockBar}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
