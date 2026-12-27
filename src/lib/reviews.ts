import type { SellerReview, Suborder } from '../types/marketplace';

export interface SellerRatingSummary {
  average: number;
  totalCount: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export function getSellerReviewDocId(sellerId: string, userId: string): string {
  return `${sellerId}_${userId}`;
}

export function getVerifiedSellerSuborders(
  suborders: Suborder[],
  userId: string,
  sellerId: string
): Suborder[] {
  return suborders.filter(
    (s) =>
      s.customerId === userId &&
      s.sellerId === sellerId &&
      s.status !== 'Cancelled'
  );
}

export function computeSellerRatingSummary(
  reviews: Array<Pick<SellerReview, 'rating'> & { status?: SellerReview['status'] }>
): SellerRatingSummary {
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    5: 0,
    4: 0,
    3: 0,
    2: 0,
    1: 0,
  };

  const published = reviews.filter((r) => !r.status || r.status === 'published');
  if (published.length === 0) {
    return { average: 0, totalCount: 0, distribution };
  }

  let sum = 0;
  for (const r of published) {
    const clamped = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5))) as 1 | 2 | 3 | 4 | 5;
    distribution[clamped] += 1;
    sum += clamped;
  }

  return {
    average: Number((sum / published.length).toFixed(1)),
    totalCount: published.length,
    distribution,
  };
}

export function buildSellerReviewPayload(params: {
  sellerId: string;
  sellerName?: string;
  storeId?: string;
  productId?: string;
  suborderId: string;
  orderNumber?: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
}) {
  const cleanComment = params.comment.trim().slice(0, 1500);
  if (cleanComment.length < 3) {
    throw new Error('Please write at least 3 characters about your experience with this seller.');
  }
  const rating = Math.min(5, Math.max(1, Math.round(Number(params.rating) || 5)));

  const payload: {
    sellerId: string;
    suborderId: string;
    userId: string;
    userName: string;
    rating: number;
    comment: string;
    verifiedPurchase: true;
    reported: false;
    status: 'published';
    sellerName?: string;
    storeId?: string;
    productId?: string;
    orderNumber?: string;
  } = {
    sellerId: params.sellerId,
    suborderId: params.suborderId,
    userId: params.userId,
    userName: (params.userName.trim() || 'Bonlee Customer').slice(0, 120),
    rating,
    comment: cleanComment,
    verifiedPurchase: true,
    reported: false,
    status: 'published',
  };

  if (params.sellerName) payload.sellerName = params.sellerName.trim().slice(0, 120);
  if (params.storeId) payload.storeId = params.storeId.slice(0, 128);
  if (params.productId) payload.productId = params.productId.slice(0, 128);
  if (params.orderNumber) payload.orderNumber = params.orderNumber.slice(0, 40);

  return payload;
}

export function sortTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    const fn = (ts as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') return fn.call(ts);
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return 0;
}
