import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Minus, Plus, ShoppingCart, Store, Tag, Trash2, Truck } from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { Coupon, Product } from '../types/marketplace';
import { DEMO_COUPONS } from '../data/seedCatalog';
import { SeoHead } from '../components/common/SeoHead';
import { formatKES, getStockStatusLabel } from '../utils/format';

export function CartPage() {
  const { cart, products, settings, usingDemoFallback, updateCartQty, removeFromCart, showToast } = useMarketplace();
  const { confirmAction } = useConfirmAction();
  const navigate = useNavigate();

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(() => {
    try {
      const raw = sessionStorage.getItem('adbay_active_coupon');
      return raw ? (JSON.parse(raw) as Coupon) : null;
    } catch {
      return null;
    }
  });

  const enrichedItems = useMemo(() => {
    return cart
      .map((ci) => {
        const product = products.find((p) => p.id === ci.productId);
        if (!product) return null;
        return { cartItem: ci, product };
      })
      .filter((x): x is { cartItem: (typeof cart)[number]; product: Product } => Boolean(x));
  }, [cart, products]);

  // Group items by seller
  const sellerGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        sellerId: string;
        sellerName: string;
        items: typeof enrichedItems;
        subtotalKES: number;
        deliveryFeeKES: number;
      }
    >();

    for (const entry of enrichedItems) {
      const sid = entry.product.sellerId;
      const existing = map.get(sid);
      const lineTotal = entry.product.priceKES * entry.cartItem.quantity;
      const itemDelivery =
        typeof entry.product.deliveryFeeKES === 'number' && entry.product.deliveryFeeKES > 0
          ? entry.product.deliveryFeeKES
          : settings.standardDeliveryFeeKES;

      if (!existing) {
        map.set(sid, {
          sellerId: sid,
          sellerName: entry.product.sellerName,
          items: [entry],
          subtotalKES: lineTotal,
          deliveryFeeKES: itemDelivery,
        });
      } else {
        existing.items.push(entry);
        existing.subtotalKES += lineTotal;
        existing.deliveryFeeKES = Math.max(existing.deliveryFeeKES, itemDelivery);
      }
    }

    return Array.from(map.values());
  }, [enrichedItems, settings]);

  const subtotalKES = sellerGroups.reduce((s, g) => s + g.subtotalKES, 0);
  const deliveryKES = sellerGroups.reduce((s, g) => s + g.deliveryFeeKES, 0);

  const discountKES = useMemo(() => {
    if (!appliedCoupon || subtotalKES < appliedCoupon.minSpendKES) return 0;
    if (appliedCoupon.discountType === 'percent') {
      return Math.round((subtotalKES * appliedCoupon.discountValue) / 100);
    }
    return Math.min(subtotalKES, appliedCoupon.discountValue);
  }, [appliedCoupon, subtotalKES]);

  const totalKES = Math.max(0, subtotalKES - discountKES + deliveryKES);

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'coupons'), where('code', '==', code), where('active', '==', true))
      );
      let found: Coupon | undefined = snap.docs[0]
        ? ({ id: snap.docs[0].id, ...(snap.docs[0].data() as Omit<Coupon, 'id'>) })
        : undefined;
      if (!found && usingDemoFallback) {
        found = DEMO_COUPONS.find((c) => c.code === code && c.active);
      }
      if (!found) {
        showToast('Invalid or expired coupon code', 'error');
        return;
      }
      if (subtotalKES < found.minSpendKES) {
        showToast(`Minimum spend of ${formatKES(found.minSpendKES)} required for ${code}`, 'error');
        return;
      }
      setAppliedCoupon(found);
      sessionStorage.setItem('adbay_active_coupon', JSON.stringify(found));
      showToast(`Coupon ${found.code} applied`);
    } catch {
      if (usingDemoFallback) {
        const demo = DEMO_COUPONS.find((c) => c.code === code);
        if (demo && subtotalKES >= demo.minSpendKES) {
          setAppliedCoupon(demo);
          sessionStorage.setItem('adbay_active_coupon', JSON.stringify(demo));
          showToast(`Coupon ${demo.code} applied`);
          return;
        }
      }
      showToast('Unable to verify coupon right now', 'error');
    }
  };

  return (
    <div className="px-3 sm:px-5 py-3.5">
      <SeoHead title="Shopping Cart | adBay" description="Review your adBay multi-seller shopping cart and proceed to M-Pesa or Mastercard/Visa card checkout." />

      <h1 className="text-base sm:text-[17px] font-bold text-slate-900 dark:text-white mb-3">
        Shopping Cart ({enrichedItems.reduce((s, i) => s + i.cartItem.quantity, 0)} items)
      </h1>

      {enrichedItems.length === 0 ? (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-8 text-center space-y-2.5 shadow-xs dark:shadow-none">
          <ShoppingCart className="w-9 h-9 text-slate-400 dark:text-[#525252] mx-auto" />
          <p className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Your adBay cart is empty</p>
          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
            Browse verified sellers for smartphones, laptops, appliances, and fashion.
          </p>
          <Link
            to="/shop"
            className="inline-block px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold rounded-[6px]"
          >
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          {/* Left: Seller-grouped items */}
          <div className="lg:col-span-8 space-y-3">
            {sellerGroups.map((group) => (
              <div key={group.sellerId} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] overflow-hidden shadow-xs dark:shadow-none">
                <div className="px-3 py-1.5 bg-slate-50 dark:bg-[#242424] border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>Shipment from {group.sellerName}</span>
                  </div>
                  <span className="text-slate-600 dark:text-[#B3B3B3] inline-flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    Delivery: {formatKES(group.deliveryFeeKES)}
                  </span>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {group.items.map(({ cartItem, product }) => (
                    <div key={cartItem.id} className="p-3 flex gap-3 items-start">
                      <Link
                        to={`/product/${product.slug}`}
                        className="w-18 h-18 sm:w-20 sm:h-20 bg-slate-100 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-1.5 shrink-0"
                      >
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </Link>
                      <div className="flex-1 min-w-0 space-y-1">
                        <Link
                          to={`/product/${product.slug}`}
                          className="text-[12px] font-normal text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#1DB954] line-clamp-2"
                        >
                          {product.name}
                        </Link>
                        {cartItem.selectedVariation && (
                          <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">{cartItem.selectedVariation}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {getStockStatusLabel(product.stock).isLowStock && (
                            <span className="text-[10.5px] font-semibold text-amber-600 dark:text-[#F59E0B]">
                              Few items left
                            </span>
                          )}
                          {Array.isArray(product.handlingTags) &&
                            product.handlingTags.map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-[#FBBF24] text-[10px] font-semibold uppercase"
                              >
                                {tag}
                              </span>
                            ))}
                        </div>
                        <p className="text-[13px] font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatKES(product.priceKES)}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <div className="inline-flex items-center border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] rounded-[6px]">
                          <button
                            type="button"
                            onClick={async () => {
                              if (cartItem.quantity <= 1) {
                                const ok = await confirmAction({
                                  title: 'Remove Item From Cart?',
                                  message: `Remove "${product.name}" from your shopping cart?`,
                                  confirmLabel: 'Remove Item',
                                  destructive: true,
                                });
                                if (!ok) return;
                              }
                              updateCartQty(cartItem.id, cartItem.quantity - 1);
                            }}
                            className="p-1.5 text-slate-700 dark:text-white hover:bg-slate-200 dark:hover:bg-[#2A2A2A] rounded-l-[6px]"
                            aria-label="Decrease"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-[12.5px] font-semibold text-slate-900 dark:text-white tabular-nums">
                            {cartItem.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(cartItem.id, cartItem.quantity + 1)}
                            className="p-1.5 text-slate-700 dark:text-white hover:bg-slate-200 dark:hover:bg-[#2A2A2A] rounded-r-[6px]"
                            aria-label="Increase"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirmAction({
                              title: 'Remove Item From Cart?',
                              message: `Remove "${product.name}" from your shopping cart?`,
                              confirmLabel: 'Remove Item',
                              destructive: true,
                            });
                            if (!ok) return;
                            removeFromCart(cartItem.id);
                          }}
                          className="text-[12px] text-slate-500 hover:text-red-600 dark:text-[#B3B3B3] dark:hover:text-red-400 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Right: Summary & Coupon */}
          <aside className="lg:col-span-4 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 sticky top-4 shadow-xs dark:shadow-none">
            <h2 className="text-[13px] font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10 pb-2">
              Order Summary
            </h2>

            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-[#B3B3B3] absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Promo code (e.g. ADBAY10)"
                  className="w-full h-8 pl-8 pr-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12px] uppercase focus:outline-none focus:border-[#1DB954]"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="px-3 h-8 border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white text-[12px] font-semibold rounded-[6px]"
              >
                Apply
              </button>
            </div>

            {appliedCoupon && (
              <div className="flex items-center justify-between text-[11.5px] text-[#15803D] dark:text-[#1DB954] bg-[#1DB954]/10 border border-[#1DB954]/30 rounded-[6px] px-2.5 py-1.5">
                <span>Coupon {appliedCoupon.code} applied</span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirmAction({
                      title: 'Remove Coupon?',
                      message: `Remove promo code "${appliedCoupon.code}" from this order?`,
                      confirmLabel: 'Remove Coupon',
                    });
                    if (!ok) return;
                    setAppliedCoupon(null);
                    sessionStorage.removeItem('adbay_active_coupon');
                  }}
                  className="underline"
                >
                  Remove
                </button>
              </div>
            )}

            <dl className="space-y-1.5 text-[12px] pt-1">
              <div className="flex justify-between">
                <dt className="text-slate-600 dark:text-[#B3B3B3]">Items Subtotal</dt>
                <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">{formatKES(subtotalKES)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600 dark:text-[#B3B3B3]">Delivery ({sellerGroups.length})</dt>
                <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatKES(deliveryKES)}
                </dd>
              </div>
              {discountKES > 0 && (
                <div className="flex justify-between text-[#15803D] dark:text-[#1DB954]">
                  <dt>Discount ({appliedCoupon?.code})</dt>
                  <dd className="font-semibold tabular-nums">-{formatKES(discountKES)}</dd>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-white/10 text-[13.5px] font-bold text-slate-900 dark:text-white">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatKES(totalKES)}</dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => navigate('/checkout')}
              className="w-full py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12.5px] font-bold rounded-[6px] transition-colors"
            >
              Proceed to Checkout ({formatKES(totalKES)})
            </button>
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3] text-center">
              Final delivery fees are confirmed at checkout based on your delivery option.
            </p>
          </aside>
        </div>
      )}
    </div>
  );
}
