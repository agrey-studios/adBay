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
}

export function ProductShelf({
  title,
  seeAllLink,
  products,
  compact = false,
}: ProductShelfProps) {
  const trackRef = useRef<HTMLDivElement>(null);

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
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] sm:text-[18px] font-extrabold text-slate-900 dark:text-white tracking-tight truncate">
          {title}
        </h2>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => scrollShelf('left')}
              aria-label={`Scroll ${title} left`}
              className="w-7 h-7 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-white flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollShelf('right')}
              aria-label={`Scroll ${title} right`}
              className="w-7 h-7 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-white flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {seeAllLink && (
            <Link
              to={seeAllLink}
              className="text-[12px] font-bold text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white hover:underline whitespace-nowrap shrink-0 ml-1"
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
            <ProductCard product={product} compact={compact} />
          </div>
        ))}
      </div>
    </section>
  );
}
