import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Heart, Package, ShoppingCart } from 'lucide-react';
import { Product } from '../../types/marketplace';
import { formatKES, getStockStatusLabel } from '../../utils/format';
import { useMarketplace } from '../../context/MarketplaceContext';
import { StarRating } from '../common/StarRating';

// Preserved map for section accent compatibility
const ADD_TO_CART_OUTLINE_MAP: Record<string, string> = {
  '#171717':
    'bg-white border border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] hover:border-[#15803D] hover:text-[#15803D] active:bg-[#E6F4EA] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] dark:hover:bg-[#15803D]/20',
  '#C2410C':
    'bg-white border border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] hover:border-[#15803D] hover:text-[#15803D] active:bg-[#E6F4EA] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] dark:hover:bg-[#15803D]/20',
  '#3730A3':
    'bg-white border border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] hover:border-[#15803D] hover:text-[#15803D] active:bg-[#E6F4EA] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] dark:hover:bg-[#15803D]/20',
  '#15803D':
    'bg-white border border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] hover:border-[#15803D] hover:text-[#15803D] active:bg-[#E6F4EA] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] dark:hover:bg-[#15803D]/20',
  '#6D28D9':
    'bg-white border border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] hover:border-[#15803D] hover:text-[#15803D] active:bg-[#E6F4EA] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] dark:hover:bg-[#15803D]/20',
  '#334155':
    'bg-white border border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] hover:border-[#15803D] hover:text-[#15803D] active:bg-[#E6F4EA] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] dark:hover:bg-[#15803D]/20',
  '#1F2937':
    'bg-white border border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] hover:border-[#15803D] hover:text-[#15803D] active:bg-[#E6F4EA] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] dark:hover:bg-[#15803D]/20',
  '#0F766E':
    'bg-white border border-[#15803D] text-[#15803D] hover:bg-[#E6F4EA] hover:border-[#15803D] hover:text-[#15803D] active:bg-[#E6F4EA] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] dark:hover:bg-[#15803D]/20',
};

export function getAddToCartOutlineClass(accentColor?: string): string {
  const key = (accentColor || '#15803D').toUpperCase();
  return ADD_TO_CART_OUTLINE_MAP[key] || ADD_TO_CART_OUTLINE_MAP['#15803D'];
}


interface ProductCardProps {
  product: Product;
  compact?: boolean;
  accentColor?: string;
  showStockBar?: boolean;
  hideCounts?: boolean;
  onCardClick?: () => void;
}

export function ProductCard({
  product,
  accentColor = '#15803D',
  showStockBar = false,
  hideCounts = false,
  onCardClick,
}: ProductCardProps) {
  const { addToCart, toggleWishlist, wishlistIds, showToast } = useMarketplace();
  const [imgError, setImgError] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [addCooldown, setAddCooldown] = useState(false);
  const [optimisticAddedQty, setOptimisticAddedQty] = useState(0);
  const addedTimerRef = useRef<number | null>(null);
  const cooldownTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) window.clearTimeout(addedTimerRef.current);
      if (cooldownTimerRef.current) window.clearTimeout(cooldownTimerRef.current);
    };
  }, []);

  const wished = wishlistIds.has(product.id);
  const displayStock = Math.max(0, Math.floor(product.stock) - optimisticAddedQty);
  const stockStatus = getStockStatusLabel(displayStock);
  const hasRealDiscount =
    typeof product.originalPriceKES === 'number' &&
    product.originalPriceKES > product.priceKES &&
    product.priceKES > 0;
  const discount = hasRealDiscount
    ? Math.round((((product.originalPriceKES as number) - product.priceKES) / (product.originalPriceKES as number)) * 100)
    : 0;
  const hasRealReviews = !product.isDemo && (product.reviewCount ?? 0) > 0 && (product.ratingAvg ?? 0) > 0;
  const dispatchTown = product.deliveryLocations?.[0];
  const deliveryLabel = product.freeDelivery
    ? 'Free delivery'
    : typeof product.deliveryFeeKES === 'number' && product.deliveryFeeKES > 0
      ? `Delivery ${formatKES(product.deliveryFeeKES)}`
      : 'Delivery calculated at checkout';

  const outlineClass = getAddToCartOutlineClass(accentColor);

  const handleAdd = async () => {
    if (displayStock <= 0 || addCooldown) return;
    setAddCooldown(true);
    setOptimisticAddedQty((prev) => prev + 1);
    setJustAdded(true);
    window.dispatchEvent(new CustomEvent('adbay:cart-bounce'));

    if (cooldownTimerRef.current) window.clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = window.setTimeout(() => setAddCooldown(false), 800);

    if (addedTimerRef.current) window.clearTimeout(addedTimerRef.current);
    addedTimerRef.current = window.setTimeout(() => setJustAdded(false), 1500);

    try {
      await addToCart(product, 1, product.variations?.[0]?.options?.[0]);
      showToast('Added to cart', 'success', { actionLabel: 'View Cart', actionLink: '/cart' });
    } catch {
      setOptimisticAddedQty((prev) => Math.max(0, prev - 1));
      setJustAdded(false);
    }
  };

  return (
    <article className="m-[2px] h-[calc(100%-4px)] w-[calc(100%-4px)] group bg-white hover:bg-slate-50/60 dark:bg-[#181818] dark:hover:bg-[#202022] border border-slate-200 hover:border-slate-300 dark:border-white/15 dark:hover:border-white/25 rounded-[8px] overflow-hidden flex flex-col p-[8px] gap-[6px] transition-all duration-200 shadow-[0_1px_4px_rgba(0,0,0,0.06)] dark:shadow-none">
      {/* Product Image (1:1 cover, no black bars) */}
      <div className="relative">
        <Link
          to={`/product/${product.slug}`}
          onClick={onCardClick}
          className="block relative aspect-square bg-white dark:bg-[#242424] rounded-[8px] overflow-hidden"
        >
          {product.images[0] && !imgError ? (
            <img
              src={product.images[0]}
              alt={product.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 dark:text-[#B3B3B3] gap-1">
              <Package className="w-7 h-7 opacity-60" />
              <span className="text-[11px]">Bonlee Product</span>
            </div>
          )}

          {/* Top-left stack: genuine Discount pill + non-New condition badge */}
          <div className="absolute top-1.5 left-1.5 flex flex-col items-start gap-1 z-10">
            {discount > 0 && (
              <span className="bg-[#EA580C] text-white text-[11px] font-bold px-[6px] h-[20px] rounded-full inline-flex items-center tabular-nums leading-none">
                -{discount}%
              </span>
            )}
            {product.condition === 'refurbished' && (
              <span className="inline-flex items-center gap-0.5 bg-[#0F172A] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-[4px] leading-none">
                <span>Refurbished</span>
                <Check className="w-2.5 h-2.5 text-[#9DFC03] shrink-0" strokeWidth={3} />
              </span>
            )}
            {String(product.condition) === 'used' && (
              <span className="inline-flex items-center bg-slate-700 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-[4px] leading-none">
                Used
              </span>
            )}
          </div>
        </Link>

        {/* Top-right Wishlist Heart — 28px visual circle, 32px tappable target */}
        <button
          type="button"
          onClick={() => toggleWishlist(product.id)}
          aria-label={wished ? 'Remove from wishlist' : 'Save to Wishlist'}
          title={wished ? 'Remove from wishlist' : 'Save to Wishlist'}
          className={`absolute top-1.5 right-1.5 z-20 w-[28px] h-[28px] after:content-[''] after:absolute after:-inset-[2px] rounded-full flex items-center justify-center bg-white/95 dark:bg-black/80 border shadow-xs transition-colors cursor-pointer ${
            wished
              ? 'border-[#15803D] text-[#15803D] dark:border-[#4ADE80] dark:text-[#4ADE80]'
              : 'border-slate-300 text-slate-600 hover:text-[#15803D] hover:border-[#15803D] dark:border-white/20 dark:text-[#D4D4D4]'
          }`}
        >
          <Heart className={`w-4 h-4 ${wished ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* Card Body */}
      <div className="flex-1 flex flex-col gap-[4px]">
        {/* Exact 2-Line Product Title with fixed 2-line height and full-title tooltip */}
        <Link
          to={`/product/${product.slug}`}
          onClick={onCardClick}
          title={product.name}
          className="product-title-2lines text-[13px] lg:text-[14px] font-bold leading-[1.3] text-slate-950 dark:text-white hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors break-words"
        >
          {product.name}
        </Link>

        {/* Real verified-purchase rating only; hide stars when no reviews */}
        {!hideCounts && hasRealReviews ? (
          <div className="flex items-center gap-1 text-[11px] leading-none text-slate-500 dark:text-[#B3B3B3] whitespace-nowrap overflow-hidden">
            <StarRating
              rating={product.ratingAvg ?? 0}
              size="xs"
              showScore
              scoreClassName="text-[11px] font-medium text-slate-600 dark:text-[#B3B3B3]"
            />
            <span className="tabular-nums text-[11px]">({product.reviewCount})</span>
            <span className="text-[10px] font-semibold text-[#15803D] dark:text-[#4ADE80] truncate">
              · Verified
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1 text-[10.5px] leading-none text-slate-500 dark:text-[#B3B3B3] whitespace-nowrap overflow-hidden">
            <span className="font-semibold text-[#15803D] dark:text-[#4ADE80] shrink-0">
              {product.condition !== 'new' ? (product.condition === 'refurbished' ? 'Refurbished' : 'Used') : 'New Product'}
            </span>
            {dispatchTown && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{dispatchTown}</span>
              </>
            )}
          </div>
        )}

        {/* Marketplace Seller & Delivery info */}
        <div className="flex flex-col gap-0.5 text-[10.5px] leading-tight text-slate-500 dark:text-[#A3A3A3]">
          <p className="truncate" title={`Sold by ${product.sellerName}`}>
            Sold by <span className="font-medium text-slate-700 dark:text-slate-200">{product.sellerName || 'Verified Seller'}</span>
          </p>
          <p className={`truncate ${product.freeDelivery ? 'text-[#15803D] dark:text-[#4ADE80] font-semibold' : ''}`}>
            {deliveryLabel}
          </p>
        </div>

        {/* Price + Old Price + Stock Bar + Compact Pill Add to Cart */}
        <div className="mt-auto pt-[2px] flex flex-col gap-[6px]">
          <div className="flex items-baseline gap-1.5 whitespace-nowrap overflow-hidden">
            <span className="text-[14px] lg:text-[16px] font-bold text-slate-950 dark:text-white tabular-nums leading-tight">
              {formatKES(product.priceKES)}
            </span>
            {product.originalPriceKES && product.originalPriceKES > product.priceKES && (
              <span className="text-[11px] text-slate-500 dark:text-[#A3A3A3] line-through tabular-nums">
                {formatKES(product.originalPriceKES)}
              </span>
            )}
          </div>

          {showStockBar ? (
            (() => {
              const totalEst = Math.max(displayStock + (product.salesCount ? Math.min(20, Math.round(product.salesCount * 0.1)) : 8), displayStock, 1);
              const pctLeft = displayStock <= 0 ? 0 : Math.min(100, Math.max(4, Math.round((displayStock / totalEst) * 100)));
              return (
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        displayStock <= 0
                          ? 'bg-slate-400'
                          : pctLeft < 20
                            ? 'bg-red-500'
                            : pctLeft <= 55
                              ? 'bg-orange-500'
                              : 'bg-[#00C853]'
                      }`}
                      style={{ width: `${pctLeft}%` }}
                    />
                  </div>
                  <p
                    className={`text-[11px] font-bold leading-none ${
                      displayStock <= 0
                        ? 'text-slate-500'
                        : pctLeft < 20
                          ? 'text-[#E53935]'
                          : 'text-[#EA580C] dark:text-[#FB923C]'
                    }`}
                  >
                    {displayStock <= 0 ? 'Sold out' : `Only ${displayStock} left`}
                  </p>
                </div>
              );
            })()
          ) : (
            stockStatus.isLowStock && (
              <p className="text-[11px] font-bold text-[#EA580C] dark:text-[#FB923C] leading-none">
                Only {Math.max(1, displayStock)} left
              </p>
            )
          )}

          <button
            type="button"
            disabled={displayStock <= 0 || addCooldown}
            onClick={() => void handleAdd()}
            className={`w-full h-[28px] lg:h-[32px] px-[10px] py-[6px] rounded-full text-[11px] lg:text-[12px] font-bold inline-flex items-center justify-center gap-[4px] transition-colors whitespace-nowrap leading-none cursor-pointer ${
              displayStock <= 0
                ? 'bg-white dark:bg-[#181818] border border-slate-300 dark:border-white/20 text-slate-400 dark:text-[#737373] cursor-not-allowed'
                : justAdded
                  ? 'bg-[#00C853] border border-[#00C853] text-white'
                  : `${outlineClass} disabled:opacity-75`
            }`}
          >
            {displayStock <= 0 ? (
              <span>Out of Stock</span>
            ) : justAdded ? (
              <>
                <span>Added ✓</span>
              </>
            ) : (
              <>
                <ShoppingCart className="w-[14px] h-[14px] lg:w-4 lg:h-4 shrink-0" />
                <span>Add to Cart</span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
