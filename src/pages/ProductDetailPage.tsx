import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Award,
  BadgeCheck,
  Check,
  Flag,
  Heart,
  MapPin,
  MessageSquare,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store as StoreIcon,
  Truck,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { Review, SellerReview, Suborder } from '../types/marketplace';
import { ProductCard } from '../components/products/ProductCard';
import { SellerReviewsSection } from '../components/products/SellerReviewsSection';
import { SeoHead } from '../components/common/SeoHead';
import { ShareMenu } from '../components/common/ShareMenu';
import { StarRating } from '../components/common/StarRating';
import { formatProductWeight } from '../data/categoryTemplates';
import {
  computeSellerRatingSummary,
  getVerifiedSellerSuborders,
  sortTimestampMs,
} from '../lib/reviews';
import {
  filterPickupStationsByTown,
  getTownsForCounty,
  getTownsWithStations,
} from '../data/kenyaLocations';
import { DELIVERY_COUNTIES, formatKES, formatTimestamp, getStockStatusLabel } from '../utils/format';

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { confirmAction } = useConfirmAction();
  const {
    user,
    products,
    stores,
    brands,
    categories,
    pickupStations,
    addToCart,
    toggleWishlist,
    wishlistIds,
    recordProductView,
    showToast,
  } = useMarketplace();

  const approvedStations = useMemo(
    () => pickupStations.filter((st) => st.active !== false && st.status === 'approved'),
    [pickupStations]
  );

  const product = useMemo(() => products.find((p) => p.slug === slug || p.id === slug), [products, slug]);
  const store = useMemo(
    () => stores.find((s) => s.ownerId === product?.sellerId || s.id === product?.sellerId),
    [stores, product]
  );
  const matchingBrand = useMemo(
    () => brands.find((b) => b.name.toLowerCase() === (product?.brand || '').toLowerCase()),
    [brands, product?.brand]
  );
  const category = useMemo(() => categories.find((c) => c.id === product?.categoryId), [categories, product]);

  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [selectedVariations, setSelectedVariations] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [deliveryCounty, setDeliveryCounty] = useState('Nairobi');
  const [deliveryTown, setDeliveryTown] = useState('CBD / City Centre');
  const [selectedStationId, setSelectedStationId] = useState('');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [sellerReviews, setSellerReviews] = useState<SellerReview[]>([]);
  const [verifiedSellerSuborders, setVerifiedSellerSuborders] = useState<Suborder[]>([]);
  const [checkingSellerEligibility, setCheckingSellerEligibility] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const countyTowns = useMemo(
    () => getTownsForCounty(deliveryCounty, approvedStations),
    [deliveryCounty, approvedStations]
  );

  useEffect(() => {
    if (countyTowns.length === 0) {
      if (deliveryTown !== '') setDeliveryTown('');
      return;
    }
    if (!countyTowns.some((t) => t.toLowerCase() === deliveryTown.toLowerCase())) {
      setDeliveryTown(countyTowns[0]);
    }
  }, [countyTowns, deliveryTown]);

  const townPickupStations = useMemo(
    () => filterPickupStationsByTown(approvedStations, deliveryCounty, deliveryTown),
    [approvedStations, deliveryCounty, deliveryTown]
  );

  const countyPickupTowns = useMemo(
    () => getTownsWithStations(approvedStations, deliveryCounty),
    [approvedStations, deliveryCounty]
  );

  useEffect(() => {
    if (townPickupStations.length === 0) {
      setSelectedStationId('');
      return;
    }
    setSelectedStationId((prev) =>
      prev && townPickupStations.some((pt) => pt.id === prev) ? prev : townPickupStations[0].id
    );
  }, [townPickupStations]);

  const persistDeliveryPreference = (countyVal: string, townVal: string, pickupPointId?: string) => {
    try {
      sessionStorage.setItem(
        'adbay_preferred_delivery',
        JSON.stringify({ county: countyVal, town: townVal, pickupPointId: pickupPointId || '' })
      );
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!product) return;
    recordProductView(product.id);
    setActiveImgIdx(0);
    setQuantity(1);
    const defaults: Record<string, string> = {};
    (product.variations || []).forEach((v) => {
      if (v.options[0]) defaults[v.name] = v.options[0];
    });
    setSelectedVariations(defaults);
  }, [product?.id]);

  // Listen to published reviews for this product
  useEffect(() => {
    if (!product) return;
    const q = query(
      collection(db, 'reviews'),
      where('productId', '==', product.id),
      where('status', '==', 'published'),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Review, 'id'>) })));
      },
      () => {
        setReviews([]);
      }
    );
    return () => unsub();
  }, [product?.id]);

  // Listen to published seller reviews for this product's seller (sorted client-side to avoid missing-index errors)
  useEffect(() => {
    if (!product?.sellerId) return;
    const q = query(
      collection(db, 'sellerReviews'),
      where('sellerId', '==', product.sellerId),
      where('status', '==', 'published')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SellerReview, 'id'>) }))
          .sort((a, b) => sortTimestampMs(b.createdAt) - sortTimestampMs(a.createdAt));
        setSellerReviews(list);
      },
      () => {
        setSellerReviews([]);
      }
    );
    return () => unsub();
  }, [product?.sellerId]);

  // Verify whether signed-in user has at least one non-cancelled suborder from this seller
  useEffect(() => {
    let active = true;
    if (!user?.uid || !user.emailVerified || !product?.sellerId || user.uid === product.sellerId) {
      setVerifiedSellerSuborders([]);
      setCheckingSellerEligibility(false);
      return;
    }

    setCheckingSellerEligibility(true);
    getDocs(query(collection(db, 'suborders'), where('customerId', '==', user.uid)))
      .then((snap) => {
        if (!active) return;
        const allUserSuborders = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Suborder, 'id'>),
        }));
        const eligible = getVerifiedSellerSuborders(allUserSuborders, user.uid, product.sellerId).sort(
          (a, b) => sortTimestampMs(b.createdAt) - sortTimestampMs(a.createdAt)
        );
        setVerifiedSellerSuborders(eligible);
      })
      .catch(() => {
        if (active) setVerifiedSellerSuborders([]);
      })
      .finally(() => {
        if (active) setCheckingSellerEligibility(false);
      });

    return () => {
      active = false;
    };
  }, [user?.uid, user?.emailVerified, product?.sellerId]);

  const sellerRatingSummary = useMemo(
    () => computeSellerRatingSummary(sellerReviews),
    [sellerReviews]
  );

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    return products.filter((p) => p.id !== product.id && p.categoryId === product.categoryId).slice(0, 4);
  }, [products, product]);

  const frequentlyBought = useMemo(() => {
    if (!product) return [];
    return products.filter((p) => p.id !== product.id && p.categoryId !== product.categoryId).slice(0, 4);
  }, [products, product]);

  if (!product) {
    return (
      <div className="px-4 py-12 text-center">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-8 max-w-md mx-auto space-y-3 shadow-xs dark:shadow-none">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Product Not Found</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">This item may have been removed or is currently unavailable.</p>
          <Link to="/shop" className="inline-block px-4 py-2 bg-[#1DB954] text-black text-[13px] font-bold rounded-[6px]">
            Browse Products
          </Link>
        </div>
      </div>
    );
  }

  const variationSummary = Object.entries(selectedVariations)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');

  const discount =
    product.discountPercent ||
    (product.originalPriceKES && product.originalPriceKES > product.priceKES
      ? Math.round(((product.originalPriceKES - product.priceKES) / product.originalPriceKES) * 100)
      : 0);

  const estimatedDeliveryDays = deliveryCounty === 'Nairobi' || deliveryCounty === 'Kiambu' ? '1–2 business days' : '2–4 business days';
  const isSaved = wishlistIds.has(product.id);

  const handleBuyNow = async () => {
    await addToCart(product, quantity, variationSummary);
    navigate('/cart');
  };

  const handleMessageSeller = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    if (!user.emailVerified) {
      showToast('Please verify your email address before messaging sellers', 'error');
      return;
    }
    try {
      const existingQ = query(
        collection(db, 'conversations'),
        where('buyerId', '==', user.uid),
        where('sellerId', '==', product.sellerId)
      );
      const snap = await getDocs(existingQ);
      let convId = snap.docs[0]?.id;
      if (!convId) {
        const created = await addDoc(collection(db, 'conversations'), {
          buyerId: user.uid,
          buyerName: 'Customer',
          sellerId: product.sellerId,
          sellerName: product.sellerName,
          productId: product.id,
          productName: product.name,
          lastMessage: `Inquiry about ${product.name}`,
          blocked: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        convId = created.id;
      }
      navigate(`/account?tab=messages&conv=${convId}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'conversations');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    if (!user.emailVerified) {
      showToast('Verify your email to submit a review', 'error');
      return;
    }
    if (newComment.trim().length < 3) return;
    const ok = await confirmAction({
      title: 'Publish Product Review?',
      message: `Submit your ${newRating}-star review for "${product.name}"?`,
      confirmLabel: 'Submit Review',
    });
    if (!ok) return;
    setSubmittingReview(true);
    try {
      const ordersSnap = await getDocs(
        query(collection(db, 'suborders'), where('customerId', '==', user.uid))
      );
      const hasPurchased = ordersSnap.docs.some((d) =>
        (d.data().items as Array<{ productId: string }>).some((item) => item.productId === product.id)
      );

      await addDoc(collection(db, 'reviews'), {
        productId: product.id,
        userId: user.uid,
        userName: hasPurchased ? 'Verified Buyer' : 'adBay Shopper',
        rating: newRating,
        comment: newComment.trim().slice(0, 1400),
        verifiedPurchase: hasPurchased,
        reported: false,
        status: 'published',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewComment('');
      showToast('Thank you! Your review has been published.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reviews');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleReportReview = async (reviewId: string) => {
    if (!user) {
      navigate('/auth');
      return;
    }
    const ok = await confirmAction({
      title: 'Report Review?',
      message: 'Flag this product review for moderator inspection?',
      confirmLabel: 'Report Review',
      destructive: true,
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'reviews', reviewId), {
        reported: true,
        updatedAt: serverTimestamp(),
      });
      showToast('Review flagged for moderation', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
    }
  };

  return (
    <div className="px-3 sm:px-5 py-3 space-y-4">
      <SeoHead
        title={`${product.name} | Buy on adBay`}
        description={product.description.slice(0, 155)}
        canonicalPath={`/product/${product.slug}`}
        product={product}
      />

      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="text-[12px] text-slate-500 dark:text-[#B3B3B3] flex items-center gap-1.5 flex-wrap">
        <Link to="/" className="hover:text-[#15803D] dark:hover:text-[#1DB954]">Home</Link>
        <span>/</span>
        {category && (
          <>
            <Link to={`/category/${category.slug}`} className="hover:text-[#15803D] dark:hover:text-[#1DB954]">
              {category.name}
            </Link>
            <span>/</span>
          </>
        )}
        <span className="text-slate-900 dark:text-white font-normal truncate max-w-xs">{product.name}</span>
      </nav>

      {/* Main Contiguous Product Module */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start shadow-xs dark:shadow-none">
        {/* Left: Image Gallery */}
        <div className="lg:col-span-5 space-y-3">
          <div className="aspect-[4/3] bg-slate-100 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 flex items-center justify-center overflow-hidden">
            <img
              src={product.images[activeImgIdx] || product.images[0]}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          {product.images.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto">
              {product.images.map((img, idx) => (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => setActiveImgIdx(idx)}
                  className={`w-16 h-16 rounded-[6px] border p-1 bg-slate-100 dark:bg-[#242424] shrink-0 transition-colors ${
                    activeImgIdx === idx ? 'border-[#1DB954] ring-1 ring-[#1DB954]' : 'border-slate-200 dark:border-white/10 hover:border-slate-400 dark:hover:border-white/30'
                  }`}
                >
                  <img src={img} alt="" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Center: Details & Purchase Module */}
        <div className="lg:col-span-4 space-y-4">
          <div>
            <div className="flex items-center gap-2 text-[12px] text-slate-500 dark:text-[#B3B3B3] mb-1">
              <span>{product.brand || 'Generic'}</span>
              <span>·</span>
              <span>SKU: <span className="font-mono text-slate-800 dark:text-white/80">{product.sku}</span></span>
              <span>·</span>
              <span className="capitalize">{product.condition}</span>
            </div>
            <h1 className="text-lg sm:text-xl font-normal text-slate-900 dark:text-white leading-snug">{product.name}</h1>
            <div className="flex items-center gap-2 mt-2 text-[12.5px] flex-wrap">
              <StarRating rating={product.ratingAvg ?? 4.8} size="sm" showScore />
              <span className="text-slate-300 dark:text-white/20">|</span>
              <span className="text-slate-600 dark:text-[#B3B3B3]">{reviews.length || product.reviewCount || 0} reviews</span>
            </div>
          </div>

          <div className="py-3 border-y border-slate-200 dark:border-white/10">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {formatKES(product.priceKES)}
              </span>
              {product.originalPriceKES && product.originalPriceKES > product.priceKES && (
                <span className="text-[14px] text-slate-400 dark:text-[#B3B3B3] line-through tabular-nums">
                  {formatKES(product.originalPriceKES)}
                </span>
              )}
              {discount > 0 && (
                <span className="px-2 py-0.5 rounded bg-[#EA580C] text-white text-[11px] font-bold">
                  Save {discount}%
                </span>
              )}
            </div>
            {(() => {
              const stockStatus = getStockStatusLabel(product.stock);
              return (
                <p
                  className={`text-[12px] mt-1.5 ${
                    stockStatus.isOutOfStock
                      ? 'font-medium text-red-600 dark:text-red-400'
                      : stockStatus.isLowStock
                        ? 'font-semibold text-amber-600 dark:text-[#F59E0B]'
                        : 'font-medium text-[#15803D] dark:text-[#1DB954]'
                  }`}
                >
                  {stockStatus.isOutOfStock ? 'Currently Out of Stock' : stockStatus.label}
                </p>
              );
            })()}
          </div>

          {/* Variations */}
          {product.variations && product.variations.length > 0 && (
            <div className="space-y-3">
              {product.variations.map((v) => (
                <div key={v.name}>
                  <p className="text-[12px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1.5">
                    {v.name}: <span className="text-slate-900 dark:text-white">{selectedVariations[v.name]}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {v.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setSelectedVariations((prev) => ({ ...prev, [v.name]: opt }))}
                        className={`px-3 py-1.5 text-[12px] rounded-[6px] border font-semibold transition-colors ${
                          selectedVariations[v.name] === opt
                            ? 'border-[#1DB954] bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954]'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Quantity & Actions */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center gap-3">
              <span className="text-[12.5px] font-semibold text-slate-600 dark:text-[#B3B3B3]">Quantity:</span>
              <div className="inline-flex items-center border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] rounded-[6px]">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="p-2 text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-[#2A2A2A] rounded-l-[6px]"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-4 text-[13px] font-semibold text-slate-900 dark:text-white tabular-nums">{quantity}</span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(product.stock || 99, q + 1))}
                  className="p-2 text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-[#2A2A2A] rounded-r-[6px]"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={() => addToCart(product, quantity, variationSummary)}
                className="py-2.5 px-4 bg-transparent hover:bg-[#171717] hover:text-white border border-[#171717] dark:border-white/75 dark:text-white dark:hover:bg-white dark:hover:text-[#171717] disabled:opacity-40 text-[#171717] text-[13px] font-bold rounded-[6px] flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Add to Cart</span>
              </button>
              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={handleBuyNow}
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] border border-slate-300 dark:border-white/15 disabled:opacity-40 text-slate-900 dark:text-white text-[13px] font-bold rounded-[6px] transition-colors whitespace-nowrap"
              >
                Buy Now
              </button>
            </div>

            <div className="flex items-center gap-4 pt-1 text-[12.5px]">
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                className={`inline-flex items-center gap-1.5 font-medium ${
                  isSaved ? 'text-[#15803D] dark:text-[#1DB954]' : 'text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
                <span>{isSaved ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
              </button>
              <ShareMenu
                title={product.name}
                onCopySuccess={() => showToast('Product link copied to clipboard')}
                onCopyError={() => showToast('Share link ready in browser address bar', 'info')}
              />
            </div>
          </div>
        </div>

        {/* Right: Delivery & Seller Information */}
        <div className="lg:col-span-3 space-y-3">
          <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-900 dark:text-white">Delivery Estimate &amp; Returns</p>
              <span className="text-[10.5px] font-semibold text-[#15803D] dark:text-[#1DB954]">
                Selected at Checkout
              </span>
            </div>
            <div>
              <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Choose Delivery County</label>
              <select
                value={deliveryCounty}
                onChange={(e) => {
                  const nextCounty = e.target.value;
                  const nextTowns = getTownsForCounty(nextCounty, approvedStations);
                  const nextTown = nextTowns[0] || '';
                  setDeliveryCounty(nextCounty);
                  setDeliveryTown(nextTown);
                  persistDeliveryPreference(nextCounty, nextTown);
                }}
                className="w-full h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12.5px] focus:outline-none focus:border-[#1DB954]"
              >
                {DELIVERY_COUNTIES.filter((c) => c !== 'Nationwide').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Choose Town / Area</label>
              <select
                value={deliveryTown}
                onChange={(e) => {
                  const nextTown = e.target.value;
                  setDeliveryTown(nextTown);
                  persistDeliveryPreference(deliveryCounty, nextTown);
                }}
                className="w-full h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12.5px] focus:outline-none focus:border-[#1DB954]"
              >
                {countyTowns.map((t) => {
                  const count = filterPickupStationsByTown(approvedStations, deliveryCounty, t).length;
                  return (
                    <option key={t} value={t}>
                      {t}
                      {count > 0 ? ` (${count} ${count === 1 ? 'station' : 'stations'})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954] shrink-0" />
                  <span>Pick Up Stations{deliveryTown ? ` · ${deliveryTown}` : ''}</span>
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-[#B3B3B3]">
                  {townPickupStations.length} available
                </span>
              </div>

              {townPickupStations.length === 0 ? (
                <div className="space-y-1.5 text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                  <p>
                    No pickup station in {deliveryTown || deliveryCounty} yet — doorstep delivery is available.
                  </p>
                  {countyPickupTowns.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="text-[11px] text-slate-500 dark:text-[#8E8E8E]">Nearby in {deliveryCounty}:</span>
                      {countyPickupTowns.slice(0, 4).map((altTown) => (
                        <button
                          key={altTown}
                          type="button"
                          onClick={() => {
                            setDeliveryTown(altTown);
                            persistDeliveryPreference(deliveryCounty, altTown);
                          }}
                          className="px-1.5 py-0.5 rounded-[4px] bg-slate-100 hover:bg-[#1DB954]/15 dark:bg-[#242424] text-[#15803D] dark:text-[#1DB954] text-[11px] font-semibold transition-colors"
                        >
                          {altTown}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto dark-scrollbar pr-0.5">
                  {townPickupStations.map((pt) => {
                    const selected = selectedStationId === pt.id;
                    return (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => {
                          setSelectedStationId(pt.id);
                          persistDeliveryPreference(deliveryCounty, deliveryTown, pt.id);
                        }}
                        className={`w-full text-left p-2 rounded-[5px] border transition-colors ${
                          selected
                            ? 'border-[#1DB954] bg-[#1DB954]/10'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] hover:border-slate-300 dark:hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-[12px] text-slate-900 dark:text-white leading-snug">
                            {pt.name}
                          </span>
                          <span className="font-bold text-[11.5px] text-[#15803D] dark:text-[#1DB954] shrink-0 tabular-nums">
                            {formatKES(pt.feeKES)}
                          </span>
                        </div>
                        {pt.areaNote && (
                          <p className="text-[11px] text-slate-600 dark:text-[#B3B3B3] mt-0.5 leading-snug">
                            {pt.areaNote}
                          </p>
                        )}
                        <p className="text-[10.5px] text-slate-500 dark:text-[#8E8E8E] mt-0.5">
                          {pt.operatingHours || 'Mon–Sat 8:00 AM – 6:00 PM'}
                          {pt.companyName ? ` · ${pt.companyName}` : ' · adBay Station'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="flex items-start gap-2">
              <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Home Delivery{' '}
                  {formatKES(
                    typeof product.deliveryFeeKES === 'number' && product.deliveryFeeKES > 0
                      ? product.deliveryFeeKES
                      : 250
                  )}
                </p>
                <p className="text-slate-600 dark:text-[#B3B3B3]">Estimated arrival in {estimatedDeliveryDays}</p>
              </div>
            </div>
            {Array.isArray(product.handlingTags) && product.handlingTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {product.handlingTags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded-[4px] bg-amber-50 dark:bg-[#F59E0B]/15 text-amber-800 dark:text-[#FBBF24] border border-amber-200 dark:border-[#F59E0B]/30 text-[10.5px] font-bold uppercase"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">7-Day Return Policy</p>
                <p className="text-slate-600 dark:text-[#B3B3B3]">Protected M-Pesa &amp; Mastercard / card payments</p>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-2.5 text-[12.5px]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] font-semibold">Sold By</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {product.sellerVerified && (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#15803D] dark:text-[#1DB954]">
                    <BadgeCheck className="w-3.5 h-3.5" />
                    Verified Seller
                  </span>
                )}
                {(store?.isOfficial || matchingBrand?.isOfficial) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30">
                    <Award className="w-3 h-3" />
                    Official
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              {store?.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt={product.sellerName}
                  className="w-9 h-9 rounded-[6px] object-cover border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-[6px] bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] flex items-center justify-center shrink-0">
                  <StoreIcon className="w-4 h-4" />
                </div>
              )}
              <div>
                <Link
                  to={`/shop?seller=${encodeURIComponent(product.sellerId)}`}
                  className="font-bold text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#1DB954]"
                >
                  {product.sellerName}
                </Link>
                <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
                  <StarRating
                    rating={sellerRatingSummary.totalCount > 0 ? sellerRatingSummary.average : (store?.ratingAvg ?? 4.8)}
                    size="xs"
                    showScore
                  />
                  <span className="tabular-nums">
                    {sellerRatingSummary.totalCount > 0
                      ? `(${sellerRatingSummary.totalCount} seller ${
                          sellerRatingSummary.totalCount === 1 ? 'review' : 'reviews'
                        })`
                      : 'Store Rating'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <a
                    href="#seller-reviews"
                    className="font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
                  >
                    {verifiedSellerSuborders.length > 0 ? 'Rate Seller' : 'Seller Reviews'}
                  </a>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleMessageSeller}
              className="w-full py-2 px-3 border border-[#15803D] dark:border-[#1DB954] text-[#15803D] dark:text-[#1DB954] hover:bg-[#1DB954]/10 font-semibold rounded-[6px] flex items-center justify-center gap-1.5 text-[12.5px]"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Message Seller</span>
            </button>
          </div>
        </div>
      </div>

      {/* Description & Specifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <section className="lg:col-span-7 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 sm:p-4 space-y-2.5 shadow-xs dark:shadow-none">
          <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Product Description</h2>
          <p className="text-[13.5px] text-slate-600 dark:text-[#B3B3B3] leading-relaxed whitespace-pre-line">{product.description}</p>
          {product.shippingInfo && (
            <div className="pt-2 border-t border-slate-200 dark:border-white/10 text-[12.5px] text-slate-600 dark:text-[#B3B3B3] flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0" />
              <span>{product.shippingInfo}</span>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 sm:p-4 space-y-2.5 shadow-xs dark:shadow-none">
          <h2 className="text-[15px] font-bold text-slate-900 dark:text-white">Specifications</h2>
          {(() => {
            const combinedSpecs: Record<string, string> = {
              ...(product.categoryAttributes || {}),
              ...(product.specs || {}),
            };
            const formattedWeight = formatProductWeight(
              product.weightValue,
              product.weightUnit,
              product.weightKg
            );
            if (formattedWeight && !combinedSpecs['Weight']) {
              combinedSpecs['Weight / Net Content'] = formattedWeight;
            }
            if (product.dimensionsCm && !combinedSpecs['Dimensions']) {
              combinedSpecs['Dimensions'] = product.dimensionsCm;
            }
            if (product.brand && !combinedSpecs['Brand']) {
              combinedSpecs['Brand'] = product.brand;
            }
            const entries = Object.entries(combinedSpecs);
            return entries.length > 0 ? (
              <dl className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
                {entries.map(([key, val]) => (
                  <div key={key} className="py-2 flex justify-between gap-4">
                    <dt className="text-slate-600 dark:text-[#B3B3B3]">{key}</dt>
                    <dd className="font-medium text-slate-900 dark:text-white text-right">{val}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">Standard retail manufacturer specifications included.</p>
            );
          })()}
        </section>
      </div>

      {/* Customer Reviews */}
      <section className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 sm:p-5 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Customer Reviews</h2>
          <div className="inline-flex items-center gap-2 text-[12.5px] text-slate-600 dark:text-[#B3B3B3] tabular-nums">
            <StarRating rating={product.ratingAvg ?? 4.8} size="xs" />
            <span>Average {(product.ratingAvg ?? 4.8).toFixed(1)} out of 5</span>
          </div>
        </div>

        <form onSubmit={handleSubmitReview} className="border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 bg-slate-50 dark:bg-[#242424] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-slate-900 dark:text-white">Write a Review</span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setNewRating(star)}
                  className="p-0.5"
                  aria-label={`Rate ${star} stars`}
                >
                  <Star
                    className={`w-4 h-4 ${star <= newRating ? 'text-amber-500 dark:text-[#F59E0B] fill-current' : 'text-slate-300 dark:text-[#525252]'}`}
                  />
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={2}
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder={user ? 'Share your experience with this product...' : 'Sign in to leave a product review'}
            className="w-full p-2.5 text-[13px] border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]"
          />
          <button
            type="submit"
            disabled={submittingReview || !newComment.trim()}
            className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-40 text-black text-[12.5px] font-bold rounded-[6px]"
          >
            {submittingReview ? 'Submitting...' : 'Submit Review'}
          </button>
        </form>

        {reviews.length === 0 ? (
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">No written reviews yet for this product. Be the first to review it.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {reviews.map((rev) => (
              <div key={rev.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[12.5px]">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {rev.verifiedPurchase ? 'Verified Buyer' : 'adBay Shopper'}
                    </span>
                    {rev.verifiedPurchase && (
                      <span className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[#15803D] dark:text-[#1DB954]">
                        <Check className="w-3.5 h-3.5" />
                        Verified Purchase
                      </span>
                    )}
                    <span className="text-slate-300 dark:text-white/20">·</span>
                    <span className="text-slate-500 dark:text-[#B3B3B3] text-[11.5px]">{formatTimestamp(rev.createdAt)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleReportReview(rev.id)}
                    className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] hover:text-red-600 dark:hover:text-red-400 inline-flex items-center gap-1"
                  >
                    <Flag className="w-3 h-3" />
                    <span>Report</span>
                  </button>
                </div>
                <div>
                  <StarRating rating={rev.rating} size="xs" />
                </div>
                <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">{rev.comment}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Verified-Buyer Seller Ratings & Reviews */}
      <SellerReviewsSection
        sellerId={product.sellerId}
        sellerName={product.sellerName}
        store={store}
        productId={product.id}
        sellerVerified={product.sellerVerified}
        sellerReviews={sellerReviews}
        user={user}
        verifiedSuborders={verifiedSellerSuborders}
        checkingEligibility={checkingSellerEligibility}
        onRequireAuth={() => navigate('/auth')}
        showToast={showToast}
      />

      {/* Related & Frequently Bought Together */}
      {relatedProducts.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[15px] sm:text-[17px] font-bold text-slate-900 dark:text-white">Related Products</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 items-stretch">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {frequentlyBought.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[15px] sm:text-[17px] font-bold text-slate-900 dark:text-white">Frequently Bought Together</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 items-stretch">
            {frequentlyBought.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
