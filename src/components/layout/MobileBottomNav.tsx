import { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, LayoutGrid, ShoppingBag, ShoppingCart, User as UserIcon } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';

export function MobileBottomNav() {
  const location = useLocation();
  const { user, userProfile, cart } = useMarketplace();

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  const isHome = location.pathname === '/';
  const isCategories =
    location.pathname === '/categories' || location.pathname.startsWith('/category/');
  const isProducts =
    location.pathname === '/shop' ||
    location.pathname === '/deals' ||
    location.pathname === '/brands' ||
    location.pathname === '/stores' ||
    location.pathname === '/search';
  const isCart = location.pathname === '/cart' || location.pathname === '/checkout';
  const isUser =
    location.pathname === '/account' ||
    location.pathname === '/auth' ||
    location.pathname === '/seller' ||
    location.pathname === '/sell' ||
    location.pathname === '/courier' ||
    location.pathname === '/logistics' ||
    location.pathname.startsWith('/logistics/') ||
    location.pathname === '/partner/register' ||
    location.pathname === '/courier-company' ||
    location.pathname.startsWith('/courier-company/') ||
    location.pathname === '/station' ||
    location.pathname.startsWith('/station/') ||
    location.pathname === '/admin';

  const userDestination = user ? '/account' : '/auth';
  const userInitial = (userProfile?.displayName || user?.displayName || user?.email || 'U')
    .slice(0, 1)
    .toUpperCase();

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-[#000000]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] dark:shadow-none"
    >
      <div className="grid grid-cols-5 h-full max-w-xl mx-auto">
        <Link
          to="/"
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            isHome
              ? 'text-emerald-700 dark:text-[#1DB954] font-bold'
              : 'text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Home className="w-5 h-5 text-emerald-600 dark:text-[#1DB954]" />
          <span className="text-[10px] leading-none tracking-tight">Home</span>
        </Link>

        <Link
          to="/categories"
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            isCategories
              ? 'text-violet-700 dark:text-violet-400 font-bold'
              : 'text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <LayoutGrid className="w-5 h-5 text-violet-600 dark:text-violet-400" />
          <span className="text-[10px] leading-none tracking-tight">Categories</span>
        </Link>

        <Link
          to="/shop"
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            isProducts
              ? 'text-sky-700 dark:text-sky-400 font-bold'
              : 'text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ShoppingBag className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          <span className="text-[10px] leading-none tracking-tight">Products</span>
        </Link>

        <Link
          to="/cart"
          className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            isCart
              ? 'text-amber-700 dark:text-amber-400 font-bold'
              : 'text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <div className="relative">
            <ShoppingCart className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#1DB954] text-black text-[9.5px] font-extrabold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </div>
          <span className="text-[10px] leading-none tracking-tight">Cart</span>
        </Link>

        <Link
          to={userDestination}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
            isUser
              ? 'text-teal-700 dark:text-teal-400 font-bold'
              : 'text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {user ? (
            <span
              className={`w-5 h-5 rounded-full text-[10px] font-extrabold flex items-center justify-center ${
                isUser
                  ? 'bg-[#1DB954] text-black ring-2 ring-[#1DB954]/30'
                  : 'bg-teal-600 dark:bg-teal-500 text-white dark:text-black'
              }`}
            >
              {userInitial}
            </span>
          ) : (
            <UserIcon className="w-5 h-5 text-teal-600 dark:text-teal-400" />
          )}
          <span className="text-[10px] leading-none tracking-tight truncate max-w-[60px]">
            {user ? 'Account' : 'Sign in'}
          </span>
        </Link>
      </div>
    </nav>
  );
}
