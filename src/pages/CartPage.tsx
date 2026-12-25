import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Check,
  Heart,
  Minus,
  Plus,
  RotateCcw,
  ShoppingCart,
  Store,
  Tag,
  Trash2,
  Truck,
} from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { Coupon, Product } from '../types/marketplace';
import { DEMO_COUPONS } from '../data/seedCatalog';
import { SeoHead } from '../components/common/SeoHead';
import { ProductCard } from '../components/products/ProductCard';
import { DeliverToSelection, DeliverToSelector } from '../components/delivery/DeliverToSelector';
import { formatKES, getStockStatusLabel } from '../utils/format';

interface RemovedSnapshot {
  product: Product;
  quantity: number;
  selectedVariation?: string;
}

export function CartPage() {
  const {
    user,
    cart,
    products,
    settings,
    usingDemoFallback,
    addToCart,
    updateCartQty,
    removeFromCart,
    toggleWishlist,
    wishlistIds,
    showToast,
  } = useMarketplace();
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
  const [deliverySelection, setDeliverySelection] = useState<DeliverToSelection | null>(null);
  const [lastRemoved, setLastRemoved] = useState<RemovedSnapshot | null>(null);
  const [savedForLaterIds, setSavedForLaterIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('adbay_saved_for_later_v1');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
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

  const cartProductIds = useMemo(() => new Set(enrichedItems.map((e) => e.product.id)), [enrichedItems]);

  // You May Also Like: 4 accessories/items under KSh 5,000 not already in cart
  const upsellProducts = useMemo(() => {
    const candidates = products.filter((p) => !cartProductIds.has(p.id) && p.stock > 0);
    const under5k = candidates.filter((p) => p.priceKES <= 5000);
    const pool = under5k.length >= 4 ? under5k : [...under5k, ...candidates.filter((p) => p.priceKES > 5000)];
    return pool.sort((a, b) => a.priceKES - b.priceKES).slice(0, 4);
  }, [products, cartProductIds]);

  const savedForLaterProducts = useMemo(
    () => savedForLaterIds.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => Boolean(p)),
    [savedForLaterIds, products]
  );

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

  const cartFeeItems = useMemo(
    () =>
      enrichedItems.map(({ cartItem, product }) => ({
        productId: product.id,
        quantity: cartItem.quantity,
        selectedVariation: cartItem.selectedVariation,
      })),
    [enrichedItems]
  );

  const subtotalKES = sellerGroups.reduce((s, g) => s + g.subtotalKES, 0);
  const hasDeliveryLocation = Boolean(deliverySelection?.isValid);
  const deliveryKES =
    hasDeliveryLocation && deliverySelection && enrichedItems.length > 0
      ? deliverySelection.deliveryFeeKES
      : 0;

  const discountKES = useMemo(() => {
    if (!appliedCoupon || subtotalKES < appliedCoupon.minSpendKES) return 0;
    if (appliedCoupon.discountType === 'percent') {
      return Math.round((subtotalKES * appliedCoupon.discountValue) / 100);
    }
    return Math.min(subtotalKES, appliedCoupon.discountValue);
  }, [appliedCoupon, subtotalKES]);

  const totalKES = Math.max(0, subtotalKES - discountKES + deliveryKES);
  const realPromoChip = DEMO_COUPONS.find((c) => c.code === 'ADBAY10' && c.active);

  const persistSavedForLater = (next: string[]) => {
    setSavedForLaterIds(next);
    try {
      localStorage.setItem('adbay_saved_for_later_v1', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleApplyCoupon = async (overrideCode?: string) => {
    const code = (overrideCode ?? couponInput).trim().toUpperCase();
    if (!code) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'coupons'), where('code', '==', code), where('active', '==', true))
      );
      let found: Coupon | undefined = snap.docs[0]
        ? ({ id: snap.docs[0].id, ...(snap.docs[0].data() as Omit<Coupon, 'id'>) })
        : undefined;
      if (!found && (usingDemoFallback || code === 'ADBAY10')) {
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
      setCouponInput(found.code);
      sessionStorage.setItem('adbay_active_coupon', JSON.stringify(found));
      showToast(`Coupon ${found.code} applied`);
    } catch {
      if (usingDemoFallback) {
        const demo = DEMO_COUPONS.find((c) => c.code === code);
        if (demo && subtotalKES >= demo.minSpendKES) {
          setAppliedCoupon(demo);
          setCouponInput(demo.code);
          sessionStorage.setItem('adbay_active_coupon', JSON.stringify(demo));
          showToast(`Coupon ${demo.code} applied`);
          return;
        }
      }
      showToast('Unable to verify coupon right now', 'error');
    }
  };

  const handleConfirmedRemove = async (
    cartItemId: string,
    product: Product,
    quantity: number,
    selectedVariation?: string
  ) => {
    const ok = await confirmAction({
      title: 'Remove item?',
      message: `Remove "${product.name}" from cart?`,
      confirmLabel: 'Remove Item',
      destructive: true,
    });
    if (!ok) return;
    setLastRemoved({ product, quantity, selectedVariation });
    await removeFromCart(cartItemId);
    showToast('Removed - Undo', 'info');
  };

  const handleUndoRemove = async () => {
    if (!lastRemoved) return;
    await addToCart(lastRemoved.product, lastRemoved.quantity, lastRemoved.selectedVariation);
    setLastRemoved(null);
  };

  const handleSaveForLater = async (cartItemId: string, product: Product) => {
    const next = Array.from(new Set([product.id, ...savedForLaterIds]));
    persistSavedForLater(next);
    await removeFromCart(cartItemId);
    showToast('Saved for later', 'info');
  };

  const handleMoveToWishlist = async (cartItemId: string, product: Product) => {
    if (!wishlistIds.has(product.id)) {
      await toggleWishlist(product.id);
    }
    await removeFromCart(cartItemId);
    showToast('Moved to Wishlist', 'success');
  };

  return (
    <div className="w-full px-[2px] py-[7px] space-y-[7px]">
      <SeoHead
        title="Shopping Cart | adBay"
        description="Review your adBay multi-seller shopping cart and proceed to M-Pesa or Mastercard/Visa card checkout."
        canonicalPath="/cart"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[16px] sm:text-[18px] font-bold text-slate-900 dark:text-white">
          Shopping Cart ({enrichedItems.reduce((s, i) => s + i.cartItem.quantity, 0)} items)
        </h1>
        <Link to="/shop" className="text-[12px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline">
          Continue Shopping
        </Link>
      </div>

      {/* Undo banner after removing an item */}
      {lastRemoved && (
        <div className="rounded-[8px] border border-[#15803D]/35 bg-[#E6F4EA] dark:bg-[#15803D]/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-900 dark:text-white">
          <span className="truncate">
            Removed <strong>{lastRemoved.product.name}</strong> from your cart.
          </span>
          <button
            type="button"
            onClick={() => void handleUndoRemove()}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border-[1.5px] border-[#15803D] text-[#15803D] font-bold text-[11.5px] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {enrichedItems.length === 0 ? (
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-8 text-center space-y-2.5 shadow-xs dark:shadow-none">
          <ShoppingCart className="w-9 h-9 text-slate-400 dark:text-[#525252] mx-auto" />
          <p className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Your adBay cart is empty</p>
          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
            Add items to start checkout.
          </p>
          <Link
            to="/shop"
            className="inline-flex items-center justify-center h-[32px] px-3.5 bg-[#15803D] hover:bg-[#166534] text-white text-[12px] font-bold rounded-full"
          >
            Shop Now
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-[7px] items-start">
          {/* Left: Seller-grouped items */}
          <div className="lg:col-span-8 space-y-[7px]">
            {sellerGroups.map((group) => (
              <div
                key={group.sellerId}
                className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] overflow-hidden shadow-xs dark:shadow-none"
              >
                <div className="px-3 py-2 bg-slate-50 dark:bg-[#242424] border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <Store className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                    <span>Shipment from {group.sellerName}</span>
                  </div>
                  {hasDeliveryLocation ? (
                    <span className="text-slate-600 dark:text-[#B3B3B3] inline-flex items-center gap-1 font-medium">
                      <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                      {deliverySelection?.method === 'pickup_station' ? 'Pickup' : 'Delivery'}: {formatKES(deliverySelection?.method === 'pickup_station' ? Math.round(deliveryKES / Math.max(1, sellerGroups.length)) : group.deliveryFeeKES)}
                    </span>
                  ) : (
                    <span className="text-slate-500 dark:text-[#B3B3B3] inline-flex items-center gap-1 font-medium">
                      <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      Select pickup location
                    </span>
                  )}
                </div>

                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {group.items.map(({ cartItem, product }) => {
                    const stockInfo = getStockStatusLabel(product.stock);
                    const realStock = Math.max(0, Math.floor(product.stock));
                    return (
                      <div key={cartItem.id} className="p-3 flex flex-col sm:flex-row gap-3 items-start">
                        <div className="flex gap-3 items-start flex-1 min-w-0 w-full">
                          <Link
                            to={`/product/${product.slug}`}
                            className="w-14 h-14 min-w-[56px] min-h-[56px] bg-white dark:bg-[#242424] rounded-[6px] p-0.5 shrink-0 block"
                          >
                            <img
                              src={product.images[0]}
                              alt={product.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </Link>

                          <div className="flex-1 min-w-0 space-y-1">
                            <Link
                              to={`/product/${product.slug}`}
                              className="text-[12.5px] sm:text-[13px] font-semibold text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#4ADE80] line-clamp-2 block"
                            >
                              {product.name}
                            </Link>
                            {cartItem.selectedVariation && (
                              <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">{cartItem.selectedVariation}</p>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {stockInfo.isLowStock && realStock > 0 && (
                                <span className="text-[11px] font-bold text-[#EA580C] dark:text-[#FB923C]">
                                  Only {realStock} left - order soon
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
                            <p className="text-[13.5px] font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {formatKES(product.priceKES)}
                            </p>
                            <p className="text-[11.5px] font-semibold text-[#15803D] dark:text-[#4ADE80] tabular-nums">
                              Line total: {formatKES(product.priceKES * cartItem.quantity)}
                            </p>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 shrink-0">
                          <div className="inline-flex items-center border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#242424] rounded-full overflow-hidden h-[36px]">
                            <button
                              type="button"
                              onClick={() => {
                                if (cartItem.quantity <= 1) {
                                  void handleConfirmedRemove(
                                    cartItem.id,
                                    product,
                                    cartItem.quantity,
                                    cartItem.selectedVariation
                                  );
                                  return;
                                }
                                void updateCartQty(cartItem.id, cartItem.quantity - 1);
                              }}
                              className="w-9 h-[36px] flex items-center justify-center text-slate-800 dark:text-white hover:bg-slate-200 dark:hover:bg-[#2A2A2A] cursor-pointer"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-3 text-[12.5px] font-bold text-slate-900 dark:text-white tabular-nums">
                              {cartItem.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                const nextQty = cartItem.quantity + 1;
                                if (nextQty > realStock) {
                                  showToast(`Only ${realStock} available`, 'error');
                                  return;
                                }
                                if (nextQty > 2 && product.priceKES > 20000) {
                                  const ok = await confirmAction({
                                    title: `Buying ${nextQty}? Confirm quantity`,
                                    message: `Add ${nextQty} × "${product.name}" (${formatKES(product.priceKES * nextQty)})?`,
                                    confirmLabel: `Confirm ${nextQty}`,
                                  });
                                  if (!ok) return;
                                }
                                void updateCartQty(cartItem.id, nextQty);
                              }}
                              className="w-9 h-[36px] flex items-center justify-center text-slate-800 dark:text-white hover:bg-slate-200 dark:hover:bg-[#2A2A2A] cursor-pointer"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-2.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => void handleSaveForLater(cartItem.id, product)}
                              className="text-slate-600 hover:text-[#15803D] dark:text-[#B3B3B3] dark:hover:text-[#4ADE80] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                              <span>Save for Later</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleMoveToWishlist(cartItem.id, product)}
                              className="text-slate-600 hover:text-[#15803D] dark:text-[#B3B3B3] dark:hover:text-[#4ADE80] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Heart className="w-3.5 h-3.5" />
                              <span>Move to Wishlist</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleConfirmedRemove(
                                  cartItem.id,
                                  product,
                                  cartItem.quantity,
                                  cartItem.selectedVariation
                                )
                              }
                              className="text-slate-500 hover:text-red-600 dark:text-[#B3B3B3] dark:hover:text-red-400 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Right: Summary, Address Prompt, Promo & Solid Green Pill Checkout CTA */}
          <aside className="lg:col-span-4 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 sticky top-4 shadow-xs dark:shadow-none">
            <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10 pb-2">
              Order Summary
            </h2>

            {/* Privacy-safe delivery summary: Town • Fee + Change button */}
            <div className="rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 p-2.5">
              <DeliverToSelector
                layout="compact"
                privacySummaryOnly
                items={cartFeeItems}
                onChange={setDeliverySelection}
              />
            </div>

            <div className="space-y-2">
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-[#B3B3B3] absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="ADBAY10"
                    className="w-full h-9 pl-8 pr-2.5 border border-slate-200 dark:border-white/10 rounded-full bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12px] uppercase focus:outline-none focus:border-[#15803D]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleApplyCoupon()}
                  className="px-3 h-[32px] border-[1.5px] border-[#15803D] bg-white hover:bg-[#E6F4EA] text-[#15803D] text-[12px] font-bold rounded-full cursor-pointer"
                >
                  Apply
                </button>
              </div>
              {realPromoChip && !appliedCoupon && (
                <button
                  type="button"
                  onClick={() => {
                    setCouponInput(realPromoChip.code);
                    void handleApplyCoupon(realPromoChip.code);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E6F4EA] border border-[#15803D]/30 text-[#15803D] text-[11px] font-bold cursor-pointer hover:bg-[#d7eedd]"
                >
                  <Tag className="w-3 h-3" />
                  <span>Try ADBAY10 - 10% off</span>
                </button>
              )}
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
                  className="underline cursor-pointer"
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
                <dt className="text-slate-600 dark:text-[#B3B3B3]">
                  {hasDeliveryLocation
                    ? `Delivery (${sellerGroups.length}) · ${deliverySelection?.etaText || ''}`
                    : `Delivery (${sellerGroups.length})`}
                </dt>
                <dd className="font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                  {hasDeliveryLocation ? (
                    formatKES(deliveryKES)
                  ) : (
                    <span className="text-slate-500 dark:text-[#B3B3B3] font-medium">Set location</span>
                  )}
                </dd>
              </div>
              {discountKES > 0 && (
                <div className="flex justify-between text-[#15803D] dark:text-[#1DB954] font-semibold">
                  <dt>Applied ✓ ({appliedCoupon?.code})</dt>
                  <dd className="tabular-nums">-{formatKES(discountKES)}</dd>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-white/10 text-[14px] font-bold text-slate-900 dark:text-white">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatKES(totalKES)}</dd>
              </div>
            </dl>

            {!deliverySelection?.isValid && (
              <p className="text-[11.5px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-[6px] px-2.5 py-1.5 text-center">
                Please select where to deliver this to
              </p>
            )}

            <button
              type="button"
              disabled={!deliverySelection?.isValid}
              onClick={() => navigate('/checkout')}
              className="w-full h-[36px] bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[12px] font-bold rounded-full transition-colors cursor-pointer"
            >
              Checkout ({formatKES(totalKES)})
            </button>

            <div className="rounded-[8px] bg-[#E6F4EA]/70 dark:bg-[#15803D]/15 border border-[#15803D]/25 p-2.5 text-center space-y-1 text-[11px] text-slate-800 dark:text-white">
              <p className="font-semibold flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
                <span className="inline-flex items-center gap-0.5">
                  <Check className="w-3 h-3 text-[#15803D]" /> Buyer Protection
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-0.5">
                  <Check className="w-3 h-3 text-[#15803D]" /> Verified Seller
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-0.5">
                  <Check className="w-3 h-3 text-[#15803D]" /> Easy Returns
                </span>
              </p>
              <p className="text-[#15803D] dark:text-[#4ADE80] font-bold">Pay with M-Pesa STK Push</p>
            </div>
          </aside>
        </div>
      )}

      {/* Saved for Later Shelf */}
      {savedForLaterProducts.length > 0 && (
        <section className="space-y-[7px]">
          <div className="rounded-[8px] bg-[#334155] px-3 py-2 flex items-center justify-between">
            <h2 className="text-[14px] font-extrabold text-white">Saved for Later ({savedForLaterProducts.length})</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-[3px] items-stretch">
            {savedForLaterProducts.map((p) => (
              <ProductCard key={p.id} product={p} accentColor="#334155" />
            ))}
          </div>
        </section>
      )}

      {/* You May Also Like — 4 Accessories under KSh 5,000 */}
      {upsellProducts.length > 0 && (
        <section className="space-y-[7px]">
          <div className="rounded-[8px] bg-[#0F766E] px-3 py-2 flex items-center justify-between">
            <h2 className="text-[14px] sm:text-[15px] font-extrabold text-white">You may also like</h2>
            <Link to="/shop" className="text-[11.5px] font-bold text-[#9DFC03] hover:underline">
              Show all
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-[3px] items-stretch">
            {upsellProducts.map((p) => (
              <ProductCard key={p.id} product={p} accentColor="#0F766E" />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
