import { useRef } from 'react';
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
}

export function ProductShelf({
  title,
  seeAllLink,
  products,
  compact = false,
  headerColorClass = 'bg-[#171717] text-white',
  accentColor,
}: ProductShelfProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const resolvedAccentColor =
    accentColor || headerColorClass.match(/bg-\[(#[0-9a-fA-F]{6})\]/)?.[1] || '#171717';

  if (products.length === 0) return null;

  const scrollShelf = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(260, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section className="space-y-2">
      <div className={`rounded-[8px] px-3 sm:px-3.5 py-2 flex items-center justify-between gap-2 ${headerColorClass}`}>
        <h2 className="text-[14px] sm:text-[16px] font-extrabold text-white tracking-tight truncate">
          {title}
        </h2>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollShelf('left')}
              aria-label={`Scroll ${title} left`}
              className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scrollShelf('right')}
              aria-label={`Scroll ${title} right`}
              className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {seeAllLink && (
            <Link
              to={seeAllLink}
              className="text-[11.5px] font-bold text-[#9DFC03] hover:text-white hover:underline whitespace-nowrap shrink-0 ml-1"
            >
              Show all
            </Link>
          )}
        </div>
      </div>

      <div
        ref={trackRef}
        className="flex items-stretch gap-2 sm:gap-2.5 overflow-x-auto no-scrollbar scroll-smooth pb-0.5 snap-x snap-mandatory"
      >
        {products.map((product) => (
          <div
            key={product.id}
            className="snap-start shrink-0 w-[162px] sm:w-[196px] lg:w-[205px] flex flex-col"
          >
            <ProductCard product={product} compact={compact} accentColor={resolvedAccentColor} />
          </div>
        ))}
      </div>
    </section>
  );
}
