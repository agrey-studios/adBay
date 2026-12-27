import { Link } from 'react-router-dom';
import { Grid } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { SeoHead } from '../components/common/SeoHead';
import { CategoryIcon } from '../components/common/CategoryIcon';

const TILE_GRADIENTS = [
  'from-emerald-700 to-emerald-950',
  'from-amber-600 to-orange-950',
  'from-sky-700 to-slate-900',
  'from-rose-700 to-rose-950',
  'from-indigo-700 to-indigo-950',
  'from-teal-700 to-teal-950',
  'from-orange-700 to-stone-900',
  'from-purple-700 to-purple-950',
];

export function CategoriesPage() {
  const { categories, products } = useMarketplace();

  const countByCat = (catId: string) =>
    products.filter((p) => p.categoryId === catId && p.status === 'active').length;

  const topCategories = categories.filter((c) => !c.parentId);
  const childCategoriesByParent = new Map<string, typeof categories>();
  for (const c of categories) {
    if (c.parentId) {
      const list = childCategoriesByParent.get(c.parentId) || [];
      list.push(c);
      childCategoriesByParent.set(c.parentId, list);
    }
  }

  return (
    <div className="w-full px-[2px] py-[7px] space-y-[7px]">
      <SeoHead
        title="All Categories | Bonlee"
        description="Browse all retail shopping categories and subcategories on Bonlee."
        canonicalPath="/categories"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[19px] sm:text-[23px] font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Grid className="w-5 h-5 text-violet-600 dark:text-violet-400" />
            <span>Browse All Categories</span>
          </h1>
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
            Browse {categories.length} departments and nested subcategories across Bonlee.
          </p>
        </div>
        <Link
          to="/shop"
          className="px-3.5 py-1.5 rounded-full bg-white hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-[12px] font-bold"
        >
          View All Products
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-[7px] items-stretch">
        {topCategories.map((cat, idx) => {
          const children = childCategoriesByParent.get(cat.id) || [];
          const count = countByCat(cat.id);
          const gradient = TILE_GRADIENTS[idx % TILE_GRADIENTS.length];
          return (
            <div
              key={cat.id}
              className="m-[2px] h-[calc(100%-4px)] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] overflow-hidden flex flex-col shadow-xs dark:shadow-none"
            >
              <Link
                to={`/category/${cat.slug}`}
                className={`bg-gradient-to-br ${gradient} p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:opacity-95 transition-opacity`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CategoryIcon
                    category={cat}
                    className="w-10 h-10 ring-2 ring-white/30 bg-white/15 text-white"
                    iconClassName="w-5 h-5"
                    rounded="md"
                  />
                  <div className="min-w-0">
                    <h2 className="text-[16px] font-extrabold text-white truncate">{cat.name}</h2>
                    <p className="text-[11.5px] text-white/80 mt-0.5 tabular-nums">
                      {count} active listing(s)
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-black/40 text-white text-[11px] font-bold whitespace-nowrap">
                  Browse →
                </span>
              </Link>

              <div className="p-3 space-y-2 flex-1">
                {cat.description && (
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">{cat.description}</p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {cat.subcategories.map((sub) => (
                    <Link
                      key={sub}
                      to={`/category/${cat.slug}`}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-[11.5px] text-slate-800 dark:text-white transition-colors"
                    >
                      {sub}
                    </Link>
                  ))}
                  {children.map((child) => (
                    <Link
                      key={child.id}
                      to={`/category/${child.slug}`}
                      className="px-2.5 py-1 rounded-full bg-[#1DB954]/15 border border-[#1DB954]/30 text-[11.5px] text-[#15803D] dark:text-[#1DB954] font-semibold"
                    >
                      {child.name}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
