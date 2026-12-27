import { Link } from 'react-router-dom';
import { BONLEE_BRAND } from '../../lib/bonleeBrand';

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="hidden lg:block bg-white dark:bg-[#000000] text-slate-600 dark:text-[#B3B3B3] border-t border-slate-200 dark:border-white/10 mt-[10px]">
      <div className="max-w-[1280px] mx-auto w-full px-[7px] py-5 space-y-4 text-[12px]">
        <div className="grid grid-cols-4 gap-6">
          <div className="space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white text-[12.5px]">Shop</p>
            <div className="flex flex-col gap-1 text-[11.5px]">
              <Link to="/categories" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">All Categories</Link>
              <Link to="/deals" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Today&apos;s Deals</Link>
              <Link to="/brands" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Official Brands</Link>
              <Link to="/cart" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">View Cart</Link>
              <Link to="/track" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Track Order</Link>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white text-[12.5px]">Company</p>
            <div className="flex flex-col gap-1 text-[11.5px]">
              <Link to="/about" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">About Us</Link>
              <Link to="/sell" className="font-semibold text-[#15803D] dark:text-[#4ADE80] hover:underline">Sell on {BONLEE_BRAND.name}</Link>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white text-[12.5px]">Support</p>
            <div className="flex flex-col gap-1 text-[11.5px]">
              <Link to="/contact" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Contact Us</Link>
              <Link to="/faq" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">FAQ</Link>
              <Link to="/delivery" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Delivery</Link>
              <Link to="/complaints" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Complaints</Link>
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white text-[12.5px]">Legal &amp; Policies</p>
            <div className="flex flex-col gap-1 text-[11.5px]">
              <Link to="/terms" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Terms</Link>
              <Link to="/privacy" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Privacy</Link>
              <Link to="/payment" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Payment &amp; Protection</Link>
              <Link to="/returns" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Returns &amp; Refunds</Link>
              <Link to="/warranty" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Warranty</Link>
              <Link to="/dispute-resolution" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Disputes</Link>
              <Link to="/prohibited-items" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Prohibited Items</Link>
              <Link to="/cookies" className="hover:text-[#15803D] dark:hover:text-[#9DFC03]">Cookies</Link>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-white/10 text-[11.5px]">
          <div className="inline-flex flex-wrap items-center gap-1.5">
            <span className="text-slate-600 dark:text-[#A3A3A3]">
              © {year} Bonlee · Affordable Online Shopping in Kenya
            </span>
          </div>

          <div className="inline-flex flex-wrap items-center gap-3">
            <a
              href={`mailto:${BONLEE_BRAND.email}`}
              className="hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors"
            >
              {BONLEE_BRAND.email}
            </a>
            <a
              href={BONLEE_BRAND.telHref}
              className="hover:text-[#15803D] dark:hover:text-[#9DFC03] transition-colors"
            >
              {BONLEE_BRAND.phoneDisplay}
            </a>
            <a
              href={BONLEE_BRAND.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#15803D] dark:text-[#4ADE80] hover:underline"
            >
              WhatsApp
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
