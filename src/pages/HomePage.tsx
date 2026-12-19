import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Flame,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { ProductShelf } from '../components/products/ProductShelf';
import { ProductCard } from '../components/products/ProductCard';
import { SeoHead } from '../components/common/SeoHead';
import { BrandLogo } from '../components/common/BrandLogo';
import { IMG_HERO_BANNER } from '../data/seedCatalog';

const CATEGORY_TILE_ACCENTS = [
  'from-emerald-600 to-emerald-900',
  'from-amber-600 to-orange-900',
  'from-sky-600 to-slate-900',
  'from-rose-600 to-rose-900',
  'from-violet-600 to-indigo-900',
  'from-teal-600 to-teal-900',
  'from-orange-600 to-stone-900',
  'from-cyan-600 to-slate-900',
];

const OFFERS_BATCH_SIZE = 8;

export function HomePage() {
  const {
    categories,
    brands,
    products,
    promotions,
    recentlyViewedIds,
    siteContent,
    sellerProfile,
  } = useMarketplace();

  const categoryTrackRef = useRef<HTMLDivElement>(null);
  const [visibleOffersCount, setVisibleOffersCount] = useState(OFFERS_BATCH_SIZE);

  const mainBanner = promotions[0];

  const recommended = useMemo(() => {
    const featured = products.filter((p) => p.isFeatured);
    return (featured.length > 0 ? featured : products).slice(0, 12);
  }, [products]);

  const todaysDeals = useMemo(() => {
    const deals = products.filter((p) => p.isFlashDeal || (p.discountPercent ?? 0) >= 15);
    return (deals.length > 0 ? deals : products).slice(0, 12);
  }, [products]);

  const trending = useMemo(
    () =>
      [...products]
        .sort(
          (a, b) =>
            (b.ratingAvg ?? 0) * 100 +
            (b.salesCount ?? 0) -
            ((a.ratingAvg ?? 0) * 100 + (a.salesCount ?? 0))
        )
        .slice(0, 12),
    [products]
  );

  const bestSellers = useMemo(
    () => [...products].sort((a, b) => (b.salesCount ?? 0) - (a.salesCount ?? 0)).slice(0, 12),
    [products]
  );

  const newArrivals = useMemo(() => [...products].reverse().slice(0, 12), [products]);

  const recentlyViewed = useMemo(() => {
    const map = new Map(products.map((p) => [p.id, p]));
    return recentlyViewedIds.map((id) => map.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [recentlyViewedIds, products]);

  const categoryImageMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (!map.has(p.categoryId) && p.images[0]) {
        map.set(p.categoryId, p.images[0]);
      }
    }
    return map;
  }, [products]);

  const topCategories = useMemo(
    () => categories.filter((c) => !c.parentId),
    [categories]
  );

  const visibleOffers = useMemo(
    () => products.slice(0, visibleOffersCount),
    [products, visibleOffersCount]
  );

  const hasMoreOffers = visibleOffersCount < products.length;

  const scrollCategories = (direction: 'left' | 'right') => {
    const el = categoryTrackRef.current;
    if (!el) return;
    const distance = Math.max(240, el.clientWidth * 0.75);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <div className="min-h-full bg-gradient-to-b from-[#1DB954]/8 via-[#F6F7F9] to-[#F6F7F9] dark:from-[#1DB954]/12 dark:via-[#121212] dark:to-[#121212] px-3 sm:px-5 py-3 sm:py-3.5 space-y-4 sm:space-y-5">
      <SeoHead
        title={siteContent.seoDefaultTitle}
        description={siteContent.seoDefaultDescription}
        canonicalPath="/"
      />

      {/* Official Brands — Thin Pill Strip at Homepage Top (No Descriptions) */}
      {brands.length > 0 && (
        <section aria-label="Official Brands" className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          <Link
            to="/brands"
            className="inline-flex items-center gap-1 text-[11.5px] font-bold text-purple-700 dark:text-purple-300 shrink-0 pr-1 hover:underline"
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>Official Brands</span>
          </Link>
          <div className="flex items-center gap-1.5">
            {brands.map((b) => (
              <Link
                key={b.id}
                to={`/shop?brand=${encodeURIComponent(b.name)}`}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-white hover:bg-slate-100 dark:bg-[#181818] dark:hover:bg-[#242424] border border-slate-200 dark:border-white/10 text-[11.5px] font-medium text-slate-800 dark:text-white whitespace-nowrap shrink-0 transition-colors"
              >
                <BrandLogo brand={b} size="xs" />
                <span>{b.name}</span>
                <BadgeCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" aria-label="Verified Brand" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Promotional Hero Banner */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
        <div className="xl:col-span-8 relative overflow-hidden rounded-[8px] bg-[#181818] border border-slate-200 dark:border-white/10 min-h-[205px] sm:min-h-[245px] flex items-center shadow-sm dark:shadow-none">
          <img
            src={mainBanner?.imageUrl || IMG_HERO_BANNER}
            alt={mainBanner?.title || 'adBay Marketplace'}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#000000] via-[#000000]/80 to-transparent" />
          <div className="relative z-10 p-4 sm:p-6 max-w-xl space-y-2">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#1DB954]">
              <Flame className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>Trusted Retail Multivendor Marketplace</span>
            </span>
            <h1 className="text-[20px] sm:text-[28px] font-extrabold text-white leading-[1.15] tracking-tight">
              {mainBanner?.title || siteContent.homepageHeadline}
            </h1>
            <p className="text-[12.5px] sm:text-[13px] text-white/80 leading-snug">
              {mainBanner?.subtitle || siteContent.homepageSubheadline}
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                to={mainBanner?.ctaLink || '/deals'}
                className="px-4 sm:px-5 py-2 bg-[#1DB954] hover:bg-[#1ed760] text-black font-extrabold text-[12.5px] rounded-full inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <span>{mainBanner?.ctaText || 'Shop Today’s Deals'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              {!sellerProfile && (
                <Link
                  to="/sell"
                  className="px-4 py-2 bg-white/15 hover:bg-white/25 text-white font-bold text-[12.5px] rounded-full border border-white/20 backdrop-blur-xs transition-colors whitespace-nowrap"
                >
                  Sell on adBay
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Right Highlight Quick-Action Cards */}
        <div className="xl:col-span-4 grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-2 items-stretch">
          <Link
            to="/deals"
            className="h-full bg-white hover:bg-slate-50 dark:bg-[#181818] dark:hover:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-center gap-3 transition-colors shadow-xs dark:shadow-none"
          >
            <div className="w-9 h-9 rounded-[7px] bg-[#EA580C]/15 dark:bg-[#EA580C]/20 text-[#EA580C] dark:text-[#F59E0B] flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                Flash Deals &amp; Price Drops
              </p>
              <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] truncate">
                Up to 45% off top electronics
              </p>
            </div>
          </Link>

          <Link
            to="/brands"
            className="h-full bg-white hover:bg-slate-50 dark:bg-[#181818] dark:hover:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-center gap-3 transition-colors shadow-xs dark:shadow-none"
          >
            <div className="w-9 h-9 rounded-[7px] bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
              <BadgeCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                Official Brands
              </p>
              <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] truncate">
                {brands.length} verified brand stores
              </p>
            </div>
          </Link>

          <div className="h-full bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-center gap-3 shadow-xs dark:shadow-none">
            <div className="w-9 h-9 rounded-[7px] bg-emerald-500/15 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                M-Pesa STK &amp; Nationwide Delivery
              </p>
              <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] truncate">
                Instant checkout &amp; tracked dispatch
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Shop by Category Carousel (Compact Card Height) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] sm:text-[18px] font-extrabold text-slate-900 dark:text-white tracking-tight">
            Shop by Category
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollCategories('left')}
                aria-label="Scroll categories left"
                className="w-7 h-7 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-white flex items-center justify-center transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollCategories('right')}
                aria-label="Scroll categories right"
                className="w-7 h-7 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-white flex items-center justify-center transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <Link
              to="/categories"
              className="text-[12px] font-bold text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white hover:underline whitespace-nowrap shrink-0 ml-1"
            >
              Show all
            </Link>
          </div>
        </div>

        <div
          ref={categoryTrackRef}
          className="flex gap-2 overflow-x-auto no-scrollbar scroll-smooth pb-0.5 snap-x snap-mandatory"
        >
          {topCategories.map((cat, idx) => {
            const thumb = cat.imageUrl || categoryImageMap.get(cat.id);
            const accent = CATEGORY_TILE_ACCENTS[idx % CATEGORY_TILE_ACCENTS.length];
            return (
              <Link
                key={cat.id}
                to={`/category/${cat.slug}`}
                className={`group relative overflow-hidden rounded-[8px] bg-gradient-to-br ${accent} border border-black/10 dark:border-white/10 px-3 py-2 h-[58px] sm:h-[64px] w-[148px] sm:w-[168px] shrink-0 snap-start flex flex-col justify-between hover:scale-[1.02] transition-transform shadow-xs`}
              >
                <span className="text-[12px] sm:text-[12.5px] font-extrabold text-white leading-tight max-w-[72%] line-clamp-2 z-10">
                  {cat.name}
                </span>
                <span className="text-[10px] text-white/85 z-10 tabular-nums">
                  {cat.subcategories?.length || 0} subcategories
                </span>
                {thumb && (
                  <img
                    src={thumb}
                    alt={cat.name}
                    referrerPolicy="no-referrer"
                    className="absolute -right-1.5 -bottom-1.5 w-10 h-10 object-contain rounded-[6px] bg-black/25 p-1 rotate-12 group-hover:rotate-6 transition-transform"
                  />
                )}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Horizontal Product Shelves */}
      <ProductShelf
        title="Recommended for You"
        seeAllLink="/shop"
        products={recommended}
      />

      <ProductShelf
        title="Today's Best Deals"
        seeAllLink="/deals"
        products={todaysDeals}
      />

      <ProductShelf
        title="Trending Products"
        seeAllLink="/shop?sort=popular"
        products={trending}
      />

      <ProductShelf
        title="Best Sellers"
        seeAllLink="/shop?sort=popular"
        products={bestSellers}
      />

      <ProductShelf
        title="New Arrivals"
        seeAllLink="/shop?sort=newest"
        products={newArrivals}
      />

      {recentlyViewed.length > 0 && (
        <ProductShelf
          title="Recently Viewed"
          seeAllLink="/shop"
          products={recentlyViewed}
          compact
        />
      )}

      {/* More Offers — All Marketplace Products with Load More */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] sm:text-[18px] font-extrabold text-slate-900 dark:text-white tracking-tight">
            More Offers
          </h2>
          <Link
            to="/shop"
            className="text-[12px] font-bold text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white hover:underline whitespace-nowrap shrink-0"
          >
            Show all
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-2.5 items-stretch">
          {visibleOffers.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>

        {hasMoreOffers && (
          <div className="flex justify-center pt-1.5">
            <button
              type="button"
              onClick={() => setVisibleOffersCount((prev) => prev + OFFERS_BATCH_SIZE)}
              className="px-5 py-2 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white text-[12.5px] font-bold transition-colors shadow-xs dark:shadow-none"
            >
              Load more
            </button>
          </div>
        )}
      </section>

      {/* Marketplace Value Pillars */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 items-stretch">
        <div className="h-full bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-start gap-2.5 shadow-xs dark:shadow-none">
          <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-[13px] font-bold text-slate-900 dark:text-white">Nationwide Delivery</h3>
            <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
              Track parcel handoffs from Nairobi, Mombasa, Kisumu &amp; Eldoret hubs right to your door.
            </p>
          </div>
        </div>
        <div className="h-full bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-start gap-2.5 shadow-xs dark:shadow-none">
          <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-[13px] font-bold text-slate-900 dark:text-white">Transparent 7% Seller Fee</h3>
            <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
              Sellers keep 93% of product sales with automated weekly Monday M-Pesa &amp; bank payouts.
            </p>
          </div>
        </div>
        <div className="h-full bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 flex items-start gap-2.5 shadow-xs dark:shadow-none">
          <Sparkles className="w-4 h-4 text-amber-500 dark:text-[#F59E0B] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-[13px] font-bold text-slate-900 dark:text-white">Consolidated Multi-Seller Cart</h3>
            <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
              Buy from multiple independent stores in one seamless M-Pesa STK Push payment.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
