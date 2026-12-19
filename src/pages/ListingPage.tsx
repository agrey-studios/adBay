import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Filter, SlidersHorizontal, X } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { ProductCard } from '../components/products/ProductCard';
import { SeoHead } from '../components/common/SeoHead';
import { StarRating } from '../components/common/StarRating';
import { DELIVERY_COUNTIES } from '../utils/format';

type SortOption =
  | 'recommended'
  | 'newest'
  | 'price_asc'
  | 'price_desc'
  | 'best_selling'
  | 'highest_rated'
  | 'biggest_discount';

const ITEMS_PER_PAGE = 12;

export function ListingPage() {
  const { slug } = useParams<{ slug?: string }>();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories, brands, products, stores } = useMarketplace();

  const isDealsPage = location.pathname === '/deals';
  const queryText = (searchParams.get('q') || '').trim();
  const initialSort = (searchParams.get('sort') as SortOption) || (isDealsPage ? 'biggest_discount' : 'recommended');
  const initialSeller = searchParams.get('seller') || '';
  const initialBrand = searchParams.get('brand') || '';
  const initialSub = searchParams.get('sub') || '';

  const [selectedCategory, setSelectedCategory] = useState<string>(slug || '');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>(initialSub);
  const [selectedBrand, setSelectedBrand] = useState<string>(initialBrand);
  const [selectedSeller, setSelectedSeller] = useState<string>(initialSeller);
  const [minPrice, setMinPrice] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [minRating, setMinRating] = useState<number>(0);
  const [inStockOnly, setInStockOnly] = useState<boolean>(false);
  const [discountedOnly, setDiscountedOnly] = useState<boolean>(isDealsPage);
  const [deliveryLocation, setDeliveryLocation] = useState<string>('');
  const [condition, setCondition] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortOption>(initialSort);
  const [page, setPage] = useState<number>(1);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const activeFilterCount =
    (selectedCategory ? 1 : 0) +
    (selectedSubcategory ? 1 : 0) +
    (selectedBrand ? 1 : 0) +
    (selectedSeller ? 1 : 0) +
    (minPrice ? 1 : 0) +
    (maxPrice ? 1 : 0) +
    (minRating > 0 ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    (discountedOnly && !isDealsPage ? 1 : 0) +
    (deliveryLocation ? 1 : 0) +
    (condition ? 1 : 0);

  useEffect(() => {
    setSelectedCategory(slug || '');
    setSelectedSubcategory(searchParams.get('sub') || '');
    setSelectedBrand(searchParams.get('brand') || '');
    setSelectedSeller(searchParams.get('seller') || '');
    setDiscountedOnly(location.pathname === '/deals');
    setPage(1);
  }, [slug, location.pathname, searchParams]);

  const activeCategoryObj = categories.find((c) => c.slug === selectedCategory || c.id === selectedCategory);
  const childCategoryIds = useMemo(() => {
    if (!activeCategoryObj) return [];
    return categories.filter((c) => c.parentId === activeCategoryObj.id).map((c) => c.id);
  }, [categories, activeCategoryObj]);

  const activeStoreObj = useMemo(
    () => stores.find((s) => s.id === selectedSeller || s.ownerId === selectedSeller),
    [stores, selectedSeller]
  );

  const filteredProducts = useMemo(() => {
    const q = queryText.toLowerCase();
    const minP = minPrice ? Number(minPrice) : 0;
    const maxP = maxPrice ? Number(maxPrice) : Infinity;

    const result = products.filter((p) => {
      if (q) {
        const hay = `${p.name} ${p.brand || ''} ${p.categoryId} ${p.subcategory || ''} ${p.sku} ${p.sellerName}`.toLowerCase();
        const terms = q.split(/\s+/).filter(Boolean);
        const matchesAll = terms.every((t) => hay.includes(t) || hay.includes(t.slice(0, Math.max(3, t.length - 1))));
        if (!matchesAll) return false;
      }
      if (selectedCategory) {
        const matchesCat =
          p.categoryId === selectedCategory ||
          p.categoryId === activeCategoryObj?.id ||
          childCategoryIds.includes(p.categoryId);
        if (!matchesCat) return false;
      }
      if (selectedSubcategory && p.subcategory !== selectedSubcategory) return false;
      if (selectedBrand && (p.brand || '').toLowerCase() !== selectedBrand.toLowerCase()) return false;
      if (selectedSeller) {
        const matchesSeller =
          p.sellerId === selectedSeller ||
          (activeStoreObj && (p.sellerId === activeStoreObj.id || p.sellerId === activeStoreObj.ownerId));
        if (!matchesSeller) return false;
      }
      if (p.priceKES < minP || p.priceKES > maxP) return false;
      if (minRating > 0 && (p.ratingAvg ?? 0) < minRating) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (discountedOnly && !(p.discountPercent && p.discountPercent > 0) && !p.isFlashDeal) return false;
      if (deliveryLocation) {
        const locs = p.deliveryLocations || ['Nationwide'];
        if (!locs.includes(deliveryLocation) && !locs.includes('Nationwide')) return false;
      }
      if (condition && p.condition !== condition) return false;
      return true;
    });

    result.sort((a, b) => {
      switch (sortBy) {
        case 'price_asc':
          return a.priceKES - b.priceKES;
        case 'price_desc':
          return b.priceKES - a.priceKES;
        case 'best_selling':
          return (b.salesCount ?? 0) - (a.salesCount ?? 0);
        case 'highest_rated':
          return (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0);
        case 'biggest_discount':
          return (b.discountPercent ?? 0) - (a.discountPercent ?? 0);
        case 'newest':
          return String(b.id).localeCompare(String(a.id));
        case 'recommended':
        default:
          return (b.isFeatured ? 1 : 0) - (a.isFeatured ? 1 : 0);
      }
    });

    return result;
  }, [
    products,
    queryText,
    selectedCategory,
    activeCategoryObj,
    childCategoryIds,
    selectedSubcategory,
    selectedBrand,
    selectedSeller,
    activeStoreObj,
    minPrice,
    maxPrice,
    minRating,
    inStockOnly,
    discountedOnly,
    deliveryLocation,
    condition,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / ITEMS_PER_PAGE));
  const pagedProducts = filteredProducts.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const resetFilters = () => {
    setSelectedCategory('');
    setSelectedSubcategory('');
    setSelectedBrand('');
    setSelectedSeller('');
    setMinPrice('');
    setMaxPrice('');
    setMinRating(0);
    setInStockOnly(false);
    setDiscountedOnly(false);
    setDeliveryLocation('');
    setCondition('');
    setPage(1);
    if (searchParams.toString()) setSearchParams({});
  };

  const pageTitle = isDealsPage
    ? "Today's Deals & Discounts | adBay"
    : queryText
    ? `Search: "${queryText}" | adBay`
    : activeStoreObj
    ? `${activeStoreObj.storeName} | Verified Store on adBay`
    : activeCategoryObj
    ? `${activeCategoryObj.name} | Shop Online on adBay`
    : 'Products | adBay Marketplace';

  const selectCls =
    'w-full h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px] focus:outline-none focus:border-[#1DB954]';
  const labelCls = 'block font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1';

  const FilterPanel = () => (
    <div className="space-y-4 text-[12.5px]">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
          <span>Filters</span>
        </h3>
        <button type="button" onClick={resetFilters} className="text-[12px] text-[#15803D] dark:text-[#1DB954] hover:underline font-medium">
          Clear All
        </button>
      </div>

      {/* Category */}
      <div>
        <label className={labelCls}>Category</label>
        <select
          value={selectedCategory}
          onChange={(e) => {
            setSelectedCategory(e.target.value);
            setSelectedSubcategory('');
            setPage(1);
          }}
          className={selectCls}
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.parentId ? `— ${c.name}` : c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Subcategory */}
      {activeCategoryObj && activeCategoryObj.subcategories.length > 0 && (
        <div>
          <label className={labelCls}>Subcategory</label>
          <select
            value={selectedSubcategory}
            onChange={(e) => {
              setSelectedSubcategory(e.target.value);
              setPage(1);
            }}
            className={selectCls}
          >
            <option value="">All Subcategories</option>
            {activeCategoryObj.subcategories.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Price Range */}
      <div>
        <label className={labelCls}>Price Range (KSh)</label>
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="number"
            min="0"
            placeholder="Min"
            value={minPrice}
            onChange={(e) => {
              setMinPrice(e.target.value);
              setPage(1);
            }}
            className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] tabular-nums focus:outline-none focus:border-[#1DB954]"
          />
          <input
            type="number"
            min="0"
            placeholder="Max"
            value={maxPrice}
            onChange={(e) => {
              setMaxPrice(e.target.value);
              setPage(1);
            }}
            className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] tabular-nums focus:outline-none focus:border-[#1DB954]"
          />
        </div>
      </div>

      {/* Brand */}
      <div>
        <label className={labelCls}>Official Brand</label>
        <select
          value={selectedBrand}
          onChange={(e) => {
            setSelectedBrand(e.target.value);
            setPage(1);
          }}
          className={selectCls}
        >
          <option value="">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.name}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {/* Seller */}
      <div>
        <label className={labelCls}>Seller Store</label>
        <select
          value={activeStoreObj?.id || selectedSeller}
          onChange={(e) => {
            setSelectedSeller(e.target.value);
            setPage(1);
          }}
          className={selectCls}
        >
          <option value="">All Verified Sellers</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.storeName}
            </option>
          ))}
        </select>
      </div>

      {/* Delivery Location */}
      <div>
        <label className={labelCls}>Delivery County</label>
        <select
          value={deliveryLocation}
          onChange={(e) => {
            setDeliveryLocation(e.target.value);
            setPage(1);
          }}
          className={selectCls}
        >
          <option value="">Anywhere</option>
          {DELIVERY_COUNTIES.map((county) => (
            <option key={county} value={county}>
              {county}
            </option>
          ))}
        </select>
      </div>

      {/* Condition */}
      <div>
        <label className={labelCls}>Condition</label>
        <select
          value={condition}
          onChange={(e) => {
            setCondition(e.target.value);
            setPage(1);
          }}
          className={selectCls}
        >
          <option value="">All Conditions</option>
          <option value="new">Brand New</option>
          <option value="refurbished">Certified Refurbished</option>
        </select>
      </div>

      {/* Customer Rating */}
      <div>
        <label className={labelCls}>Minimum Rating</label>
        <div className="flex gap-1.5">
          {[0, 4, 4.5].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setMinRating(r);
                setPage(1);
              }}
              className={`flex-1 py-1.5 rounded-[6px] border text-[12px] font-semibold transition-colors ${
                minRating === r
                  ? 'bg-[#1DB954] text-black border-[#1DB954]'
                  : 'bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] border-slate-200 dark:border-white/10 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {r === 0 ? 'Any' : `${r}★+`}
            </button>
          ))}
        </div>
      </div>

      {/* Checkboxes */}
      <div className="space-y-2 pt-1 text-slate-600 dark:text-[#B3B3B3]">
        <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 dark:hover:text-white">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked);
              setPage(1);
            }}
            className="rounded accent-[#1DB954]"
          />
          <span>In Stock Only</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer hover:text-slate-900 dark:hover:text-white">
          <input
            type="checkbox"
            checked={discountedOnly}
            onChange={(e) => {
              setDiscountedOnly(e.target.checked);
              setPage(1);
            }}
            className="rounded accent-[#1DB954]"
          />
          <span>Discounted Deals Only</span>
        </label>
      </div>
    </div>
  );

  return (
    <div className="px-3 sm:px-5 py-3">
      <SeoHead
        title={pageTitle}
        description="Browse verified retail products on adBay with category filters, KES prices, and M-Pesa checkout."
      />

      {/* Horizontal mobile category scroll */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2">
        <Link
          to="/shop"
          className={`px-3 py-1.5 rounded-[6px] text-[12px] font-semibold whitespace-nowrap shrink-0 border ${
            !selectedCategory
              ? 'bg-[#1DB954] text-black border-[#1DB954]'
              : 'bg-white dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] border-slate-200 dark:border-white/10'
          }`}
        >
          All
        </Link>
        {categories.map((cat) => (
          <Link
            key={cat.id}
            to={`/category/${cat.slug}`}
            className={`px-3 py-1.5 rounded-[6px] text-[12px] font-semibold whitespace-nowrap shrink-0 border ${
              selectedCategory === cat.slug
                ? 'bg-[#1DB954] text-black border-[#1DB954]'
                : 'bg-white dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] border-slate-200 dark:border-white/10'
            }`}
          >
            {cat.name}
          </Link>
        ))}
      </div>

      {/* Main Full-Width Listing Content (Sidebar removed) */}
      <div className="space-y-2.5">
          {activeStoreObj && (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] overflow-hidden shadow-xs dark:shadow-none">
              {activeStoreObj.bannerUrl && (
                <div className="h-28 sm:h-36 w-full bg-slate-100 dark:bg-[#242424] overflow-hidden border-b border-slate-200 dark:border-white/10">
                  <img
                    src={activeStoreObj.bannerUrl}
                    alt={`${activeStoreObj.storeName} banner`}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="p-3.5 flex items-center gap-3">
                {activeStoreObj.logoUrl ? (
                  <img
                    src={activeStoreObj.logoUrl}
                    alt={activeStoreObj.storeName}
                    className="w-12 h-12 rounded-[8px] object-cover border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-[8px] bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] font-black text-lg flex items-center justify-center shrink-0">
                    {activeStoreObj.storeName.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-[15.5px] sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                    {activeStoreObj.storeName}
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500 dark:text-[#B3B3B3] mt-0.5">
                    <StarRating rating={activeStoreObj.ratingAvg ?? 4.8} size="sm" showScore />
                    <span>Store Rating</span>
                  </div>
                  {activeStoreObj.description && (
                    <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] line-clamp-2 mt-1">
                      {activeStoreObj.description}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Header & Sort Bar */}
          <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xs dark:shadow-none">
            <div>
              <h1 className="text-[15.5px] sm:text-[17px] font-bold text-slate-900 dark:text-white">
                {isDealsPage
                  ? "Today's Deals"
                  : queryText
                  ? `Search results for "${queryText}"`
                  : selectedBrand
                  ? `${selectedBrand} Official Products`
                  : activeStoreObj
                  ? activeStoreObj.storeName
                  : activeCategoryObj?.name || 'Products'}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline px-1.5 whitespace-nowrap"
                >
                  Clear filters
                </button>
              )}

              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] text-[12.5px] font-medium bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              </button>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort products"
                className="h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px] font-medium focus:outline-none focus:border-[#1DB954]"
              >
                <option value="recommended">Sort: Recommended</option>
                <option value="newest">Newest Arrivals</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="best_selling">Best Selling</option>
                <option value="highest_rated">Highest Rated</option>
                <option value="biggest_discount">Biggest Discounts</option>
              </select>
            </div>
          </div>

          {pagedProducts.length === 0 ? (
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-10 text-center space-y-3">
              <p className="text-[15px] font-semibold text-slate-900 dark:text-white">No matching products found</p>
              <p className="text-[13px] text-slate-500 dark:text-[#B3B3B3]">
                Try adjusting your price range, location, or search terms.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px]"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-2.5 items-stretch">
              {pagedProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#242424] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#2A2A2A] rounded-[6px] text-[12.5px] disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-[12.5px] font-mono tabular-nums text-slate-600 dark:text-[#B3B3B3]">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#242424] text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-[#2A2A2A] rounded-[6px] text-[12.5px] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
      </div>

      {/* Filter Drawer (All viewports) */}
      {filtersOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setFiltersOpen(false)} />
          <div className="relative ml-auto w-80 max-w-[85vw] bg-white dark:bg-[#181818] border-l border-slate-200 dark:border-white/10 h-full overflow-y-auto p-4 z-10 text-slate-900 dark:text-white">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3 mb-3">
              <span className="font-bold text-[14px]">Filter Products</span>
              <button type="button" onClick={() => setFiltersOpen(false)} aria-label="Close filters" className="text-slate-500 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <FilterPanel />
            <button
              type="button"
              onClick={() => setFiltersOpen(false)}
              className="w-full mt-5 py-2.5 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px]"
            >
              Show {filteredProducts.length} Result{filteredProducts.length === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
