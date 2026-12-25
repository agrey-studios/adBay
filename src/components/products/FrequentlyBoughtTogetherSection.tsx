import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Package, Plus, ShoppingCart } from 'lucide-react';
import type { Product } from '../../types/marketplace';
import { formatKES } from '../../utils/format';
import { trackRecommendationEvent } from '../../lib/recommendationPrefs';

interface FrequentlyBoughtTogetherSectionProps {
  mainProduct: Product;
  companions: Product[];
  sponsoredIds?: Set<string>;
  onAddSelected: (selected: Product[]) => Promise<void>;
}

export function FrequentlyBoughtTogetherSection({
  mainProduct,
  companions,
  sponsoredIds,
  onAddSelected,
}: FrequentlyBoughtTogetherSectionProps) {
  const bundleItems = useMemo(
    () => [mainProduct, ...companions.slice(0, 2)],
    [mainProduct, companions]
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(bundleItems.map((p) => p.id))
  );
  const [submitting, setSubmitting] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const impressionSentRef = useRef<string | null>(null);

  // Reset ticked items whenever the main product or companion set changes
  const bundleKey = bundleItems.map((p) => p.id).join('|');
  useEffect(() => {
    setSelectedIds(new Set(bundleItems.map((p) => p.id)));
  }, [bundleKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track impression once per product view
  useEffect(() => {
    if (companions.length === 0) return;
    if (impressionSentRef.current === mainProduct.id) return;
    impressionSentRef.current = mainProduct.id;
    trackRecommendationEvent('fbt', 'impression', mainProduct.id);
  }, [mainProduct.id, companions.length]);

  // Hide completely when fewer than 1 valid companion product exists
  if (companions.length === 0) return null;

  const selectedProducts = bundleItems.filter((p) => selectedIds.has(p.id) && p.stock > 0);
  const totalKES = selectedProducts.reduce((sum, p) => sum + p.priceKES, 0);
  const hasMultipleSellers = new Set(selectedProducts.map((p) => p.sellerId)).size > 1;

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAddClick = async () => {
    if (selectedProducts.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onAddSelected(selectedProducts);
      trackRecommendationEvent('fbt', 'add_to_cart', mainProduct.id);
      window.dispatchEvent(new CustomEvent('adbay:cart-bounce'));
      setJustAdded(true);
      window.setTimeout(() => setJustAdded(false), 1600);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-[7px]" aria-label="Frequently Bought Together">
      <div className="rounded-[8px] bg-[#0F766E] px-3 py-2 flex items-center justify-between gap-2">
        <h2 className="text-[14px] sm:text-[15px] font-extrabold text-white">
          Frequently Bought Together
        </h2>
      </div>

      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 sm:p-4 shadow-xs dark:shadow-none">
        <div className="flex flex-col lg:flex-row lg:items-center gap-4">
          {/* Bundle cards: [Product A] + [Product B] + [Product C] */}
          <div className="flex-1 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] md:grid-cols-[1fr_auto_1fr_auto_1fr] gap-2.5 items-stretch">
            {bundleItems.map((item, idx) => {
              const checked = selectedIds.has(item.id);
              const isDifferentSeller = idx > 0 && item.sellerId !== mainProduct.sellerId;
              const isSponsored = Boolean(sponsoredIds?.has(item.id));
              const isMain = idx === 0;

              return (
                <div key={item.id} className="contents">
                  {idx > 0 && (
                    <div
                      aria-hidden="true"
                      className="hidden sm:flex items-center justify-center text-slate-400 dark:text-[#737373]"
                    >
                      <Plus className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`relative rounded-[8px] border p-2 flex sm:flex-col gap-2.5 sm:gap-2 transition-colors ${
                      checked
                        ? 'border-[#15803D]/60 bg-emerald-50/30 dark:bg-[#15803D]/10'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-[#242424]/50 opacity-75'
                    }`}
                  >
                    {/* Checkbox stops propagation so toggling never opens listing */}
                    <div
                      className="shrink-0 sm:flex sm:items-center sm:justify-between"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItem(item.id)}
                          aria-label={`Select ${item.name}`}
                          className="w-4 h-4 rounded accent-[#15803D] cursor-pointer"
                        />
                        {isMain && (
                          <span className="hidden sm:inline text-[10.5px] font-bold text-[#15803D] dark:text-[#4ADE80]">
                            This item
                          </span>
                        )}
                      </label>
                      {isSponsored && (
                        <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/15 text-[10px] font-semibold text-slate-700 dark:text-[#D4D4D4] leading-none">
                          Sponsored
                        </span>
                      )}
                    </div>

                    <Link
                      to={`/product/${item.slug}`}
                      onClick={() => trackRecommendationEvent('fbt', 'click', item.id)}
                      className="w-16 h-16 sm:w-full sm:h-auto sm:aspect-square rounded-[6px] bg-white dark:bg-[#242424] border border-slate-100 dark:border-white/10 overflow-hidden shrink-0 flex items-center justify-center"
                    >
                      {item.images[0] ? (
                        <img
                          src={item.images[0]}
                          alt={item.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-slate-400" />
                      )}
                    </Link>

                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <Link
                        to={`/product/${item.slug}`}
                        onClick={() => trackRecommendationEvent('fbt', 'click', item.id)}
                        title={item.name}
                        className="product-title-2lines text-[12.5px] font-bold leading-[1.3] text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#9DFC03]"
                      >
                        {item.name}
                      </Link>
                      <p className="text-[13px] font-extrabold text-slate-950 dark:text-white tabular-nums">
                        {formatKES(item.priceKES)}
                      </p>
                      {isSponsored && (
                        <span className="sm:hidden inline-flex w-fit px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/15 text-[10px] font-semibold text-slate-700 dark:text-[#D4D4D4] leading-none">
                          Sponsored
                        </span>
                      )}
                      {isDifferentSeller && (
                        <p className="text-[10.5px] text-slate-500 dark:text-[#B3B3B3] truncate">
                          Sold by {item.sellerName}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Summary & CTA using existing primary button style */}
          <div className="lg:w-[230px] shrink-0 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 p-3 flex flex-col gap-2">
            <div>
              <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3] font-medium">
                Total for {selectedProducts.length}{' '}
                {selectedProducts.length === 1 ? 'item' : 'items'}:
              </p>
              <p className="text-[18px] font-extrabold text-slate-950 dark:text-white tabular-nums">
                {formatKES(totalKES)}
              </p>
              {hasMultipleSellers && (
                <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3] mt-0.5">
                  Different sellers selected — separate delivery may apply.
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={selectedProducts.length === 0 || submitting}
              onClick={() => void handleAddClick()}
              className="w-full h-[36px] px-3 rounded-full bg-[#15803D] hover:bg-[#166534] disabled:bg-slate-300 dark:disabled:bg-white/15 disabled:text-slate-500 text-white text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {justAdded ? (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>Added to Cart</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="w-4 h-4 shrink-0" />
                  <span>{submitting ? 'Adding...' : 'Add Selected to Cart'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
