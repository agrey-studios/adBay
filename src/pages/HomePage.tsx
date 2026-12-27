import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Flame,
  Lock,
  RotateCcw,
  ShieldCheck,
  Truck,
  Zap,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { ProductShelf } from '../components/products/ProductShelf';
import { ProductCard } from '../components/products/ProductCard';
import { SeoHead } from '../components/common/SeoHead';
import { BrandLogo } from '../components/common/BrandLogo';
import { FlashSaleCountdown } from '../components/common/FlashSaleCountdown';
import { IMG_HERO_BANNER } from '../data/seedCatalog';
import { formatKES } from '../utils/format';

const BEST_SELLERS_BATCH_SIZE = 6;
const OFFERS_BATCH_SIZE = 6;

export function HomePage() {
  const {
    categories,
    brands,
    products,
    promotions,
    recentlyViewedIds,
    siteContent,
    sellerProfile,
    isAdmin,
    openBecomePartnerModal,
  } = useMarketplace();

  const brandTrackRef = useRef<HTMLDivElement>(null);
  const promoTrackRef = useRef<HTMLDivElement>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [visibleBestSellersCount, setVisibleBestSellersCount] = useState(BEST_SELLERS_BATCH_SIZE);
  const [visibleOffersCount, setVisibleOffersCount] = useState(OFFERS_BATCH_SIZE);

  // Compute real pricing & discount metadata for every hero card from live products
  const getHeroOfferLabel = useMemo(() => {
    const activeProducts = products.filter((p) => p.priceKES > 0);
    const globalMinPrice =
      activeProducts.length > 0 ? Math.min(...activeProducts.map((p) => p.priceKES)) : 0;
    const globalMaxDiscount =
      activeProducts.length > 0 ? Math.max(...activeProducts.map((p) => p.discountPercent ?? 0)) : 0;

    return (ctaLink: string, title: string): { primary: string; secondary?: string } => {
      const lowerLink = (ctaLink || '').toLowerCase();
      const lowerTitle = (title || '').toLowerCase();

      let matched = activeProducts;
      if (lowerLink.includes('/category/')) {
        const slug = lowerLink.split('/category/')[1]?.split('?')[0]?.trim();
        const catMatch = categories.find((c) => c.slug === slug);
        if (catMatch) {
          const subset = activeProducts.filter((p) => p.categoryId === catMatch.id);
          if (subset.length > 0) matched = subset;
        }
      } else if (lowerLink.includes('/deals') || lowerTitle.includes('flash') || lowerTitle.includes('deal')) {
        const subset = activeProducts.filter((p) => p.isFlashDeal || (p.discountPercent ?? 0) > 0);
        if (subset.length > 0) matched = subset;
      } else if (lowerTitle.includes('kitchen') || lowerTitle.includes('coffee')) {
        const subset = activeProducts.filter((p) => p.categoryId === 'kitchen-dining' || p.categoryId === 'home-living');
        if (subset.length > 0) matched = subset;
      } else if (lowerTitle.includes('computer') || lowerTitle.includes('work') || lowerTitle.includes('study')) {
        const subset = activeProducts.filter((p) => p.categoryId === 'computers-accessories' || p.categoryId === 'electronics');
        if (subset.length > 0) matched = subset;
      }

      const minPrice = matched.length > 0 ? Math.min(...matched.map((p) => p.priceKES)) : globalMinPrice;
      const maxDiscount = matched.length > 0 ? Math.max(...matched.map((p) => p.discountPercent ?? 0)) : globalMaxDiscount;

      if (maxDiscount > 0 && minPrice > 0) {
        return {
          primary: `Up to ${maxDiscount}% off`,
          secondary: `From ${formatKES(minPrice)}`,
        };
      }
      if (minPrice > 0) {
        return { primary: `From ${formatKES(minPrice)}` };
      }
      return { primary: 'Verified Deals' };
    };
  }, [products, categories]);

  const promoSlides = useMemo(() => {
    const base = promotions.map((p, idx) => ({
      id: p.id || `promo-${idx}`,
      title: p.title,
      subtitle: p.subtitle || siteContent.homepageSubheadline,
      ctaText: p.ctaText || 'Shop Now',
      ctaLink: p.ctaLink || '/deals',
      imageUrl: p.imageUrl || IMG_HERO_BANNER,
      badge: idx === 0 ? 'Flash Deals' : idx === 1 ? 'Work & Study' : 'Home & Kitchen',
      offer: getHeroOfferLabel(p.ctaLink || '/deals', p.title || ''),
    }));

    const extras = [
      {
        id: 'fallback-deals',
        title: siteContent.homepageHeadline || 'Flash Deals & Price Drops',
        subtitle: 'Top verified electronics & essentials at daily markdowns',
        ctaText: "Today's Deals",
        ctaLink: '/deals',
        imageUrl: IMG_HERO_BANNER,
        badge: 'Hot Deals',
        offer: getHeroOfferLabel('/deals', 'Flash Deals'),
      },
      {
        id: 'fallback-brands',
        title: 'Official Brand Stores',
        subtitle: `${brands.length} verified brand stores across Kenya`,
        ctaText: 'Explore Brands',
        ctaLink: '/brands',
        imageUrl: IMG_HERO_BANNER,
        badge: '100% Authentic',
        offer: getHeroOfferLabel('/shop', 'Official Brand Stores'),
      },
      {
        id: 'fallback-mpesa',
        title: 'M-Pesa STK & Fast Delivery',
        subtitle: 'Secure checkout & tracked nationwide dispatch',
        ctaText: 'Browse Products',
        ctaLink: '/shop',
        imageUrl: IMG_HERO_BANNER,
        badge: 'Nationwide',
        offer: getHeroOfferLabel('/shop', 'M-Pesa Delivery'),
      },
    ];

    if (base.length >= 3) return base;
    return [...base, ...extras.slice(0, 3 - base.length)];
  }, [promotions, siteContent.homepageHeadline, siteContent.homepageSubheadline, brands.length, getHeroOfferLabel]);

  // Auto-swipe hero carousel every 4s unless paused on hover/touch
  useEffect(() => {
    if (promoSlides.length <= 1 || carouselPaused) return;
    const id = window.setInterval(() => {
      setActiveSlideIdx((prev) => {
        const next = (prev + 1) % promoSlides.length;
        const track = promoTrackRef.current;
        if (track) {
          const child = track.children[next] as HTMLElement | undefined;
          if (child) {
            track.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
          }
        }
        return next;
      });
    }, 4000);
    return () => window.clearInterval(id);
  }, [promoSlides.length, carouselPaused]);

  const jumpToPromoSlide = (index: number) => {
    setActiveSlideIdx(index);
    const track = promoTrackRef.current;
    const child = track?.children[index] as HTMLElement | undefined;
    if (track && child) {
      track.scrollTo({ left: child.offsetLeft, behavior: 'smooth' });
    }
  };

  const recommended = useMemo(() => {
    const featured = products.filter((p) => p.isFeatured);
    return (featured.length > 0 ? featured : products).slice(0, 12);
  }, [products]);

  const todaysDeals = useMemo(() => {
    const deals = products.filter((p) => p.isFlashDeal || (p.discountPercent ?? 0) >= 15);
    return deals.slice(0, 12);
  }, [products]);

  const trending = useMemo(
    () =>
      [...products]
        .sort(
          (a, b) =>
            ((b.isDemo ? 0 : b.ratingAvg ?? 0) * 100 + (b.salesCount ?? 0)) -
            ((a.isDemo ? 0 : a.ratingAvg ?? 0) * 100 + (a.salesCount ?? 0))
        )
        .slice(0, 12),
    [products]
  );

  const bestSellersAll = useMemo(
    () => [...products].sort((a, b) => (b.salesCount ?? 0) - (a.salesCount ?? 0)),
    [products]
  );

  const visibleBestSellers = useMemo(
    () => bestSellersAll.slice(0, visibleBestSellersCount),
    [bestSellersAll, visibleBestSellersCount]
  );

  const hasMoreBestSellers = visibleBestSellersCount < bestSellersAll.length;

  const newArrivals = useMemo(() => [...products].reverse().slice(0, 12), [products]);

  const recentlyViewed = useMemo(() => {
    const map = new Map(products.map((p) => [p.id, p]));
    return recentlyViewedIds.map((id) => map.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [recentlyViewedIds, products]);

  const visibleOffers = useMemo(
    () => products.slice(0, visibleOffersCount),
    [products, visibleOffersCount]
  );

  const hasMoreOffers = visibleOffersCount < products.length;

  return (
    <div className="min-h-full w-full bg-gradient-to-b from-[#1DB954]/8 via-[#F6F7F9] to-[#F6F7F9] dark:from-[#1DB954]/12 dark:via-[#121212] dark:to-[#121212] px-[7px] py-[7px] space-y-[7px]">
      <SeoHead
        title={siteContent.seoDefaultTitle}
        description={siteContent.seoDefaultDescription}
        canonicalPath="/"
      />

      {/* Official Brands — Clean Horizontal Scroll with See All at end */}
      {brands.length > 0 && (
        <section aria-label="Official Brands" className="flex items-center gap-2">
          <Link
            to="/brands"
            className="inline-flex items-center gap-1 text-[11.5px] font-bold text-purple-700 dark:text-purple-300 shrink-0 hover:underline whitespace-nowrap"
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>Brands</span>
          </Link>

          <div
            ref={brandTrackRef}
            className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth py-0.5 pr-1 snap-x snap-mandatory"
          >
            {brands.map((b) => (
              <Link
                key={b.id}
                to={`/shop?brand=${encodeURIComponent(b.name)}`}
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-white hover:bg-slate-100 dark:bg-[#181818] dark:hover:bg-[#242424] border border-slate-200 dark:border-white/10 text-[11.5px] font-medium text-slate-800 dark:text-white whitespace-nowrap shrink-0 snap-start transition-colors"
              >
                <BrandLogo brand={b} size="xs" />
                <span>{b.name}</span>
                <BadgeCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" aria-label="Verified Brand" />
              </Link>
            ))}
            <Link
              to="/brands"
              className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-[#E6F4EA] dark:bg-[#00C853]/15 border border-[#00C853]/30 text-[11.5px] font-bold text-[#15803D] dark:text-[#9DFC03] hover:underline whitespace-nowrap shrink-0 snap-start"
            >
              <span>See all</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </Link>
          </div>
        </section>
      )}

      {/* Hero Promotion Banner Carousel — Auto-swipe 4s + Dots + 88% peek on mobile */}
      <section
        className="space-y-2 relative"
        aria-label="Featured Promotions"
        onMouseEnter={() => setCarouselPaused(true)}
        onMouseLeave={() => setCarouselPaused(false)}
        onTouchStart={() => setCarouselPaused(true)}
        onTouchEnd={() => setCarouselPaused(false)}
      >
        <div
          ref={promoTrackRef}
          onScroll={(e) => {
            const track = e.currentTarget;
            const first = track.firstElementChild as HTMLElement | null;
            if (!first) return;
            const step = first.getBoundingClientRect().width + 7;
            if (step > 0) {
              const idx = Math.round(track.scrollLeft / step);
              if (idx >= 0 && idx < promoSlides.length && idx !== activeSlideIdx) {
                setActiveSlideIdx(idx);
              }
            }
          }}
          className="flex gap-[7px] overflow-x-auto no-scrollbar scroll-smooth pb-0.5 snap-x snap-mandatory"
        >
          {promoSlides.map((slide) => (
            <Link
              key={slide.id}
              to={slide.ctaLink}
              className="group relative overflow-hidden rounded-[10px] bg-[#0F172A] border border-slate-300/80 dark:border-white/10 w-[88%] sm:w-[calc((100%-7px)/2)] lg:w-[calc((100%-14px)/3)] min-h-[132px] sm:min-h-[150px] shrink-0 snap-start snap-always flex flex-col justify-end shadow-xs hover:shadow-md transition-shadow"
            >
              <img
                src={slide.imageUrl}
                alt={slide.title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-90 group-hover:scale-[1.03] transition-transform duration-300"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />

              {/* Real Price / Discount Callout Top-Left (never clipped) */}
              <div className="relative z-10 flex items-center justify-between gap-2 px-3 pt-2.5 mb-auto">
                <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#FFD600] text-slate-950 text-[11px] font-extrabold tracking-tight shadow-sm tabular-nums whitespace-nowrap shrink-0">
                  {slide.offer.primary}
                </span>
                {slide.offer.secondary && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-black/75 border border-white/15 text-white text-[10.5px] font-bold tabular-nums whitespace-nowrap shrink-0">
                    {slide.offer.secondary}
                  </span>
                )}
              </div>

              <div className="relative z-10 p-3 space-y-1">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-[#9DFC03]">
                  <Flame className="w-3 h-3 text-[#FFD600] shrink-0" />
                  <span>{slide.badge}</span>
                </span>
                <h3 className="text-[13px] sm:text-[15px] font-extrabold text-white leading-tight line-clamp-1 drop-shadow-sm">
                  {slide.title}
                </h3>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#00C853] group-hover:bg-[#00A844] text-white font-extrabold text-[11px] rounded-full transition-colors">
                  <span>{slide.ctaText}</span>
                  <ArrowRight className="w-3 h-3 shrink-0" />
                </span>
              </div>
            </Link>
          ))}
        </div>

        {/* Carousel Pagination Dots */}
        {promoSlides.length > 1 && (
          <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="Promotion slides">
            {promoSlides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={activeSlideIdx === idx}
                aria-label={`Show slide ${idx + 1}`}
                onClick={() => jumpToPromoSlide(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  activeSlideIdx === idx
                    ? 'w-5 bg-[#00C853]'
                    : 'w-1.5 bg-slate-300 dark:bg-white/25 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>
        )}

        {/* Live Flash Sales Promo Strip (replaces duplicate "Same-day Nairobi" black bar) */}
        <div className="rounded-[10px] bg-gradient-to-r from-[#76FF03] via-[#00E676] to-[#00C853] px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <Link
            to="/deals"
            className="flex flex-wrap items-center gap-2 min-w-0 text-slate-950 font-extrabold hover:opacity-90"
          >
            <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0 shadow-xs">
              <Zap className="w-3.5 h-3.5 fill-[#FFD600] text-[#00A844]" />
            </span>
            <span className="whitespace-nowrap">Flash Sales</span>
            <FlashSaleCountdown variant="compact" />
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-[#007E33] text-[11px] font-extrabold whitespace-nowrap">
              <span>Shop Now</span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </span>
          </Link>

          {!sellerProfile && !isAdmin && (
            <Link
              to="/sell"
              className="text-[12px] font-extrabold text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.2)] hover:underline whitespace-nowrap"
            >
              Sell on Bonlee →
            </Link>
          )}
        </div>

        {/* Trust Badges Strip — Compact titles only with colored icons */}
        <div
          aria-label="Marketplace trust guarantees"
          className="grid grid-cols-2 lg:grid-cols-4 gap-[7px]"
        >
          {[
            { icon: ShieldCheck, title: 'Verified Sellers', bg: 'bg-emerald-50 dark:bg-emerald-500/15', color: 'text-emerald-600 dark:text-emerald-400' },
            { icon: Lock, title: 'M-Pesa Protected', bg: 'bg-blue-50 dark:bg-blue-500/15', color: 'text-blue-600 dark:text-blue-400' },
            { icon: RotateCcw, title: 'Easy Returns', bg: 'bg-amber-50 dark:bg-amber-500/15', color: 'text-amber-600 dark:text-amber-400' },
            { icon: Truck, title: 'Nationwide Delivery', bg: 'bg-indigo-50 dark:bg-indigo-500/15', color: 'text-indigo-600 dark:text-indigo-400' },
          ].map(({ icon: Icon, title, bg, color }) => (
            <div
              key={title}
              className="flex items-center gap-2 rounded-[8px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 px-2.5 py-2"
            >
              <span className={`w-7 h-7 rounded-[7px] ${bg} ${color} flex items-center justify-center shrink-0`}>
                <Icon className="w-4 h-4" />
              </span>
              <p className="text-[12px] font-bold text-slate-900 dark:text-white truncate">{title}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Horizontal Product Shelves — Exact Full-Card Snapping (2 Mobile / 3 Tablet / 6 Desktop) */}
      <ProductShelf
        title="Recommended for You"
        seeAllLink="/shop"
        products={recommended}
        headerColorClass="bg-[#171717] text-white"
      />

      {todaysDeals.length > 0 && (
        <ProductShelf
          title="Today's Best Deals"
          seeAllLink="/deals"
          products={todaysDeals}
          headerColorClass="bg-[#C2410C] text-white"
          badge={<FlashSaleCountdown variant="shelf" />}
          showStockBar
        />
      )}

      <ProductShelf
        title="Trending Products"
        seeAllLink="/shop?sort=popular"
        products={trending}
        headerColorClass="bg-[#1F2937] text-white"
      />

      {/* Best Sellers — 6-col Desktop / 3-col Tablet / 2-col Mobile Grid with Load More (+6) */}
      <section className="space-y-2">
        <div className="rounded-[6px] sm:rounded-[8px] bg-[#15803D] px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[14px] sm:text-[16px] font-extrabold text-white tracking-tight truncate">
              Best Sellers
            </h2>
          </div>
          <Link
            to="/shop?sort=popular"
            className="text-[11.5px] font-bold text-[#9DFC03] hover:text-white hover:underline whitespace-nowrap shrink-0"
          >
            View All
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-[3px] items-stretch pt-0.5">
          {visibleBestSellers.map((product) => (
            <ProductCard key={product.id} product={product} accentColor="#15803D" />
          ))}
        </div>

        {hasMoreBestSellers && (
          <div className="flex flex-col items-center gap-1.5 pt-1.5">
            <button
              type="button"
              onClick={() => setVisibleBestSellersCount((prev) => Math.min(bestSellersAll.length, prev + BEST_SELLERS_BATCH_SIZE))}
              className="h-[32px] px-4 rounded-full bg-white hover:bg-[#E6F4EA] dark:bg-[#242424] dark:hover:bg-[#15803D]/20 border-[1.5px] border-[#15803D] text-[#15803D] dark:text-[#1DB954] text-[12px] font-bold transition-colors cursor-pointer"
            >
              Load More Products
            </button>
          </div>
        )}
      </section>

      <ProductShelf
        title="New Arrivals"
        seeAllLink="/shop?sort=newest"
        products={newArrivals}
        headerColorClass="bg-[#15803D] text-white"
      />

      {recentlyViewed.length > 0 && (
        <ProductShelf
          title="Recently Viewed"
          seeAllLink="/shop"
          products={recentlyViewed}
          headerColorClass="bg-[#334155] text-white"
          compact
        />
      )}

      {/* More Offers — All Marketplace Products (6-col Desktop Grid + Load More) */}
      <section className="space-y-2">
        <div className="rounded-[6px] sm:rounded-[8px] bg-[#1F2937] px-2.5 sm:px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[14px] sm:text-[16px] font-extrabold text-white tracking-tight truncate">
              More Offers
            </h2>
          </div>
          <Link
            to="/shop"
            className="text-[11.5px] font-bold text-[#9DFC03] hover:text-white hover:underline whitespace-nowrap shrink-0"
          >
            View All
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-[3px] items-stretch pt-0.5">
          {visibleOffers.map((product) => (
            <ProductCard key={product.id} product={product} accentColor="#1F2937" />
          ))}
        </div>

        {hasMoreOffers && (
          <div className="flex flex-col items-center gap-1.5 pt-1.5">
            <button
              type="button"
              onClick={() => setVisibleOffersCount((prev) => Math.min(products.length, prev + OFFERS_BATCH_SIZE))}
              className="h-[32px] px-4 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white text-[12px] font-bold transition-colors shadow-xs dark:shadow-none cursor-pointer"
            >
              Load More Products
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
