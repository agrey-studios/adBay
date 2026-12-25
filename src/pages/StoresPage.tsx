import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, BadgeCheck, Building2, Globe, Search } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { SeoHead } from '../components/common/SeoHead';
import { BrandLogo } from '../components/common/BrandLogo';
import { getOfficialBrandCompany } from '../data/brandDirectory';

export function StoresPage() {
  const { brands, products } = useMarketplace();
  const [queryText, setQueryText] = useState('');

  const filteredBrands = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return brands.filter((b) => {
      const meta = getOfficialBrandCompany(b);
      const company = b.companyName || meta.companyName;
      const country = b.country || meta.country;
      const focus = b.categoryFocus || meta.categoryFocus;
      const desc = b.description || meta.description;
      return (
        !q ||
        b.name.toLowerCase().includes(q) ||
        company.toLowerCase().includes(q) ||
        country.toLowerCase().includes(q) ||
        focus.toLowerCase().includes(q) ||
        desc.toLowerCase().includes(q)
      );
    });
  }, [brands, queryText]);

  return (
    <div className="w-full px-1.5 sm:px-5 py-2.5 sm:py-4 space-y-3 sm:space-y-4">
      <SeoHead
        title="Official Brands | adBay"
        description="Browse official product brand companies selling genuine electronics, fashion, appliances, and skincare on adBay."
        canonicalPath="/brands"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[19px] sm:text-[23px] font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            <span>Official Brands on adBay</span>
          </h1>
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
            Official product brand companies with verified authenticity and manufacturer warranties.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 dark:text-[#B3B3B3] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search brands or companies..."
            className="w-full h-9 pl-9 pr-4 bg-white dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-full text-[12.5px] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#B3B3B3] focus:outline-none focus:border-[#1DB954]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3 items-stretch">
        {filteredBrands.map((brand) => {
          const meta = getOfficialBrandCompany(brand);
          const company = brand.companyName || meta.companyName;
          const country = brand.country || meta.country;
          const focus = brand.categoryFocus || meta.categoryFocus;
          const desc = brand.description || meta.description;
          const isOfficial = brand.isOfficial !== false;
          const itemCount = products.filter(
            (p) =>
              p.status === 'active' &&
              (p.brand || '').toLowerCase() === brand.name.toLowerCase()
          ).length;

          return (
            <div
              key={brand.id}
              className="h-full bg-white hover:bg-slate-50 dark:bg-[#181818] dark:hover:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[10px] p-3.5 sm:p-4 flex flex-col justify-between transition-colors shadow-xs dark:shadow-none"
            >
              <div className="space-y-3 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <BrandLogo brand={brand} size="md" />
                    <div className="min-w-0">
                      <h2 className="text-[15.5px] font-bold text-slate-900 dark:text-white truncate">
                        {brand.name}
                      </h2>
                      <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3] flex items-center gap-1 truncate">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{company}</span>
                      </p>
                    </div>
                  </div>
                  {isOfficial ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 shrink-0">
                      <Award className="w-3.5 h-3.5" />
                      <span>Official</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#15803D] dark:text-[#1DB954] shrink-0">
                      <BadgeCheck className="w-3.5 h-3.5" />
                      <span>Verified Brand</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                  <Globe className="w-3.5 h-3.5 shrink-0 text-[#15803D] dark:text-[#1DB954]" />
                  <span>{country}</span>
                </div>

                <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] leading-relaxed line-clamp-3">
                  {desc}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="flex flex-col text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                  <span className="font-semibold text-slate-800 dark:text-white truncate max-w-[170px]">
                    {focus}
                  </span>
                  {itemCount > 0 && (
                    <span className="tabular-nums">{itemCount} product(s)</span>
                  )}
                </div>

                <Link
                  to={`/shop?brand=${encodeURIComponent(brand.name)}`}
                  className="px-4 py-1.5 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black text-[12px] font-bold transition-colors whitespace-nowrap"
                >
                  Shop Brand
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
