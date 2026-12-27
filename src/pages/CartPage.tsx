import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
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
import { DeliverToSelection, DeliverToSelector } from '../components/delivery/DeliverToSelector';
import {
  CanonicalProductRef,
  computeMultivendorBreakdown,
} from '../lib/checkoutMath';
import { formatKES, getStockStatusLabel } from '../utils/format';
import { resolveCombinationFromCartString } from '../lib/variants';

interface RemovedSnapshot {
  product: Product;
  quantity: number;
  selectedVariation?: string;
}

function isCouponExpired(coupon: Coupon): boolean {
  if (!coupon.expiresAt) return false;
  const raw = coupon.expiresAt as unknown;
  let ms = 0;
  if (typeof raw === 'string' || typeof raw === 'number') {
    ms = new Date(raw).getTime();
  } else if (raw && typeof (raw as { toDate?: () => Date }).toDate === 'function') {
    ms = (raw as { toDate: () => Date }).toDate().getTime();
  } else if (raw && typeof (raw as { seconds?: number }).seconds === 'number') {
    ms = (raw as { seconds: number }).seconds * 1000;
  }
  return Number.isFinite(ms) && ms > 0 && ms < Date.now();
}

export function CartPage() {
  const {
    cart,
    products,
    categories,
    settings,
    deliveryZones,
    deliveryRates,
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
  const [couponError, setCouponError] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(() => {
    try {
      const raw = sessionStorage.getItem('adbay_active_coupon');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Coupon;
      if (!parsed || !parsed.active || isCouponExpired(parsed)) {
        sessionStorage.removeItem('adbay_active_coupon');
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });
  const [activeHintCoupon, setActiveHintCoupon] = useState<Coupon | null>(null);
  const [deliverySelection, setDeliverySelection] = useState<DeliverToSelection | null>(null);
  const [lastRemoved, setLastRemoved] = useState<RemovedSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadHintCoupon() {
      try {
        const snap = await getDocs(
          query(collection(db, 'coupons'), where('code', '==', 'ADBAY10'), where('active', '==', true))
        );
        if (cancelled) return;
        const found = snap.docs[0]
          ? ({ id: snap.docs[0].id, ...(snap.docs[0].data() as Omit<Coupon, 'id'>) })
          : undefined;
        if (found && found.active && !isCouponExpired(found)) {
          setActiveHintCoupon(found);
          return;
        }
        if (usingDemoFallback) {
          const demo = DEMO_COUPONS.find((c) => c.code === 'ADBAY10' && c.active && !isCouponExpired(c));
          setActiveHintCoupon(demo || null);
        } else {
          setActiveHintCoupon(null);
        }
      } catch {
        if (cancelled) return;
        if (usingDemoFallback) {
          const demo = DEMO_COUPONS.find((c) => c.code === 'ADBAY10' && c.active && !isCouponExpired(c));
          setActiveHintCoupon(demo || null);
        } else {
          setActiveHintCoupon(null);
        }
      }
    }
    void loadHintCoupon();
    return () => {
      cancelled = true;
    };
  }, [usingDemoFallback]);

  const enrichedItems = useMemo(() => {
    return cart
      .map((ci) => {
        const product = products.find((p) => p.id === ci.productId);
        if (!product) return null;
        return { cartItem: ci, product };
      })
      .filter((x): x is { cartItem: (typeof cart)[number]; product: Product } => Boolean(x));
  }, [cart, products]);

  const productsByIdForMath = useMemo(() => {
    const map = new Map<string, CanonicalProductRef>();
    for (const p of products) {
      map.set(p.id, {
        id: p.id,
        sellerId: p.sellerId,
        sellerName: p.sellerName,
        name: p.name,
        slug: p.slug,
        sku: p.sku,
        categoryId: p.categoryId,
        priceKES: p.priceKES,
        stock: p.stock,
        salesCount: p.salesCount,
        images: p.images,
        freeDelivery: p.freeDelivery,
        deliveryFeeKES: p.deliveryFeeKES,
        expressDeliveryEnabled: p.expressDeliveryEnabled,
        expressDeliveryFeeKES: p.expressDeliveryFeeKES,
        weightKg: p.weightKg,
        dimensionsCm: p.dimensionsCm,
        handlingTags: p.handlingTags,
        variations: p.variations,
        live_data: p.live_data,
        status: p.status,
        isDemo: p.isDemo,
      });
    }
    return map;
  }, [products]);

  const categoryRates = useMemo(() => {
    const rates: Record<string, number> = {};
    for (const c of categories) {
      if (typeof c.commissionRate === 'number') rates[c.id] = c.commissionRate;
    }
    return rates;
  }, [categories]);

  const cartFeeItems = useMemo(
    () =>
      enrichedItems.map(({ cartItem, product }) => ({
        productId: product.id,
        quantity: cartItem.quantity,
        selectedVariation: cartItem.selectedVariation,
      })),
    [enrichedItems]
  );

  const hasDeliveryLocation = Boolean(deliverySelection?.isValid);
  const isPickup = deliverySelection?.method === 'pickup_station';

  // Single source of truth: identical calculation to Checkout & server.ts
  const breakdown = useMemo(() => {
    if (cartFeeItems.length === 0) {
      return {
        sellerGroups: [],
        subtotalKES: 0,
        discountKES: 0,
        deliveryFeeKES: 0,
        totalKES: 0,
        totalCommissionKES: 0,
      };
    }
    try {
      return computeMultivendorBreakdown({
        items: cartFeeItems,
        productsById: productsByIdForMath,
        categoryRates,
        coupon: appliedCoupon,
        deliveryMethod: isPickup ? 'pickup' : 'standard',
        deliveryMethodCode: deliverySelection?.method || 'home_delivery',
        settings,
        pickupStation: isPickup ? deliverySelection?.station || null : null,
        deliveryZones,
        deliveryRates,
        useDynamicPricing: false,
        deliveryCounty: isPickup
          ? deliverySelection?.station?.county || deliverySelection?.county
          : deliverySelection?.county,
        deliveryTown: isPickup
          ? deliverySelection?.station?.town || deliverySelection?.town
          : deliverySelection?.town,
      });
    } catch {
      return {
        sellerGroups: [],
        subtotalKES: 0,
        discountKES: 0,
        deliveryFeeKES: 0,
        totalKES: 0,
        totalCommissionKES: 0,
      };
    }
  }, [
    cartFeeItems,
    productsByIdForMath,
    categoryRates,
    appliedCoupon,
    isPickup,
    deliverySelection,
    settings,
    deliveryZones,
    deliveryRates,
  ]);

  // Group rich UI items by seller aligned with breakdown.sellerGroups fees
  const sellerGroups = useMemo(() => {
    const breakdownBySeller = new Map(breakdown.sellerGroups.map((g) => [g.sellerId, g]));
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
      const resolvedVar = resolveCombinationFromCartString(
        entry.product,
        entry.cartItem.selectedVariation
      );
      const lineTotal = Math.round(resolvedVar.priceKES) * entry.cartItem.quantity;
      const groupFee = breakdownBySeller.get(sid)?.deliveryFeeKES ?? 0;

      if (!existing) {
        map.set(sid, {
          sellerId: sid,
          sellerName: entry.product.sellerName,
          items: [entry],
          subtotalKES: lineTotal,
          deliveryFeeKES: groupFee,
        });
      } else {
        existing.items.push(entry);
        existing.subtotalKES += lineTotal;
        existing.deliveryFeeKES = groupFee;
      }
    }

    return Array.from(map.values());
  }, [enrichedItems, breakdown.sellerGroups]);

  const subtotalKES = breakdown.subtotalKES || sellerGroups.reduce((s, g) => s + g.subtotalKES, 0);
  const deliveryKES = hasDeliveryLocation && enrichedItems.length > 0 ? breakdown.deliveryFeeKES : 0;
  const discountKES = useMemo(() => {
    if (!appliedCoupon || !appliedCoupon.active || isCouponExpired(appliedCoupon)) return 0;
    if (subtotalKES < appliedCoupon.minSpendKES) return 0;
    if (breakdown.discountKES >= 0 && breakdown.sellerGroups.length > 0) {
      return breakdown.discountKES;
    }
    if (appliedCoupon.discountType === 'percent') {
      return Math.round((subtotalKES * appliedCoupon.discountValue) / 100);
    }
    return Math.min(subtotalKES, appliedCoupon.discountValue);
  }, [appliedCoupon, subtotalKES, breakdown.discountKES, breakdown.sellerGroups.length]);

  const totalKES = Math.max(0, subtotalKES - discountKES + deliveryKES);
  const totalItemCount = enrichedItems.reduce((s, i) => s + i.cartItem.quantity, 0);
  const shipmentLabel = isPickup ? 'Pickup' : 'Delivery';

  const handleApplyCoupon = async (overrideCode?: string) => {
    const code = (overrideCode ?? couponInput).trim().toUpperCase();
    setCouponError('');
    if (!code) {
      setCouponError('Enter a promo code to apply.');
      return;
    }
    try {
      const snap = await getDocs(
        query(collection(db, 'coupons'), where('code', '==', code))
      );
      let found: Coupon | undefined = snap.docs[0]
        ? ({ id: snap.docs[0].id, ...(snap.docs[0].data() as Omit<Coupon, 'id'>) })
        : undefined;
      if (!found && usingDemoFallback) {
        found = DEMO_COUPONS.find((c) => c.code === code);
      }
      if (!found || !found.active) {
        setCouponError(`Promo code "${code}" is invalid or inactive.`);
        showToast('Invalid promo code', 'error');
        return;
      }
      if (isCouponExpired(found)) {
        setCouponError(`Promo code "${code}" has expired.`);
        showToast('Promo code expired', 'error');
        return;
      }
      if (subtotalKES < found.minSpendKES) {
        setCouponError(
          `Minimum spend of ${formatKES(found.minSpendKES)} required for ${found.code}.`
        );
        showToast(`Minimum spend of ${formatKES(found.minSpendKES)} required`, 'error');
        return;
      }
      setAppliedCoupon(found);
      setCouponInput(found.code);
      setCouponError('');
      sessionStorage.setItem('adbay_active_coupon', JSON.stringify(found));
      showToast(`Promo ${found.code} applied`);
    } catch {
      if (usingDemoFallback) {
        const demo = DEMO_COUPONS.find((c) => c.code === code && c.active);
        if (demo && !isCouponExpired(demo)) {
          if (subtotalKES < demo.minSpendKES) {
            setCouponError(
              `Minimum spend of ${formatKES(demo.minSpendKES)} required for ${demo.code}.`
            );
            return;
          }
          setAppliedCoupon(demo);
          setCouponInput(demo.code);
          setCouponError('');
          sessionStorage.setItem('adbay_active_coupon', JSON.stringify(demo));
          showToast(`Promo ${demo.code} applied`);
          return;
        }
      }
      setCouponError('Unable to verify promo code right now.');
      showToast('Unable to verify promo code right now', 'error');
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

  return (
    <div className={`w-full px-[2px] py-[7px] space-y-[7px] ${enrichedItems.length > 0 ? 'pb-[72px] lg:pb-[7px]' : ''}`}>
      <SeoHead
        title="Shopping Cart | Bonlee"
        description="Review your Bonlee multi-seller shopping cart and proceed to M-Pesa or Mastercard/Visa card checkout."
        canonicalPath="/cart"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[16px] sm:text-[18px] font-bold text-slate-900 dark:text-white">
          Shopping Cart ({totalItemCount} {totalItemCount === 1 ? 'item' : 'items'})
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
          <p className="text-[13.5px] font-semibold text-slate-900 dark:text-white">Your Bonlee cart is empty</p>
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
                    <span className="text-slate-700 dark:text-[#D4D4D4] inline-flex items-center gap-1 font-semibold tabular-nums">
                      <Truck className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                      {shipmentLabel}:{' '}
                      {group.deliveryFeeKES === 0 ? 'KSh 0 (Free)' : formatKES(group.deliveryFeeKES)}
                    </span>
                  ) : (
                    <span className="text-slate-500 dark:text-[#B3B3B3] inline-flex items-center gap-1 font-medium">
                      <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      Set delivery location above
                    </span>
                  )}
                </div>

                <div className="divide-y divide-slate-200 dark:divide-white/10">
                  {group.items.map(({ cartItem, product }) => {
                    const resolvedVar = resolveCombinationFromCartString(
                      product,
                      cartItem.selectedVariation
                    );
                    const unitPriceKES = Math.round(resolvedVar.priceKES);
                    const effectiveItemStock =
                      resolvedVar.matchedCombo && typeof resolvedVar.matchedCombo.stock === 'number'
                        ? resolvedVar.matchedCombo.stock
                        : product.stock;
                    const stockInfo = getStockStatusLabel(effectiveItemStock);
                    const realStock = Math.max(0, Math.floor(effectiveItemStock));
                    const isWishlisted = wishlistIds.has(product.id);
                    const variantLabel = resolvedVar.matchedCombo?.selections
                      ? Object.values(resolvedVar.matchedCombo.selections).filter(Boolean).join(' / ')
                      : cartItem.selectedVariation || '';
                    const variantSku =
                      resolvedVar.matchedCombo && resolvedVar.sku && resolvedVar.sku !== product.sku
                        ? resolvedVar.sku
                        : '';

                    return (
                      <div key={cartItem.id} className="p-3 flex flex-col sm:flex-row gap-3 items-start">
                        <div className="flex gap-3 items-start flex-1 min-w-0 w-full">
                          <Link
                            to={`/product/${product.slug}`}
                            className="w-16 h-16 min-w-[64px] min-h-[64px] bg-white dark:bg-[#242424] border border-slate-100 dark:border-white/10 rounded-[6px] p-1 shrink-0 block"
                          >
                            <img
                              src={resolvedVar.imageUrl || product.images[0]}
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
                            {(variantLabel || variantSku) && (
                              <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3]">
                                {[variantLabel, variantSku ? `SKU: ${variantSku}` : '']
                                  .filter(Boolean)
                                  .join(' • ')}
                              </p>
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
                                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-[#D4D4D4] text-[10px] font-semibold uppercase"
                                  >
                                    {tag}
                                  </span>
                                ))}
                            </div>
                            <p className="text-[13.5px] font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {formatKES(unitPriceKES)}
                              {cartItem.quantity > 1 && (
                                <span className="ml-2 text-[11.5px] font-semibold text-slate-500 dark:text-[#A3A3A3]">
                                  × {cartItem.quantity} = {formatKES(unitPriceKES * cartItem.quantity)}
                                </span>
                              )}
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
                                if (nextQty > 2 && unitPriceKES > 20000) {
                                  const ok = await confirmAction({
                                    title: `Buying ${nextQty}? Confirm quantity`,
                                    message: `Add ${nextQty} × "${product.name}" (${formatKES(unitPriceKES * nextQty)})?`,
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

                          <div className="flex items-center justify-end gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => void toggleWishlist(product.id)}
                              aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                              title={isWishlisted ? 'Saved to wishlist' : 'Save to wishlist'}
                              className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                                isWishlisted
                                  ? 'border-red-200 bg-red-50 text-red-600 dark:bg-red-500/15 dark:border-red-500/30 dark:text-red-400'
                                  : 'border-slate-200 dark:border-white/15 bg-white dark:bg-[#242424] text-slate-500 hover:text-red-600 dark:text-[#B3B3B3]'
                              }`}
                            >
                              <Heart className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-current' : ''}`} />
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
                              className="h-8 px-2.5 rounded-full border border-slate-200 dark:border-white/15 text-slate-600 hover:text-red-600 hover:border-red-200 dark:text-[#B3B3B3] dark:hover:text-red-400 inline-flex items-center gap-1 cursor-pointer"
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

          {/* Right: Summary, Delivery Selection, Promo & Checkout CTA */}
          <aside className="lg:col-span-4 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 lg:sticky lg:top-4 shadow-xs dark:shadow-none">
            <h2 className="text-[13.5px] font-bold text-slate-900 dark:text-white border-b border-slate-200 dark:border-white/10 pb-2">
              Order Summary
            </h2>

            {/* Delivery method / pickup station selector */}
            <div className="rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 p-2.5">
              <DeliverToSelector
                layout="compact"
                privacySummaryOnly
                items={cartFeeItems}
                productsById={productsByIdForMath}
                onChange={setDeliverySelection}
              />
            </div>

            {/* Promo code section: applied state OR input box */}
            <div className="space-y-2">
              {appliedCoupon ? (
                <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#15803D] dark:text-[#4ADE80] bg-[#E6F4EA] dark:bg-[#15803D]/15 border border-[#15803D]/30 rounded-[6px] px-2.5 py-2">
                  <span className="font-semibold">
                    {appliedCoupon.code} applied (
                    {appliedCoupon.discountType === 'percent'
                      ? `-${appliedCoupon.discountValue}%`
                      : `-${formatKES(appliedCoupon.discountValue)}`}
                    )
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Remove promo code?',
                        message: `Remove promo code "${appliedCoupon.code}" from this order?`,
                        confirmLabel: 'Remove',
                      });
                      if (!ok) return;
                      setAppliedCoupon(null);
                      setCouponInput('');
                      setCouponError('');
                      sessionStorage.removeItem('adbay_active_coupon');
                    }}
                    className="underline font-bold cursor-pointer shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <Tag className="w-3.5 h-3.5 text-slate-400 dark:text-[#B3B3B3] absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value);
                          if (couponError) setCouponError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleApplyCoupon();
                          }
                        }}
                        placeholder="Promo code"
                        className="w-full h-9 pl-8 pr-2.5 border border-slate-200 dark:border-white/10 rounded-full bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12px] uppercase focus:outline-none focus:border-[#15803D]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleApplyCoupon()}
                      className="px-3.5 h-9 border-[1.5px] border-[#15803D] bg-white hover:bg-[#E6F4EA] text-[#15803D] text-[12px] font-bold rounded-full cursor-pointer shrink-0"
                    >
                      Apply
                    </button>
                  </div>
                  {couponError && (
                    <p className="text-[11px] font-medium text-red-600 dark:text-red-400 px-1">
                      {couponError}
                    </p>
                  )}
                  {activeHintCoupon && (
                    <button
                      type="button"
                      onClick={() => {
                        setCouponInput(activeHintCoupon.code);
                        void handleApplyCoupon(activeHintCoupon.code);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E6F4EA] border border-[#15803D]/30 text-[#15803D] text-[11px] font-bold cursor-pointer hover:bg-[#d7eedd]"
                    >
                      <Tag className="w-3 h-3" />
                      <span>
                        Try {activeHintCoupon.code} -{' '}
                        {activeHintCoupon.discountType === 'percent'
                          ? `${activeHintCoupon.discountValue}% off`
                          : `${formatKES(activeHintCoupon.discountValue)} off`}
                      </span>
                    </button>
                  )}
                </>
              )}
            </div>

            <dl className="space-y-1.5 text-[12px] pt-1">
              <div className="flex justify-between">
                <dt className="text-slate-600 dark:text-[#B3B3B3]">Subtotal</dt>
                <dd className="font-semibold text-slate-900 dark:text-white tabular-nums">{formatKES(subtotalKES)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600 dark:text-[#B3B3B3]">
                  {shipmentLabel} ({sellerGroups.length}{' '}
                  {sellerGroups.length === 1 ? 'shipment' : 'shipments'})
                </dt>
                <dd className="font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                  {hasDeliveryLocation ? (
                    deliveryKES === 0 ? 'KSh 0 (Free)' : formatKES(deliveryKES)
                  ) : (
                    <span className="text-slate-500 dark:text-[#B3B3B3] font-medium">Set location</span>
                  )}
                </dd>
              </div>
              {discountKES > 0 && appliedCoupon && (
                <div className="flex justify-between text-[#15803D] dark:text-[#4ADE80] font-semibold">
                  <dt>
                    Promo ({appliedCoupon.code} ·{' '}
                    {appliedCoupon.discountType === 'percent'
                      ? `-${appliedCoupon.discountValue}%`
                      : `-${formatKES(appliedCoupon.discountValue)}`}
                    )
                  </dt>
                  <dd className="tabular-nums">-{formatKES(discountKES)}</dd>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-white/10 text-[14px] font-bold text-slate-900 dark:text-white">
                <dt>Total</dt>
                <dd className="tabular-nums">{formatKES(totalKES)}</dd>
              </div>
            </dl>

            {!deliverySelection?.isValid && (
              <p className="text-[11.5px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-[6px] px-2.5 py-1.5 text-center">
                Select a pickup station or delivery address to continue.
              </p>
            )}

            <button
              type="button"
              disabled={!deliverySelection?.isValid}
              onClick={() => navigate('/checkout')}
              className="w-full h-[38px] bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[12.5px] font-bold rounded-full transition-colors cursor-pointer"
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
              <p className="text-[#15803D] dark:text-[#4ADE80] font-bold">
                Pay with M-Pesa. Money held by Bonlee until you confirm delivery.
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* Sticky mobile bottom bar matching summary */}
      {enrichedItems.length > 0 && (
        <div className="lg:hidden fixed bottom-[72px] left-0 right-0 z-30 bg-white dark:bg-[#181818] border-t border-slate-200 dark:border-white/10 px-3 py-2.5 shadow-lg">
          <div className="max-w-[1280px] mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3] leading-tight">
                Total ({totalItemCount} {totalItemCount === 1 ? 'item' : 'items'})
              </p>
              <p className="text-[15px] font-extrabold text-slate-900 dark:text-white tabular-nums leading-tight">
                {formatKES(totalKES)}
              </p>
            </div>
            <button
              type="button"
              disabled={!deliverySelection?.isValid}
              onClick={() => navigate('/checkout')}
              className="h-[38px] px-5 bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[12.5px] font-bold rounded-full shrink-0 cursor-pointer"
            >
              Checkout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
