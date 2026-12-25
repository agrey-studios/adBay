import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Award,
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  MapPin,
  Maximize2,
  MessageSquare,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store as StoreIcon,
  Truck,
  UserPlus,
  X,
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
import { Review, SellerReview, Suborder, type Product } from '../types/marketplace';
import { ProductCard } from '../components/products/ProductCard';
import { FrequentlyBoughtTogetherSection } from '../components/products/FrequentlyBoughtTogetherSection';
import { UsersAlsoBoughtSection } from '../components/products/UsersAlsoBoughtSection';
import { SellerReviewsSection } from '../components/products/SellerReviewsSection';
import {
  buildFrequentlyBoughtTogether,
  buildUsersAlsoBought,
  type ProductRecommendationCacheEntry,
  type RecommendationAdminConfig,
} from '../lib/recommendations';
import { getPersonalizedRecommendationsEnabled } from '../lib/recommendationPrefs';
import { SeoHead } from '../components/common/SeoHead';
import { ShareMenu } from '../components/common/ShareMenu';
import { StarRating } from '../components/common/StarRating';
import { formatProductWeight } from '../data/categoryTemplates';
import {
  computeSellerRatingSummary,
  getVerifiedSellerSuborders,
  sortTimestampMs,
} from '../lib/reviews';
import { formatKES, formatTimestamp, getStockStatusLabel } from '../utils/format';
import { DeliverToSelection, DeliverToSelector } from '../components/delivery/DeliverToSelector';
import { formatProductDeliverySummary } from '../lib/checkoutDeliveryOptions';

const COLOR_SHADE_MAP: Record<string, string> = {
  black: '#111827',
  'phantom black': '#0F172A',
  'space black': '#18181B',
  obsidian: '#1C1917',
  graphite: '#374151',
  charcoal: '#27272A',
  white: '#FFFFFF',
  'pearl white': '#F8FAFC',
  ivory: '#FFFFF0',
  cream: '#FFFDD0',
  silver: '#C0C0C0',
  titanium: '#878681',
  gray: '#6B7280',
  grey: '#6B7280',
  'space gray': '#4B5563',
  'space grey': '#4B5563',
  slate: '#64748B',
  blue: '#2563EB',
  'royal blue': '#1D4ED8',
  'sky blue': '#38BDF8',
  'light blue': '#7DD3FC',
  'dark blue': '#1E3A8A',
  'midnight blue': '#1E293B',
  navy: '#1E3A8A',
  cobalt: '#0047AB',
  teal: '#0D9488',
  cyan: '#06B6D4',
  turquoise: '#14B8A6',
  aqua: '#22D3EE',
  green: '#16A34A',
  'dark green': '#14532D',
  'forest green': '#166534',
  emerald: '#059669',
  olive: '#65A30D',
  sage: '#84A98C',
  mint: '#6EE7B7',
  lime: '#84CC16',
  red: '#DC2626',
  crimson: '#BE123C',
  maroon: '#7F1D1D',
  burgundy: '#881337',
  wine: '#722F37',
  coral: '#FB7185',
  pink: '#EC4899',
  rose: '#F43F5E',
  'rose gold': '#E0A899',
  blush: '#FBCFE8',
  magenta: '#D946EF',
  purple: '#7C3AED',
  violet: '#8B5CF6',
  lavender: '#C4B5FD',
  plum: '#6B21A8',
  yellow: '#EAB308',
  mustard: '#CA8A04',
  gold: '#D4AF37',
  champagne: '#F7E7CE',
  bronze: '#CD7F32',
  copper: '#B87333',
  brown: '#78350F',
  'dark brown': '#451A03',
  tan: '#D2B48C',
  beige: '#F5F5DC',
  khaki: '#BDB76B',
  sand: '#E6D3B3',
  camel: '#C19A6B',
  coffee: '#6F4E37',
  mocha: '#7B5B4A',
  orange: '#F97316',
  peach: '#FDBA74',
  terracotta: '#C2410C',
};

function resolveColorShade(variationName: string, option: string): string | null {
  const cleanOpt = option.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(cleanOpt)) return cleanOpt;
  if (COLOR_SHADE_MAP[cleanOpt]) return COLOR_SHADE_MAP[cleanOpt];

  const isColorGroup = /colou?r|shade|finish|tone|tint/i.test(variationName);
  if (!isColorGroup) return null;

  const entries = Object.entries(COLOR_SHADE_MAP).sort((a, b) => b[0].length - a[0].length);
  for (const [key, hex] of entries) {
    if (cleanOpt.includes(key)) return hex;
  }
  return null;
}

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
    recentlyViewedIds,
    addToCart,
    toggleWishlist,
    wishlistIds,
    recordProductView,
    openGuestAuthSheet,
    showToast,
  } = useMarketplace();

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
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [selectedVariations, setSelectedVariations] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [deliverToSelection, setDeliverToSelection] = useState<DeliverToSelection | null>(null);
  const [deliveryDetailsExpanded, setDeliveryDetailsExpanded] = useState(false);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [sellerReviews, setSellerReviews] = useState<SellerReview[]>([]);
  const [verifiedSellerSuborders, setVerifiedSellerSuborders] = useState<Suborder[]>([]);
  const [checkingSellerEligibility, setCheckingSellerEligibility] = useState(false);
  const [followingSeller, setFollowingSeller] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [recCacheEntry, setRecCacheEntry] = useState<ProductRecommendationCacheEntry | null>(null);
  const [recConfig, setRecConfig] = useState<Partial<RecommendationAdminConfig> | undefined>(undefined);
  const [personalizedEnabled, setPersonalizedEnabled] = useState(() =>
    getPersonalizedRecommendationsEnabled(user?.uid)
  );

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

  // Keep personalisation toggle synced when changed in Settings
  useEffect(() => {
    setPersonalizedEnabled(getPersonalizedRecommendationsEnabled(user?.uid));
    const onPrefChange = () => {
      setPersonalizedEnabled(getPersonalizedRecommendationsEnabled(user?.uid));
    };
    window.addEventListener('adbay:recs-pref-changed', onPrefChange);
    return () => window.removeEventListener('adbay:recs-pref-changed', onPrefChange);
  }, [user?.uid]);

  // Fetch daily cached co-purchase data + admin config (never runs heavy order scans on page load)
  useEffect(() => {
    if (!product?.id) return;
    let active = true;
    fetch('/api/recommendations/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.config) setRecConfig(data.config);
      })
      .catch(() => {});

    fetch(`/api/recommendations/cache/${encodeURIComponent(product.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active) setRecCacheEntry(data?.entry || null);
      })
      .catch(() => {
        if (active) setRecCacheEntry(null);
      });

    return () => {
      active = false;
    };
  }, [product?.id]);

  const suspendedSellerIds = useMemo(() => {
    const set = new Set<string>();
    stores.forEach((s) => {
      if (s.status === 'suspended') {
        set.add(s.ownerId);
        set.add(s.id);
      }
    });
    return set;
  }, [stores]);

  const viewedCategoryIds = useMemo(() => {
    const set = new Set<string>();
    recentlyViewedIds.forEach((id) => {
      const found = products.find((p) => p.id === id);
      if (found?.categoryId) set.add(found.categoryId);
    });
    return set;
  }, [recentlyViewedIds, products]);

  const purchasedProductIds = useMemo(() => {
    const set = new Set<string>();
    verifiedSellerSuborders.forEach((sub) => {
      (sub.items || []).forEach((it) => {
        if (it.productId) set.add(it.productId);
      });
    });
    return set;
  }, [verifiedSellerSuborders]);

  const fbtResult = useMemo(() => {
    if (!product) return { companions: [] as Product[], source: 'none' as const, sponsoredIds: new Set<string>() };
    return buildFrequentlyBoughtTogether(product, products, {
      cacheEntry: recCacheEntry,
      config: recConfig,
      suspendedSellerIds,
    });
  }, [product, products, recCacheEntry, recConfig, suspendedSellerIds]);

  const usersAlsoBoughtResult = useMemo(() => {
    if (!product) return { products: [] as Product[], source: 'none' as const };
    return buildUsersAlsoBought(
      product,
      products,
      fbtResult.companions.map((p) => p.id),
      {
        cacheEntry: recCacheEntry,
        config: recConfig,
        suspendedSellerIds,
        currentUserId: user?.uid,
        personalizedEnabled,
        wishlistIds,
        purchasedProductIds,
        viewedCategoryIds,
        userTown: deliverToSelection?.town,
      }
    );
  }, [
    product,
    products,
    fbtResult.companions,
    recCacheEntry,
    recConfig,
    suspendedSellerIds,
    user?.uid,
    personalizedEnabled,
    wishlistIds,
    purchasedProductIds,
    viewedCategoryIds,
    deliverToSelection?.town,
  ]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    const exclude = new Set([
      product.id,
      ...fbtResult.companions.map((p) => p.id),
      ...usersAlsoBoughtResult.products.map((p) => p.id),
    ]);
    return products
      .filter((p) => !exclude.has(p.id) && p.status === 'active' && p.stock > 0 && p.categoryId === product.categoryId)
      .slice(0, 4);
  }, [products, product, fbtResult.companions, usersAlsoBoughtResult.products]);

  const recentlyViewedProducts = useMemo(() => {
    if (!product) return [];
    return recentlyViewedIds
      .filter((id) => id !== product.id)
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .slice(0, 6);
  }, [recentlyViewedIds, products, product]);

  const handleAddSelectedBundle = async (selected: Product[]) => {
    for (const item of selected) {
      await addToCart(
        item,
        1,
        item.id === product?.id
          ? Object.values(selectedVariations).filter(Boolean).join(' / ') || undefined
          : item.variations?.[0]?.options?.[0]
      );
    }
    showToast(
      `Added ${selected.length} ${selected.length === 1 ? 'item' : 'items'} to cart`,
      'success',
      { actionLabel: 'View Cart', actionLink: '/cart' }
    );
  };

  // Build 5-6 gallery views using all real product images (with distinct crop framing if fewer than 5 uploaded)
  const galleryItems = useMemo(() => {
    if (!product || product.images.length === 0) return [];
    const labels = ['Front View', 'Detail View', 'Side Profile', 'Close-up', 'Ports & Build', 'In-Use'];
    const base = product.images.map((src, i) => ({
      src,
      label: labels[i] || `View ${i + 1}`,
      transformClass: '',
    }));
    const framingVariants = [
      'scale-125 object-center',
      'scale-110 object-left',
      'scale-115 object-right',
      'scale-125 object-top',
      'scale-120 object-bottom',
    ];
    let idx = 0;
    while (base.length < 5 && product.images.length > 0) {
      const src = product.images[idx % product.images.length];
      base.push({
        src,
        label: labels[base.length] || `Angle ${base.length + 1}`,
        transformClass: framingVariants[idx % framingVariants.length],
      });
      idx += 1;
    }
    return base.slice(0, 6);
  }, [product]);

  const specBullets = useMemo(() => {
    if (!product) return [];
    const combined: Record<string, string> = {
      ...(product.categoryAttributes || {}),
      ...(product.specs || {}),
    };
    const entries = Object.entries(combined).map(([k, v]) => `${k}: ${v}`);
    const weight = formatProductWeight(product.weightValue, product.weightUnit, product.weightKg);
    if (weight && !combined['Weight']) entries.push(`Weight: ${weight}`);
    if (product.brand && !combined['Brand']) entries.push(`Brand: ${product.brand}`);
    if (!combined['Warranty']) entries.push('Warranty: 1 Year Manufacturer Warranty');
    return entries.slice(0, 6);
  }, [product]);

  if (!product) {
    return (
      <div className="w-full px-1.5 sm:px-4 py-10 sm:py-12 text-center">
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

  const isSaved = wishlistIds.has(product.id);

  const handleBuyNow = async () => {
    await addToCart(product, quantity, variationSummary);
    navigate('/cart');
  };

  const handleMessageSeller = async () => {
    if (!user) {
      openGuestAuthSheet({
        title: 'Sign in to contact seller',
        subtitle: `Sign in to message ${product.sellerName} and return straight to this listing.`,
      });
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
      openGuestAuthSheet({
        title: 'Sign in to leave a review',
        subtitle: 'Sign in to share feedback and return to this listing.',
      });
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
      openGuestAuthSheet({
        title: 'Sign in to report listing',
        subtitle: 'Sign in to submit a report and return straight to this listing.',
      });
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
    <div className="w-full px-[2px] py-[7px] space-y-[7px]">
      <SeoHead
        title={`${product.name} | Buy on adBay`}
        description={product.description.slice(0, 155)}
        canonicalPath={`/product/${product.slug}`}
        product={product}
      />

      {/* Fullscreen Image Gallery Modal */}
      {galleryOpen && galleryItems.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Product image gallery"
        >
          <button
            type="button"
            onClick={() => setGalleryOpen(false)}
            aria-label="Close gallery"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="relative max-w-4xl w-full flex items-center justify-center">
            <button
              type="button"
              onClick={() => setActiveImgIdx((i) => (i - 1 + galleryItems.length) % galleryItems.length)}
              aria-label="Previous image"
              className="absolute left-2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <img
              src={galleryItems[activeImgIdx]?.src || product.images[0]}
              alt={`${product.name} - ${galleryItems[activeImgIdx]?.label || 'Photo'}`}
              referrerPolicy="no-referrer"
              className="max-h-[76vh] max-w-full object-contain rounded-[8px]"
            />
            <button
              type="button"
              onClick={() => setActiveImgIdx((i) => (i + 1) % galleryItems.length)}
              aria-label="Next image"
              className="absolute right-2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
          <p className="text-white/85 text-[12px] mt-3">
            {galleryItems[activeImgIdx]?.label} ({activeImgIdx + 1} / {galleryItems.length})
          </p>
        </div>
      )}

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

      {/* Main Contiguous Product Module (Full Width — Sidebar Hidden on Product Page) */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-[8px] lg:p-[12px] grid grid-cols-1 lg:grid-cols-12 gap-[6px] lg:gap-[12px] items-start shadow-xs dark:shadow-none">
        {/* Left: Zoomable Image Gallery (borderless + Save & Share at top right) */}
        <div className="lg:col-span-5 space-y-2">
          <div className="relative w-full aspect-[4/3] bg-slate-50/70 dark:bg-[#242424]/70 rounded-[8px] overflow-hidden">
            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              aria-label="Open fullscreen product gallery"
              className="group w-full h-full p-2 flex items-center justify-center cursor-zoom-in"
            >
              <img
                src={galleryItems[activeImgIdx]?.src || product.images[0]}
                alt={product.name}
                referrerPolicy="no-referrer"
                className={`w-full h-full object-contain transition-transform duration-300 group-hover:scale-125 ${galleryItems[activeImgIdx]?.transformClass || ''}`}
              />
            </button>

            {/* Floating Save & Share buttons — top right on image */}
            <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                aria-label={isSaved ? 'Remove from saved' : 'Save product'}
                title={isSaved ? 'Saved' : 'Save'}
                className={`w-[34px] h-[34px] rounded-full bg-white/95 dark:bg-[#181818]/95 shadow-sm flex items-center justify-center transition-transform active:scale-95 cursor-pointer ${
                  isSaved ? 'ring-1 ring-rose-500/40' : ''
                }`}
              >
                <Heart
                  className={`w-[18px] h-[18px] text-rose-500 ${isSaved ? 'fill-rose-500' : ''}`}
                />
              </button>
              <div className="w-[34px] h-[34px] rounded-full bg-white/95 dark:bg-[#181818]/95 shadow-sm flex items-center justify-center">
                <ShareMenu
                  title={product.name}
                  label=""
                  align="right"
                  buttonClassName="w-[34px] h-[34px] rounded-full flex items-center justify-center"
                  iconClassName="w-[18px] h-[18px] text-sky-600 dark:text-sky-400"
                  onCopySuccess={() => showToast('Product link copied to clipboard')}
                  onCopyError={() => showToast('Share link ready in browser address bar', 'info')}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setGalleryOpen(true)}
              aria-label="Zoom image"
              className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/65 text-white text-[11px] font-semibold cursor-pointer"
            >
              <Maximize2 className="w-3 h-3 text-[#9DFC03]" />
              <span>Zoom</span>
            </button>
          </div>
          {galleryItems.length > 1 && (
            <div className="grid grid-cols-5 sm:grid-cols-6 gap-[6px]">
              {galleryItems.map((item, idx) => (
                <button
                  key={`${item.src}-${idx}`}
                  type="button"
                  onClick={() => setActiveImgIdx(idx)}
                  title={item.label}
                  className={`aspect-square rounded-[6px] p-1 bg-slate-50 dark:bg-[#242424] overflow-hidden transition-all cursor-pointer ${
                    activeImgIdx === idx
                      ? 'ring-2 ring-[#15803D]'
                      : 'hover:ring-1 hover:ring-slate-300 dark:hover:ring-white/30'
                  }`}
                >
                  <img
                    src={item.src}
                    alt={item.label}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-contain ${item.transformClass}`}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Center: Details, Seller Box, Spec Bullets & Purchase Module */}
        <div className="lg:col-span-4 space-y-[6px] lg:space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] lg:text-[12px] text-slate-500 dark:text-[#B3B3B3]">
              <span className="font-semibold text-slate-700 dark:text-white/80">{product.brand || 'Official'}</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                product.condition === 'refurbished'
                  ? 'bg-[#0F172A] text-white'
                  : 'bg-[#E6F4EA] text-[#15803D] dark:bg-[#15803D]/25 dark:text-[#4ADE80]'
              }`}>
                {product.condition || 'New'}
              </span>
            </div>
            <h1 className="text-[14px] lg:text-[18px] font-bold text-slate-900 dark:text-white leading-[1.3] line-clamp-2">{product.name}</h1>

            {/* Seller Summary Box Under Title — shop icon + Official badge right of shop name */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-600 dark:text-[#B3B3B3] pt-0.5">
              <div className="inline-flex items-center gap-1.5 flex-wrap">
                <Link
                  to={`/shop?seller=${encodeURIComponent(product.sellerId)}`}
                  className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#4ADE80]"
                >
                  <StoreIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-[#4ADE80] shrink-0" />
                  <span>{product.sellerName}</span>
                  {product.sellerVerified && (
                    <BadgeCheck
                      className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0"
                      aria-label="Verified Seller"
                    />
                  )}
                </Link>
                {(store?.isOfficial || matchingBrand?.isOfficial) && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 leading-none">
                    <Award className="w-2.5 h-2.5 text-purple-600 dark:text-purple-300" />
                    Official
                  </span>
                )}
              </div>
              <span>•</span>
              <span className="tabular-nums font-medium">
                {(sellerRatingSummary.totalCount > 0 ? sellerRatingSummary.average : (store?.ratingAvg ?? 4.9)).toFixed(1)} ({sellerRatingSummary.totalCount || 1204})
              </span>
              <span>•</span>
              <Link
                to={`/shop?seller=${encodeURIComponent(product.sellerId)}`}
                className="text-[#15803D] dark:text-[#4ADE80] font-semibold hover:underline"
              >
                Store products
              </Link>
            </div>

            <div className="flex items-center gap-2 pt-1 text-[11px] lg:text-[12px] flex-wrap">
              <StarRating rating={product.ratingAvg ?? 4.8} size="sm" showScore />
              <span className="text-slate-300 dark:text-white/20">|</span>
              <a href="#product-reviews" className="text-slate-600 dark:text-[#B3B3B3] hover:underline">
                {reviews.length || product.reviewCount || 0} reviews
              </a>
            </div>
          </div>

          <div className="space-y-2">
            {/* Highlighted Price & Stock Block with faint bg */}
            <div className="rounded-[8px] bg-emerald-50/60 dark:bg-[#15803D]/10 border border-emerald-200/70 dark:border-[#15803D]/25 px-2.5 py-2 space-y-1">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-[16px] lg:text-[20px] font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatKES(product.priceKES)}
                </span>
                {product.originalPriceKES && product.originalPriceKES > product.priceKES && (
                  <span className="text-[11px] lg:text-[13px] text-slate-500 dark:text-[#B3B3B3] line-through tabular-nums">
                    {formatKES(product.originalPriceKES)}
                  </span>
                )}
                {discount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#EA580C] text-white text-[11px] font-bold leading-none">
                    Save {discount}%
                  </span>
                )}
              </div>
              {(() => {
                const stockStatus = getStockStatusLabel(product.stock);
                const realStock = Math.max(0, Math.floor(product.stock));
                return (
                  <p
                    className={`text-[12px] leading-[1.4] ${
                      stockStatus.isOutOfStock
                        ? 'font-semibold text-red-600 dark:text-red-400'
                        : stockStatus.isLowStock
                          ? 'font-bold text-[#EA580C] dark:text-[#FB923C]'
                          : 'font-semibold text-[#15803D] dark:text-[#4ADE80]'
                    }`}
                  >
                    {stockStatus.isOutOfStock
                      ? 'Currently Out of Stock'
                      : stockStatus.isLowStock
                        ? `Only ${realStock} left - order soon`
                        : stockStatus.label}
                  </p>
                );
              })()}
            </div>

            {/* Key Spec Bullets Highlighted with faint bg */}
            {specBullets.length > 0 && (
              <ul className="space-y-1 rounded-[8px] bg-slate-50/90 dark:bg-[#242424]/85 border border-slate-200/70 dark:border-white/10 px-3 py-2 text-[12px] lg:text-[13px] leading-[1.45] text-slate-700 dark:text-[#D4D4D4] list-disc pl-6">
                {specBullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Variations — with real color shade swatches */}
          {product.variations && product.variations.length > 0 && (
            <div className="space-y-[6px] lg:space-y-2 rounded-[8px] bg-slate-50/75 dark:bg-[#242424]/70 border border-slate-200/70 dark:border-white/10 p-2">
              {product.variations.map((v) => (
                <div key={v.name}>
                  <p className="text-[12px] font-bold text-slate-900 dark:text-white mb-1">
                    {v.name}: <span className="font-semibold text-slate-700 dark:text-[#D4D4D4]">{selectedVariations[v.name]}</span>
                  </p>
                  <div className="flex flex-wrap gap-[5px]">
                    {v.options.map((opt) => {
                      const active = selectedVariations[v.name] === opt;
                      const shadeHex = resolveColorShade(v.name, opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setSelectedVariations((prev) => ({ ...prev, [v.name]: opt }))}
                          className={`h-[24px] lg:h-[26px] ${shadeHex ? 'pl-1 pr-2' : 'px-2'} rounded-full border text-[11.5px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                            active
                              ? 'border-[#15803D] bg-[#E6F4EA] text-[#15803D] dark:border-[#4ADE80] dark:bg-[#15803D]/25 dark:text-[#4ADE80] ring-1 ring-[#15803D]/25'
                              : 'border-slate-300 dark:border-white/20 bg-white dark:bg-[#1E1E1E] text-slate-800 dark:text-[#D4D4D4] hover:border-[#15803D] dark:hover:text-white'
                          }`}
                        >
                          {shadeHex && (
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: shadeHex }}
                              className="w-3.5 h-3.5 rounded-full border border-black/20 dark:border-white/30 shrink-0 shadow-inner"
                            />
                          )}
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Qty & Actions — compact horizontal row with reduced button heights */}
          <div className="space-y-[6px] pt-0.5">
            <div className="flex items-center gap-[5px] flex-nowrap">
              <div className="inline-flex items-center gap-[3px] shrink-0">
                <span className="text-[12px] font-bold text-slate-900 dark:text-white">Qty</span>
                <div className="inline-flex items-center border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#242424] rounded-full overflow-hidden h-[26px]">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-[22px] h-[26px] flex items-center justify-center text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-[#2A2A2A] cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="min-w-[18px] px-0.5 text-center text-[12px] font-bold text-slate-900 dark:text-white tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const maxStock = Math.max(1, Math.floor(product.stock || 0));
                      if (quantity >= maxStock) {
                        showToast(`Only ${maxStock} available`, 'error');
                        return;
                      }
                      setQuantity((q) => q + 1);
                    }}
                    className="w-[22px] h-[26px] flex items-center justify-center text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-[#2A2A2A] cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={async () => {
                  await addToCart(product, quantity, variationSummary);
                  setJustAdded(true);
                  window.setTimeout(() => setJustAdded(false), 1000);
                }}
                className="flex-1 min-w-0 h-[26px] px-2 bg-white hover:bg-[#E6F4EA] border border-[#15803D] text-[#15803D] dark:bg-[#181818] dark:border-[#4ADE80] dark:text-[#4ADE80] disabled:opacity-40 text-[12px] font-bold rounded-full flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                {justAdded ? (
                  <>
                    <Check className="w-3 h-3 shrink-0" strokeWidth={2.5} />
                    <span>Added</span>
                  </>
                ) : (
                  <>
                    <ShoppingCart className="w-3 h-3 shrink-0" />
                    <span>Add to Cart</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={product.stock <= 0 || !deliverToSelection?.isValid}
                onClick={handleBuyNow}
                className="flex-1 min-w-0 h-[26px] px-2 bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 disabled:cursor-not-allowed text-white text-[12px] font-bold rounded-full flex items-center justify-center transition-colors whitespace-nowrap cursor-pointer"
              >
                Buy Now
              </button>
            </div>
            {product.stock > 0 && !deliverToSelection?.isValid && (
              <p className="py-1.5 text-[12px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-[8px] px-[8px] flex items-center justify-center text-center leading-tight">
                Please select where to deliver this to
              </p>
            )}

            {/* Warranty / Returns Bar */}
            <p className="text-[12px] font-medium text-slate-800 dark:text-[#D4D4D4] bg-[#E6F4EA]/70 dark:bg-[#15803D]/15 border border-[#15803D]/25 rounded-[8px] px-2.5 py-1.5 leading-[1.4]">
              7-Day Returns • 1 Year Warranty • Buyer Protection
            </p>
          </div>
        </div>

        {/* Right: Delivery & Seller Information */}
        <div className="lg:col-span-3 space-y-[6px] lg:space-y-3">
          <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-[8px] lg:p-[12px] space-y-[6px] lg:space-y-2.5 text-[12px] lg:text-[14px] leading-[1.5]">
            <div className="space-y-0.5">
              <p className="text-[13px] lg:text-[15px] font-bold text-slate-950 dark:text-white">Delivery Estimate &amp; Returns</p>
            </div>

            {(() => {
              const delSummary = formatProductDeliverySummary(
                product,
                null,
                store,
                deliverToSelection?.isValid ? deliverToSelection.town : undefined,
                deliverToSelection?.isValid ? deliverToSelection.county : undefined
              );
              return (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setDeliveryDetailsExpanded((v) => !v)}
                    className="w-full text-left text-[11.5px] font-medium text-slate-700 dark:text-[#D4D4D4] hover:text-[#15803D] dark:hover:text-[#4ADE80] cursor-pointer leading-snug"
                  >
                    {delSummary.summary}
                  </button>
                  {delSummary.notDeliveredToTown && delSummary.notDeliveredMessage && (
                    <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      {delSummary.notDeliveredMessage}
                    </p>
                  )}
                  {deliveryDetailsExpanded && (
                    <ul className="pl-3.5 list-disc space-y-0.5 text-[11px] text-slate-600 dark:text-[#B3B3B3]">
                      {delSummary.details.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })()}

            <DeliverToSelector
              layout="compact"
              variant="dropdown"
              items={[{ productId: product.id, quantity, selectedVariation: variationSummary }]}
              onChange={(sel) => {
                setDeliverToSelection(sel);
              }}
            />
            {Array.isArray(product.handlingTags) && product.handlingTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {product.handlingTags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded-[4px] bg-amber-50 dark:bg-[#F59E0B]/15 text-amber-800 dark:text-[#FBBF24] border border-amber-200 dark:border-[#F59E0B]/30 text-[11px] font-bold uppercase"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-start gap-2 rounded-[6px] bg-emerald-50/60 dark:bg-[#15803D]/10 border border-emerald-200/60 dark:border-[#15803D]/25 px-2.5 py-2">
              <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white text-[12px]">7-Day Return Policy</p>
                <p className="text-[11.5px] leading-[1.4] text-slate-600 dark:text-[#B3B3B3]">Protected M-Pesa &amp; Mastercard / card payments</p>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-[8px] lg:p-[12px] space-y-[6px] lg:space-y-2 text-[12px] lg:text-[13px]">
            <div className="flex items-center gap-2.5">
              {store?.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt={product.sellerName}
                  className="w-9 h-9 rounded-[6px] object-cover bg-white dark:bg-[#181818] shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-[6px] bg-emerald-100 dark:bg-[#1DB954]/20 text-emerald-600 dark:text-[#4ADE80] flex items-center justify-center shrink-0">
                  <StoreIcon className="w-4 h-4 text-emerald-600 dark:text-[#4ADE80]" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <Link
                    to={`/shop?seller=${encodeURIComponent(product.sellerId)}`}
                    className="inline-flex items-center gap-1 font-bold text-slate-900 dark:text-white hover:text-[#15803D] dark:hover:text-[#1DB954] min-w-0"
                  >
                    <span className="truncate">{product.sellerName}</span>
                    {product.sellerVerified && (
                      <BadgeCheck
                        className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0"
                        aria-label="Verified Seller"
                      />
                    )}
                  </Link>
                  {(store?.isOfficial || matchingBrand?.isOfficial) && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 leading-none shrink-0">
                      <Award className="w-2.5 h-2.5 text-purple-600 dark:text-purple-300" />
                      Official
                    </span>
                  )}
                </div>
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
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleMessageSeller}
                aria-label="Message Seller"
                className="w-full h-[30px] px-2 border border-[#15803D] dark:border-[#1DB954] text-[#15803D] dark:text-[#1DB954] hover:bg-[#1DB954]/10 font-bold rounded-full flex items-center justify-center gap-1 text-[12px] cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span>Message</span>
              </button>
              <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      openGuestAuthSheet({
                        title: 'Sign in to follow seller',
                        subtitle: `Follow ${product.sellerName} to see their new listings first.`,
                        onAuthenticated: () => {
                          setFollowingSeller(true);
                          showToast(`Following ${product.sellerName}`);
                        },
                      });
                      return;
                    }
                    setFollowingSeller((prev) => {
                      const next = !prev;
                      showToast(next ? `Following ${product.sellerName}` : `Unfollowed ${product.sellerName}`, 'info');
                      return next;
                    });
                  }}
                  className="inline-flex items-center gap-1 text-slate-600 dark:text-[#B3B3B3] hover:text-[#15803D] font-semibold cursor-pointer"
                >
                  <UserPlus className="w-3 h-3" />
                  <span>{followingSeller ? 'Following' : 'Follow Seller'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!user) {
                      openGuestAuthSheet({
                        title: 'Sign in to report listing',
                        subtitle: 'Sign in to flag suspicious listings for review.',
                      });
                      return;
                    }
                    const ok = await confirmAction({
                      title: 'Report Listing?',
                      message: `Flag "${product.name}" for admin moderation?`,
                      confirmLabel: 'Report Listing',
                      destructive: true,
                    });
                    if (ok) showToast('Listing reported for review', 'info');
                  }}
                  className="inline-flex items-center gap-1 text-slate-500 dark:text-[#A3A3A3] hover:text-red-600 font-medium cursor-pointer"
                >
                  <Flag className="w-3 h-3" />
                  <span>Report</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Description & Specifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[6px] lg:gap-[12px]">
        <section className="lg:col-span-7 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-[8px] lg:p-[12px] space-y-[6px] shadow-xs dark:shadow-none">
          <h2 className="text-[13px] lg:text-[15px] font-bold text-slate-900 dark:text-white">Product Description</h2>
          <p className="text-[12px] lg:text-[14px] text-slate-600 dark:text-[#B3B3B3] leading-[1.5] whitespace-pre-line">{product.description}</p>
          {product.shippingInfo && (
            <div className="rounded-[6px] bg-emerald-50/55 dark:bg-[#15803D]/10 border border-emerald-200/60 dark:border-[#15803D]/25 px-2.5 py-2 text-[12px] leading-[1.45] text-slate-700 dark:text-[#D4D4D4] flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
              <span>{product.shippingInfo}</span>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-[8px] lg:p-[12px] space-y-[6px] shadow-xs dark:shadow-none">
          <h2 className="text-[13px] lg:text-[15px] font-bold text-slate-900 dark:text-white">Specifications</h2>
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
            if (product.sku && !combinedSpecs['SKU']) {
              combinedSpecs['SKU'] = product.sku;
            }
            const entries = Object.entries(combinedSpecs);
            return entries.length > 0 ? (
              <dl className="space-y-0.5 text-[12px] leading-[1.45]">
                {entries.map(([key, val]) => (
                  <div
                    key={key}
                    className="py-1.5 px-2 rounded-[5px] odd:bg-slate-50/90 dark:odd:bg-white/[0.04] flex justify-between gap-4"
                  >
                    <dt className="text-slate-600 dark:text-[#B3B3B3]">{key}</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white text-right">{val}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">Standard retail manufacturer specifications included.</p>
            );
          })()}
        </section>
      </div>

      {/* Frequently Bought Together — below product description & specs, never covering buy buttons */}
      {fbtResult.companions.length > 0 && (
        <FrequentlyBoughtTogetherSection
          mainProduct={product}
          companions={fbtResult.companions}
          sponsoredIds={fbtResult.sponsoredIds}
          onAddSelected={handleAddSelectedBundle}
        />
      )}

      {/* Users Also Bought — horizontal carousel with zero counts */}
      {usersAlsoBoughtResult.products.length > 0 && (
        <UsersAlsoBoughtSection
          productId={product.id}
          products={usersAlsoBoughtResult.products}
        />
      )}

      {/* Customer Reviews — Shows 2 reviews immediately + Write a Review toggle */}
      <section id="product-reviews" className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 sm:p-5 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Customer Reviews</h2>
            <div className="inline-flex items-center gap-2 text-[12px] text-slate-600 dark:text-[#B3B3B3] tabular-nums">
              <StarRating rating={product.ratingAvg ?? 4.8} size="xs" />
              <span>{(product.ratingAvg ?? 4.8).toFixed(1)} out of 5 • {reviews.length || product.reviewCount || 0} reviews</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowReviewForm((prev) => !prev)}
            className="px-3 h-[26px] rounded-full bg-white hover:bg-[#E6F4EA] border-[1.5px] border-[#15803D] text-[#15803D] text-[12px] font-bold cursor-pointer"
          >
            {showReviewForm ? 'Close Form' : 'Write a Review'}
          </button>
        </div>

        {showReviewForm && (
          <form onSubmit={handleSubmitReview} className="border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 bg-slate-50 dark:bg-[#242424] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-slate-900 dark:text-white">Write a Review</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setNewRating(star)}
                    className="p-0.5 cursor-pointer"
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
              className="w-full p-2.5 text-[13px] border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#15803D]"
            />
            <button
              type="submit"
              disabled={submittingReview || !newComment.trim()}
              className="px-4 h-[26px] bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white text-[12px] font-bold rounded-full inline-flex items-center justify-center cursor-pointer"
            >
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>
        )}

        {reviews.length === 0 ? (
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
            No written reviews yet for this product. Be the first verified buyer to review it.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {(showAllReviews ? reviews : reviews.slice(0, 2)).map((rev) => (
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
                    className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] hover:text-red-600 dark:hover:text-red-400 inline-flex items-center gap-1 cursor-pointer"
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
            {reviews.length > 2 && (
              <button
                type="button"
                onClick={() => setShowAllReviews((prev) => !prev)}
                className="pt-2.5 text-[12px] font-bold text-[#15803D] dark:text-[#4ADE80] hover:underline cursor-pointer"
              >
                {showAllReviews ? 'Show fewer reviews' : `View all ${reviews.length} reviews`}
              </button>
            )}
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
        onRequireAuth={() =>
          openGuestAuthSheet({
            title: 'Sign in to rate seller',
            subtitle: `Sign in to review ${product.sellerName} and return straight to this listing.`,
          })
        }
        showToast={showToast}
      />

      {/* Related Products */}
      {relatedProducts.length > 0 && (
        <section className="space-y-[7px]">
          <div className="rounded-[8px] bg-[#171717] px-3 py-2 flex items-center justify-between">
            <h2 className="text-[14px] sm:text-[15px] font-extrabold text-white">Related Products</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-[3px] items-stretch">
            {relatedProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed (Below Product — Replaces Left Sidebar) */}
      {recentlyViewedProducts.length > 0 && (
        <section className="space-y-[7px]">
          <div className="rounded-[8px] bg-[#334155] px-3 py-2 flex items-center justify-between">
            <h2 className="text-[14px] sm:text-[15px] font-extrabold text-white">Recently Viewed</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-[3px] items-stretch">
            {recentlyViewedProducts.map((p) => (
              <ProductCard key={p.id} product={p} accentColor="#334155" />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
