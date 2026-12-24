import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, ShoppingBag, ShoppingCart, User as UserIcon } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';

function FlashSalesBasketIcon({ className = 'w-10 h-10' }: { className?: string }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!imgFailed) {
    return (
      <img
        src="/icons/flash-sales-icon.png"
        alt="Flash Sales"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover rounded-full"
      />
    );
  }

  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      {/* Single curved handle */}
      <path
        d="M16 19v-3a8 8 0 0 1 16 0v3"
        stroke="#FFFFFF"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      {/* Solid white adBay shopping bag/basket with smooth bottom */}
      <path
        d="M10.5 19.5c0-1.1.9-2 2-2h23c1.1 0 2 .9 2 2l1.6 14.2c.4 3.5-2.3 6.5-5.8 6.5H14.7c-3.5 0-6.2-3-5.8-6.5l1.6-14.2z"
        fill="#FFFFFF"
      />
      {/* Yellow lightning bolt inside basket */}
      <path
        d="M26.2 21.8l-7.2 8.8h5.2l-1.9 7.1 7.6-9.1h-5.3l1.6-6.8z"
        fill="#FFD600"
      />
    </svg>
  );
}

export function MobileBottomNav() {
  const location = useLocation();
  const { user, userProfile, cart } = useMarketplace();
  const [cartBouncing, setCartBouncing] = useState(false);
  const prevCartCountRef = useRef<number | null>(null);

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart]);

  useEffect(() => {
    let timer: number | undefined;
    const triggerBounce = () => {
      setCartBouncing(false);
      window.requestAnimationFrame(() => {
        setCartBouncing(true);
        if (timer) window.clearTimeout(timer);
        timer = window.setTimeout(() => setCartBouncing(false), 560);
      });
    };

    if (prevCartCountRef.current !== null && cartCount > prevCartCountRef.current) {
      triggerBounce();
    }
    prevCartCountRef.current = cartCount;

    window.addEventListener('adbay:cart-bounce', triggerBounce);
    return () => {
      window.removeEventListener('adbay:cart-bounce', triggerBounce);
      if (timer) window.clearTimeout(timer);
    };
  }, [cartCount]);

  const isHome = location.pathname === '/';
  const isProducts =
    location.pathname === '/shop' ||
    location.pathname === '/categories' ||
    location.pathname.startsWith('/category/') ||
    location.pathname === '/brands' ||
    location.pathname === '/stores' ||
    location.pathname === '/search';
  const isFlashSales = location.pathname === '/deals' || location.pathname === '/flash-sales';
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
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[72px] pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-[#000000]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] dark:shadow-none"
    >
      <div className="grid grid-cols-5 h-full max-w-xl mx-auto px-1 items-end pb-1">
        <Link
          to="/"
          className={`flex flex-col items-center justify-center gap-1 min-h-[58px] transition-colors ${
            isHome
              ? 'text-[#15803D] dark:text-[#1DB954] font-bold'
              : 'text-slate-700 dark:text-[#D4D4D8] hover:text-slate-950 dark:hover:text-white font-semibold'
          }`}
        >
          <span
            className={`w-10 h-10 rounded-full border-[1.5px] flex items-center justify-center transition-all ${
              isHome
                ? 'border-[#00C853] bg-[#E6F4EA] text-[#15803D] dark:border-[#1DB954] dark:bg-[#1DB954]/20 dark:text-[#1DB954]'
                : 'border-slate-300 bg-white text-slate-700 dark:border-white/25 dark:bg-[#1A1A1A] dark:text-[#E5E5E5]'
            }`}
          >
            <Home className="w-[22px] h-[22px]" />
          </span>
          <span className="text-[11.5px] leading-none tracking-tight">Home</span>
        </Link>

        <Link
          to="/shop"
          className={`flex flex-col items-center justify-center gap-1 min-h-[58px] transition-colors ${
            isProducts
              ? 'text-[#15803D] dark:text-[#1DB954] font-bold'
              : 'text-slate-700 dark:text-[#D4D4D8] hover:text-slate-950 dark:hover:text-white font-semibold'
          }`}
        >
          <span
            className={`w-10 h-10 rounded-full border-[1.5px] flex items-center justify-center transition-all ${
              isProducts
                ? 'border-[#00C853] bg-[#E6F4EA] text-[#15803D] dark:border-[#1DB954] dark:bg-[#1DB954]/20 dark:text-[#1DB954]'
                : 'border-slate-300 bg-white text-slate-700 dark:border-white/25 dark:bg-[#1A1A1A] dark:text-[#E5E5E5]'
            }`}
          >
            <ShoppingBag className="w-[22px] h-[22px]" />
          </span>
          <span className="text-[11.5px] leading-none tracking-tight">Products</span>
        </Link>

        <Link
          to="/deals"
          aria-label="Flash Sales"
          className={`flex flex-col items-center justify-end gap-0.5 min-h-[58px] transition-colors ${
            isFlashSales
              ? 'text-[#15803D] dark:text-[#1DB954] font-extrabold'
              : 'text-slate-800 dark:text-white font-bold'
          }`}
        >
          <span
            className={`-mt-7 w-16 h-16 rounded-full bg-gradient-to-br from-[#76FF03] via-[#00E676] to-[#00C853] border-[3.5px] border-[#FFD600] shadow-[0_6px_18px_rgba(0,200,83,0.48)] flex items-center justify-center overflow-hidden transition-transform active:scale-95 ${
              isFlashSales ? 'ring-2 ring-[#00C853]' : ''
            }`}
          >
            <FlashSalesBasketIcon className="w-11 h-11" />
          </span>
          <span className="text-[11px] leading-none tracking-tight whitespace-nowrap">Flash Sales</span>
        </Link>

        <Link
          to="/cart"
          className={`relative flex flex-col items-center justify-center gap-1 min-h-[58px] transition-colors ${
            isCart
              ? 'text-[#15803D] dark:text-[#1DB954] font-bold'
              : 'text-slate-700 dark:text-[#D4D4D8] hover:text-slate-950 dark:hover:text-white font-semibold'
          }`}
        >
          <span
            className={`relative w-10 h-10 rounded-full border-[1.5px] flex items-center justify-center transition-all ${
              isCart
                ? 'border-[#00C853] bg-[#E6F4EA] text-[#15803D] dark:border-[#1DB954] dark:bg-[#1DB954]/20 dark:text-[#1DB954]'
                : 'border-slate-300 bg-white text-slate-700 dark:border-white/25 dark:bg-[#1A1A1A] dark:text-[#E5E5E5]'
            }`}
          >
            <ShoppingCart className="w-[22px] h-[22px]" />
            {cartCount > 0 && (
              <span
                className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E53935] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums ring-2 ring-white dark:ring-black ${
                  cartBouncing ? 'flash-cart-bounce' : ''
                }`}
              >
                {cartCount}
              </span>
            )}
          </span>
          <span className="text-[11.5px] leading-none tracking-tight">Cart</span>
        </Link>

        <Link
          to={userDestination}
          className={`flex flex-col items-center justify-center gap-1 min-h-[58px] transition-colors ${
            isUser
              ? 'text-[#15803D] dark:text-[#1DB954] font-bold'
              : 'text-slate-700 dark:text-[#D4D4D8] hover:text-slate-950 dark:hover:text-white font-semibold'
          }`}
        >
          {user ? (
            <span
              className={`w-10 h-10 rounded-full border-[1.5px] bg-[#00C853] border-[#00C853] text-white text-[14px] font-extrabold flex items-center justify-center transition-all ${
                isUser ? 'ring-2 ring-[#FFD600]' : ''
              }`}
            >
              {userInitial}
            </span>
          ) : (
            <span
              className={`w-10 h-10 rounded-full border-[1.5px] bg-white text-slate-700 border-slate-300 dark:border-white/25 dark:bg-[#1A1A1A] dark:text-[#E5E5E5] flex items-center justify-center transition-all ${
                isUser ? 'border-[#00C853] text-[#00A844] ring-2 ring-[#00C853]/30' : ''
              }`}
            >
              <UserIcon className="w-[22px] h-[22px]" />
            </span>
          )}
          <span className="text-[11.5px] leading-none tracking-tight truncate max-w-[68px]">
            Account
          </span>
        </Link>
      </div>
    </nav>
  );
}
