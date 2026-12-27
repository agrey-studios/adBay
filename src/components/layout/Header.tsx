import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  Flame,
  Heart,
  Headphones,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  Search,
  ShoppingCart,
  Store,
  Truck,
  User as UserIcon,
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { BONLEE_BRAND } from '../../lib/bonleeBrand';
import { CategoryIcon } from '../common/CategoryIcon';
import { RoleActionButton } from '../common/RoleActionButton';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { formatKES } from '../../utils/format';
import { maskEmail } from '../../utils/privacy';
import { buildSellerMenuConfig } from '../../lib/sellApplicationStatus';
import { NotificationCentrePanel } from '../notifications/NotificationCentrePanel';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  showLeftSidebarToggle?: boolean;
}

export function Header({
  onOpenMobileMenu,
  showLeftSidebarToggle = true,
}: HeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    user,
    userProfile,
    sellerProfile,
    courierProfile,
    logisticsProfile,
    hasSellerPortalAccess,
    hasLogisticsPortalAccess,
    isAdmin,
    openBecomePartnerModal,
    categories,
    brands,
    products,
    cart,
    wishlistIds,
    openGuestAuthSheet,
    notifications,
    unreadNotificationCount,
    sellerStatusState,
    searchHistory,
    recordSearchQuery,
    siteContent,
    logout,
  } = useMarketplace();
  const sellerMenu = buildSellerMenuConfig(sellerStatusState);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [miniCartOpen, setMiniCartOpen] = useState(false);
  const [moreCatsOpen, setMoreCatsOpen] = useState(false);
  const catNavRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const moreCatsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!accountOpen && !notifOpen && !miniCartOpen && !moreCatsOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (accountOpen && accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountOpen(false);
      }
      if (moreCatsOpen && moreCatsRef.current && !moreCatsRef.current.contains(target)) {
        setMoreCatsOpen(false);
      }
    };
    const handleScroll = () => {
      setAccountOpen(false);
      setMiniCartOpen(false);
      setMoreCatsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [accountOpen, notifOpen, miniCartOpen, moreCatsOpen]);

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const wishlistCount = wishlistIds.size;

  const miniCartItems = useMemo(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    return cart
      .map((item) => {
        const product = prodMap.get(item.productId);
        return product ? { item, product } : null;
      })
      .filter((x): x is { item: (typeof cart)[number]; product: (typeof products)[number] } => Boolean(x));
  }, [cart, products]);

  const miniCartSubtotal = useMemo(
    () => miniCartItems.reduce((sum, { item, product }) => sum + product.priceKES * item.quantity, 0),
    [miniCartItems]
  );

  const firstName = useMemo(() => {
    const raw = (userProfile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Account').trim();
    return raw.split(/\s+/)[0] || 'Account';
  }, [userProfile?.displayName, user?.displayName, user?.email]);

  const phoneDigits = useMemo(
    () => (siteContent.contactPhone || siteContent.whatsappNumber || '').replace(/[^\d]/g, ''),
    [siteContent.contactPhone, siteContent.whatsappNumber]
  );

  const suggestions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) {
      return {
        products: [],
        categories: categories.slice(0, 4),
        brands: brands.slice(0, 3),
        sellers: [] as Array<{ sellerId: string; sellerName: string }>,
        recent: searchHistory.slice(0, 4),
      };
    }
    const sellerMap = new Map<string, string>();
    for (const p of products) {
      if (p.sellerName && p.sellerName.toLowerCase().includes(q) && !sellerMap.has(p.sellerId)) {
        sellerMap.set(p.sellerId, p.sellerName);
      }
    }
    return {
      products: products
        .filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.brand || '').toLowerCase().includes(q) ||
            p.sellerName.toLowerCase().includes(q)
        )
        .slice(0, 5),
      categories: categories.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 3),
      brands: brands.filter((b) => b.name.toLowerCase().includes(q)).slice(0, 3),
      sellers: Array.from(sellerMap.entries())
        .slice(0, 3)
        .map(([sellerId, sellerName]) => ({ sellerId, sellerName })),
      recent: [],
    };
  }, [searchTerm, products, categories, brands, searchHistory]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchTerm.trim();
    if (!clean) {
      navigate('/shop');
      return;
    }
    recordSearchQuery(clean);
    setSearchFocused(false);
    navigate(`/search?q=${encodeURIComponent(clean)}`);
  };

  const activeCategorySlug = location.pathname.startsWith('/category/')
    ? location.pathname.replace('/category/', '')
    : '';
  const isAllCategoriesActive = location.pathname === '/categories';
  const isTrackActive = location.pathname === '/track' || location.search.includes('tab=tracking');
  const isDealsActive = location.pathname === '/deals';
  const mainCategories = categories.slice(0, 5);
  const overflowCategories = categories.slice(5);

  const hasMatchingSuggestions =
    suggestions.products.length > 0 ||
    suggestions.categories.length > 0 ||
    suggestions.brands.length > 0 ||
    suggestions.sellers.length > 0 ||
    suggestions.recent.length > 0;

  const showSuggestionsBox = searchFocused && (hasMatchingSuggestions || searchTerm.trim().length > 0);

  const POPULAR_SEARCHES = ['iPhone', 'Anker', 'Headphones', 'Blender'];

  const renderSearchBar = (compact?: boolean) => (
    <div className="relative w-full">
      <form
        onSubmit={handleSearchSubmit}
        className={`flex items-center bg-[#F3F5F2] dark:bg-[#222222] border border-[#171717]/80 dark:border-white/25 focus-within:border-[#171717] dark:focus-within:border-[#9DFC03] focus-within:bg-white dark:focus-within:bg-[#1E1E1E] rounded-full p-[3px] pl-1 transition-all duration-150 ${
          compact ? 'h-[38px]' : 'h-[38px] lg:h-[40px]'
        }`}
      >
        <Search className="w-[16px] h-[16px] text-[#666666] dark:text-[#A3A3A3] shrink-0 ml-[6px] mr-[5px]" />
        <input
          type="text"
          value={searchTerm}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search products, brands and categories..."
          aria-label="Search Bonlee"
          className="flex-1 min-w-0 bg-transparent text-[12px] lg:text-[13px] text-[#171717] dark:text-white placeholder:text-[#666666] dark:placeholder:text-[#9CA3AF] focus:outline-none"
        />
        <button
          type="submit"
          className={`shrink-0 inline-flex items-center justify-center gap-1 rounded-full bg-[#9DFC03] hover:bg-[#8de600] active:scale-[0.98] text-[#171717] font-bold transition-all cursor-pointer whitespace-nowrap ${
            compact ? 'h-[30px] px-[12px] text-[12px]' : 'h-[30px] lg:h-[32px] px-[12px] lg:px-[14px] text-[12px]'
          }`}
        >
          <Search className="w-[14px] h-[14px] sm:hidden" />
          <span>Search</span>
        </button>
      </form>

      {/* Search Suggestions Popover */}
      {showSuggestionsBox && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-[#1E1E1E] border border-[#E2E6E0] dark:border-white/10 rounded-[10px] shadow-xl z-50 overflow-hidden">
          {suggestions.recent.length > 0 && (
            <div className="p-2.5 border-b border-[#EEF0EC] dark:border-white/10">
              <p className="text-[10.5px] font-bold text-[#666666] dark:text-[#A3A3A3] px-2 mb-1.5">
                Recent searches
              </p>
              <div className="flex flex-wrap gap-1.5 px-2">
                {suggestions.recent.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onMouseDown={() => navigate(`/search?q=${encodeURIComponent(term)}`)}
                    className="text-[11.5px] px-2.5 py-1 bg-[#F3F5F2] hover:bg-[#9DFC03]/30 dark:bg-[#2A2A2A] dark:hover:bg-[#333333] rounded-[6px] text-[#171717] dark:text-white transition-colors"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!searchTerm.trim() && (
            <div className="p-2.5 border-b border-[#EEF0EC] dark:border-white/10">
              <p className="text-[10.5px] font-bold text-[#666666] dark:text-[#A3A3A3] px-2 mb-1.5">
                Popular searches
              </p>
              <div className="flex flex-wrap gap-1.5 px-2">
                {POPULAR_SEARCHES.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onMouseDown={() => {
                      recordSearchQuery(term);
                      setSearchTerm(term);
                      navigate(`/search?q=${encodeURIComponent(term)}`);
                    }}
                    className="text-[11.5px] px-2.5 py-1 bg-[#E6F4EA] hover:bg-[#00C853]/20 dark:bg-[#00C853]/15 dark:hover:bg-[#00C853]/25 border border-[#00C853]/25 rounded-full text-[#15803D] dark:text-[#9DFC03] font-semibold transition-colors cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {suggestions.products.length > 0 && (
            <div className="p-1.5">
              <p className="text-[10.5px] font-bold text-[#666666] dark:text-[#A3A3A3] px-2.5 py-1">
                Products
              </p>
              {suggestions.products.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onMouseDown={() => navigate(`/product/${p.slug}`)}
                  className="w-full flex items-center gap-3 px-2.5 py-2 hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] rounded-[7px] text-left transition-colors"
                >
                  <img
                    src={p.images[0]}
                    alt={p.name}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 object-contain bg-[#F3F5F2] dark:bg-[#141414] rounded-[5px] p-0.5 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-[12.5px] font-normal text-[#171717] dark:text-white truncate">
                      {p.name}
                    </p>
                  </div>
                  <span className="text-[12px] font-bold text-[#171717] dark:text-[#9DFC03] tabular-nums shrink-0">
                    {formatKES(p.priceKES)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {(suggestions.categories.length > 0 || suggestions.brands.length > 0 || suggestions.sellers.length > 0) && (
            <div className="p-2.5 bg-[#F3F5F2] dark:bg-[#161616] border-t border-[#E2E6E0] dark:border-white/10 flex flex-wrap gap-1.5">
              {suggestions.categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onMouseDown={() => navigate(`/category/${c.slug}`)}
                  className="text-[11.5px] px-2.5 py-1 bg-white border border-[#DFE4DC] dark:border-white/10 dark:bg-[#242424] hover:border-[#171717] rounded-[6px] text-[#171717] dark:text-white transition-colors"
                >
                  {c.name}
                </button>
              ))}
              {suggestions.brands.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onMouseDown={() => navigate(`/shop?brand=${encodeURIComponent(b.name)}`)}
                  className="text-[11.5px] px-2.5 py-1 bg-[#9DFC03]/25 border border-[#9DFC03]/60 rounded-[6px] text-[#171717] dark:text-[#9DFC03] font-semibold transition-colors"
                >
                  Brand: {b.name}
                </button>
              ))}
              {suggestions.sellers.map((s) => (
                <button
                  key={s.sellerId}
                  type="button"
                  onMouseDown={() => navigate(`/seller/${encodeURIComponent(s.sellerId)}`)}
                  className="text-[11.5px] px-2.5 py-1 bg-emerald-50 border border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800 rounded-[6px] text-[#15803D] dark:text-[#4ADE80] font-semibold transition-colors"
                >
                  Seller: {s.sellerName}
                </button>
              ))}
            </div>
          )}

          {searchTerm.trim() && !hasMatchingSuggestions && (
            <div className="p-4 text-center space-y-2 text-[12px] text-[#555555] dark:text-[#B3B3B3]">
              <p>
                No exact matches found for <strong className="text-[#171717] dark:text-white">&ldquo;{searchTerm.trim()}&rdquo;</strong>.
              </p>
              <a
                href={BONLEE_BRAND.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Need help finding it? WhatsApp {BONLEE_BRAND.phoneDisplay}
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );

  const renderNotificationsControl = () => (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setNotifOpen((o) => !o);
          setAccountOpen(false);
        }}
        aria-label="Notifications"
        title="Notifications"
        className={`relative w-[36px] h-[36px] lg:w-9 lg:h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
          notifOpen
            ? 'bg-[#171717] border-[#171717] text-[#9DFC03]'
            : 'bg-white border-[#E5E7EB] hover:bg-[#F3F5F2] dark:bg-[#222222] dark:border-white/25 dark:hover:bg-[#2C2C2C] text-amber-500 dark:text-amber-400'
        }`}
      >
        <Bell className="w-[20px] h-[20px] lg:w-5 lg:h-5" strokeWidth={2} />
        {unreadNotificationCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums ring-1 ring-white dark:ring-[#141414]">
            {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {notifOpen && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-[#1E1E1E] border border-[#E2E6E0] dark:border-white/10 rounded-[10px] shadow-2xl z-50 overflow-hidden">
          <NotificationCentrePanel compact onClose={() => setNotifOpen(false)} />
        </div>
      )}
    </div>
  );

  const isCheckoutRoute = location.pathname === '/checkout';
  const hideCategoriesBar = location.pathname === '/account';

  if (isCheckoutRoute) {
    return (
      <header className="sticky top-0 z-30 bg-white dark:bg-[#141414] border-b border-[#E5E8E3] dark:border-white/10 shadow-xs">
        <div className="max-w-[1280px] mx-auto w-full px-3 h-[56px] flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-0.5 shrink-0"
            aria-label="Bonlee Home"
          >
            <span className="font-display font-extrabold text-[21px] tracking-tight text-[#171717] dark:text-white leading-none whitespace-nowrap">
              Bonlee
            </span>
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-[#15803D] dark:bg-[#9DFC03] self-end mb-0.5"
            />
          </Link>

          <div className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#15803D] dark:text-[#4ADE80]">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>Secure Checkout</span>
          </div>

          <Link
            to="/contact"
            className="text-[12.5px] font-semibold text-slate-700 dark:text-[#D4D4D4] hover:text-[#15803D] dark:hover:text-[#4ADE80] shrink-0"
          >
            Help
          </Link>
        </div>
      </header>
    );
  }

  return (
    <>
      {/* SECTION A: Top Announcement Bar (Light background, dark text, compact) */}
      <div className="bg-[#F3F5F2] dark:bg-[#1E1E1E] text-[#171717] dark:text-white border-b border-[#D4D9D1] dark:border-white/10">
        <div className="max-w-[1280px] mx-auto w-full px-[7px] h-8 flex items-center justify-between gap-[5px] text-[12px]">
          <Link
            to={siteContent.announcementLink || '/deals'}
            className="flex items-center gap-[5px] min-w-0 text-[#171717] dark:text-white/95 hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors font-medium whitespace-nowrap"
          >
            <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
            <span>Pay with M-Pesa • Buyer Protection</span>
          </Link>

          <div className="flex items-center gap-[7px] sm:gap-4 shrink-0 text-[#333333] dark:text-white/85">
            <a
              href={`https://wa.me/${phoneDigits}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors whitespace-nowrap"
              title="WhatsApp & SMS support"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
              <span className="hidden xs:inline sm:inline tabular-nums">
                {siteContent.contactPhone}
              </span>
            </a>
            <Link
              to="/page/contact-us"
              className="hidden sm:inline-flex items-center gap-1 hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors whitespace-nowrap"
            >
              <Headphones className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
              <span>Support</span>
            </Link>
            <a
              href={`mailto:${siteContent.contactEmail}`}
              className="hidden xl:inline text-[#525252] dark:text-white/75 hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors whitespace-nowrap"
            >
              {siteContent.contactEmail}
            </a>
          </div>
        </div>
      </div>

      {/* STICKY HEADER: Main Brand & Search + Category Navigation */}
      <header className="sticky top-0 z-30 shadow-xs">
        {/* SECTION B: Main Brand & Search Section (White background) */}
        <div className="bg-white dark:bg-[#141414] border-b border-[#E5E8E3] dark:border-white/10">
          <div className="max-w-[1280px] mx-auto w-full px-[7px] h-[56px] lg:h-[68px] flex flex-nowrap items-center justify-between gap-[6px] sm:gap-4 overflow-x-clip">
            {/* Left: Clean Bonlee Logo (no arrows, no flag sticker) */}
            <div className="flex items-center shrink-0">
              <Link
                to="/"
                className="inline-flex items-center gap-0.5 group shrink-0"
                aria-label="Bonlee Home"
              >
                <span className="font-display font-extrabold lg:font-black text-[22px] lg:text-[26px] tracking-tight text-[#171717] dark:text-white leading-none whitespace-nowrap">
                  Bonlee
                </span>
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-[#15803D] dark:bg-[#9DFC03] self-end mb-1"
                />
              </Link>
            </div>

            {/* Center: Expanded Search Bar (Desktop) */}
            <div className="hidden lg:block flex-1 max-w-3xl mx-2">
              {renderSearchBar(false)}
            </div>

            {/* Right: Saved, Bell, User, Menu (close together on mobile) */}
            <div className="flex flex-nowrap items-center gap-[2px] lg:gap-2 shrink-0">
              {/* Wishlist Icon */}
              <Link
                to="/account?tab=wishlist"
                aria-label="Wishlist"
                title="Wishlist"
                className="relative w-[36px] h-[36px] lg:w-9 lg:h-9 rounded-full border border-[#E5E7EB] dark:border-white/25 bg-white hover:bg-[#F3F5F2] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-rose-500 flex items-center justify-center transition-colors shrink-0"
              >
                <Heart className="w-[20px] h-[20px] lg:w-5 lg:h-5" strokeWidth={2} />
                {wishlistCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#15803D] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums ring-1 ring-white dark:ring-[#141414]">
                    {wishlistCount > 99 ? '99+' : wishlistCount}
                  </span>
                )}
              </Link>

              {/* Notifications Bell */}
              {renderNotificationsControl()}

              {/* Shopping Cart Icon + Green Badge + Mini-Cart Hover/Tap Popover (Desktop only) */}
              <div
                className="relative hidden lg:block"
                onMouseEnter={() => setMiniCartOpen(true)}
                onMouseLeave={() => setMiniCartOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMiniCartOpen((o) => !o);
                    setNotifOpen(false);
                    setAccountOpen(false);
                  }}
                  aria-label={`Shopping cart, ${cartCount} items`}
                  aria-expanded={miniCartOpen}
                  title="Shopping Cart"
                  className="relative inline-flex items-center gap-1.5 h-9 lg:h-10 px-2.5 lg:px-3.5 rounded-[8px] border border-[#171717] dark:border-white/25 bg-[#171717] hover:bg-[#262626] dark:bg-[#222222] dark:hover:bg-[#2E2E2E] text-white text-[12.5px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShoppingCart className="w-[18px] h-[18px] text-[#9DFC03] shrink-0" strokeWidth={2.2} />
                  <span className="hidden xl:inline">Cart</span>
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#9DFC03] text-[#171717] text-[10.5px] font-extrabold flex items-center justify-center tabular-nums">
                    {cartCount}
                  </span>
                </button>

                {miniCartOpen && (
                  <div className="absolute right-0 mt-1.5 w-80 max-w-[calc(100vw-1rem)] bg-white dark:bg-[#1E1E1E] border border-[#E2E6E0] dark:border-white/10 rounded-[10px] shadow-2xl z-50 overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-[#171717] text-white flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-bold">Your Cart ({cartCount})</span>
                      <span className="text-[12px] font-bold text-[#9DFC03] tabular-nums">
                        {formatKES(miniCartSubtotal)}
                      </span>
                    </div>
                    {miniCartItems.length === 0 ? (
                      <div className="p-4 text-center space-y-2">
                        <p className="text-[12px] text-[#666666] dark:text-[#A3A3A3]">
                          Your cart is empty.
                        </p>
                        <Link
                          to="/shop"
                          onClick={() => setMiniCartOpen(false)}
                          className="inline-block text-[12px] font-bold text-[#15803D] dark:text-[#9DFC03] hover:underline"
                        >
                          Browse products →
                        </Link>
                      </div>
                    ) : (
                      <>
                        <div className="max-h-60 overflow-y-auto divide-y divide-[#EEF0EC] dark:divide-white/10">
                          {miniCartItems.slice(0, 5).map(({ item, product }) => (
                            <Link
                              key={item.id}
                              to={`/product/${product.slug}`}
                              onClick={() => setMiniCartOpen(false)}
                              className="flex items-center gap-2.5 px-3 py-2.5 hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] transition-colors"
                            >
                              <img
                                src={product.images[0]}
                                alt={product.name}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 object-contain rounded-[6px] bg-[#F3F5F2] dark:bg-[#141414] p-0.5 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-[12px] font-semibold text-[#171717] dark:text-white line-clamp-1">
                                  {product.name}
                                </p>
                                <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3] tabular-nums">
                                  Qty: {item.quantity} · {formatKES(product.priceKES)}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                        <div className="p-3 bg-[#F3F5F2] dark:bg-[#161616] border-t border-[#E2E6E0] dark:border-white/10 grid grid-cols-2 gap-2">
                          <Link
                            to="/cart"
                            onClick={() => setMiniCartOpen(false)}
                            className="h-9 rounded-[7px] border-[1.5px] border-[#15803D] bg-white hover:bg-[#E6F4EA] text-[#15803D] text-[12px] font-bold flex items-center justify-center transition-colors"
                          >
                            View Cart
                          </Link>
                          <Link
                            to="/checkout"
                            onClick={() => setMiniCartOpen(false)}
                            className="h-9 rounded-[7px] bg-[#171717] hover:bg-[#262626] dark:bg-[#9DFC03] dark:text-[#171717] text-white text-[12px] font-bold flex items-center justify-center transition-colors"
                          >
                            Checkout
                          </Link>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Mobile User Avatar or Sign In */}
              {user ? (
                <>
                  <Link
                    to="/account"
                    aria-label="My Account"
                    title={firstName}
                    className="lg:hidden w-[34px] h-[34px] rounded-full overflow-hidden border border-[#15803D] shrink-0 flex items-center justify-center bg-[#15803D] text-white text-[13px] font-bold"
                  >
                    {userProfile?.photoUrl || user.photoURL ? (
                      <img
                        src={userProfile?.photoUrl || user.photoURL || ''}
                        alt={firstName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{firstName.slice(0, 1).toUpperCase()}</span>
                    )}
                  </Link>
                </>
              ) : (
                <div className="lg:hidden flex items-center gap-[4px] shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      openGuestAuthSheet({
                        title: 'Sign in to Bonlee',
                        subtitle: 'Sign in to message sellers, save favourites, and sell on Bonlee.',
                      })
                    }
                    className="h-[30px] px-2 rounded-full border border-[#E5E7EB] bg-white text-[#171717] text-[11px] font-bold whitespace-nowrap cursor-pointer"
                  >
                    Sign In
                  </button>
                </div>
              )}

              {/* Mobile Menu Button (36x36px, icon 20x20px, border 1px #E5E7EB, white bg) */}
              {showLeftSidebarToggle && (
                <button
                  type="button"
                  onClick={onOpenMobileMenu}
                  aria-label="Open menu"
                  className="lg:hidden w-[36px] h-[36px] rounded-full border border-[#E5E7EB] dark:border-white/25 bg-white hover:bg-[#F3F5F2] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-emerald-600 dark:text-[#9DFC03] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <Menu className="w-[20px] h-[20px]" strokeWidth={2} />
                </button>
              )}

              {/* User Profile / Account Dropdown (Desktop — FIRST NAME ONLY) */}
              {user ? (
                <div className="hidden lg:flex items-center gap-2 shrink-0">
                  <div ref={accountMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen((o) => !o);
                      setNotifOpen(false);
                      setMiniCartOpen(false);
                    }}
                    aria-label="Open account menu"
                    title={firstName}
                    className={`inline-flex items-center gap-2 h-10 pl-0.5 pr-2.5 rounded-full border transition-colors whitespace-nowrap cursor-pointer ${
                      accountOpen
                        ? 'bg-[#171717] border-[#171717] text-white'
                        : 'bg-[#F3F5F2]/60 border-[#171717]/70 hover:bg-[#E7EBE5] dark:bg-[#222222] dark:border-white/25 dark:hover:bg-[#2C2C2C] text-[#171717] dark:text-white'
                    }`}
                  >
                    {userProfile?.photoUrl || user.photoURL ? (
                      <img
                        src={userProfile?.photoUrl || user.photoURL || ''}
                        alt={firstName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover bg-[#F3F5F2] dark:bg-[#242424] ring-2 ring-[#9DFC03]/70 shrink-0"
                      />
                    ) : (
                      <span className="w-9 h-9 rounded-full bg-[#9DFC03] text-[#171717] text-[13px] font-extrabold flex items-center justify-center ring-2 ring-[#171717]/10 dark:ring-white/15 shrink-0">
                        {firstName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span
                      title={firstName}
                      className="max-w-[84px] truncate text-[12.5px] font-bold"
                    >
                      {firstName}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                        accountOpen ? 'rotate-180 text-[#9DFC03]' : 'text-[#666666] dark:text-[#A3A3A3]'
                      }`}
                    />
                  </button>

                  {accountOpen && (
                    <div className="absolute right-0 mt-2 w-[340px] max-w-[calc(100vw-1rem)] bg-white dark:bg-[#1E1E1E] border border-[#E2E6E0] dark:border-white/10 rounded-[10px] shadow-2xl z-50 py-1.5 text-[12.5px] overflow-hidden">
                      <div className="px-4 py-3 bg-[#171717] text-white -mt-1.5 mb-1">
                        <p className="font-bold text-[13px] truncate">{userProfile?.displayName || 'Bonlee User'}</p>
                        <p className="text-[11px] text-white/75 truncate whitespace-nowrap">
                          {maskEmail(user.email || undefined)}
                        </p>
                      </div>
                      <div className="px-3 py-1.5 empty:hidden">
                        <RoleActionButton currentRoleId="customer" onNavigate={() => setAccountOpen(false)} />
                      </div>
                      <div className="flex flex-col gap-[4px] md:gap-0">
                        <Link
                          to="/account"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 h-[36px] min-h-[36px] py-[8px] px-[12px] text-[13px] md:h-auto md:min-h-0 md:px-4 md:py-2 md:text-[12.5px] text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                        >
                          <Package className="w-[18px] h-[18px] md:w-4 md:h-4 text-emerald-600 dark:text-[#9DFC03] shrink-0" />
                          <span>My Orders &amp; Account</span>
                        </Link>
                        <Link
                          to="/account?tab=wishlist"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 h-[36px] min-h-[36px] py-[8px] px-[12px] text-[13px] md:h-auto md:min-h-0 md:px-4 md:py-2 md:text-[12.5px] text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                        >
                          <Heart className="w-[18px] h-[18px] md:w-4 md:h-4 text-rose-500 shrink-0" />
                          <span>Wishlist ({wishlistCount})</span>
                        </Link>
                        {!isAdmin && sellerMenu.showSellerSection ? (
                          <div className="border-t border-[#EEF0EC] dark:border-white/10 mt-1 pt-1">
                            <p className="px-3 md:px-4 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Seller
                            </p>
                            {sellerMenu.items.map((item) => (
                              <Link
                                key={item.id}
                                to={item.to}
                                onClick={() => setAccountOpen(false)}
                                className="w-full flex items-center justify-between gap-2 h-[36px] min-h-[36px] py-[8px] px-[12px] text-[13px] md:h-auto md:min-h-0 md:px-4 md:py-2 md:text-[12.5px] text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] text-left"
                              >
                                <span className="inline-flex items-center gap-2.5 min-w-0">
                                  <Store className="w-[18px] h-[18px] md:w-4 md:h-4 text-emerald-600 dark:text-[#9DFC03] shrink-0" />
                                  <span className="truncate">{item.label}</span>
                                </span>
                                {item.badge && (
                                  <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                                    {item.badge}
                                  </span>
                                )}
                              </Link>
                            ))}
                          </div>
                        ) : !isAdmin ? (
                          sellerMenu.items.map((item) => (
                            <Link
                              key={item.id}
                              to={item.to}
                              onClick={() => setAccountOpen(false)}
                              className="w-full flex items-center gap-2.5 h-[36px] min-h-[36px] py-[8px] px-[12px] text-[13px] md:h-auto md:min-h-0 md:px-4 md:py-2 md:text-[12.5px] text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] text-left"
                            >
                              <Store className="w-[18px] h-[18px] md:w-4 md:h-4 text-emerald-600 dark:text-[#9DFC03] shrink-0" />
                              <span>{item.label}</span>
                            </Link>
                          ))
                        ) : null}
                        <PWAInstallButton
                          variant="menu-item"
                          label="Install App"
                          onAction={() => setAccountOpen(false)}
                        />
                      </div>
                      <div className="border-t border-[#EEF0EC] dark:border-white/10 mt-1 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAccountOpen(false);
                            logout();
                          }}
                          className="w-full flex items-center gap-2.5 px-4 py-2 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <LogOut className="w-4 h-4 shrink-0" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                  </div>
                </div>
              ) : (
                <div className="hidden lg:flex items-center gap-2 shrink-0">
                  <Link
                    to="/auth"
                    className="inline-flex items-center gap-2 h-10 pl-1.5 pr-3.5 rounded-full border border-[#171717] dark:border-[#9DFC03] bg-white hover:bg-[#171717] text-[#171717] hover:text-[#9DFC03] dark:bg-transparent dark:text-[#9DFC03] dark:hover:bg-[#9DFC03] dark:hover:text-[#171717] text-[12.5px] font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <span className="w-7 h-7 rounded-full bg-[#9DFC03] text-[#171717] flex items-center justify-center shrink-0">
                      <UserIcon className="w-4 h-4" />
                    </span>
                    <span>Sign In</span>
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Mobile Row 2: Full-width Search Bar */}
          <div className="lg:hidden max-w-[1280px] mx-auto w-full px-[7px] pb-[7px]">
            {renderSearchBar(true)}
          </div>
        </div>

        {/* SECTION C: Category Navigation Bar (Desktop sticky — full labels + More dropdown) */}
        {!hideCategoriesBar && (
        <nav
          aria-label="Product categories"
          className="hidden lg:block bg-[#171717] text-white border-b border-white/15"
        >
          <div className="max-w-[1280px] mx-auto w-full px-[7px] h-12 flex items-center gap-1 relative">
            <div
              ref={catNavRef}
              className="flex-1 min-w-0 h-full flex items-center justify-between gap-0.5"
            >
              <div className="flex items-center gap-0.5 h-full min-w-0">
                <Link
                  to="/categories"
                  className={`h-full px-2.5 inline-flex items-center gap-1.5 text-[12.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    isAllCategoriesActive
                      ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                      : 'border-transparent text-white font-semibold hover:text-[#9DFC03] hover:bg-white/5'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4 text-[#9DFC03] shrink-0" strokeWidth={2} />
                  <span>All Categories</span>
                </Link>

                <span className="h-5 w-px bg-white/20 mx-1 shrink-0" aria-hidden="true" />

                <Link
                  to="/deals"
                  className={`h-full px-2.5 inline-flex items-center gap-1.5 text-[12.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    isDealsActive
                      ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                      : 'border-transparent text-white/90 font-medium hover:text-[#9DFC03] hover:bg-white/5'
                  }`}
                >
                  <Flame className="w-4 h-4 text-[#9DFC03] shrink-0" strokeWidth={2} />
                  <span>Today&apos;s Deals</span>
                </Link>

                {mainCategories.map((cat) => {
                  const active = activeCategorySlug === cat.slug;
                  return (
                    <Link
                      key={cat.id}
                      to={`/category/${cat.slug}`}
                      className={`h-full px-2.5 inline-flex items-center gap-1.5 text-[12.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                        active
                          ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                          : 'border-transparent text-white/85 font-medium hover:text-[#9DFC03] hover:bg-white/5'
                      }`}
                    >
                      <CategoryIcon
                        category={cat}
                        className="w-4 h-4 bg-transparent text-[#9DFC03]"
                        iconClassName="w-3.5 h-3.5"
                        rounded="full"
                      />
                      <span>{cat.name}</span>
                    </Link>
                  );
                })}

                {overflowCategories.length > 0 && (
                  <div ref={moreCatsRef} className="relative h-full flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => setMoreCatsOpen((o) => !o)}
                      aria-expanded={moreCatsOpen}
                      className={`h-full px-2.5 inline-flex items-center gap-1 text-[12.5px] whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                        moreCatsOpen || overflowCategories.some((c) => c.slug === activeCategorySlug)
                          ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                          : 'border-transparent text-white/85 font-medium hover:text-[#9DFC03] hover:bg-white/5'
                      }`}
                    >
                      <span>More</span>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreCatsOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {moreCatsOpen && (
                      <div className="absolute left-0 top-full mt-0 w-56 bg-white dark:bg-[#1E1E1E] border border-[#E2E6E0] dark:border-white/10 rounded-b-[10px] shadow-2xl z-50 py-1.5 overflow-hidden">
                        {overflowCategories.map((cat) => (
                          <Link
                            key={cat.id}
                            to={`/category/${cat.slug}`}
                            onClick={() => setMoreCatsOpen(false)}
                            className={`flex items-center gap-2.5 px-3.5 py-2 text-[12.5px] transition-colors ${
                              activeCategorySlug === cat.slug
                                ? 'bg-[#E6F4EA] dark:bg-[#15803D]/20 text-[#15803D] dark:text-[#9DFC03] font-bold'
                                : 'text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]'
                            }`}
                          >
                            <CategoryIcon
                              category={cat}
                              className="w-5 h-5 bg-[#F3F5F2] dark:bg-white/10 text-[#15803D] dark:text-[#9DFC03]"
                              iconClassName="w-3.5 h-3.5"
                              rounded="full"
                            />
                            <span className="truncate">{cat.name}</span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <Link
                to="/track"
                className={`h-full px-3 inline-flex items-center gap-1.5 text-[12.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  isTrackActive
                    ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                    : 'border-transparent text-white/90 font-semibold hover:text-[#9DFC03] hover:bg-white/5'
                }`}
              >
                <Truck className="w-4 h-4 text-[#9DFC03] shrink-0" strokeWidth={2} />
                <span>Track Order</span>
              </Link>
            </div>
          </div>
        </nav>
        )}
      </header>

      {/* Mobile Category Navigation Bar — Horizontally Scrollable with right fade edge */}
      {!hideCategoriesBar && (
      <nav
        aria-label="Mobile product categories"
        className="lg:hidden relative bg-[#171717] text-white border-b border-white/15"
      >
        <div className="max-w-[1280px] mx-auto w-full px-[7px] pr-8 py-1.5 flex items-center gap-[6px] overflow-x-auto no-scrollbar scroll-smooth">
          <Link
            to="/categories"
            className={`h-[30px] px-2.5 rounded-full border inline-flex items-center gap-1.5 text-[12px] whitespace-nowrap shrink-0 transition-colors ${
              isAllCategoriesActive
                ? 'border-[#9DFC03] bg-white/10 text-[#9DFC03] font-bold'
                : 'border-white/20 bg-white/5 text-white font-semibold hover:text-[#9DFC03]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#9DFC03] shrink-0" strokeWidth={2} />
            <span>All Categories</span>
          </Link>

          <Link
            to="/deals"
            className={`h-[30px] px-2.5 rounded-full border inline-flex items-center gap-1.5 text-[12px] whitespace-nowrap shrink-0 transition-colors ${
              isDealsActive
                ? 'border-[#9DFC03] bg-white/10 text-[#9DFC03] font-bold'
                : 'border-white/20 bg-white/5 text-white/90 font-medium hover:text-[#9DFC03]'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-[#9DFC03] shrink-0" strokeWidth={2} />
            <span>Today&apos;s Deals</span>
          </Link>

          <Link
            to="/track"
            className={`h-[30px] px-2.5 rounded-full border inline-flex items-center gap-1.5 text-[12px] whitespace-nowrap shrink-0 transition-colors ${
              isTrackActive
                ? 'border-[#9DFC03] bg-white/10 text-[#9DFC03] font-bold'
                : 'border-white/20 bg-white/5 text-white/90 font-medium hover:text-[#9DFC03]'
            }`}
          >
            <Truck className="w-3.5 h-3.5 text-[#9DFC03] shrink-0" strokeWidth={2} />
            <span>Track Order</span>
          </Link>

          {categories.map((cat) => {
            const active = activeCategorySlug === cat.slug;
            return (
              <Link
                key={cat.id}
                to={`/category/${cat.slug}`}
                className={`h-[30px] pl-1.5 pr-2.5 rounded-full border inline-flex items-center gap-1.5 text-[12px] whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[#9DFC03] bg-white/10 text-[#9DFC03] font-bold'
                    : 'border-white/20 bg-white/5 text-white/90 font-medium hover:text-[#9DFC03]'
                }`}
              >
                <CategoryIcon
                  category={cat}
                  className="w-4 h-4 bg-transparent text-[#9DFC03]"
                  iconClassName="w-3.5 h-3.5"
                  rounded="full"
                />
                <span>{cat.name}</span>
              </Link>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[#171717] to-transparent"
        />
      </nav>
      )}
    </>
  );
}
