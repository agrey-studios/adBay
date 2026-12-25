import type { Product } from '../types/marketplace';

export const MIN_COPURCHASE_COUNT = 3;
export const MAX_FBT_COMPANIONS = 2;
export const MAX_USERS_ALSO_BOUGHT = 10;
export const RECOMMENDATION_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // Daily refresh

export interface CoPurchaseEntry {
  productId: string;
  count: number;
}

export interface ProductRecommendationCacheEntry {
  productId: string;
  fbtPairs: CoPurchaseEntry[];
  alsoBought: CoPurchaseEntry[];
  updatedAtMs: number;
}

export interface ProductPairRule {
  sourceProductId: string;
  targetProductId: string;
}

export interface RecommendationAdminConfig {
  complementaryCategories: Record<string, string[]>;
  disabledCategories: string[];
  pinnedPairs: ProductPairRule[];
  blockedPairs: ProductPairRule[];
  sponsoredProductIds: string[];
}

export interface RecommendationSectionStats {
  impressions: number;
  clicks: number;
  addToCart: number;
  purchases: number;
}

export interface RecommendationStats {
  fbt: RecommendationSectionStats;
  also_bought: RecommendationSectionStats;
  cacheUpdatedAtMs: number;
  cachedProductsCount: number;
}

export interface OrderCoPurchaseInput {
  orderId: string;
  items: Array<{ productId: string }>;
}

/** Default cold-start complementary categories (Admin can override/extend). */
export const DEFAULT_COMPLEMENTARY_CATEGORIES: Record<string, string[]> = {
  'phones-tablets': ['electronics', 'phones-tablets', 'computing'],
  phones: ['electronics', 'phones-tablets', 'computing'],
  electronics: ['electronics', 'home-living', 'computing'],
  tv: ['electronics', 'home-living'],
  computing: ['electronics', 'computing'],
  fashion: ['fashion', 'beauty'],
  shoes: ['fashion'],
  'home-living': ['home-living', 'groceries', 'electronics'],
  appliances: ['home-living', 'electronics'],
  groceries: ['groceries', 'home-living'],
  beauty: ['beauty', 'fashion'],
};

const COMPLEMENTARY_KEYWORDS: Array<{ source: RegExp; target: RegExp }> = [
  { source: /phone|smartphone|tablet|iphone|samsung|tecno|infinix|redmi/i, target: /cover|case|charger|cable|earbud|headphone|power\s*bank|screen\s*protector|adapter|watch/i },
  { source: /shoe|sneaker|boot|trainer|sandal/i, target: /sock|lace|insole|belt|bag|watch|jacket|cap/i },
  { source: /\btv\b|television|smart\s*tv|display|monitor/i, target: /wall\s*mount|mount|hdmi|soundbar|speaker|remote|stabilizer|surge|cable|tv\s*stand/i },
  { source: /laptop|macbook|computer|notebook|pc\b/i, target: /mouse|keyboard|bag|sleeve|stand|hub|cable|charger|headphone|drive/i },
  { source: /blender|kettle|cooker|air\s*fryer|microwave/i, target: /bottle|mug|plate|utensil|kitchen|coffee|tea|pan|pot|knife/i },
];

export const DEFAULT_RECOMMENDATION_CONFIG: RecommendationAdminConfig = {
  complementaryCategories: { ...DEFAULT_COMPLEMENTARY_CATEGORIES },
  disabledCategories: [],
  pinnedPairs: [],
  blockedPairs: [],
  sponsoredProductIds: [],
};

export interface EligibilityContext {
  currentProductId: string;
  suspendedSellerIds?: Set<string>;
  blockedTargetIds?: Set<string>;
  isUnderAge?: boolean;
  excludeSellerUid?: string;
}

export function isAdultRestrictedProduct(product: Product): boolean {
  const hay = `${product.categoryId || ''} ${product.subcategory || ''} ${product.name || ''}`;
  return /\b(adult|18\+|alcohol|liquor|wine|beer|whisky|vodka|tobacco|vape|cigarette)\b/i.test(hay);
}

/** Strict filter ensuring only live, in-stock, non-suspended, non-blocked listings appear. */
export function isEligibleRecommendedProduct(
  candidate: Product,
  ctx: EligibilityContext
): boolean {
  if (!candidate || !candidate.id) return false;
  if (candidate.id === ctx.currentProductId) return false;
  if (candidate.status !== 'active') return false;
  if (typeof candidate.stock !== 'number' || candidate.stock <= 0) return false;
  if (ctx.suspendedSellerIds?.has(candidate.sellerId)) return false;
  if (ctx.blockedTargetIds?.has(candidate.id)) return false;
  if (ctx.isUnderAge && isAdultRestrictedProduct(candidate)) return false;
  if (ctx.excludeSellerUid && candidate.sellerId === ctx.excludeSellerUid) return false;
  return true;
}

/**
 * Computes anonymised co-purchase cache from order line items.
 * Never stores buyer UID, name, phone, address, or photos — only aggregate pair counts.
 */
export function computeProductRecommendationsCache(
  orders: OrderCoPurchaseInput[],
  nowMs: number = Date.now()
): Record<string, ProductRecommendationCacheEntry> {
  const pairCounts = new Map<string, Map<string, number>>();

  for (const order of orders) {
    if (!order || !Array.isArray(order.items)) continue;
    // Deduplicate product IDs within a single order so one order counts once per pair
    const uniqueIds = Array.from(
      new Set(order.items.map((item) => item?.productId).filter((id): id is string => Boolean(id)))
    );
    if (uniqueIds.length < 2) continue;

    for (let i = 0; i < uniqueIds.length; i++) {
      const a = uniqueIds[i];
      let mapA = pairCounts.get(a);
      if (!mapA) {
        mapA = new Map<string, number>();
        pairCounts.set(a, mapA);
      }
      for (let j = 0; j < uniqueIds.length; j++) {
        if (i === j) continue;
        const b = uniqueIds[j];
        mapA.set(b, (mapA.get(b) || 0) + 1);
      }
    }
  }

  const cache: Record<string, ProductRecommendationCacheEntry> = {};
  for (const [productId, counts] of pairCounts.entries()) {
    const sorted: CoPurchaseEntry[] = Array.from(counts.entries())
      .map(([pid, count]) => ({ productId: pid, count }))
      .sort((x, y) => y.count - x.count);

    cache[productId] = {
      productId,
      fbtPairs: sorted.filter((entry) => entry.count >= MIN_COPURCHASE_COUNT).slice(0, 8),
      alsoBought: sorted.filter((entry) => entry.count >= MIN_COPURCHASE_COUNT).slice(0, 20),
      updatedAtMs: nowMs,
    };
  }
  return cache;
}

function getBlockedTargets(
  sourceProductId: string,
  config?: Partial<RecommendationAdminConfig>
): Set<string> {
  const set = new Set<string>();
  for (const rule of config?.blockedPairs || []) {
    if (rule.sourceProductId === sourceProductId) {
      set.add(rule.targetProductId);
    } else if (rule.targetProductId === sourceProductId) {
      set.add(rule.sourceProductId);
    }
  }
  return set;
}

function getPinnedTargets(
  sourceProductId: string,
  config?: Partial<RecommendationAdminConfig>
): string[] {
  const list: string[] = [];
  for (const rule of config?.pinnedPairs || []) {
    if (rule.sourceProductId === sourceProductId && rule.targetProductId !== sourceProductId) {
      list.push(rule.targetProductId);
    }
  }
  return list;
}

function getComplementaryKeywordScore(source: Product, candidate: Product): number {
  const sourceText = `${source.name || ''} ${source.subcategory || ''}`;
  const candidateText = `${candidate.name || ''} ${candidate.subcategory || ''}`;
  for (const rule of COMPLEMENTARY_KEYWORDS) {
    if (rule.source.test(sourceText) && rule.target.test(candidateText)) {
      return 30;
    }
  }
  return 0;
}

function isCategoryDisabled(
  categoryId: string,
  config?: Partial<RecommendationAdminConfig>
): boolean {
  if (!categoryId || !config?.disabledCategories?.length) return false;
  return config.disabledCategories.includes(categoryId);
}

export interface FrequentlyBoughtResult {
  companions: Product[];
  source: 'copurchase' | 'complementary' | 'mixed' | 'none';
  sponsoredIds: Set<string>;
}

/**
 * Builds up to 2 companion products for Frequently Bought Together.
 * Priority: Admin pinned -> Real co-purchase (>=3) -> Cold-start complementary categories.
 * Same-seller products preferred when score/price/quality are similar.
 */
export function buildFrequentlyBoughtTogether(
  product: Product,
  allProducts: Product[],
  options: {
    cacheEntry?: ProductRecommendationCacheEntry | null;
    config?: Partial<RecommendationAdminConfig>;
    suspendedSellerIds?: Set<string>;
    isUnderAge?: boolean;
  } = {}
): FrequentlyBoughtResult {
  const { cacheEntry, config, suspendedSellerIds, isUnderAge } = options;

  if (isCategoryDisabled(product.categoryId, config)) {
    return { companions: [], source: 'none', sponsoredIds: new Set() };
  }

  const blockedTargetIds = getBlockedTargets(product.id, config);
  const sponsoredSet = new Set(config?.sponsoredProductIds || []);
  const byId = new Map<string, Product>(allProducts.map((p) => [p.id, p]));
  const chosen: Product[] = [];
  const chosenIds = new Set<string>([product.id]);

  let usedCopurchase = false;
  let usedFallback = false;

  const canAdd = (cand: Product | undefined): cand is Product => {
    if (!cand || chosenIds.has(cand.id)) return false;
    return isEligibleRecommendedProduct(cand, {
      currentProductId: product.id,
      suspendedSellerIds,
      blockedTargetIds,
      isUnderAge,
    });
  };

  // 1. Admin pinned pairs first
  for (const targetId of getPinnedTargets(product.id, config)) {
    if (chosen.length >= MAX_FBT_COMPANIONS) break;
    const cand = byId.get(targetId);
    if (canAdd(cand)) {
      chosen.push(cand);
      chosenIds.add(cand.id);
      usedCopurchase = true;
    }
  }

  // 2. Real anonymised co-purchase data (minimum 3 co-purchases)
  if (chosen.length < MAX_FBT_COMPANIONS && cacheEntry?.fbtPairs?.length) {
    const eligiblePairs = cacheEntry.fbtPairs
      .filter((entry) => entry.count >= MIN_COPURCHASE_COUNT)
      .map((entry) => ({ entry, product: byId.get(entry.productId) }))
      .filter((x): x is { entry: CoPurchaseEntry; product: Product } => canAdd(x.product));

    eligiblePairs.sort((a, b) => {
      if (b.entry.count !== a.entry.count) return b.entry.count - a.entry.count;
      // Prefer same seller when co-purchase count ties
      const aSame = a.product.sellerId === product.sellerId ? 1 : 0;
      const bSame = b.product.sellerId === product.sellerId ? 1 : 0;
      if (bSame !== aSame) return bSame - aSame;
      return (b.product.ratingAvg ?? 0) - (a.product.ratingAvg ?? 0);
    });

    for (const pair of eligiblePairs) {
      if (chosen.length >= MAX_FBT_COMPANIONS) break;
      if (!chosenIds.has(pair.product.id)) {
        chosen.push(pair.product);
        chosenIds.add(pair.product.id);
        usedCopurchase = true;
      }
    }
  }

  // 3. Cold-start fallback: complementary categories + keyword match + same seller preference
  if (chosen.length < MAX_FBT_COMPANIONS) {
    const catMap = {
      ...DEFAULT_COMPLEMENTARY_CATEGORIES,
      ...(config?.complementaryCategories || {}),
    };
    const complementaryCats = new Set(catMap[product.categoryId] || [product.categoryId]);

    const candidates = allProducts
      .filter((cand) => canAdd(cand))
      .map((cand) => {
        const kwScore = getComplementaryKeywordScore(product, cand);
        const catScore = complementaryCats.has(cand.categoryId) ? 20 : 0;
        const diffCatBonus = cand.categoryId !== product.categoryId ? 4 : 0;
        const sameSellerBonus = cand.sellerId === product.sellerId ? 12 : 0;
        const ratingBonus = Math.min(5, cand.ratingAvg ?? 4);
        const salesBonus = Math.min(10, Math.log10((cand.salesCount ?? 0) + 1) * 4);
        return {
          product: cand,
          score: kwScore + catScore + diffCatBonus + sameSellerBonus + ratingBonus + salesBonus,
        };
      })
      .sort((a, b) => b.score - a.score);

    for (const item of candidates) {
      if (chosen.length >= MAX_FBT_COMPANIONS) break;
      if (!chosenIds.has(item.product.id)) {
        chosen.push(item.product);
        chosenIds.add(item.product.id);
        usedFallback = true;
      }
    }
  }

  const activeSponsored = new Set(chosen.filter((p) => sponsoredSet.has(p.id)).map((p) => p.id));

  return {
    companions: chosen,
    source:
      chosen.length === 0
        ? 'none'
        : usedCopurchase && usedFallback
          ? 'mixed'
          : usedCopurchase
            ? 'copurchase'
            : 'complementary',
    sponsoredIds: activeSponsored,
  };
}

export interface UsersAlsoBoughtResult {
  products: Product[];
  source: 'copurchase' | 'fallback' | 'mixed' | 'none';
}

/**
 * Builds up to 10 products for the Users Also Bought horizontal carousel.
 * Excludes current product, anything already in Frequently Bought Together, out-of-stock,
 * suspended/pending listings, and user's own listings if logged in.
 */
export function buildUsersAlsoBought(
  product: Product,
  allProducts: Product[],
  excludeProductIds: Iterable<string>,
  options: {
    cacheEntry?: ProductRecommendationCacheEntry | null;
    config?: Partial<RecommendationAdminConfig>;
    suspendedSellerIds?: Set<string>;
    isUnderAge?: boolean;
    currentUserId?: string;
    personalizedEnabled?: boolean;
    wishlistIds?: Set<string>;
    purchasedProductIds?: Set<string>;
    viewedCategoryIds?: Set<string>;
    userTown?: string;
  } = {}
): UsersAlsoBoughtResult {
  const {
    cacheEntry,
    config,
    suspendedSellerIds,
    isUnderAge,
    currentUserId,
    personalizedEnabled = true,
    wishlistIds,
    purchasedProductIds,
    viewedCategoryIds,
    userTown,
  } = options;

  if (isCategoryDisabled(product.categoryId, config)) {
    return { products: [], source: 'none' };
  }

  const blockedTargetIds = getBlockedTargets(product.id, config);
  const excluded = new Set<string>([product.id, ...excludeProductIds]);
  const applyPersonalization = Boolean(currentUserId && personalizedEnabled);

  if (applyPersonalization) {
    wishlistIds?.forEach((id) => excluded.add(id));
    purchasedProductIds?.forEach((id) => excluded.add(id));
  }

  const byId = new Map<string, Product>(allProducts.map((p) => [p.id, p]));
  const chosen: Product[] = [];
  let usedCopurchase = false;
  let usedFallback = false;

  const canAdd = (cand: Product | undefined): cand is Product => {
    if (!cand || excluded.has(cand.id)) return false;
    return isEligibleRecommendedProduct(cand, {
      currentProductId: product.id,
      suspendedSellerIds,
      blockedTargetIds,
      isUnderAge,
      excludeSellerUid: currentUserId,
    });
  };

  // 1. Anonymised co-purchase history
  if (cacheEntry?.alsoBought?.length) {
    const valid = cacheEntry.alsoBought
      .filter((entry) => entry.count >= MIN_COPURCHASE_COUNT)
      .map((entry) => ({ entry, product: byId.get(entry.productId) }))
      .filter((x): x is { entry: CoPurchaseEntry; product: Product } => canAdd(x.product))
      .sort((a, b) => b.entry.count - a.entry.count);

    for (const item of valid) {
      if (chosen.length >= MAX_USERS_ALSO_BOUGHT) break;
      chosen.push(item.product);
      excluded.add(item.product.id);
      usedCopurchase = true;
    }
  }

  // 2. Fallback: similar category, similar price range, popular in town/category, recently sold
  if (chosen.length < MAX_USERS_ALSO_BOUGHT) {
    const basePrice = Math.max(1, product.priceKES || 1);
    const townLower = (userTown || '').trim().toLowerCase();

    const candidates = allProducts
      .filter((cand) => canAdd(cand))
      .map((cand) => {
        const sameCategory = cand.categoryId === product.categoryId ? 25 : 0;
        const priceRatio = Math.max(cand.priceKES / basePrice, basePrice / Math.max(1, cand.priceKES));
        const priceScore = priceRatio <= 2 ? 15 : priceRatio <= 3.5 ? 8 : 0;
        const townScore =
          townLower &&
          (cand.deliveryLocations || []).some((loc) => loc.toLowerCase().includes(townLower))
            ? 8
            : 0;
        const viewedScore =
          applyPersonalization && viewedCategoryIds?.has(cand.categoryId) ? 14 : 0;
        const popularityScore = Math.min(12, Math.log10((cand.salesCount ?? 0) + 1) * 5);
        const ratingScore = Math.min(5, cand.ratingAvg ?? 4);

        return {
          product: cand,
          score: sameCategory + priceScore + townScore + viewedScore + popularityScore + ratingScore,
        };
      })
      .sort((a, b) => b.score - a.score);

    for (const item of candidates) {
      if (chosen.length >= MAX_USERS_ALSO_BOUGHT) break;
      chosen.push(item.product);
      excluded.add(item.product.id);
      usedFallback = true;
    }
  }

  return {
    products: chosen,
    source:
      chosen.length === 0
        ? 'none'
        : usedCopurchase && usedFallback
          ? 'mixed'
          : usedCopurchase
            ? 'copurchase'
            : 'fallback',
  };
}
