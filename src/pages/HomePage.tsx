import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Flame,
} from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { ProductShelf } from '../components/products/ProductShelf';
import { ProductCard } from '../components/products/ProductCard';
import { SeoHead } from '../components/common/SeoHead';
import { BrandLogo } from '../components/common/BrandLogo';
import { CategoryIcon } from '../components/common/CategoryIcon';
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
    isAdmin,
    openBecomePartnerModal,
  } = useMarketplace();

  const categoryTrackRef = useRef<HTMLDivElement>(null);
  const promoTrackRef = useRef<HTMLDivElement>(null);
  const [visibleOffersCount, setVisibleOffersCount] = useState(OFFERS_BATCH_SIZE);

  const promoSlides = useMemo(() => {
    const base = promotions.map((p, idx) => ({
      id: p.id || `promo-${idx}`,
      title: p.title,
      subtitle: p.subtitle || siteContent.homepageSubheadline,
      ctaText: p.ctaText || 'Shop Now',
      ctaLink: p.ctaLink || '/deals',
      imageUrl: p.imageUrl || IMG_HERO_BANNER,
      badge: idx === 0 ? 'Featured Offer' : 'Promotion',
      accentClass:
        idx % 3 === 0
          ? 'from-[#171717]/95 via-[#171717]/75 to-transparent'
          : idx % 3 === 1
            ? 'from-[#065F46]/95 via-[#065F46]/75 to-transparent'
            : 'from-[#1E3A8A]/95 via-[#1E3A8A]/75 to-transparent',
    }));

    const extras = [
      {
        id: 'fallback-deals',
        title: siteContent.homepageHeadline || "Flash Deals & Price Drops",
        subtitle: 'Up to 45% off top electronics & appliances',
        ctaText: "Today's Deals",
        ctaLink: '/deals',
        imageUrl: IMG_HERO_BANNER,
        badge: 'Hot Deals',
        accentClass: 'from-[#9A3412]/95 via-[#9A3412]/75 to-transparent',
      },
      {
        id: 'fallback-brands',
        title: 'Official Brand Stores',
        subtitle: `${brands.length} verified brand stores across Kenya`,
        ctaText: 'Explore Brands',
        ctaLink: '/brands',
        imageUrl: IMG_HERO_BANNER,
        badge: '100% Authentic',
        accentClass: 'from-[#4C1D95]/95 via-[#4C1D95]/75 to-transparent',
      },
      {
        id: 'fallback-mpesa',
        title: 'M-Pesa STK & Fast Delivery',
        subtitle: 'Secure checkout & tracked nationwide dispatch',
        ctaText: 'Browse Products',
        ctaLink: '/shop',
        imageUrl: IMG_HERO_BANNER,
        badge: 'Nationwide',
        accentClass: 'from-[#115E59]/95 via-[#115E59]/75 to-transparent',
      },
    ];

    if (base.length >= 3) return base;
    return [...base, ...extras.slice(0, 4 - base.length)];
  }, [promotions, siteContent.homepageHeadline, siteContent.homepageSubheadline, brands.length]);

  const scrollPromos = (direction: 'left' | 'right') => {
    const el = promoTrackRef.current;
    if (!el) return;
    const distance = Math.max(240, el.clientWidth * 0.7);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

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

      {/* Scrollable Promotion Banner Carousel (3 cols desktop, 2 cols mobile) */}
      <section className="space-y-2 relative">
        <div className="flex items-center justify-between gap-2">
          <h2 className="sr-only">Promotions</h2>
          <div className="hidden sm:flex items-center gap-1 ml-auto">
            <button
              type="button"
              onClick={() => scrollPromos('left')}
              aria-label="Scroll promotions left"
              className="w-7 h-7 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-300 dark:border-white/15 text-slate-800 dark:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollPromos('right')}
              aria-label="Scroll promotions right"
              className="w-7 h-7 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-300 dark:border-white/15 text-slate-800 dark:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={promoTrackRef}
          className="flex gap-2 sm:gap-2.5 overflow-x-auto category-scrollbar scroll-smooth pb-2 snap-x snap-mandatory"
        >
          {promoSlides.map((slide) => (
            <Link
              key={slide.id}
              to={slide.ctaLink}
              className="group relative overflow-hidden rounded-[8px] bg-[#181818] border border-slate-300/80 dark:border-white/10 w-[calc(50%-4px)] lg:w-[calc(33.333%-7px)] min-h-[155px] sm:min-h-[195px] shrink-0 snap-start flex flex-col justify-end shadow-xs hover:shadow-md transition-shadow"
            >
              <img
                src={slide.imageUrl}
                alt={slide.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-70 group-hover:scale-[1.03] transition-transform duration-300"
              />
              <div className={`absolute inset-0 bg-gradient-to-t ${slide.accentClass}`} />
              <div className="relative z-10 p-3 sm:p-4 space-y-1.5">
                <span className="inline-flex items-center gap-1 text-[9.5px] sm:text-[10.5px] font-bold uppercase tracking-wider text-[#9DFC03]">
                  <Flame className="w-3 h-3 text-[#F59E0B]" />
                  <span>{slide.badge}</span>
                </span>
                <h3 className="text-[13px] sm:text-[16px] font-extrabold text-white leading-tight line-clamp-2">
                  {slide.title}
                </h3>
                <p className="hidden sm:block text-[11.5px] text-white/85 line-clamp-1">
                  {slide.subtitle}
                </p>
                <span className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 bg-[#9DFC03] group-hover:bg-[#8de600] text-[#171717] font-extrabold text-[11px] rounded-full transition-colors mt-1">
                  <span>{slide.ctaText}</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </Link>
          ))}
        </div>

        {!sellerProfile && !isAdmin && (
          <div className="hidden sm:flex items-center justify-end">
            <button
              type="button"
              onClick={() => openBecomePartnerModal('seller')}
              className="text-[11.5px] font-semibold text-[#15803D] dark:text-[#9DFC03] hover:underline cursor-pointer"
            >
              Want to grow with adBay? Become Partner →
            </button>
          </div>
        )}
      </section>

      {/* Shop by Category Carousel (Compact Card Height + Coloured Top Heading) */}
      <section className="space-y-2">
        <div className="rounded-[8px] bg-[#0F766E] px-3 sm:px-3.5 py-2 flex items-center justify-between gap-2">
          <h2 className="text-[14px] sm:text-[16px] font-extrabold text-white tracking-tight">
            Shop by Category
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollCategories('left')}
                aria-label="Scroll categories left"
                className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => scrollCategories('right')}
                aria-label="Scroll categories right"
                className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <Link
              to="/categories"
              className="text-[11.5px] font-bold text-[#9DFC03] hover:text-white hover:underline whitespace-nowrap shrink-0 ml-1"
            >
              Show all
            </Link>
          </div>
        </div>

        <div
          ref={categoryTrackRef}
          className="flex gap-2 overflow-x-auto category-scrollbar scroll-smooth pb-2 snap-x snap-mandatory"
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
                {thumb ? (
                  <img
                    src={thumb}
                    alt={cat.name}
                    referrerPolicy="no-referrer"
                    className="absolute -right-1.5 -bottom-1.5 w-10 h-10 object-contain rounded-[6px] bg-black/25 p-1 rotate-12 group-hover:rotate-6 transition-transform"
                  />
                ) : (
                  <CategoryIcon
                    category={cat}
                    className="absolute -right-1.5 -bottom-1.5 w-10 h-10 bg-black/25 text-white rotate-12 group-hover:rotate-6 transition-transform"
                    iconClassName="w-5 h-5"
                    rounded="md"
                  />
                )}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Horizontal Product Shelves (Coloured Top Headings) */}
      <ProductShelf
        title="Recommended for You"
        seeAllLink="/shop"
        products={recommended}
        headerColorClass="bg-[#171717] text-white"
      />

      <ProductShelf
        title="Today's Best Deals"
        seeAllLink="/deals"
        products={todaysDeals}
        headerColorClass="bg-[#C2410C] text-white"
      />

      <ProductShelf
        title="Trending Products"
        seeAllLink="/shop?sort=popular"
        products={trending}
        headerColorClass="bg-[#3730A3] text-white"
      />

      <ProductShelf
        title="Best Sellers"
        seeAllLink="/shop?sort=popular"
        products={bestSellers}
        headerColorClass="bg-[#15803D] text-white"
      />

      <ProductShelf
        title="New Arrivals"
        seeAllLink="/shop?sort=newest"
        products={newArrivals}
        headerColorClass="bg-[#6D28D9] text-white"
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

      {/* More Offers — All Marketplace Products with Load More */}
      <section className="space-y-2">
        <div className="rounded-[8px] bg-[#1F2937] px-3 sm:px-3.5 py-2 flex items-center justify-between gap-2">
          <h2 className="text-[14px] sm:text-[16px] font-extrabold text-white tracking-tight">
            More Offers
          </h2>
          <Link
            to="/shop"
            className="text-[11.5px] font-bold text-[#9DFC03] hover:text-white hover:underline whitespace-nowrap shrink-0"
          >
            Show all
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-2.5 items-stretch">
          {visibleOffers.map((product) => (
            <ProductCard key={product.id} product={product} accentColor="#1F2937" />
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
    </div>
  );
}
