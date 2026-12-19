import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Package, ShoppingCart } from 'lucide-react';
import { Product } from '../../types/marketplace';
import { formatKES, getStockStatusLabel } from '../../utils/format';
import { useMarketplace } from '../../context/MarketplaceContext';
import { StarRating } from '../common/StarRating';

interface ProductCardProps {
  product: Product;
  compact?: boolean;
}

export function ProductCard({ product, compact = false }: ProductCardProps) {
  const { addToCart, toggleWishlist, wishlistIds } = useMarketplace();
  const [imgError, setImgError] = useState(false);
  const wished = wishlistIds.has(product.id);
  const stockStatus = getStockStatusLabel(product.stock);
  const discount =
    product.discountPercent ||
    (product.originalPriceKES && product.originalPriceKES > product.priceKES
      ? Math.round(((product.originalPriceKES - product.priceKES) / product.originalPriceKES) * 100)
      : 0);

  return (
    <article className="h-full group bg-white hover:bg-slate-50 dark:bg-[#181818] dark:hover:bg-[#282828] border border-slate-200 hover:border-slate-300 dark:border-white/5 dark:hover:border-white/15 rounded-[8px] overflow-hidden flex flex-col transition-all duration-200 shadow-xs hover:shadow-sm dark:shadow-none">
      <div className="relative p-2 pb-0">
        <Link
          to={`/product/${product.slug}`}
          className="block relative aspect-[4/3] bg-slate-100 dark:bg-[#242424] rounded-[6px] overflow-hidden"
        >
          {product.images[0] && !imgError ? (
            <img
              src={product.images[0]}
              alt={product.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-contain p-1.5 group-hover:scale-[1.04] transition-transform duration-200"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 dark:text-[#B3B3B3] gap-1">
              <Package className="w-7 h-7 opacity-60" />
              <span className="text-[11px]">adBay Product</span>
            </div>
          )}

          {discount > 0 && (
            <span className="absolute top-1.5 left-1.5 bg-[#EA580C] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-[4px] tabular-nums">
              -{discount}%
            </span>
          )}
          {product.condition === 'refurbished' && (
            <span className="absolute bottom-1.5 left-1.5 bg-black/80 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded-[4px]">
              Refurbished
            </span>
          )}
        </Link>

        <button
          type="button"
          onClick={() => toggleWishlist(product.id)}
          aria-label={wished ? 'Remove from wishlist' : 'Save to wishlist'}
          className={`absolute top-3 right-3 w-7 h-7 rounded-full flex items-center justify-center bg-white/90 dark:bg-black/75 backdrop-blur-sm border border-slate-200 dark:border-white/10 shadow-xs transition-colors ${
            wished
              ? 'text-[#15803D] dark:text-[#1DB954]'
              : 'text-slate-500 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white'
          }`}
        >
          <Heart className={`w-3.5 h-3.5 ${wished ? 'fill-current' : ''}`} />
        </button>
      </div>

      <div className="p-2 sm:p-2.5 flex-1 flex flex-col">
        <Link
          to={`/product/${product.slug}`}
          className="text-[12.5px] font-normal text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#1DB954] line-clamp-2 leading-[1.32] mb-1 min-h-[2.64em] transition-colors"
        >
          {product.name}
        </Link>

        {!compact && (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#B3B3B3] mb-1.5 flex-wrap">
            <StarRating rating={product.ratingAvg ?? 4.8} size="xs" showScore />
            <span className="tabular-nums">({product.reviewCount ?? 0})</span>
            {Array.isArray(product.handlingTags) && product.handlingTags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="px-1.5 py-0.5 rounded-[4px] bg-amber-50 dark:bg-[#F59E0B]/15 text-amber-700 dark:text-[#FBBF24] text-[9px] font-bold uppercase"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        <div className="mt-auto pt-1">
          {stockStatus.isLowStock && (
            <p className="text-[10.5px] font-semibold text-amber-600 dark:text-[#F59E0B] mb-0.5">
              {stockStatus.label}
            </p>
          )}
          <div className="flex items-baseline gap-1.5 mb-1.5">
            <span className="text-[14px] font-bold text-slate-900 dark:text-white tabular-nums">
              {formatKES(product.priceKES)}
            </span>
            {product.originalPriceKES && product.originalPriceKES > product.priceKES && (
              <span className="text-[11px] text-slate-400 dark:text-[#B3B3B3] line-through tabular-nums">
                {formatKES(product.originalPriceKES)}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={product.stock <= 0}
            onClick={() => addToCart(product, 1, product.variations?.[0]?.options?.[0])}
            className="w-full py-1.5 px-2.5 bg-[#1DB954] hover:bg-[#1ed760] disabled:bg-slate-200 dark:disabled:bg-[#2A2A2A] disabled:text-slate-400 dark:disabled:text-[#B3B3B3] disabled:cursor-not-allowed text-black text-[12px] font-bold rounded-full inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>{product.stock > 0 ? 'Add to Cart' : 'Out of Stock'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
