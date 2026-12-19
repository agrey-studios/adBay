import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Award,
  BadgeCheck,
  Check,
  Flag,
  Lock,
  MessageSquareReply,
  ShieldCheck,
  Star,
  Store as StoreIcon,
  Trash2,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import {
  buildSellerReviewPayload,
  computeSellerRatingSummary,
  getSellerReviewDocId,
  sortTimestampMs,
} from '../../lib/reviews';
import { SellerReview, Store, Suborder } from '../../types/marketplace';
import { formatTimestamp } from '../../utils/format';
import { StarRating } from '../common/StarRating';

interface SellerReviewsSectionProps {
  sellerId: string;
  sellerName: string;
  store?: Store;
  productId: string;
  sellerVerified?: boolean;
  sellerReviews: SellerReview[];
  user: User | null;
  verifiedSuborders: Suborder[];
  checkingEligibility: boolean;
  onRequireAuth: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

export function SellerReviewsSection({
  sellerId,
  sellerName,
  store,
  productId,
  sellerVerified,
  sellerReviews,
  user,
  verifiedSuborders,
  checkingEligibility,
  onRequireAuth,
  showToast,
}: SellerReviewsSectionProps) {
  const { confirmAction } = useConfirmAction();
  const existingMyReview = useMemo(
    () => (user ? sellerReviews.find((r) => r.userId === user.uid) : undefined),
    [sellerReviews, user]
  );

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [selectedSuborderId, setSelectedSuborderId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [starFilter, setStarFilter] = useState<number | 'all'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'highest' | 'lowest'>('recent');

  useEffect(() => {
    if (existingMyReview) {
      setRating(existingMyReview.rating);
      setComment(existingMyReview.comment);
      setSelectedSuborderId(existingMyReview.suborderId);
    } else {
      setRating(5);
      setComment('');
      setSelectedSuborderId(verifiedSuborders[0]?.id || '');
    }
  }, [existingMyReview, verifiedSuborders, sellerId]);

  const summary = useMemo(() => computeSellerRatingSummary(sellerReviews), [sellerReviews]);

  const visibleReviews = useMemo(() => {
    const filtered =
      starFilter === 'all'
        ? sellerReviews
        : sellerReviews.filter((r) => Math.round(r.rating) === starFilter);

    return [...filtered].sort((a, b) => {
      if (sortBy === 'highest') return b.rating - a.rating;
      if (sortBy === 'lowest') return a.rating - b.rating;
      return sortTimestampMs(b.createdAt) - sortTimestampMs(a.createdAt);
    });
  }, [sellerReviews, starFilter, sortBy]);

  const chosenSuborder =
    verifiedSuborders.find((s) => s.id === selectedSuborderId) || verifiedSuborders[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!user.emailVerified) {
      showToast('Please verify your email address to leave a seller review.', 'error');
      return;
    }
    if (user.uid === sellerId) {
      showToast('You cannot review your own store.', 'error');
      return;
    }
    if (!chosenSuborder) {
      showToast('Only verified buyers with a completed or active order from this seller can leave a review.', 'error');
      return;
    }

    const ok = await confirmAction({
      title: existingMyReview ? 'Update Seller Review' : 'Publish Seller Review',
      message: `${existingMyReview ? 'Update' : 'Submit'} your ${rating}-star review for ${sellerName}?`,
      confirmLabel: existingMyReview ? 'Update Review' : 'Submit Review',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      const reviewId = getSellerReviewDocId(sellerId, user.uid);
      if (existingMyReview) {
        const cleanComment = comment.trim().slice(0, 1500);
        if (cleanComment.length < 3) {
          showToast('Please write at least 3 characters.', 'error');
          setSubmitting(false);
          return;
        }
        const safeRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
        await updateDoc(doc(db, 'sellerReviews', existingMyReview.id), {
          rating: safeRating,
          comment: cleanComment,
          productId: productId.slice(0, 128),
          updatedAt: serverTimestamp(),
        });
        showToast('Your seller rating and review have been updated.');
      } else {
        const payload = buildSellerReviewPayload({
          sellerId,
          sellerName,
          storeId: store?.id,
          productId,
          suborderId: chosenSuborder.id,
          orderNumber: chosenSuborder.orderNumber,
          userId: user.uid,
          userName: 'Verified Buyer',
          rating,
          comment,
        });
        await setDoc(doc(db, 'sellerReviews', reviewId), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast('Thank you! Your verified seller review has been published.');
      }
    } catch (err) {
      handleFirestoreError(
        err,
        existingMyReview ? OperationType.UPDATE : OperationType.CREATE,
        `sellerReviews/${getSellerReviewDocId(sellerId, user.uid)}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOwnReview = async () => {
    if (!user || !existingMyReview || deleting) return;
    const ok = await confirmAction({
      title: 'Delete Seller Review',
      message: `Permanently delete your review for ${sellerName}?`,
      confirmLabel: 'Delete Review',
      destructive: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'sellerReviews', existingMyReview.id));
      setRating(5);
      setComment('');
      showToast('Your seller review was removed.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `sellerReviews/${existingMyReview.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleReportReview = async (reviewId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const ok = await confirmAction({
      title: 'Report Seller Review',
      message: 'Flag this seller review for administrator moderation?',
      confirmLabel: 'Report Review',
      destructive: true,
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'sellerReviews', reviewId), {
        reported: true,
        updatedAt: serverTimestamp(),
      });
      showToast('Seller review flagged for moderation.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellerReviews/${reviewId}`);
    }
  };

  return (
    <section
      id="seller-reviews"
      className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 sm:p-5 space-y-5 shadow-xs dark:shadow-none"
    >
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <StoreIcon className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
              Seller Ratings &amp; Reviews
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
            <span className="font-semibold text-slate-900 dark:text-white">{sellerName}</span>
            {sellerVerified && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#1DB954] font-medium">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Verified Seller
                </span>
              </>
            )}
            {store?.isOfficial && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-purple-700 dark:text-purple-300 font-medium">
                  <Award className="w-3.5 h-3.5" />
                  Official Store
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Ratings restricted to verified buyers</span>
          </div>
        </div>

        <span className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] tabular-nums">
          {summary.totalCount > 0
            ? `${summary.average.toFixed(1)} out of 5 (${summary.totalCount} verified ${summary.totalCount === 1 ? 'review' : 'reviews'})`
            : 'No seller reviews yet'}
        </span>
      </div>

      {/* Rating Summary & Interactive Star Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4">
        <div className="md:col-span-4 flex flex-col justify-center items-start md:items-center md:text-center border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/10 pb-3 md:pb-0 md:pr-4">
          <div className="text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
            {summary.totalCount > 0 ? summary.average.toFixed(1) : '—'}
            <span className="text-sm font-semibold text-slate-500 dark:text-[#B3B3B3] ml-1">/ 5</span>
          </div>
          <div className="mt-1.5">
            <StarRating rating={summary.totalCount > 0 ? summary.average : 0} size="sm" />
          </div>
          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3] mt-1.5 tabular-nums">
            Based on {summary.totalCount} verified {summary.totalCount === 1 ? 'purchase' : 'purchases'}
          </p>
        </div>

        <div className="md:col-span-8 space-y-1.5">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = summary.distribution[star as 1 | 2 | 3 | 4 | 5];
            const pct = summary.totalCount > 0 ? Math.round((count / summary.totalCount) * 100) : 0;
            const active = starFilter === star;
            return (
              <button
                key={star}
                type="button"
                onClick={() => setStarFilter(active ? 'all' : star)}
                className={`w-full flex items-center gap-2.5 text-[12px] px-2 py-1 rounded-[6px] transition-colors ${
                  active
                    ? 'bg-white dark:bg-[#181818] text-slate-900 dark:text-white font-semibold'
                    : 'text-slate-600 dark:text-[#B3B3B3] hover:bg-white/70 dark:hover:bg-[#181818]/60'
                }`}
              >
                <span className="w-10 text-left tabular-nums font-medium shrink-0">{star} star</span>
                <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-black/40 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-amber-500 dark:bg-[#F59E0B]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-14 text-right tabular-nums shrink-0">
                  {count} ({pct}%)
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Verified Buyer Rating & Comment Composer */}
      {!user ? (
        <div className="border border-slate-200 dark:border-white/10 rounded-[8px] p-4 bg-slate-50 dark:bg-[#242424] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
            <div className="text-[12.5px]">
              <p className="font-semibold text-slate-900 dark:text-white">
                Have you ordered from {sellerName}?
              </p>
              <p className="text-slate-600 dark:text-[#B3B3B3]">
                Sign in so we can verify your purchase history and unlock seller rating &amp; comments.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12.5px] font-bold rounded-[6px] whitespace-nowrap shrink-0"
          >
            Sign In to Rate Seller
          </button>
        </div>
      ) : user.uid === sellerId ? (
        <div className="border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 bg-slate-50 dark:bg-[#242424] text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
          Seller reviews from verified customers appear here. You can reply to buyer feedback from your Seller Dashboard.
        </div>
      ) : !user.emailVerified ? (
        <div className="border border-amber-300 dark:border-amber-500/30 rounded-[8px] p-3.5 bg-amber-50 dark:bg-amber-500/10 text-[12.5px] text-amber-800 dark:text-amber-200">
          Please verify your email address before submitting a seller rating.
        </div>
      ) : checkingEligibility ? (
        <div className="border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 bg-slate-50 dark:bg-[#242424] text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
          Checking your verified order history with {sellerName}...
        </div>
      ) : verifiedSuborders.length === 0 ? (
        <div className="border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 bg-slate-50 dark:bg-[#242424] flex items-start gap-2.5 text-[12.5px]">
          <Lock className="w-4 h-4 text-slate-500 dark:text-[#B3B3B3] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">Verified Buyers Only</p>
            <p className="text-slate-600 dark:text-[#B3B3B3] mt-0.5">
              Only customers with an active or completed order from {sellerName} can rate this seller and post a review.
            </p>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 sm:p-4 bg-slate-50 dark:bg-[#242424] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[13px] font-bold text-slate-900 dark:text-white">
                {existingMyReview ? `Update Your Rating for ${sellerName}` : `Rate & Review ${sellerName}`}
              </p>
              <p className="text-[11.5px] text-[#15803D] dark:text-[#1DB954] flex items-center gap-1 mt-0.5 font-medium">
                <Check className="w-3.5 h-3.5" />
                <span>
                  Verified Buyer ({verifiedSuborders.length}{' '}
                  {verifiedSuborders.length === 1 ? 'eligible order' : 'eligible orders'})
                </span>
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className="p-1 rounded-[4px] hover:bg-white dark:hover:bg-[#181818] transition-colors"
                  aria-label={`Rate seller ${star} stars (${RATING_LABELS[star]})`}
                >
                  <Star
                    className={`w-5 h-5 ${
                      star <= rating
                        ? 'text-amber-500 dark:text-[#F59E0B] fill-current'
                        : 'text-slate-300 dark:text-[#525252]'
                    }`}
                  />
                </button>
              ))}
              <span className="text-[12px] font-semibold text-slate-700 dark:text-[#E5E5E5] ml-1 tabular-nums whitespace-nowrap">
                {rating}/5 · {RATING_LABELS[rating]}
              </span>
            </div>
          </div>

          {!existingMyReview && verifiedSuborders.length > 1 && (
            <div>
              <label className="block text-[11.5px] font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                Verified Order Reference
              </label>
              <select
                value={chosenSuborder?.id || ''}
                onChange={(e) => setSelectedSuborderId(e.target.value)}
                className="w-full sm:w-auto h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px]"
              >
                {verifiedSuborders.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    Order #{sub.orderNumber} ({sub.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <textarea
              rows={3}
              maxLength={1500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={`How was your experience with ${sellerName}? Mention communication, packaging, dispatch speed, or item accuracy...`}
              className="w-full p-2.5 text-[13px] border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]"
            />
            <div className="flex justify-between items-center text-[11px] text-slate-500 dark:text-[#737373] mt-1 tabular-nums">
              <span>Minimum 3 characters</span>
              <span>{comment.length} / 1500</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={submitting || comment.trim().length < 3}
              className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-40 text-black text-[12.5px] font-bold rounded-[6px] whitespace-nowrap"
            >
              {submitting
                ? 'Saving...'
                : existingMyReview
                  ? 'Update Seller Review'
                  : 'Submit Seller Review'}
            </button>
            {existingMyReview && (
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteOwnReview}
                className="px-3 py-2 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-[12.5px] font-semibold rounded-[6px] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? 'Removing...' : 'Delete Review'}</span>
              </button>
            )}
          </div>
        </form>
      )}

      {/* Filter & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 5, 4, 3, 2, 1] as const).map((lvl) => (
            <button
              key={String(lvl)}
              type="button"
              onClick={() => setStarFilter(lvl)}
              className={`px-2.5 py-1 rounded-[6px] text-[12px] font-medium transition-colors whitespace-nowrap ${
                starFilter === lvl
                  ? 'bg-[#1DB954] text-black font-bold'
                  : 'bg-slate-100 dark:bg-[#242424] text-slate-700 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {lvl === 'all' ? `All (${summary.totalCount})` : `${lvl}★`}
            </button>
          ))}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
          aria-label="Sort seller reviews"
        >
          <option value="recent">Most Recent</option>
          <option value="highest">Highest Rated</option>
          <option value="lowest">Lowest Rated</option>
        </select>
      </div>

      {/* Reviews List */}
      {visibleReviews.length === 0 ? (
        <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3] py-2">
          {starFilter === 'all'
            ? `No buyer reviews posted for ${sellerName} yet. Verified buyers can be the first to rate this store.`
            : `No ${starFilter}-star reviews for ${sellerName} yet.`}
        </p>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {visibleReviews.map((rev) => (
            <article key={rev.id} className="py-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Verified Buyer
                  </span>
                  {rev.verifiedPurchase && (
                    <span className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-[#15803D] dark:text-[#1DB954]">
                      <Check className="w-3.5 h-3.5" />
                      Verified Purchase
                    </span>
                  )}
                  {rev.orderNumber && (
                    <>
                      <span className="text-slate-300 dark:text-white/20">·</span>
                      <span className="font-mono text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
                        {rev.orderNumber}
                      </span>
                    </>
                  )}
                  <span className="text-slate-300 dark:text-white/20">·</span>
                  <span className="text-slate-500 dark:text-[#B3B3B3] text-[11.5px]">
                    {formatTimestamp(rev.createdAt)}
                  </span>
                </div>

                {user?.uid !== rev.userId && (
                  <button
                    type="button"
                    disabled={rev.reported}
                    onClick={() => handleReportReview(rev.id)}
                    className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3] hover:text-red-600 dark:hover:text-red-400 disabled:opacity-50 inline-flex items-center gap-1"
                  >
                    <Flag className="w-3 h-3" />
                    <span>{rev.reported ? 'Reported' : 'Report'}</span>
                  </button>
                )}
              </div>

              <div>
                <StarRating rating={rev.rating} size="xs" />
              </div>

              <p className="text-[13px] text-slate-700 dark:text-[#D4D4D4] leading-relaxed">
                {rev.comment}
              </p>

              {rev.sellerReply && (
                <div className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-3 text-[12.5px] space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                    <MessageSquareReply className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>Response from {rev.sellerName || sellerName}</span>
                    {rev.sellerReplyAt ? (
                      <span className="text-[11px] font-normal text-slate-500 dark:text-[#B3B3B3]">
                        · {formatTimestamp(rev.sellerReplyAt)}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-slate-600 dark:text-[#B3B3B3]">{rev.sellerReply}</p>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
