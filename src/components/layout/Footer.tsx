import { Link } from 'react-router-dom';
import { ShieldCheck, Truck, CreditCard, Mail } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { KenyaFlagIcon } from '../common/KenyaFlagIcon';

export function Footer() {
  const { categories, cmsPages, siteContent, sellerProfile } = useMarketplace();

  return (
    <footer className="hidden lg:block bg-white dark:bg-[#000000] text-slate-600 dark:text-[#B3B3B3] border-t border-slate-200 dark:border-white/10 mt-6">
      <div className="max-w-[1280px] mx-auto w-full px-5 py-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pb-6 border-b border-slate-200 dark:border-white/10">
          <div>
            <div className="mb-3 inline-flex items-center gap-1.5">
              <span className="font-display font-extrabold text-[19px] text-slate-900 dark:text-white leading-none">
                adBay
              </span>
              <KenyaFlagIcon className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2 text-[12px] text-slate-900 dark:text-white">
              <Mail className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
              <a href={`mailto:${siteContent.contactEmail}`} className="hover:underline">
                {siteContent.contactEmail}
              </a>
            </div>
          </div>

          <div>
            <h3 className="text-[12.5px] font-bold uppercase tracking-wider text-slate-900 dark:text-white mb-3">
              Shop Categories
            </h3>
            <ul className="space-y-2 text-[12.5px]">
              {categories.slice(0, 6).map((cat) => (
                <li key={cat.id}>
                  <Link
                    to={`/category/${cat.slug}`}
                    className="hover:text-slate-900 dark:hover:text-white transition-colors"
                  >
                    {cat.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-[12.5px] font-bold uppercase tracking-wider text-slate-900 dark:text-white mb-3">
              Marketplace &amp; Policies
            </h3>
            <ul className="space-y-2 text-[12.5px]">
              <li>
                <Link to="/brands" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Official Brands
                </Link>
              </li>
              {!sellerProfile && (
                <li>
                  <Link to="/sell" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                    Become an adBay Seller
                  </Link>
                </li>
              )}
              <li>
                <Link to="/courier" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Courier Partner Portal
                </Link>
              </li>
              <li>
                <Link to="/logistics" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Logistics Dashboard
                </Link>
              </li>
              {cmsPages.slice(0, 4).map((page) => (
                <li key={page.id}>
                  <Link
                    to={`/page/${page.slug}`}
                    className="hover:text-slate-900 dark:hover:text-white transition-colors"
                  >
                    {page.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-[12.5px] font-bold uppercase tracking-wider text-slate-900 dark:text-white mb-3">
              Payments &amp; Buyer Protection
            </h3>
            <div className="space-y-2.5 text-[12px]">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                <span>M-Pesa STK Push, Paybill &amp; Mastercard / Cards</span>
              </div>
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#F59E0B] shrink-0" />
                <span>Nairobi, Mombasa, Kisumu, Nakuru &amp; Nationwide</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                <span>Buyer Protection &amp; Verified Sellers</span>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[12px]">
          <p>© {new Date().getFullYear()} adBay (www.adbay.co.ke). All rights reserved.</p>
          <div className="flex items-center gap-4">
            <Link to="/page/privacy-policy" className="hover:text-slate-900 dark:hover:text-white">Privacy Policy</Link>
            <Link to="/page/terms-and-conditions" className="hover:text-slate-900 dark:hover:text-white">Terms</Link>
            <Link to="/page/faqs" className="hover:text-slate-900 dark:hover:text-white">FAQs</Link>
            <span>KES · Retail</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
