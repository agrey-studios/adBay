import { Link, useLocation } from 'react-router-dom';
import {
  Flame,
  Grid,
  HelpCircle,
  Home,
  Search,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { KenyaFlagIcon } from '../common/KenyaFlagIcon';

interface LeftSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function LeftSidebar({ mobileOpen, onCloseMobile }: LeftSidebarProps) {
  const location = useLocation();
  const {
    cart,
    siteContent,
  } = useMarketplace();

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
    { label: 'Home', to: '/', icon: Home, color: 'text-emerald-600 dark:text-[#1DB954]', active: location.pathname === '/' },
    { label: 'Products', to: '/shop', icon: Search, color: 'text-sky-600 dark:text-sky-400', active: isNavActive('/shop') },
    { label: 'All Categories', to: '/categories', icon: Grid, color: 'text-violet-600 dark:text-violet-400', active: location.pathname === '/categories' },
    { label: "Today's Deals", to: '/deals', icon: Flame, color: 'text-amber-600 dark:text-amber-400', active: location.pathname === '/deals' },
    { label: 'New Arrivals', to: '/shop?sort=newest', icon: Sparkles, color: 'text-rose-600 dark:text-rose-400', active: isNavActive('/shop', 'sort=newest') },
    { label: 'Track Orders', to: '/track', icon: Truck, color: 'text-indigo-600 dark:text-indigo-400', active: location.pathname === '/track' || (location.pathname === '/account' && location.search.includes('tab=tracking')) },
    { label: 'Help & Support', to: '/page/contact-us', icon: HelpCircle, color: 'text-teal-600 dark:text-teal-400', active: location.pathname === '/page/contact-us' },
  ];

  const mobilePolicyLinks = [
    { label: 'About adBay', to: '/page/about-us' },
    { label: 'FAQs', to: '/page/faqs' },
    { label: 'Return Policy', to: '/page/return-policy' },
    { label: 'Terms & Conditions', to: '/page/terms-and-conditions' },
    { label: 'Privacy Policy', to: '/page/privacy-policy' },
  ];

  const hasDesktopAnnouncement = Boolean(
    siteContent.announcementEnabled && siteContent.announcementText
  );

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-white dark:bg-[#000000] text-slate-600 dark:text-[#B3B3B3]">
      {/* Announcement Strip Spacer (Desktop alignment with Header) */}
      {!isMobileDrawer && hasDesktopAnnouncement && (
        <div
          className="hidden lg:block h-7 bg-slate-100 dark:bg-[#181818] border-b border-slate-200/80 dark:border-white/5 shrink-0"
          aria-hidden="true"
        />
      )}

      {/* Brand header — aligned vertically with main header & bottom divider aligned with bottom menu line */}
      <div className="border-b border-slate-200 dark:border-white/10 shrink-0">
        <div className="px-4 h-14 lg:h-16 flex items-center justify-between">
          <Link to="/" onClick={onCloseMobile} className="inline-flex items-center gap-1.5 group">
            <span className="font-display text-[21px] font-black text-slate-900 dark:text-white tracking-tight leading-none">
              adBay
            </span>
            <KenyaFlagIcon className="w-4 h-4" />
          </Link>
          {isMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="min-w-[40px] min-h-[40px] p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B3B3B3] dark:hover:text-white dark:hover:bg-[#242424] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        {!isMobileDrawer && (
          <div className="hidden lg:block h-9" aria-hidden="true" />
        )}
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto dark-scrollbar px-2.5 py-3 space-y-4">
        <div>
          <p className="px-2.5 mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#B3B3B3]/70">
            Marketplace
          </p>
          <nav className="space-y-0.5" aria-label="Primary marketplace navigation">
            {discoverLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={onCloseMobile}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[6px] text-[13px] font-semibold transition-colors whitespace-nowrap ${
                    item.active
                      ? 'bg-slate-100 text-slate-900 dark:bg-[#242424] dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 dark:text-[#B3B3B3] dark:hover:text-white dark:hover:bg-[#181818]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${item.color}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Important Info & Policy Links (Moved from hidden mobile footer into mobile menu) */}
        {isMobileDrawer && (
          <div className="border-t border-slate-200 dark:border-white/10 pt-3 space-y-1.5">
            <p className="px-2.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-[#B3B3B3]/70">
              Information &amp; Policies
            </p>
            <div className="grid grid-cols-2 gap-1 px-1">
              {mobilePolicyLinks.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={onCloseMobile}
                  className="px-2 py-1.5 rounded-[6px] text-[12px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B3B3B3] dark:hover:text-white dark:hover:bg-[#181818]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            <div className="px-2.5 pt-1 text-[11.5px] text-slate-500 dark:text-[#B3B3B3] space-y-0.5">
              <p className="truncate font-medium text-slate-700 dark:text-white">{siteContent.contactEmail}</p>
              <p>{siteContent.contactPhone} · KES Retail</p>
            </div>
          </div>
        )}

        {/* Shopping Bag Summary Tile */}
        <div className="bg-slate-50 dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 space-y-2">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-bold text-slate-900 dark:text-white">Shopping Bag</span>
            <span className="font-mono font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
              {cartCount} item(s)
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] leading-snug">
            Multi-seller checkout with M-Pesa STK Push, Paybill &amp; nationwide delivery.
          </p>
          <Link
            to="/cart"
            onClick={onCloseMobile}
            className="block w-full py-1.5 text-center bg-slate-900 hover:bg-slate-800 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-white font-bold text-[12px] rounded-full transition-colors"
          >
            Open Cart
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Fixed Desktop Sidebar */}
      <aside className="hidden lg:block w-[240px] shrink-0 h-screen sticky top-0 border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#000000]">
        {renderSidebarBody(false)}
      </aside>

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
            {renderSidebarBody(true)}
          </div>
        </div>
      )}
    </>
  );
}
