import { Link, useLocation } from 'react-router-dom';
import {
  Award,
  BadgeCheck,
  Bell,
  Building2,
  CheckCircle2,
  CreditCard,
  FileText,
  Flame,
  Grid,
  Headphones,
  Heart,
  HelpCircle,
  Home,
  Lock,
  LogOut,
  MapPin,
  Package,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  Truck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { KenyaFlagIcon } from '../common/KenyaFlagIcon';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { CategoryIcon } from '../common/CategoryIcon';
import { formatKES } from '../../utils/format';
import { buildSellerMenuConfig } from '../../lib/sellApplicationStatus';

export type SidebarVariant =
  | 'none'
  | 'catalog'
  | 'categories'
  | 'brands'
  | 'product'
  | 'checkout'
  | 'account'
  | 'info';

export function getSidebarVariantForPath(pathname: string): SidebarVariant {
  if (pathname === '/' || pathname === '') return 'none';
  if (
    pathname === '/shop' ||
    pathname === '/deals' ||
    pathname === '/search' ||
    pathname.startsWith('/category/')
  ) {
    return 'catalog';
  }
  if (pathname === '/categories') return 'categories';
  if (pathname === '/brands' || pathname === '/stores') return 'brands';
  if (pathname.startsWith('/product/')) return 'none';
  if (pathname === '/cart' || pathname === '/checkout') return 'checkout';
  if (pathname === '/account' || pathname === '/track') return 'account';
  return 'info';
}

interface LeftSidebarProps {
  variant?: SidebarVariant;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function LeftSidebar({ variant, mobileOpen, onCloseMobile }: LeftSidebarProps) {
  const location = useLocation();
  const {
    cart,
    categories,
    brands,
    products,
    recentlyViewedIds,
    siteContent,
    user,
    isAdmin,
    sellerStatusState,
    openBecomePartnerModal,
    logout,
  } = useMarketplace();

  const sellerMenu = buildSellerMenuConfig(sellerStatusState);
  const activeVariant = variant ?? getSidebarVariantForPath(location.pathname);
  const cartCount = cart.reduce((s, item) => s + item.quantity, 0);

  const isNavActive = (path: string, queryMatch?: string) => {
    if (queryMatch) {
      return location.pathname === path && location.search.includes(queryMatch);
    }
    if (path === '/shop' && location.search.includes('sort=')) {
      return false;
    }
    return location.pathname === path;
  };

  const discoverLinks = [
    { label: 'Home', to: '/', icon: Home, color: 'text-[#15803D] dark:text-[#4ADE80]', active: location.pathname === '/' },
    { label: 'Products', to: '/shop', icon: Search, color: 'text-slate-700 dark:text-[#D4D4D4]', active: isNavActive('/shop') },
    { label: 'All Categories', to: '/categories', icon: Grid, color: 'text-slate-700 dark:text-[#D4D4D4]', active: location.pathname === '/categories' },
    { label: "Today's Deals", to: '/deals', icon: Flame, color: 'text-[#EA580C] dark:text-[#FB923C]', active: location.pathname === '/deals' },
    { label: 'New Arrivals', to: '/shop?sort=newest', icon: Sparkles, color: 'text-[#15803D] dark:text-[#4ADE80]', active: isNavActive('/shop', 'sort=newest') },
    { label: 'Official Brands', to: '/brands', icon: Award, color: 'text-[#15803D] dark:text-[#4ADE80]', active: location.pathname === '/brands' || location.pathname === '/stores' },
    { label: 'Track Orders', to: '/track', icon: Truck, color: 'text-slate-700 dark:text-[#D4D4D4]', active: location.pathname === '/track' || (location.pathname === '/account' && location.search.includes('tab=tracking')) },
    { label: 'Help & Support', to: '/contact', icon: HelpCircle, color: 'text-slate-700 dark:text-[#D4D4D4]', active: location.pathname === '/contact' || location.pathname === '/page/contact-us' },
  ];

  const policyLinks = [
    { label: 'About Bonlee', to: '/about', icon: FileText, color: 'text-slate-600 dark:text-slate-300' },
    { label: 'Contact Us', to: '/contact', icon: Headphones, color: 'text-slate-600 dark:text-slate-300' },
    { label: 'FAQs', to: '/faq', icon: HelpCircle, color: 'text-slate-600 dark:text-slate-300' },
    { label: 'Return Policy', to: '/returns', icon: ShieldCheck, color: 'text-[#15803D] dark:text-[#4ADE80]' },
    { label: 'Terms & Conditions', to: '/terms', icon: FileText, color: 'text-slate-600 dark:text-slate-300' },
    { label: 'Privacy Policy', to: '/privacy', icon: Lock, color: 'text-slate-600 dark:text-slate-300' },
  ];

  const topCategories = categories.filter((c) => !c.parentId);
  const countByCat = (catId: string) =>
    products.filter((p) => p.categoryId === catId && p.status === 'active').length;

  const activeCategorySlug = location.pathname.startsWith('/category/')
    ? location.pathname.replace('/category/', '').split('/')[0]
    : '';
  const searchParams = new URLSearchParams(location.search);
  const activeBrand = searchParams.get('brand') || '';
  const activeAccountTab = searchParams.get('tab') || (location.pathname === '/track' ? 'tracking' : 'overview');

  const recentProducts = recentlyViewedIds
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .slice(0, 4);

  const linkCls = (active: boolean) =>
    `flex items-center justify-between gap-2 px-2.5 py-2 rounded-[6px] text-[12.5px] font-semibold transition-colors whitespace-nowrap ${
      active
        ? 'bg-[#171717] text-[#9DFC03] dark:bg-[#242424] dark:text-[#9DFC03]'
        : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B3B3B3] dark:hover:text-white dark:hover:bg-[#1E1E1E]'
    }`;

  const sectionLabelCls =
    'px-2.5 mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#B3B3B3]/70';

  const renderBagTile = () => (
    <div className="bg-[#F3F5F2] dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 space-y-2">
      <div className="flex items-center justify-between text-[12px]">
        <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
          <ShoppingBag className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03]" />
          <span>Shopping Bag</span>
        </span>
        <span className="font-mono font-bold text-[#15803D] dark:text-[#9DFC03] tabular-nums">
          {cartCount}
        </span>
      </div>
      <Link
        to="/cart"
        onClick={onCloseMobile}
        className="block w-full py-1.5 text-center bg-[#171717] hover:bg-[#262626] dark:bg-[#242424] dark:hover:bg-[#2E2E2E] text-[#9DFC03] font-bold text-[12px] rounded-full transition-colors"
      >
        Open Cart
      </Link>
    </div>
  );

  const renderCatalogSidebar = () => (
    <div className="space-y-4">
      <div>
        <p className={sectionLabelCls}>Quick Browse</p>
        <nav className="space-y-0.5" aria-label="Catalog navigation">
          {[
            { label: 'All Products', to: '/shop', icon: Search, color: 'text-sky-600 dark:text-sky-400', active: location.pathname === '/shop' && !location.search },
            { label: "Today's Deals", to: '/deals', icon: Flame, color: 'text-amber-600 dark:text-amber-400', active: location.pathname === '/deals' },
            { label: 'New Arrivals', to: '/shop?sort=newest', icon: Sparkles, color: 'text-rose-600 dark:text-rose-400', active: isNavActive('/shop', 'sort=newest') },
            { label: 'Best Sellers', to: '/shop?sort=best_selling', icon: Tag, color: 'text-emerald-600 dark:text-[#1DB954]', active: isNavActive('/shop', 'sort=best_selling') },
            { label: 'All Categories', to: '/categories', icon: Grid, color: 'text-violet-600 dark:text-violet-400', active: false },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.to} to={item.to} className={linkCls(item.active)}>
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${item.active ? 'text-[#9DFC03]' : item.color}`} />
                  <span className="truncate">{item.label}</span>
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 dark:border-white/10 pt-3">
        <p className={sectionLabelCls}>Departments</p>
        <nav className="space-y-0.5" aria-label="Departments">
          {topCategories.slice(0, 12).map((cat) => {
            const active = activeCategorySlug === cat.slug;
            const count = countByCat(cat.id);
            return (
              <Link key={cat.id} to={`/category/${cat.slug}`} className={linkCls(active)}>
                <span className="inline-flex items-center gap-2 min-w-0">
                  <CategoryIcon
                    category={cat}
                    className={`w-5 h-5 ring-1 ${
                      active
                        ? 'ring-[#9DFC03]/50 bg-white/15 text-[#9DFC03]'
                        : 'ring-slate-200 dark:ring-white/15 bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-[#B3B3B3]'
                    }`}
                    iconClassName="w-3 h-3"
                    rounded="full"
                  />
                  <span className="truncate">{cat.name}</span>
                </span>
                <span className={`text-[11px] tabular-nums shrink-0 ${active ? 'text-[#9DFC03]/90' : 'text-slate-400 dark:text-[#B3B3B3]/70'}`}>
                  {count}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {brands.length > 0 && (
        <div className="border-t border-slate-200 dark:border-white/10 pt-3">
          <div className="flex items-center justify-between px-2.5 mb-1.5">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#B3B3B3]/70">
              Official Brands
            </p>
            <Link to="/brands" className="text-[10.5px] font-semibold text-[#15803D] dark:text-[#9DFC03] hover:underline">
              All
            </Link>
          </div>
          <nav className="space-y-0.5" aria-label="Official brands">
            {brands.slice(0, 6).map((b) => {
              const active = activeBrand.toLowerCase() === b.name.toLowerCase();
              return (
                <Link
                  key={b.id}
                  to={`/shop?brand=${encodeURIComponent(b.name)}`}
                  className={linkCls(active)}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <BadgeCheck className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#9DFC03]' : 'text-[#15803D] dark:text-[#1DB954]'}`} />
                    <span className="truncate">{b.name}</span>
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );

  const renderCategoriesSidebar = () => (
    <div className="space-y-4">
      <div>
        <p className={sectionLabelCls}>Departments ({topCategories.length})</p>
        <nav className="space-y-0.5" aria-label="Category index">
          {topCategories.map((cat) => (
            <Link key={cat.id} to={`/category/${cat.slug}`} className={linkCls(false)}>
              <span className="inline-flex items-center gap-2 min-w-0">
                <CategoryIcon
                  category={cat}
                  className="w-5 h-5 ring-1 ring-slate-200 dark:ring-white/15 bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-[#B3B3B3]"
                  iconClassName="w-3 h-3"
                  rounded="full"
                />
                <span className="truncate">{cat.name}</span>
              </span>
              <span className="text-[11px] tabular-nums text-slate-400 dark:text-[#B3B3B3]/70 shrink-0">
                {countByCat(cat.id)}
              </span>
            </Link>
          ))}
        </nav>
      </div>

      <div className="border-t border-slate-200 dark:border-white/10 pt-3">
        <p className={sectionLabelCls}>Collections</p>
        <nav className="space-y-0.5">
          <Link to="/deals" className={linkCls(false)}>
            <span className="inline-flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Today's Deals</span>
            </span>
          </Link>
          <Link to="/brands" className={linkCls(false)}>
            <span className="inline-flex items-center gap-2">
              <Award className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" />
              <span>Official Brands</span>
            </span>
          </Link>
          <Link to="/shop?sort=newest" className={linkCls(false)}>
            <span className="inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>New Arrivals</span>
            </span>
          </Link>
        </nav>
      </div>
    </div>
  );

  const renderBrandsSidebar = () => (
    <div className="space-y-4">
      <div>
        <p className={sectionLabelCls}>Verified Brands</p>
        <nav className="space-y-0.5" aria-label="Official brands directory">
          {brands.slice(0, 14).map((b) => (
            <Link
              key={b.id}
              to={`/shop?brand=${encodeURIComponent(b.name)}`}
              className={linkCls(false)}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <BadgeCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                <span className="truncate">{b.name}</span>
              </span>
            </Link>
          ))}
        </nav>
      </div>

      <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2 px-1">
        <p className="px-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#B3B3B3]/70">
          Brand Guarantee
        </p>
        <div className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-[#B3B3B3] px-1.5">
          <p className="flex items-start gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0 mt-0.5" />
            <span>100% genuine sourced items</span>
          </p>
          <p className="flex items-start gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <span>Manufacturer warranty support</span>
          </p>
          <p className="flex items-start gap-2">
            <Truck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>Nationwide Kenya delivery</span>
          </p>
        </div>
      </div>

      <div className="bg-[#F3F5F2] dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 space-y-2">
        <p className="text-[12px] font-bold text-slate-900 dark:text-white">Sell Your Brand</p>
        <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] leading-snug">
          Open an official storefront and reach verified shoppers across Kenya.
        </p>
        <Link
          to="/sell"
          className="block w-full py-1.5 text-center bg-[#171717] hover:bg-[#262626] text-[#9DFC03] font-bold text-[12px] rounded-full transition-colors"
        >
          Sell on Bonlee
        </Link>
      </div>
    </div>
  );

  const renderProductSidebar = () => (
    <div className="space-y-4">
      <div>
        <p className={sectionLabelCls}>Shopping Links</p>
        <nav className="space-y-0.5" aria-label="Product navigation">
          <Link to="/shop" className={linkCls(false)}>
            <span className="inline-flex items-center gap-2">
              <Search className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>All Products</span>
            </span>
          </Link>
          <Link to="/categories" className={linkCls(false)}>
            <span className="inline-flex items-center gap-2">
              <Grid className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" />
              <span>Browse Categories</span>
            </span>
          </Link>
          <Link to="/deals" className={linkCls(false)}>
            <span className="inline-flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Today's Deals</span>
            </span>
          </Link>
        </nav>
      </div>

      <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2 px-1">
        <p className="px-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#B3B3B3]/70">
          Buyer Protection
        </p>
        <div className="space-y-2 text-[11.5px] text-slate-600 dark:text-[#B3B3B3] px-1.5">
          <p className="flex items-start gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0 mt-0.5" />
            <span>Payment held safely until confirmed</span>
          </p>
          <p className="flex items-start gap-2">
            <Truck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <span>Home Delivery or Pick-Up Station</span>
          </p>
          <p className="flex items-start gap-2">
            <CreditCard className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>M-Pesa STK, Paybill &amp; Cards</span>
          </p>
        </div>
      </div>

      {recentProducts.length > 0 && (
        <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2">
          <p className={sectionLabelCls}>Recently Viewed</p>
          <div className="space-y-1.5">
            {recentProducts.map((p) => (
              <Link
                key={p.id}
                to={`/product/${p.slug}`}
                className="flex items-center gap-2 p-1.5 rounded-[6px] hover:bg-slate-100 dark:hover:bg-[#1E1E1E] transition-colors"
              >
                <img
                  src={p.images[0]}
                  alt={p.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-[4px] bg-white dark:bg-[#181818] border border-slate-200/80 dark:border-white/10 object-contain p-0.5 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] text-slate-800 dark:text-white truncate">{p.name}</p>
                  <p className="text-[11px] font-bold text-[#15803D] dark:text-[#9DFC03] tabular-nums">
                    {formatKES(p.priceKES)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-slate-200 dark:border-white/10 pt-3">
        {renderBagTile()}
      </div>
    </div>
  );

  const renderCheckoutSidebar = () => (
    <div className="space-y-4">
      <div>
        <p className={sectionLabelCls}>Order Steps</p>
        <nav className="space-y-0.5" aria-label="Order progress">
          <Link to="/cart" className={linkCls(location.pathname === '/cart')}>
            <span className="inline-flex items-center gap-2">
              <ShoppingCart className={`w-4 h-4 ${location.pathname === '/cart' ? 'text-[#9DFC03]' : 'text-emerald-600 dark:text-[#1DB954]'}`} />
              <span>1. Shopping Cart ({cartCount})</span>
            </span>
          </Link>
          <Link to="/checkout" className={linkCls(location.pathname === '/checkout')}>
            <span className="inline-flex items-center gap-2">
              <Lock className={`w-4 h-4 ${location.pathname === '/checkout' ? 'text-[#9DFC03]' : 'text-sky-600 dark:text-sky-400'}`} />
              <span>2. Secure Checkout</span>
            </span>
          </Link>
          <Link to="/account?tab=orders" className={linkCls(false)}>
            <span className="inline-flex items-center gap-2">
              <Package className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span>3. Track My Orders</span>
            </span>
          </Link>
        </nav>
      </div>

      <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2 px-1">
        <p className="px-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#B3B3B3]/70">
          Accepted Payments
        </p>
        <div className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-[#B3B3B3] px-1.5">
          <p className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
            <span>M-Pesa STK Push</span>
          </p>
          <p className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
            <span>M-Pesa Paybill</span>
          </p>
          <p className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
            <span>Mastercard / Visa</span>
          </p>
        </div>
      </div>

      <div className="bg-[#F3F5F2] dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 space-y-1.5">
        <p className="text-[12px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Headphones className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>Need Order Help?</span>
        </p>
        <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3]">{siteContent.contactPhone}</p>
        <Link to="/page/contact-us" className="inline-block text-[11.5px] font-semibold text-[#15803D] dark:text-[#9DFC03] hover:underline">
          Contact Support →
        </Link>
      </div>
    </div>
  );

  const renderAccountSidebar = () => (
    <div className="space-y-4">
      <div>
        <p className={sectionLabelCls}>My Account</p>
        <nav className="space-y-0.5" aria-label="Account sections">
          {[
            { label: 'Overview', tab: 'overview', icon: UserIcon, color: 'text-emerald-600 dark:text-[#1DB954]' },
            { label: 'My Orders', tab: 'orders', icon: Package, color: 'text-sky-600 dark:text-sky-400' },
            { label: 'Track Delivery', tab: 'tracking', icon: Truck, color: 'text-indigo-600 dark:text-indigo-400' },
            { label: 'Wishlist', tab: 'wishlist', icon: Heart, color: 'text-rose-600 dark:text-rose-400' },
            { label: 'Addresses', tab: 'addresses', icon: MapPin, color: 'text-amber-600 dark:text-amber-400' },
            { label: 'Notifications', tab: 'notifications', icon: Bell, color: 'text-violet-600 dark:text-violet-400' },
            { label: 'Support', tab: 'support', icon: Headphones, color: 'text-teal-600 dark:text-teal-400' },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeAccountTab === item.tab;
            return (
              <Link
                key={item.tab}
                to={`/account?tab=${item.tab}`}
                className={linkCls(active)}
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#9DFC03]' : item.color}`} />
                  <span>{item.label}</span>
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-2">
        <p className={sectionLabelCls}>Quick Actions</p>
        <Link to="/shop" className={linkCls(false)}>
          <span className="inline-flex items-center gap-2">
            <Search className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Continue Shopping</span>
          </span>
        </Link>
        {!user && (
          <Link to="/auth" className={linkCls(false)}>
            <span className="inline-flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-[#1DB954]" />
              <span>Sign In / Register</span>
            </span>
          </Link>
        )}
        <PWAInstallButton
          variant="menu-item"
          label="Install App"
          className="rounded-[6px] md:px-2.5 md:py-2 font-semibold"
        />
        {renderBagTile()}
      </div>
    </div>
  );

  const renderInfoSidebar = () => (
    <div className="space-y-4">
      <div>
        <p className={sectionLabelCls}>Information &amp; Help</p>
        <nav className="space-y-0.5" aria-label="Information pages">
          {policyLinks.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link key={item.to} to={item.to} className={linkCls(active)}>
                <span className="inline-flex items-center gap-2">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#9DFC03]' : item.color}`} />
                  <span>{item.label}</span>
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {!isAdmin && (
        <div className="border-t border-slate-200 dark:border-white/10 pt-3">
          <p className={sectionLabelCls}>{sellerMenu.sectionTitle || 'Sell With Bonlee'}</p>
          <nav className="space-y-0.5">
            {sellerMenu.items.map((item) => {
              const active =
                location.pathname + location.search === item.to ||
                (item.to === '/sell' && location.pathname === '/sell') ||
                (item.to === '/seller' && location.pathname === '/seller' && !location.search);
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  onClick={onCloseMobile}
                  className={`w-full text-left ${linkCls(active || Boolean(item.highlight && !user))}`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Store className={`w-4 h-4 shrink-0 ${active ? 'text-[#9DFC03]' : 'text-emerald-600 dark:text-[#1DB954]'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      <div className="bg-[#F3F5F2] dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 text-[11.5px] text-slate-600 dark:text-[#B3B3B3] space-y-1">
        <p className="font-bold text-slate-900 dark:text-white">Customer Support</p>
        <p className="truncate">{siteContent.contactEmail}</p>
        {siteContent.contactPhone && <p>{siteContent.contactPhone}</p>}
      </div>
    </div>
  );

  const renderDesktopBody = () => {
    switch (activeVariant) {
      case 'catalog':
        return renderCatalogSidebar();
      case 'categories':
        return renderCategoriesSidebar();
      case 'brands':
        return renderBrandsSidebar();
      case 'product':
        return renderProductSidebar();
      case 'checkout':
        return renderCheckoutSidebar();
      case 'account':
        return renderAccountSidebar();
      case 'info':
      default:
        return renderInfoSidebar();
    }
  };

  const renderMobileDrawerBody = () => (
    <div className="flex flex-col h-full bg-white dark:bg-[#000000] text-slate-600 dark:text-[#B3B3B3]">
      <div className="border-b border-slate-200 dark:border-white/10 shrink-0 px-3.5 h-12 flex items-center justify-between">
        <Link to="/" onClick={onCloseMobile} className="inline-flex items-center gap-1.5 group">
          <span className="font-display text-[20px] font-black text-slate-900 dark:text-white tracking-tight leading-none">
            Bonlee
          </span>
          <span className="inline-flex items-center gap-1 ml-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-[10.5px] font-bold text-slate-700 dark:text-[#D4D4D4]">
            <KenyaFlagIcon className="w-[14px] h-[14px] shrink-0" />
            <span>KES</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="w-8 h-8 rounded-full text-slate-600 hover:bg-slate-100 dark:text-[#B3B3B3] dark:hover:bg-[#242424] flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto dark-scrollbar px-2.5 py-3 space-y-3">
        <div>
          <p className={sectionLabelCls}>Profile</p>
          <nav className="flex flex-col gap-1" aria-label="Profile navigation">
            {user ? (
              <>
                <Link
                  to="/account"
                  onClick={onCloseMobile}
                  className={linkCls(location.pathname === '/account' && !location.search)}
                >
                  <span className="inline-flex items-center gap-2">
                    <UserIcon className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
                    <span>My Account</span>
                  </span>
                </Link>
                <Link
                  to="/account?tab=orders"
                  onClick={onCloseMobile}
                  className={linkCls(location.search.includes('tab=orders'))}
                >
                  <span className="inline-flex items-center gap-2">
                    <Package className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
                    <span>My Orders</span>
                  </span>
                </Link>
                <Link
                  to="/account?tab=tracking"
                  onClick={onCloseMobile}
                  className={linkCls(location.search.includes('tab=tracking'))}
                >
                  <span className="inline-flex items-center gap-2">
                    <Truck className="w-4 h-4 text-slate-600 dark:text-[#B3B3B3] shrink-0" />
                    <span>Order Tracking</span>
                  </span>
                </Link>
                <Link
                  to="/account?tab=wishlist"
                  onClick={onCloseMobile}
                  className={linkCls(location.search.includes('tab=wishlist'))}
                >
                  <span className="inline-flex items-center gap-2">
                    <Heart className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <span>Wishlist</span>
                  </span>
                </Link>
                <Link
                  to="/account?tab=addresses"
                  onClick={onCloseMobile}
                  className={linkCls(location.search.includes('tab=addresses'))}
                >
                  <span className="inline-flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-slate-600 dark:text-[#B3B3B3] shrink-0" />
                    <span>Addresses</span>
                  </span>
                </Link>
                <Link
                  to="/account?tab=settings"
                  onClick={onCloseMobile}
                  className={linkCls(location.search.includes('tab=settings'))}
                >
                  <span className="inline-flex items-center gap-2">
                    <Settings className="w-4 h-4 text-slate-600 dark:text-[#B3B3B3] shrink-0" />
                    <span>Settings</span>
                  </span>
                </Link>
              </>
            ) : (
              <Link to="/auth" onClick={onCloseMobile} className={linkCls(location.pathname === '/auth')}>
                <span className="inline-flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-600 dark:text-[#4ADE80] shrink-0" />
                  <span>Sign In / Register</span>
                </span>
              </Link>
            )}
            {!isAdmin && !sellerMenu.showSellerSection && sellerMenu.items.map((item) => {
              const active = Boolean(
                location.pathname === item.to || (item.highlight && location.pathname === '/sell')
              );
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  onClick={onCloseMobile}
                  className={`w-full text-left ${linkCls(active)}`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Store className={`w-4 h-4 shrink-0 ${active ? 'text-[#9DFC03]' : 'text-emerald-600 dark:text-[#4ADE80]'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
            <PWAInstallButton
              variant="menu-item"
              label="Install App"
              onAction={onCloseMobile}
              className="rounded-[6px] px-2.5! font-semibold"
            />
          </nav>
        </div>

        {!isAdmin && sellerMenu.showSellerSection && (
          <div className="border-t border-slate-200 dark:border-white/10 pt-3">
            <p className={sectionLabelCls}>Seller</p>
            <nav className="flex flex-col gap-1" aria-label="Seller navigation">
              {sellerMenu.items.map((item) => {
                const active =
                  location.pathname + location.search === item.to ||
                  (item.id === 'dashboard' && location.pathname === '/seller' && !location.search);
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    onClick={onCloseMobile}
                    className={`w-full text-left ${linkCls(active)}`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Store className={`w-4 h-4 shrink-0 ${active ? 'text-[#9DFC03]' : 'text-emerald-600 dark:text-[#4ADE80]'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && (
                      <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}

        <div className="border-t border-slate-200 dark:border-white/10 pt-3">
          <p className={sectionLabelCls}>Support &amp; Legal</p>
          <nav className="flex flex-col gap-1" aria-label="Support and legal">
            <Link
              to="/contact"
              onClick={onCloseMobile}
              className={linkCls(location.pathname === '/contact' || location.pathname === '/page/contact-us')}
            >
              <span className="inline-flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
                <span>Help &amp; Support</span>
              </span>
            </Link>
            <Link
              to="/terms"
              onClick={onCloseMobile}
              className={linkCls(location.pathname === '/terms' || location.pathname === '/page/terms-and-conditions')}
            >
              <span className="inline-flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-600 dark:text-[#B3B3B3] shrink-0" />
                <span>Terms &amp; Conditions</span>
              </span>
            </Link>
            <Link
              to="/privacy"
              onClick={onCloseMobile}
              className={linkCls(location.pathname === '/privacy' || location.pathname === '/page/privacy-policy')}
            >
              <span className="inline-flex items-center gap-2">
                <Lock className="w-4 h-4 text-slate-600 dark:text-[#B3B3B3] shrink-0" />
                <span>Privacy Policy</span>
              </span>
            </Link>
            {user && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  logout();
                }}
                className="w-full text-left flex items-center gap-2 px-2.5 py-2 rounded-[6px] text-[12.5px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Log Out</span>
              </button>
            )}
          </nav>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Context-Specific Desktop Left Sidebar (Hidden on Homepage) */}
      {activeVariant !== 'none' && (
        <aside
          aria-label={`${activeVariant} sidebar`}
          className="hidden lg:block w-[236px] shrink-0 self-start sticky top-[126px] max-h-[calc(100vh-126px)] overflow-y-auto dark-scrollbar border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D0D0D] px-2.5 py-3.5"
        >
          {renderDesktopBody()}
        </aside>
      )}

      {/* Mobile Pop-up Menu Modal */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-[340px] max-h-[82vh] rounded-[14px] overflow-hidden bg-white dark:bg-[#000000] border border-slate-200 dark:border-white/15 shadow-2xl z-10 flex flex-col">
            {renderMobileDrawerBody()}
          </div>
        </div>
      )}
    </>
  );
}
