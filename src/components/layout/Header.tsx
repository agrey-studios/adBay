import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Heart,
  Headphones,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Moon,
  Package,
  PanelRight,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Sun,
  Truck,
  User as UserIcon,
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { KenyaFlagIcon } from '../common/KenyaFlagIcon';
import { formatKES } from '../../utils/format';

interface HeaderProps {
  onOpenMobileMenu: () => void;
  rightPanelOpen: boolean;
  onToggleRightPanel: () => void;
  showLeftSidebarToggle?: boolean;
  showRightPanelToggle?: boolean;
}

export function Header({
  onOpenMobileMenu,
  rightPanelOpen,
  onToggleRightPanel,
  showLeftSidebarToggle = true,
  showRightPanelToggle = true,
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
    categories,
    brands,
    products,
    cart,
    wishlistIds,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    theme,
    toggleTheme,
    searchHistory,
    recordSearchQuery,
    siteContent,
    logout,
  } = useMarketplace();

  const [searchTerm, setSearchTerm] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);
  const wishlistCount = wishlistIds.size;

  const phoneDigits = useMemo(
    () => (siteContent.contactPhone || '+254700123456').replace(/[^\d]/g, ''),
    [siteContent.contactPhone]
  );

  const suggestions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) {
      return {
        products: [],
        categories: categories.slice(0, 4),
        brands: brands.slice(0, 3),
        recent: searchHistory.slice(0, 4),
      };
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
  const isAllProductsActive = location.pathname === '/shop' && !location.search;
  const isDealsActive = location.pathname === '/deals';

  const hasSuggestions =
    suggestions.products.length > 0 ||
    suggestions.categories.length > 0 ||
    suggestions.brands.length > 0 ||
    suggestions.recent.length > 0;

  const announcementMessage =
    siteContent.announcementEnabled && siteContent.announcementText
      ? siteContent.announcementText
      : 'Fast nationwide delivery across Kenya · Pay via M-Pesa STK Push & Card';

  const renderSearchBar = (compact?: boolean) => (
    <div className="relative w-full">
      <form
        onSubmit={handleSearchSubmit}
        className={`flex items-center bg-[#F3F5F2] dark:bg-[#222222] border border-[#DFE4DC] dark:border-white/10 focus-within:border-[#171717] dark:focus-within:border-[#9DFC03] focus-within:bg-white dark:focus-within:bg-[#1E1E1E] rounded-[10px] p-1 transition-all duration-150 ${
          compact ? 'h-10' : 'h-11'
        }`}
      >
        <Search className="w-4 h-4 text-[#666666] dark:text-[#A3A3A3] shrink-0 ml-2.5 mr-2" />
        <input
          type="text"
          value={searchTerm}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search products, brands and categories..."
          aria-label="Search adBay"
          className="flex-1 min-w-0 bg-transparent text-[13px] text-[#171717] dark:text-white placeholder:text-[#666666] dark:placeholder:text-[#9CA3AF] focus:outline-none"
        />
        <button
          type="submit"
          className={`shrink-0 inline-flex items-center justify-center gap-1.5 rounded-[7px] bg-[#9DFC03] hover:bg-[#8de600] active:scale-[0.98] text-[#171717] font-bold transition-all cursor-pointer whitespace-nowrap ${
            compact ? 'h-8 px-3.5 text-[12px]' : 'h-[34px] px-4 sm:px-5 text-[12.5px]'
          }`}
        >
          <Search className="w-3.5 h-3.5 sm:hidden" />
          <span>Search</span>
        </button>
      </form>

      {/* Search Suggestions Popover */}
      {searchFocused && hasSuggestions && (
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

          {(suggestions.categories.length > 0 || suggestions.brands.length > 0) && (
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
        className={`relative w-9 h-9 lg:w-10 lg:h-10 rounded-[8px] flex items-center justify-center transition-colors cursor-pointer ${
          notifOpen
            ? 'bg-[#171717] text-[#9DFC03]'
            : 'bg-[#F3F5F2] hover:bg-[#E7EBE5] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-[#171717] dark:text-white'
        }`}
      >
        <Bell className="w-[18px] h-[18px]" strokeWidth={2} />
        {unreadNotificationCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#9DFC03] text-[#171717] text-[10px] font-extrabold flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-[#141414]">
            {unreadNotificationCount}
          </span>
        )}
      </button>

      {notifOpen && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white dark:bg-[#1E1E1E] border border-[#E2E6E0] dark:border-white/10 rounded-[10px] shadow-2xl z-50 overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#171717] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[12.5px] font-bold">Notifications</span>
              <span className="text-[11px] text-[#9DFC03] font-semibold tabular-nums">
                {unreadNotificationCount} unread
              </span>
            </div>
            {unreadNotificationCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9DFC03] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>
          <div className="max-h-72 overflow-y-auto dark-scrollbar divide-y divide-[#EEF0EC] dark:divide-white/10">
            {notifications.length === 0 ? (
              <p className="p-4 text-[12px] text-[#666666] dark:text-[#A3A3A3] text-center">
                Order, M-Pesa, and delivery updates appear here.
              </p>
            ) : (
              notifications.slice(0, 8).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    markNotificationRead(n.id);
                    setNotifOpen(false);
                    if (n.link) navigate(n.link);
                  }}
                  className={`w-full text-left px-3.5 py-2.5 hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] transition-colors cursor-pointer ${
                    n.read ? 'opacity-65' : 'bg-[#9DFC03]/10'
                  }`}
                >
                  <p className="text-[12px] font-semibold text-[#171717] dark:text-white">{n.title}</p>
                  <p className="text-[11.5px] text-[#666666] dark:text-[#A3A3A3] line-clamp-2">{n.body}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* SECTION A: Top Announcement Bar (Charcoal background, white text, compact) */}
      <div className="bg-[#171717] text-white border-b border-white/10">
        <div className="px-3.5 sm:px-6 h-8 flex items-center justify-between gap-3 text-[11px] sm:text-[11.5px]">
          <Link
            to={siteContent.announcementLink || '/deals'}
            className="flex items-center gap-1.5 min-w-0 truncate text-white/95 hover:text-[#9DFC03] transition-colors font-medium"
          >
            <Truck className="w-3.5 h-3.5 text-[#9DFC03] shrink-0" />
            <span className="truncate">{announcementMessage}</span>
          </Link>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0 text-white/85">
            <a
              href={`https://wa.me/${phoneDigits}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#9DFC03] transition-colors whitespace-nowrap"
              title="WhatsApp & SMS support"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#9DFC03] shrink-0" />
              <span className="hidden xs:inline sm:inline tabular-nums">
                {siteContent.contactPhone}
              </span>
            </a>
            <Link
              to="/page/contact-us"
              className="hidden sm:inline-flex items-center gap-1 hover:text-[#9DFC03] transition-colors whitespace-nowrap"
            >
              <Headphones className="w-3.5 h-3.5 text-[#9DFC03] shrink-0" />
              <span>Support</span>
            </Link>
            <a
              href={`mailto:${siteContent.contactEmail}`}
              className="hidden xl:inline text-white/75 hover:text-[#9DFC03] transition-colors whitespace-nowrap"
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
          <div className="px-3.5 sm:px-6 h-14 lg:h-[68px] flex items-center justify-between gap-2.5 sm:gap-4">
            {/* Left: Prominent adBay Logo + optional history arrows */}
            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                to="/"
                className="inline-flex items-center gap-2 group shrink-0"
                aria-label="adBay Home"
              >
                <span className="w-8 h-8 lg:w-9 lg:h-9 rounded-[8px] bg-[#9DFC03] text-[#171717] flex items-center justify-center shadow-xs transition-transform duration-150 group-hover:scale-[1.04] shrink-0">
                  <ShoppingBag className="w-[18px] h-[18px] lg:w-5 lg:h-5" strokeWidth={2.4} />
                </span>
                <span className="font-display font-black text-[21px] lg:text-[24px] tracking-tight text-[#171717] dark:text-white leading-none whitespace-nowrap">
                  adBay
                </span>
                <KenyaFlagIcon className="w-4 h-4 shrink-0" />
              </Link>

              <div className="hidden xl:flex items-center gap-1 ml-1 pl-2.5 border-l border-[#E5E8E3] dark:border-white/10">
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  aria-label="Go back"
                  className="w-7 h-7 rounded-[6px] bg-[#F3F5F2] hover:bg-[#E7EBE5] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-[#666666] hover:text-[#171717] dark:text-[#B3B3B3] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate(1)}
                  aria-label="Go forward"
                  className="w-7 h-7 rounded-[6px] bg-[#F3F5F2] hover:bg-[#E7EBE5] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-[#666666] hover:text-[#171717] dark:text-[#B3B3B3] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Center: Prominent Search Bar (Desktop) */}
            <div className="hidden lg:block flex-1 max-w-2xl mx-2">
              {renderSearchBar(false)}
            </div>

            {/* Right: Wishlist, Notifications, Mobile Menu, Cart, Panel Toggle, Account */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Wishlist Icon */}
              <Link
                to="/account?tab=wishlist"
                aria-label="Wishlist"
                title="Saved Items / Wishlist"
                className="relative w-9 h-9 lg:w-10 lg:h-10 rounded-[8px] bg-[#F3F5F2] hover:bg-[#E7EBE5] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-[#171717] dark:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Heart className="w-[18px] h-[18px]" strokeWidth={2} />
                {wishlistCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#171717] text-[#9DFC03] text-[10px] font-extrabold flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-[#141414]">
                    {wishlistCount}
                  </span>
                )}
              </Link>

              {/* Notifications Bell */}
              {renderNotificationsControl()}

              {/* Mobile Menu Button (right of Notifications) */}
              {showLeftSidebarToggle && (
                <button
                  type="button"
                  onClick={onOpenMobileMenu}
                  aria-label="Open menu"
                  className="lg:hidden w-9 h-9 rounded-[8px] bg-[#F3F5F2] hover:bg-[#E7EBE5] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-[#171717] dark:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <Menu className="w-[18px] h-[18px]" strokeWidth={2.2} />
                </button>
              )}

              {/* Shopping Cart Icon + Green Badge */}
              <Link
                to="/cart"
                aria-label={`Shopping cart, ${cartCount} items`}
                title="Shopping Cart"
                className="relative inline-flex items-center gap-1.5 h-9 lg:h-10 px-2.5 lg:px-3.5 rounded-[8px] bg-[#171717] hover:bg-[#262626] dark:bg-[#222222] dark:hover:bg-[#2E2E2E] text-white text-[12.5px] font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-[18px] h-[18px] text-[#9DFC03]" strokeWidth={2.2} />
                <span className="hidden xl:inline">Cart</span>
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#9DFC03] text-[#171717] text-[10.5px] font-extrabold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              </Link>

              {/* Collapsible Right Shopping Panel Toggle */}
              {showRightPanelToggle && (
                <button
                  type="button"
                  onClick={onToggleRightPanel}
                  aria-label="Toggle right shopping panel"
                  title="Toggle Quick Cart & Recommendations"
                  className={`hidden sm:flex w-9 h-9 lg:w-10 lg:h-10 rounded-[8px] items-center justify-center transition-colors shrink-0 cursor-pointer ${
                    rightPanelOpen
                      ? 'bg-[#9DFC03] text-[#171717]'
                      : 'bg-[#F3F5F2] hover:bg-[#E7EBE5] dark:bg-[#222222] dark:hover:bg-[#2C2C2C] text-[#171717] dark:text-white'
                  }`}
                >
                  <PanelRight className="w-[18px] h-[18px]" strokeWidth={2} />
                </button>
              )}

              {/* User Profile / Account Dropdown (Desktop) */}
              {user ? (
                <div className="relative hidden lg:block">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen((o) => !o);
                      setNotifOpen(false);
                    }}
                    className={`inline-flex items-center gap-2 h-10 pl-1.5 pr-2.5 rounded-[8px] border text-[12.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      accountOpen
                        ? 'bg-[#171717] text-white border-[#171717]'
                        : 'bg-white hover:bg-[#F3F5F2] dark:bg-[#1E1E1E] dark:hover:bg-[#2A2A2A] border-[#DFE4DC] dark:border-white/10 text-[#171717] dark:text-white'
                    }`}
                  >
                    {userProfile?.photoUrl || user.photoURL ? (
                      <img
                        src={userProfile?.photoUrl || user.photoURL || ''}
                        alt={userProfile?.displayName || 'User avatar'}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-[6px] object-cover bg-[#F3F5F2] dark:bg-[#242424] shrink-0"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-[6px] bg-[#9DFC03] text-[#171717] text-[12px] font-extrabold flex items-center justify-center shrink-0">
                        {(userProfile?.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="max-w-[100px] truncate">
                      {userProfile?.displayName || user.email?.split('@')[0]}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                        accountOpen ? 'rotate-180 text-[#9DFC03]' : 'text-[#666666] dark:text-[#A3A3A3]'
                      }`}
                    />
                  </button>

                  {accountOpen && (
                    <div className="absolute right-0 mt-2 w-60 bg-white dark:bg-[#1E1E1E] border border-[#E2E6E0] dark:border-white/10 rounded-[10px] shadow-2xl z-50 py-1.5 text-[12.5px] overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-[#171717] text-white -mt-1.5 mb-1">
                        <p className="font-bold truncate">{userProfile?.displayName || 'adBay User'}</p>
                        <p className="text-[11px] text-white/70 truncate">{user.email}</p>
                      </div>
                      <Link
                        to="/account"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                      >
                        <Package className="w-4 h-4 text-emerald-600 dark:text-[#9DFC03]" />
                        <span>My Orders &amp; Account</span>
                      </Link>
                      <Link
                        to="/account?tab=wishlist"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                      >
                        <Heart className="w-4 h-4 text-rose-500" />
                        <span>Saved Items ({wishlistCount})</span>
                      </Link>
                      {!sellerProfile && !hasSellerPortalAccess ? (
                        <Link
                          to="/sell"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                        >
                          <Store className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          <span>Sell on adBay</span>
                        </Link>
                      ) : (
                        <Link
                          to={hasSellerPortalAccess ? '/seller' : '/sell'}
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                        >
                          <Store className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          <span>Seller Dashboard</span>
                        </Link>
                      )}
                      <Link
                        to="/courier"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                      >
                        <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>{courierProfile ? 'Courier Dashboard' : 'Become a Courier'}</span>
                      </Link>
                      <Link
                        to="/logistics"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                      >
                        <Package className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        <span>
                          {logisticsProfile || hasLogisticsPortalAccess || isAdmin
                            ? 'Logistics Dashboard'
                            : 'Logistics Companies'}
                        </span>
                      </Link>
                      <Link
                        to="/courier-company"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                      >
                        <Building2 className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                        <span>Courier Company Desk</span>
                      </Link>
                      <Link
                        to="/station"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                      >
                        <MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                        <span>Pickup Station Desk</span>
                      </Link>
                      <Link
                        to="/partner/register"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A]"
                      >
                        <Truck className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                        <span>Partner Registration</span>
                      </Link>
                      {isAdmin && (
                        <Link
                          to="/admin"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 px-3.5 py-2 text-[#171717] dark:text-[#9DFC03] font-bold bg-[#9DFC03]/15 hover:bg-[#9DFC03]/25"
                        >
                          <ShieldCheck className="w-4 h-4 text-[#171717] dark:text-[#9DFC03]" />
                          <span>Admin Console</span>
                        </Link>
                      )}
                      <div className="border-t border-[#EEF0EC] dark:border-white/10 mt-1 pt-1">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={theme === 'dark'}
                          aria-label="Toggle light or dark theme"
                          onClick={toggleTheme}
                          className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2 text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            {theme === 'dark' ? (
                              <Moon className="w-4 h-4 text-[#9DFC03]" />
                            ) : (
                              <Sun className="w-4 h-4 text-amber-500" />
                            )}
                            <span>{theme === 'dark' ? 'Dark Theme' : 'Light Theme'}</span>
                          </span>
                          <span
                            className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                              theme === 'dark' ? 'bg-[#9DFC03] justify-end' : 'bg-slate-300 justify-start'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-full shadow-xs ${
                                theme === 'dark' ? 'bg-[#171717]' : 'bg-white'
                              }`}
                            />
                          </span>
                        </button>
                      </div>
                      <div className="border-t border-[#EEF0EC] dark:border-white/10 mt-1 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAccountOpen(false);
                            logout();
                          }}
                          className="w-full flex items-center gap-2.5 px-3.5 py-2 text-red-600 dark:text-red-400 hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] cursor-pointer"
                        >
                          <LogOut className="w-4 h-4" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  to="/auth"
                  className="hidden lg:inline-flex items-center gap-1.5 h-10 px-4 rounded-[8px] border border-[#171717] dark:border-[#9DFC03] bg-white hover:bg-[#171717] text-[#171717] hover:text-[#9DFC03] dark:bg-transparent dark:text-[#9DFC03] dark:hover:bg-[#9DFC03] dark:hover:text-[#171717] text-[12.5px] font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  <UserIcon className="w-4 h-4" />
                  <span>Log in</span>
                </Link>
              )}
            </div>
          </div>

          {/* Mobile Row 2: Full-width Search Bar */}
          <div className="lg:hidden px-3.5 pb-2.5">
            {renderSearchBar(true)}
          </div>
        </div>

        {/* SECTION C: Category Navigation Bar (Desktop sticky with header) */}
        <nav
          aria-label="Product categories"
          className="hidden lg:block bg-[#171717] text-white border-b border-white/10"
        >
          <div className="px-6 h-10 flex items-center gap-1 overflow-x-auto no-scrollbar">
            <Link
              to="/categories"
              className={`h-full px-3 inline-flex items-center gap-1.5 text-[12.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                isAllCategoriesActive
                  ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                  : 'border-transparent text-white font-semibold hover:text-[#9DFC03] hover:bg-white/5'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[#9DFC03]" />
              <span>All Categories</span>
            </Link>

            <span className="h-4 w-px bg-white/15 mx-1.5 shrink-0" aria-hidden="true" />

            <Link
              to="/deals"
              className={`h-full px-3 inline-flex items-center gap-1 text-[12.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                isDealsActive
                  ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                  : 'border-transparent text-white/90 font-medium hover:text-[#9DFC03] hover:bg-white/5'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-[#9DFC03]" />
              <span>Today&apos;s Deals</span>
            </Link>

            <Link
              to="/shop"
              className={`h-full px-3 inline-flex items-center text-[12.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                isAllProductsActive
                  ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                  : 'border-transparent text-white/85 font-medium hover:text-[#9DFC03] hover:bg-white/5'
              }`}
            >
              All Products
            </Link>

            {categories.map((cat) => {
              const active = activeCategorySlug === cat.slug;
              return (
                <Link
                  key={cat.id}
                  to={`/category/${cat.slug}`}
                  className={`h-full px-3 inline-flex items-center text-[12.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                      : 'border-transparent text-white/85 font-medium hover:text-[#9DFC03] hover:bg-white/5'
                  }`}
                >
                  {cat.name}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Mobile Category Navigation Bar (non-sticky so mobile sticky header stays compact) */}
      <nav
        aria-label="Mobile product categories"
        className="lg:hidden bg-[#171717] text-white border-b border-white/10"
      >
        <div className="px-3.5 h-9 flex items-center gap-1 overflow-x-auto no-scrollbar">
          <Link
            to="/categories"
            className={`h-full px-2.5 inline-flex items-center gap-1 text-[11.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
              isAllCategoriesActive
                ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                : 'border-transparent text-white font-semibold hover:text-[#9DFC03]'
            }`}
          >
            <LayoutGrid className="w-3 h-3 text-[#9DFC03]" />
            <span>All Categories</span>
          </Link>

          <Link
            to="/deals"
            className={`h-full px-2.5 inline-flex items-center gap-1 text-[11.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
              isDealsActive
                ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                : 'border-transparent text-white/90 font-medium hover:text-[#9DFC03]'
            }`}
          >
            <Flame className="w-3 h-3 text-[#9DFC03]" />
            <span>Deals</span>
          </Link>

          <Link
            to="/shop"
            className={`h-full px-2.5 inline-flex items-center text-[11.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
              isAllProductsActive
                ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                : 'border-transparent text-white/85 font-medium hover:text-[#9DFC03]'
            }`}
          >
            All
          </Link>

          {categories.map((cat) => {
            const active = activeCategorySlug === cat.slug;
            return (
              <Link
                key={cat.id}
                to={`/category/${cat.slug}`}
                className={`h-full px-2.5 inline-flex items-center text-[11.5px] whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                  active
                    ? 'border-[#9DFC03] text-[#9DFC03] font-bold'
                    : 'border-transparent text-white/85 font-medium hover:text-[#9DFC03]'
                }`}
              >
                {cat.name}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
