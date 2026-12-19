import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Flame, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { formatKES, getStockStatusLabel } from '../../utils/format';

interface RightShoppingPanelProps {
  open: boolean;
  onClose: () => void;
}

export function RightShoppingPanel({ open, onClose }: RightShoppingPanelProps) {
  const {
    cart,
    products,
    promotions,
    recentlyViewedIds,
    updateCartQty,
    removeFromCart,
    addToCart,
  } = useMarketplace();

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const enrichedCart = useMemo(
    () =>
      cart
        .map((c) => ({ item: c, product: productMap.get(c.productId) }))
        .filter((x) => Boolean(x.product)),
    [cart, productMap]
  );

  const subtotalKES = enrichedCart.reduce(
    (sum, x) => sum + (x.product?.priceKES || 0) * x.item.quantity,
    0
  );

  const recentProducts = useMemo(() => {
    const items = recentlyViewedIds.map((id) => productMap.get(id)).filter(Boolean);
    return items.slice(0, 4);
  }, [recentlyViewedIds, productMap]);

  const recommendedProducts = useMemo(() => {
    const inCart = new Set(cart.map((c) => c.productId));
    return products.filter((p) => !inCart.has(p.id)).slice(0, 4);
  }, [products, cart]);

  const featuredPromo = promotions[0];

  if (!open) return null;

  return (
    <>
      {/* Backdrop on mobile/tablet */}
      <div
        className="fixed inset-0 bg-black/60 z-40 xl:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="Shopping Activity Panel"
        className="fixed right-0 top-0 bottom-0 w-[310px] max-w-[90vw] xl:static xl:w-[300px] xl:h-screen xl:sticky xl:top-0 bg-white dark:bg-[#181818] border-l border-slate-200 dark:border-white/10 z-50 xl:z-20 flex flex-col shrink-0 shadow-2xl xl:shadow-none"
      >
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span className="text-[14px] font-bold text-slate-900 dark:text-white">Shopping Panel</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shopping panel"
            className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#B3B3B3] dark:hover:text-white dark:hover:bg-[#242424] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto dark-scrollbar p-3 space-y-4">
          {/* Mini Shopping Cart */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[13px] font-bold text-slate-900 dark:text-white uppercase tracking-wide">
                Mini Cart ({enrichedCart.reduce((s, x) => s + x.item.quantity, 0)})
              </h3>
              <Link to="/cart" className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline">
                Full Cart
              </Link>
            </div>

            {enrichedCart.length === 0 ? (
              <div className="bg-slate-100 dark:bg-[#242424] rounded-[8px] p-4 text-center space-y-2">
                <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">Your shopping cart is empty.</p>
                <Link
                  to="/shop"
                  className="inline-block px-4 py-1.5 bg-[#1DB954] text-black text-[12px] font-bold rounded-full hover:bg-[#1ed760]"
                >
                  Browse Products
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {enrichedCart.map(({ item, product }) => {
                  if (!product) return null;
                  return (
                    <div
                      key={item.id}
                      className="bg-slate-50 dark:bg-[#242424] border border-slate-200/80 dark:border-transparent rounded-[8px] p-2.5 flex gap-2.5 items-start"
                    >
                      <Link
                        to={`/product/${product.slug}`}
                        className="w-12 h-12 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200/70 dark:border-transparent overflow-hidden shrink-0"
                      >
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain p-1"
                        />
                      </Link>
                      <div className="flex-1 min-w-0">
                        <Link
                          to={`/product/${product.slug}`}
                          className="text-[12px] font-normal text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#1DB954] line-clamp-1"
                        >
                          {product.name}
                        </Link>
                        {item.selectedVariation && (
                          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3] truncate">{item.selectedVariation}</p>
                        )}
                        {getStockStatusLabel(product.stock).isLowStock && (
                          <p className="text-[10.5px] font-semibold text-amber-600 dark:text-[#F59E0B]">
                            Few items left
                          </p>
                        )}
                        <p className="text-[12px] font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums mt-0.5">
                          {formatKES(product.priceKES * item.quantity)}
                        </p>
                        <div className="flex items-center justify-between mt-1.5">
                          <div className="inline-flex items-center bg-white dark:bg-[#181818] rounded-full border border-slate-200 dark:border-white/10">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, item.quantity - 1)}
                              aria-label="Decrease quantity"
                              className="p-1 text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2 text-[11.5px] font-bold text-slate-900 dark:text-white tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, item.quantity + 1)}
                              aria-label="Increase quantity"
                              className="p-1 text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.id)}
                            aria-label="Remove item"
                            className="p-1 text-slate-500 hover:text-red-600 dark:text-[#B3B3B3] dark:hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div className="bg-slate-100 dark:bg-[#242424] rounded-[8px] p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-slate-600 dark:text-[#B3B3B3]">Subtotal</span>
                    <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">{formatKES(subtotalKES)}</span>
                  </div>
                  <Link
                    to="/checkout"
                    className="w-full py-2.5 bg-[#1DB954] hover:bg-[#1ed760] text-black text-[12.5px] font-extrabold rounded-full inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Checkout Now</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </section>

          {/* Recently Viewed */}
          {recentProducts.length > 0 && (
            <section className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-white/10">
              <h3 className="text-[12px] font-bold text-slate-900 dark:text-white uppercase tracking-wide">
                Recently Viewed
              </h3>
              <div className="space-y-2">
                {recentProducts.map((p) => {
                  if (!p) return null;
                  return (
                    <Link
                      key={p.id}
                      to={`/product/${p.slug}`}
                      className="flex items-center gap-2.5 p-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424]/70 dark:hover:bg-[#2A2A2A] transition-colors"
                    >
                      <img
                        src={p.images[0]}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-[4px] bg-white dark:bg-[#181818] object-contain p-1 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-normal text-slate-900 dark:text-white truncate">{p.name}</p>
                        <p className="text-[11.5px] font-bold text-[#15803D] dark:text-[#1DB954] tabular-nums">
                          {formatKES(p.priceKES)}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Recommended Products */}
          {recommendedProducts.length > 0 && (
            <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <h3 className="text-[12px] font-bold text-slate-900 dark:text-white uppercase tracking-wide">
                Recommended For You
              </h3>
              <div className="space-y-1.5">
                {recommendedProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 p-2 rounded-[6px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424]/70 dark:hover:bg-[#2A2A2A] transition-colors"
                  >
                    <Link to={`/product/${p.slug}`} className="w-10 h-10 rounded-[4px] bg-white dark:bg-[#181818] shrink-0 overflow-hidden">
                      <img
                        src={p.images[0]}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain p-1"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link to={`/product/${p.slug}`} className="text-[12px] font-normal text-slate-900 dark:text-white truncate block hover:text-[#15803D] dark:hover:text-[#1DB954]">
                        {p.name}
                      </Link>
                      <p className="text-[11.5px] font-bold text-slate-600 dark:text-[#B3B3B3] tabular-nums">
                        {formatKES(p.priceKES)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addToCart(p, 1)}
                      aria-label={`Add ${p.name} to cart`}
                      className="px-2.5 py-1 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black text-[11px] font-bold shrink-0"
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Featured Promotion */}
          {featuredPromo && (
            <section className="pt-2 border-t border-slate-200 dark:border-white/10">
              <Link
                to={featuredPromo.ctaLink}
                className="block rounded-[8px] bg-gradient-to-br from-[#1DB954]/15 via-slate-50 to-white dark:from-[#1DB954]/20 dark:via-[#242424] dark:to-[#181818] border border-[#1DB954]/30 p-3.5 space-y-1.5 hover:border-[#1DB954]/60 transition-colors"
              >
                <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-amber-600 dark:text-[#F59E0B]">
                  <Flame className="w-3.5 h-3.5" />
                  <span>Featured Promo</span>
                </span>
                <p className="text-[13px] font-bold text-slate-900 dark:text-white leading-snug">{featuredPromo.title}</p>
                {featuredPromo.subtitle && (
                  <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] line-clamp-2">{featuredPromo.subtitle}</p>
                )}
              </Link>
            </section>
          )}
        </div>
      </aside>
    </>
  );
}
